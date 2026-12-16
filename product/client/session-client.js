/** Identity comes only from the standalone, same-origin account service.
 * Project labels, images, archives and passwords never enter these requests. */
function jsonType(res){return /^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')||'')}
export function parseSession(raw){
  const utc=x=>Number.isSafeInteger(x)&&x>0&&x<=8640000000000000
  if(raw?.schema!==1||raw.provider!=='scrollink'||raw.sync!==false||typeof raw.scope!=='string'||!/^acct\.[a-f0-9]{48}$/.test(raw.scope)
    ||raw.mode!=='browser'||!utc(raw.createdAt)||!utc(raw.expiresAt)||raw.createdAt>=raw.expiresAt)throw Error('会话不可用')
  const text=(x,n)=>typeof x==='string'?Array.from(x).slice(0,n).join('').trim():''
  // The workbench shows only an initial and masked address. A full email
  // belongs on the account page, not above a screenshot someone may share.
  const initial=text(raw.name,1),masked=text(raw.maskedMail,258)
  return Object.freeze({scope:raw.scope,name:/^[\p{L}\p{N}]$/u.test(initial)?initial:'我',
    maskedMail:/^[^\s@]\u2022{3}@[^\s@]+$/u.test(masked)?masked:'',
    mode:raw.mode,expiresAt:raw.expiresAt,createdAt:raw.createdAt,
    idleExpiresAt:utc(raw.idleExpiresAt)?Math.min(raw.idleExpiresAt,raw.expiresAt):raw.expiresAt})
}
export async function readSession(signal){
  const res=await fetch('/api/session',{method:'GET',mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'manual',referrerPolicy:'no-referrer',headers:{Accept:'application/json'},signal})
  if(res.status===401||res.status===403||res.type==='opaqueredirect')return null
  if(!res.ok)throw Error('暂时不能确认登录状态')
  if(!jsonType(res))return null
  return parseSession(await res.json())
}
// Non-CORS POSTs with no-referrer can present a null Origin. Keep the
// same-origin check intact and exclude the page path and query string.
export async function endSession(signal,onFailure=()=>{}){
  const res=await fetch('/api/logout',{method:'POST',mode:'same-origin',credentials:'same-origin',cache:'no-store',redirect:'manual',referrerPolicy:'strict-origin',headers:{Accept:'application/json','X-Scrollink-Action':'logout'},signal})
  if(res.status===200&&jsonType(res)){
    try{if((await res.json())?.ok===true)return true}catch{}
  }
  onFailure(res.status===403?'declined':res.status===401||res.type==='opaqueredirect'?'signin':
    res.status>=500?'service':'invalid')
  return false
}
// Only trusted interaction in an unlocked foreground tab requests a renewal.
// The server decides expiry. Polls, page focus and animation do not renew it.
// No event content, location, coordinates, project or image data leave here.
export function trackActivity({target,signal,ready,refresh,clock=Date.now}){
  let after=0,busy=false
  async function pulse(event){
    if(!event.isTrusted||target.hidden||signal.aborted||!ready()||busy||clock()<after)return
    if(event.type==='pointermove'&&!event.buttons)return
    if(event.type==='keydown'&&event.repeat)return
    busy=true
    after=clock()+60000
    const controller=new AbortController()
    const stop=()=>controller.abort()
    const timer=setTimeout(stop,10000)
    signal.addEventListener('abort',stop,{once:true})
    try{
      const res=await fetch('/api/activity',{method:'POST',mode:'same-origin',credentials:'same-origin',cache:'no-store',
        redirect:'manual',referrerPolicy:'strict-origin',headers:{Accept:'application/json','X-Scrollink-Action':'activity'},signal:controller.signal})
      if(!signal.aborted&&ready()&&!target.hidden&&(!res.ok||!jsonType(res)||(await res.json())?.ok!==true))refresh()
    }catch{
      // Ignore delayed acknowledgement. The authoritative session check
      // already runs on foreground, near the deadline and on a timer.
      after=clock()+15000
    }finally{
      clearTimeout(timer)
      signal.removeEventListener('abort',stop)
      busy=false
    }
  }
  for(const type of ['pointerdown','keydown','wheel','touchstart','pointermove','pointerup','input']){
    target.addEventListener(type,pulse,{signal,passive:true,capture:true})
  }
}

// State machine is shared with isolated tests. Never restore another scope
// into a live editor, even if a prior session response arrives late.
export function sessionMonitor({read,accept,interrupt,changed}){
  let owner='',sequence=0,current=null,started=false,ended=false
  function cancel(){
    sequence++
    current?.abort()
    current=null
  }
  function revoke(reason='expired'){
    if(ended)return
    if(reason==='leaving')ended=true
    cancel()
    interrupt(reason)
  }
  async function verify(){
    if(ended)return false
    cancel()
    const seq=sequence,controller=new AbortController()
    current=controller
    const timer=setTimeout(()=>controller.abort(),12000)
    // A tab moving to the background should immediately finish its old
    // check, even if the underlying transport is slow to observe abort().
    let identity,stop
    const aborted=new Promise((resolve,reject)=>{
      stop=()=>reject(new Error('已取消检查'))
      controller.signal.addEventListener('abort',stop,{once:true})
    })
    try{identity=await Promise.race([read(controller.signal),aborted])}catch{
      if(seq===sequence)interrupt('offline')
      return false
    }finally{
      clearTimeout(timer)
      controller.signal.removeEventListener('abort',stop)
      if(seq===sequence)current=null
    }
    if(seq!==sequence)return false
    if(!identity){interrupt('expired');return false}
    if(started&&owner!==identity.scope){
      ended=true;changed()
      return false
    }
    const initial=!started
    owner=identity.scope;started=true
    accept(identity,initial)
    return true
  }
  return {verify,revoke,cancel,get pending(){return !!current},get ended(){return ended}}
}
