import { randomBytes } from 'node:crypto'
import { strict as assert } from 'node:assert'
import {trialBox,trialSite,startTrial} from './trial-box.mjs'
import {legacyRoutes} from '../product/web/legacy.mjs'

// Normal synthetic journeys over a real loopback HTTP listener. The inbox
// is private to the test process; no web route can read its contents.
export async function runSmoke({port=0,hold=false}={}){
  let sent=0,requests=0
  const mailbox=trialBox({notify(){sent++}})
  // Parallel verifiers should not compete for a fixed port. The OS assigns
  // an available local address in a single bind; no probe or second bind.
  const {origin,site,stop}=await startTrial({
    port,prepare:address=>trialSite({origin:address,directory:':memory:',mailbox})
  })
  let success=false
  const marker=randomBytes(6).toString('hex')
  function client(){
    const cookies=new Map()
    let csrf
    async function visit(path,params=null,special=false){
      ++requests
      const headers=new Headers()
      if(cookies.size)headers.set('cookie',[...cookies].map(c=>c.join('=')).join('; '))
      if(params||special)headers.set('Origin',origin)
      if(special)headers.set('X-Scrollink-Action',path==='/api/activity'?'activity':'logout')
      const options={headers,method:params||special?'POST':'GET',redirect:'manual'}
      if(params)options.body=new URLSearchParams({...params,csrf})
      const result=await fetch(origin+path,options)
      for(const s of result.headers.getSetCookie()){
        const [name,value]=s.split(';')[0].split('=')
        if(value&&!s.includes('Max-Age=0;'))cookies.set(name,value)
        else cookies.delete(name)
      }
      const body=await result.text()
      const token=body.match(/name="csrf" value="([a-f0-9]{64})"/)
      if(token)csrf=token[1]
      await site.flush()
      return {status:result.status,redirect:result.headers.get('location'),body,
        has:value=>body.includes(value),json:()=>JSON.parse(body)}
    }
    return visit
  }
  const codeFor=(email,type)=>mailbox.localOperatorRead().find(x=>x.email===email&&x.type===type)?.otp
  const make=()=>randomBytes(32).toString('base64url')
  const join=async(b,email,password)=>{
    const home=await b('/')
    assert.ok(home.has('href="/login"')&&home.has('href="/demo"'))
    assert.ok((await b('/login')).has('href="/signup"'))
    assert.equal((await b('/app')).redirect,'/login')
    assert.ok((await b('/signup')).has('本机测试'))
    assert.ok((await b('/auth/identify',{email,flow:'signup'})).has('设置登录密码'))
    assert.equal((await b('/auth/signup',{email,password})).redirect,'/verify')
    assert.ok((await b('/verify')).has('验证邮箱'))
    assert.ok((await b('/verify')).has('验证邮箱'))
    assert.equal((await b('/api/session')).status,401)
    const code=codeFor(email,'email-verification')
    assert.ok(!!code)
    assert.equal((await b('/auth/verify',{email,code})).redirect,'/app')
    assert.ok((await b('/app')).has('data-runtime="site" data-verifying'))
    const session=(await b('/api/session')).json()
    assert.ok(session.provider==='scrollink'&&session.sync===false&&session.scope.startsWith('acct.'))
    assert.ok((await b('/api/activity',null,true)).json().ok)
    return session.scope
  }
  const again=async(b,email,password)=>{
    assert.ok((await b('/login')).has('登录叠影'))
    assert.ok((await b('/auth/identify',{email,flow:'login'})).has('输入密码'))
    assert.equal((await b('/auth/login',{email,password,remember:'yes'})).redirect,'/app')
    return (await b('/api/session')).json().scope
  }
  try{
    const first=marker+'-first@example.invalid', second=marker+'-second@example.invalid'
    const pass=make(),alternate=make(),changed=make()
    const a=client(),b=client(),c=client()
    for(const path of ['/healthz','/readyz'])assert.deepEqual((await a(path)).json(),{ok:true})
    const publicTour=async (visit,member)=>{
      for (const path of ['/examples','/help','/privacy','/demo']){
        const doc=await visit(path)
        assert.equal(doc.status,200)
        assert.ok(doc.has(member?(path==='/demo'?'href="/app"':'href="/account"'):'href="/login"'))
        assert.ok(!doc.has(first)&&!doc.has(second)&&!doc.has('mailto:'))
        if(path==='/help')assert.ok(doc.has('id="contact"')&&doc.has('example.invalid'))
        if(path==='/privacy')assert.ok(doc.has('id="account"'))
      }
    }
    for(const [path,location]of Object.entries(legacyRoutes)){
      const r=await a(path)
      assert.equal(r.status,302);assert.equal(r.redirect,location)
    }
    await publicTour(a,false)
    const aId=await join(a,first,pass),bId=await join(b,second,alternate)
    await publicTour(a,true)
    assert.ok(aId!==bId)
    assert.equal(await again(c,first,pass),aId)
    assert.ok((await a('/account')).has('退出其他设备'))
    assert.equal((await a('/auth/others',{currentPassword:pass})).redirect,'/account')
    assert.ok((await a('/account')).has('其他设备已退出'))
    assert.ok(!(await a('/account')).has('其他设备已退出'))
    assert.equal((await c('/api/session')).status,401)
    assert.equal((await b('/api/session')).json().scope,bId)
    assert.ok((await c('/forgot')).has('找回登录密码'))
    assert.equal((await c('/auth/forgot',{email:first})).redirect,'/reset')
    assert.ok((await c('/reset')).has('重设登录密码'))
    assert.ok((await c('/reset')).has('重设登录密码'))
    const code=codeFor(first,'forget-password')
    assert.ok(!!code)
    assert.equal((await c('/auth/reset',{code,email:first,newPassword:changed})).redirect,'/changed')
    assert.ok((await c('/changed')).has('密码已更新'))
    assert.equal((await c('/changed')).redirect,'/login')
    assert.equal((await a('/api/session')).status,401)
    assert.equal(await again(a,first,changed),aId)
    assert.ok((await a('/api/logout',null,true)).json().ok)
    assert.equal((await a('/api/session')).status,401)
    assert.ok((await b('/logout')).has('退出登录？'))
    assert.equal((await b('/auth/logout',{})).redirect,'/login')
    assert.ok((await b('/login')).has('当前浏览器已退出登录'))
    assert.ok(!(await b('/login')).has('当前浏览器已退出登录'))
    assert.equal((await b('/api/session')).status,401)
    await publicTour(b,false)
    assert.equal(sent,4)
    assert.ok(mailbox.localOperatorRead().some(m=>m.type==='password-reset'&&!m.otp))
    success=true
    const evidence={passed:true,transport:'loopback HTTP',accounts:2,clients:3,requests,localDeliveries:sent,externalDeliveries:0,persistentData:false}
    return {evidence,stop,origin}
  }finally{
    mailbox.clear()
    if(!hold||!success)await stop()
  }
}
if(import.meta.main){
  try{console.log((await runSmoke()).evidence)}
  catch(e){console.error('Local verification failed. Check the build and local loopback availability.',e?.code||'');process.exitCode=1}
}
