/**
 * A turn is a proposed strip near one confirmed avatar, not an OCR result
 * or a claim about who wrote a message. Do not store it in the project:
 * every open recomputes it from the visible, already flattened composite.
 */
const avatar=m=>m&&m.source!=='name'&&(m.kind==='avatar'||(!m.kind&&/^[A-Z]{1,4}$/.test(m.alias||'')));
const order=(a,b)=>a.y-b.y||a.h-b.h;
const intersects=(m,y)=>m.y<y&&m.y+m.h>y;
const span=row=>({start:row.start,end:row.end});

function lower(rows,y,field) {
  let l=0,h=rows.length;
  while(l<h){
    const m=(l+h)>>>1;
    if(rows[m][field]<y)l=m+1;else h=m;
  }
  return l;
}

// A reviewed join can still be an editorial cut between unrelated screens.
// Only join context when a registration really supports that exact join.
function blocks(layout,join){
  if(join.warning)return true;
  const i=join.index,link=layout.links?.[i];
  const a=layout.segments?.[i],b=layout.segments?.[i+1];
  return !a||!b||!link||a.frame?.height-a.bottom-b.top!==link.d;
}

export function messageRows(profile,{masks=[],markRects=[],layout={}}={}) {
  const {width,height,gaps}=profile;
  const icons=masks.filter(avatar).sort(order);
  if(icons.length<2||!gaps.length)return [];
  // Short blank strokes often separate the message from its quoted
  // reply. Do not let them split a single contribution into two.
  const guard=Math.max(3,Math.round(width*.018));
  const start=profile.bodyStart||0,end=profile.bodyEnd||height;
  const joins=(layout.seams||[]).filter(j=>blocks(layout,j));
  const lines=[];
  for(const g of gaps){
    // Subtle bubble backgrounds can extend the tolerance interval into
    // the bottom of a speech balloon. Use only verified full-width paper.
    if(!(g.clean>=guard)||!Number.isInteger(g.cleanStart))continue;
    const a=Math.max(g.cleanStart,start),b=Math.min(g.cleanStart+g.clean,end);
    if(b-a<guard)continue;
    const mid=Math.floor((a+b)/2);
    if(mid>start&&mid<end)lines.push({a,b,mid});
  }
  if(lines.length<2)return [];
  const rows=[];
  for(let i=0;i<icons.length;i++){
    const m=icons[i],before=icons[i-1],after=icons[i+1];
    if(![m.x,m.y,m.w,m.h].every(Number.isFinite)||m.y<start||m.y+m.h>end||
       m.x<0||m.x+m.w>width||m.h<width*.03||m.h>width*.24||
       m.w<m.h*.68||m.w>m.h*1.45||
       Math.min(m.x,width-m.x-m.w)>width*.21)continue;
    if(before&&before.y+before.h>m.y||after&&after.y<m.y+m.h)continue;
    const k=lower(lines,m.y,'mid');
    if(!k||!lines[k])continue;
    const top=lines[k-1],bottom=lines[k];
    const a=top.mid,b=bottom.mid;
    if(m.y-a>width*.16||b<m.y+m.h||b-(m.y+m.h)>width*.90)continue;
    if(before&&a<before.y+before.h||after&&b>after.y)continue;
    if(joins.some(j=>a<=j.y&&j.y<=b))continue;
    const crosses=v=>intersects(v,a)||intersects(v,b);
    if(markRects.some(crosses)||masks.some(crosses))continue;
    const row={start:a,end:b,mask:m,index:i,top,bottom};
    // Flag a short appendix BELOW an avatar only when there is actual
    // full-width paper separating it from a taller message. This is a
    // navigation aid, never text recognition or proof of anonymisation.
    const first=lower(gaps,m.y+m.h,'start');
    for(let j=first;j<gaps.length&&gaps[j].start<bottom.a;j++){
      const {clean:n,cleanStart:y}=gaps[j];
      if(!Number.isInteger(y)||n<Math.max(3,Math.round(width*.005))||n>=guard)continue;
      const rest=bottom.a-(y+n);
      if(rest<width*.035||rest>width*.14)continue;
      const at=y+n+Math.floor(rest/2);
      if(masks.some(box=>!avatar(box)&&intersects(box,at)))continue;
      row.reviewAt=at;
      break;
    }
    rows.push(row);
  }
  return rows;
}

// Only the currently chosen range may determine a review target.
export function appendixReview(rows,state){
  const r=state.ranges[state.selected];
  if(!r||state.mode!=='keep')return null;
  for(let i=lower(rows,r.start,'end');i<rows.length&&rows[i].start<r.end;i++){
    const at=rows[i].reviewAt;
    if(Number.isInteger(at)&&r.start<=at&&at<r.end)return at;
  }
  return null;
}

export function messageAt(rows,y) {
  const i=lower(rows,Math.floor(y)+1,'end'),row=rows[i];
  return row&&row.start<=y?span(row):null;
}

export function nearbyMessages(rows,y,limit=3) {
  if(!rows.length||limit<1)return [];
  const focus=Number.isFinite(y)?y:0;
  return rows.map(r=>({row:r,distance:distanceAt(r,focus)}))
    .sort((a,b)=>a.distance-b.distance).slice(0,limit).map(p=>p.row)
    .sort((a,b)=>a.start-b.start);
  function distanceAt(r,at){return Math.max(0,r.start-at,at-r.end)}
}

/**
 * No implicit context. The caller must explicitly choose a side and then
 * apply the preview. Both turns must share the same verified blank strip.
 * A missing icon, timestamp or unknown interval cannot be jumped over.
 * Extending never shrinks a prior selection or reveals any other gap.
 */
export function contextChoices(rows,state) {
  const r=state.ranges[state.selected];
  if(state.mode!=='keep'||!r||rows.length<2)return {};
  const eligible=(near,far,edge)=>{
    if(!near||!far||near.bottom!==far.top||near.index+1!==far.index)return false;
    return edge>=near.bottom.a&&edge<near.bottom.b;
  };
  const first=lower(rows,r.start,'end');
  const last=lower(rows,r.end,'end');
  const choices={};
  for(const k of [first-1,first]){
    const prev=rows[k],row=rows[k+1];
    if(!eligible(prev,row,r.start)||r.end<row.mask.y+row.mask.h)continue;
    if((state.ranges[state.selected-1]?.end??0)<=prev.start)choices.before={start:prev.start,end:r.start};
  }
  for(const k of [last-1,last]){
    const row=rows[k],next=rows[k+1];
    if(!eligible(row,next,r.end)||r.start>row.mask.y)continue;
    if((state.ranges[state.selected+1]?.start??Infinity)>=next.end)choices.after={start:r.end,end:next.end};
  }
  return choices;
}
