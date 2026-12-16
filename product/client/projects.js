import {scopeId,scopeEpoch,subscribeScope} from './account-scope.js'
import {button,el,icon,dialog,confirmAction,toast} from './ui.js'
import {saveArchive,openArchive} from './project-codec.js'
import {listProjects,readProject,deleteProject,putProject,renameProject,localName,copyLabel} from './project-store.js'
export {copyLabel}
import {archiveSupport} from './archive.js'
// The first part of a long title can be identical for every copy.
// Keep its distinguishing suffix visible on both project shelves.
export function projectTitle(name,recent=false){
  const title=el(recent?'bdi':'strong',recent?'recent-name':null)
  const match=/^(.+) · (副本(?: [0-9]{1,6})?)$/.exec(name)
  if(!match)title.textContent=name
  else{
    title.classList.add('project-copy-title')
    title.append(el('bdi',null,match[1]),el('span','project-copy-tag',match[2]))
  }
  return title
}
// Notify the current browser only. The channel carries a single invalidation
// signal, never a project name, a scope identifier or any saved contents.
const shelfEvents=new Set()
let shelfChannel
function invalidateShelf(remote=false){
  for(const refresh of shelfEvents)refresh(remote)
}
function shelfChanged(){
  invalidateShelf()
  try{shelfChannel?.postMessage('refresh')}catch{}
}
export function onLibraryChange(refresh){
  shelfEvents.add(refresh)
  if(!shelfChannel){
    try{
      shelfChannel=new window.BroadcastChannel('scrollink:shelf-change:v1')
      shelfChannel.onmessage=e=>{if(e.data==='refresh')invalidateShelf(true)}
    }catch{} // Focus / pageshow still reconcile browsers without a channel.
  }
  return ()=>{
    shelfEvents.delete(refresh)
    if(!shelfEvents.size){shelfChannel?.close();shelfChannel=null}
  }
}
const offline='当前浏览器无法打开加密项目。请用新版 Chrome、Edge 或 Safari 通过安全连接打开工作台。'
const size=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB':Math.ceil(n/1024)+' KiB'
const explain=e=>e?.message&&/[\u3400-\u9fff]/.test(e.message)?e.message:'无法完成。请检查剩余空间，或换一个浏览器重试。'
function download(link,blob,name,signal) {
  const href=URL.createObjectURL(blob)
  link.href=href;link.download=(localName(name)||'叠影')+'.scrollink'
  signal.addEventListener('abort',()=>{setTimeout(()=>URL.revokeObjectURL(href),30000)},{once:true})
}
function field(textValue,{name,secret=false,value='',passType='new-password'}={}) {
  const row=el('label','project-field'), input=el('input')
  row.append(el('span',null,textValue),input)
  input.value=value
  input.required=true;input.maxLength=secret?128:48
  input.type=secret?'password':'text'
  input.autocomplete=secret?passType:'off'
  input.spellcheck=false
  input.name=name
  return {row,input}
}
function errorLine(){
  const p=el('p','project-error')
  p.setAttribute('role','alert');return p
}
function passwordForm(d,opening=false,projectName=null){
  const password=field(opening?'项目密码':'设置项目密码',{name:'key',secret:true,passType:opening?'off':'new-password'})
  password.input.placeholder=opening?'保存时设置的密码':'至少 8 位'
  const twice=field('再次输入密码',{name:'confirm',secret:true})
  const alert=errorLine(), meter=el('progress','project-progress')
  meter.max=1;meter.value=0;meter.hidden=true;meter.setAttribute('aria-label',opening?'解密进度':'打包进度')
  const close=button('取消',{onClick:()=>d.close()})
  const go=button(opening?'解密并打开':'加密保存',{cls:'btn primary',glyph:'lock'})
  const guidance=el('p','project-password-help',opening?
    '项目密码与登录密码分开。':
    '请妥善保管，项目密码无法找回。')
  guidance.id=d.header.querySelector('h2').id+'-key-hint'
  password.input.setAttribute('aria-describedby',guidance.id)
  d.body.append(guidance,password.row)
  if(!opening)d.body.append(twice.row)
  d.body.append(alert,meter)
  d.footer.append(close,go)
  // On short screens the footer stays visible while the fields scroll.
  // Place the error at its field instead of below the last confirmation.
  alert.id=guidance.id+'-error'
  let invalid
  function clearError(){
    if(invalid){
      invalid.removeAttribute('aria-invalid')
      invalid.removeAttribute('aria-errormessage')
      invalid=null
    }
    alert.textContent=''
  }
  function fail(message,input){
    clearError()
    if(input){
      input.closest('.project-field').after(alert)
      input.setAttribute('aria-invalid','true')
      input.setAttribute('aria-errormessage',alert.id)
      invalid=input
    }else meter.before(alert)
    alert.textContent=message
    input?.focus()
    input?.select()
    alert.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  d.body.addEventListener('input',e=>{
    if(!invalid||e.target===invalid||invalid===twice.input&&e.target===password.input)clearError()
  })
  d.signal.addEventListener('abort',()=>{password.input.value='';twice.input.value=''},{once:true})
  let working=false
  function submit(fn){
    go.onclick=async()=>{
      if(working||d.signal.aborted)return
      if(projectName&&!localName(projectName.value))return fail('请填写项目名。',projectName)
      const value=password.input.value
      if(!value.trim()||[...value].length<8)return fail('请输入至少 8 位的项目密码。',password.input)
      if(!opening&&twice.input.value!==value)return fail('两次密码不一致，请重新输入。',twice.input)
      clearError()
      working=true;go.disabled=true;meter.hidden=false;meter.value=0
      const prior=go.textContent
      go.textContent=opening?'正在解密…':'正在加密…'
      const inputs=Array.from(d.body.querySelectorAll('input,select'))
      for(const el of inputs)el.disabled=true
      let error
      try{
        await fn(value,{signal:d.signal,onProgress:n=>meter.value=n})
      }catch(e){error=e}
      finally{
        working=false;go.disabled=false;meter.hidden=true;go.textContent=prior
        for(const el of inputs)el.disabled=false
        if(error&&!d.signal.aborted&&error.name!=='AbortError'){
          const msg=explain(error)
          fail(msg,/密码/.test(msg)&&opening?password.input:/同名项目/.test(msg)?projectName:null)
        }
      }
    }
    d.body.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&!e.isComposing&&e.target.matches('input:is([type=text],[type=password])')){e.preventDefault();go.click()}
    })
  }
  return {submit,go,close,fail,password}
}
export function showSave({doc,previous,title,onSaved}){
  if(!archiveSupport())return toast(offline,'error')
  let writing=false
  const d=dialog({title:'保存项目',description:'加密保存未遮挡的源图。',width:500,className:'project-panel',onBeforeClose:()=>!writing})
  // Keep the draft, not the password fields, when a workspace is revoked.
  const leave=subscribeScope(()=>d.close(true))
  d.signal.addEventListener('abort',leave,{once:true})
  const name=field('项目名',{name:'name',value:previous?.name||title||'未命名项目'})
  const destination=el('div','project-destination')
  const option=(id,label,selected)=>{
    const labelEl=el('label'), radio=el('input')
    radio.type='radio';radio.name='destination';radio.value=id;radio.checked=selected
    labelEl.append(radio,el('span',null,label));destination.append(labelEl);return radio
  }
  const local=option('local','存到此浏览器',true)
  option('download','下载项目文件',false)
  const disclosure=el('small','project-name-help','会显示在工作台')
  disclosure.id=d.header.querySelector('h2').id+'-name-hint'
  name.row.children[0].append(disclosure)
  name.input.setAttribute('aria-label','项目名')
  name.input.setAttribute('aria-describedby',disclosure.id)
  d.body.append(destination,name.row)
  const overwrite=el('label','project-replace'),toggle=el('input')
  if(previous){
    toggle.type='checkbox'
    overwrite.append(toggle,el('span',null,'替换原项目，使用本次设置的密码'))
    d.body.append(overwrite)
  }
  const controls=passwordForm(d,false,name.input)
  const foot=el('div','project-info')
  foot.append(el('strong',null,'保留当前编辑，不含撤销历史。'),el('span',null,'项目名、时间和大小可见。'))
  const note=el('p','project-note')
  d.body.append(foot,note)
  function changed(){
    controls.go.textContent=local.checked?toggle.checked?'加密并替换':'加密保存':'生成加密文件'
    overwrite.hidden=!local.checked
    disclosure.textContent=local.checked?'会显示在工作台':'用作文件名'
    note.textContent=local.checked?
      (toggle.checked?'':'同名时另存副本。')+'清除浏览器数据前，请先下载项目文件。':
      '换设备时，在「我的项目」选择「打开项目文件」。'
  }
  destination.onchange=changed;toggle.onchange=changed;changed()
  controls.submit(async(key,opts)=>{
    const label=localName(name.input.value)
    const revision=scopeEpoch()
    const seal=await saveArchive(doc,key,opts)
    if(scopeEpoch()!==revision)throw Error("账户状态已变化，请重新保存。")
    if(opts.signal.aborted)return
    if(local.checked){
      writing=true;controls.close.disabled=true
      let info
      try{info=await putProject(label,seal,toggle.checked?previous:null)}
      finally{writing=false;controls.close.disabled=false}
      if(opts.signal.aborted||scopeEpoch()!==revision)return
      d.close();onSaved(info);shelfChanged()
      toast(info.name===label?'已加密存入「我的项目」。之后的编辑需再次保存。':'已另存为「'+info.name+'」，原项目已保留。','success')
    }else{
      controls.password.input.value=''
      d.body.querySelectorAll('input[type=password]').forEach(el=>el.value='')
      d.body.replaceChildren(el('strong',null,'加密文件已生成'),el('p','project-note',label+'.scrollink · '+size(seal.size)),
        el('p','project-info','下载 .scrollink 文件，凭项目密码可继续编辑。'))
      const link=el('a','btn primary','下载项目文件')
      download(link,seal,label,opts.signal)
      d.footer.replaceChildren(button('关闭',{onClick:()=>d.close()}),link)
      link.focus()
    }
  })
  name.input.focus();name.input.select()
}
/** Sorting never decrypts a project. Entries use only the public browser labels. */
export function shelfView(records,query='',order='new'){
  const fold=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'')
  const term=fold(query), list=records.filter(r=>!term||fold(r.name).includes(term))
  const byName=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
  const sortBy=order==='size'?(a,b)=>b.bytes-a.bytes:
    order==='name'?(a,b)=>byName.compare(a.name,b.name):(a,b)=>b.updated-a.updated
  return list.sort((a,b)=>sortBy(a,b)||b.updated-a.updated||byName.compare(a.name,b.name))
}
// Library entries, recent projects and files use exactly the same password
// prompt. No encrypted image is read before the user submits that prompt.
export function openProjectDialog({info,external,hasDoc=false,openDoc,onSuccess,onStale}){
  if(!archiveSupport())return toast(offline,'error')
  if(scopeId()==='locked'||(info&&info.scope!==scopeId())||(!info&&!external))return
  const stamp=scopeEpoch()
  const auth=dialog({title:'打开加密项目',description:external?.name||info?.name||'项目文件',width:438,className:'project-panel project-unlock'})
  const leave=subscribeScope(()=>auth.close(true))
  auth.signal.addEventListener('abort',leave,{once:true})
  const active=()=>!auth.signal.aborted&&stamp===scopeEpoch()&&scopeId()!=='locked'
  const control=passwordForm(auth,true)
  control.submit(async(key,opts)=>{
    if(!active())return
    let blob=external
    if(!blob)try{blob=await readProject(info)}catch(error){
      if(!active())return
      if(onStale){
        auth.close();onStale()
        toast(/更新或删除/.test(error?.message)?'项目已在别处更新或移除，请重新选择。':explain(error),'error')
        return
      }
      throw error
    }
    if(!active())return
    const doc=await openArchive(blob,key,opts)
    if(!active())return
    if(hasDoc&&!await confirmAction({title:'替换当前作品？',message:'打开这份项目会替换当前未保存的编辑。',ok:'打开这份项目',cancel:'继续编辑'}))return
    if(!active())return
    auth.close();onSuccess?.()
    if(stamp===scopeEpoch())openDoc(doc,info||null)
  })
  control.password.input.focus()
  return auth
}

export function projectFileEntry({openDoc,hasDoc=false,onSuccess}){
  const chooser=el('input')
  chooser.type='file';chooser.accept='.scrollink';chooser.hidden=true
  let stamp=-1
  const choose=button('打开项目文件',{cls:'btn primary',glyph:'folder',onClick:()=>{
    if(scopeId()==='locked')return
    stamp=scopeEpoch()
    chooser.value='';chooser.click()
  }})
  chooser.onchange=()=>{
    if(stamp!==scopeEpoch()||!chooser.isConnected||!chooser.files?.length)return
    const external=chooser.files[0]
    chooser.value=''
    openProjectDialog({external,openDoc,hasDoc,onSuccess})
  }
  return {chooser,choose}
}

export function showLibrary({openDoc,hasDoc,onDelete,onRename}){
  if(!archiveSupport())return toast(offline,'error')
  const d=dialog({title:'我的项目',description:'当前浏览器内的项目。',className:'project-panel',width:620})
  const shelf=el('div','project-shelf'),alert=errorLine()
  const note=el('p','project-note','要继续编辑 .scrollink 文件，请选择「打开项目文件」。')
  const onSuccess=()=>d.close()
  const {choose,chooser}=projectFileEntry({openDoc,hasDoc,onSuccess})
  d.body.append(shelf,alert,note,chooser)
  d.footer.append(button('关闭',{onClick:()=>d.close()}),choose)
  const unlock=info=>{
    const auth=openProjectDialog({info,openDoc,hasDoc,onSuccess,onStale:load})
    // A second window can remove or reorder the invoking row while this
    // dialog is open. Repair focus only if native return had no target.
    auth?.signal.addEventListener('abort',()=>queueMicrotask(()=>{
      if(!usable()||document.activeElement!==document.body||!d.dialog.open)return
      const i=shelfView(records,query.value,order).findIndex(row=>row.id===info.id)
      const target=shelf.children[i]?.querySelector('button')
      ;(target||choose).focus({preventScroll:true})
    }),{once:true})
  }
  let records=[],requests=0,order='new'
  const bar=el('div','library-bar'),stats=el('div','library-meta')
  const search=el('label','library-search'),query=el('input'),sort=el('select')
  query.type='search';query.maxLength=48;query.placeholder='按项目名搜索';query.autocomplete='off'
  query.setAttribute('aria-label','按项目名搜索')
  search.innerHTML=icon('search',18);search.append(query)
  sort.setAttribute('aria-label','项目排序')
  for(const [id,label] of [['new','最近保存'],['size','占用空间'],['name','项目名称']]){
    const option=el('option',null,label);option.value=id;sort.append(option)
  }
  const count=el('span'),status=el('span')
  count.setAttribute('role','status');status.textContent='已加密'
  stats.append(count,status)
  bar.append(search,sort);bar.hidden=stats.hidden=true
  d.body.insertBefore(bar,shelf);d.body.insertBefore(stats,shelf)
  query.oninput=render
  sort.onchange=()=>{order=sort.value;render()}
  function manage(info){
    let writing=false
    const m=dialog({title:'管理项目',description:'管理此浏览器中的项目。',width:462,className:'project-panel',onBeforeClose:()=>!writing})
    d.signal.addEventListener('abort',()=>m.close(true),{once:true,signal:m.signal})
    const name=field('项目名',{name:'label',value:info.name}),error=errorLine()
    const infoBox=el('p','project-note','副本取自已保存的版本，沿用原项目密码。')
    const copy=button('制作副本',{glyph:'stack',onClick:()=>update(true)})
    const rename=button('保存名称',{cls:'btn primary',disabled:true,onClick:()=>update(false)})
    const remove=button('删除项目',{cls:'btn ghost lib-remove',glyph:'trash',onClick:async()=>{
      if(!await confirmAction({title:'删除项目？',message:'将从当前浏览器移除「'+info.name+'」。此操作无法撤销。',ok:'确认删除',cancel:'取消',danger:true})||m.signal.aborted)return
      lock(true)
      try{
        await deleteProject(info)
        onDelete?.(info);m.close(true);shelfChanged();await load()
        if(!d.signal.aborted)choose.focus()
      }catch(e){error.textContent=explain(e)}
      finally{lock(false)}
    }})
    function lock(busy){
      writing=busy
      remove.disabled=copy.disabled=name.input.disabled=busy
      rename.disabled=busy||localName(name.input.value)===localName(info.name)
    }
    async function update(clone){
      if(writing)return
      let label=localName(name.input.value)
      if(!label){error.textContent='请填写项目名。';name.input.focus();return}
      if(clone&&label===localName(info.name))label=copyLabel(label,records)
      if(records.some(r=>localName(r.name)===label&&(clone||r.id!==info.id))){
        error.textContent='已有同名项目，请换一个名称。';name.input.focus();return
      }
      lock(true)
      try{
        const next=clone?await putProject(label,await readProject(info)):await renameProject(info,label)
        if(!clone)onRename?.(info,next)
        m.close(true);query.value='';shelfChanged();await load()
        if(!d.signal.aborted){
          const i=shelfView(records,'',order).findIndex(r=>r.id===next.id)
          shelf.children[i]?.querySelector('button')?.focus()
          toast(clone?'已制作同密码的加密副本。':'项目名已更新。','success')
        }
      }catch(e){error.textContent=explain(e)}
      finally{lock(false)}
    }
    name.input.oninput=()=>{error.textContent='';lock(false)}
    name.input.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing&&!rename.disabled){e.preventDefault();update(false)}
    }
    m.body.append(name.row,infoBox,error)
    m.footer.classList.add('project-manage-actions')
    m.footer.append(remove,copy,rename)
    name.input.focus();name.input.select()
  }
  const row=info=>{
    const entry=el('div','project-item'),open=button('打开 '+info.name,{cls:'project-open',iconOnly:true,onClick:()=>unlock(info)})
    const contents=el('span'), image=el('i')
    image.innerHTML=icon('lock',20)
    const label=new Date(info.updated).toLocaleString('zh-CN',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
    contents.append(projectTitle(info.name),el('small',null,label+' · '+size(info.bytes)))
    open.append(image,contents)
    const settings=button('管理项目 '+info.name,{cls:'btn ghost icon-btn',iconOnly:true,glyph:'settings',title:'改名、制作副本或删除',onClick:()=>manage(info)})
    const save=button('下载 '+info.name,{cls:'btn ghost icon-btn',iconOnly:true,glyph:'download',onClick:async()=>{
      try{
        const blob=await readProject(info)
        if(d.signal.aborted)return
        const link=el('a','btn small','保存文件')
        download(link,blob,info.name,d.signal)
        save.replaceWith(link);link.focus();link.click()
      }catch(e){alert.textContent=explain(e)}
    }})
    entry.append(open,save,settings);return entry
  }
  function render(){
    const visible=shelfView(records,query.value,order)
    const bytes=records.reduce((total,info)=>total+info.bytes,0)
    bar.hidden=stats.hidden=!records.length
    count.textContent=query.value.trim()?'找到 '+visible.length+' 个项目':'共 '+records.length+' 个项目 · '+size(bytes)
    if(!records.length){
      const empty=el('div','project-empty')
      empty.innerHTML=icon('folder',32)
      empty.append(el('strong',null,'还没有保存在这里的项目'),el('p',null,'在编辑器中选择「保存项目」，即可在这里继续编辑。'))
      shelf.replaceChildren(empty)
      return
    }
    if(!visible.length){
      const empty=el('div','project-empty')
      empty.append(el('strong',null,'没有匹配的项目'),button('清空搜索',{onClick:()=>{query.value='';render();query.focus()}}))
      shelf.replaceChildren(empty);return
    }
    shelf.replaceChildren(...visible.map(row))
  }
  const epoch=scopeEpoch()
  const usable=()=>!d.signal.aborted&&epoch===scopeEpoch()&&scopeId()!=='locked'
  async function load(background=false){
    const seq=++requests
    try{
      const fresh=await listProjects()
      if(!usable()||seq!==requests)return
      if(background&&!alert.textContent&&shelf.childElementCount&&fresh.length===records.length&&
         fresh.every((r,i)=>r.id===records[i].id&&r.revision===records[i].revision))return
      const active=document.activeElement
      const previous=[...shelf.children].findIndex(row=>row.contains(active))
      const focused=previous<0?null:shelfView(records,query.value,order)[previous]
      const action=focused?[...shelf.children[previous].children].indexOf(active):0
      records=fresh;alert.textContent='';render()
      if(previous>=0&&document.activeElement===document.body){
        const next=shelfView(records,query.value,order).findIndex(row=>row.id===focused?.id)
        const li=shelf.children[next<0?Math.min(previous,shelf.childElementCount-1):next]
        const focus=li?.children[action]?.matches('button')?li.children[action]:li?.querySelector('button')
        ;(focus||choose).focus({preventScroll:true})
      }
    }catch{
      if(usable()&&seq===requests){
        shelf.replaceChildren();bar.hidden=stats.hidden=true;records=[]
        alert.textContent='项目列表未能载入。请选择「打开项目文件」导入 .scrollink 文件。'
      }
    }
  }
  function reconcile(){
    const html=document.documentElement
    if(usable()&&!document.hidden&&!html.hasAttribute('data-verifying')&&!html.hasAttribute('data-exiting'))load(true)
  }
  const stop=onLibraryChange(remote=>{if(remote)reconcile()})
  const leave=subscribeScope(()=>d.close(true))
  d.signal.addEventListener('abort',()=>{leave();stop()},{once:true})
  window.addEventListener('focus',reconcile,{signal:d.signal})
  choose.focus();load()
  return d
}
