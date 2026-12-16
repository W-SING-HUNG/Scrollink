/**
 * A private draft of roles, separate from both editor history and source images.
 * Only finishCast can produce new masks. Skipping a suggestion cannot unmask
 * an existing cover; hidden members retain anchors and follow their group.
 */
import {uid,hiddenMasks,normalizeRect,overlapsExisting} from './core.js'
import {letterCode,aliasColor} from './aliases.js'
import {suggestMasks,groupAvatars} from './privacy.js'
import {suggestNames} from './nickname.js'
import {outfit} from './cast-store.js'
import {manualProblem,overlapsPatch} from './cast-edit.js'
import {createRole,roleInfo,CAST_NAMES} from './roles.js'

const byPosition=(a,b)=>a.y-b.y||a.x-b.x
const labelOf=m=>m.alias||roleInfo(m.role)?.alias
function spareLabel(reserved) {
  let i=0
  return ()=>{
    while(reserved.has(letterCode(i)))i++
    const key=letterCode(i++)
    reserved.add(key)
    return key
  }
}
export function actorRole(a){
  return a.index<0?'':createRole(a.alias,a.index,a)
}
export function actorName(a) {
  return a.index<0?'代号 '+a.alias:a.name||CAST_NAMES[a.index]
}
function nextActor(draft,alias,style){
  const existing=[...draft.cast.values()]
  const taken=new Set(existing.map(m=>m.index))
  const n=existing.length
  let index=0
  while(index<CAST_NAMES.length&&taken.has(index))index++
  if(index===CAST_NAMES.length)index=n%CAST_NAMES.length
  const actor={alias,index,tone:0,prop:0,name:n>=CAST_NAMES.length?alias:'',caption:true,pin:false,...style}
  if(draft.originalOutput==='roles'&&!style)actor.index=-1
  draft.cast.set(alias,actor)
  return actor
}
// Return a letter to its last illustration if still free. A whole-cast
// shuffle may have assigned that illustration to a different speaker.
export function restoreIllustration(draft,a,pack=0){
  if(a.index>=0)return
  const start=pack===1||pack===2?pack*8:0
  const used=new Set([...draft.cast.values()].filter(v=>v!==a).map(v=>v.index))
  const order=CAST_NAMES.map((_,i)=>(start+i)%CAST_NAMES.length)
  if(Number.isInteger(a.lastIndex)&&CAST_NAMES[a.lastIndex])order.unshift(a.lastIndex)
  const unique=order.find(i=>!used.has(i))
  a.index=unique??order[0]
  if(unique==null&&!a.name)a.name=a.alias
}
export function moveOccurrence(draft,row,label) {
  if(!label)label=draft.reserve()
  else if(!draft.cast.has(label))return
  const previous=row.label
  if(!draft.cast.has(label))nextActor(draft,label)
  row.label=label
  row.enabled=true
  if(!draft.icons.some(item=>item.label===previous))draft.cast.delete(previous)
}
/**
 * Append approved locations atomically. Each manually labelled name follows
 * the closest selected occurrence of that artwork; this is only an editing
 * link. No name or identity is derived from the source pixels.
 */
export function addPlacements(doc,draft,{kind,label,boxes}){
  if(!Array.isArray(boxes)||boxes.length===0||boxes.length>181)throw Error('请先确认补选位置。')
  const count=doc.masks.length+draft.icons.filter(i=>!i.prior&&i.enabled).length+
    draft.names.filter(n=>!n.prior&&n.enabled&&(n.plain||n.icon.enabled)).length
  if(count+boxes.length>8192)throw Error('编辑位置太多，请分段处理后重试。')
  const positions=[]
  for(const box of boxes){
    const issue=manualProblem(doc,draft,box,kind,label)
    if(issue)throw Error(issue)
    if(positions.some(r=>overlapsPatch(r,box)))throw Error('补选范围重叠，请重新核对。')
    positions.push({x:box.x,y:box.y,w:box.w,h:box.h})
  }
  if(!label){
    label=draft.reserve()
    nextActor(draft,label)
  }
  const plain=kind==='name'&&label==='solid'
  const members=draft.icons.filter(row=>plain||row.label===label&&row.enabled)
  draft.focusText=undefined
  let focus
  for(const box of positions){
    const row={box,id:uid('mask'),manual:true,enabled:true}
    if(kind==='avatar'){
      row.label=label
      draft.icons.push(row)
      focus??=row
    }else{
      if(members.length)row.icon=members.reduce((a,b)=>Math.abs(a.box.y-box.y)<=Math.abs(b.box.y-box.y)?a:b)
      row.plain=plain
      draft.focusText??=row.id
      draft.names.push(row)
      focus??=row.icon
    }
  }
  draft.icons.sort((a,b)=>byPosition(a.box,b.box))
  draft.names.sort((a,b)=>byPosition(a.box,b.box))
  draft.active=Math.max(0,draft.icons.indexOf(focus))
  return label
}
function shuffle(list,random) {
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1))
    ;[list[j],list[i]]=[list[i],list[j]]
  }
  return list
}
/**
 * Theme assignment never changes a locked design or a typed pseudonym.
 * All 24 illustrations are unique before an overflow group is issued.
 * With more groups, the alias is used as a distinguishing default caption.
 */
export function dressCast(draft,pack,random){
  if(!Number.isInteger(pack)||pack<0||pack>2)return
  const actors=[...draft.cast.values()],open=actors.filter(a=>!a.pin&&a.index>=0)
  const taken=new Set(actors.filter(a=>a.pin).map(a=>a.index))
  const order=[]
  for(let i=0;i<3;i++){
    const ids=Array.from({length:8},(_,k)=>8*((pack+i)%3)+k).filter(k=>!taken.has(k))
    order.push(...(random?shuffle(ids,random):ids))
  }
  if(!order.length)order.push(...Array.from({length:8},(_,i)=>8*pack+i))
  if(random&&order.length>1&&open.length&&open.every((a,i)=>a.index===order[i%order.length]))order.push(order.shift())
  open.forEach((a,i)=>{
    a.index=order[i%order.length];a.tone=0;a.prop=random?Math.floor(random()*7):0
    if(i>=order.length&&!a.name)a.name=a.alias
  })
}
/**
 * The first checked artwork groups inherit the visual-only recipe on a fresh
 * project. Keep the association stable during manual review. Existing role
 * and letter masks, including cropped ones, take priority over a preset.
 */
export function dressPreset(doc,draft,presetActors){
  if(!Array.isArray(presetActors)||!presetActors.length||
     doc.masks.concat(hiddenMasks(doc)).some(m=>m.alias||roleInfo(m.role)))return 0
  const looks=presetActors.slice(0,3).map(outfit)
  if(looks.some(v=>!v))return 0
  const labels=new Set(draft.icons.filter(row=>row.enabled).map(row=>row.label))
  for(const alias of draft.cast.keys())labels.add(alias)
  const people=[...labels].map(label=>draft.cast.get(label))
  const count=Math.min(people.length,looks.length)
  const used=new Set()
  for(let i=0;i<count;i++){
    const a=people[i]
    Object.assign(a,looks[i],{fixedCaption:true})
    used.add(a.index)
  }
  // Do not inadvertently give a fourth speaker the same character if a
  // shared costume happens to replace one of the default slots.
  const assigned=new Set(people.slice(0,count))
  for(const a of draft.cast.values()){
    if(assigned.has(a))continue
    if(used.has(a.index)){
      const spare=CAST_NAMES.findIndex((_,i)=>!used.has(i))
      if(spare>=0)a.index=spare
      else if(!a.name)a.name=a.alias
    }
    used.add(a.index)
  }
  return count
}
export function startDraft(doc,icons,classes,names=[],selectedId){
  const all=hiddenMasks(doc).concat(doc.masks)
  // Once a cast has been committed, a new detection may be one the editor
  // explicitly skipped earlier. Never silently re-enable it on a later edit.
  const revisiting=all.some(m=>m.source==='cast'||roleInfo(m.role))
  const reserved=new Set(all.map(labelOf).filter(Boolean))
  const reserve=spareLabel(reserved)
  const draft={cast:new Map(),icons:[],names:[],reserve,active:0}
  const byGroup=new Map(),styles=new Map(),conflicts=new Set()
  for(let i=0;i<icons.length;i++){
    const id=classes[i],alias=icons[i].alias
    if(!alias||!(id>=0))continue
    if(byGroup.has(id)&&byGroup.get(id)!==alias)conflicts.add(id)
    else byGroup.set(id,alias)
  }
  for(const mask of all){
    const role=roleInfo(mask.role)
    if(role&&mask.alias===role.alias)styles.set(role.alias,{...role,fixedCaption:true})
  }
  // Once a cast is in use, explicit letter-only groups are intentional.
  // Re-opening to edit a different character must not redress them.
  if(styles.size||revisiting)for(const mask of all){
    if(mask.alias&&!styles.has(mask.alias))styles.set(mask.alias,{index:-1,letterColor:mask.color})
  }
  const freshId=()=>uid('mask')
  const byId=new Map(doc.masks.map(m=>[m.id,m]))
  for(let i=0;i<icons.length;i++){
    const m=icons[i],id=classes[i],prior=byId.get(m.id)
    const clear=Number.isInteger(id)&&id>=0&&!conflicts.has(id)
    let label=prior?.alias||(clear&&byGroup.get(id))
    if(!label){
      label=reserve()
      if(clear)byGroup.set(id,label)
    }
    if(!draft.cast.has(label))nextActor(draft,label,styles.get(label))
    const icon={label,id:prior?.id||freshId(),box:m,prior,enabled:!!prior||!revisiting&&clear&&m.score>=.85}
    if(m.id&&m.id===selectedId)draft.active=i
    draft.icons.push(icon)
  }
  // Existing label masks are never discarded or uncovered. Previously
  // solid names may acquire pseudonyms only via a separate opt-in.
  const claimed=new Set()
  for(const box of names){
    const icon=draft.icons[box.avatarIndex]
    if(!icon)continue
    const prior=doc.masks.find(m=>m.kind==='name'&&overlapsExisting(box,[m]))
    if(prior){
      if(claimed.has(prior.id))continue
      claimed.add(prior.id)
    } else if(overlapsExisting(box,doc.masks))continue
    draft.names.push({id:prior?.id||freshId(),box:prior||box,prior,icon,enabled:!!prior?.role})
    if(prior&&prior.id===selectedId)draft.active=box.avatarIndex
  }
  for(const prior of doc.masks){
    if(prior.kind!=='name'||!prior.role||claimed.has(prior.id))continue
    const label=labelOf(prior)
    const options=draft.icons.filter(item=>item.label===label)
    if(!options.length)continue
    const icon=options.reduce((a,b)=>Math.abs(a.box.y-prior.y)<Math.abs(b.box.y-prior.y)?a:b)
    draft.names.push({id:prior.id,box:prior,prior,icon,enabled:true})
    if(prior.id===selectedId)draft.active=draft.icons.indexOf(icon)
  }
  draft.names.sort((a,b)=>byPosition(a.box,b.box))
  if(!draft.icons[draft.active]?.enabled){
    const checked=draft.icons.findIndex(row=>row.enabled)
    if(checked>=0)draft.active=checked
  }
  return draft
}
export async function collectCast(doc,{selectedId,signal,onProgress=()=>{}}={}) {
  const {layout,masks}=doc
  const detected=await suggestMasks(layout,{signal,onProgress:v=>onProgress(.56*v),exclude:masks})
  const selected=masks.find(m=>m.id===selectedId&&m.kind!=='name'&&m.kind!=='qr'&&
    (m.source==='manual'||m.source==='match')&&Math.min(m.w,m.h)>=8&&Math.min(m.w,m.h)/Math.max(m.w,m.h)>=.65)
  const known=masks.filter(m=>m.kind==='avatar'||m.alias||m===selected).map(m=>({...m,kind:'avatar'}))
  const icons=known.concat(detected.filter(m=>m.kind==='avatar')).sort(byPosition)
  const classes=await groupAvatars(layout,icons,{signal,onProgress:v=>onProgress(.56+v*.19)})
  const names=await suggestNames(layout,icons.map((m,i)=>({...m,groupId:classes[i]})),{signal,onProgress:v=>onProgress(.75+v*.25)})
  const draft=startDraft(doc,icons,classes,names,selectedId)
  const tracked=new Set(draft.names.map(n=>n.id))
  for(const prior of masks){
    if(tracked.has(prior.id)||prior.role||prior.kind!=='qr'&&prior.kind!=='name')continue
    draft.names.push({id:prior.id,box:prior,prior,enabled:true,plain:true,qr:prior.kind==='qr'})
    if(prior.id===selectedId)draft.focusText=prior.id
  }
  // A square code is neither a speaker nor a name. The user opts in
  // separately and cannot accidentally replace it with a letter or sticker.
  for(const {kind,x,y,w,h} of detected){
    if(kind!=='qr')continue
    draft.names.push({id:uid('mask'),box:{x,y,w,h},enabled:false,plain:true,qr:true})
  }
  draft.names.sort((a,b)=>byPosition(a.box,b.box))
  return draft
}

const formats=['letters','solid','roles']
export function chooseOutput(draft,mode){
  if(!formats.includes(mode))return false
  // When coming from a letter-only project, introduce illustrations on an
  // explicit switch. Never erase individual choices in a mixed role project.
  if(mode==='roles'&&!draft.illustrated){
    for(const a of draft.cast.values())restoreIllustration(draft,a)
    draft.illustrated=true
  }
  draft.output=mode
  return true
}
export function initializeOutput(doc,draft,mode,presetCount=0){
  const existing=doc.masks.concat(hiddenMasks(doc))
  draft.illustrated=existing.some(m=>!!roleInfo(m.role))
  const prior=draft.illustrated||presetCount?'roles':
    existing.some(m=>m.kind==='avatar')&&!existing.some(m=>m.alias)?'solid':'letters'
  if(!chooseOutput(draft,mode))chooseOutput(draft,prior)
  return draft.output
}
// The simplified editor has no costume picker. Old projects may contain
// a mixture of illustrations, plain masks and letters. Their existing paint
// is authoritative unless a user changes the treatment or group explicitly.
export function prepareReview(doc,draft,requested) {
  draft.originalOutput=initializeOutput(doc,draft)
  draft.originalGroups=new Map()
  const known=new Set(draft.icons.filter(r=>r.prior).map(r=>r.label))
  for(const row of draft.icons){
    if(row.prior&&row.prior.kind==='avatar')draft.originalGroups.set(row.id,row.label)
    if(draft.originalOutput==='roles'&&!row.prior&&!known.has(row.label)){
      draft.cast.get(row.label).index=-1
    }
  }
  for(const row of draft.names)if(row.prior)draft.originalGroups.set(row.id,row.icon?.label)
  if(requested==='solid'||requested==='letters')chooseOutput(draft,requested)
  return draft.output
}
export function chooseGroup(draft,label,on){
  let changed=0
  for(const row of draft.icons){
    if(row.prior||label!=null&&row.label!==label||row.enabled===on)continue
    row.enabled=on
    changed++
  }
  return changed
}
export function groupTitle(draft,a){
  return draft.output==='solid'?'图案 '+a.alias:draft.output==='letters'?'代号 '+a.alias:actorName(a)
}
function coverStyle(mask,a,output='roles') {
  if(output==='solid'){
    // Preserve the user's previous opaque colour when it already is a
    // solid cover. This also makes the old auto-scan flow idempotent.
    if(!mask.role&&!mask.alias&&mask.color&&['avatar','name'].includes(mask.kind))return mask
    const result={...mask,color:'#1b1c1d',source:'cast'}
    if(mask.kind!=='name')result.kind='avatar'
    delete result.alias;delete result.role
    return result
  }
  const role=output==='roles'?actorRole(a):''
  const result={...mask,color:mask.color||aliasColor(a.alias)}
  if(mask.kind==='name'){
    delete result.alias
    if(!role)result.color='#1b1c1d'
  } else {
    result.kind='avatar';result.alias=a.alias
    if(!role){
      if(mask.alias!==a.alias)result.color=a.letterColor||aliasColor(a.alias)
      if(mask.role)result.source='cast'
    }
  }
  if(role)result.role=role
  else delete result.role
  return result
}
/**
 * Keep an original short name readable only once when all the selected
 * appearances already have replacements. Explicit outfit choices win.
 */
export function syncCaptionDefaults(draft){
  const labelled=new Set(draft.names.filter(n=>n.enabled&&!n.plain).map(n=>n.icon))
  const withNames=new Set(),incomplete=new Set()
  for(const row of draft.icons)if(row.enabled){
    if(labelled.has(row))withNames.add(row.label)
    else incomplete.add(row.label)
  }
  for(const a of draft.cast.values())if(a.index>=0&&!a.fixedCaption)
    a.caption=!withNames.has(a.alias)||incomplete.has(a.alias)
}
export function currentBox(draft,row){
  if(row.plain&&row.prior)return row.prior
  if(row.plain)return row.enabled?{id:row.id,...row.box,source:row.qr?'suggest':'manual',kind:row.qr?'qr':'name',color:'#1b1c1d'}:null
  const icon=row.icon||row,actor=draft.cast.get(icon.label)
  if(row.prior&&draft.originalGroups?.get(row.id)===icon.label&&draft.originalOutput===draft.output)return row.prior
  if(!actor||!row.enabled||!icon.enabled)return row.prior||null
  const mask=row.prior||{id:row.id,source:'cast',kind:row.icon?'name':'avatar',
    x:row.box.x,y:row.box.y,w:row.box.w,h:row.box.h}
  return coverStyle(mask,actor,draft.output)
}
const sameLayer=(a,b)=>a===b||a.color===b.color&&a.alias===b.alias&&a.role===b.role&&a.kind===b.kind
export function finishCast(doc,draft) {
  const edits=new Map(),fresh=[],activeLabels=new Set()
  for(const row of [...draft.icons,...draft.names]){
    const mask=currentBox(draft,row)
    if(!mask)continue
    if(row.enabled&&!row.icon&&!row.plain)activeLabels.add(row.label)
    if(row.prior){
      if(!sameLayer(mask,row.prior))edits.set(mask.id,mask)
    } else {
      const box=normalizeRect(mask,doc.layout)
      if(box)fresh.push({...mask,...box})
    }
  }
  const masks=doc.masks.map(m=>edits.get(m.id)||m).concat(fresh)
  const coverage=(doc.coverage||[]).map(record=>{
    if(record.projected.length||draft.originalGroups&&draft.originalOutput===draft.output)return record
    const label=labelOf(record.mask)
    if(!label||!activeLabels.has(label))return record
    const actor=draft.cast.get(label)
    return actor?{...record,mask:coverStyle(record.mask,actor,draft.output)}:record
  })
  const focused=draft.icons[draft.active]
  const text=draft.names.find(n=>n.id===draft.focusText&&n.enabled&&(n.plain||n.icon.enabled))
  const selectedId=text?.id||(focused?.enabled?focused.id:fresh[0]?.id||edits.keys().next().value)
  return {masks,coverage,selectedId,added:fresh.length,updated:edits.size}
}
