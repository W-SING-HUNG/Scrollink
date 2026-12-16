/*
 * Scrollink | whitespace-aware pagination.
 * A row profile is taken from the masked composition at thumbnail resolution.
 * Cuts are jointly optimized rather than chosen greedily, so an early gap
 * cannot force a near-empty last page or progressively drift down the image.
 */
import {paperRatio} from './export-binary.js';

export const formats=Object.freeze({
  portrait: Object.freeze({label:'3:4',w:3,h:4}),
  story: Object.freeze({label:'9:16',w:9,h:16}),
  square: Object.freeze({label:'1:1',w:1,h:1}),
  a4: Object.freeze({label:'A4',w:1,h:paperRatio})
});
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const requireSize=(w,h)=>{
  if (!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<=0||h<=0) {
    throw new RangeError('请先选择有效的拼接范围。');
  }
};

/**
 * Low cost: uniform gutters (light or dark); medium: a plain chat bubble;
 * high: the strokes in a line of text, emoji, photo texture, or controls.
 * Ignore screen borders/scrollbars; no OCR, network or language dependency.
 */
export function rowActivity(rgba,width,height) {
  requireSize(width,height);
  if (rgba.length!==4*width*height) throw new Error('分析像素不完整。');
  const pad=Math.min(Math.floor(width*0.018),Math.floor((width-1)/2));
  const visible=width-pad*2;
  const values=new Float32Array(height);
  for (let y=0; y<height; y++) {
    const from=(width*y+pad)*4, to=from+visible*4;
    let transitions=0, texture=0, contrast=0;
    let r=rgba[from],g=rgba[from+1],b=rgba[from+2];
    for (let j=from+4; j<to; j+=4) {
      const diff=Math.max(Math.abs(r-rgba[j]),Math.abs(g-rgba[j+1]),Math.abs(b-rgba[j+2]));
      r=rgba[j]; g=rgba[j+1]; b=rgba[j+2];
      if (diff>15) transitions++;
      texture+=Math.max(0,Math.min(80,diff-5));
      if (Math.max(Math.abs(r-rgba[from]),Math.abs(g-rgba[from+1]),Math.abs(b-rgba[from+2]))>9) contrast++;
    }
    const spans=Math.min(1,contrast/(visible*0.22));
    values[y]=Math.min(1,
      0.50*Math.min(1,transitions/Math.max(5,visible*0.041))+
      0.38*Math.min(1,texture/Math.max(160,visible*1.8))+
      0.12*spans);
  }
  return values;
}

// The central lines matter most. Wider gutters are preferred if two cuts
// are both low-risk, leaving a little air above and below the text.
function costsFor(profile,viewWidth) {
  const n=profile?.length||0;
  const costs=new Float32Array(n+1);
  const close=Math.max(1,Math.round(viewWidth*0.005));
  const far=Math.max(3,Math.round(viewWidth*0.022));
  for (let y=1; y<n; y++) {
    let peak=0,near=0,outer=0;
    const start=Math.max(0,y-far),end=Math.min(n,y+far);
    for (let r=start; r<end; r++) {
      const score=profile[r];
      outer+=score;
      if (r>=y-close && r<y+close) {
        peak=Math.max(peak,score);
        near+=score;
      }
    }
    costs[y]=peak*0.50+near/(2*close)*0.32+outer/(end-start)*0.18;
  }
  return costs;
}
function segmentSize(width,format) {
  const f=formats[format];
  if (!f) throw new RangeError('不支持的分页比例。');
  return Math.max(1,width*f.h/f.w);
}
function pageCount(width,height,format) {
  // A page may use a narrow margin: this avoids a nearly empty final card.
  return Math.max(1,Math.ceil(height/(segmentSize(width,format)*1.07)));
}
export function estimatedPages(width,height,format) {
  requireSize(width,height);
  return pageCount(width,height,format);
}
function cutScore(costs,y,height) {
  return costs[Math.round(y*(costs.length-1)/height)] || 0;
}

export function planCuts({width,height,format='portrait',profile,profileWidth=width,masks=[]}) {
  requireSize(width,height);
  const count=pageCount(width,height,format);
  if (count>512) throw new RangeError('分页过多，请先缩小拼接范围，或选择长图。');
  const nominal=segmentSize(width,format);
  const costs=costsFor(profile,profileWidth);
  // A solid white name bar on white paper has no texture. Treat it as a
  // region, not a gutter. Prefer to keep it intact without ever forbidding a
  // cut through very tall bars or making a text line cheaper to cross.
  const covered=masks.length?new Uint8Array(height+1):null;
  if (covered) for (const {y,w,h} of masks) {
    if (w>0 && h>0) covered.fill(1,clamp(Math.floor(y)+1,0,height),clamp(Math.ceil(y+h),0,height));
  }
  const costsAt=y=>Math.max(cutScore(costs,y,height),covered?.[y]?0.28:0);
  if (count===1) return {cuts:[0,height],costsAt,nominal};
  const candidate=n=>fitCount({height,nominal,count:n,costs,costsAt});
  const main=candidate(count);
  // A safe gap may not exist at this page count, e.g. the narrow stripe
  // between a place-card title and its map. Spend at most one extra page
  // only if the worst break and the aggregate risk both improve materially.
  if (count===512||count>=height) return main;
  const risk=plan=>{
    const scores=plan.cuts.slice(1,-1).map(costsAt);
    return {peak:Math.max(...scores),total:scores.reduce((s,v)=>s+v,0)};
  };
  const base=risk(main);
  if (base.peak<0.10) return main;
  // A photo, callout or sticker can occupy most of a normal pagination
  // window. Before crossing it, look for a genuinely quiet gutter within
  // a wider editorial window. Keep the original number of pages and cap
  // any increase in common side margins. Never weaken a safe regular cut.
  if(base.peak>.24){
    const wider=fitCount({height,nominal,count,costs,costsAt,wide:true});
    const quiet=risk(wider);
    if(quiet.peak<.20&&quiet.peak+.12<base.peak&&quiet.total+.12<base.total)return wider;
  }
  const more=candidate(count+1);
  const next=risk(more);
  return next.peak+0.08<base.peak && next.total+0.08<base.total ? more : main;
}

function fitCount({height,nominal,count,costs,costsAt,wide=false}) {
  const ideal=height/count;
  const min=Math.max(1,Math.floor(ideal*(wide ? 0.40 : 0.67)));
  const max=Math.ceil(Math.min(nominal*1.15,ideal*(wide?1.60:1.33)));
  const spread=ideal*(wide ? 0.60 : 0.30);
  let last=[{y:0,loss:0,from:null}];
  for (let page=1; page<=count; page++) {
    const target=ideal*page, remaining=count-page;
    const low=Math.max(min*page,height-max*remaining,Math.ceil(target-spread));
    const high=Math.min(max*page,height-min*remaining,Math.floor(target+spread));
    const candidates=new Map();
    // Keep one best cut in each spatial bin, plus the exact evenly spaced
    // solution, bounding work even for high-density phone screenshots.
    const bin=Math.max(1,Math.ceil((high-low+1)/88));
    const keep=y=>{
      const score=costsAt(y);
      const loss=score+0.40*((y-target)/ideal)**2;
      const key=Math.floor((y-low)/bin);
      if (!candidates.has(key) || loss<candidates.get(key).loss) candidates.set(key,{y,loss});
    };
    if (remaining) {
      const step=Math.min(bin,Math.max(1,Math.floor(height/Math.max(costs.length-1,1))));
      for (let y=low; y<=high; y+=step) keep(y);
      keep(low); keep(high);
    }
    candidates.set(-1,{y:remaining?Math.round(target):height});
    const next=[];
    for (const {y} of candidates.values()) {
      let best=Infinity,from=null;
      for (const prev of last) {
        const length=y-prev.y;
        if (length<min||length>max) continue;
        const sizeCost=2.4*((length-ideal)/ideal)**2;
        const marginCost=0.85*(Math.max(0,length-nominal)/nominal)**2;
        const candidate=prev.loss+sizeCost+marginCost;
        if (candidate<best) { best=candidate; from=prev; }
      }
      if (from) next.push({y,loss:best+costsAt(y)*5.5+0.8*((y-target)/ideal)**2,from});
    }
    if (!next.length) throw new Error('无法完成自动分页，请选择另一种比例。');
    last=next;
  }
  const cuts=[];
  for (let pick=last[0];pick;pick=pick.from) cuts.push(pick.y);
  return {cuts:cuts.reverse(),costsAt,nominal};
}

// User edits move one boundary only. Maintain monotonically increasing
// integer positions; keep an oversize page from forcing huge blank margins.
export function cutRange(plan,index) {
  const {cuts,nominal}=plan;
  if (index<1||index>=cuts.length-1||!Number.isInteger(index)) throw new RangeError('没有这个断点。');
  const group=plan.groups?.[index-1];
  if(group&&plan.groups[index]?.index!==group.index)return {min:cuts[index],max:cuts[index]};
  const end=group?Math.min(group.end,cuts[index+1]):cuts[index+1];
  const bound=Math.ceil(nominal*1.20);
  const minPart=Math.max(1,Math.floor(Math.min(nominal,(end-cuts[index-1])/2)*0.48));
  return {
    min: Math.min(cuts[index],Math.max(cuts[index-1]+minPart,end-bound)),
    max: Math.max(cuts[index],Math.min(end-minPart,cuts[index-1]+bound))
  };
}
export function adjustCut(plan,index,y) {
  const {min,max}=cutRange(plan,index);
  if (!Number.isFinite(y)) throw new RangeError('断点位置无效。');
  const cuts=plan.cuts.slice();
  cuts[index]=clamp(Math.round(y),min,max);
  return {...plan,cuts};
}

/** Social pages share the exact selected aspect ratio and the same text
 * scale; small side margins let us keep every source pixel when needed. */
export function makePages({width,height,format='portrait',cuts,mode='slices'}) {
  requireSize(width,height);
  if (mode==='long') {
    return [{from:0,to:height,x:0,y:0,width,height,sourceWidth:width}];
  }
  if (!['pdf','slices'].includes(mode)||(!formats[format]&&mode==='slices')||
      !Array.isArray(cuts)||cuts.length<2||cuts[0]!==0||cuts.at(-1)!==height||
      cuts.some((n,i)=>!Number.isSafeInteger(n)||(i>0&&n<=cuts[i-1]))) {
    throw new RangeError('分页位置无效，请重新选择比例。');
  }
  let pageWidth=width,pageHeight=0;
  if (mode==='slices') {
    if (format==='a4') throw new RangeError('分张需要选择图片比例。');
    const f=formats[format];
    const maxSlice=Math.max(...cuts.slice(1).map((end,i)=>end-cuts[i]));
    const unit=Math.ceil(Math.max(width/f.w,maxSlice/f.h));
    pageWidth=f.w*unit; pageHeight=f.h*unit;
  }
  return cuts.slice(1).map((to,i)=>{
    const from=cuts[i], h=to-from;
    return {
      // Atlas crops the *content*, not the paper. Even without a theme,
      // width on a padded social card can differ from the source width.
      from,to,width:pageWidth,height:pageHeight||h,sourceWidth:width,
      x:Math.floor((pageWidth-width)/2),y:Math.floor(((pageHeight||h)-h)/2)
    };
  });
}
/** Each visible part of a redaction is reachable, even when a manual page
 * break crosses it. Only preview geometry, never source pixels, is returned. */
export function maskStops(pages,masks) {
  const stops=[];
  for (const [index,{from,to}] of pages.entries()) {
    for (const {x,y,w,h,id} of masks) {
      const top=Math.max(y,from),bottom=Math.min(y+h,to);
      if (top<bottom && w>0) {
        const stop={index,x,y:top,w,h:bottom-top};
        if(id!=null) stop.id=id;
        stops.push(stop);
      }
    }
  }
  return stops.sort((a,b)=>a.y-b.y||a.x-b.x);
}
