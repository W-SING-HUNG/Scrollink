/**
 * Local operations only. No connection to an actual operator's service,
 * credentials or storage. All directories belong to this one test run.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync,rmSync,renameSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {initializeData,acquireVolume,checkBuild} from '../server/volume.mjs'
const key=()=>randomBytes(48).toString('base64url')
function box(t){
 const top=mkdtempSync(join(tmpdir(),'scrollink-14-'))
 t.after(()=>rmSync(top,{force:true,recursive:true}))
 const dir=join(top,'disk')
 mkdirSync(dir,{mode:0o700})
 const policy=join(top,'test-only.json')
 // Synthetic digests exercise the file format only. They are never shipped
 // as a policy or treated as evidence of real-world coverage.
 const digest=()=>createHash('sha256').update(randomBytes(16)).digest('hex')
 writeFileSync(policy,JSON.stringify({format:'scrollink-policy-v1',normalization:'NFC',algorithm:'sha256',
  minCodePoints:15,asOf:new Date().toISOString(),common:Array.from({length:3000},digest),compromised:[digest()]}),{mode:0o600})
 const env={NODE_ENV:'production',SCROLLINK_DATA:dir,SCROLLINK_SECRET:key(),SCROLLINK_BLOCKLIST:policy,
  SCROLLINK_ALLOW:'operator@example.org',SCROLLINK_SUPPORT:'support@example.org',
  SCROLLINK_ORIGIN:'https://pilot.example.org',SMTP_USER:'test',SMTP_HOST:'smtp.example.org',
  SMTP_PASSWORD:key(),SMTP_FROM:'delivery@example.org',SMTP_PORT:'587'}
 if(process.platform==='win32')env.SystemRoot=process.env.SystemRoot
 const run=mode=>{
   const r=spawnSync(process.execPath,['server/volume.mjs',mode],{env,encoding:'utf8',timeout:12000})
   assert.ok(!r.error)
   assert.ok(![dir,env.SCROLLINK_SECRET,env.SCROLLINK_ALLOW,env.SMTP_PASSWORD].some(x=>(r.stdout+r.stderr).includes(x)))
   return r
 }
 return {env,dir,top,run}
}

test('部署 · 未准备的空目录不能被预检自动建库，显式 new 只建零人库，绑定不重复',async t=>{
 const {env,dir,run}=box(t)
 checkBuild()
 assert.equal(run('check').status,1)
 assert.deepEqual(readdirSync(dir),[])
 const done=run('new')
 assert.equal(done.status,0)
 const id=done.stdout.match(/SCROLLINK_DATA_ID=([a-f0-9-]{36})/)?.[1]
 assert.ok(id)
 env.SCROLLINK_DATA_ID=id
 assert.equal(run('check').status,0)
 const db=new DatabaseSync(join(dir,'accounts.sqlite'),{readOnly:true})
 try{
  for(const table of ['user','account','sl_join','sl_quota','sl_recovery','sl_state']){
   assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0)
  }
 }finally{db.close()}
 await assert.rejects(initializeData(dir,'new'))
 await assert.rejects(initializeData(dir,'adopt'))
})
test('部署 · 同一数据盘的第二个独立进程停止；释放写租约后预检恢复',async t=>{
 const {env,dir,run}=box(t)
 env.SCROLLINK_DATA_ID=await initializeData(dir,'new')
 const stamp=join(dir,'pilot-volume.sqlite'), before=readFileSync(stamp)
 const l=acquireVolume(dir,env.SCROLLINK_DATA_ID)
 try{l.verify();assert.equal(run('check').status,1)}
 finally{l.release()}
 assert.equal(run('check').status,0)
 assert.deepEqual(readFileSync(stamp),before)
})
test('部署 · 换错盘、盘未挂载、账号库单独丢失，均不创建新库',async t=>{
 const {dir,top}=box(t)
 const second=join(top,'other')
 mkdirSync(second,{mode:0o700})
 const id=await initializeData(dir,'new')
 const other=await initializeData(second,'new')
 assert.notEqual(id,other)
 assert.throws(()=>acquireVolume(second,id))
 const moved=join(top,'offline')
 renameSync(dir,moved);mkdirSync(dir,{mode:0o700})
 assert.throws(()=>acquireVolume(dir,id))
 assert.deepEqual(readdirSync(dir),[])
 renameSync(join(moved,'accounts.sqlite'),join(top,'held-aside.sqlite'))
 assert.throws(()=>acquireVolume(moved,id))
 assert.ok(!readdirSync(moved).includes('accounts.sqlite'))
})
test('部署 · 不把已有其他内容的目录初始化成新站；未确认的空目录不可接管',async t=>{
 const {dir}=box(t)
 await assert.rejects(initializeData(dir,'adopt'))
 assert.deepEqual(readdirSync(dir),[])
 writeFileSync(join(dir,'operator-note.txt'),'reserved',{mode:0o600})
 await assert.rejects(initializeData(dir,'new'))
 assert.deepEqual(readdirSync(dir),['operator-note.txt'])
})
test('部署 · 唯一正式启动路径在连接发信通道前检盘，等待连接后再次核对',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 assert.equal(JSON.parse(read('package.json')).scripts.start,'node server/production.mjs')
 const body=read('server/production.mjs')
 assert.ok(body.indexOf('acquireVolume(options.')<body.indexOf('await smtpSender('))
 assert.ok(body.indexOf('await smtpSender(')<body.indexOf('lease.verify()'))
 assert.ok(body.indexOf('lease.verify()')<body.indexOf('await createSite('))
 assert.ok(read('.env.example').includes('SCROLLINK_DATA_ID=\n'))
 for(const key of ['SCROLLINK_DATA_ID','init-data -- new','init-data -- adopt','npm run preflight']){
  assert.ok(read('docs/deploy.md').includes(key))
 }
})
