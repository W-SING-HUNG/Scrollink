/** Scrollink's own account renderer. Every action is a regular same-origin
 * POST. Do not echo posted passwords, verification codes or a return URL. */
import { readFileSync } from 'node:fs'
import { proofArt } from './account-art.mjs'
import { titles, sampleAddress, accountText, problemText } from './account-copy.mjs'

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')
const styles=read('../product/web/press.css')+'\n'+read('../product/web/ink.css')+'\n'+read('./account.css')
const logo='data:image/svg+xml;base64,'+Buffer.from(read('../product/client/assets/mark.svg')).toString('base64')
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const text=value=>typeof value==='string'?value.trim():''
const icons=Object.freeze({
  open:'M6 18 18 6M7 6h11v11',
  question:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 8v5m0 3v.2',
  next:'m9 6 6 6-6 6',
  shield:'M12 3 4 6v5q0 6 8 10 8-4 8-10V6z M8.5 12l2.4 2.4 4.8-5.2',
  lock:'M6 10V8a6 6 0 1 1 12 0v2M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1M12 14v3',
  devices:'M14 14H3V5h17v2M1 18h12m3-8h6v10h-6z',
  out:'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  mail:'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1M3 7l9 6 9-6'
})
const icon=(name,size=19)=>'<svg class="'+name+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>'
const hidden=(key,value)=>'<input type="hidden" name="'+key+'" value="'+esc(value)+'">'
const button=(label,pending,cls='')=>'<button class="button '+cls+'" type="submit" data-pending="'+pending+'">'+label+'</button>'
const cancel=(path,label)=>'<p class="cancel-row"><a class="cancel" href="'+path+'">'+label+'</a></p>'
const switchTo=(prompt,path,label)=>'<p class="secondary">'+prompt+'<a href="'+path+'">'+label+'</a></p>'

// A read-only map of the actual three account creation screens. Earlier
// stages are not links: changing the address uses the form's own link.
function registerRoute(step) {
  const steps=[['signup','填写邮箱'],['create','设置密码'],['verify','验证邮箱']]
  if(!steps.some(([s])=>s===step))return ''
  return '<ol class="join-route" aria-label="注册步骤">'+steps.map(([s,t])=>
    '<li'+(s===step?' aria-current="step"':'')+'>'+t+'</li>').join('')+'</ol>'
}

// A reference page must not replace an unfinished verification or password step.
function resource(href,label) {
  return '<a class="resource" href="'+href+'" target="_blank" rel="noopener noreferrer" aria-label="'+label+'（在新标签页打开）">'+label+icon('open',14)+'</a>'
}

export function renderAccount(state={}) {
  const step=Object.hasOwn(titles,state.step)?state.step:'login'
  const trial=state.trial===true
  const copy=accountText(step,{trial,resent:state.resent===true})
  const signed=['account','change','logout'].includes(step)
  const lockWorkspace=!text(state.error)&&(step==='changed'||(step==='login'&&state.lockWorkspace===true))
  const email=lockWorkspace?'':text(state.email),name=text(state.name)
  const remember=state.remember===true||state.remember==='yes'
  const error=text(state.error),message=text(state.message)
  const failed=field=>!!error&&state.errorField===field
  const seconds=Math.max(0,Math.min(3600,Math.ceil(Number(state.resendIn)||0)))
  const form=(op,contents,id='')=>'<form method="post" action="/auth/'+op+'"'+(id?' id="'+id+'"':'')+'>'+hidden('csrf',state.csrf)+contents+'</form>'
  const title=titles[step]
  const firstTrial=trial&&step==='login'
  const intro=(sentence=copy.lead)=>{
    // New local users should not have to pass the sign-in form to discover
    // registration. Keep a single explicit action, still a no-script link.
    const hint=firstTrial
      ?'<p class="trial-entry">'+esc(copy.swapPrompt)+'<a class="link" href="/signup">'+copy.signupLabel+'</a></p>'
      :sentence?'<p>'+esc(sentence).replace('输入 M 后','输入 <kbd>M</kbd> 后')+'</p>':''
    return '<div class="intro"><h1 id="page-heading">'+title+'</h1>'+hint+'</div>'+registerRoute(step)
  }
  const feedback=error?'<p class="notice problem" role="alert" tabindex="-1" id="error" autofocus>'+esc(error)+'</p>':message?'<p class="notice'+(!lockWorkspace&&step!=='account'?' waiting':'')+'" role="status">'+esc(message)+'</p>':''
  const attrs=(field,note='')=>{
    const desc=[note,failed(field)?'error':''].filter(Boolean).join(' ')
    return (failed(field)?' aria-invalid="true"':'')+(desc?' aria-describedby="'+desc+'"':'')
  }
  const chip=(href,action='更换')=>'<div class="account-chip"><bdi dir="ltr">'+esc(email)+'</bdi>'+(href?'<a href="'+href+'" class="link" aria-label="'+action+'邮箱">'+action+'</a>':'')+'</div>'
  // A real username control lets password managers associate a second-step
  // password with the visible address without the email appearing in a URL.
  const username=(posted=false)=>'<input class="sr-name" id="username" type="email" '+(posted?'name="email" ':'')+'autocomplete="username" value="'+esc(email)+'" readonly tabindex="-1" aria-label="账户邮箱">'
  const emailBox=next=>'<div class="field"><div class="field-head"><label for="email">电子邮箱</label>'+
    (trial?'<button class="link" type="button" id="fill-example" data-example="'+sampleAddress+'" hidden>填入示例</button>':'')+
    '</div><div class="control'+(failed('email')?' invalid':'')+'"><input type="email" id="email" name="email" value="'+esc(email)+'" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" autocorrect="off" maxlength="254" placeholder="'+(trial?sampleAddress:'name@example.com')+'" enterkeyhint="'+(next?'next':'send')+'" required'+attrs('email',trial?'email-rule':'')+'></div>'+
    (trial?'<p class="note" id="email-rule">'+esc(copy.emailNote)+'</p>':'')+'</div>'
  const keep='<label class="check-row"><input type="checkbox" name="remember" value="yes"'+(remember?' checked':'')+' aria-describedby="session-note"><span>'+esc(copy.keep)+'</span></label>'+
    '<p class="sr session-note" id="session-note">'+esc(copy.sessionNote)+'</p>'
  const password=(field,label,fresh=false,help=false)=>{
    const id=fresh?'new-password':'current-password'
    return '<div class="field"><div class="field-head"><label for="'+id+'">'+label+'</label>'+
      (help?'<button class="link" type="submit" form="toforgot" data-pending="正在打开…">忘记密码？</button>':'')+
      '</div><div class="control'+(failed(field)?' invalid':'')+'"><input name="'+field+'" id="'+id+'" type="password" autocomplete="'+id+'" autocapitalize="none" autocorrect="off" spellcheck="false" '+
      (fresh?'data-new-password ':'')+'maxlength="256" enterkeyhint="'+(field==='currentPassword'&&step==='change'?'next':'go')+'" required'+attrs(field,fresh?'password-rule':'')+'>'+
      '<button type="button" class="reveal" data-field="'+label+'" aria-controls="'+id+'" aria-label="显示'+label+'" hidden>显示</button></div>'+
      (fresh?'<p class="note" id="password-rule">'+esc(copy.passwordTip)+'</p>':'')+'</div>'
  }
  const otp=last=>'<div class="field"><div class="field-head"><label for="code">'+(trial?'测试验证码':'邮箱验证码')+'</label></div><div class="control'+(failed('code')?' invalid':'')+'"><input id="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" autocorrect="off" enterkeyhint="'+(last?'go':'next')+'" minlength="6" maxlength="32" pattern="[0-9]{6}" title="请输入 6 位数字" required'+attrs('code','code-hint')+'></div><p class="note" id="code-hint">'+esc(copy.hint)+(!last||trial||message||error||state.resent===true?esc(copy.sameBrowser):'')+'</p></div>'
  const resend=flow=>'<div class="resend">'+form('resend',hidden('email',email)+hidden('flow',flow)+(flow==='verify'&&remember?hidden('remember','yes'):'')+
    '<button type="submit" class="link" data-resend="'+seconds+'" data-pending="正在请求验证码…">重新发送验证码</button><span class="sr" role="status" data-ready></span>'+
    (seconds?'<noscript><p class="note">打开本页 '+seconds+' 秒后可重发。</p></noscript>':''))+'</div>'
  const trouble='<details class="code-help"><summary>'+(trial?'找不到测试验证码？':'没收到验证码？')+icon('next',16)+'</summary>'+
    [...copy.codeHelp,copy.codeCaution,copy.support].filter(Boolean).map(line=>'<p>'+esc(line)+'</p>').join('')+resource('/help#contact',trial?'反馈本机问题':'查看联系方式')+'</details>'
  const pendingIntro=()=>intro((message||error)&&!trial?'':copy.lead)+feedback
  let paired=false
  function pair(info,controls) {
    paired=true
    return '<div class="pair"><div class="pair-info">'+info+'</div><div class="pair-fields">'+controls+'</div></div>'
  }
  let body=''
  switch(step) {
    case 'login':
    case 'signup': {
      const signing=step==='login'
      body=intro()+feedback+
        form('identify',hidden('flow',step)+emailBox(true)+button('继续','请稍候…'))+
        (firstTrial?'':signing?switchTo(copy.swapPrompt,'/signup',copy.signupLabel):switchTo('已有账户？','/login','登录'))
      break
    }
    case 'password':
      body=pair(intro()+feedback+chip('/login'),
        form('login',username(true)+password('password','登录密码',false,true)+keep+button('登录','正在登录…'))+
        form('toforgot',hidden('email',email),'toforgot')+
        switchTo(copy.swapPrompt,'/signup',copy.signupLabel))
      break
    case 'create':
      body=pair(intro()+feedback+chip('/signup'),
        form('signup',username(true)+password('password','登录密码',true)+keep+button('发送验证码','正在请求验证码…'))+
        switchTo('已有账户？','/login','登录'))
      break
    case 'verify':
      body=pair(pendingIntro()+chip('/signup'),
        form('verify',hidden('email',email)+(remember?hidden('remember','yes'):'')+otp(true)+button('验证邮箱','正在验证…'))+
        resend('verify')+trouble+'<div class="other-links"><a class="cancel" href="/login">返回登录</a>'+
        form('toforgot',hidden('email',email)+'<button type="submit" class="link" data-pending="正在打开…">忘记密码？</button>')+'</div>')
      break
    case 'forgot':
      body=intro()+feedback+
        form('forgot',emailBox(false)+button('发送验证码','正在请求验证码…'))+
        '<p class="note recovery-note">项目密码独立设置，无法找回。</p>'+cancel('/login','返回登录')
      break
    case 'reset':
      body=pair(pendingIntro()+chip('/forgot'),
        form('reset',username(true)+otp(false)+password('newPassword','新密码',true)+button('重设登录密码','正在重设…'))+
        resend('reset')+trouble+cancel('/login','返回登录'))
      break
    case 'changed':
      body=intro()+feedback+'<a class="button" href="/login">返回登录</a>'
      break
    case 'account': {
      const initial=[...(name||email||'叠')][0].toUpperCase().slice(0,2)
      body=pair(intro('')+feedback+
        '<div class="identity"><span class="initial" aria-hidden="true">'+esc(initial)+'</span><div>'+
        (name&&name!==email?'<bdi>'+esc(name)+'</bdi>':'')+'<bdi dir="ltr">'+esc(email)+'</bdi><small>已登录</small></div></div>',
        '<a class="button" href="/app">进入工作台</a>'+
        '<p class="library-note">'+icon('shield',17)+'<span>'+esc(copy.projectNote)+'</span></p>'+
        '<div class="sessions"><a class="session-row" href="/account/change">'+icon('lock')+'修改登录密码'+icon('next',17)+'</a>'+
        '<details'+(failed('currentPassword')?' open':'')+'><summary class="session-row">'+icon('devices')+'退出其他设备'+icon('next',17)+'</summary>'+
        '<div class="inline-confirm"><p>当前浏览器保持登录，其他设备和浏览器需重新登录。已保存的项目将保留。</p>'+
        form('others',username()+password('currentPassword','当前密码')+button('确认退出其他设备','正在退出…','danger'))+
        '</div></details><a class="session-row logout" href="/logout">'+icon('out')+'退出登录'+icon('next',17)+'</a></div>')
      break
    }
    case 'change':
      body=pair(intro()+feedback+chip(''),
        form('change',username()+password('currentPassword','当前密码')+password('newPassword','新密码',true)+button('保存新密码','正在保存…'))+
        cancel('/account','返回我的账户'))
      break
    case 'logout':
      body=intro()+feedback+chip('')+
        '<div class="actions"><a class="button neutral" href="/account">取消</a>'+form('logout',button('确认退出','正在退出…','danger'))+'</div>'
      break
  }
  return shell({step,body,copy,trial,lockWorkspace,signed,paired,title,error})
}

export function renderProblem({status,trial=false}={}) {
  const problem=problemText(status,trial===true)
  const copy=accountText('problem',{trial:trial===true})
  const title=problem.title
  const body='<div class="intro"><p class="issue-number">'+problem.status+'</p>'+
    '<h1 id="page-heading">'+esc(title)+'</h1><p>'+esc(problem.description)+'</p></div>'+
    '<a class="button" href="/">返回官网</a>'
  return shell({step:'problem',body,copy,trial:trial===true,title})
}

function shell({step,body,copy,trial,lockWorkspace,signed,paired,title,error}) {
  const help=step==='problem'?'/help#contact':['verify','reset'].includes(step)?'/help#code':signed?'/help#profile':'/help#login'
  // The brand is the single home link, except on problem pages where the
  // explicit recovery button already returns home.
  const signature='<img src="'+logo+'" width="34" height="34" alt=""><b>叠影</b><span lang="en">Scrollink</span>'
  const brand=step==='problem'?'<div class="signature">'+signature+'</div>':
    '<a class="signature" href="/" aria-label="叠影 Scrollink 首页" title="返回官网">'+signature+'</a>'
  return '<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
    '<meta name="theme-color" content="#f8f7f2"><meta name="referrer" content="same-origin"><meta name="robots" content="noindex,noarchive">'+
    '<title>'+(error?'请检查 · ':'')+title+' · Scrollink</title>'+
    '<link rel="icon" type="image/svg+xml" href="'+logo+'"><style>'+styles+'</style><script src="/account-ui.js" defer></script></head>'+
    '<body data-step="'+step+'"'+(trial?' data-trial':'')+(lockWorkspace?' data-lock-workspace':'')+'><header class="mast">'+brand+
    (trial?'<span class="trial-badge">本机测试</span>':'')+'</header>'+
    '<main><div class="folio">'+proofArt(step)+'<section class="sheet'+(signed?' personal':'')+(paired?' paired':'')+(['reset','change','verify','create','password','signup'].includes(step)?' dense':'')+'" aria-labelledby="page-heading"><p id="connection" class="notice waiting" role="status" hidden></p><span class="sr" id="action-status" role="status" aria-atomic="true"></span>'+body+'</section></div></main>'+
    '<footer><div class="resources">'+resource(help,step==='problem'?'联系与反馈':'使用帮助')+
    '<details><summary>账户须知</summary>'+
    [copy.privacy, ['verify','reset'].includes(step)?'':copy.support, copy.expiry, copy.localHint, copy.local].filter(Boolean).map(line=>'<p>'+esc(line)+'</p>').join('')+
    '</details>'+resource('/privacy#account','隐私说明')+
    '</div><p>截图在当前浏览器中处理</p></footer></body></html>'
}
