import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {seamProof,seamSlice} from '../product/client/seam-proof.js'
import {examples} from '../product/client/examples.js'
import {exportCheck,showExampleBook} from '../product/client/example-book.js'
const load=file=>readFileSync(new URL('../product/client/'+file,import.meta.url),'utf8')
test('desk · two secondary routes use the same fictional inputs and processing as the editor',()=>{
 const html=load('index.html'),app=load('app.js')
 const walk=examples.find(x=>x.id==='article')
 assert.equal(walk.count,4)
 assert.match(html,/data-act="demo-article" aria-label="试拼 4 张截图"/)
 assert.match(html,/data-act="club-preview" aria-label="预览整组问答"/)
 assert.equal((html.match(/src="assets\/walk-\d\.webp"/g)||[]).length,4)
 assert.match(app,/'demo-article':\(\)=>startSample\('article'\)/)
 const source=app.slice(app.indexOf('async function readExample'),app.indexOf('function createProject'))
 assert.match(source,/await loadExample\(id,\{signal\}\)[\s\S]*?await detectSeams\(frames,[\s\S]*?openDocument\(state\)/)
 assert.doesNotMatch(source,/chooseFiles|\.files|\.click\(/)
})
test('composite strip always includes the join, including adjacent edge rows and 4096px exports',()=>{
 for(const width of [1,3,320,960,4096])for(const height of [2,3,16,64032])for(const y of [1,Math.floor(height/2),height-1]){
  const layout={width,height,seams:[{y}]}
  const {rect:r,at}=seamSlice(layout,0)
  assert.ok(r.x>=0&&r.w+r.x<=width&&r.w<=1000)
  assert.ok(r.y>=0&&r.h+r.y<=height&&r.h<=240)
  assert.ok(at>0&&at<1)
  assert.equal(Math.round(at*r.h)+r.y,y)
  assert.equal(seamSlice(layout,1),null)
 }
})
test('proof always sends current masked document to renderer and does not expose a blank thumbnail when rendering fails',()=>{
 function element(){return {children:[],style:{setProperty(){}},getContext(){return{}},setAttribute(){},append(child){this.children.push(child)}}}
 const node=element()
 node.ownerDocument={createElement:element}
 const state={layout:{width:800,height:1200,seams:[{y:612}]},marks:[{type:'arrow'}],masks:[{x:5,y:600,w:127,h:85}]}
 const seen=[]
 const render=(mini,got,r)=>seen.push([got,r])
 assert.ok(seamProof(node,state,0,render))
 assert.equal(seen.length,1)
 assert.equal(seen[0][0],state)
 assert.equal(seen[0][1].y,516)
 assert.equal(node.children.length,1)
 assert.equal(seamProof(node,state,0,()=>{throw Error('Canvas unavailable')}),false)
 assert.equal(node.children.length,1)
})

test('seam inspector restores a persistent control before opening the native dialog, including non-focusing pointer platforms',()=>{
 const source=load('app.js')
 const extract=(start,end)=>source.slice(source.indexOf('function '+start+'('),source.indexOf('function '+end+'('))
 const harness=Function('pending','buttons',`
  const doc={seams:[{}]},guarded=()=>false,stage={focusSeam(){}},ui={}
  const document={body:{},activeElement:pending},dom={studio:{dataset:{}}},narrow={matches:false}
  let tab,selectedId,selectedSeam,lastDrawerOwner=buttons.original,drawer='inspect'
  const $=s=>buttons.nodes[s]||{}
  function refresh(){if(document.activeElement===pending)document.activeElement=document.body}
  function openSeamEditor(){buttons.captured=document.activeElement}
  for(const b of Object.values(buttons.nodes))b.focus=()=>{document.activeElement=b}
  ${extract('closeDrawer','showDrawer')}
  ${extract('showSeam','editEdges')}
  showSeam(0)
  return [buttons.captured,drawer]
 `)
 for(const [visible,owner] of [[true,true],[true,false],[false,false]]){
  const trigger={getClientRects(){return visible?[1]:[]}},fallback={}
  const nodes={'.ink-status':trigger,'.tool-seams':fallback}
  const buttons={nodes,original:owner?Object.assign(trigger,{isConnected:true}):null}
  const [focus,drawer]=harness({},buttons)
  assert.equal(focus,visible?trigger:fallback)
  assert.equal(drawer,'')
 }
})
test('adaptive export label describes the main mobile format control and keeps proof zoom an action button',()=>{
 const js=load('export.js')
 const render=Function('mode','configuring','condensed',`
  const grouped=false,label={},config={querySelector(){return label},setAttribute(k,v){label[k]=v}},$=()=>({})
  ${js.slice(js.indexOf('function refreshConfigLabel('),js.indexOf("  config.setAttribute('aria-label','导出设置');"))}
  refreshConfigLabel()
  return label
 `)
 for(const [mode,name] of [['long','长图'],['slices','分张'],['pdf','PDF']]){
  assert.equal(render(mode,false,{matches:true}).textContent,name+' · 换格式')
  assert.equal(render(mode,false,{matches:false}).textContent,'更多设置')
  assert.equal(render(mode,true,{matches:true}).textContent,'收起设置')
 }
 assert.doesNotMatch(js.slice(js.indexOf('function syncZoom('),js.indexOf('  try { preview=createProof')),/setAttribute\('aria-pressed'/)
 assert.match(js,/exportCheck\(sample,frameCount,masks.length\)/)
})


test('secondary exercise catalog opens only on request; each card opens its own original, not a prepared export',()=>{
 const doc=globalThis.document
 const onScreen={rows:[],chosen:[]}
 function item(tag){
   const view={tag,list:[],append(...els){this.list.push(...els);this.firstElementChild=this.list[0]},addEventListener(event,handle){this[event]=handle},focus(){onScreen.owner=this}}
   if(tag==='button')onScreen.rows.push(view)
   return view
 }
 globalThis.document={createElement:item,createTextNode:t=>t}
 try{
   for(const entry of examples){
     onScreen.rows=[]
     let canClose=false
     showExampleBook({dialog(args){assert.ok(args.description.includes('选择一组示例截图开始编辑'));return {body:item('div'),close(){return canClose}}}},id=>onScreen.chosen.push(id))
     assert.equal(onScreen.rows.length,4)
     assert.equal(onScreen.owner,onScreen.rows[0])
     const n=examples.indexOf(entry)
     const btn=onScreen.rows[n]
     assert.equal(btn.list.find(x=>x.tag==='img').src,entry.thumbnail)
     const before=onScreen.chosen.length
     btn.click()
     assert.equal(before,onScreen.chosen.length)
     canClose=true
     btn.click()
     assert.equal(onScreen.chosen.at(-1),entry.id)
   }
 }finally{if(doc===undefined)delete globalThis.document;else globalThis.document=doc}
 assert.match(load('index.html'),/data-act="sample-book" aria-haspopup="dialog"/)
 assert.match(load('app.js'),/if\(guarded\(\)\|\|doc\)return\s+showExampleBook\(ui,startSample\)/)
})
test('practice reminders match the material, without presenting the mask count as complete anonymization',()=>{
 for(const [id,n,expected] of [['ticket',1,/姓名、票号和入场码/],['club',3,/引用和群名/],['chat',3,/引用和群名/],['club',1,/头像和昵称/],['article',4,/接缝和个人信息/],[undefined,3,/姓名、号码/],['ticket',3,/姓名、号码/]]){
    assert.match(exportCheck(id,n,0),/^未设置遮挡/)
    assert.match(exportCheck(id,n,26),/^已遮挡 26 处/)
    for(const mask of [0,1,26])assert.match(exportCheck(id,n,mask),expected)
 }
})
