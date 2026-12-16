// All inputs are synthetic. Never contact a mail server, retain plaintext,
// use real environment settings, or read a developer's own local account.
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,existsSync,writeFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {pilot,email,register,makePassword,origin} from './fixture.mjs'
import {legacyRoutes} from '../product/web/legacy.mjs'
import {publicRoutes} from '../server/public.mjs'

const tempKey=()=>randomBytes(32).toString('base64url')
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex')

test('Navigation: historical GETs stay on public pages and do not initiate account forms',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const b=f.browser()
  for(const [path,location] of Object.entries(legacyRoutes)){
    const old=await b.request(path)
    assert.equal(old.status,302,path)
    assert.equal(old.location,location)
    assert.equal(old.headers.has('set-cookie'),false)
    const url=new URL(location,origin)
    assert.equal(url.origin,origin)
    assert.ok(publicRoutes.includes(url.pathname))
    const target=await b.request(url.pathname+url.search)
    assert.equal(target.status,200)
    assert.equal(target.headers.has('set-cookie'),false)
  }
  assert.equal((await b.request('/app')).location,'/login')
  assert.equal(f.messages.length,0)
})

test('Shutdown: accepted requests complete and repeated closes share one drain',async()=>{
  const f=await pilot()
  const stage=f.site.fetch(new Request(origin+'/help'))
  const first=f.site.close()
  assert.equal(first,f.site.close())
  assert.equal((await stage).status,200)
  await first
  for(const path of ['/readyz','/healthz']){
    const response=await f.site.fetch(new Request(origin+path))
    assert.equal(response.status,503)
    assert.deepEqual(await response.json(),{ok:false})
  }
  await f.site.close()
})

test('Operator CLI: rehearse a matching backup, reject a different valid generation and restore to a new directory',async t=>{
  const root=mkdtempSync(join(tmpdir(),'scrollink rehearsal-'))
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  const dir=join(root,'data'),work=join(root,'rehearsal'),out=join(root,'isolated')
  const one=join(root,'one.slbackup'),two=join(root,'two.slbackup')
  mkdirSync(work,{mode:0o700})
  const marker=join(work,'keep.txt')
  writeFileSync(marker,'unchanged',{mode:0o600})
  const key=tempKey()
  const local=await pilot({directory:dir})
  const run=(args,backupKey=key)=>{
    const env={SCROLLINK_BACKUP_KEY:backupKey}
    if(args[1]==='backup')env.SCROLLINK_DATA=dir
    if(process.platform==='win32')env.SystemRoot=process.env.SystemRoot
    const result=spawnSync(process.execPath,args,{env,timeout:15_000,encoding:'utf8'})
    assert.ok(!result.error)
    const text=result.stdout+result.stderr
    assert.ok([key,backupKey,email,root].every(item=>!text.includes(item)))
    return result
  }
  const create=file=>{
    const result=run(['server/snapshot.mjs','backup',file])
    assert.equal(result.status,0)
    assert.ok(result.stdout.includes('SHA256='+digest(file)))
    return digest(file)
  }
  let shaOne,shaTwo
  try{
    shaOne=create(one)
    await register(local,local.browser(),email,makePassword())
    shaTwo=create(two)
  }finally{await local.site.close()}
  const before=digest(join(dir,'accounts.sqlite'))
  const check=(file,sha,backupKey=key)=>run(['server/verify-backup.mjs',file,sha,work],backupKey)
  const restore=sha=>run(['server/snapshot.mjs','restore',two,out,sha])
  for(const [file,sha,total] of [[one,shaOne,0],[two,shaTwo,1]]){
    const result=check(file,sha)
    assert.equal(result.status,0)
    assert.deepEqual(JSON.parse(result.stdout),{verified:true,sha256:sha,accounts:total,resetRequired:total})
  }
  assert.equal(check(two,shaOne).status,1)
  assert.equal(check(two,shaTwo,tempKey()).status,1)
  assert.equal(check(one,'missing').status,1)
  assert.equal(run(['server/verify-backup.mjs',two,shaTwo]).status,1)
  assert.equal(restore(shaOne).status,1)
  assert.equal(existsSync(out),false)
  assert.deepEqual(readdirSync(work),['keep.txt'])
  assert.equal(readFileSync(marker,'utf8'),'unchanged')
  assert.equal(restore(shaTwo).status,0)
  const copy=new DatabaseSync(join(out,'accounts.sqlite'),{readOnly:true})
  try{
    for(const table of ['user','sl_recovery'])assert.equal(copy.prepare('SELECT count(*) AS n FROM '+table).get().n,1)
    for(const table of ['sl_state','sl_join','sl_quota'])assert.equal(copy.prepare('SELECT count(*) AS n FROM '+table).get().n,0)
  }finally{copy.close()}
  assert.equal(restore(shaTwo).status,1)
  assert.equal(digest(one),shaOne)
  assert.equal(digest(two),shaTwo)
  assert.equal(digest(join(dir,'accounts.sqlite')),before)
})
