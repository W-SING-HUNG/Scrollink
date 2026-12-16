/**
 * Private-pilot preparation. Does not listen, log account records, send
 * mail, touch a browser profile or read a project. Never run on a trial.
 * "new" is the sole production provisioning path, not an automatic repair.
 */
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,randomUUID} from 'node:crypto'
import {lstatSync,realpathSync,readdirSync,openSync,closeSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {externalPath} from './locations.mjs'
import {openStore} from './store.mjs'
import {identityServices} from './identity.mjs'
import {configuration} from './mail.mjs'
import {readPolicy} from './policy.mjs'
import {installed} from './dependencies.mjs'
import {publicRoutes,publicPath} from './public.mjs'
import {fileURLToPath} from 'node:url'

const format='scrollink-pilot-volume-v1'
const isId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v)
function check(condition){
  if(!condition)throw Error('Confirm the dedicated, private, prepared local volume and its owner binding')
}
function owned(path,folder=false){
  const st=lstatSync(path)
  check(folder?st.isDirectory():st.isFile()&&st.nlink===1&&st.size>0)
  if(process.platform!=='win32'){
    check(!(st.mode&0o077))
    if(process.geteuid)check(st.uid===process.geteuid())
  }
  return st
}
function locations(directory){
  check(externalPath(directory))
  const root=resolve(directory)
  owned(root,true)
  check(externalPath(realpathSync(root)))
  return {root,file:join(root,'accounts.sqlite'),stamp:join(root,'pilot-volume.sqlite')}
}
function inspect(file){
  const st=owned(file)
  const db=new DatabaseSync(file,{readOnly:true,timeout:2000})
  try{
    check(db.prepare('PRAGMA user_version').get().user_version===1)
    check(db.prepare('PRAGMA quick_check(1)').get().quick_check==='ok')
    check(!db.prepare('PRAGMA foreign_key_check').get())
    check(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()
      .map(r=>r.name).join(',')==='account,sl_join,sl_quota,sl_recovery,sl_state,user')
    // Confirm the expected account columns without enumerating people.
    db.prepare('SELECT id,emailVerified FROM user LIMIT 0').all()
    db.prepare('SELECT id,userId,providerId FROM account LIMIT 0').all()
    db.prepare('SELECT k,v,expires FROM sl_state LIMIT 0').all()
    return st
  }finally{db.close()}
}

/** The ID identifies a prepared mount, NOT a secret or a backup generation.
 * Snapshots never include it. Verify provenance before adopting any restore.
 */
export async function initializeData(directory,mode){
  check(mode==='new'||mode==='adopt')
  const {root,file,stamp}=locations(directory)
  if(mode==='new')check(readdirSync(root).length===0)
  else inspect(file)
  // No replacement or auto-retry after interruption. Incomplete preparation
  // must be inspected by the operator, never "fixed" by the web process.
  closeSync(openSync(stamp,'wx',0o600))
  if(mode==='new'){
    closeSync(openSync(file,'wx',0o600))
    // Migrate only the brand new empty shell. No account, credential, session
    // or outbound transport is ever provisioned by this command.
    const secret=randomBytes(48).toString('base64url')
    const store=openStore({directory:root,secret})
    try{
      await identityServices({origin:'https://init.example.invalid',store,secret,
        send:()=>{throw Error('Initialization cannot send mail')}})
      check(store.db.prepare('SELECT COUNT(*) AS count FROM user').get().count===0)
    }finally{store.db.close()}
  }
  inspect(file)
  const id=randomUUID()
  const db=new DatabaseSync(stamp)
  try{
    db.exec('PRAGMA synchronous=FULL; BEGIN EXCLUSIVE; CREATE TABLE volume (format TEXT PRIMARY KEY, id TEXT NOT NULL) STRICT')
    db.prepare('INSERT INTO volume(format,id) VALUES(?,?)').run(format,id)
    db.exec('COMMIT')
  }finally{db.close()}
  return id
}

/** One web process per prepared local volume. SQLite releases the reserved
 * write transaction on exit. Use a separate database so online backups of
 * accounts.sqlite and the ordinary request path are unaffected.
 */
export function acquireVolume(directory,id){
  check(isId(id))
  const {file,stamp}=locations(directory)
  const marker=owned(stamp)
  const lock=new DatabaseSync(stamp,{timeout:0})
  try{
    lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE')
    check(lock.prepare('SELECT id FROM volume WHERE format=?').get(format)?.id===id)
    const initial=inspect(file)
    let held=true
    const same=(name,original)=>{
      const st=owned(name)
      check(st.ino===original.ino&&st.dev===original.dev)
    }
    return {
      verify(){check(held);same(stamp,marker);same(file,initial)},
      release(){if(held){held=false;try{lock.exec('ROLLBACK')}finally{lock.close()}}}
    }
  }catch(e){lock.close();throw e}
}
export function checkBuild(){
  const [major,minor]=process.versions.node.split('.').map(Number)
  check(major===24&&minor>=15&&installed())
  const artifacts=['dist/home.html','dist/member.html','dist/workspace.html','views/account-ui.js']
  for(const path of publicRoutes)for(const signed of [false,true])artifacts.push(publicPath(path,signed,false))
  for(const name of artifacts){
    const info=lstatSync(fileURLToPath(new URL('../'+name,import.meta.url)))
    check(info.isFile()&&info.size>0)
  }
}
export function preflight(env){
  const options=configuration(env)
  checkBuild()
  readPolicy(options.policyFile)
  const lease=acquireVolume(options.directory,env.SCROLLINK_DATA_ID)
  try{lease.verify()}finally{lease.release()}
}
if(import.meta.main){
  process.umask(0o077)
  try{
    check(process.env.NODE_ENV==='production'&&process.argv.length===3)
    if(process.argv[2]==='check'){
      preflight(process.env)
      console.log('Local checks passed: configuration, policy shape/date, build presence, bound database and single writer. No network or delivery check; NOT a launch decision.')
    }else{
      const id=await initializeData(process.env.SCROLLINK_DATA,process.argv[2])
      console.log('Prepared private volume. Retain this non-secret ID in the matching deployment configuration:')
      console.log('SCROLLINK_DATA_ID='+id)
    }
  }catch{
    console.error('Stopped. Verify the documented command, environment, build, policy, dedicated data mount, volume binding and single instance. Do not initialize over an existing database.')
    process.exitCode=1
  }
}
