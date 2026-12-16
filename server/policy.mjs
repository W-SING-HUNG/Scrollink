/**
 * Local, offline whole-password policy for the invitation pilot.
 * A deployment supplies its own authorized digest catalog. This module only
 * consumes it. It never exports a password, digest or match to another service.
 * Existing credentials remain usable: checked only on set/change/recovery.
 */
import {createHash} from 'node:crypto'
import {readFileSync,lstatSync,realpathSync} from 'node:fs'
import {externalPath} from './locations.mjs'

const maximumAge=90*86400000
function validate(condition){
  if(!condition)throw Error('An up-to-date, licensed local password policy is required')
}
export function readPolicy(path,now=Date.now()){
  validate(externalPath(path))
  const info=lstatSync(path)
  validate(info.isFile()&&info.size<=16*1024*1024&&externalPath(realpathSync(path)))
  const data=JSON.parse(readFileSync(path,'utf8'))
  validate(data?.format==='scrollink-policy-v1'&&data.normalization==='NFC'&&
    data.algorithm==='sha256'&&data.minCodePoints===15)
  const issued=Date.parse(data.asOf)
  validate(Number.isFinite(issued)&&issued<=now&&now-issued<maximumAge)
  const hashes=rows=>{
    validate(Array.isArray(rows)&&rows.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))
    return new Set(rows)
  }
  const common=hashes(data.common)
  const compromised=hashes(data.compromised)
  // These thresholds validate shape, not provenance, rank or coverage.
  // See docs/deploy.md for the independent operator review.
  validate(common.size>=3000&&compromised.size>0)
  const deadline=issued+maximumAge
  return {
    current:()=>Date.now()<deadline,
    blocked(value){
      if(Date.now()>=deadline)throw Error('Operator password policy review required')
      const digest=createHash('sha256').update(value.normalize('NFC'),'utf8').digest('hex')
      return common.has(digest)||compromised.has(digest)
    }
  }
}
