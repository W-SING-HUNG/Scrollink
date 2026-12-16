/** No listener, no SMTP and no browser storage. Every path is local to
 * this test. Never include credentials, verification codes or URLs in a log. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,rmSync,copyFileSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {pilot,register,login,makePassword} from './fixture.mjs'
import {encodeArchive,decodeArchive} from '../product/client/archive.js'
import {restoreState,projectManifest} from '../product/client/project-codec.js'
import {setScope} from '../product/client/account-scope.js'
import {projectSpace} from '../product/client/project-store.js'
import {inspectImage} from '../product/client/imports.js'
import {acquireVolume} from '../server/volume.mjs'

const secret=()=>randomBytes(32).toString('base64url')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
function cli(key,dir,...args){
  const env={SCROLLINK_BACKUP_KEY:key}
  if(dir)env.SCROLLINK_DATA=dir
  if(process.platform==='win32')env.SystemRoot=process.env.SystemRoot
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../server/snapshot.mjs',import.meta.url)),...args],{env,encoding:'utf8',timeout:30000})
  assert.equal(r.status,0,'Operator CLI failed for '+args[0])
}
function volumeCli(directory,action,extra={}){
  const env={NODE_ENV:'production',SCROLLINK_DATA:directory,...extra}
  if(process.platform==='win32')env.SystemRoot=process.env.SystemRoot
  const entry=fileURLToPath(new URL('../server/volume.mjs',import.meta.url))
  const r=spawnSync(process.execPath,[entry,action],{env,encoding:'utf8',timeout:30000})
  assert.equal(r.status,0,'Offline volume command failed for '+action)
  if(action==='adopt'||action==='new'){
    const id=r.stdout.match(/SCROLLINK_DATA_ID=([a-f0-9-]{36})/i)?.[1]
    assert.ok(id)
    return id
  }
  assert.ok(r.stdout.toLowerCase().includes('no network'))
}
async function verifiedPilot(directory,secret,id){
  const lease=acquireVolume(directory,id)
  try{
    lease.verify()
    const local=await pilot({directory,secret})
    const close=local.site.close.bind(local.site)
    return {...local,finish:async()=>{try{await close();lease.verify()}finally{lease.release()}}}
  }catch(e){lease.release();throw e}
}
async function space(browser){
  const r=await browser.request('/api/session')
  assert.equal(r.status,200)
  setScope(JSON.parse(r.html).scope)
  try{return projectSpace()}finally{setScope('locked')}
}
async function example(num){
  const raster=readFileSync(new URL('../product/web/case-'+num+'.png',import.meta.url))
  const frame={id:'sheet',name:'sheet-'+num+'.png',width:870,height:1160}
  const mask={id:'stamp',x:51,y:44,w:80,h:80,color:'#334dae',source:'manual',kind:'avatar',alias:'A'}
  const records={format:2,frames:[frame],seams:[],trim:{top:0,bottom:0},masks:[mask],marks:[],
    coverage:[{mask,anchors:[{id:frame.id,y:44,h:80}],projected:[mask.id]}]}
  const pass=makePassword()
  const sealed=await encodeArchive(records,[frame],pass,{render:()=>new Blob([raster],{type:'image/png'})})
  return {frame,mask,pass,sealed,check:hash(raster)}
}
async function checkProject(original){
  const {frame,mask,pass,sealed,check}=original
  let images=0
  const state=await decodeArchive(sealed,pass,restoreState,(_,bytes)=>{
    assert.equal(hash(bytes),check)
    assert.deepEqual(inspectImage(bytes.buffer),{format:'PNG',width:frame.width,height:frame.height})
    images++
  })
  assert.equal(images,1)
  const raw=projectManifest(state)
  assert.deepEqual(raw.frames,[frame])
  assert.deepEqual(raw.masks,[mask])
  assert.deepEqual(raw.coverage[0].projected,[mask.id])
}
function counts(target){
  const copy=new DatabaseSync(join(target,'accounts.sqlite'),{readOnly:true})
  try{
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
    assert.equal(copy.prepare('PRAGMA user_version').get().user_version,1)
    return ['user','sl_recovery','sl_state','sl_join','sl_quota'].map(t=>copy.prepare('SELECT COUNT(*) AS n FROM '+t).get().n)
  }finally{copy.close()}
}
test('Operator drill: three generations, rotated backup key, original project spaces and independent SCROLL02 files',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sl-dr-'))
  t.after(()=>{setScope('device');rmSync(dir,{recursive:true,force:true})})
  const source=join(dir,'data'),storage=join(dir,'backup'),copied=join(dir,'copied')
  for(const dest of [storage,copied])mkdirSync(dest,{mode:0o700})
  const keyOne=secret(),keyTwo=secret(),primarySecret=secret()
  const a={email:'a@example.invalid',pass:makePassword()},b={email:'b@example.invalid',pass:makePassword()}
  const files=new Map(),history=[]
  async function capture(users,key){
    const file='g'+(history.length+1)+'.slbackup',origin=join(storage,file),replica=join(copied,file)
    cli(key,source,'backup',origin)
    copyFileSync(origin,replica)
    const digest=hash(readFileSync(origin))
    assert.equal(hash(readFileSync(replica)),digest)
    history.push({key,users,replica,digest})
  }
  // Existing application-shaped schema, before any mount was prepared.
  const beforeAdopt=await pilot({directory:source,secret:primarySecret})
  try{
    const first=beforeAdopt.browser()
    await register(beforeAdopt,first,a.email,a.pass)
    a.area=await space(first)
    files.set(a.area,await example(1))
    assert.equal(beforeAdopt.events.length,0)
  }finally{await beforeAdopt.site.close()}
  const beforeHash=hash(readFileSync(join(source,'accounts.sqlite')))
  // Simulates an existing schema-1 directory before production mount IDs.
  // A marker is not part of a snapshot and never selects a restore point.
  const sourceId=volumeCli(source,'adopt')
  const mounts=new Set([sourceId])
  const fakePolicy=join(dir,'synthetic-policy.json')
  writeFileSync(fakePolicy,JSON.stringify({format:'scrollink-policy-v1',normalization:'NFC',
    algorithm:'sha256',minCodePoints:15,asOf:new Date().toISOString(),
    common:Array.from({length:3000},(_,i)=>hash('synthetic-'+i)),
    compromised:[hash('synthetic-shape-only')]}),{mode:0o600})
  const checkMount=(area,id,appSecret)=>volumeCli(area,'check',{
    SCROLLINK_DATA_ID:id,SCROLLINK_SECRET:appSecret,SCROLLINK_ORIGIN:'https://accounts.example.org',
    SCROLLINK_ALLOW:'one@example.org,two@example.org',SCROLLINK_BLOCKLIST:fakePolicy,
    SCROLLINK_SUPPORT:'support@example.org',SMTP_HOST:'smtp.example.org',
    SMTP_PORT:'587',SMTP_FROM:'sender@example.org',SMTP_USER:'qa',SMTP_PASSWORD:secret()})
  checkMount(source,sourceId,primarySecret)
  assert.equal(hash(readFileSync(join(source,'accounts.sqlite'))),beforeHash)
  // Independent greenfield volume: provisioning and a cold read before traffic.
  const empty=join(dir,'fresh'),emptySecret=secret()
  mkdirSync(empty,{mode:0o700})
  const freshId=volumeCli(empty,'new')
  mounts.add(freshId)
  checkMount(empty,freshId,emptySecret)
  assert.deepEqual(counts(empty),[0,0,0,0,0])
  const idle=await verifiedPilot(empty,emptySecret,freshId)
  try{
    assert.equal((await idle.browser().request('/readyz')).status,200)
    assert.equal(idle.messages.length,0)
  }finally{await idle.finish()}
  const live=await verifiedPilot(source,primarySecret,sourceId)
  try{
    const first=live.browser(),second=live.browser()
    await login(first,a.email,a.pass)
    assert.ok(await space(first)===a.area)
    await checkProject(files.get(a.area))
    await capture([a],keyOne)
    await register(live,second,b.email,b.pass)
    b.area=await space(second)
    files.set(b.area,await example(2))
    await capture([a,b],keyOne)
    assert.ok(await space(second)===b.area)
    assert.equal(files.size,2)
    const current=live.browser(),next=makePassword()
    await login(current,a.email,a.pass)
    assert.equal((await current.request('/account/change')).status,200)
    assert.equal((await current.post('change',{currentPassword:a.pass,newPassword:next})).location,'/changed')
    a.pass=next
    await capture([a,b],keyTwo)
    assert.equal(live.events.length,0)
  }finally{await live.finish()}
  assert.equal(readdirSync(storage).length,3)
  const primaryHash=hash(readFileSync(join(source,'accounts.sqlite')))
  for(const [index,{users,key,replica,digest}] of history.entries()){
    assert.equal(hash(readFileSync(replica)),digest)
    const destination=join(dir,'rehearsal-'+index),isolatedSecret=secret()
    cli(key,null,'restore',replica,destination)
    assert.deepEqual(counts(destination),[users.length,users.length,0,0,0])
    const recoveredHash=hash(readFileSync(join(destination,'accounts.sqlite')))
    const mountedId=volumeCli(destination,'adopt')
    mounts.add(mountedId)
    checkMount(destination,mountedId,isolatedSecret)
    assert.equal(hash(readFileSync(join(destination,'accounts.sqlite'))),recoveredHash)
    const local=await verifiedPilot(destination,isolatedSecret,mountedId)
    const recovered=[]
    try{
      for(const user of users){
        const browser=local.browser(),password=makePassword()
        await browser.request('/forgot')
        assert.equal((await browser.post('forgot',{email:user.email})).location,'/reset')
        await browser.request('/reset')
        const code=local.otp(user.email,'forget-password')
        assert.ok(!!code)
        assert.equal((await browser.post('reset',{email:user.email,newPassword:password,code})).location,'/changed')
        await browser.request('/changed')
        await login(browser,user.email,password)
        const area=await space(browser)
        assert.ok(area===user.area)
        await checkProject(files.get(area))
        recovered.push({user,password})
      }
      assert.equal(local.events.length,0)
    }finally{await local.finish()}
    assert.equal(counts(destination)[1],0)
    const restarted=await verifiedPilot(destination,isolatedSecret,mountedId)
    try{
      for(const {user,password} of recovered){
        const browser=restarted.browser()
        await login(browser,user.email,password)
        assert.ok(await space(browser)===user.area)
        assert.equal((await browser.request('/app')).status,200)
      }
    }finally{await restarted.finish()}
    assert.equal(hash(readFileSync(replica)),digest)
  }
  assert.equal(hash(readFileSync(join(source,'accounts.sqlite'))),primaryHash)
  assert.equal(mounts.size,5)
  const restart=await verifiedPilot(source,primarySecret,sourceId)
  try{
    for(const user of [a,b]){
      const browser=restart.browser()
      await login(browser,user.email,user.pass)
      assert.ok(await space(browser)===user.area)
    }
  }finally{await restart.finish()}
})
