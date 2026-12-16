// Independent workbench acceptance tests. No browser login or mailbox,
// project data, network access, or files outside the shipped UI are used.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {parseSession,readSession,endSession,sessionMonitor} from '../product/client/session-client.js'
import {bootWorkspace,showAccount} from '../product/client/account.js'
import {scopeId} from '../product/client/account-scope.js'
import {projectSpace} from '../product/client/project-store.js'
import {actionsFor} from '../product/client/navigation.js'
import {helpResults} from '../product/client/help.js'

const source=path=>readFile(new URL('../product/client/'+path,import.meta.url),'utf8')
const profile=(key='a')=>({
  provider:'scrollink',schema:1,scope:'acct.'+key.repeat(48),sync:false,
  name:key,maskedMail:key+'•••@example.invalid',mode:'browser',
  createdAt:Date.now()-10000,expiresAt:Date.now()+86400000
})
const next=()=>new Promise(resolve=>setImmediate(resolve))

test('only the standalone browser contract provides a workspace partition',()=>{
  const good=profile()
  assert.equal(parseSession(good).maskedMail,good.maskedMail)
  assert.equal(parseSession(good).scope,good.scope)
  assert.ok(Object.isFrozen(parseSession(good)))
  for(const patch of [{provider:'legacy'},{schema:2},{sync:true},{mode:'page'},{scope:'device'},
    {scope:'acct.'+'g'.repeat(48)},{scope:undefined},{createdAt:0},{expiresAt:good.createdAt}]){
    assert.throws(()=>parseSession({...good,...patch}),/会话不可用/)
  }
  // Never echo an unmasked mailbox or a legacy full display name in the UI.
  const short=parseSession({...good,name:'sample-record',maskedMail:'sample@example.invalid'})
  assert.equal(short.name,'s')
  assert.equal(short.maskedMail,'')
})

test('workbench requests are narrow, same-origin and carry no project or password body',async t=>{
  const good=profile()
  const fake=t.mock.method(globalThis,'fetch',async path=>Response.json(path==='/api/session'?good:{ok:true}))
  const ctl=new AbortController()
  assert.equal((await readSession(ctl.signal)).scope,good.scope)
  assert.equal(await endSession(ctl.signal),true)
  const sent=fake.mock.calls.map(v=>v.arguments)
  assert.deepEqual(sent.map(([path,opts])=>[path,opts.method]),[['/api/session','GET'],['/api/logout','POST']])
  for(const [,opts] of sent){
    for(const key of ['mode','credentials'])assert.equal(opts[key],'same-origin')
    assert.equal(opts.cache,'no-store')
    assert.equal(opts.redirect,'manual')
    assert.equal(opts.signal,ctl.signal)
    assert.equal(opts.body,undefined)
  }
  assert.deepEqual(sent[0][1].headers,{Accept:'application/json'})
  assert.deepEqual(sent[1][1].headers,{Accept:'application/json','X-Scrollink-Action':'logout'})
})

test('unexpected or failed responses never count as a successful confirmation',async t=>{
  let make=()=>new Response('expired',{status:401})
  t.mock.method(globalThis,'fetch',async()=>make())
  assert.equal(await readSession(),null)
  assert.equal(await endSession(),false)
  make=()=>new Response('<h1>Login</h1>',{status:200,headers:{'content-type':'text/html'}})
  assert.equal(await readSession(),null)
  assert.equal(await endSession(),false)
  make=()=>Response.json({ok:false})
  assert.equal(await endSession(),false)
  make=()=>new Response(null,{status:503})
  await assert.rejects(readSession(),/暂时不能确认/)
})

test('delayed reply, expiry and another account cannot initialize or reuse the wrong editor',async()=>{
  let finish,events=[],provider=()=>new Promise(resolve=>{finish=resolve})
  const monitor=sessionMonitor({
    read:()=>provider(),accept:(identity,initial)=>events.push([identity.scope,initial]),
    interrupt:reason=>events.push(reason),changed:()=>events.push('changed')
  })
  const stale=monitor.verify()
  provider=async()=>profile()
  assert.equal(await monitor.verify(),true)
  finish(profile('b'))
  assert.equal(await stale,false)
  monitor.revoke()
  assert.equal(await monitor.verify(),true)
  provider=async()=>profile('b')
  assert.equal(await monitor.verify(),false)
  assert.equal(await monitor.verify(),false)
  assert.deepEqual(events,[[profile().scope,true],'expired',[profile().scope,false],'changed'])
})

// Small DOM stand-in exercises the production dialog events, not pixel layout.
class Target extends EventTarget{
  constructor(tag='div'){
    super()
    this.tag=tag
    this.attrs=new Map()
    this.dataset={}
    this.style={setProperty(){}}
    this.classList={add(){},remove(){}}
    this.children=[]
    this.raw=''
  }
  append(...children){for(const child of children){child.parent=this;this.children.push(child)}}
  replaceChildren(...children){this.children=[];this.raw='';this.append(...children)}
  setAttribute(k,v){this.attrs.set(k,String(v))}
  removeAttribute(k){this.attrs.delete(k)}
  hasAttribute(k){return this.attrs.has(k)}
  get textContent(){return this.raw+this.children.map(c=>c.textContent).join('')}
  set textContent(v){this.children=[];this.raw=v}
  all(){return [this,...this.children.flatMap(child=>child.all())]}
  find(label){return this.all().find(el=>['button','a'].includes(el.tag)&&el.textContent===label)}
  querySelector(q){
    if(q==='button,a')return this.all().find(el=>el.tag==='button'||el.tag==='a')
    if(q==='[data-account-mark]')return this.mark
    return null
  }
  showModal(){this.open=true}
  close(){this.open=false}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this)}
  focus(){document.activeElement=this}
  click(){this.dispatchEvent(new Event('click'))}
}
function bench(t){
  const html=new Target('html'),door=new Target('button'),body=new Target('body')
  html.dataset.runtime='site'
  door.mark=new Target('span')
  const doc=Object.assign(new Target('document'),{
    documentElement:html,body,hidden:false,createElement:tag=>new Target(tag),
    createTextNode:str=>Object.assign(new Target('text'),{textContent:str}),
    querySelectorAll:q=>q==='[data-act=account]'?[door]:[]
  })
  const actions=[],calls=[],db=[]
  let channel
  const state={html,body,door,calls,db,actions,draft:false,read:()=>Response.json(profile()),leave:()=>Response.json({ok:true})}
  const obs={
    document:doc,window:new Target('window'),location:{replace:p=>actions.push('replace '+p)},
    indexedDB:{open:key=>{db.push(key);throw Error('No local data in fixture')}},
    BroadcastChannel:class{
      constructor(name){this.name=name;channel=this}
      close(){}
      postMessage(msg){actions.push(msg)}
    },
    fetch:async path=>{calls.push(path);return path==='/api/session'?state.read():state.leave()}
  }
  const previous=new Map(Object.keys(obs).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
  for(const [k,val] of Object.entries(obs))Object.defineProperty(globalThis,k,{value:val,writable:true,configurable:true})
  state.begin=()=>bootWorkspace({start:()=>actions.push('open'),onDiscard:()=>actions.push('discard'),hasUnsaved:()=>state.draft})
  state.lock=()=>{assert.equal(channel.name,'scrollink:workspace-lock:v1');channel.onmessage({data:'lock'})}
  state.panel=()=>showAccount({onLibrary:()=>actions.push('library'),onSave:()=>actions.push('save'),unsaved:state.draft})
  t.after(()=>{
    html.dataset.runtime=''
    state.begin() // dispose the monitor and intervals
    for(const [k,before] of previous)if(before)Object.defineProperty(globalThis,k,before);else delete globalThis[k]
  })
  return state
}
test('missing runtime and unauthenticated responses stay locked; no local shelf lookup',async t=>{
  const desk=bench(t)
  desk.html.dataset.runtime=''
  desk.begin()
  assert.equal(scopeId(),'locked')
  assert.deepEqual(desk.calls,[])
  desk.html.dataset.runtime='site'
  desk.read=()=>new Response(null,{status:401})
  desk.begin();await next();desk.panel()
  assert.equal(scopeId(),'locked')
  assert.deepEqual(desk.actions,[])
  assert.deepEqual(desk.db,[])
  assert.equal(desk.body.find('登录叠影').href,'/login')
  assert.ok(desk.html.hasAttribute('data-verifying'))
})
test('standalone account, only current shelf, explicit drafts and lock notification',async t=>{
  const desk=bench(t)
  desk.begin();await next()
  assert.deepEqual(desk.actions,['open'])
  assert.equal(scopeId(),profile().scope)
  assert.equal(desk.door.mark.textContent,'a')
  desk.panel();await next()
  const manage=desk.body.find('管理账户')
  assert.equal(manage.href,'/account')
  assert.equal(manage.target,'_top')
  assert.ok(desk.body.textContent.includes('a•••@example.invalid'))
  assert.ok(desk.body.textContent.includes('项目保存在当前浏览器'))
  assert.deepEqual(desk.db,[projectSpace()])
  desk.body.find('完成').click()
  desk.draft=true
  desk.panel()
  const saved=desk.body.find('管理账户↗')
  assert.equal(saved.target,'_blank')
  assert.match(saved.rel,/noopener/)
  desk.body.find('退出叠影').click()
  desk.body.find('先保存').click()
  assert.deepEqual(desk.actions,['open','save'])
  assert.deepEqual(desk.calls,['/api/session'])
  desk.lock()
  assert.equal(scopeId(),'locked')
  assert.equal(desk.door.mark.textContent,'')
  assert.equal(desk.body.find('在新窗口登录').target,'_blank')
  desk.body.find('重新检查').click();await next()
  assert.equal(scopeId(),profile().scope)
  assert.deepEqual(desk.actions,['open','save'])
  desk.lock()
  desk.read=()=>Response.json(profile('b'))
  desk.body.find('重新检查').click();await next()
  assert.equal(scopeId(),'locked')
  assert.deepEqual(desk.actions,['open','save','discard'])
  assert.ok(desk.body.textContent.includes('已切换账户'))
})
test('logout only leaves after server confirmation, then notifies other workspaces',async t=>{
  const desk=bench(t)
  desk.begin();await next()
  desk.panel()
  desk.body.find('退出叠影').click()
  desk.body.find('取消').click()
  assert.equal(scopeId(),profile().scope)
  desk.leave=()=>Response.json({ok:false})
  desk.body.find('退出叠影').click()
  desk.body.find('确认退出').click();await next()
  assert.equal(scopeId(),'locked')
  assert.deepEqual(desk.actions,['open'])
  assert.ok(desk.body.textContent.includes('退出结果待确认'))
  desk.leave=()=>Response.json({ok:true})
  desk.body.find('重试退出').click();await next()
  assert.deepEqual(desk.actions,['open','lock','discard','replace /'])
  assert.deepEqual(desk.calls,['/api/session','/api/logout','/api/logout'])
})

test('An expired login is not a sign-out receipt and does not offer a futile retry loop',async t=>{
  const desk=bench(t)
  desk.begin();await next()
  desk.panel()
  desk.leave=()=>Response.json({ok:false},{status:401})
  desk.body.find('退出叠影').click()
  desk.body.find('确认退出').click();await next()
  assert.equal(scopeId(),'locked')
  assert.ok(desk.body.textContent.includes('请返回官网查看当前登录状态'))
  assert.ok(!desk.body.find('重试退出'))
  assert.equal(desk.body.find('返回官网').href,'/')
  assert.deepEqual(desk.actions,['open'])
})

test('account, identity and migration help align with available features',async()=>{
  for(const q of ['管理账户','登录','注册','重设密码','找回密码','项目密码找回','项目密码忘了','修改登录密码','邮箱验证码','旧站','旧项目怎么导入','备份','打开项目文件']){
    assert.equal(helpResults(q)[0],6,q)
  }
  for(const q of ['管理账户','修改密码','退出叠影','邮箱'])assert.equal(actionsFor(q,true)[0]?.key,'account',q)
  const parts=await Promise.all(['account.js','projects.js','panels.js','help.js','session-client.js','index.html'].map(source))
  const accountSurfaces=parts.join('\n')
  assert.deepEqual([...new Set(accountSurfaces.match(/\/api\/[a-z/-]+/g))].sort(),['/api/activity','/api/logout','/api/session'])
  assert.doesNotMatch(accountSurfaces,/\b(?:href|src)\s*=\s*["'](?:https?:)?\/\//i)
  assert.match(parts[1],/项目密码与登录密码分开/)
  assert.match(parts[3],/旧站转入.*原站点和浏览器登录原账户.*下载加密项目文件/)
  assert.match(parts[3],/我的项目.*打开项目文件.*原项目密码.*保存到当前浏览器/)
  assert.match(parts[3],/重设登录密码不会改变项目密码/)
  assert.match(parts[3],/项目名未加密.*未遮挡原图/)
})
