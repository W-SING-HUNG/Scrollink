import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {buildHome} from '../product/scripts/site-home.mjs'
import {renderPortal} from '../product/web/portal.mjs'
const read=name=>readFileSync(new URL('../product/web/'+name,import.meta.url),'utf8').trim()

test('the press palette and keyboard chrome ship on all public pages, including nonmember help',()=>{
 const home=buildHome()
 const nested=['/examples','/privacy','/help'].flatMap(path=>[false,true].flatMap(member=>[false,true].map(trial=>renderPortal({path,member,trial}))))
 for(const html of [home,...nested]){
  assert.ok(html.includes(read('ink.css'))&&html.includes(read('binding.css')))
  // The gallery gesture module is not needed on the landing page or articles.
  const gallery=html.includes('class="exhibit rail"')
  assert.equal(html.includes(read('kinetic.js')),gallery)
  assert.equal(html.includes(read('kinetic.css')),html!==home)
  if(html===home)assert.ok(html.includes(read('motion.js'))&&html.includes(read('motion.css')))
  assert.match(html,/connect-src 'none'/)
  assert.match(html,/class="skip-to-main"/)
 }
 assert.match(home,/拼接长图，<\/span><span><em>匿名<\/em>分享。/)
 assert.match(home,/class="show-series" href="\/examples"/)
 assert.doesNotMatch(read('finish.css'),/h1 em(?:\:before)?\s*\{transition:\s*(?:color|background)/)
})

test('each optical registration corner stays outside the corresponding synthetic mask',()=>{
 const source=read('showcase.html'),style=read('finish.css')
 const png=readFileSync(new URL('../product/web/show-after.png',import.meta.url))
 assert.equal(createHash('sha256').update(png).digest('hex'),'663aaec3361d18cf663a0161a840ef5114dd0c82f1de0ef275fe56e0d7f54f47')
 assert.equal(png.readUInt32BE(16),780)
 const frame=source.match(/class="show-register" viewBox="0 0 780 736" aria-hidden="true" focusable="false" fill="none">([\s\S]*?)<\/svg>/)[1]
 const paths=[...frame.matchAll(/<path d="(.*?)"\/>/g)].map(m=>m[1])
 // Author coordinates from clubSteps; the excerpt begins at row 237.
 const masks=[[668,414-4-237,88,88],[668,656-4-237,88,88],[298,562-237,60,44]]
 assert.equal(paths.length,masks.length)
 for(let i=0;i<3;i++){
   const [x,y,w,h]=masks[i]
   const turns=[...paths[i].matchAll(/M(\d+) (\d+)H(\d+)V(\d+)/g)].map(m=>m.slice(1).map(Number))
   assert.equal(turns.length,4)
   for(const [from,edge,side,to] of turns){
     // Max 4 px stroke: neither segment nor stroke may cross into the print.
     assert.ok(edge+2<=y || edge-2>=y+h)
     assert.ok(side+2<=x || side-2>=x+w)
     assert.ok(from>x&&from<x+w&&to>y&&to<y+h)
   }
 }
 assert.match(style,/\.show-register\{display:none;pointer-events:none;/)
 assert.match(style,/data-mode="after"\] \.show-register\{display:block;/)
 assert.match(style,/prefers-reduced-motion:no-preference[^@]*?animation:ik-proof-corners/)
})

test('a delayed modal close cannot steal Tab focus or clear a reopened gallery',()=>{
 const document={body:{}}
 const el=(extra={})=>({
    handlers:{},addEventListener(k,fn){this.handlers[k]=fn},setAttribute(){},closest(){return null},
    focus(){document.activeElement=this},classList:{add(){},toggle(){},contains(){return false}},...extra})
 const image=el({cloneNode:()=>({})})
 const article=el({id:'gear',querySelector:s=>s==='h2'?{textContent:'question'}:image})
 const button=el({closest:s=>s==='.proof'?article:null})
 const next=el(),exit=el(),scale=el(),dialog=el({showModal(){this.open=true},contains:x=>x===exit||x===scale})
 const panel=el({replaceChildren(...children){this.n=children.length}})
 const refs={'.proof-choices':el(),'.exhibit':el(),'.proof-zoom':dialog,'.zoom-scroll':panel,'[data-close]':exit,'[data-scale]':scale,'#proof-zoom-title':el()}
 const many={'.proof':[article],'[data-proof]':[el()],'.zoom-print':[button]}
 document.querySelector=s=>refs[s]
 document.querySelectorAll=s=>many[s]||[]
 runInNewContext(read('public.js'),{document,window:el(),location:{hash:''}})
 image.focus()
 button.handlers.click()
 assert.equal(document.activeElement,exit)
 dialog.open=false
 image.focus()
 next.focus()
 dialog.handlers.close()
 assert.equal(document.activeElement,next)
 assert.equal(panel.n,0)
 button.handlers.click()
 dialog.open=false
 document.activeElement=document.body
 dialog.handlers.close()
 assert.equal(document.activeElement,button)
 image.focus()
 button.handlers.click()
 dialog.open=false
 image.focus()
 button.handlers.click()
 dialog.handlers.close()
 assert.equal(panel.n,1)
 assert.equal(document.activeElement,exit)
 dialog.open=false
 document.activeElement=document.body
 dialog.handlers.close()
 assert.equal(document.activeElement,image)
})

test('reading sidebar can pin only while its entire contents fit',()=>{
 let size=400,onResize
 const sidebar={dataset:{},getBoundingClientRect:()=>({height:size})}
 const document={querySelector:s=>s==='.reference .index-column'?sidebar:null,querySelectorAll:()=>[]}
 const window={addEventListener(){}}
 class ResizeObserver{constructor(cb){onResize=cb}observe(){}}
 runInNewContext(read('public.js'),{window,document,ResizeObserver,innerHeight:630,getComputedStyle:()=>({fontSize:'24px'})})
 assert.equal(sidebar.dataset.stays,'pinned')
 size=599
 onResize()
 assert.equal(sidebar.dataset.stays,'still')
 size=370
 onResize()
 assert.equal(sidebar.dataset.stays,'pinned')
})

test('the two responsive edit links and the offline route point to the exact gallery sheet, including native fragment entry',()=>{
 const surface=(extra={})=>({hidden:false,attrs:{},handlers:{},addEventListener(k,f){this.handlers[k]=f},setAttribute(k,v){this.attrs[k]=v},hasAttribute(k){return k in this.attrs},...extra})
 const id=['gear','rain','group']
 const cards=id.map(n=>surface({id:n,querySelector:()=>({textContent:n})}))
 const radios=id.map(()=>surface({focus(){}}))
 const main=surface({attrs:{href:'/demo'}}),mobile=surface({attrs:{href:'#ink-offline','data-local-route':'/demo'}})
 const els={'.proof-choices':surface(),'.exhibit':surface({classList:{add(){}}}),'.proof-zoom':surface(),'[data-announcement]':surface()}
 const sets={'.proof':cards,'[data-proof]':radios,'.proof-actions .enter,.proof-choices .mini-edit':[main,mobile]}
 const document=surface({querySelector:k=>els[k],querySelectorAll:k=>sets[k]||[]})
 const window=surface(),location={hash:'#rain',pathname:'/examples'}
 const replaced=[]
 const history={state:null,replaceState(state,title,fragment){
   replaced.push(fragment)
   location.hash=fragment
 }}
 runInNewContext(read('public.js'),{document,window,location,history})
 const selected=n=>{
  const href='/demo#cut-'+(1<<n)+'0'
  assert.equal(main.attrs.href,href)
  assert.equal(mobile.attrs['data-local-route'],href)
  assert.equal(mobile.attrs.href,'#ink-offline')
  assert.deepEqual(cards.map(c=>c.hidden),id.map((k,i)=>i!==n))
 }
 selected(1)
 radios[2].handlers.click();selected(2)
 radios[2].handlers.keydown({key:'ArrowRight',preventDefault(){}});selected(0)
 assert.deepEqual(replaced,['#group','#gear'])
 location.hash='#rain';window.handlers.hashchange();selected(1)
 for(const hash of ['#top','#content']){
   location.hash=hash;window.handlers.hashchange();selected(1)
 }
 location.pathname='srcdoc'
 radios[2].handlers.click();selected(2)
 assert.deepEqual(replaced,['#group','#gear'])
 location.pathname='/examples'
 history.replaceState=()=>{throw Error('History writes unavailable')}
 radios[1].handlers.click();selected(1)
 location.hash='';window.handlers.hashchange();selected(0)
})

test('Reading jumps preserve the chosen sheet and the return-to-demo history entry without breaking normal links',()=>{
  for(const view of ['visitor','member']){
    const top={querySelector:s=>s==='.signature'?brand:null}
    const brand={},content={}
    const make=href=>({getAttribute:()=>href,addEventListener(type,fn){this[type]=fn}})
    const up=make('#top'),skip=make('#content')
    const targets={'#content':content,'#top':top}
    const selector='.exhibit.mounted, .get-started a[href^="/demo#resume-"]'
    const document={
      documentElement:{dataset:{view}},
      querySelectorAll:s=>s==='.skip-to-main, .site-foot .up'?[skip,up]:[],
      querySelector:s=>targets[s]
    }
    const actions=[]
    for(const node of [top,content])node.scrollIntoView=opts=>actions.push([node,opts.block])
    for(const node of [brand,content])node.focus=opts=>actions.push([node,opts.preventScroll])
    runInNewContext(read('home.js'),{document})
    const tap={button:0,preventDefault(){actions.push('handled')}}
    up.click(tap);skip.click(tap)
    assert.deepEqual(actions,[],'ordinary reading surfaces keep native fragment navigation')
    targets[selector]={}
    for(const change of [{altKey:true},{shiftKey:true},{ctrlKey:true},{metaKey:true},{button:1},{defaultPrevented:true}]){
      up.click({...tap,...change})
      skip.click({...tap,...change})
    }
    assert.deepEqual(actions,[])
    up.click(tap);skip.click(tap)
    assert.deepEqual(actions,['handled',[brand,true],[top,'start'],'handled',[content,true],[content,'start']])
  }
})

test('A second demo handoff to the same visitor document replaces the visible resume link, not just its history entry',()=>{
  const first='#resume-61-export-slices-1-1',second='#resume-42-excerpt-pdf-0-0'
  const location={hash:first,pathname:'/',search:''}
  const history={replaceState(s){this.state=s;location.hash=''}}
  const label={},link={href:'/demo',setAttribute(k,v){this[k]=v},querySelector:()=>label}
  const document={querySelector(s){
    if(s==='a.try-now[href="/demo"]'&&link.href==='/demo')return link
    if(s==='a.try-now[href^="/demo#resume-"]'&&link.href.startsWith('/demo#resume-'))return link
  }}
  let changed
  runInNewContext(read('continue.js'),{document,history,location,addEventListener(k,f){if(k==='hashchange')changed=f}})
  assert.equal(link.href,'/demo'+first)
  location.hash=second
  changed()
  assert.equal(link.href,'/demo'+second)
  assert.equal(history.state.sampleLink,second)
  assert.equal(label.textContent,'继续编辑示例')
})

test('Large type is the same authored exchange as the image alternative, in every gallery variant',()=>{
  const plain=renderPortal({path:'/examples'})
  for(const member of [false,true])for(const trial of [false,true]){
    const html=renderPortal({path:'/examples',member,trial})
    const alternatives=Array.from(html.matchAll(/<img width="870" height="1160" src="[^"]+" alt="([^"]+)">/g),m=>m[1])
    const reader=html.match(/<div id="proof-text" hidden[\s\S]*?<\/dialog>/)[0]
    assert.ok(plain.includes(reader))
    assert.ok(html.includes('aria-controls="proof-text" aria-expanded="false"'))
    const lines=Array.from(reader.matchAll(/<div class="proof-lines" data-lines="([a-z]+)" hidden>([\s\S]+?)<\/p>\s*(?:<small>(.*?)<\/small>)?\s*<\/div>/g))
    assert.deepEqual(lines.map(m=>m[1]),['gear','rain','group'])
    for(const [i,[,,text,detail='']] of lines.entries()){
      const [question,answer]=Array.from(text.matchAll(/<p><b>([ABCD])<\/b><span>(.*?)<\/span>/g),m=>m.slice(1))
      assert.equal(alternatives[i],question[0]+' 问「'+question[1]+'」'+answer[0]+' 回答「'+answer[1]+'」'+detail)
    }
  }
})

test('Opening a different example resets text mode, picks the right lines and clears both lenses on close',()=>{
  const node=(props={})=>({hidden:true,attrs:{},addEventListener(k,f){this[k]=f},setAttribute(k,v){this.attrs[k]=v},classList:{add(){},toggle(){}},focus(){},replaceChildren(...items){this.items=items},...props})
  const ids=['gear','rain','group']
  const lines=ids.map(id=>node({dataset:{lines:id}}))
  const cards=ids.map(id=>node({id,querySelector:s=>s==='h2'?{textContent:id}:{cloneNode:()=>id}}))
  const buttons=cards.map(card=>node({closest:s=>s==='.proof'?card:null}))
  const dialog=node({showModal(){this.open=true}}),sheet=node({scrollHeight:1160,clientHeight:500})
  const toggle=node(),text=node(),mini=node(),scale=node()
  const refs={'.proof-choices':node(),'.exhibit':node(),'.proof-zoom':dialog,'.zoom-scroll':sheet,'[data-close]':node(),
    '[data-scale]':scale,'#proof-zoom-title':node(),'[data-reading]':toggle,'#proof-text':text,'.proof-miniature':mini}
  const many={'.proof':cards,'[data-proof]':ids.map(()=>node()),'.zoom-print':buttons,'[data-lines]':lines}
  const document={querySelector:s=>refs[s],querySelectorAll:s=>many[s]||[]}
  runInNewContext(read('public.js'),{document,window:node(),location:{hash:''}})
  for(const [i,b] of buttons.entries()){
    b.click()
    assert.deepEqual(sheet.items,[ids[i]])
    assert.deepEqual(mini.items,[ids[i]])
    assert.equal(toggle.attrs['aria-expanded'],'false')
    assert.equal(text.hidden,true)
    assert.equal(scale.hidden,false)
    assert.deepEqual(lines.map(x=>x.hidden),ids.map((_,j)=>j!==i))
    sheet.scrollTop=401;text.scrollTop=20
    toggle.click()
    assert.equal(text.hidden,false)
    assert.equal(text.scrollTop,0)
    assert.equal(toggle.attrs['aria-expanded'],'true')
    assert.equal(sheet.hidden,true)
    assert.equal(scale.hidden,true)
    toggle.click()
    assert.equal(sheet.hidden,false)
    assert.equal(sheet.scrollTop,401)
    toggle.click()
    dialog.open=false
    dialog.close()
    assert.deepEqual(sheet.items,[])
    assert.deepEqual(mini.items,[])
  }
})
