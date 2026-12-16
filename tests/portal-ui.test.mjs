import {helpTopic} from '../product/client/help-topic.js'
/** Reproducible rendering / progressive-enhancement checks using only repository samples.
 * The event harness below verifies logic. It does not simulate layout, pointer or AT. */
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {runInNewContext,Script} from 'node:vm'
import {renderPortal} from '../product/web/portal.mjs'
import {renderDemoBar} from '../product/web/navigation.mjs'
import {buildHome} from '../product/scripts/site-home.mjs'
import {publicCopy} from '../product/web/copy.mjs'
const file=name=>readFileSync(new URL('../product/web/'+name,import.meta.url),'utf8')
const sha=(bytes,encoding='hex')=>createHash('sha256').update(bytes).digest(encoding)
const modes=[false,true].flatMap(member=>[false,true].map(trial=>({member,trial})))
const routes=['/examples','/help','/privacy']

test('public shell: 12 deterministic variants, proper state and native deep links shared with home',()=>{
  const home=buildHome()
  const nav=html=>html.match(/<nav class="sections portal-nav"[\s\S]+?<\/nav>/)[0].replaceAll(' aria-current="page"','')
  const footer=html=>html.match(/<nav class="portal-bottom"[\s\S]+?<\/nav>/)[0].replaceAll(' aria-current="page"','')
  for(const mode of modes)for(const path of routes){
    const html=renderPortal({path,...mode})
    assert.equal(renderPortal({path,...mode}),html)
    assert.ok(Buffer.byteLength(html)<(path==='/examples'?580000:185000))
    assert.equal(nav(html),nav(home))
    const info=footer(html).replace('<a href="/account" target="_top">我的账户</a>','')
    assert.equal(info,footer(home))
    assert.equal(html.match(/aria-current="page"/g).length,1)
    assert.deepEqual([...nav(html).matchAll(/href="(.*?)"/g)].map(m=>m[1]),['/examples','/help'])
    assert.doesNotMatch(html, /(?:href|action)="\/(?:start|stitch|tickets|redact|excerpt|export|projects|access)"|体验馆|体验票|#tour-/)
    assert.ok(html.includes('href="'+path+'" aria-current="page"'))
    assert.ok(html.includes('href="'+(mode.member?'/account':'/login')+'"'))
    assert.equal(html.includes('href="/signup"'),path==='/help'&&!mode.member)
    assert.equal(html.includes('href="/forgot"'),path==='/help'&&!mode.member)
    assert.equal(html.includes('href="/app"'),mode.member)
    assert.equal(html.includes('<!--SCROLLINK_CONTACT-->'),path==='/help'&&!mode.trial)
    assert.ok(html.includes('id="content" tabindex="-1"'))
    assert.equal(html.match(/aria-label="主导航"/g)?.length,1)
    assert.ok(!html.includes('aria-label="网站导航"'))
    const script=html.split('<script>')[1].split('</script>')[0]
    new Script(script)
    assert.ok(html.includes("'sha256-"+sha(script,'base64')+"'"))
    assert.ok(html.includes("connect-src 'none'"))
    assert.doesNotMatch(html,/<form\b|<script\s|<iframe|\b(?:src|href)="(?:https?:)?\/\/|@@[A-Z_]+@@/)
    assert.doesNotMatch(script,/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|sendBeacon|eval|innerHTML|document\.cookie)\b|clipboard\.read/)
  }
  assert.throws(()=>renderPortal({path:'/other'}),/Unknown public page/)
})

test('proof: unedited 870 × 1160 studio PNGs survive all four builds, in order, with semantic alternatives',()=>{
  const digests=[
    '67c0f1ac28d44f0438b6ce804a061026cf678bf83f5eec837bf5dd73100e0787',
    'e93bd3358d70d6fed60311bc4cee77e77f2844fad7bfdb0971f18f643213218e',
    '08194c3bde72a2b8c3a47ccec4d959d1699c7a4dd3947b9f3d9276c4c5196093'
  ]
  for(const mode of modes){
    const html=renderPortal({path:'/examples',...mode})
    const images=[...html.matchAll(/<img width="870" height="1160" src="data:image\/png;base64,([a-z\d+/=]+)" alt="([^"]+)">/gi)]
    assert.equal(images.length,digests.length)
    const copy=publicCopy(mode).examples.sections
    for(const [i,[,data,alt]] of images.entries()){
      const bytes=Buffer.from(data,'base64')
      assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[870,1160])
      assert.equal(sha(bytes),digests[i])
      assert.equal(alt,copy[i].alt)
      assert.ok(html.includes('aria-controls="'+copy[i].id+'"'))
    }
    assert.equal(html.match(/<button class="zoom-print" type="button" hidden/g).length,3)
    assert.equal(html.match(/<article id="[^"]+" class="proof" aria-labelledby="[^"]+">/g).length,3)
    assert.ok(html.includes('<dialog class="proof-zoom" aria-labelledby="proof-zoom-title">'))
  }
})

test('no-script: each help topic is readable, no dead search, copy or example buttons',()=>{
  for(const path of ['/help','/privacy']){
    const html=renderPortal({path})
    assert.ok(!html.includes('data:image/png;base64,'))
    if(path==='/privacy')continue
    assert.equal(html.match(/<details id="[a-z-]+" data-tags="[^"]+" open>/g).length,publicCopy().help.sections.length-1)
    assert.ok(html.includes('class="help-filter" hidden'))
    assert.match(html,/<button type="button" class="copy-help" [^>]+hidden>/)
    assert.match(html,/<textarea readonly aria-label="问题反馈模板" rows="4">/)
    assert.ok(!html.includes('<textarea name='))
  }
  const css=file('public.css')+file('portal.css')
  assert.ok(css.includes('prefers-reduced-motion:no-preference'))
  assert.ok(css.includes('prefers-reduced-motion:reduce'))
  assert.doesNotMatch(css,/infinite|@import/)
})

function elem(props={}){
  const events={}
  return Object.assign({
    events,open:true,hidden:false,value:'',textContent:'',dataset:{},
    addEventListener(name,handler){events[name]=handler},
    focus(){this.focused=true},scrollIntoView(){this.scrolled=true},
    select(){this.selected=true}
  },props)
}
function harness(hash='',writeText){
  const questions=publicCopy().help.sections.map(s=>elem({
    id:s.id,dataset:{tags:s.keywords.join(' ')},textContent:[s.title,...s.body].join(' '),
    summary:elem(),querySelector(){return this.summary}
  }))
  const contact=questions.pop()
  const input=elem(),clear=elem(),result=elem(),notice=elem(),source=elem({value:'问题反馈模板'})
  const button=elem({dataset:{ok:'已复制，尚未发送。',fail:'请手动复制'}})
  const filter=elem({querySelector(){return input}})
  contact.querySelector=s=>s==='textarea'?source:notice
  const refs={'.help-filter':filter,'.help-clear':clear,'[data-results]':result,'#contact':contact,'.copy-help':button,'.empty-answers':elem()}
  const location={hash},window=elem()
  const document={querySelector:s=>refs[s],querySelectorAll:s=>s==='.answers details'?questions:[]}
  runInNewContext(file('public.js'),{helpTopic,document,location,window,navigator:{clipboard:{writeText}}})
  return {window,location,questions,contact,input,result,source,button,clear,notice,search(text){input.value=text;input.events.input({})}}
}
test('local search handles Chinese IME, multikey normalization, restoring prior expansion and incoming links',()=>{
  const h=harness('#code')
  const shown=()=>h.questions.filter(q=>!q.hidden&&q.open).map(q=>q.id)
  assert.deepEqual(shown(),['code'])
  assert.ok(h.questions.find(q=>q.id==='code').scrolled)
  h.input.value='输入中'
  h.input.events.input({isComposing:true})
  assert.deepEqual(shown(),['code'])
  h.search('ＰＮＧ   拼接')
  assert.deepEqual(shown(),['images'])
  for(const [term,id] of [
    ['ＺｉＰ','download'],['收不到验证码？','code'],['退出登录','profile'],['密码忘了怎么办','login'],
    ['项目密码忘了','projects'],['换手机','projects'],['如何导出？','export'],['遮挡昵称','export'],['下载失败','download']
  ]){
    h.search(term)
    assert.deepEqual(shown(),[id],term)
  }
  h.search('___不存在___')
  assert.deepEqual(shown(),[])
  assert.equal(h.contact.hidden,false)
  assert.match(h.result.textContent,/没有/)
  h.clear.events.click()
  assert.deepEqual(shown(),['code'])
  assert.equal(h.input.focused,true)
  h.search('图片')
  h.location.hash='#projects'
  h.window.events.hashchange()
  assert.ok(shown().includes('projects')&&!h.input.value)
})
test('copy is idle until clicked, never posts, falls back to selecting a local template on denial',async()=>{
  let copied=[]
  const ok=harness('',s=>copied.push(s))
  assert.deepEqual(copied,[])
  await ok.button.events.click()
  assert.deepEqual(copied,[ok.source.value])
  assert.equal(ok.notice.textContent,ok.button.dataset.ok)
  const deny=harness('',async()=>{throw Error('clipboard unavailable')})
  await deny.button.events.click()
  assert.ok(deny.source.focused&&deny.source.selected)
  assert.equal(deny.notice.textContent,deny.button.dataset.fail)
})
test('a single keyboard route list is always available, including without script and on small displays',()=>{
  for(const mode of modes)for(const path of ['/',...routes]){
    const page=path==='/'?buildHome(mode):renderPortal({path,...mode})
    const mast=page.split('<header')[1].split('</header>')[0]
    const hdrLinks=Array.from(mast.matchAll(/<a\b[^>]* href="([^"]+)"/g),m=>m[1])
    const identity=mode.member?(path==='/'?'/account':'/app'):'/login'
    assert.deepEqual(hdrLinks,['/','/examples','/help',identity])
    assert.doesNotMatch(mast,/<details|<button|[\s]hidden[\s>]|tabindex|portal-more|portal-pop|on(?:key|click)/)
    assert.ok(page.includes('href="#content" class="skip-to-main"'))
    assert.match(mast,/aria-label="叠影 Scrollink 首页"/)
    const css=page.split('<style>')[1].split('</style>')[0]
    assert.match(css,/\.site-head \.portal-nav\{display:flex/)
    assert.doesNotMatch(css,/\.(?:portal-nav|sections)\s*\{[^}]*display:\s*none/)
    assert.doesNotMatch(page,/portal-(?:pop|more)/)
    assert.equal(page.match(/aria-current="page"/g)?.length,1,path)
  }
})

test('A fictional sample rail has only a back path and one identity-correct production destination',()=>{
 for(const mode of modes){
  const {html,css,js}=renderDemoBar(mode)
  const links=[...html.matchAll(/href="(.*?)"/g)].map(m=>m[1])
  assert.deepEqual(links,['/',mode.member?'/app':'/login'])
  assert.ok(html.includes('虚构示例')&&css.includes('min-height:44px'))
  assert.equal(js,'')
  assert.doesNotMatch(html,/<form|<input|<script|<nav|体验馆|注册/)
 }
})
test('Each gallery sheet opens its own selection in the editable sample',()=>{
 const home=buildHome()
 assert.match(home,/class="enter wide try-now" href="\/demo"><span>试用一段聊天/)
 for(const path of ['/start','/stitch','/redact','/tickets','/excerpt','/export','/projects','/access']){
   assert.throws(()=>renderPortal({path}),/Unknown public page/)
   assert.equal(home.includes('href="'+path+'"'),false)
 }
 for(const mode of modes){
  const html=renderPortal({path:'/examples',...mode})
  assert.deepEqual([...html.matchAll(/static-edit" href="(.*?)"/g)].map(m=>m[1]),['/demo#cut-10','/demo#cut-20','/demo#cut-40'])
 }
})
