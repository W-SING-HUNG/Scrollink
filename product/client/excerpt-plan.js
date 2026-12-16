/**
 * Non-destructive, source-ordered excerpt plan. Half-open integer intervals.
 * A saved clip never silently falls back to the complete source document.
 */
import {paintScaled} from './flatten.js';
export const EXCERPT_LIMIT=48;
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const integer=Number.isSafeInteger;
const fail=message=>{throw new RangeError(message)};
const bad=()=>fail('摘录范围无效，请重新选择内容。');

export function mergeIntervals(ranges) {
  const result=[];
  for(const {start,end} of [...ranges].sort((p,q)=>p.start-q.start||p.end-q.end)){
    const prev=result.at(-1);
    if(prev&&start<=prev.end)prev.end=Math.max(end,prev.end);
    else result.push({start,end});
  }
  return result;
}
export function inverseIntervals(ranges,height) {
  const result=[];
  let next=0;
  for(const {start,end} of ranges){
    if(next<start)result.push({start:next,end:start});
    next=end;
  }
  if(next<height)result.push({start:next,end:height});
  return result;
}

/** Only retain the fields supported by the editor. Don't coerce strings or
 * silently clamp a saved, invalid omission into a different omission. */
export function normalizeExcerpt(input,layout) {
  if(input==null)return null;
  const {width,height}=layout||{};
  if(!integer(width)||width<1||!integer(height)||height<2||height>24*16384||
      width>4096||width!==input.sourceWidth||height!==input.sourceHeight){
    fail('原图尺寸与摘录不一致，请重新选择内容。');
  }
  const {mode,separator,ranges}=input;
  if(!['omit','keep'].includes(mode)||!['dots','line','fold'].includes(separator)||
      !Array.isArray(ranges)||!ranges.length||ranges.length>EXCERPT_LIMIT)bad();
  for(const r of ranges){
    if(!r||!integer(r.start)||!integer(r.end)||r.start<0||r.end>height||r.start>=r.end)bad();
  }
  const canonical=mergeIntervals(ranges);
  if(canonical.length===1&&canonical[0].start===0&&canonical[0].end===height){
    if(mode==='omit')fail('不能剪掉整张图，请至少保留一段。');
    return null;
  }
  return {sourceWidth:width,sourceHeight:height,mode,separator,ranges:canonical};
}

function separatorHeight(kind,width,removed) {
  const target=kind==='dots'?.057:kind==='line'?.018:.037;
  return Math.min(Math.max(1,Math.round(width*target)),Math.max(1,Math.floor(removed*.5)));
}

/** Plan contains both the original rows and the separator rows. Build it
 * once and reuse the same operations in every preview, page and frame. */
export function excerptPlan(input,layout) {
  const excerpt=normalizeExcerpt(input,layout);
  if(!excerpt)return null;
  const {sourceWidth:width,sourceHeight:sourceHeight,mode,separator,ranges}=excerpt;
  const kept=mode==='keep'?ranges:inverseIntervals(ranges,sourceHeight);
  const spans=[],gaps=[];
  let height=0,rows=0,prev=null;
  for(const {start,end} of kept){
    if(prev){
      const h=separatorHeight(separator,width,start-prev.end);
      gaps.push({start:prev.end,end:start,y:height,h});
      height+=h;
    }
    const h=end-start;
    prev={start,end,h,y:height};
    spans.push(prev);
    height+=h;rows+=h;
  }
  const mappedY=(y,reverse)=>{
    const x=reverse?'y':'start',z=reverse?'start':'y';
    const limit=reverse?sourceHeight:height;
    let last=null;
    for(const span of spans){
      if(y<span[x]){
        if(!last||span[x]-y<=y-(last[x]+last.h))return span[z];
        return last[z]+last.h-1;
      }
      if(y<span[x]+span.h)return y-span[x]+span[z];
      last=span;
    }
    return last?Math.min(limit-1,last[z]+last.h-1):0;
  };
  const toSource=y=>mappedY(y,true),toOutput=y=>mappedY(y,false);
  function projectRects(rects=[]) {
    const out=[];
    for(const r of rects){
      if(!r||!Number.isFinite(r.y)||!Number.isFinite(r.h)||r.h<=0)continue;
      for(const span of spans){
        const begin=Math.max(span.start,r.y),stop=Math.min(span.end,r.y+r.h);
        if(begin<stop)out.push({...r,y:span.y+begin-span.start,h:stop-begin});
      }
    }
    return out;
  }
  const seams=[];
  for(const item of layout.seams||[]){
    if(spans.some(s=>s.start<item.y&&s.end>item.y)){
      seams.push({...item,y:toOutput(item.y)});
    }
  }
  return {excerpt,width,height,sourceHeight,spans,gaps,seams,omittedRows:sourceHeight-rows,
    saved:sourceHeight-height,toSource,toOutput,projectRects};
}

// Derive break colours from retained, flattened pixels only. In particular
// the skipped strip cannot change these colours by as little as one byte.
// A per-painter LRU-sized cache avoids re-reading two rows on every drag.
const colourCaches=new WeakMap();
function rowColour(ctx,paint,width,y) {
  let cache=colourCaches.get(paint);
  if(!cache){cache=new Map();colourCaches.set(paint,cache)}
  const key=width+':'+y;
  if(cache.has(key))return cache.get(key);
  let sample,colour=null;
  try{
    const factory=ctx.canvas?.ownerDocument||globalThis.document;
    sample=factory?.createElement('canvas');
    if(!sample)return null;
    sample.width=width;sample.height=1;
    const c=sample.getContext('2d',{willReadFrequently:true});
    if(!c)return null;
    c.translate(0,-y);
    paint(c,{x:0,y,w:width,h:1});
    const source=c.getImageData(0,0,width,1).data;
    const rows=[];
    for(let i=0;i<15;i++){
      const index=Math.min(width-1,Math.floor(width*(i+.5)/15))*4;
      if(source[index+3]===255)rows.push([source[index],source[index+1],source[index+2]]);
    }
    if(rows.length>=12){
      const median=[0,1,2].map(k=>rows.map(row=>row[k]).sort((a,b)=>a-b)[Math.floor(rows.length/2)]);
      if(rows.filter(row=>row.every((v,k)=>Math.abs(v-median[k])<=15)).length>=10)colour=median;
    }
  }catch{
    // The colour match is optional. The normal render still validates all
    // retained pixels, and rejects unreadable images in the caller.
  }finally{
    if(sample)sample.width=sample.height=1;
  }
  if(cache.size>=128)cache.delete(cache.keys().next().value);
  cache.set(key,colour);
  return colour;
}
function breakPalette(ctx,paint,width,gap,kind) {
  const top=rowColour(ctx,paint,width,gap.start-1);
  const bottom=rowColour(ctx,paint,width,gap.end);
  if(!top||!bottom||top.some((v,i)=>Math.abs(v-bottom[i])>34))return null;
  const base=top.map((v,i)=>Math.round((v+bottom[i])/2));
  const dark=base[0]*.21+base[1]*.72+base[2]*.07<132;
  const mix=amount=>'rgb('+base.map(c=>Math.round(c+(dark?255-c:-c)*amount)).join(',')+')';
  return {paper:mix(kind==='fold'?.065:0),ink:mix(kind==='line'?.40:.55)};
}

// Integer fills keep the same geometry and antialiasing at every tile size.
// These marks are synthetic; no pixels from an omitted row are sampled.
function drawGap(ctx,kind,w,{y,h},palette) {
  const mid=y+Math.floor(h/2);
  ctx.fillStyle=palette?.paper||(kind==='fold'?'#eeeff3':'#ffffff');
  ctx.fillRect(0,y,w,h);
  if(h<=3||w<18) {
    ctx.fillStyle=palette?.ink||'#b9bec7';
    ctx.fillRect(0,mid,w,1);
    return;
  }
  if(kind==='line') {
    const stroke=Math.max(1,Math.round(h*.1));
    const step=Math.max(4,Math.floor(w/45));
    ctx.fillStyle=palette?.ink||'#a7adb9';
    for(let x=step;x<w-step;x+=step)ctx.fillRect(x,mid,Math.ceil(step*.56),stroke);
    return;
  }
  if(kind==='dots'){
    const r=Math.max(1,Math.min(Math.round(h*.105),Math.floor(w*.018)));
    const cy=y+Math.floor((h-1)/2),cx=Math.floor(w/2);
    ctx.fillStyle=palette?.ink||'#737a88';
    for(let dy=-r;dy<=r;dy++){
      const dx=Math.floor(Math.sqrt(r*r-dy*dy));
      for(let j=-1;j<=1;j++)ctx.fillRect(cx+5*r*j-dx,cy+dy,2*dx+1,1);
    }
    return;
  }
  // A printed accordion fold, with an explicit break even on dark images.
  const tooth=Math.max(3,Math.round(h*.51));
  const line=Math.max(1,Math.round(h*.065));
  ctx.fillStyle=palette?.ink||'#818896';
  for(let x=0;x<w;x++){
    const t=x%(tooth*2);
    const row=mid+Math.round((Math.abs(t-tooth)-tooth/2)*.7);
    ctx.fillRect(x,row,1,line);
  }
}

function croppedPaint(plan,paint) {
  const {width,height,spans,gaps}=plan;
  const native=(ctx,{x,y,w,h})=>{
    const edge=y+h;
    for(const span of spans){
      const begin=Math.max(y,span.y),stop=Math.min(edge,span.y+span.h);
      if(stop<=begin)continue;
      const shift=span.y-span.start;
      ctx.save();
      try {
        ctx.beginPath();ctx.rect(x,begin,w,stop-begin);ctx.clip();
        ctx.translate(0,shift);
        paint(ctx,{x,y:begin-shift,w,h:stop-begin});
      } finally {ctx.restore()}
    }
    for(const gap of gaps){
      if(gap.y>=edge||gap.y+gap.h<=y)continue;
      ctx.save();
      try{
        ctx.beginPath();ctx.rect(x,Math.max(y,gap.y),w,Math.min(edge,gap.y+gap.h)-Math.max(y,gap.y));ctx.clip();
        drawGap(ctx,plan.excerpt.separator,width,gap,breakPalette(ctx,paint,width,gap,plan.excerpt.separator));
      } finally {ctx.restore()}
    }
  };
  return (ctx,r={x:0,y:0,w:width,h:height})=>{
    if(!r||![r.x,r.y,r.w,r.h].every(Number.isFinite))bad();
    const x=clamp(Math.floor(r.x),0,width),y=clamp(Math.floor(r.y),0,height);
    const w=clamp(Math.ceil(r.x+r.w),0,width)-x,h=clamp(Math.ceil(r.y+r.h),0,height)-y;
    if(w<=0||h<=0)return;
    const t=ctx.getTransform?.();
    const scaled=t&&t.a>0&&t.d>0&&!t.b&&!t.c&&
      (t.a!==1||t.d!==1||!Number.isInteger(t.e)||!Number.isInteger(t.f));
    ctx.save();
    try{
      ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
      // Interpolate the final, clipped pixels, never the source outside
      // the excerpt. This also prevents fringes with unmasked screenshots.
      if(scaled)paintScaled(ctx,{x,y,w,h},native);
      else native(ctx,{x,y,w,h});
    }finally{ctx.restore()}
  };
}

export function createExcerptSnapshot(snapshot) {
  if(snapshot?.excerpt==null)return snapshot;
  if(snapshot.excerptInfo)fail('不能在已经摘录的预览上再次摘录。');
  const plan=excerptPlan(snapshot.excerpt,snapshot.layout);
  if(!plan)return snapshot;
  if(typeof snapshot.paint!=='function')fail('无法读取摘录原图，请返回画布重试。');
  const {width,height,sourceHeight,seams,spans,gaps,projectRects,toSource,toOutput}=plan;
  const view={...snapshot,excerpt:plan.excerpt,layout:{width,height,seams},
    masks:projectRects(snapshot.masks),paint:croppedPaint(plan,snapshot.paint),
    excerptInfo:{sourceHeight,width,height,spans,gaps,saved:plan.saved,omittedRows:plan.omittedRows},
    projectRects,toSource,toOutput};
  if(snapshot.markRects)view.markRects=projectRects(snapshot.markRects);
  return view;
}
