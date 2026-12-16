// Product integration: the real workbench request adapter talks to the
// packaged, same-origin app through its ordinary test transport. Accounts,
// mailbox and storage live only in this process. No user credentials or
// session material are displayed in test diagnostics.
import test from 'node:test'
import assert from 'node:assert/strict'
import {pilot,email,makePassword,register,login} from './fixture.mjs'
import {readSession,sessionMonitor,endSession} from '../product/client/session-client.js'
import {setScope,scopeId} from '../product/client/account-scope.js'
import {projectSpace} from '../product/client/project-store.js'

function connect(t,client){
  const calls=[],timeline=[]
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    assert.ok(path==='/api/session'||path==='/api/logout')
    calls.push(path)
    const {status,html,headers}=await client.request(path,options)
    return new Response(html,{status,headers:{'Content-Type':headers.get('Content-Type')||''}})
  })
  setScope('locked')
  t.after(()=>setScope('locked'))
  const monitor=sessionMonitor({
    read:readSession,
    accept:(viewer,initial)=>{setScope(viewer.scope);timeline.push(initial?'opened':'resumed')},
    interrupt:kind=>{setScope('locked');timeline.push(kind)},
    changed:()=>{setScope('locked');timeline.push('discarded')}
  })
  return {calls,timeline,monitor}
}

test('compiled studio, email registration, workbench exit and normal return to the same local shelf',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const client=f.browser(),pass=makePassword()
  const {monitor,calls,timeline}=connect(t,client)
  assert.equal(await monitor.verify(),false)
  assert.throws(projectSpace,/工作区/)
  await register(f,client,email,pass)
  const page=await client.request('/app')
  assert.equal(page.status,200)
  for(const marker of ['data-runtime="site" data-verifying','账户与本机资料','管理账户','/account','项目密码与登录密码分开','登录最晚有效至','/api/session','/api/logout','打开项目文件','导出'])assert.ok(page.html.includes(marker),marker)
  const api=Array.from(page.html.matchAll(/\bfetch\(\s*['"]([^'"]+)['"]/g),match=>match[1]).sort()
  assert.deepEqual(api,['/api/activity','/api/logout','/api/session'])
  const document=page.html.split('<script>')[0]
  const paths=Array.from(document.matchAll(/\b(?:href|src)="([^"]+)"/g),match=>match[1])
  assert.ok(paths.includes('/account'))
  for(const path of paths)assert.ok(path==='/account'||path.startsWith('data:image/svg+xml;base64,'),'Only the icon and account link are included')
  assert.ok(!page.html.includes(email))
  assert.equal(await monitor.verify(),true)
  const local=projectSpace()
  assert.equal((await client.request('/account')).heading,'我的账户')
  monitor.revoke('leaving')
  assert.equal(await endSession(),true)
  assert.equal((await client.request('/app')).location,'/login')
  assert.equal(await readSession(),null)
  assert.throws(projectSpace,/工作区/)
  assert.equal(await monitor.verify(),false)
  assert.deepEqual(timeline,['expired','opened','leaving'])
  assert.deepEqual(calls,['/api/session','/api/session','/api/logout','/api/session'])
  // Better Auth need not read createdAt and expiresAt in the same millisecond.
  // Bound issuance by the start and end of this login instead.
  const week=7*86400000,started=Date.now()
  await login(client,email,pass,true)
  const finished=Date.now(),restored=await readSession()
  assert.ok(restored.expiresAt>=started+week&&restored.expiresAt<=finished+week)
  assert.deepEqual([...f.ttl.values()],[604800])
  setScope(restored.scope)
  assert.ok(projectSpace()===local)
  assert.equal(f.events.length,0)
})

test('revoking other devices locks the workbench on next check and only the original account resumes',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const desk=f.browser(),manager=f.browser(),pass=makePassword()
  await register(f,desk,email,pass)
  await login(manager,email,pass)
  const {monitor,timeline}=connect(t,desk)
  assert.equal(await monitor.verify(),true)
  const local=projectSpace()
  assert.equal((await manager.request('/account')).heading,'我的账户')
  assert.equal((await manager.post('others',{currentPassword:pass})).location,'/account')
  assert.equal((await manager.request('/account')).heading,'我的账户')
  assert.equal(await monitor.verify(),false)
  assert.equal(scopeId(),'locked')
  assert.throws(projectSpace,/工作区/)
  assert.equal((await manager.request('/api/session')).status,200)
  await login(desk,email,pass)
  assert.equal(await monitor.verify(),true)
  assert.ok(local===projectSpace())
  assert.deepEqual(timeline,['opened','expired','resumed'])
  assert.equal(await endSession(),true)
  await register(f,desk,'another@example.invalid',makePassword())
  assert.equal(await monitor.verify(),false)
  assert.equal(scopeId(),'locked')
  assert.equal(monitor.ended,true)
  assert.deepEqual(timeline,['opened','expired','resumed','discarded'])
  assert.equal(f.events.length,0)
})
