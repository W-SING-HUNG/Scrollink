import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {makeOffline} from '../preview/sampler.mjs'
import {singleNavigation,offlineLinks} from '../preview/reader.mjs'

const output=makeOffline()
const content=JSON.parse(output.match(/<script id="pages" type="application\/json">([\s\S]+?)<\/script>/)[1])
const digest=(s,type='hex')=>createHash('sha256').update(s).digest(type)
const hash=code=>"'sha256-"+digest(code,'base64')+"'"
const file=name=>readFileSync(new URL('../dist/'+name+'.html',import.meta.url),'utf8')

test('Self-contained preview includes the complete accompanying license without changing its document encoding',()=>{
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
 if(pkg.license==='UNLICENSED'){
   assert.doesNotMatch(output,/<!--\nMIT License/)
   return
 }
 const terms=readFileSync(new URL('../LICENSE',import.meta.url),'utf8').trimEnd()
 const notice='<!--\n'+terms+'\n-->'
 assert.ok(output.includes(notice))
 assert.equal(output.split(notice).length,2)
 assert.ok(output.indexOf('<meta charset="utf-8">')<1024)
 assert.ok(output.indexOf(notice)>output.indexOf('<meta http-equiv="Content-Security-Policy"'))
})

test('exactly four reading surfaces and their one, real sample. No root site menu, upload or account simulation.',()=>{
 assert.deepEqual(Object.keys(content.pages),['/','/examples','/help','/privacy','/demo'])
 assert.ok(output.includes(hash('('+singleNavigation.toString()+')();')))
 assert.ok(!/\ballow-same-origin\b|\ballow-popups\b|\ballow-downloads\b/.test(output))
 assert.ok(!/<nav\b|<header\b|<form\b|<input\b|<aside\b|class="navbox"/.test(output.split('<script id="pages"')[0]))
 for(const [path,page] of Object.entries(content.pages)){
   const key=path.slice(1)||'home',source=file(key)
   assert.equal(content.sources[key],digest(source),key+' came from this build')
   const code=source.match(/<script>([\s\S]+?)<\/script>/)[1]
   const bridged=page.match(/<script>([\s\S]+?)<\/script>/)[1]
   assert.ok(bridged===code+'\n;\n('+offlineLinks.toString()+')();',key+' reuses the whole original script')
   assert.ok(page.includes(hash(bridged))&&output.includes(hash(bridged)))
   assert.ok(!/<a\b[^>]*href="\/|<input[^>]*type="(?:file|password|email)"|\/api\/|<form\b|\blocalStorage\b|\bindexedDB\b/.test(page))
   assert.ok(!/data-local-route="\/(?:start|stitch|tickets|redact|projects|access|excerpt|export)\b/.test(page))
 }
 assert.match(content.pages['/'].slice(0,500000),/data-local-route="\/demo"[^>]*><span>试用一段聊天/)
})

test('Single-file · support and privacy explain the standalone context before a user follows account instructions',()=>{
 const contact=html=>html.match(/<section id="contact"[^>]*>[\s\S]*?<\/section>/)?.[0]
 const offline=content.pages['/help']
 assert.match(offline,/START-HERE\.txt 启动工作台/)
 assert.match(offline.match(/<details id="code"[^>]*>[\s\S]*?<\/details>/)?.[0],/本机试用.*输入 M.*正式站的验证码发到注册邮箱/)
 assert.match(offline.match(/<details id="login"[^>]*>[\s\S]*?<\/details>/)?.[0],/@example\.invalid.*正式站时，使用受邀邮箱/)
 assert.match(contact(offline),/GitHub.*Issues.*文件提供者/)
 assert.doesNotMatch(offline,/原邀请渠道/)
 assert.match(contact(offline),/SECURITY\.md.*私下报告/)
 assert.match(contact(offline),/问题反馈模板/)
 assert.doesNotMatch(contact(offline),/原邀请渠道|SCROLLINK_CONTACT|href=|https?:/)
 assert.match(contact(file('help')),/原邀请渠道/)
 assert.match(contact(file('trial-help')),/安装包提供方/)
 assert.match(content.pages['/privacy'],/这个文件在浏览器内处理虚构示例。下文的账户与项目数据说明适用于独立站与本机工作台。/)
 assert.match(content.pages['/privacy'],/本机试用的测试账户.*正式站的账户服务/s)
 assert.match(content.pages['/privacy'],/查看反馈方式/)
 assert.doesNotMatch(content.pages['/privacy'],/原邀请渠道/)
 assert.match(file('privacy'),/截图由当前浏览器处理。登录与账户验证需要联网。/)
 assert.match(file('trial-privacy'),/测试账户保存在本机，验证码仅投递至本机收件箱。/)
})

test('only the three fictional, non-editable-by-file surfaces opt into public page swaps, never the studio or the account views',()=>{
 for(const key of ['home','member','examples','member-examples','demo','member-demo']){
   const page=file(key)
   assert.ok(page.includes('@keyframes sl-register')&&page.includes('(prefers-reduced-motion:no-preference)'))
   assert.ok(!page.includes('@view-transition')&&page.includes('position:fixed;pointer-events:none;user-select:none'))
 }
 for(const key of ['help','privacy','trial-help','member-help','trial-member-help','workspace'])
   assert.ok(!file(key).includes('@view-transition')&&!file(key).includes('sl-register'))
 assert.ok(!readFileSync(new URL('../views/account.css',import.meta.url),'utf8').includes('@view-transition'))
})

// Minimal DOM for the actual reader: pages are synthetic strings,
// the message source is the current browser frame, and there is no network.
function mount(reduced=false){
 const selectors=new Map(),frames=[],listeners={},location={hash:''},changes=[]
 const element=()=>{
  const calls={}
  const target={
   dataset:{},attrs:{},contentWindow:{postMessage:m=>{target.message=m}},
   addEventListener(n,f){(calls[n]??=[]).push(f)},
   emit(n){for(const f of calls[n]||[])f()},
   append(node){frames.push(node)},
   remove(){frames.splice(frames.indexOf(this),1)},
   classList:{toggle(){}},focus(){this.focused=true},
   setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]},
   removeAttribute(k){delete this.attrs[k]},
   animate(){changes.push(this);return {cancel(){}}},
   showModal(){this.open=true},close(){this.open=false;this.emit('close')}
  };return target
 }
 const $=name=>{if(!selectors.has(name))selectors.set(name,element());return selectors.get(name)}
 const markup={...content,pages:Object.fromEntries(Object.keys(content.pages).map(k=>[k,'Host '+k+' data-demo-entry=""']))}
 $('#pages').textContent=JSON.stringify(markup)
 runInNewContext('('+singleNavigation.toString()+')()',{
   document:{querySelector:$,createElement:element},location,history:{pushState(a,b,h){location.hash=h}},
   addEventListener:(n,f)=>listeners[n]=f,matchMedia:()=>({matches:reduced})
 })
 const show=route=>{
   const current=frames.find(f=>!f.inert)
   listeners.message({origin:'null',source:current.contentWindow,data:{ink:'route',to:route}})
   assert.equal(frames.filter(f=>!f.inert).length,1)
   const next=frames.find(f=>!f.inert)
   next.emit('load')
   assert.equal(next.attrs.sandbox,'allow-scripts')
   return next
 }
 return {frames,$,show,changes}
}
test('Single-file · returning through official links keeps the exporting desk; choosing an explicit case starts only that answer',()=>{
 const {frames,$,show,changes}=mount()
 assert.equal(frames.length,1)
 const desk=show('/demo')
 desk.work={step:'export',code:61,mode:'pdf'}
 show('/login')
 assert.equal($('#fullVersion').open,true)
 assert.equal($('#trySample').hidden,true,'no duplicate return to demo')
 $('#closeFull').emit('click')
 assert.deepEqual(desk.message?.ink,'restore-focus')
 const landing=show('/')
 assert.equal(desk.inert,true)
 show('/signup')
 assert.equal($('#trySample').hidden,false)
 $('#trySample').emit('click')
 assert.equal(frames[0],desk)
 assert.deepEqual(desk.work,{step:'export',code:61,mode:'pdf'})
 assert.equal(desk.inert,false)
 assert.equal(landing.dataset.path,'/')
 show('/')
 const help=show('/help#projects')
 assert.equal(help.message.anchor,'projects')
 const cases=show('/examples#rain')
 assert.equal(cases.message.anchor,'rain')
 const specific=show('/demo#cut-20')
 assert.ok(specific!==desk&&specific.srcdoc.includes('data-demo-entry="#cut-20"'))
 assert.equal(frames.length,1)
 assert.ok(changes.length>0)
})
test('Single-file · reduced motion does not animate an incoming route or change the selected case and landing targets',()=>{
 const {show,changes}=mount(true)
 const desk=show('/demo#cut-40')
 assert.equal(show('/privacy#account').message.anchor,'account')
 assert.equal(show('/demo'),desk)
 assert.equal(changes.length,0)
})

test('Repeated Edit this answer link opens the selected case even after edits. Ordinary continue still resumes.',()=>{
 const {show}=mount()
 const desk=show('/demo#cut-20')
 desk.work={step:'export',code:61,mode:'slices'}
 show('/')
 assert.equal(show('/demo'),desk)
 show('/examples#rain')
 const reset=show('/demo#cut-20')
 assert.notEqual(reset,desk)
 assert.ok(reset.srcdoc.includes('data-demo-entry="#cut-20"'))
})

test('A member returning from a case can resume the sample without losing the regular /app action',()=>{
 const source=file('member')
 assert.ok(/<a class="enter wide use-studio" href="\/app"/.test(source))
 assert.ok(source.includes('<a href="/demo" class="see-example" hidden>继续编辑示例</a>'))
 const state={},label={textContent:'继续编辑示例',hidden:true,setAttribute(k,v){this[k]=v}}
 const doc={documentElement:{dataset:{view:'member'}},querySelector(sel){
   assert.equal(sel,'a.see-example')
   return label
 }}
 const fn=readFileSync(new URL('../product/web/continue.js',import.meta.url),'utf8')
 assert.ok(source.includes(fn))
 const run=hash=>runInNewContext(fn,{
   document:doc,location:{hash,pathname:'/',search:''},history:{state,replaceState:s=>Object.assign(state,s)},addEventListener(){}
 })
 run('')
 assert.equal(label.hidden,true)
 run('#resume-61-export-slices-1-1')
 assert.equal(label.href,'/demo#resume-61-export-slices-1-1')
 assert.equal(label.textContent,'继续编辑示例')
 assert.equal(label.hidden,false)
 assert.ok(source.includes('href="/account"'))
})
