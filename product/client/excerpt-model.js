import {EXCERPT_LIMIT,mergeIntervals,inverseIntervals} from './excerpt-plan.js';
import {snapBoundary,paragraphAt} from './excerpt-analyze.js';
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const invalid=message=>{throw new RangeError(message)};

export function intervalBounds(state,i,height) {
  const list=state.ranges;
  return {min:i>0?list[i-1].end+1:0,max:i+1<list.length?list[i+1].start-1:height};
}

export function withRanges(state,ranges,index=0) {
  if(ranges.length>EXCERPT_LIMIT)invalid('一次最多可选 '+EXCERPT_LIMIT+' 段。请先合并或移除一段。');
  if(state.mode==='omit'&&ranges.length===1&&ranges[0].start===0&&ranges[0].end===state.sourceHeight){
    invalid('不能剪掉整张图，请至少留下一段。');
  }
  return {...state,ranges,selected:ranges.length?clamp(index,0,ranges.length-1):-1};
}

export function addInterval(state,r) {
  if(r.end<=r.start)return state;
  const ranges=mergeIntervals(state.ranges.concat(r));
  const index=ranges.findIndex(s=>s.start<=r.start&&s.end>=r.end);
  return withRanges(state,ranges,index);
}

export function replaceInterval(state,index,next) {
  const {min,max}=intervalBounds(state,index,state.sourceHeight);
  if(!next||!Number.isSafeInteger(next.start)||!Number.isSafeInteger(next.end)||
    next.start<min||next.end>max||next.start>=next.end){
    invalid('请输入 '+min+' 到 '+max+' 之间的整数，起点需小于终点。');
  }
  return withRanges(state,state.ranges.map((r,i)=>i===index?next:r),index);
}

/** Add a fresh range near the current viewport without merging it into
 * existing selections. Prefer the next free paragraph when positions tie. */
export function newParagraph(state,profile,at) {
  const h=state.sourceHeight;
  const available=inverseIntervals(state.ranges,h).map(r=>({
    start:r.start+(r.start>0?1:0),end:r.end-(r.end<h?1:0)
  })).filter(r=>r.end>r.start);
  if(!available.length)invalid('没有空余位置，请缩短已有选段。');
  const useful=available.filter(r=>r.end-r.start>=Math.min(h,Math.max(5,Math.round(profile.width*.06))));
  const cost=r=>Math.max(0,r.start-at,at-r.end);
  const slot=(useful.length?useful:available).sort((a,b)=>cost(a)-cost(b)||b.start-a.start)[0];
  const pad=Math.min(profile.width*.084,(slot.end-slot.start)*.5);
  const y=clamp(at,slot.start+pad,slot.end-pad);
  const r=paragraphAt(profile,y);
  const bounds={start:Math.max(r.start,slot.start),end:Math.min(r.end,slot.end)};
  if(state.mode==='omit'&&bounds.start===0&&bounds.end===h){
    bounds.start=Math.floor(h*.25);bounds.end=Math.ceil(h*.75);
  }
  return addInterval(state,bounds);
}

/** Existing omissions can only grow under a trim command. In keep mode the
 * new visible intervals are a subset of the prior user selection. */
export function subtractRanges(state,extra) {
  const h=state.sourceHeight;
  if(!extra.length)return state;
  const prior=state.mode==='keep'&&state.ranges.length?inverseIntervals(state.ranges,h):state.ranges;
  const omit=mergeIntervals(prior.concat(extra));
  const ranges=state.mode==='keep'?inverseIntervals(omit,h):omit;
  if(!ranges.length)invalid('这些建议会剪掉全部内容，已保留原选段。');
  const first=extra[0].start;
  const index=ranges.findIndex(r=>r.end>=first);
  return withRanges(state,ranges,index<0?ranges.length-1:index);
}

/** Derive all pointer drafts from the mouse-down state. A cancelled gesture
 * can always restore it exactly, including its selected index and style. */
export function dragInterval(drag,at,profile,radius) {
  const {before,index,start,edge}=drag;
  const h=before.sourceHeight;
  const snap=y=>radius&&!drag.alt?snapBoundary(profile,y,radius):clamp(Math.round(y),0,h);
  if(index<0){
    const a=snap(start),b=snap(at);
    return addInterval(before,{start:Math.min(a,b),end:Math.max(a,b)});
  }
  const r=before.ranges[index],{min,max}=intervalBounds(before,index,h);
  const dy=at-start;
  let next;
  if(edge==='start')next={...r,start:clamp(snap(r.start+dy),min,r.end-1)};
  else if(edge==='end')next={...r,end:clamp(snap(r.end+dy),r.start+1,max)};
  else{
    const len=r.end-r.start;
    const top=clamp(snap(r.start+dy),min,max-len);
    next={start:top,end:top+len};
  }
  return replaceInterval(before,index,next);
}

export function editHistory(initial) {
  let value=initial;
  const prev=[],next=[];
  const content=v=>JSON.stringify([v.mode,v.separator,v.ranges]);
  return {
    get value(){return value},
    get canUndo(){return !!prev.length},
    get canRedo(){return !!next.length},
    apply(v){
      if(content(value)!==content(v)){
        prev.push(value);
        if(prev.length>100)prev.shift();
        next.length=0;
      }
      return value=v;
    },
    undo(){if(prev.length){next.push(value);value=prev.pop()}return value},
    redo(){if(next.length){prev.push(value);value=next.pop()}return value},
  };
}
