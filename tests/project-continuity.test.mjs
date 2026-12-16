import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {documentState,rebuild} from '../product/client/core.js'
import {planImport} from '../product/client/imports.js'
import {resolveProjectName,copyLabel,localName} from '../product/client/project-store.js'
import {projectManifest,restoreState,saveArchive} from '../product/client/project-codec.js'
import {decodeArchive} from '../product/client/archive.js'

const largeFrames=n=>Array.from({length:n},(_,i)=>({
  id:'part-'+i,name:'第 '+(i+1)+' 屏.png',width:3000,height:4300
}))

test('Project: resizing a desktop cannot prevent saving 38.7 MP of existing edits',t=>{
  const frames=largeFrames(3)
  const original=Object.getOwnPropertyDescriptor(globalThis,'matchMedia')
  t.after(()=>{if(original)Object.defineProperty(globalThis,'matchMedia',original);else delete globalThis.matchMedia})
  globalThis.matchMedia=()=>({matches:false})
  const state=documentState({frames,masks:[{id:'a',x:5,y:12000,w:95,h:300,color:'#ffffff',source:'manual'}]})
  const before=projectManifest(state)
  assert.equal(restoreState(before).layout.height,12900)
  globalThis.matchMedia=()=>({matches:true})
  // No allocation during a metadata check. New imports and project loads
  // on the same compact viewport must still refuse oversized rasters.
  assert.deepEqual(projectManifest(state),before)
  assert.throws(()=>planImport(frames),/万像素/)
  assert.throws(()=>restoreState(before),/放宽窗口/)
  assert.throws(()=>projectManifest(documentState({frames:largeFrames(5)})),/万像素/)
  globalThis.matchMedia=()=>({matches:false})
  assert.deepEqual(restoreState(before).masks,state.masks)
  const masks=[{...state.masks[0],color:'#fff'}]
  assert.throws(()=>projectManifest({...state,masks}),/检查最近的修改后再保存/)
  assert.throws(()=>restoreState({...before,masks}),/其他项目副本/)
})

test('Project: a local save does not silently create indistinguishable names',()=>{
  const labels=[{name:'相册'},{name:'相册 · 副本'}]
  assert.equal(resolveProjectName('相册',labels),'相册 · 副本 2')
  assert.equal(resolveProjectName('相册 · 副本',labels),'相册 · 副本 2')
  assert.equal(copyLabel('相册 · 副本 2', [...labels,{name:'相册 · 副本 2'}]),'相册 · 副本 3')
  assert.equal(resolveProjectName('相册',labels,labels[0]),'相册')
  assert.throws(()=>resolveProjectName('相册',labels,labels[1]),/同名/)
  assert.equal(resolveProjectName('相册',[...labels,{name:'相册'}],labels[0]),'相册')
  assert.equal(resolveProjectName('新相册',labels,labels[0]),'新相册')
  assert.throws(()=>resolveProjectName('..<>/',labels),/项目名/)
})

test('Project: equivalent Unicode, emoji and clipped filenames stay distinguishable',()=>{
  assert.equal(resolveProjectName('Cafe\u0301',[{name:'Café'}]),'Café · 副本')
  // A pre-1.7 project can carry a decomposed accent. Replacing that
  // same revision must not report its own normalized name as a conflict.
  const legacy={name:'Cafe\u0301'}
  assert.equal(resolveProjectName('Café',[legacy],legacy),'Café')
  assert.equal(resolveProjectName('Café',[legacy]),'Café · 副本')
  assert.equal(localName('山'.repeat(47)+'🌙'),'山'.repeat(47))
  const long='落'.repeat(43)+'🌊'
  for(const label of [long,'🌊'.repeat(24),'合照 · 副本 1']){
    const next=copyLabel(label,[{name:label}])
    assert.ok(next.length<=48&&next!==label&&next.isWellFormed())
  }
})

test('Project: restored source masks survive cropping, saving and resetting the crop',async()=>{
  const png=readFileSync(new URL('../product/web/case-2.png',import.meta.url))
  const frame={width:870,height:1160,id:'sheet',name:'屏幕.png'}
  const mask={id:'badge',source:'manual',x:4,y:20,w:72,h:18,color:'#ffffff'}
  const state=documentState({frames:[frame],masks:[mask]})
  const cropped=rebuild(state,state.frames,[],{top:90,bottom:0}).next
  assert.equal(cropped.masks.length,0)
  const pass='synthetic round trip'
  const archive=await saveArchive(cropped,pass,{render:()=>new Blob([png],{type:'image/png'})})
  let frames=0
  const restored=await decodeArchive(archive,pass,restoreState,(_,bytes)=>{
    frames++
    assert.deepEqual(Buffer.from(bytes),png)
  })
  assert.equal(frames,1)
  const reset=rebuild(restored,restored.frames,[],{top:0,bottom:0}).next
  assert.deepEqual(reset.masks.map(({x,y,w,h,color})=>[x,y,w,h,color]),[[4,20,72,18,'#ffffff']])
})

test('Project: a released source surface must fail save before replacing the old archive',async()=>{
  const frame={width:20,height:10,id:'sheet',name:'屏幕.png'}
  const password='synthetic surface'
  const canvas=frame.canvas={
    width:1,height:1,getContext:()=>({isContextLost:()=>false}),
    toBlob(resolve){this.width=1;resolve(new Blob(['unusable']))}
  }
  const doc=documentState({frames:[frame]})
  await assert.rejects(saveArchive(doc,password),/画布不可读取/)
  canvas.width=20;canvas.height=10
  await assert.rejects(saveArchive(doc,password),/截图打包失败/)
})
