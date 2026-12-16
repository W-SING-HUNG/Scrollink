/** All examples use the documented public flow, invented local identities,
 * time fixtures and an in-memory mailbox. No external request, password
 * dictionary, account data, or production transport participates. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {createHash,randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createTransport} from 'nodemailer'
import {pilot,register,email,makePassword,login} from './fixture.mjs'
import {compose} from '../server/mail.mjs'
import {readPolicy} from '../server/policy.mjs'
import {trackActivity} from '../product/client/session-client.js'

const state=async b=>JSON.parse((await b.request('/api/session')).html)
const active=b=>b.request('/api/activity',{method:'POST',headers:{'X-Scrollink-Action':'activity'}})
const minute=60000
function isolated(t,extra={}){
  return pilot(extra).then(f=>{t.after(()=>f.site.close());return f})
}
test('Verified, persistent and short logins have an idle boundary independent of automatic checks',async t=>{
  let now=Date.now()
  const log=[],f=await isolated(t,{clock:()=>now,onAudit:e=>log.push(e)})
  const a=f.browser(),b=f.browser(),pass=makePassword()
  await register(f,a,email,pass,true)
  await login(b,email,pass)
  const aa=await state(a),bb=await state(b)
  assert.equal(aa.idleExpiresAt-aa.createdAt,60*minute)
  assert.equal(bb.idleExpiresAt-bb.createdAt,60*minute)
  now=bb.createdAt+32*minute
  assert.equal((await active(a)).status,200)
  const extended=await state(a)
  assert.equal(extended.idleExpiresAt,now+60*minute)
  assert.equal(extended.expiresAt,aa.expiresAt)
  assert.equal((await state(b)).idleExpiresAt,bb.idleExpiresAt)
  now+=32*minute
  assert.equal((await state(a)).scope,aa.scope)
  assert.equal((await b.request('/app')).location,'/login')
  now+=30*minute
  assert.equal((await a.request('/api/session')).status,401)
  assert.equal((await active(a)).status,401)
  assert.equal(log.filter(e=>e.action==='idle'&&e.outcome==='expired').length,2)
  for(const e of log){
    assert.deepEqual(Object.keys(e).sort(),['action','outcome','time'])
    assert.ok(Number.isFinite(Date.parse(e.time)))
    assert.ok(/^[a-z-]{3,20}$/.test(e.action)&&/^[a-z-]{3,20}$/.test(e.outcome))
  }
  assert.equal(f.events.length,0)
})

test('Only foreground actions count once per minute, not focus, motion, input data or synthetic state updates',async t=>{
  const events=new Map(),requests=[],controller=new AbortController()
  const target={hidden:false,addEventListener(name,callback){events.set(name,callback)}}
  let now=minute,ok=true,refresh=0
  const act=(name,more={})=>events.get(name)?.({type:name,isTrusted:true,...more})
  t.mock.method(globalThis,'fetch',async(path,request)=>{requests.push({path,request});return Response.json({ok:true})})
  trackActivity({target,signal:controller.signal,clock:()=>now,ready:()=>ok,refresh:()=>refresh++})
  await act('focus');await act('visibilitychange');await act('pointermove');await act('keydown',{isTrusted:false})
  target.hidden=true;await act('input')
  target.hidden=false;ok=false;await act('pointerdown')
  assert.equal(requests.length,0)
  ok=true;await act('wheel');await act('keydown')
  assert.equal(requests.length,1)
  now+=minute;await act('pointermove',{buttons:1})
  controller.abort();now+=minute;await act('input')
  assert.equal(requests.length,2)
  for(const {path,request} of requests){
    assert.equal(path,'/api/activity')
    assert.equal(request.body,undefined)
    assert.equal(request.mode,'same-origin')
    assert.deepEqual(request.headers,{Accept:'application/json','X-Scrollink-Action':'activity'})
  }
  assert.equal(refresh,0)
})

test('Both password updates emit a separate notice without a code; the operator contact is in the receipt',async t=>{
  const f=await isolated(t),a=f.browser(),pass=makePassword(),next=makePassword(),last=makePassword()
  await register(f,a,email,pass)
  const membership=await state(a)
  await a.request('/account/change')
  assert.equal((await a.post('change',{currentPassword:pass,newPassword:next})).location,'/changed')
  await a.request('/forgot')
  assert.equal((await a.post('forgot',{email})).location,'/reset')
  await a.request('/reset')
  assert.equal((await a.post('reset',{email,code:f.otp(email,'forget-password'),newPassword:last})).location,'/changed')
  assert.deepEqual(f.messages.map(m=>m.type),['email-verification','password-changed','forget-password','password-reset'])
  const mail=createTransport({streamTransport:true,buffer:true})
  for(const receipt of f.messages.filter(m=>m.type.startsWith('password-'))){
    assert.deepEqual(Object.keys(receipt).sort(),['at','email','type'])
    const msg=compose(receipt,'studio@example.invalid','support@example.invalid')
    assert.ok(msg.text.includes('support@example.invalid')&&msg.text.includes('项目密码没有改变'))
    assert.ok(!msg.text.includes('验证码：')&&!msg.text.includes(pass)&&!msg.text.includes(next)&&!msg.text.includes(last))
    assert.deepEqual((await mail.sendMail(msg)).envelope.to,[email])
  }
  await login(a,email,last)
  assert.equal((await state(a)).scope,membership.scope)
})

test('Local policy uses exact NFC, operator snapshots and recency; fixture is synthetic structure only',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sl-policy-shape-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'policy.json')
  const value=makePassword()+'e\u0301'
  const digest=s=>createHash('sha256').update(s,'utf8').digest('hex')
  // Pure random placeholders; these say nothing about real-world coverage.
  const records=Array.from({length:3000},()=>randomBytes(32).toString('hex'))
  const data={format:'scrollink-policy-v1',normalization:'NFC',algorithm:'sha256',minCodePoints:15,
    asOf:new Date().toISOString(),common:records,compromised:[digest(value.normalize('NFC'))]}
  const write=x=>writeFileSync(path,JSON.stringify({...data,...x}),{mode:0o600})
  write({})
  const rule=readPolicy(path)
  assert.ok(rule.current())
  assert.ok(rule.blocked(value)&&rule.blocked(value.normalize('NFC')))
  assert.ok(!rule.blocked(value+'x'))
  write({common:records.slice(1)});assert.throws(()=>readPolicy(path))
  write({asOf:'2023-01-01T00:00:00Z'});assert.throws(()=>readPolicy(path))
  const f=await isolated(t,{blocked:rule.blocked}),a=f.browser()
  await a.request('/signup')
  const change=await a.post('signup',{email,password:value})
  assert.ok(change.status===400&&change.html.includes('已知泄露'))
  assert.equal(f.messages.length,0)
  const pass=makePassword()
  await register(f,a,email,pass)
  await a.request('/account/change')
  assert.equal((await a.post('change',{currentPassword:pass,newPassword:value})).status,400)
  const b=f.browser()
  await b.request('/forgot');await b.post('forgot',{email});await b.request('/reset')
  const code=f.otp(email,'forget-password')
  assert.equal((await b.post('reset',{email,code,newPassword:value})).status,400)
  assert.equal(f.messages.length,2)
  assert.equal((await b.post('reset',{email,code,newPassword:makePassword()})).location,'/changed')
})

test('Unicode passphrase length is counted in code points all the way through the real account lifecycle',async t=>{
  const f=await isolated(t),b=f.browser()
  const part=makePassword()
  const pass=part+'🧭'.repeat(128-Array.from(part).length)
  assert.equal(Array.from(pass).length,128)
  await register(f,b,email,pass)
  await b.request('/logout');await b.post('logout')
  await login(b,email,pass)
  assert.equal(f.events.length,0)
})
test('Expired page recovery uses one neutral return notice, not an automatic resend or a revealing query',async t=>{
  const f=await isolated(t),b=f.browser()
  await b.request('/login')
  for(const [path,destination] of [['/verify','/login'],['/reset','/forgot']]){
    const result=await b.request(path)
    assert.equal(result.location,destination)
    assert.ok((await b.request(destination)).html.includes('页已过期'))
    assert.ok(!(await b.request(destination)).html.includes('页已过期'))
  }
  assert.equal(f.messages.length,0)
  const missing=await b.request('/missing')
  assert.equal(missing.status,404)
  assert.ok(missing.html.includes('data-step="problem"'))
})
test('Readiness distinguishes policy freshness from responsive process without accessing any identity',async t=>{
  const f=await isolated(t,{policyReady:()=>false}),b=f.browser()
  assert.equal((await b.request('/healthz')).status,200)
  assert.equal((await b.request('/readyz')).status,503)
  assert.equal(f.messages.length,0)
})
