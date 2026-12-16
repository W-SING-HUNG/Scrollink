import {helpResults,publicGuideFor} from '../product/client/help.js'
import {helpTopic} from '../product/client/help-topic.js'
/** Exercise the actual inline public enhancement against questions emitted by the SSR renderer.
 * A lightweight local DOM supplies only the controls used for filtering. Browser interaction
 * and native keyboard/focus are verified separately, not inferred from this adapter.
 */
import test from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const file=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
function element(props={}){
  const events={}
  return {id:'',hidden:false,open:true,events,value:'',dataset:{},textContent:'',
    addEventListener(name,fn){events[name]=fn},
    focus(){this.focused=true},scrollIntoView(){this.scrolled=true},...props}
}
function harness(variant=''){
  const html=file('dist/'+variant+'help.html')
  const src=file('product/web/public.js').trim().replace(/\r\n/g,'\n')
  assert.ok(html.includes(helpTopic.toString().replace(/\r\n?/g,'\n')))
  assert.ok(html.includes(src),'please rebuild the website before testing')
  const doc=Array.from(html.matchAll(/<(details|section) id="([^"]+)"[^>]*data-tags="([^"]*)"[^>]*>([\s\S]*?)<\/\1>/g),([,_,id,tags,body])=>{
    const summary=element()
    return element({id,dataset:{tags},textContent:body.replace(/<[^>]*>/g,' '),summary,
      querySelector(){return summary}})
  })
  const questions=doc.filter(e=>e.id!=='contact'),contact=doc.find(e=>e.id==='contact')
  assert.ok(questions.length>=6&&contact)
  const input=element(),result=element(),clear=element(),copy=element()
  const controls={'.help-filter':element({querySelector(){return input}}),'.help-clear':clear,
    '[data-results]':result,'#contact':contact,'.copy-help':copy,'.empty-answers':element()}
  const location={hash:''},document={querySelector:sel=>controls[sel],
    querySelectorAll:sel=>sel==='.answers details'?questions:[]}
  runInNewContext(src,{helpTopic,location,window:element(),document})
  const search=query=>{
    input.value=query
    input.events.input({})
    assert.equal(location.hash,'')
    return questions.filter(q=>!q.hidden&&q.open).map(q=>q.id)
  }
  return {search,contact,input,questions,result}
}
const cases={
  start:['想先试试','可以不传图片吗','我想先看个例子','不用上传图片能试吗'],
  code:['我收不到验证码','验证码怎么还没收到？','收不到 邮件','验证码过期了','哪里看 ６ 位码'],
  login:['Scrollink 账户怎么登录','密码忘了怎么办','重置密码','忘记登录密码','为什么登不上去','我的登录过期了'],
  profile:['退出登录','怎样注销账号？','账号注销','删除我的账户资料','怎么修改密码','其它设备退出','改登录密码','如何切换账号'],
  projects:['我的项目','.scrollink','打开 .scrollink 文件','云同步','为什么找不到之前的项目','换手机怎么办','项目密码忘了怎么办','忘记项目密码','找不到项目','我的项目怎么恢复'],
  images:['手动拼接','接缝有重复','ＰＮＧ   拼接','ＨＥＩＣ','上传不了图片','图太小','看不清','放大','全图','一张最多多少 MB'],
  export:['如何导出','遮挡昵称','怎么只导出其中一段','怎么打码头像'],
  download:['下载失败','导出失败','导出好了在哪里找','文件下载不了','导出ＰＤＦ','ＺＩＰ','相册','长图打不开','文件在哪','在哪下载','下载本张','图太长','图片太长']
}
for(const variant of ['','member-','trial-','trial-member-']){
  test('natural questions reach the intended help topic · '+(variant||'guest'),()=>{
    const h=harness(variant),misses=[]
    for(const [id,queries] of Object.entries(cases))for(const query of queries){
      const found=h.search(query)
      if(found.length!==1||found[0]!==id)misses.push(query+' ≠ '+id+' ('+found.join(',')+')')
    }
    assert.deepEqual(misses,[])
    assert.deepEqual(h.search('冰箱里的苹果'),[])
    assert.deepEqual(h.search('怎么联系客服'),[])
    assert.ok(!h.contact.hidden)
    assert.match(h.result.textContent,/联系|反馈/)
    h.input.events.keydown({key:'Enter',preventDefault(){}})
    assert.ok(h.contact.focused)
    assert.deepEqual(h.search(''),['start'])
  })
}

test('the editor suggests an existing help section, never carries a private query into the link',()=>{
  assert.equal(helpResults('手动拼接')[0],1)
  for(const name of ['help','member-help','trial-help','trial-member-help']){
    const page=file('dist/'+name+'.html')
    for(const [key,words]of Object.entries({...cases,contact:['反馈','联系管理员','联系客服']}))for(const word of words){
      const guide=publicGuideFor(word)
      assert.equal(guide.href,'/help#'+key,word)
      assert.ok(page.includes('id="'+key+'"'),guide.href+' must exist')
    }
  }
  assert.equal(publicGuideFor('不想分享的聊天内容').href,'/help')
})


// Distinguish project editing, account management, sign-in and password reset.
test('interruption, mail, recovery and contact are different actions',()=>{
  const h=harness()
  const additional={
    profile:['要如何更换邮箱','邮箱怎么更换','想换个账号','在哪里登出','怎样取消账号','退出登录失败','邮箱能改吗','变更邮箱','换邮箱','我想改邮箱'],
    projects:['手机能看原来项目吗','新电脑还能接着做吗','清掉浏览器后项目没有了','会自动保存吗','忘记工程文件口令','忘了项目的密码','项目的密码','忘了项目口令'],
    images:['导不进来','什么图片格式','最多能上传多少张','如何阅读完整的图','隐私说明','截图会发到哪里','数据处理'],
    download:['导出后还需要保存吗'],
    code:['验证邮件怎么没来','密码恢复邮件没有来','邮件进了垃圾箱','有邀请但收不到验证码','无法收到邮箱验证的邮件'],
    login:['工作台锁了怎么办','我注册到一半退出了','还没收到邀请','我未受邀请能注册吗'],
    contact:['人工服务','怎样找技术人员','我想反馈一点意见']
  }
  const unmatched=[]
  for(const [topic,phrases] of Object.entries(additional))for(const phrase of phrases){
    if(helpTopic(phrase)!==topic)unmatched.push(phrase)
    if(topic==='contact')assert.ok(h.contact&&!h.contact.hidden)
    else if(h.search(phrase)[0]!==topic&&!unmatched.includes(phrase))unmatched.push(phrase)
  }
  assert.deepEqual(unmatched,[])
})

// A login can be valid while the browser's local library is empty. The
// recovery answer must point to storage, not to a password-reset screen.
test('a returning user asking about missing work gets local-library guidance',()=>{
  for(const text of ['登录后没有项目','我登录了怎么没有项目','登录后没看到我的项目','上次的作品不见了','找不到保存过的作品','换了账号，项目列表是空的']){
    assert.equal(helpTopic(text),'projects',text)
    assert.equal(publicGuideFor(text).href,'/help#projects')
  }
  for(const text of ['我想登录','注册完登录','我进不去登录页'])assert.equal(helpTopic(text),'login')
  assert.equal(helpTopic('退出会删除项目吗'),'profile')
})

test('sign-in, usable examples, local files and actual downloadable results stay distinct',()=>{
  const terms={
    start:['收费吗','如何取消订阅','退订','邀请注册要多少钱','工作台月费是多少','充值','需要付费吗','退款','试用一段聊天','编辑这张','周末摄影社','试用要登录吗','没登录能导出吗','下载示例需要注册吗','试用不登录可以下载吗','不用自己的截图能试试吗','我想用自己的图','换成我的聊天记录','案例和试用有什么区别'],
    projects:['清理浏览器后项目还在吗','清空缓存项目去哪了','如何删除本机项目','怎么移除项目','怎么清理网站数据','删掉保存在浏览器的项目'],
    login:['如何申请邀请','没有收到邀请','邀请码在哪','怎么进入工作台','工作台入口','重设登录密码'],
    code:['收不到验证码','试用邮箱怎么收验证码'],
    profile:['怎么更换邮箱','退出会删除项目吗','申请删除账户资料','浏览器退出后文件还在吗'],
    images:['聊天截图会上传到哪里'],
    export:['票据怎么打码','电影票怎么遮','露天放映票','怎样把票号遮起来','成都干饭小队'],
    download:['试用下载失败','示例能导出 PDF 吗','样稿的 ZIP 在哪里','试用为什么没有下载','示例怎么分张','找不到案例导出的图']
  }
  for(const variant of ['','member-','trial-','trial-member-']){
    const h=harness(variant)
    for(const [id,queries] of Object.entries(terms))for(const q of queries)
      assert.deepEqual(h.search(q),[id],variant+q)
    assert.deepEqual(h.search('联系测试管理员'),[])
    assert.match(h.result.textContent,/联系方式/)
    const answer=id=>h.questions.find(x=>x.id===id).textContent
    assert.match(answer('start'),/免登录.*虚构截图.*选段.*导出.*下载.*试用一段聊天.*新建项目.*自己的截图/s)
    assert.match(answer('login'),variant.startsWith('trial-')?/@example.invalid/:/独立.*受邀邮箱/)
    assert.match(answer('export'),/姓名.*票号.*二维码.*数字入场码.*露天放映票/)
    assert.match(answer('download'),/一段.*PNG.*多段.*ZIP.*PDF/)
    assert.match(answer('projects'),/当前浏览器.*无法撤销.*已下载的文件仍保留/s)
    assert.equal(h.contact.hidden,false)
    assert.doesNotMatch(answer('start'),/付费|订阅|收费|购买|退款/)
    for(const text of ['怎么取消订阅','使用需要付费吗','如何退款']){
      assert.deepEqual(h.search(text),['start'])
      assert.equal(h.result.textContent,'当前版本未开通付费或订阅服务。')
      h.input.events.keydown({key:'Enter',preventDefault(){}})
      assert.ok(!h.questions.find(x=>x.id==='start').summary.focused,'keep the contextual pricing answer in view')
    }
    h.search('如何试用')
    assert.doesNotMatch(h.result.textContent,/付费|订阅/)
  }
})


// No browser APIs are emulated for layout here. Feed in known geometries and
// assert that search never jumps a narrow viewport, reveals a clipped heading
// in a pinned desktop index, and highlights only existing answer text.
test('guide marker follows real matches and is reversible for IME, keyboard and plain-text browsers',()=>{
  const source=file('product/web/guide-feedback.js')
  for(const supported of [true,false]){
    const scrolls=[],styles=new Map(),frames=new Map()
    const raf=fn=>{const id=frames.size+1;frames.set(id,fn);return id}
    const draw=()=>{const batch=[...frames.values()];frames.clear();batch.forEach(f=>f())}
    const node={nodeType:3}
    const htmlText='项目密码无法找回。重设登录密码也不能解锁项目。'
    const content={textContent:htmlText,childNodes:[node],firstChild:node}
    let left=490
    const row=element({
      getBoundingClientRect(){return {top:-168,left}},
      querySelectorAll(){return [content]},
      toggleAttribute(_,value){this.marked=value}
    })
    const contact=element({toggleAttribute(_,flag){this.marked=flag},querySelectorAll:()=>[]})
    const input=element({getBoundingClientRect:()=>({right:360})})
    const clear=element(),message=element(),empty=element({hidden:true})
    const props={'.help-search input':input,'.help-clear':clear,'[data-results]':message,
      '.empty-answers':empty,'.help-contact':contact}
    const root={querySelector:s=>props[s],querySelectorAll:s=>s==='.answers details'?[row]:[]}
    class TestHighlight{constructor(...ranges){this.ranges=ranges}}
    const document={
      activeElement:input,
      querySelector:s=>s==='.reference'?root:null,
      createRange:()=>({
        setStart(n,c){assert.equal(n,node);this.start=c},
        setEnd(n,c){assert.equal(n,node);this.literal=htmlText.slice(this.start,c)}
      })
    }
    const window=element({scrollBy:arg=>scrolls.push(arg.top)})
    runInNewContext(source,{document,window,requestAnimationFrame:raf,
      ...(supported?{CSS:{highlights:styles},Highlight:TestHighlight}:{})})
    draw()
    assert.equal(row.marked,false)
    input.value='项目密码'
    message.textContent='找到 1 条解答'
    input.events.input({isComposing:true});draw()
    assert.equal(row.marked,false)
    input.events.compositionend({});draw()
    assert.equal(row.marked,true)
    assert.deepEqual(scrolls,[-184])
    if(supported)assert.equal(styles.get('sl-guide-hit').ranges[0].literal,'项目密码')
    left=24
    input.value='项目密码怎么找回？'
    input.events.input({});draw()
    assert.equal(row.marked,true)
    assert.deepEqual(scrolls,[-184],'a narrow viewport must stay put')
    if(supported)assert.equal(styles.get('sl-guide-hit').ranges[0].literal,'项目密码')
    input.value='和正文不同的说法'
    input.events.input({});draw()
    assert.ok(row.marked&&!styles.size,'semantic hint does not fabricate literal matches')
    row.hidden=true
    message.textContent='可查看下方的联系方式'
    document.activeElement=null
    input.events.input({});draw()
    assert.ok(!row.marked&&contact.marked)
    input.value='';message.textContent=''
    clear.events.click();draw()
    assert.equal(contact.marked,false)
    assert.equal(styles.size,0)
    assert.equal(content.textContent,htmlText)
  }
})

test('native privacy links drive one index mark; a resize is not another navigation',()=>{
  const source=file('product/web/guide-feedback.js')
  const list=[0,1,2,3]
  let selected=1,update
  const tabs=list.map(i=>({getAttribute:()=>i===selected?'location':null,
    offsetTop:i*46,offsetLeft:0,offsetWidth:210,offsetHeight:44}))
  const parts=list.map(()=>({toggleAttribute(_,value){this.marked=value}}))
  const css=new Map(),window=element()
  const index={style:{setProperty:(k,v)=>css.set(k,v)},querySelectorAll:()=>tabs,setAttribute(){}}
  const main={querySelector:s=>s==='.privacy-index'?index:null,querySelectorAll:()=>parts}
  class Observe{constructor(fn){update=fn}observe(){}}
  const frames=[]
  const draw=()=>{const pending=frames.splice(0);pending.forEach(fn=>fn())}
  runInNewContext(source,{window,document:{querySelector:()=>main},
    requestAnimationFrame:fn=>frames.push(fn),MutationObserver:Observe})
  draw()
  assert.equal(css.get('--guide-y'),'46px')
  selected=3;update();update()
  assert.equal(frames.length,1)
  draw()
  assert.deepEqual(parts.map(p=>p.marked),[false,false,false,true])
  tabs[3].offsetTop=48;tabs[3].offsetLeft=171;tabs[3].offsetWidth=165
  window.events.resize();draw()
  assert.deepEqual([...css.values()],['171px','48px','165px','44px'])
  const style=file('product/web/guide-feedback.css')
  assert.match(style,/@media\(prefers-reduced-motion:no-preference\) and \(forced-colors:none\)/)
  assert.doesNotMatch(source,/\b(?:fetch|localStorage|sessionStorage|sendBeacon|innerHTML|outerHTML|replaceChildren|insertAdjacentHTML|eval)\b/)
})

// Fictional search examples cover related intents across all four help variants.
test('account, trial, billing, disclosure and carry-over language stay task-specific',()=>{
  const phrases={
   start:['体验功能要收费吗','试用后会自动续费吗','样例可以免费下载吗','能直接用自己的图吗','能用自己的照片吗','怎么换成自己的截图','导出需要账号吗','可以免注册使用吗','不注册可以下载吗','必须登录后才可以试用吗','试用能用我的图吗','如何试用','免费用多久','我想试用一下','在哪里开始','案例怎么编辑','我能先试用看看吗','没有账号能试用吗'],
   login:['账号在哪注册','登录失败怎么处理','账号找回','密码忘记了','我要重置密码','没有受邀怎么注册','收不到邀请怎么办','如何登录工作台','支持第三方账号登录吗','不使用其他账号怎么登录','换了手机还能登录吗'],
   download:['试用后怎么保存图片','试用如何下载','为什么只出了一张图','没下载怎么找文件','点了导出没反应','选了两张为什么只出一个 ZIP','可以直接分享给朋友吗','试用导出不了','有没有下载按钮','怎么分享成品','如何发给同学'],
   projects:['前天的图去哪了','换机后我的图呢','导出后还能继续编辑吗','在手机上可以继续吗','项目是不是会同步到电脑','重设密码后项目还在吗','怎么带走项目','我的项目在哪儿','换了浏览器还能恢复吗','清理旧设备前怎么做','忘记项目密码能补发吗'],
   profile:['怎么把账号注销','我想换绑定邮箱','上次用的账号登出安全吗','退出登录后文件还在吗'],
   export:['怎么遮票码','电影票怎么遮','二维码怎么隐藏','遮住我的姓名','关掉匿名','换个代号','我想编辑票据','怎么查漏','有没有一键打码','聊天怎么选段','能自动识别头像吗'],
   images:['怎么换一批图','截图上传给谁','可以处理 HEIC 吗','拼接失败怎么办','怎么调两张截图接缝','怎么手动对齐','一张截图能匿名吗']
  }
  const list=Object.values(phrases).flat()
  assert.equal(list.length,73)
  assert.equal(new Set(list).size,list.length)
  for(const variant of ['','member-','trial-','trial-member-']){
    const h=harness(variant)
    for(const [id,batch] of Object.entries(phrases))for(const q of batch){
      assert.deepEqual(h.search(q),[id],variant+q)
    }
  }
})

test('project-open diagnostics do not route to downloads or account sign-in',()=>{
  const distinctions={
    projects:['项目打不开','项目打开失败','项目无法打开','打不开项目','我的项目点不开','项目怎么打不开','项目都打不开了','已保存的项目打开不了','登录后项目打不开','项目文件也无法打开','下载的 .scrollink 打不开','.scrollink 打不开','打不开 .SCROLLINK'],
    download:['长图打不开','长图无法打开','长图打开失败','长图打开不了','项目里的长图打不开','项目导出的长图打不开','项目里那张长图无法打开','导出的 PDF 打不开'],
    login:['登录页面打不开','账号登录失败','网页登录失败','Scrollink 网页登录失败','打不开账号登录页','项目打开时无法登录'],
    code:['项目打不开，还没收到验证码']
  }
  for(const variant of ['','member-','trial-','trial-member-']){
    const h=harness(variant)
    for(const text of ['Scrollink 打不开','叠影网站无法打开']){
      assert.deepEqual(h.search(text),[],variant+' site, not a project archive')
      assert.match(h.result.textContent,/联系方式/)
      assert.equal(publicGuideFor(text).href,'/help#contact',text)
    }
    for(const [id,queries] of Object.entries(distinctions))for(const text of queries){
      assert.deepEqual(h.search(text),[id],variant+text)
      assert.equal(publicGuideFor(text).href,'/help#'+id,'workbench: '+text)
    }
    assert.deepEqual(h.search('项目打不开'),['projects'])
    const answer=h.questions.find(q=>q.id==='projects')
    assert.equal(h.result.textContent,'找到 1 条解答')
    h.input.events.keydown({key:'Enter',preventDefault(){}})
    assert.ok(answer.summary.focused&&answer.summary.scrolled,'Enter leads to the actual answer')
    h.input.events.keydown({key:'Escape',preventDefault(){}})
    assert.equal(h.input.value,'')
    assert.ok(h.questions.every(q=>!q.hidden),'Escape restores the full help list')
  }
  const library=helpResults('打开项目文件')
  assert.equal(library.length,1)
  for(const text of ['项目打不开','项目打开失败','项目无法打开'])assert.deepEqual(helpResults(text),library,text)
  assert.equal(helpTopic('打开设置失败'),'')
  assert.equal(helpTopic('新建项目打不开'),'')
  assert.equal(helpTopic('Scrollink 打不开'),'contact')
})
