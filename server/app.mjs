// Composition root and routing order. Page delivery never handles account
// submissions; account forms never render the private workspace or an API.
import { readFileSync } from 'node:fs'
import {renderProblem} from '../views/account.mjs'
import { openStore } from './store.mjs'
import {legacyRoutes} from '../product/web/legacy.mjs'
import { publicRoutes,preparePublic } from './public.mjs'
import {identityServices,publicSession} from './identity.mjs'
import {accountRoutes,formAction} from './account-routes.mjs'
import {sessionController} from './sessions.mjs'
import {response,page,json,redirect,markup} from './responses.mjs'

const getFile=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')

// Private, single-process composition. No generic auth API is published.
// Allowlisted HTML forms, three workbench calls and two operator health probes.
export async function createSite({origin,secret,directory,permit,deliver,onFailure=()=>{},onAudit=()=>{},trial=false,publicSupport='',clock=Date.now,blocked=()=>false,policyReady=()=>true}){
  const url=new URL(origin)
  const local=origin.startsWith('http://127.0.0.1:') && url.hostname==='127.0.0.1'
  if(url.origin!==origin || (!local && url.protocol!=='https:') ||
    typeof permit!=='function'||typeof deliver!=='function'||!secret||secret.length<43||
    !directory||(trial&&!local)||typeof blocked!=='function')throw Error('Missing or invalid account configuration')
  // A generic recovery page contains no diagnostics or account details.
  const problem=(status=400)=>page(renderProblem({status,trial}),status,{'Content-Security-Policy':markup})
  const assets={guest:getFile('dist/home.html'),member:getFile('dist/member.html'),workspace:getFile('dist/workspace.html'),client:getFile('views/account-ui.js')}
  const publicPage=preparePublic(getFile,{trial,publicSupport})
  const store=openStore({directory,secret})
  // Single-instance private pilot. Deliberately decouple SMTP round-trip
  // timing from public responses while bounding and tracking the queue.
  let delivery=Promise.resolve(),backlog=0,closed=false
  function send(item){
    if(!permit(item.email))throw Error('Mail outside private pilot')
    if(backlog>=20)throw Error('Delivery queue full')
    backlog++
    const queued=Date.now()
    delivery=delivery.then(async()=>{
      if(Date.now()-queued>120000)throw Error('Mail wait expired')
      await deliver(item)
    }).catch(()=>{audit('notification','unavailable');onFailure('mail')}).finally(()=>{backlog--})
  }
  let api,apiFor
  try {({api,apiFor}=await identityServices({origin,secret,store,send}))}
  catch(e){store.db.close();throw e}
  function audit(action,outcome){
    // Callers pass fixed categories, never arbitrary HTTP or account fields.
    try{onAudit({time:new Date().toISOString(),action,outcome})}catch{}
  }
  function notify(email,type){
    try{send({email,type,at:new Date().toISOString()})}
    catch{onFailure('mail');audit('notification','unavailable')}
  }

  const sessions=sessionController({api,store,permit,audit,clock})
  const accounts=accountRoutes({secure:!local,trial,api,apiFor,store,sessions,permit,blocked,problem,audit,notify})

  async function route(req){
    const {method,headers}=req, target=new URL(req.url)
    if(target.origin!==origin || (headers.has('host')&&headers.get('host')!==url.host))return problem(421)
    const path=target.pathname
    if(!['GET','POST'].includes(method))return problem(405)
    if(method==='POST' && (headers.get('origin')!==origin||
      (headers.has('Sec-Fetch-Site')&&headers.get('Sec-Fetch-Site')!=='same-origin')))return problem(403)
    if(path==='/healthz'||path==='/readyz'){
      if(method!=='GET')return json({ok:false},405)
      const ok=path==='/healthz'||(backlog<20&&store.ready()&&policyReady())
      return json({ok},ok?200:503)
    }
    if(method==='GET'){
      // Static assets and historic bookmarks never create an account flow.
      if(path==='/account-ui.js')return response(assets.client,200,{'Content-Type':'text/javascript; charset=utf-8'})
      if(Object.hasOwn(legacyRoutes,path))return response(null,302,{Location:legacyRoutes[path]})
      if(path==='/'||publicRoutes.includes(path)){
        const member=headers.has('cookie')&&Boolean(await sessions.check(headers))
        return page(path==='/'?(member?assets.member:assets.guest):publicPage(path,member))
      }
      if(path==='/app'||path==='/api/session'){
        const active=await sessions.check(headers)
        if(path==='/app')return active?page(assets.workspace):redirect('/login')
        return active?json({...publicSession(active),idleExpiresAt:active.idleExpiresAt}):json({ok:false},401)
      }
    }
    if(method==='POST'&&(path==='/api/logout'||path==='/api/activity')){
      return sessions.command(req,path.slice(5))
    }
    return accounts(req,path)
  }

  // Serialize identity writes for the one-process SQLite pilot. No SMTP
  // awaits in this queue and no unbounded pileup of password operations.
  let tail=Promise.resolve(),pending=0,requests=0
  function fetch(req){
    if(closed || pending>=32){
      const path=new URL(req.url).pathname
      return Promise.resolve(path==='/healthz'||path==='/readyz'?json({ok:false},503):problem(503))
    }
    ++pending
    const next=tail.then(async()=>{
      if(++requests%40===0)store.purge()
      const result=await route(req)
      if(req.method==='POST'){
        const path=new URL(req.url).pathname
        const op=path==='/api/logout'?'logout':formAction(path)
        // HTTP outcomes, not a statement of address existence or mail receipt.
        if(op){
          const to=result.headers.get('Location')
          const outcome=result.status===429?'limited':result.status>=400?'declined':
            result.status===303?(to==='/app'?'entered':to==='/changed'?'completed':'redirected'):'handled'
          audit(op,outcome)
        }
      }
      return result
    }).catch(e=>{
      audit('service','unavailable')
      onFailure('service')
      return problem(503)
    }).finally(()=>{pending--})
    tail=next.then(()=>{})
    return next
  }

  // Concurrent shutdown signals share the same drain operation. Refuse new
  // work immediately but let accepted requests enqueue their last deliveries.
  let stopping
  async function flush(){await tail;await delivery}
  function close(){
    closed=true
    return stopping??=flush().then(()=>store.db.close())
  }
  return {fetch,flush,close}
}
