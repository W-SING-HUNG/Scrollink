import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,existsSync,readFileSync,writeFileSync,statSync} from 'node:fs'
import {join,win32} from 'node:path'
import {externalPath} from '../server/locations.mjs'
import {tmpdir} from 'node:os'
import {pilot,origin,email,register,login,makePassword} from './fixture.mjs'
import {configuration,compose} from '../server/mail.mjs'
import {backupAccounts,restoreAccounts} from '../server/snapshot.mjs'
import {permitsTrial,trialBox,trialKey,trialSite} from './trial-box.mjs'
import {createTransport} from 'nodemailer'

const key=()=>randomBytes(32).toString('base64url')
function scratch(t){
  const dir=mkdtempSync(join(tmpdir(),'scrollink-private-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const scope=async b=>JSON.parse((await b.request('/api/session')).html).scope

test('Windows local data may be on another drive, never in a child or a network location',()=>{
  const root='D:/Apps/Scrollink'
  assert.equal(externalPath('C:/Private/OwnerData',root,win32),true)
  assert.equal(externalPath('D:/Data',root,win32),true)
  assert.equal(externalPath('D:/Apps/Scrollink/..data',root,win32),false)
  assert.equal(externalPath('d:/apps/scrollink/data',root,win32),false)
  assert.equal(externalPath('//server/share/folder',root,win32),false)
})

test('Liveness and SQLite readiness return only a boolean; no account or session changes',async()=>{
  const f=await pilot(),b=f.browser()
  for(const p of ['/healthz','/readyz']){
    const response=await b.request(p)
    assert.equal(response.status,200)
    assert.deepEqual(JSON.parse(response.html),{ok:true})
    assert.equal(response.headers.has('Set-Cookie'),false)
    assert.ok(response.headers.get('Cache-Control').includes('no-store'))
  }
  assert.equal((await b.request('/api/logout',{method:'POST',headers:{'X-Scrollink-Action':'logout'}})).status,401)
  await f.site.close()
  for(const p of ['/readyz','/healthz']){
    const response=await f.site.fetch(new Request(origin+p))
    assert.equal(response.status,503)
    assert.deepEqual(await response.json(),{ok:false})
  }
})
test('A zero-byte request is still a logout when wrapped by an HTTP adapter',async t=>{
  const f=await pilot();t.after(()=>f.site.close())
  const b=f.browser()
  await register(f,b,email,makePassword())
  const headers={'X-Scrollink-Action':'logout'}
  const r=await b.request('/api/logout',{method:'POST',body:new Uint8Array(0),headers})
  assert.equal(r.status,200)
  assert.deepEqual(JSON.parse(r.html),{ok:true})
  assert.equal((await b.request('/api/session')).status,401)
  assert.equal((await b.request('/app')).location,'/login')
})
test('Production stops before local-only trial startup if deployment settings are missing',()=>{
  const clean={NODE_ENV:'production',...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})}
  const r=spawnSync(process.execPath,['server/production.mjs'],{env:clean,encoding:'utf8',timeout:20000})
  assert.equal(r.status,1)
  assert.match(r.stderr,/startup stopped at configuration/)
  assert.ok(!r.stdout.includes('ready'))
  const dev=spawnSync(process.execPath,['tests/trial.mjs'],{env:clean,encoding:'utf8',timeout:20000})
  assert.equal(dev.status,1)
})
test('Production config requires separate credentials, HTTPS and an explicit invitation list; no network call',t=>{
  const x={NODE_ENV:'production',SCROLLINK_SECRET:key(),SCROLLINK_ORIGIN:'https://accounts.example.org',SCROLLINK_DATA:scratch(t),
    SCROLLINK_ALLOW:'one@example.org,two@example.org',SCROLLINK_BLOCKLIST:join(scratch(t),'approved.json'),
    SCROLLINK_SUPPORT:'support@example.org',SMTP_HOST:'smtp.example.org',SMTP_PORT:'587',
    SMTP_FROM:'sender@example.org',SMTP_USER:'qa',SMTP_PASSWORD:key()}
  const c=configuration(x)
  assert.equal(c.publicSupport,'')
  assert.equal(configuration({...x,SCROLLINK_PUBLIC_SUPPORT:''}).publicSupport,'')
  assert.equal(configuration({...x,SCROLLINK_PUBLIC_SUPPORT:'desk+help@example.org'}).publicSupport,'desk+help@example.org')
  assert.throws(()=>configuration({...x,SCROLLINK_PUBLIC_SUPPORT:'missing domain'}))
  assert.equal(c.permit('one@example.org'),true)
  assert.equal(c.permit('three@example.org'),false)
  assert.equal(c.smtp.requireTLS,true)
  assert.equal(c.smtp.secure,false)
  assert.equal(c.smtp.tls.rejectUnauthorized,true)
  assert.equal(configuration({...x,SMTP_PORT:'465'}).smtp.secure,true)
  for(const k of Object.keys(x))assert.throws(()=>configuration({...x,[k]:''}))
  for(const changes of [{NODE_ENV:'development'},{SCROLLINK_ORIGIN:'http://accounts.example.org'},{SMTP_PORT:'25'},{SMTP_PASSWORD:x.SCROLLINK_SECRET},
    {SCROLLINK_DATA:process.cwd()},{SCROLLINK_ALLOW:email},{SCROLLINK_ALLOW:Array(51).fill('one@example.org').join(',')}]){
    assert.throws(()=>configuration({...x,...changes}))
  }
})
test('Both templates render with a local mail stream transport, not SMTP; single recipient, no files or URL loading',async()=>{
  const transport=createTransport({streamTransport:true,buffer:true})
  const sender='sender@example.invalid'
  for(const type of ['forget-password','email-verification']){
    const fake=String(randomBytes(4).readUInt32BE()%1000000).padStart(6,'0')
    const msg=compose({email,type,otp:fake},sender)
    assert.equal(msg.disableUrlAccess,true);assert.equal(msg.disableFileAccess,true)
    assert.ok(msg.text.includes(fake)&&msg.text.includes('10 分钟'))
    const result=await transport.sendMail(msg)
    assert.deepEqual(result.envelope.to,[email])
    assert.equal(result.envelope.from,sender)
    assert.ok(Buffer.isBuffer(result.message)&&result.message.length>100)
  }
})
test('Trial inbox lives in process; two aliases, expiration, repeat launch, no delivery to routable addresses',async t=>{
  let now=0
  const dir=scratch(t)
  const k=trialKey(dir)
  assert.ok(k.length===64&&trialKey(dir)===k)
  assert.equal(permitsTrial('demo@example.invalid'),true)
  assert.equal(permitsTrial('paper@example.invalid'),true)
  assert.equal(permitsTrial('someone@example.org'),false)
  const box=trialBox({clock:()=>now})
  const first={email,type:'email-verification',otp:String(randomBytes(4).readUInt32BE()%1000000).padStart(6,'0')}
  await box.deliver(first)
  assert.equal(box.localOperatorRead().length,1)
  await assert.rejects(box.deliver({...first,email:'someone@example.org'}))
  now=600000
  assert.equal(box.localOperatorRead().length,0)
  await assert.rejects(trialSite({origin:'https://qa.example.invalid',directory:dir,mailbox:box}))
  const s=await trialSite({origin:'http://127.0.0.1:4391',directory:dir,mailbox:box})
  try{
    const r=await s.fetch(new Request('http://127.0.0.1:4391/signup'))
    const html=await r.text()
    assert.ok(html.includes('本机测试')&&html.includes('demo@example.invalid')&&!html.includes('当前仅限受邀邮箱'))
  }finally{await s.close()}
})

test('Restart plus online WAL backup and isolated restore: two accounts, distinct original scopes, new mail recovery required',async t=>{
  const root=scratch(t)
  const src=join(root,'primary'),dst=join(root,'isolated'),archive=join(root,'archive.slbackup')
  const secret=key(),backupKey=key()
  const a=email,b='second@example.invalid',passwordA=makePassword(),passwordB=makePassword()
  const first=await pilot({secret,directory:src})
  let idA,idB
  try{
    const left=first.browser(),right=first.browser()
    await register(first,left,a,passwordA,true)
    await register(first,right,b,passwordB)
    idA=await scope(left);idB=await scope(right)
    assert.ok(idA&&idB&&idA!==idB)
    const options={encoding:'utf8',timeout:20000,env:{SCROLLINK_BACKUP_KEY:backupKey,SCROLLINK_DATA:src,...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})}}
    const saved=spawnSync(process.execPath,['server/snapshot.mjs','backup',archive],options)
    assert.equal(saved.status,0)
    assert.equal((await left.request('/api/session')).status,200)
    assert.equal((await right.request('/api/session')).status,200)
    const encrypted=readFileSync(archive)
    assert.ok(!encrypted.includes(a)&&!encrypted.includes('SQLite format 3'))
    assert.ok(encrypted.length>2000)
    if(process.platform!=='win32')assert.equal(statSync(archive).mode&0o777,0o600)
    await assert.rejects(backupAccounts(src,archive,backupKey))
    assert.throws(()=>restoreAccounts(archive,dst,key()))
    assert.equal(existsSync(dst),false)
    const other=join(root,'damaged.slbackup')
    encrypted[encrypted.length-10]^=1
    writeFileSync(other,encrypted,{mode:0o600})
    assert.throws(()=>restoreAccounts(other,dst,backupKey))
    assert.equal(existsSync(dst),false)
    const recovery=spawnSync(process.execPath,['server/snapshot.mjs','restore',archive,dst],options)
    assert.equal(recovery.status,0)
    assert.throws(()=>restoreAccounts(archive,dst,backupKey))
    assert.throws(()=>restoreAccounts(archive,src,backupKey))
  }finally{await first.site.close()}
  const db=new DatabaseSync(join(dst,'accounts.sqlite'),{readOnly:true})
  try{
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
    for(const name of ['sl_state','sl_quota','sl_join'])assert.equal(db.prepare('SELECT count(*) n FROM '+name).get().n,0)
    assert.equal(db.prepare('SELECT count(*) n FROM sl_recovery').get().n,2)
  }finally{db.close()}
  const primary=await pilot({secret,directory:src})
  try{
    const l=primary.browser(),r=primary.browser()
    await login(l,a,passwordA)
    await login(r,b,passwordB)
    assert.equal(await scope(l),idA)
    assert.equal(await scope(r),idB)
  }finally{await primary.site.close()}
  const restoredSecret=key()
  const recovered=await pilot({secret:restoredSecret,directory:dst})
  const nextA=makePassword(),nextB=makePassword()
  try{
    for(const [user,old,next,id] of [[a,passwordA,nextA,idA],[b,passwordB,nextB,idB]]){
      const app=recovered.browser()
      await app.request('/login')
      assert.equal((await app.post('login',{email:user,password:old})).status,401)
      assert.equal((await app.request('/app')).location,'/login')
      await app.request('/forgot')
      assert.equal((await app.post('forgot',{email:user})).location,'/reset')
      assert.equal((await app.request('/reset')).heading,'重设登录密码')
      const code=recovered.otp(user,'forget-password')
      assert.ok(code)
      assert.equal((await app.post('reset',{email:user,newPassword:next,code})).location,'/changed')
      assert.equal((await app.request('/changed')).heading,'密码已更新')
      await login(app,user,next)
      assert.equal(await scope(app),id)
    }
    assert.deepEqual(recovered.events,[])
  }finally{await recovered.site.close()}
  const reopened=await pilot({secret:restoredSecret,directory:dst})
  try{
    const r=reopened.browser()
    await login(r,b,nextB)
    assert.equal(await scope(r),idB)
  }finally{await reopened.site.close()}
})

test('An unknown future database version is not modified or silently downgraded',async t=>{
  const directory=scratch(t),db=new DatabaseSync(join(directory,'accounts.sqlite'))
  db.exec('PRAGMA user_version=970')
  db.close()
  await assert.rejects(pilot({directory}),/different application/)
  const after=new DatabaseSync(join(directory,'accounts.sqlite'),{readOnly:true})
  try{assert.equal(after.prepare('PRAGMA user_version').get().user_version,970)}finally{after.close()}
})
