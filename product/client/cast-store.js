/**
 * Explicitly starred visual settings only. Never serialize the actor, role
 * string, image, project name, short name, alias, lock or source coordinates.
 */
import {CAST_NAMES,CAST_TONES,CAST_PROPS} from './roles.js'
import {scopedStorage,scopeId,scopeEpoch} from './account-scope.js'

const KEY='scrollink:costumes:v1'
const LIMIT=16
export function outfit(value) {
  if(!value||typeof value!=='object')return null
  const {index,tone,caption,prop}=value
  if(!Number.isInteger(index)||!CAST_NAMES[index]||
     !Number.isInteger(tone)||!CAST_TONES[tone]||
     !Number.isInteger(prop)||!CAST_PROPS[prop]||typeof caption!=='boolean')return null
  return {index,tone,prop,caption}
}
export function sameOutfit(a,b) {
  return !!(a&&b&&a.index===b.index&&a.tone===b.tone&&a.prop===b.prop&&a.caption===b.caption)
}
export function makeOutfitStore(resolve=scopedStorage,currentScope=scopeId,epoch=scopeEpoch) {
  let ephemeral=[],owner,version
  function read(){
    const next=currentScope(),stamp=epoch()
    // Clear tab-only items even on A → B → A with no intervening read.
    if(next!==owner||stamp!==version){
      ephemeral=[];owner=next;version=stamp
    }
    if(owner==='locked')return {db:null,items:[]}
    try {
      const db=resolve()
      if(!db)return {db:null,items:[]}
      const raw=db.getItem(KEY)||'[]'
      if(raw.length>12000)return {db:null,items:[]}
      const saved=JSON.parse(raw)
      if(!Array.isArray(saved))return {db:null,items:[]}
      const items=[]
      for(const row of saved.slice(0,LIMIT)){
        const item=outfit(row)
        if(item&&!items.some(i=>sameOutfit(i,item)))items.push(item)
      }
      return {db,items}
    }catch {return {db:null,items:[]}}
  }
  function list(){
    const {items}=read()
    return ephemeral.filter(e=>!items.some(i=>sameOutfit(i,e))).map(e=>({...e,temporary:true})).concat(items)
  }
  function change(value,on){
    const item=outfit(value)
    if(!item)throw Error('请先选择一款插画。')
    const {db,items}=read()
    if(owner==='locked')throw Error('请先确认工作区，再调整收藏。')
    const at=items.findIndex(i=>sameOutfit(i,item))
    const tempIndex=ephemeral.findIndex(i=>sameOutfit(i,item))
    if(on){
      if(at!==-1||tempIndex!==-1)return {persistent:at!==-1}
      if(items.length+ephemeral.length>=LIMIT)throw Error('最多收藏 16 款，请先取消一款收藏。')
      if(db){
        try {db.setItem(KEY,JSON.stringify([item,...items]));return {persistent:true}}
        catch { /* The current tab can retain a selection when storage is full. */ }
      }
      ephemeral.unshift(item)
      return {persistent:false}
    }
    if(at!==-1){
      items.splice(at,1)
      try{
        if(items.length)db.setItem(KEY,JSON.stringify(items))
        else db.removeItem(KEY)
      }catch {throw Error('未能取消收藏，请检查浏览器的存储设置。')}
    }else if(!db&&tempIndex===-1)throw Error('浏览器存储暂不可用，请稍后再试。')
    if(tempIndex!==-1)ephemeral.splice(tempIndex,1)
    return {persistent:at!==-1}
  }
  return {list,change}
}
export const outfitStore=makeOutfitStore()
