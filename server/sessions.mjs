// One source of truth for the account visible to every page and the editor.
// Reading a session never extends its lifetime. Only explicit activity can.
import {json} from './responses.mjs'

const idleMs=60*60*1000
const idleKey=active=>'owner.idle:'+active.session.id

// network.mjs also limits requests and normalizes zero-byte POSTs.
async function isEmptyCommand(req){
  if(req.bodyUsed)return false
  if(req.body===null)return true
  let reader
  try{
    reader=req.body.getReader()
    for(let i=0;i<8;i++){
      const {done,value}=await reader.read()
      if(done)return true
      if(value?.byteLength!==0)break
    }
    void reader.cancel().catch(()=>{})
  }catch{}finally{reader?.releaseLock()}
  return false
}

export function sessionController({api,store,permit,audit,clock}){
  const check=async headers=>{
    const active=await api.getSession({headers,query:{disableCookieCache:true,disableRefresh:true}})
    if(!active?.user?.emailVerified||!permit(active.user.email)||store.recoveryRequired(active.user.email))return null
    const key=idleKey(active)
    const last=Number(await store.secondaryStorage.get(key))||+new Date(active.session.createdAt)
    const deadline=Math.min(last+idleMs,+new Date(active.session.expiresAt))
    if(!(deadline>clock())){
      await api.signOut({headers,returnHeaders:true})
      await store.secondaryStorage.delete(key)
      audit('idle','expired')
      return null
    }
    return {...active,idleExpiresAt:deadline}
  }
  async function activity(active){
    const now=clock()
    const expiry=+new Date(active.session.expiresAt)
    if(now>=active.idleExpiresAt)return false
    // A receipt can only restrict an existing session. No poll renews it.
    if(active.idleExpiresAt<expiry&&now+idleMs-active.idleExpiresAt>=15000){
      await store.secondaryStorage.set(idleKey(active),String(now),Math.ceil((expiry-now)/1000))
    }
    return true
  }
  async function leave(headers){
    const done=await api.signOut({headers,returnHeaders:true})
    if(!done.response.success || await check(headers))throw Error('Logout not confirmed')
    return done.headers.getSetCookie()
  }
  async function signOut(headers,current){
    const cleared=await leave(headers)
    await store.secondaryStorage.delete(idleKey(current))
    return cleared
  }

  async function command(req,intent){
    const {headers}=req
    if(headers.get('X-Scrollink-Action')!==intent||!await isEmptyCommand(req))return json({ok:false},403)
    const current=await check(headers)
    if(!current)return json({ok:false},401)
    if(intent==='activity')return await activity(current)?json({ok:true}):json({ok:false},401)
    if(intent==='logout')return json({ok:true},200,await signOut(headers,current))
    return json({ok:false},404)
  }
  return {check,activity,leave,signOut,command}
}
