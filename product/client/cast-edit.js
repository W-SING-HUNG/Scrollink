/**
 * Reversible draft history and manual placement geometry for the cast room.
 * There are no bitmap copies, saved names, or network calls in this module.
 */
import {clamp,normalizeRect} from './core.js'
import {findMatches} from './privacy.js'

function snapshot(draft){
  const pictures=draft.icons.map(r=>({...r}))
  const byRef=new Map(draft.icons.map((row,i)=>[row,pictures[i]]))
  return {
    active:draft.active,focusText:draft.focusText,output:draft.output,illustrated:draft.illustrated,
    cast:new Map([...draft.cast.entries()].map(([name,a])=>[name,{...a}])),
    icons:pictures,
    names:draft.names.map(r=>({...r,icon:byRef.get(r.icon)}))
  }
}
function signature(draft){
  return JSON.stringify([draft.output,draft.illustrated,
    [...draft.cast.values()].map(a=>[a.alias,a.index,a.tone,a.prop,a.caption,a.name,a.pin,a.fixedCaption]),
    draft.icons.map(i=>[i.id,i.label,i.enabled,i.box.x,i.box.y,i.box.w,i.box.h]),
    draft.names.map(n=>[n.id,n.icon?.id,n.enabled,n.box.x,n.box.y,n.box.w,n.box.h])
  ])
}
export function castTimeline(draft,max=24){
  const states=[{key:signature(draft),data:snapshot(draft)}]
  const origin=states[0].key
  let at=0,merge=null
  const entry=()=>states[at]
  function checkpoint(group=''){
    const key=signature(draft)
    if(key===entry().key){
      entry().data.active=draft.active;entry().data.focusText=draft.focusText
      if(!group)merge=null
      return false
    }
    const node={key,data:snapshot(draft)}
    states.splice(at+1)
    if(group&&group===merge&&at>0)states[at]=node
    else {states.push(node);at++}
    if(states.length>max+1){states.shift();at--}
    merge=group||null
    return true
  }
  function move(n){
    const next=at+n
    if(next<0||next>=states.length)return false
    at=next;merge=null
    Object.assign(draft,snapshot(entry().data))
    return true
  }
  return {
    checkpoint, undo:()=>move(-1),redo:()=>move(1),
    get changed(){return entry().key!==origin},
    get canUndo(){return at>0},
    get canRedo(){return at+1<states.length}
  }
}

/** Page through the whole output with at least 20% shared context. Map
 * endpoints exactly; no cropped strip is lost to repeated rounding. */
export function reviewSpan(layout,height,index=0){
  const h=clamp(Math.round(height),1,layout.height)
  const depth=layout.height-h
  const count=1+Math.ceil(depth/Math.max(1,Math.floor(h*.8)))
  const i=clamp(Math.round(index),0,count-1)
  const y=count===1?0:Math.round(depth*i/(count-1))
  return {i,count,x:0,y,w:layout.width,h}
}

/** Focused boxes must fit entirely, even a large code in a short mobile view. */
export function reviewCrop(layout,m,height,focal=.36){
  const pad=Math.max(3,Math.ceil(m.h*.10))
  const h=Math.min(layout.height,Math.max(Math.round(height),m.h+2*pad))
  const bias=Math.round(m.y+m.h/2-h*focal)
  const top=clamp(bias,m.y+m.h+pad-h,m.y-pad)
  const safe=clamp(top,0,layout.height-h)
  const y=safe<layout.width*.15&&m.y+m.h+pad<=h?0:safe
  return {x:0,y,w:layout.width,h}
}
function atSize(layout,cx,cy,w,h){
  w=clamp(Math.round(w),1,layout.width)
  h=clamp(Math.round(h),1,layout.height)
  return {x:clamp(Math.round(cx-w/2),0,layout.width-w),
    y:clamp(Math.round(cy-h/2),0,layout.height-h),w,h}
}
export function placeBox(layout,kind,start,end,size) {
  if(!layout||!(layout.width>0&&layout.height>0)||!start||
     ![start.x,start.y,size.w,size.h].every(Number.isFinite)||
     (end&&![end.x,end.y].every(Number.isFinite)))return null
  const square=kind==='avatar'
  const min=8
  const limit=Math.min(2048,layout.width,layout.height)
  if(limit<min)return null
  if(!end){
    const w=clamp(size.w,min,square?limit:Math.min(layout.width,2048))
    return atSize(layout,start.x,start.y,w,square?w:clamp(size.h,min,Math.min(layout.height,2048)))
  }
  const raw=normalizeRect({x:start.x,y:start.y,w:end.x-start.x,h:end.y-start.y},layout)
  if(!raw||Math.max(raw.w,raw.h)<min)return null
  if(!square&&Math.min(raw.w,raw.h)<min)return null
  const w=clamp(square?Math.max(raw.w,raw.h):raw.w,min,square?limit:2048)
  return atSize(layout,raw.x+raw.w/2,raw.y+raw.h/2,w,square?w:clamp(raw.h,min,2048))
}
export function adjustBox(layout,kind,box,dx=0,dy=0,dw=0,dh=0){
  const square=kind==='avatar'
  const maxW=Math.min(layout.width,2048,square?layout.height:Infinity)
  const w=clamp(box.w+dw,Math.min(8,maxW),maxW)
  const h=square?w:clamp(box.h+dh,Math.min(8,layout.height),Math.min(layout.height,2048))
  // Integer deltas remain reversible even for odd widths.
  const x=clamp(box.x+Math.round(dx)-Math.floor(w/2)+Math.floor(box.w/2),0,layout.width-w)
  const y=clamp(box.y+Math.round(dy)-Math.floor(h/2)+Math.floor(box.h/2),0,layout.height-h)
  return {x,y,w,h}
}
export function patchSize(layout,draft,kind,alias){
  const sample=draft.icons.find(i=>i.label===alias&&i.enabled)||draft.icons.find(i=>i.enabled)
  const side=sample?Math.max(sample.box.w,sample.box.h):Math.round(layout.width*.119)
  const member=draft.names.find(n=>!n.plain&&n.icon.label===alias)||draft.names.find(n=>!n.qr)
  const guess=kind==='avatar'?{w:side,h:side}:
    member?{w:member.box.w,h:member.box.h}:{w:Math.round(side*1.12),h:Math.round(side*.35)}
  return {w:Math.max(8,guess.w),h:Math.max(8,guess.h)}
}
export function overlapsPatch(a,b){
  const dx=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)
  const dy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)
  return dx>0&&dy>0&&dx*dy>=Math.min(a.w*a.h,b.w*b.h)*.10
}
export function manualProblem(doc,draft,box,kind,label,except=null) {
  if(!box||![box.x,box.y,box.w,box.h].every(Number.isInteger)||
    Math.min(box.w,box.h)<8||box.x<0||box.y<0||box.x+box.w>doc.layout.width||box.y+box.h>doc.layout.height||
    box.w>2048||box.h>2048||box.w*box.h>2_000_000||kind==='avatar'&&box.w!==box.h)
    return '请重新框选完整位置，四边留一点空白。'
  const plain=kind==='name'&&label==='solid'
  if((label&&!plain&&!draft.cast.has(label))||!['avatar','name'].includes(kind))return '请重新选择角色。'
  if(kind==='name'&&!plain&&!draft.icons.some(i=>i.label===label&&i.enabled))return '请先为这个角色选择头像。'
  if(doc.masks.some(m=>overlapsPatch(m,box)))return '与已遮挡位置重叠。请调整选框，不会覆盖旧遮挡。'
  const conflict=[...draft.icons,...draft.names].find(row=>row!==except&&overlapsPatch(row.box,box))
  if(conflict){
    const page=draft.originalGroups&&draft.icons.length?'核对位置':conflict.qr?'核对图码':conflict.plain||conflict.icon?(draft.names.some(n=>n.plain&&!n.qr)?'核对文字':'核对昵称'):'核对位置'
    return '这里已有候选。可在「'+page+'」'+(conflict.enabled?'调整范围。':'勾选或调整范围。')
  }
  return ''
}
/** Adjust only an uncommitted suggestion, never an applied privacy mask.
 * Replacing the whole geometry object keeps prior undo snapshots immutable. */
export function adjustPlacement(doc,draft,row,box){
  const text=draft.names.includes(row)
  if(!row||row.prior||!text&&!draft.icons.includes(row))throw Error('请在主画布调整已应用的遮挡。')
  const label=text?row.plain?'solid':row.icon.label:row.label
  const issue=manualProblem(doc,draft,box,text?'name':'avatar',label,row)
  if(issue)throw Error(issue)
  row.box={x:box.x,y:box.y,w:box.w,h:box.h}
  row.enabled=true
  draft.focusText=text?row.id:undefined
  draft.active=Math.max(0,draft.icons.indexOf(text?row.icon:row))
}
export async function similarPatches(doc,draft,box,kind,label,options={}){
  const issue=manualProblem(doc,draft,box,kind,label)
  if(issue)throw Error(issue)
  const exclude=[...doc.masks,...draft.icons.map(row=>row.box),...draft.names.map(row=>row.box)]
  const hits=await findMatches(doc.layout,box,{...options,exclude,compareInk:kind==='name',iconReview:kind==='avatar'})
  const accepted=[]
  for(const hit of hits){
    if(overlapsPatch(box,hit)||accepted.some(prior=>overlapsPatch(prior,hit))||manualProblem(doc,draft,hit,kind,label))continue
    accepted.push({x:hit.x,y:hit.y,w:hit.w,h:hit.h,...(hit.toneChanged?{toneChanged:true}:{})})
  }
  return accepted.sort((a,b)=>a.y-b.y||a.x-b.x)
}
