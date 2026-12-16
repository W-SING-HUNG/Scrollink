/*
 * A guided, manual check of the final body only. The painter is already
 * flattened and projected into the export. This module never opens a frame,
 * guesses who a person is, or considers a page 'read' merely because it drew.
 */
import {paintScaled} from './flatten.js';

const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const whole=n=>Number.isSafeInteger(n)&&n>0;
const receipts=new WeakMap();

function assertOutput(snapshot) {
  const {width,height}=snapshot?.layout||{};
  if (!whole(width)||!whole(height)||width>4096||height>24*16384||
      typeof snapshot.paint!=='function'||snapshot.excerptReset||
      snapshot.excerpt&&(!snapshot.excerptInfo||typeof snapshot.toSource!=='function'))
    throw new Error('没有可检查的成片正文，请先确认摘录和拼接。');
}

// Use a stable set of bands until this snapshot closes. Centimetres, fonts
// and device zoom differ; favour a readable width and overlap long segments at their edges.
export function reviewBands(snapshot,viewport={}) {
  assertOutput(snapshot);
  const {width,height}=snapshot.layout;
  const columns=clamp(viewport.width||530,220,540);
  const rows=clamp(viewport.height||640,100,1400);
  const ratio=clamp(rows/columns*.90,.54,1.42);
  const spans=snapshot.excerptInfo?.spans;
  const grouped=Array.isArray(spans)&&spans.length>1&&spans.length<=49&&spans[0]?.y===0&&
    spans.every((s,i)=>s&&Number.isSafeInteger(s.y)&&whole(s.h)&&
      s.y+s.h<=(spans[i+1]?.y??height))&&spans.at(-1).y+spans.at(-1).h===height;
  // Each confirmed excerpt gets a fresh screen, even when two short replies
  // would fit together. The synthetic separator belongs to the PREVIOUS
  // screen, never exposing a clipped part of the following speaker.
  const sections=grouped?spans:[{y:0,h:height}];
  // Keep a complete short answer together in landscape when it still
  // renders at phone-readable width (~320 CSS px), rather than splitting
  // a question from its photograph just because extra side space exists.
  const aim=grouped?Math.max(ratio*1.15,Math.min(1.15,rows/320)):ratio;
  const targetH=Math.max(240,Math.floor(width*aim));
  const masks=snapshot.masks||[],marks=snapshot.markRects||[];
  const valid=r=>Number.isFinite(r.y)&&Number.isFinite(r.h)&&r.h>0;
  const areas=[...masks,...marks].filter(valid).map(r=>[Math.floor(r.y),Math.ceil(r.y+r.h)]).sort((a,b)=>a[0]-b[0]);
  const intervals=[];
  // Small masks should not be split between adjacent screens when a modest
  // move can keep them together. Tall masks still get full overlapping bands.
  for (const [start,end] of areas) {
    const prev=intervals.at(-1);
    if (prev&&start<prev[1]) prev[1]=Math.max(prev[1],end);
    else intervals.push([start,end]);
  }
  let j=0;
  return sections.flatMap((section,k)=>{
    const top=section.y,stop=sections[k+1]?.y??height;
    const count=Math.max(1,Math.ceil(section.h/targetH));
    const stride=section.h/count;
    const overlap=Math.max(1,Math.round(stride*.082));
    const slack=Math.floor(stride*.095);
    const cuts=[top];
    for (let i=1;i<count;i++) {
      const target=top+Math.round(i*stride);
      while(j<intervals.length&&intervals[j][1]<=target) j++;
      const [lo,hi]=intervals[j]||[];
      let cut=target;
      if (lo<target&&hi>target) {
        const edge=target-lo<=hi-target?lo:hi;
        if(Math.abs(edge-target)<=slack)cut=edge;
      }
      cuts.push(cut);
    }
    cuts.push(stop);
    return cuts.slice(1).map((end,i)=>{
      const start=cuts[i],y=Math.max(top,start-overlap);
      const bottom=Math.min(stop,end+overlap);
      const countIn=list=>list.reduce((n,r)=>n+(valid(r)&&r.y<bottom&&r.y+r.h>y?1:0),0);
      return Object.freeze({start,end,y,h:bottom-y,w:width,contentEnd:top+section.h,
        section:grouped?k+1:0,part:i+1,parts:count,masks:countIn(masks),marks:countIn(marks)});
    });
  });
}

// Callers only see counters, never a project ID or any screenshot data.
// The private resume key lives in memory, belongs to this one body painter,
// and is intentionally not reconstructible from serialized progress.
export function reviewReceipt(snapshot,prior) {
  const old=receipts.get(prior);
  return old&&snapshot&&!snapshot.excerptReset&&old.paint===snapshot.paint&&old.layout===snapshot.layout
    ?prior:null;
}

export function reviewSession(snapshot,viewport,prior) {
  assertOutput(snapshot);
  const old=receipts.get(reviewReceipt(snapshot,prior));
  const resume=!!old;
  const bands=resume?old.bands:Object.freeze(reviewBands(snapshot,viewport));
  const total=bands.length, visited=new Set(resume?old.checked:[]);
  let index=resume?old.index:0;
  const visit=n=>{
    if(Number.isSafeInteger(n)) index=clamp(n,0,total-1);
    return index;
  };
  const next=()=>{
    for(let step=1;step<=total;step++) {
      const n=(index+step)%total;
      if(!visited.has(n))return visit(n);
    }
    return index;
  };
  function status(){
    const receipt=Object.freeze({checked:visited.size,total,complete:visited.size===total});
    receipts.set(receipt,{paint:snapshot.paint,layout:snapshot.layout,bands,index,checked:[...visited]});
    return receipt;
  }
  return Object.freeze({
    bands,total,visit,next,status,
    get index(){return index;},
    get band(){return bands[index];},
    checked:(n=index)=>visited.has(n),
    confirm(){visited.add(index);next();},
    uncheck(){visited.delete(index);},
  });
}

export function fitBand(band,width,height,zoom=false) {
  if (!whole(width)||!whole(height)||!whole(band.w)||!whole(band.h)) throw new Error('预览尺寸无效。');
  const fit=Math.min(width/band.w,height/band.h,3);
  // High-resolution screenshots can be read at source size without a giant
  // offscreen texture. Only the visible rectangle is actually rasterised.
  const scale=zoom?Math.max(1,fit*2.15):fit;
  return {w:Math.max(1,Math.floor(band.w*scale)),h:Math.max(1,Math.floor(band.h*scale))};
}

export function reviewViewport(band,sheet,{width,height,left=0,top=0,dpr=1}) {
  if (![width,height,sheet.w,sheet.h,band.w,band.h].every(whole)||!Number.isFinite(left+top+dpr))
    throw new Error('预览区域无效。');
  const x=clamp(Math.floor(left),0,Math.max(0,sheet.w-width));
  const y=clamp(Math.floor(top),0,Math.max(0,sheet.h-height));
  const w=Math.min(width+1,sheet.w-x),h=Math.min(height+1,sheet.h-y);
  const density=Math.min(clamp(dpr,1,2.5),Math.sqrt(2097152/(w*h)),4096/w,4096/h);
  const pw=Math.max(1,Math.floor(w*density)),ph=Math.max(1,Math.floor(h*density));
  const sx=band.w/sheet.w,sy=band.h/sheet.h;
  const l=clamp(Math.floor(x*sx)-2,0,band.w-1);
  const t=clamp(Math.floor(y*sy)-2,0,band.h-1);
  const right=clamp(Math.ceil((x+w)*sx)+2,l+1,band.w);
  const bottom=clamp(Math.ceil((y+h)*sy)+2,t+1,band.h);
  const rect={x:l,y:t+band.y,w:right-l,h:bottom-t};
  const scaleX=pw/w/sx,scaleY=ph/h/sy;
  const matrix=[scaleX,0,0,scaleY,-x*pw/w,-y*ph/h-band.y*scaleY];
  return {x,y,w,h,pw,ph,rect,matrix,
    center:Math.min((band.contentEnd??(band.y+band.h))-1,band.y+clamp(Math.floor((y+Math.min(h,height)/2)*sy),0,band.h-1))};
}

export function paintReview(canvas,view,paint) {
  if(canvas.width!==view.pw) canvas.width=view.pw;
  if(canvas.height!==view.ph) canvas.height=view.ph;
  const c=canvas.getContext('2d',{alpha:false});
  if(!c||c.isContextLost?.()) throw new Error('预览暂不可用。');
  c.setTransform(1,0,0,1,0,0);
  c.fillStyle='#fff';c.fillRect(0,0,view.pw,view.ph);
  c.setTransform(...view.matrix);
  const [sx,,,sy,left,top]=view.matrix;
  // At an exact 1:1 translation an interpolation pass is unnecessary. Some
  // canvas backends apply a smoothing kernel even then, softening tiny text.
  if (sx===1&&sy===1&&Number.isInteger(left)&&Number.isInteger(top)) {
    c.save();
    try {paint(c,view.rect);} finally {c.restore();}
  } else paintScaled(c,view.rect,paint);
  if(c.isContextLost?.())throw new Error('预览暂不可用。');
}
