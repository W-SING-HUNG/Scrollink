import {button,el,dialog} from './ui.js'
import {readSession,sessionMonitor,endSession,trackActivity} from './session-client.js'
import {scopeId,scopeEpoch,setScope,subscribeScope} from './account-scope.js'
import {listProjects} from './project-store.js'
import {designStore} from './design-store.js'

let viewer,monitor,channel,gate,teardown,disposeWorkspace,hasDraft,action,discardIntent
// Profile display updates never leave this document.
const profileUpdates=new EventTarget()
const online=()=>document.documentElement.dataset.runtime==='site'
const label='账户与本机资料'
const keyPath=Object.freeze({in:'/login',home:'/',manage:'/account'})
function notice(){
  const member=online()&&viewer?.scope===scopeId()
  for(const node of document.querySelectorAll('[data-act=account]')){
    node.setAttribute('aria-label',label)
    node.title=label
    node.dataset.signed=String(!!member)
    const face=node.querySelector('[data-account-mark]')
    if(face)face.textContent=member?viewer.name:''
  }
}
function route(kind,caption,cls='btn primary'){
  const link=el('a',cls,caption)
  link.href=keyPath[kind];link.target='_top';link.rel='noreferrer'
  return link
}
function newLogin(){
  const link=route('in','在新窗口登录')
  link.target='_blank';link.rel='noopener noreferrer'
  return link
}
function confirmedHome(caption,leaveSignal){
  const link=route('home',caption,'btn danger')
  link.addEventListener('click',event=>{
    if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey){event.preventDefault();return}
    // A retained page can come back with every dialog and draft intact.
    // Wait for committed pagehide; a blocked/cancelled link must not erase.
    const intent={event,leaveSignal}
    discardIntent=intent
    const root=document.documentElement
    root.setAttribute('data-exiting','')
    setTimeout(()=>{
      if(!monitor?.ended||viewer)root.removeAttribute('data-exiting')
      if(event.defaultPrevented&&discardIntent===intent)discardIntent=null
    },0)
  })
  return link
}
function askLeave({signOut,unsaved,onSave}){
  const d=dialog({title:signOut?'退出叠影？':'返回官网？',width:472,className:'account-box ac-leave'})
  const message=el('p','ac-copy',unsaved?'离开后，未保存的修改将丢失。':
    '已保存的项目将保留在当前浏览器。')
  message.id='ac-leave-note'
  d.dialog.setAttribute('aria-describedby',message.id)
  const detail=signOut?
    '退出后，当前浏览器中打开的工作台都会锁定。':
    '返回官网后，账户仍保持登录。'
  d.body.append(message,el('p','ac-minor',detail))
  const no=button('取消',{onClick:()=>d.close()})
  d.footer.append(no)
  if(unsaved)d.footer.append(button('先保存',{onClick:()=>{d.close();onSave()}}))
  if(signOut){
    d.footer.append(button('确认退出',{cls:'btn danger',onClick:()=>{
      if(d.signal.aborted||action||!viewer||scopeId()!==viewer.scope)return
      d.close();signOutWorkspace()
    }}))
  }else d.footer.append(unsaved?confirmedHome('放弃修改并返回',d.signal):route('home','返回官网','btn primary'))
  no.focus()
}
// A failed or ambiguous sign-out cannot restore the editor.
async function signOutWorkspace(){
  if(action)return
  const ticket=new AbortController()
  action=ticket
  if(!monitor.ended)monitor.revoke('leaving')
  else obstruct('leaving')
  let result,issue='transport'
  const timeout=setTimeout(()=>ticket.abort(),12000)
  const stop=new Promise(resolve=>ticket.signal.addEventListener('abort',()=>resolve(null),{once:true}))
  try{
    result=await Promise.race([endSession(ticket.signal,reason=>{issue=reason}),stop])
  }catch{result=null}
  finally{clearTimeout(timeout)}
  if(action!==ticket)return
  action=null
  if(result!==true){obstruct('unconfirmed',issue);return}
  try{channel?.postMessage('lock')}catch{}
  discardIntent=null
  viewer=null
  document.documentElement.setAttribute('data-exiting','')
  obstruct('left')
  try{teardown?.()}finally{
    // Keep a normal home link in the curtain if navigation is unavailable.
    try{location.replace('/')}catch{}
  }
}
function clearGate(){
  if(!gate)return
  gate.close();gate.remove();gate=null
}
function obstruct(reason,issue='transport'){
  const exitProblem={
    declined:'退出请求未完成。请重试。',
    signin:'请返回官网查看当前登录状态。',
    service:'账户服务暂时不可用。请稍后重试。',
    invalid:'请重新提交退出请求。',
    transport:'请检查网络连接后重试。'
  }
  const busy=['checking','leaving','unavailable'].includes(reason)
  const draft=!!viewer&&hasDraft()
  if(reason!=='checking'){setScope('locked');notice()}
  document.documentElement.setAttribute('data-verifying','')
  if(!gate){
    gate=el('dialog','account-gate')
    gate.setAttribute('aria-labelledby','verify-title')
    gate.setAttribute('aria-describedby','verify-note')
    gate.addEventListener('cancel',e=>e.preventDefault())
    document.body.append(gate)
  }
  const content=el('section'),status=el('h1',null,({
    checking:'正在确认登录状态',expired:viewer?'请重新登录':'登录后进入工作台',
    offline:'登录状态待确认',changed:'已切换账户',
    leaving:'正在退出叠影',unconfirmed:'退出结果待确认',left:'已退出叠影',
    unavailable:'请从叠影官网打开工作台'
  })[reason])
  status.id='verify-title';status.setAttribute('role','status')
  const message=({
    checking:'验证后即可进入工作台。',
    expired:draft?'请保留本页，在新窗口登录原账户，再回到本页点击「重新检查」。切换账户会丢失未保存的修改。':
      viewer?'请登录原账户。已在其他窗口登录？点击「重新检查」。':'请使用注册邮箱登录。',
    offline:viewer?'工作台已锁定。请保留本页，恢复连接后点击「重新检查」。':'请检查网络连接后点击「重新检查」。',
    changed:'请打开当前账户的工作台。',
    leaving:'请保持本页打开。',
    unconfirmed:'工作台已锁定。'+exitProblem[issue]+(draft?'离开后，未保存的修改将丢失。':''),
    left:'已保存的项目仍在当前浏览器。',
    unavailable:'请登录叠影后进入工作台。'
  })[reason]
  const note=el('p','ac-copy',message)
  note.id='verify-note'
  const brand=el('b','ac-brand')
  const logo=document.querySelector('link[rel="icon"]')?.href
  if(logo){
    const image=el('img')
    image.src=logo;image.alt='';image.width=30;image.height=30
    brand.append(image)
  }
  brand.append(el('span',null,'叠影 Scrollink'))
  content.append(brand,status,note)
  if(!busy){
    const row=el('div','ac-choices')
    const retry=()=>button('重新检查',{cls:reason==='offline'?'btn primary':'btn',onClick:()=>{obstruct('checking');monitor.verify()}})
    if(reason==='changed')row.append(button('打开新工作台',{cls:'btn primary',onClick:()=>location.reload()}))
    else if(reason==='left')row.append(route('home','返回官网'))
    else if(reason==='unconfirmed'){
      if(issue!=='signin')row.append(button('重试退出',{cls:'btn primary',onClick:signOutWorkspace}))
      if(draft)row.append(confirmedHome('放弃修改并返回'))
    }else if(reason==='expired')row.append(draft?newLogin():route('in','登录叠影'),retry())
    else row.append(retry())
    if(!draft&&reason!=='left')row.append(route('home','返回官网','btn ghost'))
    content.append(row)
  }
  gate.replaceChildren(content)
  if(!gate.open)gate.showModal()
  gate.querySelector('button,a')?.focus({preventScroll:true})
}

export function bootWorkspace({start,onDiscard,hasUnsaved=()=>false}){
  action?.abort()
  action=null
  discardIntent=null
  disposeWorkspace?.()
  disposeWorkspace=null
  teardown=onDiscard
  hasDraft=hasUnsaved
  viewer=null
  clearGate()
  setScope('locked')
  if(!online()){obstruct('unavailable');return}
  let dormant=!!document.hidden,paused=false,delay=0,expiry=0
  const lifetime=new AbortController()
  const {signal}=lifetime
  function clearDelay(){clearTimeout(delay);delay=0}
  function watchExpiry(at){
    clearTimeout(expiry)
    // The server is authoritative. This check only revalidates a near-term
    // expiry rather than waiting for the full foreground polling interval.
    const remaining=at-Date.now()
    if(remaining<=0||remaining>130000)return
    expiry=setTimeout(()=>{
      if(!document.hidden&&!dormant&&!paused&&!monitor.ended&&scopeId()!=='locked'){
        document.documentElement.setAttribute('data-verifying','')
        obstruct('checking')
        monitor.verify()
      }
    },remaining+100)
    expiry.unref?.()
  }
  monitor=sessionMonitor({
    read:readSession,
    accept(identity,initial){
      clearDelay()
      viewer=identity
      watchExpiry(identity.idleExpiresAt)
      setScope(identity.scope)
      if(!initial)profileUpdates.dispatchEvent(new Event('updated'))
      document.documentElement.removeAttribute('data-verifying')
      document.documentElement.removeAttribute('data-exiting')
      clearGate()
      notice()
      if(initial)start()
    },
    interrupt(reason){
      clearDelay();clearTimeout(expiry);dormant=false
      obstruct(reason)
    },
    changed(){clearDelay();viewer=null;obstruct('changed');onDiscard()}
  })
  function listen(){
    if(channel)return
    try{
      channel=new BroadcastChannel('scrollink:workspace-lock:v1')
      channel.onmessage=e=>{if(e.data==='lock')monitor.revoke('expired')}
    }catch{}
  }
  function disconnect(){
    if(!channel)return
    channel.onmessage=null
    try{channel.close()}catch{}
    channel=null
  }
  // No editor is exposed while the tab is being reactivated. Suspending
  // also cancels an in-progress first check or user-initiated retry.
  function suspend(){
    clearDelay()
    if(dormant||monitor.ended||scopeId()==='locked'&&!monitor.pending)return
    dormant=true
    document.documentElement.setAttribute('data-verifying','')
    monitor.cancel()
  }
  function resume(){
    if(!dormant||document.hidden||paused||monitor.ended)return
    dormant=false
    if(!gate)delay=setTimeout(()=>{if(monitor.pending)obstruct('checking')},450)
    monitor.verify()
  }
  listen()
  window.addEventListener('pagehide',e=>{
    if(!e.persisted)return
    paused=true;suspend()
    disconnect()
    const intent=discardIntent
    discardIntent=null
    if(intent&&!intent.event.defaultPrevented&&!intent.leaveSignal?.aborted){
      onDiscard()
      if(monitor.ended&&viewer)obstruct('unconfirmed')
    }
  },{signal})
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return
    if(monitor.ended)return
    paused=false;listen();resume()
  },{signal})
  document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume(),{signal})
  trackActivity({target:document,signal,
    ready:()=>!dormant&&!paused&&monitor&&!monitor.ended&&!monitor.pending&&!action&&scopeId()!=='locked',
    refresh:()=>monitor?.verify()
  })
  const checkInterval=setInterval(()=>{
    if(!document.hidden&&!dormant&&!paused&&!monitor.pending&&scopeId()!=='locked')monitor.verify()
  },120000)
  disposeWorkspace=()=>{
    lifetime.abort()
    clearDelay();clearTimeout(expiry);clearInterval(checkInterval)
    disconnect()
    monitor.cancel()
    monitor=null
  }
  obstruct('checking')
  if(!dormant)monitor.verify()
}

function localTime(ms){
  const d=new Date(ms),z=n=>String(n).padStart(2,'0')
  return d.getFullYear()+'/'+z(d.getMonth()+1)+'/'+z(d.getDate())+' '+z(d.getHours())+':'+z(d.getMinutes())
}
export function showAccount({onLibrary,onSave,unsaved}){
  const owner=scopeId()
  if(!online()||owner==='locked'||viewer?.scope!==owner)return
  const d=dialog({title:label,width:512,className:'account-box ac-desk-dialog'})
  const card=el('div','ac-user'),word=el('div','ac-identity')
  const face=el('i','ac-face'),mail=el('strong','ac-mail')
  face.setAttribute('aria-hidden','true')
  mail.setAttribute('dir','ltr')
  const access=el('p','ac-access')
  const identify=()=>{
    face.textContent=viewer.name
    mail.textContent=viewer.maskedMail||'我的账户'
    access.textContent='登录最晚有效至 '+localTime(viewer.expiresAt)+' · 闲置 60 分钟需重新登录'
  }
  identify()
  profileUpdates.addEventListener('updated',()=>{if(viewer?.scope===owner)identify()},{signal:d.signal})
  word.append(mail,el('span',null,'已登录叠影'))
  const manage=route('manage','管理账户','btn ac-manage')
  if(unsaved){
    // Keep the live draft in its original tab. A new window can still end
    // this session; the same identity gate will apply on return.
    manage.target='_blank';manage.rel='noopener noreferrer'
    manage.title='在新窗口管理账户，保留当前编辑页'
    manage.setAttribute('aria-label','管理账户（在新窗口打开）')
    const arrow=el('span',null,'↗')
    arrow.setAttribute('aria-hidden','true')
    manage.append(arrow)
  }
  card.append(face,word,manage)
  const leave=signOut=>askLeave({signOut,unsaved,onSave:()=>{d.close();onSave()}})
  const info=el('div','ac-desk'),summary=el('div')
  const stats=el('p','ac-count','正在读取项目…')
  stats.setAttribute('role','status')
  summary.append(el('strong',null,'本机项目'),stats)
  info.append(summary,button('我的项目',{glyph:'folder',onClick:()=>{d.close();onLibrary()}}))
  d.body.append(card,access,info)
  function count(){
    const epoch=scopeEpoch()
    const active=()=>!d.signal.aborted&&scopeEpoch()===epoch&&scopeId()===owner
    listProjects().then(items=>{
      if(active())stats.textContent=items.length+' 个项目 · '+designStore.list().items.length+' 个模板'
    }).catch(()=>{if(active())stats.textContent='暂时无法读取项目，请稍后重试。'})
  }
  count()
  const stop=subscribeScope(next=>{
    if(next===owner)count()
    else if(next!=='locked')d.close()
  })
  d.signal.addEventListener('abort',stop,{once:true})
  const note=el('div','ac-note')
  note.append(el('strong',null,'项目保存在当前浏览器'),el('p',null,
    '换设备前，请下载加密项目文件。项目密码独立设置，无法找回。'))
  d.body.append(note)
  const actions=el('div','ac-actions')
  // Confirm in place: a timed toast would cover the lower actions on a
  // short phone. Keep keyboard focus while the check is in progress.
  const text=el('span',null,'检查登录状态')
  text.setAttribute('aria-live','polite')
  let checking=false,restore
  const reset=()=>{text.textContent='检查登录状态'}
  const check=button('',{cls:'ac-action ac-check',title:'检查登录状态',onClick:async()=>{
    if(checking||d.signal.aborted)return
    clearTimeout(restore)
    checking=true
    check.setAttribute('aria-disabled','true')
    text.textContent='正在检查…'
    try{
      if(await monitor.verify()&&!d.signal.aborted&&scopeId()===owner){
        text.textContent='登录正常'
        restore=setTimeout(reset,2400)
      }else reset()
    }finally{
      check.removeAttribute('aria-disabled')
      checking=false
    }
  }})
  check.replaceChildren(text)
  d.signal.addEventListener('abort',()=>clearTimeout(restore),{once:true})
  actions.append(check,button('退出叠影',{cls:'ac-action ac-signout',onClick:()=>leave(true)}))
  d.body.append(actions,el('p','ac-sm','项目名称和偏好设置未加密。清除浏览器数据前，请先备份。'))
  d.footer.append(unsaved?button('返回官网',{onClick:()=>leave(false)}):route('home','返回官网','btn'))
  d.footer.append(button('完成',{cls:'btn primary',onClick:()=>d.close()}))
}
