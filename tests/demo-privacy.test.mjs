/**
 * Normal visitor journeys through the compiled demo and the independent
 * account site. In-process transport only. Keep identifiers, form fields,
 * session data and mail bodies out of the test output, including failures.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pilot,login,register,makePassword} from './fixture.mjs'
import {legacyRoutes} from '../product/web/legacy.mjs'
import {publicPath} from '../server/public.mjs'
import {renderAccount} from '../views/account.mjs'
import {parseSession} from '../product/client/session-client.js'

const read=file=>readFileSync(new URL('../'+file,import.meta.url))
const pages=['demo','member-demo'].map(name=>read('dist/'+name+'.html').toString())
const members=['photo-am@example.invalid','photo-pm@example.invalid']
const office='practice-help@example.org'
const allow=e=>members.includes(e)
const digest=script=>createHash('sha256').update(script).digest('base64')
const visible=html=>html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
const links=html=>[...visible(html).matchAll(/<a\b[^>]*\shref="([^"]+)"/gi)].map(m=>m[1])
const status=async (b,signed)=>assert.equal((await b.request('/api/session')).status,signed?200:401)
const profile=async b=>{
 const result=await b.request('/api/session')
 assert.equal(result.status,200)
 return parseSession(JSON.parse(result.html))
}
const demo=async (browser,signed,path='/demo')=>{
 const r=await browser.request(path)
 assert.equal(r.status,200)
 assert.match(r.headers.get('content-type'),/^text\/html\b/)
 assert.match(r.headers.get('cache-control'),/\bno-store\b/)
 assert.match(r.headers.get('vary'),/\bCookie\b/i)
 assert.ok(!r.headers.has('set-cookie'),'demo did not create or replace a cookie')
 // Equality against the compiled asset ensures that a visitor-specific
 // address, draft, OTP or project record was not templated into the reply.
 assert.ok(r.html===pages[Number(signed)],'served the correct static demo variant')
 assert.ok(![...members,office].some(m=>r.html.includes(m)),'no account or operator data')
}

test('A visitor can use the sample before login; account copy describes private editing, not a gate on the demo',()=>{
 for(const trial of [false,true]){
  const sign=visible(renderAccount({step:'login',trial}))
  assert.ok(sign.includes('action="/auth/identify"')&&sign.includes('href="/signup"'))
  assert.ok(!sign.includes('用示例练手')&&!sign.includes('首次体验请先注册'))
  assert.ok(trial
    ?sign.includes('注册测试账户')&&sign.includes('验证码在启动窗口查看')&&sign.includes('@example.invalid')
    :sign.includes('使用注册邮箱登录，处理自己的截图')&&sign.includes('项目需手动保存')&&!sign.includes('@example.invalid'))
 }
})

test('The two demo builds contain the authored club screens, not the private project, session, upload or mail interfaces',()=>{
 const originals=[1,2,3].map(i=>read('product/client/assets/club-'+i+'.webp').toString('base64'))
 for(const [i,html]of pages.entries()){
  const signed=i===1
  for(const trial of [false,true]){
   const path=publicPath('/demo',signed,trial)
   assert.equal(path,signed?'dist/member-demo.html':'dist/demo.html')
  }
  assert.ok(originals.every(image=>html.includes(image)),'three shipped example images')
  const bundled=new Set([...html.matchAll(/__modules\["([\w.-]+)"\]=/g)].map(m=>m[1]))
  for(const name of ['demo-core.js','demo-desk.js','club-kit.js','export-render.js'])assert.ok(bundled.has(name),name)
  for(const name of ['app.js','account.js','account-scope.js','projects.js','project-store.js','project-codec.js','session-client.js','imports.js','archive.js','recents.js'])assert.ok(!bundled.has(name),name)
  const page=visible(html),destinations=links(html)
  assert.ok(destinations.includes(signed?'/app':'/login'),'correct workbench handoff')
  assert.ok(!destinations.includes(signed?'/login':'/app'))
  assert.ok(/示例|虚构/.test(page))
  assert.ok(!/<(?:form|textarea|iframe|object|embed)\b|contenteditable|<input\b[^>]*\btype\s*=\s*["']?(?:file|email|password)\b/i.test(html))
  assert.ok(!/<(?:script|img|video|link|audio)\b[^>]*\b(?:src|href)\s*=\s*["'](?!data:|blob:)/i.test(page))
  assert.ok(!/mailto:|\/api\/|\/auth\/|data-runtime="site"|name="csrf"|\/account-ui\.js/.test(html))
  const policy=html.match(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i)?.[1]
  for(const clause of ["default-src 'none'","connect-src 'none'","form-action 'none'","base-uri 'none'"]){
   assert.ok(policy?.split(';').some(v=>v.trim()===clause),clause)
  }
  const scripts=Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
  assert.ok(scripts.length>0)
  for(const [,attrs,code]of scripts){
   assert.ok(!/\bsrc\s*=/.test(attrs))
   if(/\btype="application\/json"/.test(attrs))continue
   assert.ok(policy.includes("'sha256-"+digest(code)+"'"),'digest of the shipped inline script')
   assert.ok(!/\b(?:fetch|indexedDB|sessionStorage|localStorage|FileReader|showOpenFilePicker|XMLHttpRequest|WebSocket|sendBeacon|clipboardData|DataTransfer|BroadcastChannel)\b|document\.cookie|navigator\.(?:clipboard|share|storage|serviceWorker)|dataTransfer\.files|\.getAsFile\(/.test(code),'no private data adapters in the demo')
  }
 }
 const live=read('dist/workspace.html').toString()
 assert.ok(live.includes('data-runtime="site" data-verifying'))
 assert.ok(/<input\b[^>]*\btype="file"/i.test(live))
 assert.ok(live.includes('indexedDB')&&live.includes('clipboardData'))
 const requests=[...live.matchAll(/fetch\(['"]([^'"]+)['"]/g)].map(m=>m[1]).sort()
 assert.deepEqual(requests,['/api/activity','/api/logout','/api/session'])
})

test('The demo does not complete, replace or resend registration and password recovery steps',async t=>{
 const f=await pilot({permit:allow,publicSupport:office})
 t.after(()=>f.site.close())
 const b=f.browser(),email=members[0],first=makePassword(),last=makePassword()
 const wait=async (who,path,delivered)=>{
  const first=await who.request(path)
  assert.equal(first.status,200)
  await demo(who,false)
  await status(who,false)
  const again=await who.request(path)
  assert.ok(again.status===200&&again.heading===first.heading)
  assert.ok(again.html.includes('data-resend='))
  assert.equal(f.messages.length,delivered)
 }
 const home=await b.request('/')
 assert.ok(links(home.html).includes('/demo'))
 await demo(b,false)
 const signin=await b.request('/login')
 assert.ok(signin.status===200&&links(signin.html).includes('/signup'))
 assert.ok(signin.html.includes('action="/auth/identify"'))
 assert.equal(f.messages.length,0)
 assert.equal((await b.request('/signup')).status,200)
 assert.equal((await b.post('identify',{email,flow:'signup'})).status,200)
 assert.equal((await b.post('signup',{email,password:first})).location,'/verify')
 await wait(b,'/verify',1)
 assert.equal((await b.post('verify',{email,code:f.otp(email,'email-verification')})).location,'/app')
 const scope=(await profile(b)).scope
 await demo(b,true)
 const second=f.browser()
 assert.equal((await second.request('/login')).status,200)
 const enter=await second.post('identify',{email,flow:'login'})
 assert.ok(enter.status===200&&enter.html.includes('form="toforgot"')&&enter.html.includes('action="/auth/toforgot"'))
 const recover=await second.post('toforgot',{email})
 assert.ok(recover.status===200&&recover.html.includes('action="/auth/forgot"'))
 assert.equal((await second.post('forgot',{email})).location,'/reset')
 await wait(second,'/reset',2)
 assert.equal((await second.post('reset',{email,code:f.otp(email,'forget-password'),newPassword:last})).location,'/changed')
 await demo(second,false)
 assert.equal((await second.request('/changed')).heading,'密码已更新')
 await demo(b,false)
 await status(b,false)
 await login(second,email,last)
 assert.ok((await profile(second)).scope===scope,'project partition unchanged after account recovery')
 await demo(second,true)
 assert.equal(f.messages.length,3)
 assert.equal(f.messages.at(-1).type,'password-reset')
 assert.equal(f.events.length,0)
})

test('Matching public demo bytes for different members; no extension of workspace inactivity, no account crossover',async t=>{
 let now=Date.now()
 const f=await pilot({permit:allow,publicSupport:office,clock:()=>now})
 t.after(()=>f.site.close())
 const a=f.browser(),b=f.browser()
 await register(f,a,members[0],makePassword(),true)
 await register(f,b,members[1],makePassword())
 const aa=await profile(a),bb=await profile(b)
 assert.ok(aa.maskedMail===bb.maskedMail&&aa.scope!==bb.scope)
 for(const c of [a,b]){
  await demo(c,true)
  await demo(c,true,'/demo?step=excerpt')
  await demo(c,true,'/demo?step=export')
 }
 assert.equal((await a.request('/logout')).status,200)
 assert.equal((await a.post('logout')).location,'/login')
 await demo(a,false)
 for(const path of ['/account','/app'])assert.equal((await a.request(path)).location,'/login')
 now=bb.idleExpiresAt-120_000
 await demo(b,true)
 const fresh=await profile(b)
 assert.ok(fresh.scope===bb.scope&&fresh.idleExpiresAt===bb.idleExpiresAt)
 now=bb.idleExpiresAt+1000
 await demo(b,false)
 await status(b,false)
 for(const path of ['/account','/app'])assert.equal((await b.request(path)).location,'/login')
 assert.equal(f.messages.length,2)
 assert.equal(f.events.length,0)
})

test('Saved public bookmarks stay public; they do not open an account, private import, or registration step',async t=>{
 const f=await pilot({permit:allow})
 t.after(()=>f.site.close())
 const b=f.browser()
 const old=['/access','/excerpt','/export','/projects','/redact','/start','/stitch','/tickets']
 assert.deepEqual(Object.keys(legacyRoutes).sort(),old)
 for(const signed of [false,true]){
  if(signed)await register(f,b,members[0],makePassword())
  for(const path of old){
   const reply=await b.request(path)
   assert.equal(reply.status,302,path)
   assert.equal(reply.location,legacyRoutes[path],path)
   assert.ok(!reply.headers.has('set-cookie'),path)
   const [target]=reply.location.split('#')
   if(target.startsWith('/demo'))await demo(b,signed,target)
   else{
    assert.equal(target,'/help')
    const r=await b.request(target)
    assert.ok(r.status===200&&!r.headers.has('set-cookie'))
    assert.ok(!members.some(email=>r.html.includes(email)))
   }
  }
  await status(b,signed)
 }
 assert.equal(f.messages.length,1)
 assert.equal(f.events.length,0)
})
