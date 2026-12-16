import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateChange,mutation} from '../contracts/project-v1.mjs'
import {readFileSync} from 'node:fs'
import {publicSession} from '../server/identity.mjs'

const first={version:1,operation:'put',projectId:'1'.repeat(32),revision:'2'.repeat(32),baseRevision:null,archive:'SCROLL02',bytes:2414,sha256:'a'.repeat(64)}
const second={...first,revision:'3'.repeat(32),baseRevision:first.revision}
const tombstone={version:1,operation:'remove',projectId:first.projectId,revision:'4'.repeat(32),baseRevision:second.revision}

test('Local-only contract: verified identity is separate from project and revision; stale writes never win',()=>{
  const a=evaluateChange('a',first,null).record
  assert.equal(a.ownerId,'a')
  assert.equal(evaluateChange('b',first,null).record.ownerId,'b')
  assert.equal(evaluateChange('b',second,a).outcome,'unavailable')
  assert.equal(evaluateChange('',second,a).outcome,'require-identity')
  assert.equal(evaluateChange('a',first,a).outcome,'unchanged')
  assert.equal(evaluateChange('a',{...first,bytes:20},a).outcome,'conflict')
  const latest=evaluateChange('a',second,a).record
  assert.equal(evaluateChange('a',first,latest).outcome,'conflict')
  assert.equal(evaluateChange('a',tombstone,a).outcome,'conflict')
  const deleted=evaluateChange('a',tombstone,latest).record
  assert.equal(evaluateChange('a',tombstone,deleted).outcome,'unchanged')
  assert.equal(evaluateChange('a',{...first,baseRevision:deleted.revision},deleted).outcome,'conflict')
})
test('Strict allowlist never accepts local account, email, plaintext title, source bytes or secrets as metadata',()=>{
  for(const name of ['scope','ownerId','email','title','name','raw','body','password','otp']){
    assert.equal(mutation.safeParse({...first,[name]:'x'}).success,false)
  }
  assert.equal(mutation.safeParse({...first,version:2}).success,false)
  assert.equal(mutation.safeParse({...first,bytes:300*1024*1024+1}).success,false)
})
test('Same user ID has the same local namespace across an email update, different ID has a different one. No live sync is enabled.',()=>{
  const build=(id,email)=>publicSession({user:{id,email},session:{createdAt:0,expiresAt:100000}})
  const a=build('ownerA','a@example.invalid')
  assert.equal(a.scope,build('ownerA','b@example.invalid').scope)
  assert.notEqual(a.scope,build('ownerB','a@example.invalid').scope)
  assert.equal(a.sync,false)
  const script=readFileSync(new URL('../server/app.mjs',import.meta.url),'utf8')
  assert.ok(!script.includes('project-v1')&&!script.includes('/api/projects'))
  assert.ok(!readFileSync(new URL('../dist/workspace.html',import.meta.url),'utf8').includes('/api/projects'))
})
