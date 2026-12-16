// A stand-alone positive exercise, intentionally outside the fast test glob.
// Only the application fixture is used. No mail transport or user records.
import {setTimeout as delay} from 'node:timers/promises'
import {pilot, login, register, makePassword} from './fixture.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const rev=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version

const join='new-reader@example.invalid', renew='returning-reader@example.invalid'
const f=await pilot({permit:email=>[join,renew].includes(email)})
// Independent third journey: the collector declines the first message only.
const retryEmail='rehearsal@example.invalid'
const failover=await pilot({permit:email=>email===retryEmail})
let attempts=0
Object.defineProperty(failover.messages,'push',{value:message=>{
 if(++attempts===1)throw Error('Temporary local collector failure')
 return Array.prototype.push.call(failover.messages,message)
}})
const count=(email,type)=>f.messages.filter(m=>m.email===email&&m.type===type).length
const timer=page=>Number(page.html.match(/data-resend="(\d+)"/)?.[1])
const joined=async browser=>assert.equal((await browser.request('/api/session')).status,200)
const guest=async browser=>assert.equal((await browser.request('/api/session')).status,401)
let exercises=0
const practice=async(browser,member=false)=>{
  const p=await browser.request('/demo')
  assert.ok(p.status===200&&!p.headers.has('set-cookie'))
  assert.ok(p.html.includes(member?'href="/app"':'href="/login"'))
  assert.ok(![join,renew,retryEmail].some(s=>p.html.includes(s)))
  exercises++
}
let phase='initial'
try{
  const a=f.browser(), b=f.browser(), returning=f.browser(), c=f.browser()
  const aPass=makePassword(), bPass=makePassword(), renewed=makePassword()
  await register(f,returning,renew,bPass,true)
  await login(c,renew,bPass)
  assert.equal((await a.request('/signup')).status,200)
  assert.equal((await a.post('identify',{email:join,flow:'signup'})).status,200)
  assert.equal((await a.post('signup',{email:join,password:aPass})).location,'/verify')
  assert.equal((await b.request('/forgot')).status,200)
  assert.equal((await b.post('forgot',{email:renew})).location,'/reset')
  const flows=[[a,'verify',join,'email-verification'],[b,'reset',renew,'forget-password']]
  for(const [browser,flow,email,type] of flows){
    const page=await browser.request('/'+flow)
    // Common two-tab use: visit the demo while waiting for the message.
    // Coming back must not replace this verification or reset transaction.
    await practice(browser)
    const newPage=await browser.request('/'+flow)
    assert.ok(timer(page)>0&&timer(page)<=60)
    assert.ok(timer(newPage)>0&&timer(newPage)<=timer(page))
    assert.equal(count(email,type),1)
    await guest(browser)
  }
  phase='first-delivery'
  const resuming=failover.browser()
  assert.equal((await resuming.request('/signup')).status,200)
  assert.equal((await resuming.post('identify',{email:retryEmail,flow:'signup'})).status,200)
  assert.equal((await resuming.post('signup',{email:retryEmail,password:makePassword()})).location,'/verify')
  assert.ok(timer(await resuming.request('/verify'))>0)
  assert.equal(failover.messages.length,0)
  assert.ok(failover.events.some(([v])=>v==='mail'))
  assert.equal((await resuming.request('/readyz')).status,200)
  await guest(resuming)
  await practice(resuming)
  await practice(returning,true)
  phase='wait'
  const start=performance.now()
  await delay(61_000)
  const elapsed=Math.round(performance.now()-start)
  for(const [browser,flow,email,type] of flows){
    phase=flow+'-resend'
    assert.equal(timer(await browser.request('/'+flow)),0)
    assert.equal((await browser.post('resend',{email,flow})).location,'/'+flow)
    const page=await browser.request('/'+flow)
    assert.ok(page.html.includes('已收到重发请求'))
    assert.ok(timer(page)>0&&timer(page)<=60)
    assert.equal(count(email,type),2)
    await guest(browser)
  }
  phase='resume'
  assert.equal(timer(await resuming.request('/verify')),0)
  assert.equal((await resuming.post('resend',{email:retryEmail,flow:'verify'})).location,'/verify')
  assert.ok(timer(await resuming.request('/verify'))>0)
  assert.equal(failover.messages.length,1)
  assert.equal((await resuming.post('verify',{email:retryEmail,code:failover.otp(retryEmail,'email-verification')})).location,'/app')
  await joined(resuming)
  await practice(resuming,true)
  phase='finish'
  assert.equal((await a.post('verify',{email:join,code:f.otp(join,'email-verification')})).location,'/app')
  await joined(a)
  assert.equal((await b.post('reset',{email:renew,code:f.otp(renew,'forget-password'),newPassword:renewed})).location,'/changed')
  assert.equal((await b.request('/changed')).heading,'密码已更新')
  assert.equal((await b.request('/changed')).location,'/login')
  assert.equal(count(renew,'password-reset'),1)
  await guest(returning)
  await guest(c)
  await practice(returning)
  await guest(b)
  await joined(a)
  await login(b,renew,renewed)
  await practice(a,true)
  await practice(b,true)
  assert.equal(exercises,8)
  assert.equal(f.events.length,0)
  assert.equal(f.messages.length,6)
  console.log(JSON.stringify({rev,demoVisits:exercises,elapsedMs:elapsed,countdowns:3,refreshesDidNotResend:true,completed:3,oldSignInsClosed:2,otherAccountStillActive:true,memoryMessages:f.messages.length+failover.messages.length,temporaryFailures:1,recoveredByResend:true,externalMessages:0}))
}catch{
  console.error('Account rehearsal did not pass: '+phase+'. Private fields withheld.')
  process.exitCode=1
}finally{
  await Promise.all([f.site.close(),failover.site.close()])
}
