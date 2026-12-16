import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectImage,planImport,inspectFiles,decodePlan,LIMITS} from '../product/client/imports.js'
import {readFile} from 'node:fs/promises'
const PNG=Buffer.from('89504e470d0a1a0a0000000d494844520000032000000400080200000000000000','hex')
const JPEG=Buffer.from('ffd8ffeb000600112233ffc0000b080400032001011100ffd9','hex')
const WebP=Buffer.from('524946461600000057454250565038580a000000000000001f0300ff0300','hex')
const makeFile=(data,name='image.png')=>new File([data],name)
test('header sniffing supports standard screenshot containers regardless of filename',()=>{
  for(const [data,format] of [[PNG,'PNG'],[JPEG,'JPG'],[WebP,'WebP']]){
    assert.deepEqual(inspectImage(data),{format,width:800,height:1024})
  }
})
test('EXIF rotation swaps size before selecting target width',()=>{
  const exif=Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex')
  assert.deepEqual(inspectImage(Buffer.concat([JPEG.subarray(0,2),exif,JPEG.subarray(2)])),{format:'JPG',width:1024,height:800})
})
test('animated files are rejected before rasterization',()=>{
  const apng=Buffer.concat([PNG,Buffer.from('000000086163544c','hex')])
  assert.throws(()=>inspectImage(apng),/动图/)
  const anim=Buffer.from(WebP);anim[20]=2
  assert.throws(()=>inspectImage(anim),/动图/)
  assert.throws(()=>inspectImage(Buffer.from('not a screenshot')),/静态/)
})
test('asymmetric import chooses the smallest width on a new project, existing width when appending',()=>{
  const wide={width:1200,height:1800},phone={width:780,height:1688}
  const fresh=planImport([wide,phone])
  assert.equal(fresh.width,780);assert.equal(fresh.items[0].outputHeight,1170);assert.equal(fresh.resize,true)
  const add=planImport([phone],[wide])
  assert.equal(add.width,1200);assert.equal(add.items[0].outputHeight,2597)
  assert.throws(()=>planImport([phone],[wide],500),/限制/)
  assert.throws(()=>planImport([{width:1,height:1000}],[wide]),/16,384/)
})
test('size, count and type checks reject the entire group without partial editing',async()=>{
  const files=[makeFile(PNG),makeFile('bad image')]
  await assert.rejects(inspectFiles(files),/第 2 张/)
  await assert.rejects(inspectFiles([makeFile('')]),/为空/)
  await assert.rejects(inspectFiles([{size:LIMITS.bytes+1}]),/MiB/)
  await assert.rejects(inspectFiles(Array.from({length:25},()=>files[0])),/24 张/)
  assert.throws(()=>planImport([{width:4096,height:4100}]),/1,600/)
  assert.throws(()=>planImport([{width:4097,height:1}]),/4,096/)
})
test('actual WebP asset headers and names load with a File/Blob inspector',async()=>{
  const files=await Promise.all([1,2,3].map(async n=>makeFile(await readFile(new URL('../product/client/assets/demo-'+n+'.webp',import.meta.url)),'image '+n+'.webp')))
  const plan=await inspectFiles(files)
  assert.equal(plan.width,780);assert.equal(plan.pixels,780*1688*3)
  assert.equal(plan.items[1].name,'image 2.webp')
  assert.equal(plan.resize,false)
})
test('browser adapter releases image handles and avoids smoothing ones not resized',async t=>{
  const calls=[],released=[]
  const ctx={fillRect(){},drawImage(img,x,y,w,h){calls.push([w,h,this.imageSmoothingEnabled])}}
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  globalThis.createImageBitmap=async file=>({width:file.w,height:file.h,close(){released.push(file)}})
  t.after(()=>{delete globalThis.createImageBitmap;delete globalThis.document})
  const pair=[{width:800,height:1024},{width:400,height:512}].map(it=>({...it,file:{w:it.width,h:it.height}}))
  const batch=await decodePlan(planImport(pair))
  assert.deepEqual(calls,[[400,512,true],[400,512,false]])
  assert.equal(released.length,2)
  assert.notEqual(batch[0].id,batch[1].id)
  const bad=planImport([{...pair[0],file:{w:100,h:33}}])
  await assert.rejects(decodePlan(bad),/尺寸异常/)
  assert.equal(released.length,3)
})
test('abort does not open any file or produce an output',async()=>{
  const c=new AbortController();c.abort()
  await assert.rejects(inspectFiles([makeFile(PNG)],[],{signal:c.signal}),{name:'AbortError'})
  await assert.rejects(decodePlan(planImport([{width:31,height:40}]),{signal:c.signal}),{name:'AbortError'})
})

