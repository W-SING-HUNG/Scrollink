import {drawRole} from './roles.js'
import {paintMarks,remapMarks} from './marks.js'
import {paintAlias,PALETTE} from './aliases.js'
import {paintScaled} from './flatten.js'
import {sameBandPatch} from './fixed-band.js'
/** Geometry/state shared by the editor, previews and exports. No DOM needed. */
export const clamp = (n,lo,hi) => Math.min(hi, Math.max(lo, n))
const int = n => Number.isFinite(n) ? Math.max(0,Math.round(n)) : 0
const fallback = () => ({cutBefore:0,cutAfter:0,status:'none',confidence:0,reason:'未找到可靠重叠，暂时保留原图'})
export function uid(prefix='i') {
  if (globalThis.crypto?.randomUUID) return prefix+'-'+crypto.randomUUID()
  return prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
}
export function normalizeSeams(frames,input=[]) {
  const res=[]
  for (let i=0; i<frames.length-1; i++) {
    let s=input[i] || fallback()
    const before=int(s.cutBefore), after=int(s.cutAfter)
    // Never resolve inconsistent source positions by cutting unconfirmed content.
    const overflow=before+(res[i-1]?.cutAfter||0)>=frames[i].height||after>=frames[i+1].height
    if (overflow) s={...fallback(),status:'review',reason:'两个接缝相交，已保留原图，请检查'}
    const status=['auto','manual','review','none','duplicate'].includes(s.status)?s.status:'review'
    res.push({...s,cutBefore:int(s.cutBefore),cutAfter:int(s.cutAfter),status,confidence:clamp(Number(s.confidence)||0,0,1)})
  }
  return res
}
export const needsReview = s => !s || !['auto','manual'].includes(s.status)
export function makeLayout(frames,seams=[],trim={}) {
  const width=frames[0]?.width||0
  let height=0
  const segments=[],markers=[]
  frames.forEach((frame,index)=>{
    if(frame.width!==width || !(frame.height>0) || !(width>0)) throw Error('请使用等宽且能完整读取的截图')
    const top=clamp(index?int(seams[index-1]?.cutAfter):int(trim.top),0,frame.height-1)
    const bottom=clamp(index<frames.length-1?int(seams[index]?.cutBefore):int(trim.bottom),0,frame.height-top-1)
    const h=frame.height-top-bottom
    segments.push({frame,index,top,bottom,h,y:height})
    height+=h
    if (index<frames.length-1) markers.push({y:height,index,warning:needsReview(seams[index])})
  })
  // A seam is an editorial cut. A registration links matching *source* rows;
  // it can remain valid even after the editor changes or removes that cut.
  const links=seams.map((s,i)=>{
    if(!s||!frames[i+1]||(!s.match&&s.status!=='auto'))return null
    const d=s.match?.d??frames[i].height-int(s.cutBefore)-int(s.cutAfter)
    if(!Number.isInteger(d)||d<=0||d>=frames[i].height)return null
    const lower=frames[i+1].height, upper=frames[i].height-d, len=Math.min(lower,upper)
    const pad=clamp(Math.round(width*.006),2,14)
    const start=clamp(Math.min(s.match?.lo??len,int(s.match?.top))-pad,0,len)
    const end=clamp(Math.max(s.match?.hi??0,len-int(s.match?.bottom))+pad,0,len)
    const top=Math.min(int(s.match?.top),Math.floor(len*.4)),bottom=Math.min(int(s.match?.bottom),Math.floor(len*.4))
    return end>start?{d,start,end,top,bottom}:null
  })
  return {width,height,segments,seams:markers,links}
}
/** Convert floating pointer bounds to a complete, opaque source-pixel cover. */
export function normalizeRect(r,layout) {
  if(!r||!layout||layout.width<=0||layout.height<=0||![r.x,r.y,r.w,r.h].every(Number.isFinite)) return null
  if(!r.w||!r.h) return null
  const x=clamp(Math.floor(Math.min(r.x,r.x+r.w)),0,layout.width)
  const y=clamp(Math.floor(Math.min(r.y,r.y+r.h)),0,layout.height)
  const right=clamp(Math.ceil(Math.max(r.x,r.x+r.w)),0,layout.width)
  const bottom=clamp(Math.ceil(Math.max(r.y,r.y+r.h)),0,layout.height)
  return right<=x||bottom<=y ? null : {x,y,w:right-x,h:bottom-y}
}
export const MASK_COLORS=['#1b1c1d','#ffffff','#fb573b','#445de4','#f7d158','#137752']
export function paintMask(ctx,m) {
  const x=Math.floor(m.x), y=Math.floor(m.y)
  ctx.save()
  ctx.globalAlpha=1
  ctx.globalCompositeOperation='source-over'
  ctx.fillStyle=MASK_COLORS.includes(m.color)||PALETTE.includes(m.color) ? m.color : MASK_COLORS[0]
  ctx.fillRect(x,y,Math.ceil(m.x+m.w)-x,Math.ceil(m.y+m.h)-y)
  if(m.role)drawRole(ctx,{...m,color:ctx.fillStyle})
  else if(m.alias)paintAlias(ctx,{...m,color:ctx.fillStyle})
  ctx.restore()
}
/** A miniature may be reused only for the same immutable source, same
 * source rows, and exactly the same visual layers in the same order.
 * A new global y from an earlier source alone does not change this card. */
export function sourcePreviewKey(seg,masks,marks=[]){
  const {frame,top,h,y}=seg
  const layers=[]
  for(const m of masks)if(m.y<y+h&&m.y+m.h>y){
    layers.push([m.x,m.y-y,m.w,m.h,m.color,m.alias??'',m.role??'',m.kind??''])
  }
  for(const mark of marks)if(mark.y<y+h&&mark.y+mark.h>y)layers.push({...mark,y:mark.y-y})
  return JSON.stringify([frame.id,frame.width,top,h,layers])
}
export function paintScene(ctx,layout,masks=[],rect,marks=[]) {
  const v=rect||{x:0,y:0,w:layout.width,h:layout.height}
  const clip=normalizeRect(v,layout)
  if (!clip) return
  const {x,y,w,h}=clip, y2=y+h, x2=x+w
  ctx.save()
  ctx.beginPath()
  ctx.rect(x,y,w,h)
  ctx.clip()
  const t=ctx.getTransform?.()
  const nativePixels=!t||(t.a===1&&t.d===1&&!t.b&&!t.c&&Number.isInteger(t.e)&&Number.isInteger(t.f))
  // Restrict interpolation to the visible source rows. A drawImage crop
  // alone can pick up adjacent pixels outside a trim or stitch, even if
  // the project has no active redactions. Complete plain frames keep the
  // direct path; native output remains unchanged.
  if(!nativePixels&&t.a>0&&t.d>0&&!t.b&&!t.c&&
      (masks.length||marks.length||x||y||x2!==layout.width||y2!==layout.height||
       layout.segments.some(s=>s.top||s.bottom))) {
    try { paintScaled(ctx,clip,(native,r)=>paintScene(native,layout,masks,r,marks)) }
    finally {ctx.restore()}
    return
  }
  ctx.imageSmoothingEnabled=!nativePixels
  ctx.imageSmoothingQuality=nativePixels?'low':'high'
  // Always flatten onto white, including fully transparent input pixels.
  ctx.fillStyle='#fff'
  ctx.fillRect(x,y,w,h)
  for (const seg of layout.segments) {
    const start=Math.max(y,seg.y)
    const end=Math.min(y2,seg.y+seg.h)
    if(end<=start) continue
    ctx.drawImage(seg.frame.canvas,x,seg.top+start-seg.y,w,end-start,x,start,w,end-start)
  }
  for (const mask of masks) {
    if(mask.x<x2 && mask.y<y2 && mask.x+mask.w>x && mask.y+mask.h>y) paintMask(ctx,mask)
  }
  if(marks.length)paintMarks(ctx,marks,clip)
  ctx.restore()
}

// Join overlapping / contiguous rows in one coordinate system. Horizontal
// position and colour never change within one source-anchored mask.
function union(parts) {
  const merged=[]
  for(const p of parts.sort((a,b)=>a.y-b.y)) {
    const last=merged.at(-1)
    if(last && last.y+last.h>=p.y)last.h=Math.max(last.h,p.y+p.h-last.y)
    else merged.push({...p})
  }
  return merged
}

/** A mask is stored against the visible source pixels *and* known duplicates in
 * overlapping screenshots. If a later reorder reveals the second copy, that
 * copy inherits the cover. Unregistered neighbours never borrow coordinates.
 * Store numbers and source IDs only, not pixels or opaque image references. */
export function captureMask(mask,layout) {
  const direct=[]
  for(const seg of layout.segments){
    const from=Math.max(mask.y,seg.y)-seg.y+seg.top
    const to=Math.min(mask.y+mask.h,seg.y+seg.h)-seg.y+seg.top
    if(to>from)direct.push({id:seg.frame.id,y:from,h:to-from})
  }
  return spreadAnchors(direct,layout,mask)
}

function spreadAnchors(initial,layout,mask) {
  const refs=new Map()
  const positions=new Map(layout.segments.map(seg=>[seg.frame.id,seg]))
  function include(index,from,to) {
    const id=layout.segments[index].frame.id
    if(to<=from)return
    if(!refs.has(id))refs.set(id,[])
    refs.get(id).push({id,y:from,h:to-from})
  }
  // A stationary toolbar is not part of the scrolling registration. Only
  // copy a fully enclosed, textured patch, after checking the same pixels on
  // every intervening screen. A changed title or unregistered pair stops it.
  const visited=new Set()
  function repeatChrome(seg,from,to){
    const h=to-from
    // Repeated chat labels belong to message rows, not the fixed title bar.
    // Matching the same nickname elsewhere does not imply the same role.
    if(!mask||mask.kind==='name'||h<6||mask.w<6||h*mask.w>256000)return
    const key=(i,y)=>i+':'+y+':'+h
    if(visited.has(key(seg.index,from)))return
    visited.add(key(seg.index,from))
    for(const delta of [-1,1]){
      let index=seg.index,y=from
      for(;;){
        const link=layout.links?.[delta<0?index-1:index]
        const other=layout.segments[index+delta]
        if(!link||!other)break
        const {frame}=layout.segments[index]
        const footer=y>=frame.height-link.bottom
        if(!footer&&y+h>link.top)break
        const nextY=footer?y+other.frame.height-frame.height:y
        const k=key(index+delta,nextY)
        if(visited.has(k))break
        if(!sameBandPatch(frame,other.frame,{x:mask.x,y,w:mask.w,h},footer))break
        visited.add(k)
        index+=delta;y=nextY
        include(index,y,y+h)
      }
    }
  }
  for(const seed of initial){
    const seg=positions.get(seed.id)
    if(!seg)continue
    const from=seed.y,to=seed.y+seed.h
    include(seg.index,from,to)
    repeatChrome(seg,from,to)
    let lo=from,hi=to
    for(let j=seg.index;j<layout.segments.length-1;j++){
      const link=layout.links?.[j]
      if(!link)break
      lo=Math.max(link.start,lo-link.d);hi=Math.min(link.end,hi-link.d)
      if(hi<=lo)break
      include(j+1,lo,hi)
    }
    lo=from;hi=to
    for(let j=seg.index-1;j>=0;j--){
      const link=layout.links?.[j]
      if(!link)break
      lo=Math.max(link.start,lo)+link.d;hi=Math.min(link.end,hi)+link.d
      if(hi<=lo)break
      include(j,lo,hi)
    }
  }
  return [...refs.values()].flatMap(union)
}

/** Reuse a record only while all of its visible pieces remain untouched.
 * Moving / resizing / deleting a piece must invalidate the old locations.
 * Records with no visible pieces survive a temporary crop. Undo is immutable. */
export function coverageRecords(masks,layout,previous=[]) {
  const live=new Map(masks.map(m=>[m.id,m]))
  const grouped=new Map(),hidden=[]
  for(const group of previous){
    if(!group.projected.length){hidden.push(group);continue}
    const projected=group.projected.map(m=>live.get(m.id))
    const sameGeometry=group.projected.every((m,i)=>{
      const now=projected[i]
      return now && now.x===m.x && now.y===m.y && now.w===m.w && now.h===m.h
    })
    if(!sameGeometry)continue
    // Recolouring a partially cropped cover is not a resize. Keep its
    // off-screen source rows so resetting the crop reveals no original pixels.
    const style=m=>JSON.stringify([m.color,m.alias,m.role,m.kind])
    const colors=new Set(projected.map(style))
    if(colors.size===1){
      const current={...group,mask:{...group.mask,color:projected[0].color,alias:projected[0].alias,role:projected[0].role,kind:projected[0].kind},projected}
      if(!current.mask.role)delete current.mask.role
      if(!current.mask.kind)delete current.mask.kind
      if(!current.mask.alias)delete current.mask.alias
      for(const m of projected)grouped.set(m.id,current)
      continue
    }
    // Multiple copies were exposed, and one has been deliberately recoloured.
    // A contiguous source anchor intersects at most one projected fragment.
    const bySource=new Map(layout.segments.map(seg=>[seg.frame.id,seg]))
    const sets=new Map()
    for(const m of projected){
      if(!sets.has(style(m)))sets.set(style(m),{mask:m,anchors:[],projected:[]})
      const current=sets.get(style(m))
      current.projected.push(m);grouped.set(m.id,current)
    }
    for(const anchor of group.anchors){
      const seg=bySource.get(anchor.id)
      if(!seg)continue
      const first=seg.y+Math.max(0,anchor.y-seg.top)
      const end=seg.y+Math.min(seg.h,anchor.y+anchor.h-seg.top)
      const source=end>first?projected.find(p=>p.y<end&&p.y+p.h>first):null
      const set=sets.get(style(source??group.mask))??sets.values().next().value
      set.anchors.push(anchor)
    }
  }
  const records=[],seen=new Set()
  for(const m of masks){
    const group=grouped.get(m.id)
    if(group){
      if(!seen.has(group))records.push(group)
      seen.add(group)
    }else records.push({mask:m,anchors:captureMask(m,layout),projected:[m]})
  }
  return records.concat(hidden)
}

export function remapMasks(masks,oldLayout,nextLayout,previous=[]) {
  const out=[],coverage=[]
  const byId=new Map(nextLayout.segments.map(s=>[s.frame.id,s]))
  let clipped=0,extra=0
  for(const group of coverageRecords(masks,oldLayout,previous)){
    const {mask}=group
    // A reorder or append can create a *new* link. Spread first, clip second.
    const anchors=spreadAnchors(group.anchors,nextLayout,mask)
    const pieces=[]
    for(const a of anchors) {
      const seg=byId.get(a.id)
      const from=Math.max(a.y,seg.top)
      const end=Math.min(a.y+a.h,seg.top+seg.h)
      if(end>from)pieces.push({y:seg.y+from-seg.top,h:end-from})
    }
    const projected=union(pieces).map((part,i)=>({...mask,...part,id:i?uid('mask'):mask.id}))
    const pixels=arr=>arr.reduce((n,m)=>n+m.h,0)
    if(pixels(projected)<pixels(group.projected))clipped++
    if(projected.length>group.projected.length)extra+=projected.length-group.projected.length
    out.push(...projected)
    if(anchors.length)coverage.push({mask,anchors,projected})
  }
  return {masks:out,clipped,extra,coverage}
}
/** Geometry can hide an entire group member. It keeps the same label and
 * colour as its visible peers, even when edited from inside a temporary crop. */
export function hiddenMasks(doc){
  return (doc.coverage||[]).filter(r=>!r.projected.length).map(r=>r.mask)
}
export function editAlias(doc,alias,changes){
  const change=m=>m.alias===alias?{...m,...changes}:m
  return {...doc,masks:doc.masks.map(change),coverage:(doc.coverage||[]).map(record=>{
    if(record.projected.length||record.mask.alias!==alias)return record
    return {...record,mask:change(record.mask)}
  })}
}
export function getTrimLimits(frames,seams) {
  if (!frames.length) return {top:0,bottom:0}
  return {
    top:Math.max(0,frames[0].height-1-int(seams[0]?.cutBefore)),
    bottom:Math.max(0,frames.at(-1).height-1-int(seams.at(-1)?.cutAfter))
  }
}
export function documentState({frames,seams,trim={},masks=[],sample=null,needsRecheck=false}) {
  const safe=normalizeSeams(frames,seams)
  const limits=getTrimLimits(frames,safe)
  const top=Math.min(limits.top,int(trim.top))
  const bottom=Math.min(limits.bottom-(frames.length===1?top:0),int(trim.bottom))
  const edges={top,bottom:Math.max(0,bottom)}
  return {frames,seams:safe,trim:edges,masks,coverage:[],marks:[],excerpt:null,design:null,reel:null,layout:makeLayout(frames,safe,edges),sample,needsRecheck}
}
export function resetCoverFrame(design){
  if(!design?.cover?.frame)return design
  const {frame,...cover}=design.cover
  return {...design,cover}
}
export function rebuild(previous,frames,seams,trim) {
  const edges=trim||{
    top:frames[0]?.id===previous.frames[0]?.id?previous.trim.top:0,
    bottom:frames.at(-1)?.id===previous.frames.at(-1)?.id?previous.trim.bottom:0
  }
  const next=documentState({frames,seams,trim:edges,sample:previous.sample,needsRecheck:previous.needsRecheck||previous.masks.length>0})
  const {masks,clipped,extra,coverage}=remapMasks(previous.masks,previous.layout,next.layout,previous.coverage)
  next.masks=masks;next.coverage=coverage
  next.design=previous.design||null;next.styleCast=previous.styleCast||null
  next.marks=remapMarks(previous.marks||[],previous.layout,next.layout)
  const sameRows=previous.layout.segments.length===next.layout.segments.length&&previous.layout.segments.every((s,i)=>{
    const n=next.layout.segments[i]
    return s.frame.id===n.frame.id&&s.top===n.top&&s.h===n.h
  })
  if(sameRows){
    next.excerpt=previous.excerpt||null;next.reel=previous.reel||null
  }else{
    // Omitted rows can contain private information. Never remove an excerpt
    // without gating every output until the user has reviewed the new rows.
    next.design=resetCoverFrame(next.design)
    if(previous.excerpt||previous.excerptReset)next.excerptReset=true
    next.reel=previous.reel||null // Preserve the legacy field without modifying its contents.
  }
  if(previous.excerptReset)next.excerptReset=true
  if(next.marks.length&&!sameRows)next.needsRecheck=true
  return {next,clipped,extra}
}
export function createHistory(initial,maxSize=64,pixelAllowance=105_000_000) {
  let current=initial,trimmed=false
  const prev=[],next=[]
  function trimMemory() {
    const images=new Set()
    let pixels=0
    const count=state=>{
      for(const f of state?.frames||[]) if(!images.has(f.canvas??f)) {
        images.add(f.canvas??f)
        pixels+=f.width*f.height
      }
    }
    count(current)
    for(let i=prev.length-1;i>=0;i--) {
      count(prev[i])
      if(pixels>pixelAllowance || prev.length-i>maxSize) {
        prev.splice(0,i+1);trimmed=true
        break
      }
    }
  }
  return {
    get timeline(){return {states:[...prev,current,...next.slice().reverse()],index:prev.length}},
    get hasTrimmed(){return trimmed},
    jump(index){
      if (!Number.isInteger(index)||index<0||index>prev.length+next.length) return current
      while(prev.length>index){next.push(current);current=prev.pop()}
      while(prev.length<index){prev.push(current);current=next.pop()}
      return current
    },
    get value(){return current},get canUndo(){return !!prev.length},get canRedo(){return !!next.length},
    push(state) {if(state===current) return current;prev.push(current);next.length=0;current=state;trimMemory();return current},
    undo(){if(prev.length){next.push(current);current=prev.pop()}return current},
    redo(){if(next.length){prev.push(current);current=next.pop()}return current},
    reset(state){current=state;trimmed=false;prev.length=next.length=0;return current}
  }
}
export function formatPixels(value) {return Number(value||0).toLocaleString('en-US')}
export function overlapsExisting(rect,masks) {
  return masks.some(m => m.x<=rect.x && m.y<=rect.y &&
    m.x+m.w>=rect.x+rect.w && m.y+m.h>=rect.y+rect.h)
}
