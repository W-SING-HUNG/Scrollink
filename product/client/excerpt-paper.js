/** A long-image proof uses the same mat, title and visible-content renderer
 * as an exported long picture. The frame never changes editing coordinates. */
import {designPage,paintDesignedPage} from './design.js';
import {paragraphAt} from './excerpt-analyze.js';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function excerptPaper(view) {
  if(!view.design)return view;
  const {width,height}=view.layout;
  const page=designPage({width,height,design:view.design});
  if(!page.design)return view;
  return {
    layout:{width:page.width,height:page.height},page,
    paint:(ctx,visible)=>paintDesignedPage(ctx,page,view.paint,visible),
    toSource(y){
      const row=clamp(y-page.y,0,height-1);
      return view.toSource?view.toSource(row):row;
    },
    toOutput(y){
      return page.y+(view.toOutput?view.toOutput(y):clamp(y,0,height-1));
    }
  };
}

/** Starter strips are optional, never applied automatically. Only content
 * observed between two real blank rows is a candidate. Reuse paragraphAt()
 * so clicking the preview and clicking the same paragraph agree. */
export function starterStrips(profile,limit=3,focusY=0) {
  const {height,width,gaps}=profile;
  const breaks=new Set(gaps.map(g=>g.mid));
  const start=profile.bodyStart||0,end=profile.bodyEnd||height;
  // A fixed toolbar estimate can land inside the first blank separator.
  // Preserve the opening illustration when no ink crosses that estimate.
  const lo=Math.min(start,gaps.find(g=>g.start<=start&&start<=g.end)?.mid??start);
  const hi=Math.max(end,gaps.find(g=>g.start<=end&&end<=g.end)?.mid??end);
  const result=[];
  // Suggestions are fixed for the lifetime of the dialog. Start at the
  // editing position rather than always offering the top three paragraphs.
  const near=Number.isFinite(focusY)&&focusY>0&&focusY<=height;
  const from=near?Math.max(lo,focusY-width*2.75):lo;
  const to=near?Math.min(hi,focusY+width*2.75):hi;
  let l=0,h=gaps.length;
  while(l<h){const m=(l+h)>>>1;if(gaps[m].mid<from)l=m+1;else h=m}
  for(let i=l+1;i<gaps.length&&(near||result.length<limit);i++){
    if(gaps[i-1].mid>to)break;
    const a=gaps[i-1],b=gaps[i];
    if(a.mid<lo||b.mid>hi||a.mid<(result.at(-1)?.end||0))continue;
    const ink=b.start-a.end;
    if(ink<Math.max(4,width*.017))continue;
    const centre=Math.floor((b.start+a.end)/2);
    const r=paragraphAt(profile,centre);
    if(r.start<lo||r.end>hi||r.end-r.start<width*.116||r.end-r.start>width*1.55||
        r.start<(result.at(-1)?.end||0)||r.end-r.start>=height)continue;
    if(!breaks.has(r.start)||!breaks.has(r.end))continue;
    result.push(r);
  }
  if(!near||result.length<=limit)return result;
  const distance=r=>Math.max(0,r.start-focusY,focusY-r.end);
  return result.sort((a,b)=>distance(a)-distance(b)).slice(0,limit).sort((a,b)=>a.start-b.start);
}

/** Render only the central slice of a range at a readable ratio. The bitmap
 * always comes from the same flattened, already protected source as the
 * editor. A failed thumbnail stays hidden; never fall back to a raw frame. */
export function stripWindow(width,r) {
  const height=Math.max(1,Math.min(r.end-r.start,Math.round(width*.34),Math.floor(1280000/width)));
  const y=r.start+Math.floor((r.end-r.start-height)/2);
  return {x:0,y,w:width,h:height};
}

export function paintStrip(canvas,source,r) {
  try{
    const {width}=source.layout;
    const rect=stripWindow(width,r);
    const w=288,h=Math.max(2,Math.round(rect.h*w/width));
    canvas.width=w;canvas.height=h;
    const c=canvas.getContext('2d');
    if(!c||c.isContextLost?.())throw new Error();
    c.setTransform(w/width,0,0,h/rect.h,0,-rect.y*h/rect.h);
    source.paint(c,rect);
    if(c.isContextLost?.())throw new Error();
    canvas.hidden=false;
  }catch{
    canvas.width=canvas.height=1;canvas.hidden=true;
  }
}
