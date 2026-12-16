import {documentState,coverageRecords} from './core.js'
import {planImport,inspectImage,decodePlan,LIMITS,pixelBudget} from './imports.js'
import {encodeArchive,decodeArchive} from './archive.js'
import {sanitizeMarks} from './marks.js'
import {sanitizeRole,roleInfo} from './roles.js'
import {normalizeDesign} from './design.js'
import {normalizeExcerpt} from './excerpt.js'
import {normalizeReel,normalizeStyleCast} from './legacy-fields.js'

class InvalidProject extends Error {}
const fail=()=>{throw new InvalidProject('编辑记录不完整或版本不兼容，请选择其他项目副本。')}
const uint=(v,high=393216,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=high
const idOK=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)
const text=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,n):''
const list=(a,n)=>{if(!Array.isArray(a)||a.length>n)fail();return a}
function unique(arr){
  const set=new Set(arr.map(m=>m.id))
  if(set.size!==arr.length)fail()
  return set
}
function readMask(m,layout) {
  if(!m||!idOK(m.id)||!uint(m.x,layout.width-1)||!uint(m.y,layout.height-1)||
     !uint(m.w,layout.width-m.x,1)||!uint(m.h,layout.height-m.y,1)||
     typeof m.color!=='string'||!/^#[a-f0-9]{6}$/i.test(m.color))fail()
  const out={id:m.id,x:m.x,y:m.y,w:m.w,h:m.h,color:m.color.toLowerCase(),
    source:['manual','match','suggest','name','cast'].includes(m.source)?m.source:'manual'}
  if(['avatar','qr','match','name'].includes(m.kind))out.kind=m.kind
  if(m.alias!=null&&m.alias!==''){
    if(typeof m.alias!=='string'||!/^[A-Z]{1,4}$/.test(m.alias))fail()
    out.alias=m.alias
  }
  if(m.role){
    out.role=sanitizeRole(m.role)
    if(!out.role||!['avatar','name'].includes(m.kind))fail()
    if(m.kind==='avatar'?out.alias!==roleInfo(out.role).alias:!!out.alias)fail()
  }
  return out
}
function readSeam(v){
  if(!v||!uint(v.cutBefore,16384)||!uint(v.cutAfter,16384)||
     !['auto','none','review','duplicate','manual'].includes(v.status))fail()
  const s={cutBefore:v.cutBefore,cutAfter:v.cutAfter,status:v.status,
    confidence:Number.isFinite(v.confidence)?v.confidence:0,reason:text(v.reason,180)}
  if(v.match){
    const {d,top,bottom,lo,hi,method}=v.match
    if(![d,top,bottom,lo,hi].every(x=>uint(x,16384)))fail()
    s.match={d,top,bottom,lo,hi,method:method==='foreground'?'foreground':'rows'}
  }
  return s
}
/** Deserialise only known safe, finite geometry. Never replace the current
 * document with a partial load or silently drop a malformed privacy layer. */
export function restoreState(raw) {
  return checkedState(raw,pixelBudget())
}
function checkedState(raw,budget) {
  if(raw?.format!==2||!raw.frames?.length)fail()
  const frames=list(raw.frames,24).map(f=>{
    if(!f||!idOK(f.id)||f.width!==raw.frames[0].width)fail()
    return {id:f.id,name:text(f.name,240)||'图片',width:f.width,height:f.height}
  })
  const {pixels}=planImport(frames,[],LIMITS.pixels)
  if(pixels>budget)throw new Error('项目超过当前窗口或设备的像素上限。请放宽窗口，或在内存充足的电脑上打开项目。')
  unique(frames)
  const seams=list(raw.seams,23).map(readSeam)
  if(seams.length!==frames.length-1||!uint(raw.trim?.top)||!uint(raw.trim?.bottom))fail()
  const state=documentState({frames,seams,trim:raw.trim,needsRecheck:!!raw.needsRecheck})
  if(seams.some((s,i)=>s.cutBefore!==state.seams[i].cutBefore||s.cutAfter!==state.seams[i].cutAfter)||
     raw.trim.top!==state.trim.top||raw.trim.bottom!==state.trim.bottom)fail()
  const {layout}=state, originalById=new Map(frames.map(f=>[f.id,f]))
  state.masks=list(raw.masks,8192).map(m=>readMask(m,layout))
  const unseen=unique(state.masks),byId=new Map(state.masks.map(m=>[m.id,m]))
  const allRows={width:layout.width,height:24*16384}
  state.coverage=list(raw.coverage,8192).map(c=>{
    const mask=readMask(c?.mask,allRows)
    const projected=list(c.projected,8192).map(id=>{
      if(!unseen.delete(id))fail()
      return byId.get(id)
    })
    const anchors=list(c.anchors,512).map(a=>{
      const f=originalById.get(a?.id)
      if(!f||!uint(a.y,f.height-1)||!uint(a.h,f.height-a.y,1))fail()
      return {id:f.id,y:a.y,h:a.h}
    })
    if(!anchors.length)fail()
    return {mask,projected,anchors}
  })
  if(unseen.size)fail()
  state.marks=sanitizeMarks(raw.marks,layout)
  state.design=normalizeDesign(raw.design)
  state.excerpt=normalizeExcerpt(raw.excerpt,layout)
  state.excerptReset=!!raw.excerptReset
  state.reel=normalizeReel(raw.reel)
  state.styleCast=normalizeStyleCast(raw.styleCast)
  if((raw.design&&!state.design)||(raw.excerpt&&!state.excerpt)||(raw.reel&&!state.reel))fail()
  return state
}
export function projectManifest(doc){
  const {layout,masks,trim,frames,seams,needsRecheck,marks,design,excerpt,reel,excerptReset}=doc
  const coverage=coverageRecords(masks,layout,doc.coverage||[]).map(g=>({
    mask:g.mask,anchors:g.anchors,projected:g.projected.map(m=>m.id)
  }))
  const state={format:2,frames:frames.map(({id,name,width,height})=>({id,name,width,height})),
    seams,trim,masks,coverage,needsRecheck,marks:marks||[],design,excerpt,excerptReset,reel,styleCast:doc.styleCast}
  // Resizing a tab must not strand an existing edit. Saving validates
  // already-allocated frames against the format limit, not the current
  // viewport. Opening still checks the local budget before decoding images.
  try{checkedState(state,LIMITS.pixels)}
  catch(error){
    if(error instanceof InvalidProject)throw new Error('编辑记录不完整，请检查最近的修改后再保存。')
    throw error
  }
  return state
}
export async function saveArchive(doc,password,options) {
  return encodeArchive(projectManifest(doc),doc.frames,password,options)
}
export async function openArchive(file,password,options={}) {
  const rasters=[]
  try{
    return await decodeArchive(file,password,restoreState,async(state,bytes,i)=>{
      const meta=inspectImage(bytes.buffer)
      const f=state.frames[i]
      if(meta.format!=='PNG'||meta.width!==f.width||meta.height!==f.height)fail()
      const item={...meta,name:f.name,file:new Blob([bytes],{type:'image/png'})}
      const [decoded]=await decodePlan(planImport([item]),{signal:options.signal})
      rasters.push(decoded.canvas)
      f.canvas=decoded.canvas
    },options)
  }catch(error){
    for(const canvas of rasters){canvas.width=canvas.height=1}
    throw error
  }
}
