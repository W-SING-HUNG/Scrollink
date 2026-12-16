/**
 * Visible, stateless whitespace detection in the masked composition.
 * The scan is native-resolution. Even a one-pixel high-contrast glyph vetoes
 * automatic whitespace removal. We keep row numbers, never a copy of the art.
 */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

function rowTone(data,begin,end) {
  if(data[begin+3]!==255)return null;
  const r=data[begin],g=data[begin+1],b=data[begin+2];
  let spread=0;
  for(let p=begin+4;p<end;p+=4) {
    const d=Math.max(Math.abs(data[p]-r),Math.abs(data[p+1]-g),Math.abs(data[p+2]-b));
    if(data[p+3]!==255||d>24)return null;
    if(d>spread)spread=d;
  }
  return {r,g,b,strict:spread<=5};
}

// Only used to propose avatar-adjacent breaks on patterned paper.
// Contrast-tolerant rows are NEVER eligible for automatic whitespace
// removal or for trimming text. Full-width opaque pixels are still needed.
function lowContrast(bytes,start,end,step) {
  let low=255,high=0;
  for(let p=start;p<end;p+=step) {
    if(bytes[p+3]!==255)return false;
    const y=(bytes[p]*54+bytes[p+1]*183+bytes[p+2]*19)>>>8;
    if(y<low)low=y;if(y>high)high=y;
    if(high-low>108)return false;
  }
  return true;
}

function gapsBuilder(width,height,actors=true) {
  const gaps=[],whitespace=[],quiet=[];
  let q0=null;
  const step=4*Math.max(1,Math.floor(width/1000));
  function addQuiet(y,ok) {
    if(ok)q0??=y;
    else if(q0!=null){
      if(y-q0>=Math.max(3,Math.round(width*.009)))quiet.push({start:q0,end:y,mid:Math.floor((q0+y)/2)});
      q0=null;
    }
  }
  const minGap=Math.max(2,Math.floor(width*.004));
  const minBlank=Math.max(12,Math.round(width*.054));
  const guard=Math.max(3,Math.round(width*.014));
  let open=null,solid=null;
  function push(at,tone,current,strict) {
    const tolerance=strict?4:14;
    if(current&&(!tone||strict&&!tone.strict||Math.max(
      Math.abs(tone.r-current.r),Math.abs(tone.g-current.g),Math.abs(tone.b-current.b))>tolerance)){
      const start=current.start,end=at,size=at-start;
      if(strict&&size>=minBlank&&size<height*.85){
        const a=start?start+guard:start,b=end<height?end-guard:end;
        if(b-a>=4)whitespace.push({start:a,end:b});
      }else if(!strict&&size>=minGap)gaps.push({start,end,mid:Math.floor((start+end)/2),clean:current.clean,cleanStart:current.cleanStart});
      current=null;
    }
    if(!current&&tone&&(!strict||tone.strict))current={...tone,start:at,clean:0,run:0};
    if(current&&!strict){
      current.run=tone.strict?current.run+1:0;
      // Keep the position, not just the length, of the cleanest streak.
      // A nearly-white message bubble can merge with a soft whitespace
      // interval. Its centre is not necessarily safe for extending a turn.
      if(current.run>current.clean){
        current.clean=current.run;
        current.cleanStart=at-current.run+1;
      }
    }
    return current;
  }
  function add(y,tone){
    open=push(y,tone,open,false);
    solid=push(y,tone,solid,true);
  }
  function feed(bytes,y,count) {
    const stride=4*width;
    if(bytes.length<stride*count)throw new Error('无法分析画面。');
    for(let j=0;j<count;j++){
      const first=j*stride,last=first+stride;
      const tone=rowTone(bytes,first,last);
      add(y+j,tone);
      if(actors)addQuiet(y+j,!!tone||lowContrast(bytes,first,last,step));
    }
  }
  return {feed,finish(){
    add(height,null);
    addQuiet(height,false);
    return {width,height,gaps,whitespace,quiet};
  }};
}

export function fixedRanges(layout,profile,masks=[]) {
  const {width,height,segments,links}=layout;
  if(!segments||segments.length<2||!links?.length)return [];
  const top=(links[0]?.top||0)-segments[0].top;
  const bottom=(links.at(-1)?.bottom||0)-segments.at(-1).bottom;
  const protectedIcons=masks.filter(m=>m.kind==='avatar'||m.alias);
  // A stitcher's stationary-band estimate can include part of the first
  // bubble. Never auto-propose a boundary inside a confirmed avatar.
  function adjust(y,dir) {
    if(!profile)return y;
    let bound=y;
    for(const mask of protectedIcons){
      if(dir<0)bound=Math.min(bound,Math.floor(mask.y-Math.max(1,mask.h*.11)));
      else bound=Math.max(bound,Math.ceil(mask.y+mask.h+Math.max(1,mask.h*.13)));
    }
    const nearby=profile.gaps.filter(g=>g.end-g.start>=Math.max(3,width*.01)&&
      Math.abs(g.mid-bound)<=width*.23);
    // Trust an estimate exactly on a blank edge or in uninterrupted
    // whitespace. Otherwise back out to the nearest verified blank row.
    const edge=nearby.find(g=>bound>=g.start-1&&bound<g.end);
    if(edge)return Math.max(bound,edge.start);
    if(dir<0){
      const last=nearby.filter(g=>g.mid<=bound).at(-1);
      if(!last)return;
      return last.mid;
    }
    return nearby.find(g=>g.mid>=bound)?.mid;
  }
  const out=[];
  if(Number.isSafeInteger(top)&&top>4&&top<height) {
    const end=adjust(top,-1);
    if(end>4&&end<height)out.push({start:0,end});
  }
  if(Number.isSafeInteger(bottom)&&bottom>4&&bottom<height) {
    const start=adjust(height-bottom,1);
    if(start>=1&&height-start>4&&(!out.length||out[0].end<start))out.push({start,end:height});
  }
  return out;
}
export function analyzeRows(width,height,data) {
  const scan=gapsBuilder(width,height);
  scan.feed(data,0,height);
  return scan.finish();
}

export async function measureExcerpt({layout,paint,masks=[]},{signal,onProgress}={}) {
  const {width,height}=layout,scan=gapsBuilder(width,height,masks.some(m=>m.alias));
  const slice=Math.max(1,Math.min(1024,Math.floor(327680/width),height));
  const scratch=document.createElement('canvas');
  scratch.width=width;scratch.height=slice;
  try {
    const ctx=scratch.getContext('2d',{willReadFrequently:true});
    if(!ctx)throw new Error('无法读取段落。');
    let then=performance.now();
    for(let y=0;y<height;y+=slice){
      if(signal?.aborted)throw signal.reason||new DOMException('已取消','AbortError');
      if(ctx.isContextLost?.())throw new Error('预览内存不足。');
      const rows=Math.min(slice,height-y);
      ctx.setTransform(1,0,0,1,0,-y);
      ctx.clearRect(0,y,width,rows);
      paint(ctx,{x:0,y,w:width,h:rows});
      scan.feed(ctx.getImageData(0,0,width,rows).data,y,rows);
      if(performance.now()-then>=11&&y+rows<height){
        onProgress?.((y+rows)/height);
        await new Promise(resolve=>setTimeout(resolve,0));
        then=performance.now();
      }
    }
    onProgress?.(1);
    const info=scan.finish();
    info.chrome=fixedRanges(layout,info,masks);
    for(const r of info.chrome){
      if(!r.start)info.bodyStart=r.end;
      else info.bodyEnd=r.start;
    }
    return info;
  }finally{scratch.width=scratch.height=1}
}

// Lower bound on gap centres. Pointer moves should not rescan the pixels
// or linearly search all the whitespace in a very long document.
function lower(gaps,y){
  let lo=0,hi=gaps.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(gaps[mid].mid<y)lo=mid+1;
    else hi=mid;
  }
  return lo;
}
export function snapBoundary(profile,y,radius) {
  const {gaps,height}=profile;
  const pos=clamp(Math.round(y),0,height);
  if(radius<=0)return pos;
  if(pos<=Math.min(radius,6))return 0;
  if(height-pos<=Math.min(radius,6))return height;
  let best=radius+1,value=pos;
  for(let i=lower(gaps,pos-radius);i<gaps.length&&gaps[i].mid<=pos+radius;i++){
    const g=gaps[i];
    const score=Math.abs(pos-g.mid)-Math.min(radius*.24,(g.end-g.start)*.22);
    if(score<best){best=score;value=g.mid}
  }
  return value;
}

// A point on an illustration must not grab just its top or bottom 78px.
// Whitespace centres split continuous image blocks and chat rows. For
// multi-line prose we also infer runs with repeated line height: end the
// selection at the paragraph margin, not in the middle of a sentence.
function bracketAt(profile,anchor) {
  const {width,height,gaps}=profile;
  const right=lower(gaps,anchor+1);
  if(!right||right>=gaps.length)return;
  const cap=Math.round(width*1.55);
  const top=right-1;
  const a=gaps[top],b=gaps[right];
  if(b.mid-a.mid>cap||b.mid<=a.mid)return;
  const ink=i=>gaps[i+1].start-gaps[i].end;
  const size=i=>gaps[i].end-gaps[i].start;
  const text=i=>ink(i)>=width*.018&&ink(i)<=width*.062;
  const heading=i=>ink(i)>width*.062&&ink(i)<=width*.10;
  let first=top,last=top;
  let seed=top;
  if(heading(top)&&top+2<gaps.length&&size(top+1)<=width*.06&&text(top+1))seed++;
  if(text(seed)){
    const line=ink(seed);
    const neighbour=i=>text(i)&&Math.abs(ink(i)-line)<=Math.max(2,line*.23);
    first=last=seed;
    while(first>0&&size(first)<=width*.072&&neighbour(first-1)&&seed-first<9)first--;
    while(last+2<gaps.length&&size(last+1)<=width*.072&&neighbour(last+1)&&last-seed<9)last++;
    if(last>first&&gaps[last+1].mid-gaps[first].mid<=cap){
      if(first>0&&size(first)<=width*.06&&heading(first-1))first--;
      if(first<=top&&top<=last)return {start:gaps[first].mid,end:gaps[last+1].mid};
    }
  }
  return {start:a.mid,end:b.mid};
}
export function paragraphAt(profile,y) {
  const {gaps,height,width}=profile;
  const anchor=clamp(Math.round(y),0,height-1);
  const box=bracketAt(profile,anchor);
  if(box)return box;
  const target=Math.max(3,Math.round(width*.10));
  const right=lower(gaps,anchor+1);
  const a=right?gaps[right-1].mid:-Infinity;
  const b=right<gaps.length?gaps[right].mid:Infinity;
  return {start:anchor-a<target*1.6?a:Math.max(0,anchor-target),
    end:b-anchor<target*1.6?b:Math.min(height,anchor+target)};
}
export function bestWhitespace(profile,limit) {
  // Prefer real paragraph margins in dense articles. Avoid a picket
  // fence of separators in every two-line block when large gaps exist.
  const large=profile.whitespace.filter(r=>r.end-r.start>=profile.width*.061);
  return [...(large.length>=3?large:profile.whitespace)].sort((a,b)=>(b.end-b.start)-(a.end-a.start))
    .slice(0,limit).sort((a,b)=>a.start-b.start);
}

/**
 * Use already-confirmed avatar masks as row anchors. The procedure never
 * tries to identify a person. We reject vertical collisions and rows
 * without two credible borders instead of silently including the next
 * speaker or selecting the whole image behind a patterned wallpaper.
 */
export function actorSelections(profile,masks=[],turns=[]) {
  const verified=new Map(turns.map(t=>[t.mask,t]));
  const {width,height,gaps}=profile;
  const anchors=masks.filter(m=>m&&m.kind!=='name'&&m.source!=='name'&&
    (m.kind==='avatar'||m.alias)&&Number.isFinite(m.y)&&Number.isFinite(m.h)&&m.h>0)
    .map(m=>({mask:m,start:Math.max(0,Math.floor(m.y)),end:Math.min(height,Math.ceil(m.y+m.h))}))
    .filter(a=>a.end>a.start).sort((a,b)=>a.start-b.start||a.end-b.end);
  // An annotation can span the whitespace between two confirmed,
  // adjacent occurrences of one icon. Ask only for the outside borders
  // of that run. Never bridge another label, an overlap or distant rows.
  const avatars=[];
  for(const row of anchors){
    const prior=avatars.at(-1);
    if(prior&&row.mask.alias&&row.mask.alias===prior.mask.alias&&
       row.start>=prior.end&&row.start-prior.end<=width*.115&&
       (gaps[lower(gaps,prior.end)]?.mid??Infinity)>row.start){
      prior.end=row.end;
      prior.count++;
    }else avatars.push({...row,count:1});
  }
  const groups=new Map();
  function border(a,b,dir,anchorHeight,hasNext) {
    const idx=lower(gaps,a),strong=[],weak=[];
    for(let i=idx;i<gaps.length&&gaps[i].mid<=b;i++){
      const g=gaps[i];
      if(g.end-g.start<Math.max(2,width*.005))continue;
      // Near-white chat bubbles often contain a white strip inside the bubble
      // above a map or media attachment. Prefer true paper-coloured rows.
      if((g.clean??0)>=Math.max(2,width*.007))strong.push(g);
      else weak.push(g);
    }
    if(strong.length)return (dir===1?strong[0]:strong.at(-1)).mid;
    const quiet=profile.quiet||[];
    // A known adjacent avatar is a hard stop. Score the low-contrast
    // intervals close to it rather than cropping at the first flat patch
    // inside a bubble or a photograph. Last message: limit the search
    // to a short plausible continuation below the avatar instead.
    const goal=dir<0||hasNext?b-anchorHeight*.29:a+anchorHeight*.85;
    let best=Infinity,pick;
    const min=Math.max(3,Math.round(width*.009));
    for(let i=Math.max(0,lower(quiet,a)-1);i<quiet.length&&quiet[i].start<=b;i++){
      const lo=Math.max(a,quiet[i].start),hi=Math.min(b,quiet[i].end);
      if(hi-lo<min)continue;
      const pad=Math.min(0.36*(hi-lo),Math.max(2,anchorHeight*.17));
      const y=Math.round(clamp(goal,lo+pad,hi-pad));
      const cost=Math.abs(goal-y)-Math.min(hi-lo,anchorHeight*.54)*.26;
      if(cost<best){best=cost;pick=y}
    }
    if(pick!=null)return pick;
    if(!weak.length)return;
    return weak.sort((p,q)=>Math.abs(goal-p.mid)-Math.abs(goal-q.mid))[0].mid;
  }
  for(let i=0;i<avatars.length;i++){
    const {start,end,mask,count}=avatars[i],id=mask.alias;
    if(typeof id!=='string'||!/^[A-Z]{1,4}$/.test(id))continue;
    if(!groups.has(id))groups.set(id,{id,mask,count:0,skipped:0,ranges:[]});
    const group=groups.get(id);
    group.count+=count;
    const prev=avatars[i-1],next=avatars[i+1];
    if(prev&&prev.end>start||next&&next.start<end){group.skipped+=count;continue}
    const lo=Math.max(prev?.end||0,start-width*.16,Math.min(start,profile.bodyStart||0));
    const hi=Math.min(next?.start??height,end+width*.89,Math.max(end,profile.bodyEnd||height));
    // Use the same edge as tap-to-select when one avatar has two verified
    // boundaries. A narrow quoted reply should not be silently dropped.
    const turn=count===1?verified.get(mask):null;
    const a=turn?.start??border(lo,start,-1,mask.h,true)??(start-lo<width*.045&&lo===(profile.bodyStart||0)?lo:undefined);
    const b=turn?.end??border(end,hi,1,next?.mask.h||mask.h,!!next&&next.start<=hi)??(hi-end<width*.075&&hi===(profile.bodyEnd||height)?hi:undefined);
    if(a==null||b==null||a>=b||a===0&&b===height){group.skipped+=count;continue}
    // A conservative fallback for loose or overlapping avatar boxes.
    if(avatars.some(other=>other.mask!==mask&&other.mask.alias!==id&&other.start<b&&other.end>a)){
      group.skipped+=count;continue;
    }
    const last=group.ranges.at(-1);
    if(last&&last.end>=a)last.end=Math.max(last.end,b);
    else group.ranges.push({start:a,end:b});
  }
  return [...groups.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id));
}
