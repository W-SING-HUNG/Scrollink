/** Local, deterministic motion contracts. These exercise the release handlers,
 * not a browser engine. Viewport and real input paths are verified separately. */
import {readFileSync as read} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const source=p=>read(new URL('../product/'+p,import.meta.url),'utf8')

function setup({motion=true,broken=false}={}){
  const calls=[],observers=[],areas={},media={matches:motion}
  function ui(props={}){
    const handlers={},attrs=new Map(),css=new Map()
    const box={
      dataset:{},children:[],css,style:{setProperty:(k,v)=>css.set(k,v),removeProperty:k=>css.delete(k)},
      append(...nodes){this.children.push(...nodes)},
      addEventListener(k,f){(handlers[k]??=[]).push(f)},
      removeEventListener(k,f){handlers[k]=(handlers[k]||[]).filter(x=>x!==f)},
      send(k,fields={}){for(const f of [...(handlers[k]||[])])f.call(this,fields)},
      setAttribute(k,v){attrs.set(k,v)},getAttribute(k){return attrs.get(k)??null},
      matches(s){return s===':hover'},querySelector:s=>areas[s]||null,
      animate(frames,timing){
        if(broken)return null
        const fx={box,frames,timing,cancel(){this.stopped=true;this.oncancel?.()}}
        calls.push(fx)
        return fx
      },
      ...props
    }
    return box
  }
  const access=ui(media),mouse=ui({matches:true})
  const document=ui({createElement:()=>ui()})
  const window=ui({matchMedia:q=>q.includes('reduced-motion')?access:mouse})
  class MutationObserver{
    constructor(f){this.f=f;observers.push(this)}
    observe(node,options){this.node=node;this.options=options}
    disconnect(){this.closed=true}
  }
  return {ui,access,document,window,areas,calls,observers,run:js=>runInNewContext(js,{document,window,MutationObserver})}
}

function press(opts){
  const b=setup(opts)
  const sections={}
  const picture=source('web/hero-art.html')
  for(const [,name] of picture.matchAll(/class="(st-[a-z]+)"/g))(sections['.'+name]??=[]).push(b.ui())
  const switches=['original','print','output'].map(n=>b.ui({dataset:{switch:n}}))
  const products=[b.ui(),b.ui(),b.ui()]
  const tray=b.ui({hidden:true,querySelectorAll:()=>products})
  const dock=b.ui({hidden:true,querySelectorAll:()=>switches})
  const holder=b.ui({querySelector:s=>s==='.st-dock'?dock:tray})
  const paper=b.ui({parentNode:holder,querySelectorAll:name=>sections[name]||[],
    getBoundingClientRect:()=>({left:0,top:0,width:600,height:400})})
  b.areas['.brand-art .fold-art']=paper
  paper.setAttribute('aria-label','C 和 B')
  if(opts?.point){
    b.window.PointerEvent=function(){}
    paper.setPointerCapture=id=>{paper.held=id}
    paper.releasePointerCapture=()=>{paper.held=null}
  }
  const install=()=>b.run(source('web/motion.js'))
  install()
  // The illustration delegates an ordinary click to one of the real controls.
  const button={send:k=>switches[paper.dataset.proof==='print'?0:1].send(k)}
  return {...b,paper,holder,dock,tray,switches,products,sections,button,replay:dock.children[0],install}
}

test('Press: no duplicate control, no looping and no late callback reverting a rapid selection',()=>{
  const {paper,button,dock,replay,install,calls}=press()
  install()
  assert.equal(dock.children.length,1)
  assert.equal(paper.dataset.proof,'print')
  assert.equal(replay.getAttribute('aria-controls'),paper.id)
  assert.ok(calls.length>=8)
  for(const {timing} of calls){
    assert.ok(timing.delay+timing.duration<1450)
    assert.equal(timing.iterations,undefined)
  }
  const old=calls.slice()
  button.send('click')
  assert.ok(old.every(f=>f.stopped))
  assert.match(replay.getAttribute('aria-label'),/重播拼接和匿名/)
  assert.match(paper.getAttribute('aria-label'),/小满/)
  button.send('click')
  old.forEach(f=>f.onfinish?.())
  assert.equal(paper.dataset.proof,'print')
  assert.equal(paper.getAttribute('aria-label'),'C 和 B')
  for(let n=0;n<21;n++)button.send('click')
  assert.equal(paper.dataset.proof,'original')
})

test('Press: reduced, partial WAAPI, background and preference changes keep both actions',()=>{
  for(const opts of [{motion:false},{broken:true}]){
    const {calls,button,paper}=press(opts)
    button.send('click')
    assert.equal(paper.dataset.proof,'original')
    button.send('click')
    assert.equal(paper.dataset.proof,'print')
    assert.equal(calls.length,0)
  }
  const {access,document,button,calls,paper}=press()
  paper.send('pointerenter',{pointerType:'touch'})
  paper.send('pointermove',{pointerType:'touch',clientX:20,clientY:30})
  assert.equal(paper.css.size,0)
  paper.send('pointerenter',{pointerType:'mouse'})
  paper.send('pointermove',{pointerType:'mouse',clientX:300,clientY:120})
  assert.equal(paper.css.size,2)
  access.matches=false
  access.send('change')
  assert.equal(paper.css.size,0)
  assert.ok(calls.every(f=>f.stopped))
  access.matches=true
  document.hidden=true
  document.send('visibilitychange')
  const n=calls.length
  button.send('click')
  assert.equal(calls.length,n)
  assert.equal(paper.dataset.proof,'original')
})

test('Case plates: enhanced only on a mounted public set, choice is authoritative, prior frame not captured',()=>{
  const b=setup()
  const js=source('web/kinetic.js')
  b.run(js)
  assert.equal(b.observers.length,0)
  const plates=[0,1,2].map(i=>b.ui({hidden:i!==0,querySelector:()=>b.ui()}))
  b.areas['.exhibit.mounted']=b.ui({querySelectorAll:()=>plates})
  b.run(js)
  const observer=b.observers[0]
  function choose(n){plates.forEach((p,i)=>{p.hidden=n!==i});observer.f()}
  choose(1)
  assert.equal(b.calls.length,2)
  choose(2)
  assert.ok(b.calls.every(f=>f.stopped))
  assert.deepEqual(plates.map(p=>p.hidden),[true,true,false])
  b.access.matches=false
  choose(0)
  assert.equal(b.calls.length,2)
  b.window.send('pagehide',{persisted:true})
  assert.ok(!observer.closed)
  b.window.send('pagehide',{persisted:false})
  assert.ok(observer.closed)
})

test('Desk: 3 distinct stamp delays, changed states only; no repeated observers and no icon motion on keyboard selection',()=>{
  const b=setup()
  const icons=[b.ui(),b.ui(),b.ui()]
  const keys=icons.map(icon=>b.ui({querySelector:()=>icon}))
  const select=n=>keys.forEach((t,i)=>t.setAttribute('aria-pressed',String(i===n)))
  select(0)
  b.areas['#home']=b.ui()
  b.areas['#studio .workspace-tools']=b.ui({querySelectorAll:()=>keys})
  b.areas['#tryout-root']=b.ui()
  b.areas['#studio .ink-status']=b.ui()
  const dispose=b.run(source('client/kinetic.js').replace('export function','function')+';const off=installKinetic(); installKinetic();off')
  const [toolbar,captions,summary]=b.observers
  assert.equal(b.observers.length,3)
  assert.deepEqual([...captions.options.attributeFilter],['data-covered'])
  const nodes=icons.map(x=>b.ui({querySelector:()=>x}))
  nodes.forEach(n=>n.setAttribute('data-covered','true'))
  const updates=oldValue=>nodes.map(target=>({target,oldValue}))
  captions.f(updates(null));captions.f(updates('true'))
  assert.equal(b.calls.length,0)
  captions.f(updates('false'))
  assert.deepEqual(b.calls.map(c=>c.timing.delay),[0,46,92])
  select(1)
  keys[1].matches=()=>true
  toolbar.f()
  assert.equal(b.calls.length,3)
  select(2)
  toolbar.f()
  assert.equal(b.calls.length,4)
  summary.node.hidden=true
  summary.f([{oldValue:'prior state'}])
  assert.equal(b.calls.length,4)
  b.access.matches=false
  b.access.send('change')
  assert.ok(b.calls.every(f=>f.stopped))
  dispose()
  assert.ok(b.observers.every(x=>x.closed))
})

test('Kinetic layers: no storage, network, capture, navigation or tracking; sources stay independent',()=>{
  for(const path of ['web/kinetic.js','web/motion.js','client/kinetic.js']){
    const s=source(path)
    assert.doesNotMatch(s,/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|WebSocket|navigator|cookie|sendBeacon|indexedDB|startViewTransition|toDataURL|drawImage|getImageData|setInterval|setTimeout|scrollTo|innerHTML)\s*(?:\(|\.|=)/)
    assert.equal((s.match(/\.focus\(/g)||[]).length,path==='client/kinetic.js'?1:0)
    assert.match(s,/prefers-reduced-motion: no-preference/)
    assert.doesNotMatch(s,/querySelector[^\n]*(?:input|password|canvas|viewport|#stage)/)
  }
  for(const path of ['web/kinetic.css','web/motion.css','client/kinetic.css']){
    const css=source(path)
    assert.equal(css.split('{').length,css.split('}').length)
    assert.doesNotMatch(css,/\binfinite\b|\bcanvas\b|#stage\b|\.dlv-paper|@import|\.dlv-viewport/)
    assert.match(css,/prefers-reduced-motion:no-preference/)
  }
})

test('Direct feed: vertical and multi-pointer input never capture; a cancelled or reversed drag restores the earlier state',()=>{
  const {paper,sections,button,access}=press({point:true})
  const send=(kind,x=0,y=0,other={})=>paper.send('pointer'+kind,{pointerId:1,button:0,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,...other})
  const click=()=>{
    let prevented=false
    paper.send('click',{detail:1,preventDefault:()=>{prevented=true}})
    if(!prevented)button.send('click')
    return prevented
  }
  const settled=()=>{
    for(const q of Object.values(sections))for(const part of q)assert.equal(part.css.size,0)
    assert.ok(!paper.held&&!paper.dataset.pulling)
  }
  send('down');send('move',8,1);send('move',11,31);send('up')
  settled()
  assert.ok(click())
  assert.equal(paper.dataset.proof,'print')
  for(const end of ['cancel','lost','retreat','multi']){
    send('down');send('move',-140,1)
    assert.equal(paper.held,1)
    assert.match(sections['.st-leaf'][0].css.get('transform'),/translate/)
    assert.equal(paper.dataset.proof,'print')
    if(end==='cancel')send('cancel')
    if(end==='lost')paper.send('lostpointercapture',{pointerId:1})
    if(end==='retreat'){send('move',-18,1);send('up',-18,1)}
    if(end==='multi')send('down',22,36,{pointerId:2,isPrimary:false})
    settled()
    assert.ok(click())
    assert.equal(paper.dataset.proof,'print')
  }
  send('down');send('move',110);send('up',110)
  assert.ok(click())
  assert.equal(paper.dataset.proof,'original')
  settled()
  send('down');send('move',-110);send('up',-110)
  assert.ok(click())
  assert.equal(paper.dataset.proof,'print')
  send('down');send('move',90)
  access.matches=false
  access.send('change')
  settled()
  assert.equal(paper.dataset.proof,'print')
  send('down');send('move',145);send('up',145)
  settled()
  assert.ok(click())
  assert.equal(paper.dataset.proof,'original')
  send('down');send('up')
  assert.ok(!click())
  assert.equal(paper.dataset.proof,'print')
  assert.match(source('web/hero-art.css'),/touch-action:pan-y pinch-zoom/)
})


test('Direct feed: reduced mode filters browser clicks, obeys the last coordinates and never tweens a drag',()=>{
  const {paper,button,sections,calls,window}=press({point:true,motion:false})
  const send=(event,x,y=0)=>paper.send('pointer'+event,{pointerId:1,button:0,pointerType:'mouse',isPrimary:true,clientX:x,clientY:y})
  const act=(x,y,endX=x,endY=y,escape=false)=>{
    send('down',0)
    send('move',x,y)
    for(const set of Object.values(sections))for(const part of set)assert.equal(part.css.size,0)
    if(escape)window.send('keydown',{key:'Escape'})
    send('up',endX,endY)
    let swallowed=false
    paper.send('click',{detail:1,preventDefault:()=>{swallowed=true}})
    if(!swallowed)button.send('click')
    assert.ok(swallowed)
    assert.equal(calls.length,0)
    assert.ok(!paper.held&&!paper.dataset.pulling)
    return paper.dataset.proof
  }
  for(const a of [[3,58],[22,1],[115,0,12,1],[115,0,105,160],[115,0,115,0,true]])assert.equal(act(...a),'print')
  assert.equal(act(22,2,115,2),'original')
  assert.equal(act(-110,2),'print')
  assert.equal(act(1,0,-119,0),'original')
  button.send('click')
  assert.equal(paper.dataset.proof,'print')
  assert.equal(calls.length,0)
})


test('Seam switch: only a disabled position button with lost focus lands on the counter; never the opposite action',()=>{
  const b=setup({motion:false}),d=b.document
  b.areas['#home']=b.ui()
  b.areas['#studio .workspace-tools']=b.ui({querySelectorAll:()=>[]})
  d.body=b.ui()
  const hits=[]
  const label=name=>b.ui({focus(opts){assert.equal(opts.preventScroll,true);hits.push(name);d.activeElement=this}})
  const count=label('count'),heading=label('heading')
  let single=false,closed=false
  const sheet=b.ui({querySelector:q=>q==='.jn-index'?(single?null:count):q==='.sl-dialog-title h2'?heading:null})
  const key=b.ui({disabled:false,closest:s=>s==='dialog.seam-dialog[open]'&&!closed?sheet:null})
  const icon=b.ui({closest:s=>s==='button:is(.seam-prev,.seam-next,.seam-undo,.seam-redo)'?key:null})
  const checks=[]
  b.window.requestAnimationFrame=fn=>checks.push(fn)
  const flush=()=>{while(checks.length)checks.shift()()}
  const send=(target=icon,defaultPrevented=false)=>{d.send('click',{target,defaultPrevented});flush()}
  const dispose=b.run(source('client/kinetic.js').replace('export function','function')+';installKinetic()')
  d.activeElement=d.body
  send()
  key.disabled=true
  send(b.ui())
  send(icon,true)
  closed=true
  send()
  closed=false
  d.activeElement=heading
  send()
  assert.equal(hits.length,0)
  d.activeElement=key
  key.disabled=false
  d.send('click',{target:icon})
  key.disabled=true
  d.activeElement=d.body
  flush()
  send()
  assert.equal(count.getAttribute('role'),'group')
  assert.equal(count.tabIndex,-1)
  assert.deepEqual(hits,['count'])
  single=true
  d.activeElement=d.body
  send()
  assert.equal(heading.tabIndex,-1)
  assert.deepEqual(hits,['count','heading'])
  dispose()
  d.activeElement=d.body
  send()
  assert.equal(hits.length,2)
})

test('Print controls atomically commit real output links; replay, reselection, cancellation and reduced motion do not leave a mixed state',()=>{
 for(const mode of [{motion:false},{broken:true},{}]){
  const {paper,dock,tray,switches,replay,calls,products,document,access}=press(mode)
  const check=name=>{
   assert.equal(paper.dataset.proof,name)
   assert.equal(tray.hidden,name!=='output')
   assert.equal(dock.hidden,false)
   assert.deepEqual(switches.map(t=>t.getAttribute('aria-pressed')),['original','print','output'].map(k=>String(k===name)))
  }
  check('print')
  for(const n of [0,2,1,0,1,2]){switches[n].send('click');check(switches[n].dataset.switch)}
  const exported=calls.filter(f=>products.includes(f.box))
  if(mode.motion===false||mode.broken)assert.equal(calls.length,0)
  else{
    assert.equal(exported.length,6)
    assert.equal(new Set(exported.map(f=>f.timing.delay)).size,3)
  }
  replay.send('click')
  check('print')
  assert.ok(exported.every(f=>f.stopped))
  for(const f of exported)f.onfinish?.()
  check('print')
  document.hidden=true
  document.send('visibilitychange')
  access.send('change')
  assert.ok(calls.every(f=>f.stopped))
  switches[2].send('click')
  check('output')
 }
})

test('Gallery touch motion: a tap still zooms, vertical motion never changes answer, swipe activates once and its click cannot zoom; reduced motion keeps selection',()=>{
 for(const motion of [true,false]){
  const b=setup({motion})
  b.window.PointerEvent=function(){}
  const held=[]
  const print=b.ui({setPointerCapture(p){held.push(p)},releasePointerCapture(p){if(held.at(-1)===p)held.pop()},getBoundingClientRect:()=>({left:0,top:30,width:330,height:440})})
  const thumb=b.ui({getBoundingClientRect:()=>({left:114,top:480,width:44,height:66})})
  const plates=[0,1,2].map(i=>b.ui({hidden:i!==0,querySelector:k=>k==='.proof-print'?print:k.startsWith('[data-print')?thumb:b.ui()}))
  const seen=()=>plates.findIndex(x=>!x.hidden)
  const buttons=plates.map((_,i)=>b.ui({click(){plates.forEach((x,n)=>{x.hidden=i!==n});b.observers[0].f()}}))
  const tray=b.ui({querySelectorAll:k=>k==='.proof'?plates:buttons})
  b.areas['.exhibit.mounted']=tray
  b.run(source('web/kinetic.js'))
  const target={closest:()=>print}
  const send=(kind,x,y=0)=>tray.send('pointer'+kind,{button:0,pointerId:22,pointerType:'touch',isPrimary:true,target,clientX:x,clientY:y})
  const click=()=>{let stops=0;tray.send('click',{target,detail:1,preventDefault(){stops++},stopImmediatePropagation(){stops++}});return stops}
  send('down',100);send('up',102)
  assert.equal(click(),0)
  send('down',100);send('move',90,44);send('up',0,120)
  assert.equal(seen(),0)
  assert.equal(click(),2)
  send('down',100);send('move',35)
  assert.equal(held[0],22)
  assert.equal(print.css.has('translate'),motion)
  send('up',17)
  assert.equal(held.length,0)
  assert.equal(print.css.size,0)
  assert.equal(seen(),1)
  assert.equal(click(),2)
  if(motion){
    assert.match(b.calls[0].frames[0].transform,/translate\(-29px,252\.6/)
    assert.equal(b.calls[0].timing.duration,475)
  }else assert.equal(b.calls.length,0)
  send('down',40);send('move',116);send('cancel',122)
  assert.equal(click(),2);assert.equal(seen(),1)
  send('down',40);send('move',116);send('up',132)
  assert.equal(seen(),0)
  assert.ok(b.calls.every(f=>f.stopped))
 }
})

test('Press: gallery key bindings choose and focus real sheets with or without motion, leaving replay separate',()=>{
  for(const motion of [false,true]){
    const {switches,paper,holder,tray,dock,replay,calls,areas,run}=press({motion})
    paper.parentElement=holder
    areas['.brand-art .st-dock']=dock
    areas['.brand-art .press-switch']=replay
    run(source('web/app-finish.js'))
    let focus=1,handled=0
    for(const [index,t] of switches.entries()){
      t.focus=()=>{focus=index}
      t.click=()=>t.send('click')
    }
    function key(name,opts={}){
      switches[focus].send('keydown',{key:name,preventDefault(){handled++},...opts})
    }
    for(const opts of [{altKey:true},{ctrlKey:true},{metaKey:true},{shiftKey:true},{isComposing:true}])key('ArrowLeft',opts)
    key('Tab')
    assert.equal(handled,0)
    assert.equal(focus,1)
    for(const [name,index] of [['End',2],['ArrowRight',0],['ArrowLeft',2],['Home',0],['ArrowRight',1]]){
      key(name)
      assert.equal(focus,index)
      assert.equal(switches[index].getAttribute('aria-pressed'),'true')
      assert.equal(paper.dataset.proof,switches[index].dataset.switch)
      assert.equal(tray.hidden,index!==2)
    }
    assert.equal(handled,5)
    if(!motion)assert.equal(calls.length,0)
  }
})

test('The two moving registration ticks clear all three dialogue lines, even allowing for paper recoil',()=>{
  const svg=source('web/hero-art.html')
  const ticks=svg.match(/M-84 0h-15m183 0h15" stroke="#29468c" stroke-width="(\d+)"/)
  const radius=84+15+Number(ticks[1])/2
  const [left,right]=Array.from(svg.matchAll(/translate\((\d+) \d+\)"><g class="st-ring"/g),m=>Number(m[1]))
  const [question,...answer]=Array.from(svg.matchAll(/text x="(\d+)" y="(?:334|475|560)"/g),m=>Number(m[1]))
  assert.equal(answer.length,2)
  const {sections,calls}=press()
  const stamps=calls.filter(call=>sections['.st-ring'].includes(call.box))
  assert.equal(stamps.length,2)
  for(const stamp of stamps){
    for(const frame of stamp.frames){
      const projected=radius*Number(frame.transform.slice(6,-1))+3
      assert.ok(left+projected<question&&answer.every(x=>x<right-projected))
    }
  }
})
