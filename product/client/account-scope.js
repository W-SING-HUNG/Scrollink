/** Device preferences are not credentials. Scope tokens exist in this tab
 * only; on the hosted build they are supplied by the validated server view.
 * Changes revoke stale adapters and never copy a legacy namespace silently.
 */
const localKeys=new Set(['scrollink:costumes:v1','scrollink:designs:v1'])
let scope=typeof document==='undefined'?'device':'locked',epoch=0
const observers=new Set()
export function scopeId(){return scope}
export function scopeEpoch(){return epoch}
export function subscribeScope(fn){observers.add(fn);return ()=>observers.delete(fn)}
export function setScope(next){
  if(typeof next!=='string'||!(/^(?:locked|device|acct\.[a-f0-9]{48})$/.test(next)))throw new Error('本机工作台暂时不可用。')
  if(scope===next)return
  const previous=scope
  scope=next;epoch++
  for(const fn of observers){try{fn(next,previous)}catch{}}
}
export function storageKey(key){
  if(!localKeys.has(key)||scope==='locked')throw new Error('请先确认登录状态。')
  return 'scrollink:v4:'+scope+':'+key.slice(10)
}
export function scopedStorage(){
  const current=scope,version=epoch
  if(current==='locked')return null
  let db
  try{db=globalThis.localStorage}catch{return null}
  if(!db)return null
  function key(k){
    if(scope!==current||epoch!==version)throw new Error('登录状态已变更，请重新打开工作台。')
    return storageKey(k)
  }
  return Object.freeze({
    getItem:k=>db.getItem(key(k)),
    setItem:(k,v)=>db.setItem(key(k),v),
    removeItem:k=>db.removeItem(key(k))
  })
}

// Read-only source. A verified local workspace must explicitly choose
// to copy a legacy preference; the original key is never removed.
export function legacyPreferences(){
  const version=epoch
  return Object.freeze({getItem:k=>{
    if(!localKeys.has(k)||scope==='locked'||version!==epoch)throw new Error('账户已切换，请重新打开工作台。')
    return globalThis.localStorage?.getItem(k)??null
  }})
}
