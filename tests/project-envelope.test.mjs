import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {encodeArchive,decodeArchive} from '../product/client/archive.js'
import {evaluateChange} from '../contracts/project-v1.mjs'

// A 1x1 solid #ff5736 PNG. No canvas, filesystem, browser storage or network.
// This checks the real archive envelope, not full editor-manifest validation.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4H272HwAGcQKM5C5ibAAAAABJRU5ErkJggg==','base64')
const id=()=>randomBytes(16).toString('hex')

test('An actual local encrypted envelope matches the candidate metadata contract and reopens unchanged',async()=>{
  const frame={width:1,height:1,id:id()}
  const manifest={frames:[frame]}
  const password=randomBytes(24).toString('base64url')
  const seal=await encodeArchive(manifest,[frame],password,{render:()=>new Blob([png],{type:'image/png'})})
  const bytes=Buffer.from(await seal.arrayBuffer())
  const proposal={version:1,operation:'put',projectId:id(),revision:id(),baseRevision:null,
    archive:bytes.subarray(0,8).toString('ascii'),bytes:seal.size,sha256:createHash('sha256').update(bytes).digest('hex')}
  assert.equal(proposal.archive,'SCROLL02')
  const first=evaluateChange('synthetic',proposal,null)
  assert.equal(first.outcome,'eligible')
  assert.equal(evaluateChange('synthetic',proposal,first.record).outcome,'unchanged')
  let restored=0
  const state=await decodeArchive(seal,password,value=>value,(_,data,index)=>{
    assert.equal(index,0)
    assert.deepEqual(Buffer.from(data),png)
    restored++
  })
  assert.deepEqual(state,manifest)
  assert.equal(restored,1)
})
