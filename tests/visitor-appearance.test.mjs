/** Scrollink Accounts / UI behavior contracts. These shims check the
 * production event handlers; they do not stand in for viewport review. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {buildHome} from '../product/scripts/site-home.mjs'
import {installFinish} from '../product/client/app-finish.js'

const read=(name)=>readFileSync(new URL('../product/'+name,import.meta.url),'utf8')
function surface(fields={}){
  const listeners=new Map(),attributes=new Map()
  return {dataset:{},hidden:false,
    addEventListener(name,fn){listeners.set(name,[...(listeners.get(name)||[]),fn])},
    removeEventListener(name,fn){listeners.set(name,(listeners.get(name)||[]).filter(f=>f!==fn))},
    emit(type,init={}){
      const event={target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...init}
      for(const fn of listeners.get(type)||[])fn(event)
      return event
    },
    setAttribute(name,value){attributes.set(name,value)},
    removeAttribute(name){attributes.delete(name)},
    getAttribute(name){return attributes.get(name)??null},
    ...fields}
}
const web=read('web/app-finish.js')
test('Appearance: built site keeps contrast controls, all anchors, a single native range and no new external source',()=>{
  const html=buildHome()
  // No full-size case PNGs are duplicated on the launch page. Three small navigation thumbnails are reused.
  assert.ok(Buffer.byteLength(html)<400000)
  assert.ok(html.includes(web.trim()))
  assert.equal(html.match(/type="range"/g).length,1)
  assert.ok(html.includes('id="privacy"'))
  assert.ok(html.includes('id="faq"'))
  assert.ok(html.includes('aria-label="原截图显示比例"'))
  assert.equal(html.match(/<summary>/g).length,5)
  assert.match(read('client/index.html'),/href="app-finish.css"/)
  assert.match(read('client/app.js'),/\binstallFinish\(\)/)
  assert.doesNotMatch(web+read('client/app-finish.js'),/\b(?:fetch|localStorage|sessionStorage|indexedDB|XMLHttpRequest|cookie|clipboard|ImageData|setInterval|innerHTML|innerText|textContent)\b/)
})
test('Appearance: a primary tap on the illustrated sample delegates exactly once, and unenhanced content is inert',()=>{
  const image=surface({parentElement:surface()})
  let count=0
  const button=surface({click(){count+=1}})
  const parts={'.brand-art .fold-art':image,'.brand-art .press-switch':button}
  const ctx={document:{querySelector:selector=>parts[selector]}}
  runInNewContext(web,{document:{querySelector(){return null}}})
  runInNewContext(web,{document:{querySelector:selector=>selector.endsWith('.fold-art')?image:null}})
  assert.equal(image.parentElement.dataset.printable,undefined)
  runInNewContext(web,ctx)
  assert.equal(image.parentElement.dataset.printable,'true')
  for(const init of [{button:1},{button:2},{button:0,defaultPrevented:true}])image.emit('click',init)
  assert.equal(count,0)
  image.emit('click',{button:0})
  assert.equal(count,1)
})
test('Appearance: original comparison controller stays authoritative through presets, immediate native changes and fallback',()=>{
  const photo=surface({style:{setProperty(name,value){this[name]=value}}})
  const original=surface({complete:true,naturalWidth:780}), after=surface({complete:true,naturalWidth:780})
  const before=surface({querySelector:()=>original}),drag=surface({hidden:true}),guide=surface(),tip=surface()
  const buttons=['100','32','0'].map(p=>surface({dataset:{showPosition:p},closest:()=>true}))
  const choices=surface({querySelectorAll:()=>buttons})
  const pieces={photo,before,after,drag,guide,tip,choices}
  const root=surface({querySelector:name=>pieces[name.slice('.show-'.length)]})
  const targets={'#examples':root,'#examples .show-photo':photo,'#examples .show-choices':choices}
  const ctx={document:{querySelector:name=>targets[name]}}
  runInNewContext(read('web/showcase.js'),ctx)
  runInNewContext(web,ctx)
  assert.equal(drag.value,'32')
  const press=i=>{
    choices.emit('click',{target:buttons[i]})
    buttons[i].emit('click')
    assert.equal(photo.dataset.sweep,'true')
    assert.equal(buttons[i].getAttribute('aria-pressed'),'true')
    assert.equal(drag.value,buttons[i].dataset.showPosition)
    assert.equal(photo.style['--reveal'],drag.value+'%')
  }
  press(0);press(1);press(2)
  assert.equal(photo.dataset.mode,'after')
  assert.equal(guide.hidden,true)
  for(const event of ['pointerdown','keydown','input','change']){
    press(0)
    assert.equal(photo.emit(event).defaultPrevented,false)
    assert.equal(photo.dataset.sweep,undefined)
  }
  for(const n of [42,99,0,100,32]){
    drag.valueAsNumber=n
    drag.emit('input')
    assert.equal(photo.style['--reveal'],n+'%')
    assert.equal(guide.hidden,false)
  }
  original.emit('error')
  assert.ok(choices.hidden&&guide.hidden&&drag.hidden&&before.hidden)
  assert.equal(after.hidden,false)
})
test('Appearance: toolbar arrows only focus visible enabled controls; composition, modifiers and Tab are untouched',()=>{
  const priorWindow=globalThis.window,priorDoc=globalThis.document
  const focus=[]
  const buttons=Array.from({length:5},(_,index)=>surface({focus(){focus.push(index)},getClientRects:()=>index===2?[]:[{}]}))
  buttons[1].hidden=true
  buttons[3].setAttribute('aria-disabled','true')
  const row=surface({querySelectorAll(selector){assert.match(selector,/:not\(:disabled\)/);return buttons}})
  const key=(n,key,options={})=>row.emit('keydown',{target:buttons[n],key,...options}).defaultPrevented
  try{
    globalThis.document={querySelector:()=>row}
    globalThis.window=surface()
    const dispose=installFinish()
    installFinish()
    for(const k of ['Tab','Enter','ArrowDown','Escape',' '])assert.equal(key(0,k),false)
    for(const flag of ['ctrlKey','metaKey','altKey','shiftKey','isComposing'])assert.equal(key(0,'End',{[flag]:true}),false)
    assert.equal(key(2,'ArrowRight'),false)
    assert.deepEqual(focus,[])
    assert.ok(key(0,'ArrowRight')&&key(4,'ArrowRight')&&key(0,'ArrowLeft'))
    assert.ok(key(4,'Home')&&key(0,'End'))
    assert.deepEqual(focus,[4,0,4,0,4])
    window.emit('pagehide',{persisted:true});assert.equal(key(4,'Home'),true)
    window.emit('pagehide',{persisted:false});assert.equal(key(4,'Home'),false)
    dispose()
    installFinish()()
  }finally{
    if(priorWindow===undefined)delete globalThis.window;else globalThis.window=priorWindow
    if(priorDoc===undefined)delete globalThis.document;else globalThis.document=priorDoc
  }
})
function luminance(hex){
  return hex.match(/../g).map(v=>parseInt(v,16)/255)
    .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
    .reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*c,0)
}
test('Appearance: principal text pairs and solid focus accents meet the specified numeric guardrails, not a site-wide claim',()=>{
  const css=read('web/app-finish.css')+read('client/app-finish.css')
  for(const [fore,back,min] of [
    ['9f321f','ffffff',4.5],['ad301d','f4f2ea',4.5],['196246','f4f2ea',4.5],
    ['9f2c18','fff0e9',4.5],['c93921','ffffff',4.5],['284786','fbfaf6',3],
    ['ff987b','343630',3],['ffe7a6','171916',3],['c6361a','eef1f4',3]
  ]){
    assert.ok(css.includes('#'+fore),fore)
    const [a,b]=[luminance(fore),luminance(back)].sort((a,b)=>b-a)
    const ratio=(a+.05)/(b+.05)
    assert.ok(ratio>=min,fore+'/'+back+' '+ratio)
  }
})


test('Appearance: an FAQ answer below the fold reveals only the missing part while keeping its question in view',()=>{
  let thumb={top:632,bottom:697},copy={top:697,bottom:877},free=true,pending
  const heading={getBoundingClientRect:()=>thumb},answer={getBoundingClientRect:()=>copy}
  const item=surface({open:true,querySelector:s=>s==='p'?answer:heading})
  const faq={querySelectorAll:()=>[item]},calls=[]
  const context={
    requestAnimationFrame:fn=>{pending=fn},
    document:{querySelector:s=>s==='#faq'?faq:null},
    window:{innerHeight:672,matchMedia:()=>({matches:free}),scrollBy:options=>calls.push([options.top,options.behavior])}
  }
  runInNewContext(web,context)
  function toggle(){item.emit('toggle');pending()}
  toggle()
  assert.deepEqual(calls.pop(),[213,'smooth'])
  free=false
  toggle()
  assert.deepEqual(calls.pop(),[213,'instant'])
  thumb={top:134,bottom:201};copy={top:201,bottom:1500};toggle()
  assert.deepEqual(calls.pop(),[118,'instant'])
  thumb={top:134,bottom:201};copy={top:201,bottom:550};toggle()
  thumb={top:750,bottom:820};copy={top:820,bottom:1000};toggle()
  thumb={top:632,bottom:697};copy={top:697,bottom:877}
  item.emit('toggle');item.open=false;pending()
  item.open=true;context.window.visualViewport={scale:2};toggle()
  assert.deepEqual(calls,[])
})

test('Appearance: new motion is optional, finite and does not target the editing canvas',()=>{
  const webCSS=read('web/app-finish.css'), appCSS=read('client/app-finish.css')
  for(const css of [webCSS,appCSS]){
    const guarded=css.indexOf('@media(prefers-reduced-motion:no-preference)')
    assert.ok(guarded>0)
    assert.doesNotMatch(css.slice(0,guarded),/\b(?:animation|transition)\s*:/)
    assert.doesNotMatch(css,/infinite|url\(|@import/)
    assert.equal(css.split('{').length,css.split('}').length)
  }
  assert.doesNotMatch(appCSS,/\bcanvas\b|#stage\b|\.stage-wrap\b|\.dlv-(paper|viewport)\b|\.sw-(window|sheet)\b/)
  assert.match(appCSS,/\.dlv-config\{min-height:44px/)
  assert.match(webCSS,/\[data-sweep\]:not\(\[data-mode=mix\]\)/)
})


test('The two local proof loupes expose precisely the fictional B avatars or quote, then yield to native presets and the physical range',()=>{
 const fragments=[],effects=[]
 const rect=()=>({left:33,top:20,width:52,height:52})
 const make=()=>surface({style:{},children:[],classList:{add(){}},append(child){this.children.push(child)},getBoundingClientRect:rect,animate(frames,timing){const fx={frames,timing,cancel(){this.cancelled=true}};effects.push(fx);return fx}})
 const photo=surface({style:{setProperty(k,v){this[k]=v}},append(frame){fragments.push(frame)}})
 const original=surface({complete:true,naturalWidth:780,cloneNode:make}),after=surface({complete:true,naturalWidth:780,cloneNode:make,alt:'内容，引用的名字已遮挡。'})
 const before=surface({querySelector:()=>original}),drag=surface({hidden:true}),guide=surface(),tip=surface()
 const buttons=['100','32','0'].map(p=>surface({dataset:{showPosition:p}}))
 const choices=surface({querySelectorAll:()=>buttons})
 const lens=['camera','quote'].map(name=>{
   const lensPair=make()
   return surface({dataset:{lens:name},querySelector:s=>s==='.lens-pair'?lensPair:lensPair.children[0]})
 })
 const inspect=surface({hidden:true,querySelectorAll:()=>lens})
 const pieces={photo,before,after,drag,guide,tip,choices,inspect}
 const root=surface({querySelector:name=>pieces[name.slice('.show-'.length)]})
 const document=surface({querySelector:name=>name==='#examples'?root:null,createElement:make})
 const allowed=surface({matches:true})
 const window=surface({matchMedia:()=>allowed})
 runInNewContext(read('web/showcase.js'),{document,window})
 assert.equal(inspect.hidden,false)
 assert.deepEqual(fragments.map(f=>[f.style.left,f.style.top,f.style.width].map((n,i)=>Math.round(parseFloat(n)*(i===1?736:780)/100))),[[668,173,88],[668,415,88],[298,325,60]])
 for(const [i,box]of fragments.entries())assert.equal(Math.round(-parseFloat(box.children[0].style.top)*(i===2?44:88)/100),[410,652,562][i])
 const visible=()=>fragments.map(f=>!f.hidden)
 lens[0].emit('click')
 assert.deepEqual(visible(),[true,true,false])
 assert.match(tip.textContent,/两处相机/)
 assert.equal(effects.length,2)
 lens[1].emit('click')
 assert.ok(effects.slice(0,2).every(f=>f.cancelled))
 assert.deepEqual(visible(),[false,false,true])
 assert.match(after.alt,/阿橘/)
 lens[1].emit('click')
 assert.deepEqual(visible(),[false,false,false])
 assert.equal(buttons[2].getAttribute('aria-pressed'),'true')
 allowed.matches=false
 const n=effects.length
 lens[0].emit('click')
 assert.equal(effects.length,n)
 assert.deepEqual(visible(),[true,true,false])
 drag.valueAsNumber=38;drag.emit('input')
 assert.deepEqual(visible(),[false,false,false])
 assert.equal(drag.value,'38')
 assert.equal(guide.hidden,false)
 assert.equal(after.alt,'内容，引用的名字已遮挡。')
 lens[1].emit('click');buttons[0].emit('click')
 assert.deepEqual(visible(),[false,false,false])
 assert.equal(buttons[0].getAttribute('aria-pressed'),'true')
 after.emit('error')
 assert.ok(inspect.hidden&&choices.hidden&&drag.hidden)
})
