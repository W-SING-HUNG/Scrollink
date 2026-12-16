import {el,button,dialog,toast,confirmAction} from './ui.js'
import {castTimeline} from './cast-edit.js'
import {castReader} from './cast-reader.js'
import {scopeId,subscribeScope} from './account-scope.js'
import {openPlacement} from './cast-place.js'
import {drawMini} from './panels.js'
import {collectCast,prepareReview,chooseOutput,groupTitle,syncCaptionDefaults,moveOccurrence,finishCast} from './cast-model.js'

function press(node,value){node.setAttribute('aria-pressed',String(!!value))}
function named(tag,cls,label) {
  const target=el(tag,cls)
  target.setAttribute('aria-label',label)
  return target
}
function check(label){
  const node=el('label','cast-check'),input=el('input')
  input.type='checkbox'
  const span=el('span',null,label)
  node.append(input,span)
  return {node,input,span}
}
const fixedText=n=>!!n.prior
function nameRows(draft){return draft.names.filter(n=>!n.plain&&n.icon.enabled&&!fixedText(n))}
const textOn=n=>!!n.prior||n.enabled&&(n.plain||n.icon.enabled)
function checkedState(box,rows) {
  const n=rows.filter(v=>v.enabled).length
  box.disabled=!rows.length
  box.checked=!!n&&n===rows.length
  box.indeterminate=n>0&&n!==rows.length
}
function toggleAll(rows,on) {for(const row of rows)row.enabled=on}

// The contact sheet is a second view of the same pending draft. Never offer
// a route to remove or peek through an existing mask via the cast dialog.
function inspectPositions({doc,draft,tab,unselected,onDone}){
  const pop=dialog({title:'核对位置',className:'cast-inspect',width:736})
  const {body,footer,close,signal}=pop
  const tabs=el('div','cast-review-tabs')
  const av=button('头像',{cls:'cast-tab',onClick:()=>show('icons')})
  const nm=button('昵称',{cls:'cast-tab',onClick:()=>show('names')})
  const qr=button('图码',{cls:'cast-tab',onClick:()=>show('codes')})
  const all=check('全选新增')
  let reveal
  const scope=el('div','cast-review-scope')
  const focus=named('select','cast-assign','筛选头像分组')
  const unchecked=new Set(draft.icons.filter(r=>!r.enabled))
  let filter=unselected&&unchecked.size?'?':''
  const include=row=>filter==='?'?unchecked.has(row):!filter||row.label===filter
  function updateGroups(){
    if(filter&&filter!=='?'&&!draft.cast.has(filter))filter=''
    const groupCounts=new Map()
    for(const row of draft.icons)groupCounts.set(row.label,(groupCounts.get(row.label)||0)+1)
    const add=(id,text)=>{const opt=el('option',null,text);opt.value=id;focus.append(opt)}
    focus.replaceChildren()
    add('','全部头像')
    if(unchecked.size)add('?','本次待核对 · '+unchecked.size+' 处')
    for(const [id,n] of groupCounts)add(id,groupTitle(draft,draft.cast.get(id))+' · '+n+' 处')
    focus.value=filter
  }
  scope.append(focus)
  focus.onchange=()=>{filter=focus.value;show('icons')}
  tabs.append(av,nm,qr,all.node)
  const labels=()=>draft.names.filter(n=>!n.qr),codes=()=>draft.names.filter(n=>n.qr)
  av.hidden=!draft.icons.length
  nm.hidden=!labels().length;qr.hidden=!codes().length
  const note=el('p','cast-small'),grid=el('div','cast-reviews')
  const count=el('span','cast-footer-count')
  footer.append(count,button('返回批量匿名',{cls:'btn primary',onClick:()=>close()}))
  body.append(tabs,scope,note,grid)
  const rows=()=>tab==='codes'?codes().filter(n=>!n.prior):tab==='names'?labels().filter(n=>(n.plain||n.icon.enabled)&&!fixedText(n)):draft.icons.filter(r=>!r.prior&&include(r))
  function summary(){
    const enabled=draft.icons.filter(r=>r.enabled).length
    const names=labels().filter(textOn).length,qrOn=codes().filter(textOn).length
    av.textContent='头像 '+enabled+'/'+draft.icons.length
    nm.textContent=(labels().some(n=>n.plain)?'文字 ':'昵称 ')+names+'/'+labels().length
    qr.textContent='图码 '+qrOn+'/'+codes().length
    count.textContent='已选 '+(enabled+names+qrOn)+' 处'
    const candidates=rows()
    all.node.hidden=!candidates.length
    all.span.textContent=tab==='icons'&&filter?'全选本组':'全选新增'
    checkedState(all.input,candidates)
  }
  function show(name,focus,adjusted=false){
    const pos=body.scrollTop
    tab=name
    scope.hidden=name!=='icons'||draft.cast.size<2&&!unchecked.size
    if(!scope.hidden)updateGroups()
    press(av,name==='icons');press(nm,name==='names');press(qr,name==='codes')
    note.textContent=name==='codes'?'检查完整图码和四周边缘。':
      name==='names'?'核对昵称文字；选择头像时可一并选择昵称，点击裁切可调整范围。':
      '相同头像可手动拆组。点击裁切图标调整遮挡范围。'
    const fragment=document.createDocumentFragment()
    const source=name==='codes'?codes():name==='names'?labels():draft.icons
    const wideMenu=source.length*draft.cast.size>2400
    let restore
    source.forEach((row,i)=>{
      if(name==='icons'&&!include(row))return
      const nameRow=name!=='icons',actor=draft.cast.get(nameRow?row.icon?.label:row.label)
      const block=el('div','cast-review-item')
      const image=el('canvas'),pick=named('input',null,(row.qr?'图码':row.plain?'实色文字':nameRow?'昵称':'头像')+'第 '+(i+1)+' 处')
      const target=el('label','cast-photo')
      pick.type='checkbox'
      pick.checked=nameRow?fixedText(row)||row.enabled&&(row.plain||row.icon.enabled):row.enabled
      pick.disabled=nameRow?fixedText(row)||!row.plain&&!row.icon.enabled:!!row.prior
      const info=el('div','cast-review-line')
      const id=el('span',null,String(i+1).padStart(2,'0')+(row.prior?' · 已遮':''))
      block.dataset.selected=String(pick.checked)
      pick.addEventListener('change',()=>{
        row.enabled=pick.checked;reveal=row.box
        block.dataset.selected=String(pick.checked)
        summary()
      })
      target.append(image,pick)
      if(row.prior)info.append(id)
      else {
        const tune=button(id.textContent,{cls:'cast-tune',glyph:'crop',size:15,
          disabled:nameRow&&!row.plain&&!row.icon.enabled,
          title:'调整第 '+(i+1)+' 处'+(row.qr?'图码':nameRow?'文字':'头像')+'范围',
          onClick:()=>openPlacement({doc,draft,adjust:row,onDone:()=>{
            if(!signal.aborted){reveal=row.box;show(name,i,true)}
          }})})
        tune.setAttribute('aria-label',tune.title)
        info.append(tune)
        if(i===focus&&adjusted)restore=tune
      }
      if(nameRow){
        info.append(el('strong',null,row.plain?'实色遮挡':row.icon.enabled?groupTitle(draft,actor):'头像未选'))
      }else{
        const select=named('select','cast-assign','第 '+(i+1)+' 处的分组')
        function fill(expand=true){
          const actors=expand?[...draft.cast.values()]:[actor]
          select.replaceChildren()
          for(const a of actors){
            const op=el('option',null,(draft.output==='roles'?a.alias+' · ':'')+groupTitle(draft,a))
            op.value=a.alias;select.append(op)
          }
          const add=el('option',null,'新建分组')
          add.value='';select.append(add)
          select.value=row.label
        }
        fill(!wideMenu)
        if(wideMenu){
          const expand=()=>{if(select.options.length<draft.cast.size+1)fill()}
          select.onpointerdown=expand;select.onfocus=expand
        }
        select.onchange=()=>{
          moveOccurrence(draft,row,select.value);filter='';reveal=row.box
          draft.active=i;draft.focusText=undefined
          show('icons',i)
        }
        info.append(select)
        if(i===focus&&!adjusted)restore=select
      }
      block.append(target,info)
      fragment.append(block)
      const {x,y,w,h}=row.box
      const pad=Math.max(2,Math.round(h*.18))
      const left=Math.max(0,x-pad),top=Math.max(0,y-pad)
      const width=Math.min(doc.layout.width,x+w+pad)-left,height=Math.min(doc.layout.height,y+h+pad)-top
      drawMini(image,doc,{x:left,y:top,w:width,h:height},250,128)
    })
    grid.replaceChildren(fragment)
    summary()
    if(focus!=null){
      body.scrollTop=pos;restore?.focus({preventScroll:true})
    }else body.scrollTop=0
  }
  all.input.onchange=()=>{toggleAll(rows(),all.input.checked);show(tab)}
  show(tab)
  signal.addEventListener('abort',()=>onDone(reveal),{once:true})
}

function editor(pop,doc,draft,onApply,selectedId) {
  const {body,footer,signal,close}=pop
  const timeline=castTimeline(draft)
  const screen=el('div','cast-work'),stage=el('div','cast-preview')
  const tools=el('div','cast-tools')
  const localMenu=el('div','cast-local-menu')
  const undo=button('撤销此次修改',{cls:'btn ghost icon-btn small',glyph:'undo',iconOnly:true,onClick:()=>travel(false)})
  const redo=button('重做此次修改',{cls:'btn ghost icon-btn small',glyph:'redo',iconOnly:true,onClick:()=>travel(true)})
  const compare=button('按住对比',{cls:'btn ghost small cast-compare',glyph:'eye',size:16,
    title:'按住看修改前，已应用的遮挡仍会保留'})
  localMenu.append(undo,redo,compare)
  pop.header.insertBefore(localMenu,pop.header.lastChild)

  const modes=named('div','cast-tabs cast-modes','头像处理方式')
  modes.setAttribute('role','group')
  const formats=draft.originalOutput==='roles'?['roles','letters','solid']:['letters','solid']
  const modeButtons=formats.map(key=>{
    const control=button({roles:'保留原样',solid:'实色',letters:'代号'}[key],{cls:'cast-tab',onClick:()=>{
      if(draft.output===key)return
      chooseOutput(draft,key)
      refresh()
    }})
    modes.append(control)
    return control
  })
  const actors=el('section','cast-actors')
  const groupTitle=el('strong')
  const inspect=button('核对位置',{cls:'cast-link',onClick:()=>review('icons')})
  const heading=el('div','cast-heading')
  heading.append(groupTitle,inspect)
  const help=el('p','cast-small')
  const skipped=button('',{cls:'cast-link cast-skipped',onClick:()=>review('icons',true)})
  actors.append(heading,modes,help,skipped)
  const names=check('遮住重复昵称')
  const qr=check('实色遮住图码')
  const options=el('section','cast-options')
  const nameLine=el('div','cast-option')
  const qrLine=el('div','cast-option')
  const reviewNames=button('核对昵称',{cls:'cast-link',onClick:()=>review('names')})
  const reviewCodes=button('核对图码',{cls:'cast-link',onClick:()=>review('codes')})
  nameLine.append(names.node,reviewNames)
  qrLine.append(qr.node,reviewCodes)
  options.append(nameLine,qrLine)
  names.input.onchange=()=>{
    const rows=nameRows(draft)
    toggleAll(rows,names.input.checked)
    refresh()
  }
  qr.input.onchange=()=>{
    const rows=draft.names.filter(n=>n.qr&&!n.prior)
    toggleAll(rows,qr.input.checked)
    draft.focusText=qr.input.checked?rows[0]?.id:undefined
    refresh()
    reader.reveal(rows[0]?.box)
  }
  const manual=el('div','cast-manual')
  const alert=el('p','cast-small')
  const add=button('手动补漏',{cls:'btn small cast-add',glyph:'plus',size:16,onClick:place})
  manual.append(alert,add)
  tools.append(actors,options,manual)

  const controls=named('div','cast-tabs cast-views','图片大小')
  controls.setAttribute('role','group')
  const position=el('span','cast-small cast-read-position')
  const summary=el('span','cast-footer-count')
  summary.setAttribute('aria-live','polite')
  const action=button('应用匿名',{cls:'btn primary cast-primary',onClick:()=>{
    const result=finishCast(doc,draft)
    if(!close(true))return
    if(result.added||result.updated)onApply(result)
  }})
  footer.replaceChildren(controls,position,summary,action)
  screen.append(stage,tools)
  body.replaceChildren(screen)
  pop.dialog.classList.add('is-ready')
  const reader=castReader({doc,stage,signal,controls,compare,position})
  function revealAdded(){
    const text=draft.names.find(n=>n.id===draft.focusText)
    reader.reveal(text?.box||draft.icons[draft.active]?.box)
  }
  function place(){
    openPlacement({doc,draft,initialKind:'name',focusY:reader.center().y,onDone:()=>{
      if(signal.aborted)return
      refresh();revealAdded()
    }})
  }
  function review(tab,unselected=false){
    inspectPositions({doc,draft,tab,unselected,onDone:reveal=>{
      if(signal.aborted)return
      refresh()
      if(reveal)reader.reveal(reveal)
    }})
  }
  function travel(forward){
    if(!(forward?timeline.redo():timeline.undo()))return
    refresh()
    if(document.activeElement===document.body||document.activeElement===pop.dialog){
      (forward?undo:redo).focus({preventScroll:true})
    }
  }
  pop.dialog.addEventListener('keydown',ev=>{
    if(ev.defaultPrevented||ev.isComposing||!(ev.ctrlKey||ev.metaKey)||ev.altKey)return
    const key=ev.key.toLowerCase()
    if(key!=='z'&&key!=='y')return
    ev.preventDefault();ev.stopPropagation()
    travel(key==='y'||ev.shiftKey)
  })
  pop.hasEdits=()=>timeline.changed
  function refresh(){
    syncCaptionDefaults(draft)
    timeline.checkpoint()
    undo.hidden=!timeline.canUndo;redo.hidden=!timeline.canRedo
    const hasActors=draft.icons.length>0
    const enabled=draft.icons.filter(row=>row.enabled).length
    const missed=draft.icons.length-enabled
    const textRows=draft.names.filter(n=>!n.qr),codes=draft.names.filter(n=>n.qr)
    const countNames=textRows.filter(textOn).length,countQR=codes.filter(textOn).length
    const available=nameRows(draft),plain=textRows.some(n=>n.plain)
    const openCodes=codes.filter(n=>!n.prior)
    actors.hidden=!hasActors
    groupTitle.textContent='头像 '+enabled+(missed?' / '+draft.icons.length:'')+' 处'
    modeButtons.forEach((b,i)=>press(b,draft.output===formats[i]))
    skipped.hidden=!missed
    skipped.textContent='另有 '+missed+' 处未选，点此核对'
    help.textContent=draft.output==='roles'?'保留旧项目的头像与短名。':
      draft.output==='solid'?'以不透明色块盖住头像。':'相同头像用同一代号。'
    nameLine.hidden=!textRows.length
    names.span.textContent=available.length?'遮住 '+available.length+(available.some(n=>n.manual)?' 处昵称':' 处重复昵称'):
      countNames?(plain?'已遮住 '+countNames+' 处文字':'已遮住 '+countNames+' 处昵称'):'先选择对应头像'
    reviewNames.textContent=plain?'核对文字':'核对昵称'
    reviewNames.hidden=reviewCodes.hidden=hasActors
    checkedState(names.input,available)
    names.node.classList.toggle('is-fixed',!available.length)
    qrLine.hidden=!codes.length
    qr.node.classList.toggle('is-fixed',!openCodes.length)
    qr.span.textContent=openCodes.length?'实色遮住 '+openCodes.length+' 处图码':'已遮住 '+codes.length+' 处图码'
    checkedState(qr.input,openCodes)
    options.hidden=qrLine.hidden&&nameLine.hidden
    alert.textContent=hasActors?'群名、引用、@ 和号码需手动检查。':codes.length?'请核对图码边缘。姓名、编号需手动遮挡。':
      textRows.length?'请核对文字范围，可继续补选。':'未找到明显头像或图码，可手动补选。'
    const result=finishCast(doc,draft)
    const total=result.added+result.updated
    summary.textContent=[hasActors?'头像 '+enabled:'',textRows.length?(plain?'文字 ':'昵称 ')+countNames:'',codes.length?'图码 '+countQR:''].filter(Boolean).join(' · ')
    action.textContent=total?'应用 '+total+' 处':'完成'
    action.disabled=!total&&!result.masks.length
    reader.update(result)
  }
  refresh()
  const selected=selectedId&&doc.masks.find(m=>m.id===selectedId)
  if(selected)reader.reveal(selected)
  else if(!draft.icons.length)reader.reveal(draft.names.find(n=>n.qr)?.box)
  reader.focus()
}

export async function openCast({doc,ui,onApply,selectedId,initialMode}){
  if(!doc?.layout||scopeId()==='locked')return
  let asking=false
  const pop=(ui?.dialog||dialog)({title:'批量匿名',className:'cast-dlg',width:1350,onBeforeClose:()=>{
    if(!pop.hasEdits?.())return true
    if(!asking){
      asking=true
      confirmAction({title:'放弃未应用的遮挡？',message:'关闭后将丢弃未应用的修改。',
        ok:'放弃修改',cancel:'继续编辑',danger:true}).then(yes=>{asking=false;if(yes)pop.close(true)})
    }
    return false
  }})
  const {body,footer,signal,close}=pop
  const owner=scopeId()
  // A temporary connectivity lock must not discard edits. The workspace
  // curtain hides every editor until its original account is confirmed.
  const unsubscribe=subscribeScope(next=>{
    if(next==='locked')return
    if(next!==owner)close(true)
    else pop.onResume?.()
  })
  signal.addEventListener('abort',unsubscribe,{once:true})
  const status=el('div','cast-loading')
  const label=el('strong',null,'正在查找头像和图码…')
  const progress=el('progress','sl-progress-bar')
  progress.max=1;progress.value=0
  progress.setAttribute('aria-label','本地查找进度')
  status.append(label,progress)
  body.append(status)
  footer.append(button('取消',{onClick:()=>close()}))
  try{
    const draft=await collectCast(doc,{selectedId,signal,onProgress:value=>{
      progress.value=value
      label.textContent=value<.56?'正在查找头像和图码…':value<.75?'正在按图案分组…':'正在检查左侧重复昵称…'
    }})
    if(signal.aborted)return
    prepareReview(doc,draft,initialMode)
    editor(pop,doc,draft,onApply,selectedId)
  }catch(e){
    if(signal.aborted||e?.name==='AbortError')return
    close()
    ;(ui?.toast||toast)('查找未完成。请减少图片数量，或手动添加遮挡。','error')
  }
}
