/** An explicit-save library. Only plain labels and sealed project blobs.
 * Store separately so listing a shelf never allocates the image payloads.
 * Writes compare a revision token in the same transaction to avoid replacing
 * a newer copy when two editors are open. */
import {scopeId,scopeEpoch,subscribeScope} from './account-scope.js'
const legacy='scrollink-projects-v2'
const changed=()=>new Error('工作区已变化，请重新打开项目。')
function assertCurrent(info,expected=scopeId()){
  if(scopeId()==='locked'||(info&&info.scope!==expected))throw changed()
}
export function projectSpace(){
  assertCurrent(null)
  return 'scrollink-projects-v4:'+scopeId()
}
const LABELS='labels', BLOBS='sealed'
const blocked='浏览器未允许保存项目。请下载加密项目文件，或换一个非隐私窗口。'
const stale='这份项目已被别处更新或删除。请另存一份，以免覆盖。'
const nameTaken='已有同名项目，请换一个名称。'
export const localName=name=>String(name||'').trim().normalize('NFC')
  .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g,'')
  .slice(0,48).replace(/[\uD800-\uDBFF]$/,'').replace(/[. ]+$/,'').trim()
// The same rules are used by the library's “make a copy” button and by
// concurrent saves. Only the small label records are inspected, never blobs.
export function copyLabel(name,records){
  const label=localName(name)
  const base=label.replace(/ · 副本(?: \d+)?$/,'')
  const used=new Set(records.map(item=>localName(item.name)))
  used.add(label)
  for(let n=1;;n++){
    const end=n===1?' · 副本':' · 副本 '+n
    const head=base.slice(0,48-end.length).replace(/[\uD800-\uDBFF]$/,'').trim()
    const proposed=head+end
    if(!used.has(proposed))return proposed
  }
}
export function resolveProjectName(name,records,previous=null){
  const next=localName(name)
  if(!next)throw new Error('项目名不能留空，请使用文字或数字。')
  // Old versions allowed duplicate names. Updating the exact same named
  // revision must still be possible without a forced rename or migration.
  if((previous&&localName(previous.name)===next)||!records.some(r=>localName(r.name)===next))return next
  if(previous)throw new Error(nameTaken)
  return copyLabel(next,records)
}
function friendly(error) {
  return new Error(error?.name==='QuotaExceededError'?'本机存储空间不足。请下载加密项目文件或释放空间。':blocked)
}
function connection(DB) {
  return new Promise((resolve,reject)=>{
    let req,expired=false
    const fail=()=>{expired=true;reject(new Error(blocked))}
    try{req=indexedDB.open(DB,1)}catch{return fail()}
    req.onerror=req.onblocked=fail
    req.onupgradeneeded=()=>{
      const db=req.result
      if(!db.objectStoreNames.contains(LABELS))db.createObjectStore(LABELS,{keyPath:'id'})
      if(!db.objectStoreNames.contains(BLOBS))db.createObjectStore(BLOBS)
    }
    req.onsuccess=()=>{
      const db=req.result
      if(expired){db.close();return}
      db.onversionchange=()=>db.close()
      resolve(db)
    }
  })
}
async function execute(names,mode,run,old=false){
  assertCurrent(null)
  if(old&&mode!=='readonly')throw changed()
  const epoch=scopeEpoch()
  const db=await connection(old?legacy:projectSpace())
  let stop
  try{
    return await new Promise((resolve,reject)=>{
      if(epoch!==scopeEpoch())return reject(changed())
      let result,error
      const tx=db.transaction(names,mode)
      stop=subscribeScope(()=>{error=changed();try{tx.abort()}catch{}})
      tx.onabort=()=>reject(error||friendly(tx.error))
      tx.oncomplete=()=>epoch===scopeEpoch()?resolve(result):reject(changed())
      const failed=e=>{error=e;try{tx.abort()}catch{reject(error)}}
      try{run(tx,value=>{result=value},failed)}catch(e){failed(friendly(e))}
    })
  }catch(e){
    if(e instanceof Error&&/[\u3400-\u9fff]/.test(e.message))throw e
    throw friendly(e)
  }finally{stop?.();db.close()}
}
export async function listProjects(){
  return execute([LABELS],'readonly',(tx,done)=>{
    const req=tx.objectStore(LABELS).getAll()
    req.onsuccess=()=>done(req.result.filter(x=>x.scope===scopeId()).sort((a,b)=>b.updated-a.updated))
  })
}
// Never enumerate or claim pre-account records on application startup.
// Explicit inspection reveals only plaintext labels. The sealed source stays
// untouched and the project password is still needed before copying it.
export function listLegacyProjects(){
  return execute([LABELS],'readonly',(tx,done)=>{
    const req=tx.objectStore(LABELS).getAll()
    req.onsuccess=()=>done(req.result.filter(x=>x&&!x.scope&&typeof x.name==='string'&&x.id&&x.revision).map(row=>({...row,scope:'legacy'})).sort((a,b)=>b.updated-a.updated))
  },true)
}
export async function readProject(info){
  assertCurrent(info)
  return readBlob(info,false)
}
export async function readLegacyProject(info){
  assertCurrent(info,'legacy')
  return readBlob(info,true)
}
function readBlob(info,old){
  return execute([LABELS,BLOBS],'readonly',(tx,done,fail)=>{
    const req=tx.objectStore(LABELS).get(info.id)
    req.onsuccess=()=>{
      if(!req.result||(old?!!req.result.scope:req.result.scope!==scopeId())||req.result.revision!==info.revision)return fail(new Error(stale))
      const blob=tx.objectStore(BLOBS).get(info.id)
      blob.onsuccess=()=>blob.result?done(blob.result):fail(new Error(stale))
    }
  },old)
}
function compareAndSet(info,previous,seal){
  assertCurrent(previous);assertCurrent(info)
  return execute([LABELS,BLOBS],'readwrite',(tx,done,fail)=>{
    const index=tx.objectStore(LABELS),files=tx.objectStore(BLOBS)
    // Resolve the name inside the same serialized write transaction.
    // A save in another tab can finish while this tab is encrypting.
    const req=seal?index.getAll():index.get(info.id)
    req.onsuccess=()=>{
      const current=seal?req.result.find(r=>r.id===info.id):req.result
      if(previous?(!current||current.scope!==scopeId()||current.revision!==previous.revision):current)return fail(new Error(stale))
      if(seal)try{info.name=resolveProjectName(info.name,req.result,current)}
      catch(e){return fail(e)}
      try{
        if(seal){index.put(info);files.put(seal,info.id)}
        else{index.delete(info.id);files.delete(info.id)}
        done(info)
      }catch(e){fail(friendly(e))}
    }
  })
}
const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
export async function putProject(name,seal,previous=null) {
  if(!(seal instanceof Blob)||!seal.size)throw new Error('无法保存空项目。')
  assertCurrent(previous)
  const now=Date.now()
  const info={schema:4,scope:scopeId(),id:previous?.id||newId(),name,revision:newId(),baseRevision:previous?.revision||null,created:previous?.created||now,updated:now,bytes:seal.size}
  return compareAndSet(info,previous,seal)
}
export async function deleteProject(info){return compareAndSet(info,info,null)}

/** Metadata-only changes never read or rewrite a sealed image. Changing the
 * revision invalidates an outdated editor, just like an overwrite. */
export async function renameProject(previous,name){
  assertCurrent(previous)
  return execute([LABELS],'readwrite',(tx,done,fail)=>{
    const labels=tx.objectStore(LABELS),request=labels.getAll()
    request.onsuccess=()=>{
      const current=request.result.find(r=>r.id===previous.id)
      if(!current||current.scope!==scopeId()||current.revision!==previous.revision)return fail(new Error(stale))
      try{name=resolveProjectName(name,request.result,current)}catch(e){return fail(e)}
      const info={...current,name,baseRevision:current.revision,revision:newId(),updated:Date.now()}
      try{labels.put(info);done(info)}catch(e){fail(friendly(e))}
    }
  })
}
