import { DatabaseSync } from 'node:sqlite'
import { createHmac } from 'node:crypto'
import { symmetricEncrypt, symmetricDecrypt } from 'better-auth/crypto'
import { existsSync, lstatSync, mkdirSync, chmodSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'

// SQLite is intentional for this single-instance private pilot. Only the
// account db is writable; it is never under the directory served to visitors.
export function openStore({directory,secret}) {
  if (directory !== ':memory:') {
    if (!isAbsolute(directory)) throw Error('Use an absolute private data directory')
    mkdirSync(directory,{recursive:true,mode:0o700})
    const dir = lstatSync(directory)
    if (!dir.isDirectory() || (process.platform !== 'win32' && (dir.mode & 0o077))) {
      throw Error('Use a private, non-symlink directory (0700)')
    }
  }
  const file=directory===':memory:'?directory:join(directory,'accounts.sqlite')
  if (existsSync(file) && !lstatSync(file).isFile()) throw Error('Account data must be a regular file')
  const db=new DatabaseSync(file,{timeout:5000})
  const schema=db.prepare('PRAGMA user_version').get().user_version
  if(schema!==0&&schema!==1){db.close();throw Error('This database requires a different application release')}
  if (file!==':memory:') chmodSync(file,0o600)
  db.exec('PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA secure_delete=ON;')
  db.exec([
    'CREATE TABLE IF NOT EXISTS sl_recovery (user_id TEXT PRIMARY KEY) STRICT;',
    'CREATE TABLE IF NOT EXISTS sl_state (k TEXT PRIMARY KEY, v TEXT NOT NULL, expires INTEGER NOT NULL) STRICT;',
    'CREATE INDEX IF NOT EXISTS sl_state_expiry ON sl_state(expires);',
    'CREATE TABLE IF NOT EXISTS sl_quota (k TEXT PRIMARY KEY, uses INTEGER NOT NULL, until_ms INTEGER NOT NULL) STRICT;',
    'CREATE INDEX IF NOT EXISTS sl_quota_expiry ON sl_quota(until_ms);',
    'CREATE TABLE IF NOT EXISTS sl_join (k TEXT PRIMARY KEY, user_id TEXT NOT NULL, keep INTEGER NOT NULL, expires INTEGER NOT NULL) STRICT;',
    'CREATE INDEX IF NOT EXISTS sl_join_expiry ON sl_join(expires);'
  ].join('\n'))
  const keyed=(purpose,value)=>createHmac('sha256',secret).update(purpose).update('\x00').update(value).digest('hex')
  const digest=key=>keyed('kv',key)
  const decode=async(k,entry)=>{
    if(!entry || entry.expires <= Date.now())return null
    return symmetricDecrypt({key:keyed('box',k),data:entry.v})
  }
  const get=db.prepare('SELECT v,expires FROM sl_state WHERE k=?')
  const take=db.prepare('DELETE FROM sl_state WHERE k=? RETURNING v,expires')
  const put=db.prepare('INSERT INTO sl_state(k,v,expires) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v,expires=excluded.expires')
  const remove=db.prepare('DELETE FROM sl_state WHERE k=?')
  // Better Auth owns creation, verification, expiry & revocation. This is
  // its documented secondary-storage adapter. Session keys and per-account
  // indexes never appear as raw keys or readable bearer data on disk.
  const secondaryStorage={
    async get(key){const k=digest(key);return decode(k,get.get(k))},
    async getAndDelete(key){const k=digest(key);return decode(k,take.get(k))},
    async set(key,value,ttl) {
      const k=digest(key)
      const end=ttl==null?Number.MAX_SAFE_INTEGER:Date.now()+Math.floor(ttl*1000)
      if (end<=Date.now()){remove.run(k);return}
      const v=await symmetricEncrypt({key:keyed('box',k),data:value})
      put.run(k,v,end)
    },
    async delete(key){remove.run(digest(key))}
  }
  const count=db.prepare('INSERT INTO sl_quota(k,uses,until_ms) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET uses=CASE WHEN until_ms<=? THEN 1 ELSE uses+1 END,until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END RETURNING uses,until_ms')
  function allow(purpose,key,max,seconds){
    const now=Date.now()
    const row=count.get(keyed('quota:'+purpose,key),now+seconds*1000,now,now)
    return row.uses>max ? Math.max(1,Math.ceil((row.until_ms-now)/1000)) : 0
  }
  const hits=db.prepare('SELECT until_ms FROM sl_quota WHERE k=?')
  function remaining(purpose,key){
    const entry=hits.get(keyed('quota:'+purpose,key))
    return entry?Math.max(0,Math.ceil((entry.until_ms-Date.now())/1000)):0
  }
  const joinKey=(csrf,email)=>keyed('join',csrf+'\x00'+email)
  function beginJoin(csrf,email,id,keep){
    const key=joinKey(csrf,email)
    db.prepare('INSERT INTO sl_join VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET user_id=excluded.user_id,keep=excluded.keep,expires=excluded.expires').run(key,id,keep?1:0,Date.now()+600000)
  }
  function pending(csrf,email){
    return db.prepare('SELECT j.user_id, j.keep FROM sl_join j JOIN user u ON u.id=j.user_id WHERE j.k=? AND u.email=? AND u.emailVerified=0 AND j.expires>?').get(joinKey(csrf,email),email,Date.now())
  }
  function finishJoin(id){db.prepare('DELETE FROM sl_join WHERE user_id=?').run(id)}
  function purge(){
    const now=Date.now()
    db.prepare('DELETE FROM sl_state WHERE expires<=?').run(now)
    db.prepare('DELETE FROM sl_quota WHERE until_ms<=?').run(now)
    db.prepare('DELETE FROM sl_join WHERE expires<=?').run(now)
  }
  function user(email){return db.prepare('SELECT id,emailVerified FROM user WHERE email=?').get(email)}
  // A restored copy cannot re-enable credentials that have since changed.
  function recoveryRequired(email){
    return !!db.prepare('SELECT 1 FROM sl_recovery r JOIN user u ON u.id=r.user_id WHERE u.email=?').get(email)
  }
  function finishRecovery(id){db.prepare('DELETE FROM sl_recovery WHERE user_id=?').run(id)}
  function ready(){
    try{
      // Check that we can still read the actual account and revocation tables.
      db.prepare('SELECT u.id FROM user u LEFT JOIN account a ON a.userId=u.id LEFT JOIN sl_recovery r ON r.user_id=u.id LIMIT 1').get()
      db.prepare('SELECT expires FROM sl_state LIMIT 1').get()
      return db.prepare('PRAGMA user_version').get().user_version===1
    }catch{return false}
  }
  return {db,keyed,secondaryStorage,allow,remaining,beginJoin,pending,finishJoin,purge,user,recoveryRequired,finishRecovery,ready}
}
