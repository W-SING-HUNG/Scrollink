import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {crc32,deflateSync} from 'node:zlib'
import {shelfState} from '../product/client/workbench.js'
import {recentLabels,restoreLibraryFocus} from '../product/client/recents.js'
import {tryoutMasks,tryoutSelection} from '../product/client/tryout.js'
import {createHistory,documentState} from '../product/client/core.js'
import {exampleMemory} from '../product/client/club-kit.js'
import {bindCanvasToolbar} from '../product/client/navigation.js'
import {helpResults,projectTopics,readTopics} from '../product/client/help.js'
import {inspectImage} from '../product/client/imports.js'
import {encodeArchive,decodeArchive} from '../product/client/archive.js'
import {projectManifest,restoreState} from '../product/client/project-codec.js'

test('Workspace: put projects before optional examples, with no forced upload or exercise',()=>{
  const html=readFileSync(new URL('../product/client/index.html',import.meta.url),'utf8')
  const home=html.split('id="home"')[1].split('id="studio"')[0]
  const nav=home.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1]
  assert.deepEqual([...nav.matchAll(/data-act="([^"]+)"/g)].map(m=>m[1]),['help','account'])
  for(const entry of ['data-act="create"','id="recent-root"','id="desk-reopen"']){
    assert.ok(home.includes(entry)&&home.indexOf(entry)<home.indexOf('id="desk-samples"'))
  }
  for(const entry of ['data-act="sample-book"','data-act="demo-article"','data-practice','data-act="club-preview"']){
    assert.equal(home.split(entry).length,2,'one control for '+entry)
  }
  assert.match(home,/id="tryout-root" hidden/)
  assert.doesNotMatch(home,/<(?:input|canvas)\b/)
})

test('Workspace: a single library and project-file entry in each normal shelf state',()=>{
  for(const n of [0,1,3,4,25])assert.deepEqual(shelfState(n,true),{empty:n===0,open:true,manage:true})
  // On failed local storage, the recovery row owns retry + the file chooser.
  for(const ready of [false,true])assert.deepEqual(shelfState(-1,ready),{empty:false,open:false,manage:false})
})

test('Workspace help: device transfers explain backups, open failures explain recovery, and shortcuts lead to the toolbar',()=>{
  for(const term of ['换设备','更换手机','换了电脑','新手机','备份','换台电脑','换到新设备']){
    assert.equal(helpResults(term)[0],6,term)
    assert.deepEqual(projectTopics(term),[false,false,false,true,false],term)
  }
  for(const term of ['找不到项目','项目打不开','无法打开项目文件']){
    assert.equal(helpResults(term)[0],6,term)
    assert.deepEqual(projectTopics(term),[false,false,false,false,true],term)
  }
  assert.deepEqual(projectTopics('换手机后找不到项目'),[false,false,false,true,true])
  for(const term of ['键盘','快捷键','方向键','画布工具栏','Ctrl + K','⌘ S']){
    assert.equal(helpResults(term)[0],0,term)
    assert.deepEqual(readTopics(term,true),[3])
  }
  assert.deepEqual(readTopics('放大',true),[1])
})

test('Workspace: file drags highlight the active new-project dialog; empty drops do not dismiss it',()=>{
  const source=readFileSync(new URL('../product/client/app.js',import.meta.url),'utf8')
  const handlers={},overlay={hidden:true},selected=[]
  const classes=new Set()
  const env={
    window:{addEventListener:(name,fn)=>handlers[name]=fn},$:()=>overlay,
    setTimeout(){},clearTimeout(){},guarded:()=>!!env.creation,
    creation:{dialog:{classList:{add:key=>classes.add(key),remove:key=>classes.delete(key)}},
      close(){env.creation=null;return true}},
    importFiles:files=>selected.push(...files)
  }
  runInNewContext(source.slice(source.indexOf("const overlay=$('#drop-overlay')"),source.indexOf("window.addEventListener('keydown',keyDown)")),env)
  const dataTransfer={types:['Files'],files:[]}
  const event={dataTransfer,preventDefault(){}}
  handlers.dragover(event)
  assert.equal(overlay.hidden,true)
  assert.equal(classes.has('is-dragging'),true)
  handlers.drop(event)
  assert.equal(classes.size,0)
  assert.ok(env.creation)
  assert.deepEqual(selected,[])
  dataTransfer.files=['local.png']
  handlers.dragover(event)
  handlers.drop(event)
  assert.equal(env.creation,null)
  assert.deepEqual(selected,['local.png'])
  handlers.dragover(event)
  assert.equal(overlay.hidden,false)
  handlers.dragend()
  assert.equal(overlay.hidden,true)
})

test('Workspace: the user’s exercise choices are edits; canceling exit, undo, redo and save all agree',async()=>{
  const source=readFileSync(new URL('../product/client/app.js',import.meta.url),'utf8')
  const snippet=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end))
  for(const parts of [[],['name'],['C','B'],['C','name','B']]){
    const hist=createHistory(null),sampleStates=exampleMemory()
    let prompt
    const env={
      doc:null,lastSaved:null,hist,sampleStates,tryoutMasks,documentState,
      guarded:()=>false,scopeEpoch:()=>0,uid:()=> 'practice',
      work:(_,fn)=>fn(),loadExample:async()=>[{canvas:{}}],cropTryout:()=>({width:780,height:341}),
      openDocument:state=>{env.doc=hist.reset(state)},proofs:{reset(){}},refresh(){},
      confirmAction:async options=>{prompt=options;return false}
    }
    runInNewContext([
      snippet('const hasUnsaved=', 'const modalOpen='),
      snippet('function commit(next)','function applyGeometry'),
      snippet('async function editPractice','function chooseFiles'),
      snippet('async function leaveEditor','function resetWorkspace'),
      'this.dirty=hasUnsaved'
    ].join('\n'),env)
    await env.editPractice({parts})
    assert.deepEqual(env.doc.masks.map(m=>m.id).join(','),tryoutMasks(parts).map(m=>m.id).join(','))
    assert.equal(env.dirty(),parts.length>0)
    assert.equal(hist.canUndo,parts.length>0)
    if(!parts.length)continue
    const edited=env.doc
    await env.leaveEditor('home')
    assert.equal(prompt.cancel,'继续编辑')
    assert.equal(env.doc,edited)
    env.doc=hist.undo()
    assert.equal(env.doc.masks.length,0)
    assert.equal(env.dirty(),false)
    env.doc=hist.redo()
    assert.equal(env.doc,edited)
    assert.equal(env.dirty(),true)
    env.lastSaved=edited
    assert.equal(env.dirty(),false)
    env.doc=hist.undo()
    assert.equal(env.dirty(),true,'returning to a raw example must not silently discard a saved revision')
  }
})

test('Canvas toolbar: one tab stop; arrows skip invisible/disabled items and adapt to viewport changes',()=>{
  const listeners={},listen=(type,fn)=>{listeners[type]=fn}
  let focused
  const buttons=Array.from({length:6},()=>({
    tabIndex:0,getClientRects(){return this.collapsed?[]:[{}]},
    focus(){focused=this;listeners.focusin({target:this})}
  }))
  const [sources,move,seams,mask,design,review]=buttons
  sources.collapsed=true;seams.hidden=true;design.disabled=true
  const sync=bindCanvasToolbar({querySelectorAll:()=>buttons,addEventListener:listen,
    ownerDocument:{defaultView:{addEventListener:listen}}})
  const stop=()=>buttons.filter(b=>b.tabIndex===0)
  sync()
  assert.deepEqual(stop(),[move])
  move.focus()
  const press=(key,extra={})=>{
    let prevented=false
    listeners.keydown({target:focused,key,...extra,preventDefault(){prevented=true}})
    return prevented
  }
  assert.equal(press('Tab'),false)
  assert.equal(press('ArrowLeft',{altKey:true}),false)
  for(const [key,target] of [['ArrowRight',mask],['End',review],['ArrowRight',move],['ArrowLeft',review],['Home',move]]){
    assert.equal(press(key),true)
    assert.equal(focused,target)
    assert.deepEqual(stop(),[target])
  }
  sources.collapsed=false;move.collapsed=true
  listeners.resize()
  assert.deepEqual(stop(),[sources])
  seams.hidden=false
  sources.focus()
  press('ArrowRight')
  assert.equal(focused,seams)
  seams.hidden=true
  sync()
  assert.deepEqual(stop(),[sources])
})

test('Workspace: only the current three most recent labels appear, with a stable focus target after deletion',()=>{
  const labels=[1,2,3,4,5].map(i=>({
    id:String(i),name:'project '+i,revision:'v'+i,scope:i===5?'other':'device',updated:1000*i
  }))
  const visible=recentLabels(labels,'device')
  assert.equal(visible.count,4)
  assert.deepEqual(visible.rows.map(r=>r.info.id),['4','3','2'])
  assert.deepEqual(recentLabels(labels,'locked'),{count:0,rows:[]})
  const focus=[]
  const action={isConnected:true,closest:()=>null,focus:opts=>focus.push(opts)}
  for(const patch of [{disabled:true},{isConnected:false},{closest:()=>({hidden:true})}]){
    restoreLibraryFocus({...action,...patch})
  }
  assert.equal(focus.length,0)
  restoreLibraryFocus(action)
  assert.deepEqual(focus,[{preventScroll:true}])
})

// Create a valid local PNG of the exact exercise dimensions. No private photos
// or raster test dependencies are needed to exercise the archive hand-off.
function raster(w,h){
  function u32(value){const chunk=Buffer.alloc(4);chunk.writeUInt32BE(value);return chunk}
  function packet(tag,bytes){
    const data=Buffer.concat([Buffer.from(tag),bytes])
    return Buffer.concat([u32(bytes.length),data,u32(crc32(data))])
  }
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    packet('IHDR',Buffer.concat([u32(w),u32(h),Buffer.from([8,2,0,0,0])])),
    packet('IDAT',deflateSync(Buffer.alloc((3*w+1)*h))),
    packet('IEND',Buffer.alloc(0))
  ])
}

test('Workspace: a partial exercise keeps exactly the chosen masks and raster when saved and reopened',async()=>{
  const frame={id:'practice',name:'练习.png',width:780,height:341}
  const {parts}=tryoutSelection(new Set(['name','C']))
  const state=documentState({frames:[frame],seams:[]})
  state.masks=tryoutMasks(parts)
  const png=raster(frame.width,frame.height)
  const key='synthetic round trip'
  const sealed=await encodeArchive(projectManifest(state),state.frames,key,{
    render:()=>new Blob([png],{type:'image/png'})
  })
  const expected=structuredClone(state.masks)
  state.masks.length=0
  let decoded=0
  const restored=await decodeArchive(sealed,key,restoreState,(doc,bytes,i)=>{
    assert.equal(i,0)
    const {width,height,format}=inspectImage(bytes.buffer)
    assert.equal(format,'PNG')
    assert.equal(width,doc.frames[i].width)
    assert.equal(height,doc.frames[i].height)
    assert.deepEqual(Buffer.from(bytes),png)
    decoded++
  })
  assert.equal(decoded,1)
  assert.deepEqual(restored.masks,expected)
  assert.deepEqual(restored.masks.map(m=>m.id),['tryout-C','tryout-name'])
  assert.deepEqual(restored.coverage.flatMap(c=>c.projected),restored.masks)
})
