/** Metadata only. The project store checks the active scope again inside
 * its label transaction. Never query the legacy shelf or an image payload. */
import {scopeId,scopeEpoch,subscribeScope} from './account-scope.js'
import {listProjects} from './project-store.js'
import {archiveSupport} from './archive.js'
import {onLibraryChange,openProjectDialog,projectFileEntry,shelfView,projectTitle} from './projects.js'
import {el,button,icon} from './ui.js'

const pad=n=>String(n).padStart(2,'0')
export function recentDate(value,now=new Date(),seconds=false){
  const date=new Date(value)
  if(!Number.isFinite(date.getTime()))return ''
  const year=date.getFullYear(),m=date.getMonth()+1,d=date.getDate()
  const same=other=>year===other.getFullYear()&&m===other.getMonth()+1&&d===other.getDate()
  // Calendar days, not 24-hour durations: daylight saving and New Year's Eve.
  const last=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1)
  const prefix=same(now)?'今天':same(last)?'昨天':
    (year===now.getFullYear()?'':year+'年')+m+'月'+d+'日'
  return prefix+' '+pad(date.getHours())+':'+pad(date.getMinutes())+(seconds?':'+pad(date.getSeconds()):'')
}
export function recentLabels(labels,scope,now=new Date()){
  if(scope==='locked')return {count:0,rows:[]}
  const own=labels.filter(p=>p&&p.scope===scope)
  const clean=own.filter(p=>typeof p.id==='string'&&p.id&&typeof p.revision==='string'&&p.revision&&
    typeof p.name==='string'&&p.name.trim()&&Number.isFinite(p.updated)&&recentDate(p.updated,now))
  if(own.length&&!clean.length)throw Error('无法读取此浏览器的项目目录。')
  const top=shelfView(clean).slice(0,3)
  const rows=top.map(info=>{
    const duplicate=top.some(other=>other!==info&&other.name===info.name)
    return {info,when:recentDate(info.updated,now,duplicate)}
  })
  return {count:clean.length,rows}
}

function heading(title){
  const header=el('div','recent-heading')
  header.append(el('h2',null,title))
  return header
}
function projectRow(info,when,onOpen){
  const li=el('li')
  const open=button('',{cls:'recent-entry',onClick:onOpen})
  const lock=el('i','recent-lock')
  lock.innerHTML=icon('lock',18)
  const label=el('span','recent-label')
  const name=projectTitle(info.name,true)
  const date=el('time','recent-date',when)
  date.dateTime=new Date(info.updated).toISOString()
  label.append(name,date)
  open.append(lock,label,el('span','recent-open','打开'))
  open.title=info.name
  open.setAttribute('aria-label','打开加密项目「'+info.name+'」，'+when+'保存')
  li.append(open)
  return {li,open}
}

// The library action belongs to the workbench and remains in place even
// when every project row is removed by a change in another tab.
export function restoreLibraryFocus(library){
  if(!library?.isConnected||library.disabled||library.closest('[inert],[hidden]'))return
  library.focus({preventScroll:true})
}

// One controller per workbench. A recheck in another tab may return while the
// active scope has already been replaced; neither labels nor counts may leak.
export function renderRecent({root,onOpen,library,onCount}){
  const ctl=new AbortController(),{signal}=ctl
  const html=document.documentElement
  const visible=()=>!signal.aborted&&!document.hidden&&!html.hasAttribute('data-verifying')&&
    !html.hasAttribute('data-exiting')&&(html.dataset.runtime==='site'?scopeId().startsWith('acct.'):scopeId()==='device')
  let ticket=0,last='',queued=false,queuedAt=0,watch,stopChange,finishPending,file
  const content=el('div','recent-shelf')
  root.replaceChildren(content)
  const controls=new Map()
  const mayOpen=()=>visible()&&!document.querySelector('dialog[open]')&&!root.closest('[inert],[hidden]')
  function hide(){
    ++ticket;last='';finishPending?.()
    root.hidden=true;content.replaceChildren();controls.clear()
  }
  function focusProject(id){
    if(!mayOpen()||!controls.has(id))return false
    controls.get(id).focus()
    return true
  }
  function returnTo(id,stamp){
    queueMicrotask(()=>{
      if(!visible()||stamp!==scopeEpoch()||document.activeElement!==document.body||document.querySelector('dialog[open]'))return
      if(focusProject(id))return
      restoreLibraryFocus(library)
    })
  }
  function show(model){
    const {count,rows}=model
    const key=JSON.stringify([scopeEpoch(),count,rows.map(r=>[r.info.id,r.info.revision,r.when])])
    if(last===key)return
    last=key
    const previous=[...controls].find(([,node])=>node===document.activeElement)?.[0]
    controls.clear()
    const panel=el('div','recent-content')
    if(count>0){
      const stamp=scopeEpoch()
      const list=el('ul','recent-list')
      for(const {info,when} of rows){
        const {li,open}=projectRow(info,when,()=>{
          if(!mayOpen()||controls.get(info.id)!==open)return
          const auth=openProjectDialog({info,openDoc:onOpen,onStale:refresh})
          auth?.signal.addEventListener('abort',()=>returnTo(info.id,stamp),{once:true})
        })
        list.append(li);controls.set(info.id,open)
      }
      panel.append(heading('最近项目'),list)
    }else if(count<0){
      const error=el('p','recent-explanation')
      error.setAttribute('role','status')
      if(archiveSupport()){
        error.textContent='暂时无法读取此浏览器的项目。'
        // Keep the picker mounted while the OS sheet hides this tab.
        if(!file){file=projectFileEntry({openDoc:onOpen});root.append(file.chooser)}
        const retry=button('重试',{cls:'recent-all',onClick:refresh})
        controls.set('retry',retry)
        const actions=el('div','recent-retry')
        actions.append(file.choose,retry)
        panel.append(error,actions)
      }else{
        error.textContent='此浏览器无法打开加密项目。请使用新版 Safari、Chrome 或 Edge。'
        panel.append(error)
      }
    }
    root.hidden=count===0
    content.replaceChildren(...(count?[panel]:[]))
    onCount?.(count)
    if(previous&&!document.querySelector('dialog[open]')){
      const node=controls.get(previous)||controls.values().next().value
      if(node)node.focus({preventScroll:true})
      else restoreLibraryFocus(library)
    }
  }
  async function refresh(){
    if(signal.aborted)return
    if(!visible()){hide();return}
    finishPending?.()
    const seq=++ticket,stamp=scopeEpoch()
    const current=()=>seq===ticket&&visible()&&stamp===scopeEpoch()
    const failed=()=>{if(current())show({count:-1,rows:[]})}
    if(!archiveSupport()){failed();return}
    // Some private web views stall instead of rejecting a storage request.
    // Keep a file-opening route available; accept a late, still-current result.
    await new Promise(resolve=>{
      const done=()=>{
        clearTimeout(timeout)
        if(finishPending===done)finishPending=null
        resolve()
      }
      const timeout=setTimeout(()=>{failed();done()},4200)
      finishPending=done
      listProjects().then(labels=>{
        if(!current())return
        let model
        try{model=recentLabels(labels,scopeId())}catch{failed();return}
        show(model)
      },failed).finally(done)
    })
  }
  function schedule(){
    if(signal.aborted)return
    if(!visible()){hide();return}
    queuedAt=ticket
    if(queued)return
    queued=true
    queueMicrotask(()=>{queued=false;if(queuedAt===ticket&&!signal.aborted)refresh()})
  }
  function wake(){
    if(!visible()){hide();return}
    if(!stopChange)stopChange=onLibraryChange(schedule)
    schedule()
  }
  function sleep(){
    stopChange?.();stopChange=null
    hide()
  }
  const stopScope=subscribeScope(()=>{sleep();wake()})
  if(typeof MutationObserver!=='undefined'){
    watch=new MutationObserver(wake)
    watch.observe(html,{attributes:true,attributeFilter:['data-verifying','data-exiting']})
  }
  document.addEventListener('visibilitychange',wake,{signal})
  window.addEventListener('focus',wake,{signal})
  window.addEventListener('pageshow',wake,{signal})
  window.addEventListener('pagehide',sleep,{signal})
  root.hidden=true
  wake()
  return {refresh,focusProject,dispose(){
    if(signal.aborted)return
    ctl.abort();watch?.disconnect();stopScope();sleep();root.replaceChildren()
  }}
}
