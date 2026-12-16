/** Operator CLI only. No HTTP endpoint, credential prompts, or in-place restore.
 * Input: a private v1 database or a trusted, authenticated snapshot.
 * The SQLite online backup API includes committed WAL changes. */
import {backup as sqliteBackup, DatabaseSync} from 'node:sqlite'
import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,lstatSync,mkdtempSync,rmSync,existsSync,linkSync,renameSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {externalPath} from './locations.mjs'

const format=Buffer.from('Scrollink-accounts-v1\n','ascii')
const max=64*1024*1024
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex')
function pathCheck(path){
  if(!externalPath(path))throw Error('Use a private absolute path outside this installation')
  return resolve(path)
}
function privateDirectory(path){
  const stat=lstatSync(path)
  if(!stat.isDirectory()||process.platform!=='win32'&&(stat.mode&0o077))throw Error('Use a private directory (0700)')
}
function regular(path,limit){
  const stat=lstatSync(path)
  if(!stat.isFile()||stat.size>limit||stat.size<=0)throw Error('Expected a non-empty regular file within the pilot size limit')
}
function keyFor(value){
  const key=Buffer.from(value||'','base64url')
  if(key.length!==32||key.toString('base64url')!==value||new Set(key).size<16)throw Error('Use a dedicated random backup key')
  return key
}
function check(db){
  if(db.prepare('PRAGMA user_version').get().user_version!==1)throw Error('Unsupported schema')
  if(db.prepare('PRAGMA integrity_check(1)').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('Database check failed')
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(r=>r.name)
  if(tables.join(',')!=='account,sl_join,sl_quota,sl_recovery,sl_state,user')throw Error('Unexpected tables: verify release and migration')
}
function protect(bytes,key){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(format)
  return Buffer.concat([format,iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
}
function unprotect(bytes,key){
  if(!bytes.subarray(0,format.length).equals(format)||bytes.length<=format.length+28)throw Error('Not a v1 archive')
  const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(format.length,format.length+12))
  decipher.setAAD(format)
  decipher.setAuthTag(bytes.subarray(-16))
  return Buffer.concat([decipher.update(bytes.subarray(format.length+12,-16)),decipher.final()])
}
function prepareDestination(dest){
  const parent=dirname(dest)
  privateDirectory(parent)
  if(existsSync(dest))throw Error('Target must not exist')
  return parent
}
export async function backupAccounts(from,to,backupKey){
  const key=keyFor(backupKey)
  const source=pathCheck(from),dest=pathCheck(to)
  privateDirectory(source)
  const file=join(source,'accounts.sqlite')
  regular(file,max)
  const temp=mkdtempSync(join(prepareDestination(dest),'.scrollink-'))
  try{
    const snapshot=join(temp,'accounts.sqlite')
    const db=new DatabaseSync(file,{readOnly:true,timeout:5000})
    try{await sqliteBackup(db,snapshot)}finally{db.close()}
    regular(snapshot,max)
    const copy=new DatabaseSync(snapshot)
    try{
      check(copy)
      copy.exec('PRAGMA journal_mode=DELETE;PRAGMA secure_delete=ON;BEGIN IMMEDIATE;DELETE FROM sl_state;DELETE FROM sl_join;DELETE FROM sl_quota;COMMIT;VACUUM;')
      check(copy)
    }finally{copy.close()}
    const sealed=join(temp,'sealed')
    const data=readFileSync(snapshot)
    const encoded=protect(data,key)
    if(!unprotect(encoded,key).equals(data))throw Error('Snapshot self-check failed')
    writeFileSync(sealed,encoded,{mode:0o600,flag:'wx',flush:true})
    // Atomic publication on the same filesystem; never overwrite an old copy.
    const digest=sha256(encoded)
    if(sha256(readFileSync(sealed))!==digest)throw Error('Snapshot readback failed')
    linkSync(sealed,dest)
    return digest
  }finally{rmSync(temp,{recursive:true,force:true})}
}
// Only a regular restore publishes an account database. A verification
// rehearsal follows the identical path but discards the isolated copy.
function unpack(from,backupKey,expected,parent,dest){
  const key=keyFor(backupKey)
  const file=pathCheck(from)
  privateDirectory(dirname(file))
  regular(file,max+format.length+28)
  // Match the requested generation and authenticate those exact same bytes
  // before writing any plaintext. Two valid backups can share a backup key.
  const archive=readFileSync(file)
  const digest=sha256(archive)
  if(expected!==undefined&&(!/^[a-f0-9]{64}$/i.test(expected)||expected.toLowerCase()!==digest)){
    throw Error('Snapshot does not match the selected generation')
  }
  const bytes=unprotect(archive,key)
  const temp=mkdtempSync(join(parent,'.scrollink-'))
  try{
    const restored=join(temp,'accounts.sqlite')
    writeFileSync(restored,bytes,{mode:0o600,flag:'wx',flush:true})
    const db=new DatabaseSync(restored)
    try{
      check(db)
      db.exec('PRAGMA journal_mode=DELETE;PRAGMA secure_delete=ON;BEGIN IMMEDIATE;DELETE FROM sl_state;DELETE FROM sl_join;DELETE FROM sl_quota;INSERT OR IGNORE INTO sl_recovery(user_id) SELECT id FROM user;COMMIT;')
      check(db)
      // Read only aggregate counts and never return identity fields.
      const {users,resets,pending}=db.prepare(`
        SELECT (SELECT count(*) FROM user) AS users,
               (SELECT count(*) FROM user JOIN sl_recovery ON user.id=sl_recovery.user_id) AS resets,
               (SELECT count(*) FROM sl_state)+(SELECT count(*) FROM sl_join)+(SELECT count(*) FROM sl_quota) AS pending
      `).get()
      if(users!==resets||pending!==0)throw Error('Incomplete recovery state')
      if(!dest)return {sha256:digest,accounts:users,resetRequired:resets}
    }finally{db.close()}
    // Never replace an existing directory or file.
    mkdirSync(dest,{mode:0o700})
    renameSync(restored,join(dest,'accounts.sqlite'))
    return digest
  }finally{rmSync(temp,{recursive:true,force:true})}
}

export function restoreAccounts(from,to,backupKey,expected){
  const dest=pathCheck(to)
  return unpack(from,backupKey,expected,prepareDestination(dest),dest)
}
export function verifyBackup(from,expected,backupKey,workingDirectory){
  if(typeof expected!=='string'||!/^[a-f0-9]{64}$/i.test(expected))throw Error('Expected the trusted SHA-256')
  const parent=pathCheck(workingDirectory)
  privateDirectory(parent)
  return unpack(from,backupKey,expected,parent)
}
export function operatorKey(env){
  const key=env.SCROLLINK_BACKUP_KEY
  if(!key||key===env.SCROLLINK_SECRET||key===env.SMTP_PASSWORD)throw Error('Independent backup key required')
  return key
}
if(import.meta.main){
  process.umask(0o077)
  try{
    const [action,...args]=process.argv.slice(2)
    const key=operatorKey(process.env)
    let digest
    if(action==='backup'&&args.length===1){
      digest=await backupAccounts(process.env.SCROLLINK_DATA,args[0],key)
    }else if(action==='restore'&&(args.length===2||args.length===3)){
      digest=restoreAccounts(args[0],args[1],key,args[2])
    }else throw Error('Expected a backup file and, for restore, a new directory and optional SHA-256')
    console.log(action==='backup'?'Encrypted account snapshot verified.':'New isolated account copy verified. All users must reset by email before signing in.')
    console.log('SHA256='+digest)
  }catch{
    console.error('Snapshot operation failed. Check the key, private paths, available space, schema and empty target. See docs/deploy.md.')
    process.exitCode=1
  }
}
