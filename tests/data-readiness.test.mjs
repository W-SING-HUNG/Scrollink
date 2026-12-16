// Isolated ordinary-user rehearsals only. All mail goes to ./fixture.mjs,
// never SMTP. No credential, message body, session or project bytes in logs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes} from 'node:crypto'
import {pilot,register,login,makePassword} from './fixture.mjs'
import {publicRoutes} from '../server/public.mjs'
import {parseSession} from '../product/client/session-client.js'
import {setScope,storageKey} from '../product/client/account-scope.js'
import {projectSpace} from '../product/client/project-store.js'
import {encodeArchive,decodeArchive} from '../product/client/archive.js'

const first='artist-a@example.invalid',second='artist-b@example.invalid'
const invited=email=>[first,second].includes(email)
const profile=async browser=>{
 const r=await browser.request('/api/session')
 assert.equal(r.status,200)
 assert.ok(!r.html.includes(first)&&!r.html.includes(second))
 return parseSession(JSON.parse(r.html))
}
const keys=identity=>{
 setScope(identity.scope)
 const shelf=projectSpace(),designs=storageKey('scrollink:designs:v1')
 setScope('locked')
 return {shelf,designs}
}
const checks=async (browser,member)=>{
 const paths=['/',...publicRoutes]
 assert.deepEqual([...paths].sort(),['/','/demo','/examples','/help','/privacy'])
 for(const path of paths){
  const {status,html,headers}=await browser.request(path)
  assert.equal(status,200,path)
  assert.ok(headers.get('cache-control')?.includes('no-store'),path)
  assert.ok(!headers.has('set-cookie'),path)
  assert.ok(!html.includes(first)&&!html.includes(second),path)
  assert.ok(!/<form\b|name="csrf"|type="file"|data-runtime="site"/i.test(html),path)
  assert.equal(html.includes('href="/login"'),!member,path)
  assert.equal(html.includes('href="/app"'),member,path)
  // The demo may have just one principal action. The public documents
  // carry a separate account shortcut. Neither contains personal records.
  if(path!=='/demo'||!member)assert.equal(html.includes('href="/account"'),member,path)
 }
}
test('The five public pages survive sign-in and ordinary expiry without attaching account details',async t=>{
 let offset=0
 const f=await pilot({permit:invited,clock:()=>Date.now()+offset})
 t.after(()=>f.site.close())
 const b=f.browser()
 await checks(b,false)
 for(const p of ['/app','/account'])assert.equal((await b.request(p)).location,'/login')
 await register(f,b,first,makePassword(),true)
 await checks(b,true)
 const desk=await b.request('/app')
 assert.equal(desk.status,200)
 assert.ok(!desk.html.includes(first))
 const before=await profile(b)
 offset=61*60000
 await checks(b,false)
 for(const p of ['/app','/account'])assert.equal((await b.request(p)).location,'/login')
 assert.equal((await b.request('/api/session')).status,401)
 assert.ok(before.scope&&f.messages.length===1&&f.events.length===0)
})

test('Two invited accounts with identical masked labels retain separate project keys over cold database reopen and password change',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'scrollink-identity-14-'))
 const local={secret:randomBytes(48).toString('base64url'),directory,permit:invited}
 const passA=makePassword(),passB=makePassword(),changed=makePassword(),projectKey=makePassword()
 let f
 try{
  f=await pilot(local)
  const a=f.browser(),b=f.browser()
  await register(f,a,first,passA,true)
  await register(f,b,second,passB)
  const left=await profile(a),right=await profile(b)
  assert.ok(left.maskedMail===right.maskedMail&&left.scope!==right.scope)
  const l=keys(left),r=keys(right)
  assert.ok(l.shelf!==r.shelf&&l.designs!==r.designs)
  const px=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4H272HwAGcQKM5C5ibAAAAABJRU5ErkJggg==','base64')
  const frame={width:1,height:1,id:randomBytes(16).toString('hex')}
  // The actual project envelope stays here in RAM. No browser database or cloud sync is assumed.
  const sealed=await encodeArchive({frames:[frame]},[frame],projectKey,{render:()=>new Blob([px],{type:'image/png'})})
  assert.ok(f.messages.length===2&&f.events.length===0)
  await f.site.close()
  f=null
  f=await pilot(local)
  const old=f.browser(),other=f.browser(),third=f.browser()
  await login(old,first,passA)
  await login(other,second,passB,true)
  await login(third,first,passA,true)
  assert.ok((await profile(old)).scope===left.scope)
  assert.ok((await profile(other)).scope===right.scope)
  const own=await other.request('/account')
  assert.ok(own.html.includes(second)&&!own.html.includes(first))
  assert.equal((await old.request('/account/change')).status,200)
  assert.equal((await old.post('change',{currentPassword:passA,newPassword:changed})).location,'/changed')
  for(const client of [old,third])assert.equal((await client.request('/api/session')).status,401)
  assert.ok(keys(await profile(other)).shelf===r.shelf)
  await login(old,first,changed)
  const back=keys(await profile(old))
  assert.ok(back.shelf===l.shelf&&back.designs===l.designs)
  let images=0
  const state=await decodeArchive(sealed,projectKey,v=>v,(_,data)=>{
   assert.ok(Buffer.from(data).equals(px));images++
  })
  assert.ok(state.frames[0].id===frame.id&&images===1)
  assert.equal((await other.request('/logout')).status,200)
  assert.equal((await other.post('logout')).location,'/login')
  assert.equal((await other.request('/app')).location,'/login')
  assert.ok((await profile(old)).scope===left.scope)
  assert.equal(f.messages.length,1)
  assert.ok(f.messages[0].type==='password-changed'&&f.messages[0].email===first)
  assert.equal(f.events.length,0)
 }finally{
  setScope('locked')
  try{await f?.site.close()}finally{rmSync(directory,{recursive:true,force:true})}
 }
})

test('Account continuity follows the current invitation list and not a displayed email initial',async t=>{
 const permitList=new Set([first,second])
 const f=await pilot({permit:email=>permitList.has(email)})
 t.after(()=>f.site.close())
 const a=f.browser(),b=f.browser()
 await register(f,a,first,makePassword())
 await register(f,b,second,makePassword())
 const other=await profile(b)
 // A synthetic operator changes the fixture's policy, not any real installation.
 permitList.delete(first)
 assert.equal((await a.request('/app')).location,'/login')
 assert.equal((await a.request('/account')).location,'/login')
 assert.equal((await a.request('/api/session')).status,401)
 assert.ok((await profile(b)).scope===other.scope)
 assert.equal(f.messages.length,2)
})

test('A simulated notification outage is logged, not confused with policy freshness, sign-in or proof of delivery',async t=>{
 let current=true
 const events=[]
 const f=await pilot({permit:invited,policyReady:()=>current,onAudit:event=>events.push(event)})
 t.after(()=>f.site.close())
 // Replace only the fixture's array collector; no transport is created.
 Object.defineProperty(f.messages,'push',{value:()=>{throw Error('Test delivery unavailable')}})
 const b=f.browser()
 const status=async path=>(await b.request(path)).status
 assert.equal(await status('/readyz'),200)
 assert.equal(await status('/signup'),200)
 await b.post('identify',{email:first,flow:'signup'})
 const next=await b.post('signup',{email:first,password:makePassword()})
 assert.equal(next.location,'/verify')
 assert.equal(await status('/verify'),200)
 assert.equal(await status('/api/session'),401)
 assert.equal(f.messages.length,0)
 assert.ok(f.events.some(([reason])=>reason==='mail'))
 assert.ok(events.some(e=>e.action==='notification'&&e.outcome==='unavailable'))
 assert.ok(events.every(e=>Object.keys(e).sort().join(' ')==='action outcome time'))
 assert.ok(!JSON.stringify(events).includes(first))
 assert.equal(await status('/healthz'),200)
 assert.equal(await status('/readyz'),200,'SMTP is not a readiness check')
 current=false
 assert.equal(await status('/healthz'),200)
 assert.equal(await status('/readyz'),503)
})
