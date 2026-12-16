import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { renderAccount, renderProblem } from './account.mjs'

// Standalone renderer and browser enhancement contract. No network,
// persistent storage, personal data, real credentials or delivery.
const source = readFileSync(new URL('./account-ui.js', import.meta.url), 'utf8')
const who = 'study+three@example.invalid'
const fixture = { email:who, csrf:'fixture-only', name:'示例账户' }
const view = (step, state={}) => renderAccount({ ...fixture, step, ...state })
const forms = html => Array.from(html.matchAll(/<form method="post" action="\/auth\/([a-z]+)"[^>]*>([\s\S]*?)<\/form>/g), m => [m[1], m[2]])
function form(step, op, state) {
  const result = forms(view(step,state)).find(([x]) => x === op)
  assert.ok(result, step + ' requires POST ' + op)
  return result[1]
}
const states = {
  login:['identify'], signup:['identify'], password:['login','toforgot'], create:['signup'],
  verify:['verify','resend','toforgot'], forgot:['forgot'], reset:['reset','resend'],
  changed:[], account:['others'], change:['change'], logout:['logout']
}
const input = (html, field) => {
  const result = Array.from(html.matchAll(/<input\b[^>]*>/g), m => m[0]).find(item => item.includes('name="' + field + '"'))
  assert.ok(result, 'expected input named ' + field)
  return result
}

test('all account steps form a self-contained, usable no-script document', () => {
  const destinations=new Set([
    '/','/app','/login','/signup','/forgot','/account','/account/change','/logout',
    '/account-ui.js','/help#login','/help#code','/help#profile','/help#contact','/privacy#account'
  ])
  for (const [step,ops] of Object.entries(states)) {
    const html = view(step), items = forms(html)
    assert.deepEqual(items.map(([x]) => x), ops, step)
    assert.equal(html.match(/<form\b/g)?.length ?? 0, items.length)
    assert.equal(html.match(/<h1\b/g)?.length, 1)
    assert.equal(html.match(/<main>/g)?.length, 1)
    assert.ok(html.includes('name="referrer" content="same-origin"'))
    assert.equal(html.match(/<script\b/g)?.length, 1)
    assert.ok(html.includes('<script src="/account-ui.js" defer></script>'))
    for (const [,url] of html.matchAll(/\s(?:href|src|xlink:href|formaction)="([^"]+)"/g)) {
      assert.ok(destinations.has(url)||/^data:image\/svg\+xml;base64,[a-z0-9+/=]+$/i.test(url),step+' must use local account destinations')
    }
    const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), m => m[1])
    assert.equal(ids.length,new Set(ids).size,step + ' has duplicate ids')
    for (const [,tokens] of html.matchAll(/\s(?:aria-describedby|aria-controls|aria-labelledby|for|form)="([^"]+)"/g)) {
      for (const token of tokens.split(' ')) assert.ok(ids.includes(token),step + ': missing id ' + token)
    }
    for (const [,url] of html.matchAll(/\b(?:href|src|action)="([^"]+)"/g)) {
      assert.ok(/^(?:\/[a-z/-]*|\/help#(?:login|code|profile|contact)|\/privacy#account|\/account-ui\.js|data:image\/svg\+xml;base64,[a-zA-Z0-9+/=]+)$/.test(url),step)
    }
    for (const [op,body] of items) {
      assert.match(input(body,'csrf'),/type="hidden" name="csrf" value="fixture-only"/)
      assert.ok(body.includes('type="submit"') || html.includes('form="'+op+'"'))
      assert.doesNotMatch(body, /<script|on(?:click|submit|change)=/i)
    }
  }
})

test('email first; login and signup are distinct explicit actions', () => {
  for (const step of ['login','signup']) {
    const html=view(step), body=form(step,'identify')
    assert.match(input(body,'email'), /type="email".*autocomplete="username".*inputmode="email".*required/)
    assert.ok(body.includes('name="flow" value="'+step+'"'))
    assert.equal(body.match(/<input(?! type="hidden")/g)?.length,1)
    assert.ok(html.includes(step==='login'? 'href="/signup">受邀注册':'href="/login">登录'))
    assert.doesNotMatch(html, /type="password"/)
  }
})

test('password manager hints and keep-signed-in option track server state exactly', () => {
  for (const [step,op,field,purpose] of [
    ['password','login','password','current-password'],
    ['create','signup','password','new-password'],
    ['reset','reset','newPassword','new-password'],
    ['change','change','newPassword','new-password'],
    ['change','change','currentPassword','current-password'],
    ['account','others','currentPassword','current-password']
  ]) {
    const body=form(step,op), control=input(body,field)
    assert.match(body, /type="email" [^>]*autocomplete="username"[^>]*aria-label="账户邮箱"/)
    assert.ok(body.includes('value="'+who+'"'))
    assert.ok(control.includes('autocomplete="'+purpose+'"'))
    assert.ok(control.includes('type="password"'))
    assert.ok(!control.includes(' value='))
    assert.equal(control.includes('data-new-password'),purpose==='new-password')
    assert.ok(!control.includes('minlength'))
    assert.ok(control.includes('maxlength="256"'))
    assert.ok(body.includes('class="reveal"') && body.includes(' hidden>显示</button>'))
    if (['password','create'].includes(step)) {
      assert.ok(!input(body,'remember').includes(' checked'))
      assert.match(input(form(step,op,{remember:true}),'remember'),/value="yes" checked/)
    }
  }
})

test('forgot password never submits the credential or requires password validation', () => {
  assert.match(form('password','login'),/type="submit" form="toforgot"/)
  for (const step of ['password','verify']) {
    const html=view(step), body=form(step,'toforgot')
    assert.match(html,/忘记密码？/)
    assert.deepEqual(Array.from(body.matchAll(/name="([^"]+)"/g),m=>m[1]),['csrf','email'])
    assert.ok(body.includes('value="'+who+'"'))
  }
  assert.ok(view('forgot').includes('href="/login">返回登录'))
  assert.match(input(form('forgot','forgot'),'email'),/type="email"/)
})

test('email verification and recovery have one pasteable code box and a no-JS resend route', () => {
  for (const step of ['verify','reset']) {
    const html=view(step,{resendIn:59.2}), body=form(step,step)
    assert.equal((html.match(/name="code"/g) || []).length,1)
    assert.match(input(body,'code'),/type="text" inputmode="numeric" autocomplete="one-time-code"/)
    assert.ok(input(body,'code').includes('pattern="[0-9]{6}"'))
    assert.match(form(step,'resend',{resendIn:59.2}),/data-resend="60"[^>]*>重新发送验证码/)
    assert.match(form(step,'resend',{resendIn:-12}),/data-resend="0"/)
    assert.ok(form(step,'resend').includes('name="flow" value="'+step+'"'))
    assert.ok(!form(step,'resend').includes('disabled'))
    assert.ok(html.includes('href="/login"'))
    assert.ok(html.includes('aria-label="更换邮箱"'))
  }
  for (const op of ['verify','resend']) {
    assert.ok(form('verify',op,{remember:true}).includes('name="remember" value="yes"'))
    assert.ok(!form('verify',op).includes('name="remember"'))
  }
})

test('server feedback is visible, text-only, and associated with the exact input', () => {
  for (const [step,key] of [['login','email'],['password','password'],['create','password'],
    ['verify','code'],['reset','newPassword'],['account','currentPassword'],['change','currentPassword']]) {
    const html=view(step,{error:'示例提示 <6> & "文本"',errorField:key,message:'未生效的提示'})
    assert.match(html,/role="alert" tabindex="-1" id="error" autofocus/)
    assert.match(html,/示例提示 &lt;6&gt; &amp; &quot;文本&quot;/)
    assert.ok(!html.includes('未生效的提示'))
    assert.match(input(html,key),/aria-invalid="true" aria-describedby="(?:\S+ )?error"/)
    assert.equal((html.match(/aria-invalid="true"/g)||[]).length,1)
    if (step==='account') assert.ok(html.includes('<details open>'))
  }
  const html=view('account',{name:'A & B <示例>',message:'操作完成',code:'DUMMY_CODE',password:'DUMMY_PASSWORD'})
  assert.ok(html.includes('A &amp; B &lt;示例&gt;'))
  assert.match(html,/role="status">操作完成/)
  assert.ok(!html.includes('DUMMY_'))
  assert.ok(!view('account',{error:'请稍后再试。'}).includes('<details open>'))
  assert.ok(view('verify',{message:'若该邮箱可用，你会收到验证邮件。'}).includes('当前浏览器验证'))
})

test('account actions and shared-device boundaries are explicit; no GET commits', () => {
  const html=view('account')
  for (const path of ['/app','/account/change','/logout','/']) assert.ok(html.includes('href="'+path+'"'))
  assert.ok(html.includes('退出其他设备') && html.includes('退出登录'))
  assert.ok(html.includes('项目仅保存在当前浏览器'))
  assert.match(view('logout'),/未保存的编辑.*原标签页保存/)
  assert.match(view('change'),/所有设备都需要重新登录/)
  assert.match(view('changed'),/请用新密码重新登录/)
  for (const step of Object.keys(states)) assert.equal(view(step).includes('data-lock-workspace'),step==='changed')
  assert.ok(view('login',{lockWorkspace:true}).includes('data-lock-workspace'))
  assert.ok(!view('login',{lockWorkspace:true}).includes(who))
  assert.ok(!view('login',{lockWorkspace:true,error:'退出尚未完成'}).includes('data-lock-workspace'))
  for (const step of ['logout','account','reset','change']) assert.ok(!view(step,{lockWorkspace:true}).includes('data-lock-workspace'))
})

class Control extends EventTarget {
  constructor(props={}) { super(); this.attrs=new Map(); this.dataset={}; Object.assign(this,props) }
  setAttribute(k,v) { this.attrs.set(k,v) }
  removeAttribute(k) { this.attrs.delete(k) }
  hasAttribute(k) { return this.attrs.has(k) }
  getAttribute(k) { return this.attrs.get(k) }
  fire(type,extra={}) {
    const e=Object.assign(new Event(type,{cancelable:true}),extra)
    this.dispatchEvent(e); return e
  }
}
function simulate({lock=false, available=true, seconds=60, trial=false, online=true}={}) {
  const channelEvents=[], timers=new Map()
  const navigator={onLine:online}
  const connection=new Control({hidden:true})
  const progress=new Control({textContent:''})
  const sample=new Control({hidden:true,dataset:{example:'demo@example.invalid'}})
  const email=new Control({value:'',focus(){this.focused=true}})
  const fresh=new Control({value:'',validationMessage:'',setCustomValidity(v){this.validationMessage=v}})
  let clock=200, n=0
  const password=new Control({type:'password'})
  const toggle=new Control({hidden:true,dataset:{field:'登录密码'}})
  toggle.setAttribute('aria-controls','current-password')
  const code=new Control({value:''})
  const submit=new Control({type:'submit',textContent:'登录',dataset:{pending:'正在登录…'}})
  const login=new Control({elements:[password,submit]})
  const again=new Control({type:'submit',textContent:'重新发送验证码',dataset:{resend:String(seconds)}})
  const resend=new Control({elements:[again]})
  submit.form=login; again.form=resend
  const notice=new Control(), window=new Control(), document=new Control({body:new Control()})
  if (trial) document.body.setAttribute('data-trial','')
  if (lock) document.body.setAttribute('data-lock-workspace','')
  document.getElementById=id=>({'current-password':password,code,connection,email,'action-status':progress,'fill-example':sample})[id]
  document.querySelectorAll=q=>({'button.reveal':[toggle],'form':[login,resend],'input[data-new-password]':[fresh]})[q]||[]
  document.querySelector=q=>({'[data-resend]':again,'[data-ready]':notice})[q]
  class Channel {
    constructor(label) { channelEvents.push(label) }
    postMessage(text) { channelEvents.push(text) }
    close() { channelEvents.push('closed') }
  }
  const env={window,document,navigator,Event,Date:{now:()=>clock},
    setTimeout(fn,delay){timers.set(++n,{fn,until:clock+delay});return n},
    clearTimeout(id){timers.delete(id)}}
  if(available) env.BroadcastChannel=Channel
  runInNewContext(source,env,{timeout:2000})
  function tick(ms) {
    clock+=ms
    for (const [id,t] of Array.from(timers)) if (t.until<=clock && timers.delete(id)) t.fn()
  }
  return {window,document,navigator,connection,progress,email,sample,fresh,channelEvents,tick,password,toggle,code,login,submit,again,resend,notice}
}

test('password reveal is opt-in and hidden again on tab/application switch', () => {
  const {toggle,password,document,window}=simulate()
  assert.equal(toggle.hidden,false)
  assert.equal(password.type,'password')
  toggle.fire('click')
  assert.equal(password.type,'text'); assert.equal(toggle.getAttribute('aria-label'),'隐藏登录密码')
  document.hidden=true; document.fire('visibilitychange')
  assert.equal(password.type,'password'); assert.equal(toggle.getAttribute('aria-label'),'显示登录密码')
  toggle.fire('click'); window.fire('pagehide'); assert.equal(password.type,'password')
})

test('OTP formatting accepts grouped input and leading zeroes without guessing or truncation', () => {
  const {code}=simulate()
  for(const [text,expected] of [
    ['０１２ ３４５','012345'],['013-234','013234'],['013\u200b234','013234'],
    ['０１２ ３４５６','0123456'],['ABC-123','ABC-123'],['000001','000001']
  ]) { code.value=text; code.fire('input'); assert.equal(code.value,expected) }
  code.value='０４'; code.fire('input',{isComposing:true}); assert.equal(code.value,'０４')
  code.fire('compositionend'); assert.equal(code.value,'04')
})

test('resend cooldown follows elapsed time even after a background tab pause', () => {
  const {again,tick,notice}=simulate()
  assert.equal(again.disabled,true); assert.equal(again.textContent,'60 秒后可重新发送')
  tick(59000); assert.equal(again.textContent,'1 秒后可重新发送')
  tick(1000); assert.equal(again.disabled,false); assert.equal(again.textContent,'重新发送验证码')
  assert.equal(notice.textContent,'现在可以重新发送验证码。')
  const immediate=simulate({seconds:0})
  assert.equal(immediate.again.disabled,false)
})

test('a pending submit prevents duplicates; return navigation and timeout restore controls', () => {
  const {submit,login,window,tick,resend,again,toggle,password}=simulate({seconds:0})
  toggle.fire('click')
  assert.equal(password.type,'text')
  assert.equal(login.fire('submit',{submitter:submit}).defaultPrevented,false)
  assert.equal(login.getAttribute('aria-busy'),'true')
  assert.equal(password.type,'password')
  assert.equal(submit.disabled,true); assert.equal(submit.textContent,'正在登录…')
  assert.equal(resend.fire('submit',{submitter:again}).defaultPrevented,true)
  window.fire('pageshow')
  assert.equal(submit.disabled,false); assert.equal(submit.textContent,'登录')
  assert.equal(login.hasAttribute('data-busy'),false)
  assert.equal(login.fire('submit').defaultPrevented,false)
  assert.equal(submit.disabled,true); tick(20000)
  assert.equal(submit.disabled,false)
})

test('a confirmed account transition sends just the app-wide lock signal; optional channel', () => {
  assert.deepEqual(simulate().channelEvents,[])
  assert.deepEqual(simulate({lock:true}).channelEvents,['scrollink:workspace-lock:v1','lock','closed'])
  const silent=simulate({lock:true,available:false})
  assert.deepEqual(silent.channelEvents,[])
  assert.equal(silent.toggle.hidden,false)
})


test('local trial and invited account screens do not interchange delivery instructions', () => {
  for (const [step,ops] of Object.entries(states)) {
    const trial=view(step,{trial:true}), live=view(step)
    assert.deepEqual(forms(trial).map(([op])=>op),ops)
    assert.ok(trial.includes('data-trial') && trial.includes('本机测试'))
    assert.ok(!live.includes(' data-trial') && !live.includes('启动窗口'))
    assert.ok(!trial.includes('垃圾邮件') && !trial.includes('受邀邮箱'))
    assert.ok(!live.includes('demo@example.invalid'))
    if (['login','signup','forgot'].includes(step)) {
      assert.ok(trial.includes('id="fill-example"') && trial.includes('demo@example.invalid'))
      assert.ok(!live.includes('id="fill-example"'))
      assert.match(input(trial,'email'),/aria-describedby="email-rule"/)
    }
    if (['reset','verify'].includes(step)) {
      assert.match(trial,/输入 <kbd>M<\/kbd> 后按回车/)
      assert.ok(!trial.includes('邮件里的验证码'))
      assert.ok(live.includes('垃圾邮件') && live.includes('最新'))
      assert.ok(!live.includes('已收到重发请求'))
      assert.ok(view(step,{resent:true}).includes('已收到重发请求'))
      assert.ok(view(step,{resent:true,trial:true}).includes('已收到重发请求'))
      assert.ok(!view(step,{resent:true}).includes('已发送至'))
      assert.ok(view(step,{message:'请求处理中'}).includes('class="notice waiting"'))
    }
  }
  assert.match(view('signup'),/受邀邮箱/)
  assert.match(view('verify'),/用原邮箱和密码继续验证/)
})

test('login, local projects and idle expiry are three separate concepts', () => {
  for (const step of Object.keys(states)) {
    const html=view(step)
    assert.ok(html.includes('最长 24 小时') && html.includes('最长 7 天'))
    assert.ok(html.includes('60 分钟没有操作') && html.includes('重新登录'))
    assert.ok(html.includes('登录密码与项目密码相互独立。项目密码无法找回'))
    assert.ok(html.includes('截图在当前浏览器中处理'))
    assert.ok(!html.includes('实时同步'))
  }
  assert.ok(view('account').includes('下载加密项目文件'))
})

test('standalone error pages never claim success or repeat a POST', () => {
  for (const trial of [false,true]) for (const status of [400,403,404,405,413,415,421,429,503]) {
    const html=renderProblem({status,trial})
    assert.equal(/<body [^>]*data-trial\b/.test(html),trial)
    assert.equal(html.includes('class="issue-number">'+status+'<'),true)
    assert.equal(html.match(/<h1\b/g)?.length,1)
    assert.ok(!html.includes('<form') && !html.includes('<input'))
    assert.ok(!html.includes('data-lock-workspace'))
    assert.ok(html.includes('href="/">返回官网'))
    assert.ok(!html.includes('已登录') && !html.includes('已发送'))
  }
  assert.ok(renderProblem().includes('账户服务暂时不可用'))
})

test('sample buttons are local-only, explicit, editable and never auto-submit', () => {
  const local=simulate({trial:true,online:false})
  assert.equal(local.sample.hidden,false)
  assert.equal(local.email.value,'')
  local.sample.fire('click')
  assert.equal(local.email.value,local.sample.dataset.example)
  assert.equal(local.email.focused,true)
  assert.ok(!local.login.hasAttribute('data-busy'))
  assert.equal(local.connection.hidden,true)
  const normal=simulate()
  assert.equal(normal.sample.hidden,true)
  normal.sample.fire('click')
  assert.equal(normal.email.value,'')
})

test('connection warnings are advisory and a stalled action is not reported as complete', () => {
  const {window,navigator,connection,progress,submit,login,tick,channelEvents}=simulate({online:false})
  assert.match(connection.textContent,/离线状态/)
  assert.equal(connection.hidden,false)
  navigator.onLine=true; window.fire('online')
  assert.equal(connection.hidden,true)
  login.fire('submit',{submitter:submit})
  assert.equal(progress.textContent,'正在登录…')
  tick(20000)
  assert.equal(progress.textContent,'')
  assert.equal(connection.hidden,false)
  assert.ok(connection.textContent.includes('等待响应超时'))
  assert.equal(submit.disabled,false)
  assert.deepEqual(channelEvents,[])
  login.fire('submit',{submitter:submit})
  assert.equal(connection.hidden,true)
  navigator.onLine=false; window.fire('offline')
  assert.equal(connection.hidden,false)
})

test('new-password feedback counts NFC code points, including composed and non-BMP text', () => {
  const {fresh}=simulate()
  const check=(s,valid)=>{
    fresh.value=s;fresh.fire('input')
    assert.equal(fresh.validationMessage==='',valid)
    assert.equal(fresh.value===s,true)
  }
  check('',true)
  check('e\u0301'.repeat(14),false)
  check('e\u0301'.repeat(15),true)
  check('🌒'.repeat(14),false)
  check('🌒'.repeat(15),true)
  check('🌒'.repeat(128),true)
  check('x'.repeat(129),false)
  fresh.value='a'.repeat(15)
  fresh.fire('compositionend')
  assert.equal(fresh.validationMessage,'')
})


test('invitation support is contextual; no public help mailbox or trial invitation',()=>{
  for (const step of Object.keys(states)) {
    const live=view(step), trial=view(step,{trial:true})
    assert.ok(!trial.includes('联系管理员') && !trial.includes('受邀注册'))
    assert.equal((live.match(/原邀请渠道联系管理员/g)||[]).length,1)
    assert.ok(!live.includes('mailto:'))
    assert.ok(live.includes('请勿提供密码或验证码'))
  }
  assert.ok(view('login').includes('受邀注册'))
  assert.ok(view('login',{trial:true}).includes('注册测试账户'))
  assert.ok(view('login',{message:'请重新登录。'}).includes('notice waiting'))
  assert.ok(!view('login',{message:'已退出。',lockWorkspace:true}).includes('notice waiting" role="status">已退出。'))
})

test('resend timeout is legible in minutes and stays server-driven without JS',()=>{
  const {again,tick}=simulate({seconds:3600})
  assert.equal(again.textContent,'60 分钟后可重新发送')
  tick(3540000)
  assert.equal(again.textContent,'60 秒后可重新发送')
  tick(60000)
  assert.equal(again.disabled,false)
  const html=form('verify','resend',{resendIn:89})
  assert.ok(html.includes('打开本页 89 秒后可重发'))
})


test('decorative account transitions require motion preference; reduced motion keeps all content', () => {
  const css=readFileSync(new URL('./account.css',import.meta.url),'utf8')
  const start=css.indexOf('@media(prefers-reduced-motion:no-preference)')
  assert.ok(start>=0)
  let depth=1,end=css.indexOf('{',start)+1
  while(depth>0&&end<css.length) {
    if(css[end]==='{')depth++
    if(css[end]==='}')depth--
    end++
  }
  assert.equal(depth,0)
  assert.match(css.slice(start,end),/animation:/)
  assert.doesNotMatch(css.slice(0,start)+css.slice(end),/\b(?:animation|transition)(?:-[\w-]+)?\s*:/)
  assert.doesNotMatch(source,/\.animate\(|requestAnimationFrame/)
  assert.ok(css.includes('@media(forced-colors:active)'))
})

test('Each account or recovery screen offers one route home, not duplicate navigation',()=>{
  for(const trial of [false,true]){
    const pages=Object.keys(states).map(step=>view(step,{trial}))
    for(const status of [400,403,404,405,413,415,421,429,503])pages.push(renderProblem({status,trial}))
    for(const html of pages){
      assert.equal((html.match(/\bhref="\/"/g)||[]).length,1)
      assert.ok(html.includes('aria-label="叠影 Scrollink 首页"')||html.includes('href="/">返回官网'))
    }
  }
})

test('Trial: first-time registration is a single explicit link before email entry',()=>{
  const local=view('login',{trial:true}), normal=view('login')
  assert.equal(local.match(/href="\/signup"/g).length,1)
  assert.ok(local.indexOf('href="/signup"')<local.indexOf('id="email"'))
  assert.match(local,/href="\/signup">注册测试账户<\/a>/)
  assert.match(view('signup',{trial:true}),/验证码在启动窗口查看/)
  assert.ok(normal.indexOf('href="/signup"')>normal.indexOf('id="email"'))
  assert.ok(!normal.includes('本机测试'))
})

test('Local verification and recovery name the matching terminal inbox entry',()=>{
  for(const [step,label] of [['verify','注册验证'],['reset','重设密码']]){
    const local=view(step,{trial:true})
    assert.ok(local.includes('查看「'+label+'」。'))
    assert.ok(local.includes('当前浏览器验证'))
    assert.ok(view(step).includes('当前浏览器'))
    assert.ok(view(step,{resent:true}).includes('当前浏览器验证'))
    assert.ok(local.includes('重启程序后，收件箱会清空'))
    assert.ok(!view(step).includes('收件箱会清空'))
  }
  assert.ok(view('verify',{trial:true}).includes('上次未完成验证'))
})
