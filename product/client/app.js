import {installMotion} from './motion.js'
import {installKinetic} from './kinetic.js'
import {installFinish} from './app-finish.js'
import {cropTryout,tryoutMasks} from './tryout.js'
import {mountWorkbench} from './workbench.js'
import {createReviewBridge} from './review-bridge.js'
import {clubSteps,showClubProof,exampleMemory} from './club-kit.js'
import {bootWorkspace,showAccount} from './account.js'
import {scopeId,scopeEpoch} from './account-scope.js'
import {maskIndex} from './mask-index.js'
import {bindCanvasToolbar,searchActions,showHistory} from './navigation.js'
import {renderMarkInspector} from './mark-tools.js'
import {openCast} from './cast.js'
import {roleLabel,drawRole} from './roles.js'
import {openDesign} from './design-ui.js'
import {themes} from './design.js'
import {openExcerpt,createExcerptSnapshot} from './excerpt.js'
import {showSave,showLibrary} from './projects.js'
import {uid,clamp,documentState,editAlias,hiddenMasks,rebuild,resetCoverFrame,createHistory,paintScene,paintMask,sourcePreviewKey,MASK_COLORS,needsReview,normalizeRect,formatPixels} from './core.js'
import {pixelBudget,inspectFiles,decodePlan} from './imports.js'
import {icon,button,el,ui,closeAllDialogs,confirmAction,toast,progressUI} from './ui.js'
import {localInfo,openCandidates,openTrim,drawMini} from './panels.js'
import {examples,loadExample} from './examples.js'
import {showExampleBook} from './example-book.js'
import {detectSeams} from './stitch.js'
import {seamProof} from './seam-proof.js'
import {openSeamEditor} from './seams.js'
import {findMatches,groupAvatars} from './privacy.js'
import {suggestNames} from './nickname.js'
import {inkFor,aliasColor} from './aliases.js'
import {createStage} from './stage.js'
import {openHelp} from './help.js'
import {openExport} from './export.js'

const $=selector=>document.querySelector(selector)
const $$=selector=>Array.from(document.querySelectorAll(selector))
const dom={home:$('#home'),studio:$('#studio'),files:$('#import-files'),sources:$('#source-list'),inspect:$('#inspect-content'),stage:$('#stage'),hint:$('#editing-hint')}
const narrow=matchMedia('(max-width: 1030px)')
const hist=createHistory(null,64,pixelBudget()*1.5)
let doc=null, busy=null, stage, projectId='', drawer='', lastDrawerOwner
let tab='seams', tool='hand', color=MASK_COLORS[0], selectedId=null, selectedSeam=null, selectedFrame=null, showSeams=true, fileMode='append'
let dismissedHints=new Set(),selectedMarkId=null,stored=null,lastSaved=null
let recent=null,creation=null,returnControl=null
const sampleStates=exampleMemory()
const syncToolbar=bindCanvasToolbar($('.workspace-tools'))
const hasUnsaved=()=>sampleStates.changed(doc,lastSaved)
const modalOpen=()=>!!document.querySelector('dialog[open]')
const guarded=()=>scopeId()==='locked'||!!busy||modalOpen()
const currentSample=()=>doc?.sample&&examples.find(s=>s.id===doc.sample)
const actionButton=(name,label,props={})=>{
  const node=button(label,props);node.dataset.act=name;return node
}
const report=error=>{
  if(error?.name==='AbortError')return
  if(error?.message&&/[\u3400-\u9fff]/.test(error.message))toast(error.message,'error')
  else toast('处理未完成。请减少图片数量后重试。','error')
}
function headerCount(id,count){$('#'+id).textContent=count}
function updateStage(){
  if(!doc){stage.update({layout:null});return}
  stage.update({
    layout:doc.layout,seams:doc.layout.seams,masks:doc.masks,marks:doc.marks||[],selectedMarkId,
    tool,color,selectedId,selectedSeam,showSeams,guides:[],busy:!!busy,documentId:projectId
  })
}
function setBusy(value){
  busy=value
  for(const root of [dom.studio,dom.home])root.inert=!!value
  updateStage()
}
async function work(caption,job){
  if(busy)return
  const prior=document.activeElement
  const controller=new AbortController()
  setBusy(controller)
  const {signal}=controller
  let p,last=0,lastTitle=caption
  const cancel=()=>controller.abort()
  const timer=setTimeout(()=>{
    p=progressUI(lastTitle,cancel)
    p.update(last,lastTitle)
  },180)
  function notify(value,title){
    last=value;if(title)lastTitle=title
    p?.update(value,lastTitle)
  }
  try{
    const result=await job(signal,notify)
    if(signal.aborted)throw new DOMException('已取消','AbortError')
    return result
  }catch(e){report(e)}
  finally{
    clearTimeout(timer);p?.remove();setBusy(null)
    if(prior?.isConnected && document.activeElement===document.body)prior.focus({preventScroll:true})
  }
}
function refresh({sources=true}={}){
  if(!doc)return
  const {frames,layout,seams,masks}=doc
  const sample=currentSample()
  if(!masks.some(m=>m.id===selectedId))selectedId=null
  if(!frames.some(f=>f.id===selectedFrame))selectedFrame=null
  if(!layout.seams[selectedSeam])selectedSeam=null
  if(!doc.marks?.some(m=>m.id===selectedMarkId))selectedMarkId=null
  const title=stored?.name||sample?.title||'未命名作品'
  $('#project-name').textContent=title
  $('#project-name').title=title
  const dirty=hasUnsaved(),status=$('#save-indicator'),save=$('.save-trigger')
  const label=doc===lastSaved?'已保存':dirty?'未保存':''
  if(status.textContent!==label)status.textContent=label
  status.hidden=!label
  status.classList.toggle('up-to-date',doc===lastSaved)
  save.classList.toggle('unsaved',dirty)
  save.classList.toggle('saved-here',doc===lastSaved)
  dom.studio.dataset.toolMode=tool
  syncFinish()
  $('#sample-label').hidden=!sample
  $('[data-act=undo]').disabled=!hist.canUndo
  $('[data-act=redo]').disabled=!hist.canRedo
  headerCount('source-count',frames.length)
  for(const id of ['seams-count','dock-seam-count'])headerCount(id,seams.length)
  headerCount('marks-count',doc.marks?.length||0)
  headerCount('masks-count',masks.length)
  const countButton=$('.ink-status')
  countButton.hidden=!(masks.length||seams.length)
  countButton.dataset.act=masks.length?'show-masks':'seam-list'
  countButton.textContent=masks.length?masks.length+' 处遮挡':seams.length+' 处接缝'
  countButton.title=masks.length?'查看遮挡列表':'查看与调整接缝'
  countButton.setAttribute('aria-label',countButton.textContent+'，'+countButton.title)
  const pending=seams.filter(needsReview).length
  const seamTool=$('.tool-seams')
  seamTool.hidden=!seams.length
  seamTool.classList.toggle('has-review',!!pending)
  seamTool.setAttribute('aria-label',pending?'接缝，'+pending+' 处待检查':'接缝')
  seamTool.title=pending?'有 '+pending+' 处接缝待检查':'查看与调整接缝'
  $('#dock-seam-count').textContent=pending||seams.length
  $('#seams-count').classList.toggle('pending',seams.some(needsReview))
  $('#dimension-label').textContent=formatPixels(layout.width)+' × '+formatPixels(layout.height)+' px'
  $('.sources-pane [data-act=import]').disabled=frames.length>=24
  $$('.workspace-tools [data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===tool))
  syncToolbar()
  $$('.inspect-tabs [data-tab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===tab))
  updateStage()
  if(sources)renderSources()
  for(const n of dom.sources.querySelectorAll('[data-joint]'))n.classList.toggle('is-active',Number(n.dataset.joint)===selectedSeam)
  renderInspector()
  updateHint()
}
function updateHint(){
  if(!doc)return
  const message=tool==='mark'?'点按放置或拖画。隐私请用遮挡。':tool==='match'?'框住一个头像或名字，查找其他相似位置':tool==='mask'?'拖出矩形遮挡，选中后可移动或调整大小':''
  dom.hint.hidden=!message||!!selectedId||!!selectedMarkId||tool==='mark'&&!!doc.marks.length||dismissedHints.has(tool)
  dom.hint.querySelector('span').textContent=message
}
function closeDrawer(restoreFocus=false){
  drawer=''
  delete dom.studio.dataset.drawer
  $('#sources-pane').inert=narrow.matches
  $('#inspect-pane').inert=true
  $('.workspace').inert=false
  if(restoreFocus&&lastDrawerOwner?.isConnected)lastDrawerOwner.focus({preventScroll:true})
  lastDrawerOwner=null
}
function showDrawer(which){
  const show=which!=='sources'||narrow.matches
  if(!show){closeDrawer();return}
  lastDrawerOwner=document.activeElement
  drawer=which
  dom.studio.dataset.drawer=which
  $('#sources-pane').inert=which!=='sources'
  $('#inspect-pane').inert=which!=='inspect'
  $('.workspace').inert=true
  $('#'+which+'-pane .drawer-close').focus({preventScroll:true})
}
function chooseTab(next,open=false){
  if(tab!==next){tab=next;dom.inspect.scrollTop=0}
  if(open)showDrawer('inspect')
  refresh({sources:false})
}
function useTool(next){
  if(!doc||guarded())return
  tool=next
  if(tool!=='mark')selectedMarkId=null
  if(tool==='mark'){selectedId=selectedSeam=null;tab='marks'}
  else if(tool!=='hand'||tab==='marks'){tab='masks';selectedSeam=null}
  closeDrawer()
  refresh({sources:false})
  $('#stage .sl-mat')?.focus({preventScroll:true})
}
function openDocument(state,info=null){
  selectedMarkId=null;stored=info;lastSaved=info?state:null
  projectId=uid('project')
  maskListKey='all';maskPage=0;listAnchor=null
  proofs.reset()
  hist.reset(state);doc=state
  selectedId=selectedSeam=selectedFrame=null
  tab=state.seams.length?'seams':'masks'
  tool='hand';color=MASK_COLORS[0];showSeams=true
  dismissedHints.clear()
  dom.home.hidden=true;dom.studio.hidden=false
  document.body.classList.add('is-editing')
  document.title='整理对话 · 叠影 Scrollink'
  closeDrawer()
  window.scrollTo(0,0)
  dom.inspect.scrollTop=dom.sources.scrollTop=0
  refresh()
  $('#stage .sl-mat')?.focus({preventScroll:true})
}
function commit(next){
  proofs.reset()
  doc=hist.push(next)
  refresh()
}
function applyGeometry(frames,seams,trim,adding=false){
  const {next,clipped,extra}=rebuild(doc,frames,seams,trim)
  const removed=(doc.marks?.length||0)-next.marks.length
  if(adding)next.sample=null
  commit(next)
  if(next.excerptReset)toast('原图已更新，请重新选段。')
  else if(removed)toast('已移除裁切范围外的 '+removed+' 个标注。可撤销。')
  else if(next.marks.length)toast('已保留标注，请复查标注与遮挡位置。')
  else if(clipped)toast('部分遮挡随裁切或移除而改变，请重新检查。可撤销。')
  else if(extra)toast('已同步遮挡重新出现的 '+extra+' 处内容，请复查。')
  else if(next.masks.length)toast('已保留遮挡，请检查新显示的内容。')
}
function undoRedo(direction){
  if(!doc||guarded())return
  const isUndo=direction==='undo'
  if(isUndo?!hist.canUndo:!hist.canRedo)return
  proofs.reset()
  doc=hist[direction]()
  selectedId=selectedSeam=selectedMarkId=null
  refresh()
  toast(isUndo?'已撤销':'已重做')
}
async function askReplace(){
  if(!hasUnsaved())return true
  return confirmAction({title:'替换当前作品？',message:'替换后将丢弃当前未保存的编辑。',ok:'替换当前作品',cancel:'继续编辑'})
}
async function leaveEditor(action){
  if(!doc||guarded())return
  const isHome=action==='home'
  if(hasUnsaved()&&!await confirmAction({title:isHome?'返回工作台？':'清空工作区？',message:isHome?'未保存的编辑将丢失。':'未保存的编辑将丢失。已保存的项目和设备上的原图会保留。',ok:isHome?'返回工作台':'确认清空',cancel:'继续编辑',danger:true}))return
  const target=returnControl,wasRecent=target?.matches('.recent-entry')||target?.closest('#recent-root'),id=stored?.id
  resetWorkspace()
  window.scrollTo(0,0)
  const first=$('#desk-heading')
  const origin=target?.isConnected&&!target.disabled&&!target.closest('[hidden]')?target:first
  origin.focus({preventScroll:true})
  origin.scrollIntoView({block:'nearest'})
  await recent?.refresh()
  if(!doc&&!guarded()&&wasRecent&&id&&(document.activeElement===origin||document.activeElement===document.body))recent?.focusProject(id)
}
function resetWorkspace(){
  returnControl=null
  busy?.abort()
  closeAllDialogs()
  closeDrawer()
  proofs.reset()
  doc=hist.reset(null);stored=lastSaved=selectedMarkId=selectedFrame=selectedId=selectedSeam=null
  updateStage()
  dom.sources.replaceChildren();dom.inspect.replaceChildren();dom.files.value=''
  dom.studio.hidden=true;dom.home.hidden=false
  document.body.classList.remove('is-editing')
  document.title='工作台 · 叠影 Scrollink'
  $('#sl-toast')?.remove()
  $('#drop-overlay').hidden=true
}
async function readExample(id){
  const epoch=scopeEpoch()
  const state=await work('正在打开示例',async(signal,notify)=>{
    const frames=await loadExample(id,{signal})
    const seams=await detectSeams(frames,{signal,onProgress:n=>notify(n,'正在对齐截图')})
    return documentState({frames,seams,sample:id})
  })
  if(!state||guarded()||scopeEpoch()!==epoch)return
  sampleStates.remember(state)
  return state
}
async function startSample(id,previewMask=false){
  if(guarded()||!await askReplace()||guarded())return
  const state=await readExample(id)
  if(!state)return
  openDocument(state)
  if(id==='article'&&narrow.matches&&state.seams.length){
    const n=state.seams.filter(needsReview).length
    toast(n?n+' 处接缝待确认，点「接缝」检查。':state.frames.length+' 张已拼接，点「接缝」对照原图。')
  }
  // The optional demonstration selects one fictional avatar. Search, review
  // and masking still use the same pipeline as a hand-drawn rectangle.
  if(previewMask==='cast'){doCast();return state}
  if(previewMask===true&&id==='chat'){
    const seed=addMasks([{x:28,y:270,w:80,h:80}],'manual')
    if(seed)await searchSimilar(seed)
  }
  return state
}
function openBook(){
  if(guarded()||doc)return
  showExampleBook(ui,startSample)
}
// This is the user's intent boundary: starting a project and opening the
// native picker are two distinct decisions, even if the available width is small.
function createProject(){
  if(guarded()||doc)return
  const d=ui.dialog({title:'新建项目',description:'建议相邻截图保留几行重叠内容，便于自动对齐。没有重叠也可拼接。',width:456,className:'desk-create-dialog'})
  creation=d
  d.signal.addEventListener('abort',()=>{if(creation===d)creation=null},{once:true})
  const pick=button('选择截图',{glyph:'image-plus',cls:'desk-file',onClick:()=>{
    if(d.close())chooseFiles('replace')
  }})
  const key=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl'
  const text=el('p','desk-instructions')
  const shield=el('i')
  shield.innerHTML=icon('shield',16)
  text.append(shield,'截图在当前浏览器处理。')
  const formats=el('p','desk-formats')
  formats.append(el('span',null,'静态 PNG、JPG、WebP'),el('span',null,'最多 24 张，每张 ≤ 24 MiB'))
  d.body.append(pick,formats,
    el('p','desk-paste','也可以直接拖入图片，或按 '+key+' + V 粘贴。'),text)
  pick.focus({preventScroll:true})
}
async function editPractice({parts}){
  if(guarded()||doc)return
  const epoch=scopeEpoch()
  const state=await work('正在打开示例',async(signal)=>{
    const [source]=await loadExample('club',{onlyFrame:1,signal})
    try{
      const canvas=cropTryout(source)
      const frame={id:uid('practice'),name:'下雨也去吗.png',canvas,width:canvas.width,height:canvas.height}
      return documentState({frames:[frame],seams:[],sample:'club'})
    }finally{source.canvas.width=source.canvas.height=1}
  })
  if(!state||doc||guarded()||epoch!==scopeEpoch())return
  const masks=tryoutMasks(parts)
  sampleStates.remember(state)
  openDocument(state)
  // The raw crop is a bundled example; the user's masking choices are
  // their first edit. They can undo to the crop, save, or cancel leaving.
  if(masks.length)commit({...state,masks})
}
function chooseFiles(mode){
  if(guarded())return
  fileMode=mode;dom.files.value='';dom.files.click()
}
async function importFiles(raw,mode='append'){
  const files=Array.from(raw)
  if(!files.length||guarded())return
  const append=!!doc&&mode==='append',existing=append?doc.frames:[]
  const plan=await work('正在检查图片',async(signal,onProgress)=>inspectFiles(files,existing,{signal,onProgress}))
  if(!plan)return
  if(!append&&!await askReplace())return
  if(plan.resize&&!await confirmAction({
    title:'统一图片宽度',message:'导入时将等比缩放至 '+formatPixels(plan.width)+' px，保留设备上的原图。',
    ok:'调整并导入',cancel:'取消'
  }))return
  const result=await work('正在读取图片',async(signal,notify)=>{
    const fresh=await decodePlan(plan,{signal,onProgress:n=>notify(.48*n)})
    const both=existing.concat(fresh)
    const affected=append?[existing.at(-1),...fresh]:fresh
    const found=await detectSeams(affected,{signal,onProgress:n=>notify(.48+.52*n,'正在匹配重叠内容')})
    return {frames:both,seams:append?[...doc.seams,...found]:found}
  })
  if(!result)return
  closeDrawer()
  if(append){
    selectedFrame=result.frames[existing.length].id
    tab='seams';applyGeometry(result.frames,result.seams,undefined,true)
    stage.scrollTo(doc.layout.segments[existing.length].y,.25)
    dom.sources.lastElementChild?.scrollIntoView({block:'nearest'})
  }else{
    const state=documentState(result)
    openDocument(state)
  }
  const warnings=doc.seams.filter(needsReview).length
  if(warnings)toast(warnings+' 处接缝待检查。')
}
async function changeOrder(from,to,remove=false){
  if(!doc||guarded()||!doc.frames[from])return
  if(remove&&doc.frames.length===1)return leaveEditor('clear')
  if(!remove&&(from===to||!doc.frames[to]))return
  const frames=[...doc.frames],removed=frames.splice(from,1)[0]
  if(!remove)frames.splice(to,0,removed)
  const existing=new Map(doc.seams.map((s,i)=>[doc.frames[i].id+'/'+doc.frames[i+1].id,s]))
  const result=await work('正在重新对齐',async(signal,notify)=>{
    const seams=[]
    for(let i=0;i<frames.length-1;i++){
      const a=frames[i],b=frames[i+1]
      const pair=existing.get(a.id+'/'+b.id)
      seams.push(pair||(await detectSeams([a,b],{signal,onProgress:n=>notify((i+n)/(frames.length-1))}))[0])
    }
    return seams
  })
  if(!result)return
  const focus=remove?Math.min(from,frames.length-1):to
  selectedFrame=frames[focus].id;selectedSeam=null
  applyGeometry(frames,result)
  // Sorting is not a request to leave the sidebar. Keep keyboard focus
  // on the moved row (or the nearest preview after deletion).
  stage.scrollTo(doc.layout.segments[focus].y,.12,false)
  if(remove&&!doc.masks.length)toast('已移除这张截图，可撤销。')
}
function goFrame(i) {
  const seg=doc.layout.segments[i];if(!seg)return
  const fromDrawer=drawer==='sources'
  closeDrawer();selectedFrame=seg.frame.id
  selectedSeam=null;selectedId=null
  stage.scrollTo(seg.y,0.13)
  refresh()
  if(fromDrawer)$('#stage .sl-mat')?.focus({preventScroll:true})
}
// Reuse only thumbnails currently in the sidebar. No retained cache of
// removed images; a lost canvas is redrawn rather than silently reused.
const thumbKeys=new WeakMap()
function renderSources(){
  const top=dom.sources.scrollTop
  const previous=new Map()
  const active=document.activeElement
  let focus=null
  for(const row of dom.sources.children){
    const mini=row.querySelector('canvas'),key=thumbKeys.get(mini)
    if(key)previous.set(key,mini)
    if(row.dataset.srcId&&row.contains(active))focus={id:row.dataset.srcId,index:Number(row.dataset.frame),action:[...row.querySelectorAll('button')].indexOf(active)}
  }
  const list=document.createDocumentFragment()
  doc.layout.segments.forEach((seg,i)=>{
    const {frame}=seg
    const item=el('div','src-item')
    item.dataset.frame=String(i);item.dataset.srcId=frame.id;item.draggable=true
    item.setAttribute('role','listitem')
    item.classList.toggle('src-selected',frame.id===selectedFrame)
    const preview=button('定位第 '+(i+1)+' 张截图',{cls:'src-preview',iconOnly:true,onClick:()=>goFrame(i)})
    const key=sourcePreviewKey(seg,doc.masks,doc.marks)
    let mini=previous.get(key)
    if(!mini||mini.getContext('2d')?.isContextLost?.()){
      mini=el('canvas')
      try {
        drawMini(mini,doc,{x:0,y:seg.y,w:frame.width,h:seg.h},144,200)
        thumbKeys.set(mini,key)
      }catch{
        mini.width=mini.height=1
        preview.title='缩略图暂不可用，点按定位至原图'
      }
    }
    preview.append(mini,el('span','src-badge',i+1))
    const meta=el('div','src-meta'),name=button(frame.name,{cls:'src-name',title:frame.name,onClick:()=>goFrame(i)})
    const actions=el('div','src-actions')
    for(const [label,glyph,delta] of [['上移','up',-1],['下移','down',1],['移除','trash',0]]){
      const text=label+'第 '+(i+1)+' 张'
      actions.append(button(text,{cls:'btn ghost small icon-btn',glyph,size:16,iconOnly:true,disabled:delta!==0&&!doc.frames[i+delta],onClick:()=>changeOrder(i,i+delta,delta===0)}))
    }
    meta.append(name,el('div','src-size',frame.width+' × '+frame.height),actions)
    const grip=el('span','src-grip');grip.innerHTML=icon('grip',16);grip.title='拖动排序'
    item.append(preview,meta,grip);list.append(item)
    if(doc.seams[i]){
      const s=doc.seams[i],pending=needsReview(s)
      const joint=button(pending?'检查接缝 '+(i+1):'接缝 '+(i+1),{
        glyph:pending?'warning':'slice',size:15,title:'调整第 '+(i+1)+'、'+(i+2)+' 张截图之间的接缝',
        cls:'source-joint'+(pending?' has-review':'')+(i===selectedSeam?' is-active':''),
        onClick:()=>showSeam(i)})
      joint.setAttribute('aria-label','调整第 '+(i+1)+' 处接缝'+(pending?'，待检查':''))
      joint.dataset.joint=i
      list.append(joint)
    }
  })
  dom.sources.replaceChildren(list);dom.sources.scrollTop=top
  if(focus){
    const rows=[...dom.sources.querySelectorAll('[data-src-id]')],same=rows.find(row=>row.dataset.srcId===focus.id)
    const row=same??rows[Math.min(focus.index,rows.length-1)]
    const controls=row?.querySelectorAll('button')
    if(controls?.length){
      // Never repeat a destructive action after deleting a frame.
      const target=same&&controls[focus.action]&&!controls[focus.action].disabled?controls[focus.action]:controls[0]
      target.focus({preventScroll:true})
      if(!same||focus.index!==Number(row.dataset.frame))row.scrollIntoView({block:'nearest'})
    }
  }
}
let dragging=-1
function clearDrag(){
  dragging=-1
  for(const n of dom.sources.children)n.classList.remove('dragging','drop-before','drop-after')
}
dom.sources.addEventListener('dragstart',e=>{
  const row=e.target.closest('[data-frame]');if(!row)return
  dragging=Number(row.dataset.frame)
  e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragging+1))
  row.classList.add('dragging')
})
dom.sources.addEventListener('dragover',e=>{
  if(dragging<0)return
  e.preventDefault()
  for(const n of dom.sources.children)n.classList.remove('drop-before','drop-after')
  const row=e.target.closest('[data-frame]');if(!row)return
  const n=Number(row.dataset.frame)
  if(n!==dragging)row.classList.add(n<dragging?'drop-before':'drop-after')
})
dom.sources.addEventListener('drop',e=>{
  if(dragging<0)return
  e.preventDefault()
  const row=e.target.closest('[data-frame]')
  if(row)changeOrder(dragging,Number(row.dataset.frame))
  clearDrag()
})
dom.sources.addEventListener('dragend',clearDrag)

function showSeam(index){
  if(!doc||guarded()||!doc.seams[index])return
  // Native dialog restoration requires a live, non-inert opener. The seam
  // rows are regenerated below, so leave focus on their permanent trigger.
  const fromDrawer=!!drawer
  closeDrawer(fromDrawer)
  tab='seams';selectedId=null;selectedSeam=index
  refresh({sources:false})
  if(fromDrawer&&document.activeElement===document.body){
    const trigger=$('.ink-status')
    ;(trigger.getClientRects().length?trigger:$('.tool-seams')).focus({preventScroll:true})
  }
  stage.focusSeam(index)
  openSeamEditor({...doc,index,ui,onFocus:i=>{selectedSeam=i;refresh({sources:false});stage.focusSeam(i)},onApply:(seams,i=index)=>{
    selectedSeam=i
    applyGeometry(doc.frames,seams)
    stage.focusSeam(i)
  }})
}
function editEdges(){
  if(!doc||guarded())return
  closeDrawer()
  openTrim({doc,onApply:trim=>{
    const top=trim.top!==doc.trim.top
    applyGeometry(doc.frames,doc.seams,trim)
    stage.scrollTo(top?0:doc.layout.height,top?0:1)
  }})
}
const equalData=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null)
function syncFinish(){
  const {marks,excerpt,design,excerptReset}=doc
  const messages=[]
  if(excerptReset)messages.push('原图已更新，需重新选段')
  else{
    if(excerpt)messages.push((excerpt.mode==='keep'?'只留 ':'剪掉 ')+excerpt.ranges.length+' 段')
    const theme=themes.find(t=>t.key===design?.theme)
    if(theme)messages.push(theme.name+'排版'+(design.cover?'和封面':''))
  }
  $('#finish-status').hidden=!messages.length
  $('#finish-status').classList.toggle('needs-review',!!excerptReset)
  $('#finish-summary').textContent=excerptReset?messages[0]:'成片设置：'+messages.join(' · ')
  $('.tool-excerpt').classList.toggle('is-applied',!!excerpt||!!excerptReset)
  $('.tool-design').classList.toggle('is-applied',!!design)
  $('.tool-mark').classList.toggle('is-applied',!!marks?.length)
}
function plainSnapshot(current){
  return {...current,
    paint:(ctx,r)=>paintScene(ctx,current.layout,current.masks,r,current.marks),
    markRects:(current.marks||[]).map(({x,y,w,h,id})=>({x,y,w,h,id}))}
}
function doExcerpt(initialMode){
  if(!doc||guarded())return
  closeDrawer()
  const current=doc
  const snapshot=plainSnapshot(current)
  const focus=stage.view?.()
  openExcerpt({doc:snapshot,paint:snapshot.paint,ui,initialMode,startY:focus?.canScroll&&focus.progress>.01?focus.center:0,onApply:(excerpt,detail={})=>{
    const toMask=()=>{if(Number.isFinite(detail.reviewAt)){closeDrawer();stage.returnToMask(detail.reviewAt);return true}return false}
    if(!current.excerptReset&&equalData(current.excerpt,excerpt)){toMask();return}
    commit({...current,excerpt,excerptReset:false,design:resetCoverFrame(current.design)})
    if(toMask())return
    toast(excerpt?'已更新成片选段。':'已恢复完整内容。','success')
  }})
}
const proofs=createReviewBridge(current=>createExcerptSnapshot(plainSnapshot(current)))
async function outputSnapshot(){
  if(!doc||guarded())return
  closeDrawer()
  if(doc.excerptReset){
    const proceed=await confirmAction({title:'选段需要更新',message:'原图已变化。使用完整内容后，之前省略的片段会重新出现。',ok:'使用完整内容',cancel:'重新选段',closeResult:null})
    if(proceed===null)return
    if(!proceed){doExcerpt();return}
    commit({...doc,excerptReset:false,design:resetCoverFrame(doc.design)})
  }
  try{return proofs.snapshot(doc)}
  catch(e){report(e)}
}
async function openDownload(initialFormat){
  const snap=await outputSnapshot()
  if(!snap)return
  openExport({...snap,ui,initialFormat,sourceLayout:doc.layout,sample:currentSample()?.id,frameCount:doc.frames.length,onReviewRow:row=>{
    if(!Number.isFinite(row)||!doc)return
    const y=snap.toSource?.(row)??row
    if(!Number.isFinite(y))return
    closeDrawer();stage.returnToMask(y)
  },onReviewSeam:i=>showSeam(i),onReviewMask:id=>focusMask(id),onReviewDesign:(initialTab,delivery)=>doDesign(undefined,initialTab,delivery)})
}
async function doDesign(preset,initialTab,delivery){
  const snapshot=await outputSnapshot()
  if(!snapshot)return
  const apply=design=>{
    if(!equalData(design,doc.design))commit({...doc,design})
  }
  openDesign({doc:snapshot,ui,paint:snapshot.paint,preset,initialTab,delivery,
    onApply:design=>{apply(design);toast(design?'已应用排版。':'已恢复原样。')},
    onExport:(design,format)=>{apply(design);openDownload(format)}
  })
}
function doCast(initialMode){
  if(!doc||guarded())return
  closeDrawer()
  openCast({doc,ui,selectedId,initialMode,onApply:result=>{
    const {masks,coverage,added,updated}=result
    tool='hand';tab='masks';selectedSeam=selectedMarkId=null
    selectedId=result.selectedId
    commit({...doc,masks,coverage})
    if(selectedId)focusMask(selectedId)
    toast('已更新 '+(added+updated)+' 处遮挡。','success')
  }}).catch(report)
}
function saveCurrent(){
  if(!doc||guarded())return
  closeDrawer()
  showSave({doc,previous:stored,title:stored?.name||currentSample()?.title||'叠影作品',onSaved:info=>{
    stored=info;lastSaved=doc;refresh({sources:false})
  }})
}
function library(){
  if(guarded())return
  closeDrawer()
  return showLibrary({hasDoc:hasUnsaved(),
    onRename:(before,after)=>{if(stored?.id===before.id&&stored.revision===before.revision){stored=after;refresh({sources:false})}},
    onDelete:info=>{if(stored?.id===info.id){stored=lastSaved=null;refresh({sources:false})}},
    openDoc:(state,info)=>{openDocument(state,info);toast('已打开项目。','success')}
  })
}
function jumpHistory(index){
  if(!doc||guarded())return
  proofs.reset()
  doc=hist.jump(index)
  selectedId=selectedSeam=selectedMarkId=selectedFrame=null
  refresh()
  $('#stage .sl-mat')?.focus({preventScroll:true})
  toast('已切换编辑记录。')
}
function historyPanel(){
  if(!doc||guarded())return
  closeDrawer()
  showHistory({hist,lastSaved,onJump:jumpHistory})
}
let commands
let maskListKey='all',maskPage=0,listAnchor=null
function findTool(){
  if(guarded())return
  closeDrawer()
  searchActions({inEditor:!!doc,canStitch:!!doc?.seams.length,canCheckNames:!!doc&&doc.masks.filter(isLeftAvatar).length>=2,
    mac:/Mac|iPhone|iPad/.test(navigator.platform),run:async({key,sample})=>{
      if(sample){
        if(key==='review')return reviewClub()
        const scene=key==='excerpt'?'article':key==='mark'||key==='trim'?'ticket':key==='cast'?'club':'chat'
        const state=await startSample(scene)
        if(!state||doc!==state)return
      }
      if(key==='layers'&&tool!=='mark')useTool('mark')
      if(Object.hasOwn(commands,key))commands[key]()
    }})
}
function focusSources(){
  if(narrow.matches){showDrawer('sources');return}
  closeDrawer()
  const first=dom.sources.querySelector('button')
  first?.focus()
}
function focusMask(id){
  if(!doc?.masks.some(m=>m.id===id))return
  if(tool==='mark'){tool='hand';selectedMarkId=null}
  closeDrawer();selectMask(id);stage.focusMask(id)
}
function selectMask(id) {
  selectedId=id
  const m=doc.masks.find(m=>m.id===id)
  if(m){tab='masks';selectedSeam=null;if(!m.alias&&MASK_COLORS.includes(m.color))color=m.color}
  refresh({sources:false})
}
function deleteMask(id) {
  if(!id||guarded()||!doc?.masks.some(m=>m.id===id))return
  if(selectedId===id)selectedId=null
  commit({...doc,masks:doc.masks.filter(m=>m.id!==id)})
}
function modifyMask(id,changes) {
  if(guarded()||!doc?.masks.some(m=>m.id===id))return
  commit({...doc,masks:doc.masks.map(m=>m.id===id?{...m,...changes}:m)})
}
function addMasks(items,source) {
  const masks=items.map(r=>{
    const rect=normalizeRect(r,doc.layout)
    return rect?{...rect,id:uid('mask'),source,color,...(r.kind?{kind:r.kind}:{}),...(r.alias?{alias:r.alias,color:r.color}:{}),...(r.role?{role:r.role,color:r.color}:{})}:null
  }).filter(Boolean)
  if(!masks.length)return
  selectedId=masks[0].id;selectedSeam=selectedMarkId=null;tab='masks'
  if(source!=='manual')tool='hand'
  commit({...doc,masks:doc.masks.concat(masks)})
  if(source!=='manual'){
    stage.focusMask(selectedId)
    toast('已添加 '+masks.length+' 处遮挡。','success')
  }
  return selectedId
}
async function searchSimilar(id) {
  const m=doc?.masks.find(m=>m.id===id)
  if(!m||guarded())return
  closeDrawer()
  selectMask(id)
  if(m.w<8||m.h<8||m.w>2048||m.h>2048||m.w*m.h>2_000_000){
    toast('已保留选框。查找相似时，请尽量只框住一个完整头像或一段短文字。')
    return
  }
  const found=await work('正在查找相似位置',(signal,onProgress)=>findMatches(doc.layout,m,{signal,onProgress,exclude:doc.masks,iconReview:true}))
  if(found)openCandidates({doc,found,match:true,onApply:items=>addMasks(m.alias||m.role?items.map(item=>({...item,alias:m.alias,role:m.role,kind:m.kind||item.kind,color:m.color})):items,'match')})
}
const knownAvatar=m=>m.kind==='avatar'||!!m.alias
const isLeftAvatar=m=>knownAvatar(m)&&m.x+m.w<=doc.layout.width*.265
async function reviewNames(){
  if(!doc||guarded())return
  closeDrawer()
  const current=doc
  const icons=current.masks.filter(isLeftAvatar).map(m=>({...m,kind:'avatar'}))
  if(icons.length<2){
    toast('请先遮住至少两个相似的左侧头像，再检查昵称。')
    return
  }
  const found=await work('正在检查左侧头像旁的重复昵称',async(signal,notify)=>{
    const ids=await groupAvatars(current.layout,icons,{signal,onProgress:n=>notify(.25*n)})
    const groups=icons.map((m,i)=>({...m,groupId:ids[i]}))
    return suggestNames(current.layout,groups,{signal,exclude:current.masks,onProgress:n=>notify(.25+.75*n)})
  })
  if(found&&doc===current)openCandidates({doc,found:found.slice(0,180),names:true,onApply:items=>addMasks(items,'name')})
}
function onCreate(rect,mode){
  if(!doc||guarded())return
  const id=addMasks([rect],'manual')
  if(mode==='match'&&id)searchSimilar(id)
}
function clearMasks(){
  if(!doc||guarded()||(!doc.masks.length&&!hiddenMasks(doc).length))return
  confirmAction({title:'移除所有遮挡？',message:'所有已隐藏的内容会重新显示。此操作可以撤销。',ok:'移除遮挡',danger:true}).then(ok=>{
    if(ok){selectedId=null;commit({...doc,masks:[],coverage:[]})}
  })
}
function renderInspector(){
  const prevTop=dom.inspect.scrollTop
  const active=dom.inspect.contains(document.activeElement)?document.activeElement:null
  const focusKey=active?.dataset.focusKey
  const root=document.createDocumentFragment()
  if(tab==='seams')renderSeams(root)
  else if(tab==='marks')renderMarkInspector(root,{doc,selectedMarkId,focusMark,onMarks,ui})
  else renderMasks(root)
  dom.inspect.replaceChildren(root);dom.inspect.scrollTop=prevTop
  if(focusKey){
    const same=[...dom.inspect.querySelectorAll('[data-focus-key]')].find(n=>n.dataset.focusKey===focusKey)
    same?.focus({preventScroll:true})
  }
}
function renderSeams(root){
  const {seams,layout,trim}=doc
  const review=seams.filter(needsReview).length
  const header=el('div','inspect-summary')
  const label=review?review+' 处接缝待检查':seams.length?(seams.some(s=>s.status==='manual')?'已处理 ':'已对齐 ')+seams.length+' 处接缝':'只有一张截图'
  const mark=el('span','summary-glyph '+(review?'warning':''));mark.innerHTML=icon(review?'warning':seams.length?'check':'image',16)
  const top=el('div','summary-row');top.append(mark,el('strong',null,label))
  header.append(top,el('p',null,review?'未确认的地方优先保留完整内容。点击接缝进行微调。':seams.length?'选择相邻的两张截图，查看拼接位置。':'可以直接遮挡和裁边，添加更多截图后会自动拼接。'))
  root.append(header)
  if(seams.length){
    const stacked=el('div','seams-list')
    seams.forEach((s,i)=>{
      const node=button('调整第 '+(i+1)+' 处接缝',{iconOnly:true,cls:'inspect-seam'+(selectedSeam===i?' is-chosen':''),onClick:()=>showSeam(i)})
      const bar=el('div','seam-head')
      const status=el('span','seam-status '+(needsReview(s)?'warning':''),({auto:'已对齐',none:'未检测到',review:'待确认',manual:'已调整',duplicate:'疑似重复'})[s.status]||'待确认')
      bar.append(el('strong',null,'第 '+(i+1)+'、'+(i+2)+' 张'),status)
      node.append(bar)
      if(drawer==='inspect')seamProof(node,doc,i,drawMini)
      stacked.append(node)
    })
    root.append(stacked)
    const toggle=el('label','seams-toggle')
    const input=el('input');input.type='checkbox';input.checked=showSeams
    input.onchange=()=>{showSeams=input.checked;updateStage()}
    toggle.append(input,el('span',null,'显示接缝辅助线'))
    root.append(toggle)
  }
  const area=el('div','inspector-tools')
  area.append(actionButton('trim','裁去首尾',{glyph:'crop',cls:'btn block'}))
  if(trim.top||trim.bottom)area.append(el('p','trim-sum','已裁顶部 '+trim.top+' px / 底部 '+trim.bottom+' px'))
  root.append(area)
}
function renderMasks(root){
  const masks=doc.masks,selected=masks.find(m=>m.id===selectedId)
  const top=el('div','inspect-summary')
  const alias=selected?.alias
  const currentColor=selected?.color||color
  const groupHasRole=alias&&[...masks,...hiddenMasks(doc)].some(m=>m.alias===alias&&m.role)
  if(selected?.role||groupHasRole){
    const name=roleLabel(selected)||'代号 '+alias
    top.append(el('strong',null,name+(selected?.kind==='name'?' · 替代昵称':' · 角色头像')),
      actionButton('cast','编辑匿名方式',{glyph:'cast',cls:'btn block review-names'}),
      el('p',null,'保留已有外观，或改用代号和实色。'))
  }else{
  const titleText=alias?'代号 '+alias+' · '+masks.filter(m=>m.alias===alias).length+' 处':selected?'修改选中遮挡的颜色':'遮挡颜色'
  top.append(el('strong',null,titleText))
  const colors=el('div','mask-colors')
  if(alias)colors.classList.add('has-alias')
  const swatches=alias?[...MASK_COLORS,aliasColor(alias)]:MASK_COLORS
  swatches.forEach((hex,i)=>{
    const label=['墨黑','白色','橘红','靛蓝','亮黄','深绿','代号原色'][i]
    const swatch=button(label,{cls:'mask-swatch',iconOnly:true,glyph:hex===currentColor?'check':null,size:16,onClick:()=>{
      if(alias){
        if(selected.color!==hex)commit(editAlias(doc,alias,{color:hex}))
        return
      }
      color=hex
      if(selected&&selected.color!==hex)modifyMask(selectedId,{color})
      else refresh({sources:false})
    }})
    swatch.style.backgroundColor=hex;swatch.style.color=inkFor(hex)
    swatch.dataset.focusKey='swatch-'+label
    swatch.setAttribute('aria-pressed',String(hex===currentColor))
    colors.append(swatch)
  })
  top.append(colors,el('p',null,alias?'同一代号会一起换色。昵称可用「遮挡」单独处理。':'点选实色遮挡，可移动、调整大小或查找相似位置。'))
  if(alias)top.append(button('本组改为纯色遮挡',{cls:'btn small ungroup-button',onClick:()=>{
    commit(editAlias(doc,alias,{alias:undefined,color}))
  }}))
  }
  if(masks.filter(isLeftAvatar).length>=2)top.append(actionButton('names','检查重复昵称',{glyph:'search',cls:'btn block review-names'}))
  root.append(top)
  if(doc.needsRecheck)root.append(el('p','recheck-copy','拼接或裁切有改动，请核对遮挡范围。'))
  const hidden=hiddenMasks(doc).length
  if(hidden){
    const note=el('div','hidden-masks')
    note.append(el('p',null,hidden+' 处遮挡在裁切范围外，恢复原图时会重新显示。'))
    if(!masks.length)note.append(actionButton('clear-masks','移除全部遮挡',{cls:'btn small ghost'}))
    root.append(note)
  }
  if(!masks.length){
    const empty=el('div','mask-empty')
    empty.append(actionButton('cast','批量匿名',{glyph:'scan',cls:'btn block'}),el('p',null,'按类别检查头像、昵称和图码。'))
    root.append(empty)
    return
  }
  const view=maskIndex(masks,{key:maskListKey,page:maskPage,anchor:selectedId!==listAnchor?selectedId:null})
  listAnchor=selectedId;maskListKey=view.key;maskPage=view.page
  const title=el('div','mask-list-title')
  title.append(el('strong',null,'已遮挡 '+masks.length+' 处'),actionButton('clear-masks','全部移除',{cls:'btn small ghost'}));root.append(title)
  if(view.options.size>1&&masks.length>=5||view.pages>1||view.key!=='all'){
    const filters=el('div','mask-facets')
    if(view.options.size>1){
      const field=el('select')
      field.dataset.focusKey='mask-facet'
      field.setAttribute('aria-label','按类型或代号查看遮挡')
      for(const [key,info] of view.options){
        const opt=el('option',null,info.name+' · '+info.rows.length+' 处')
        opt.value=key;opt.selected=key===view.key;field.append(opt)
      }
      field.onchange=()=>{maskListKey=field.value;maskPage=0;renderInspector()}
      filters.append(field)
    }
    if(view.pages>1){
      const nextStep=(step,name,glyph)=>{
        const n=button(name,{iconOnly:true,glyph,disabled:view.page+step<0||view.page+step>=view.pages,
          cls:'btn small ghost icon-btn',onClick:()=>{
            maskPage+=step;renderInspector()
            const back=dom.inspect.querySelector('.mask-locate')
            back?.focus({preventScroll:true})
            back?.scrollIntoView({block:'nearest'})
          }})
        n.dataset.focusKey=step<0?'mask-prev':'mask-next';return n
      }
      const pages=el('div','mask-page-control')
      pages.append(nextStep(-1,'上一页遮挡','up'),el('span',null,(view.page+1)+' / '+view.pages),nextStep(1,'下一页遮挡','down'))
      filters.append(pages)
    }
    root.append(filters)
  }
  const list=el('div','mask-list')
  view.rows.forEach(({m,i,label})=>{
    const row=el('div','mask-row'+(m.id===selectedId?' is-chosen':''))
    const locate=button('定位第 '+(i+1)+' 处遮挡',{cls:'mask-locate',iconOnly:true,onClick:()=>{
      focusMask(m.id)
    }})
    const chip=el('span','mask-chip',m.alias||'');chip.style.backgroundColor=m.color
    if(m.role&&m.kind==='avatar'){
      const avatar=el('canvas','mask-face')
      avatar.width=avatar.height=56
      const ctx=avatar.getContext('2d')
      if(ctx)try{
        drawRole(ctx,{role:m.role,kind:'avatar',alias:m.alias,x:0,y:0,w:56,h:56})
        chip.classList.add('mask-chip-face')
        chip.replaceChildren(avatar)
      }catch{chip.style.color=inkFor(m.color)}
    }else if(m.alias){chip.classList.add('mask-chip-letter');chip.style.color=inkFor(m.color)}
    const title=m.role?roleLabel(m)+' · '+(m.kind==='name'?'昵称':'头像'):m.alias?'头像 '+m.alias:label
    const name=el('span','mask-position')
    name.title=title
    const where='第 '+(i+1)+' 处 · 图中 '+Math.round((m.y+m.h/2)/doc.layout.height*100)+'%'
    name.append(el('b',null,title),el('small',null,where))
    name.id='sl-mask-locate-'+i
    locate.setAttribute('aria-describedby',name.id)
    locate.append(chip,name)
    row.append(locate,button('查找与第 '+(i+1)+' 处相似的位置',{cls:'btn small ghost icon-btn',glyph:'match',size:17,iconOnly:true,onClick:()=>searchSimilar(m.id)}),button('移除第 '+(i+1)+' 处遮挡',{cls:'btn small ghost icon-btn',iconOnly:true,glyph:'trash',size:16,onClick:()=>deleteMask(m.id)}))
    Array.from(row.children).forEach((n,i)=>n.dataset.focusKey=m.id+'-'+i)
    list.append(row)
  })
  root.append(list)
}

function focusMark(id){
  if(!doc||guarded()||!doc.marks.some(m=>m.id===id))return
  if(tool!=='mark')useTool('mark')
  closeDrawer()
  stage.focusMark(id)
}
function onMarks(marks,id){
  if(doc){selectedMarkId=id;tab='marks';commit({...doc,marks})}
}

function applyClub(steps){
  // A fixed three-card proof can name its three topics. The editable
  // copy may keep any part of the chat. Set its default only at handoff:
  // never infer authorship from subtitles in a saved or imported project.
  const proof=steps.at(-1)
  const editable=proof.design?{...proof,design:{...proof.design,subtitle:'周末扫街的群聊记录'}}:proof
  for(const step of [...steps.slice(0,-1),editable]){
    sampleStates.remember(step)
    hist.push(step)
  }
  doc=editable
  proofs.reset()
  refresh()
}
async function reviewClub(){
  const state=await startSample('club')
  if(!state||doc!==state||guarded())return
  try{
    applyClub(clubSteps(state))
    await stage.review?.()
  }catch(error){report(error)}
}
async function previewClub(){
  if(doc||guarded())return
  const epoch=scopeEpoch()
  const state=await readExample('club')
  if(!state||doc||guarded()||epoch!==scopeEpoch())return
  try{
    showClubProof({state,ui,onEdit:steps=>{
      if(doc||guarded())return
      if(epoch!==scopeEpoch()){toast('工作台已刷新，请重新打开示例。');return}
      openDocument(state)
      applyClub(steps)
    }})
  }catch(error){report(error)}
}

function init(){
  installMotion()
  installFinish()
  installKinetic()
  $$('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon,n.dataset.size))
  stage=createStage(dom.stage,{
    paint:(ctx,r)=>{if(doc)paintScene(ctx,doc.layout,[],r)},
    paintScene:(ctx,r,masks,marks)=>{if(doc)paintScene(ctx,doc.layout,masks,r,marks||doc.marks)},
    marksHost:$('#marks-host'),ui,readerSnapshot:outputSnapshot,
    onMarks,
    onSelectMark:id=>{selectedMarkId=id;updateStage();updateHint();if(tab==='marks')renderInspector()},
    paintMask,onCreate,
    onChange:(id,rect)=>{const r=normalizeRect(rect,doc.layout);if(r)modifyMask(id,r)},
    onDelete:deleteMask,onSelect:selectMask,onTool:useTool,onSeam:showSeam,onMatch:searchSimilar,onError:report
  })
  const actions=commands={
    'sample-book':openBook,'demo-article':()=>startSample('article'),'demo-ticket':()=>startSample('ticket'),search:findTool,
    account:()=>{closeDrawer();showAccount({onLibrary:library,onSave:saveCurrent,unsaved:hasUnsaved()})},
    history:historyPanel,open:()=>doc?chooseFiles('replace'):createProject(),mask:()=>useTool('mask'),layers:()=>chooseTab('marks',true),match:()=>useTool('match'),mark:()=>useTool('mark'),
    'my-styles':()=>doDesign(undefined,'saved'),cover:()=>doDesign(undefined,'cover'),
    read:()=>{if(doc){closeDrawer();stage.read?.()}},atlas:()=>{if(doc){closeDrawer();stage.atlas?.()}},
    'export-pdf':()=>openDownload('a4'),'export-split':()=>openDownload('portrait'),
    'privacy-info':localInfo,help:()=>openHelp({ui,onExample:startSample,run:key=>commands[key]?.(),inEditor:!!doc,hasProject:!!doc,frameCount:doc?.frames.length}),
    'club-demo':()=>startSample('club'),'club-preview':previewClub,'club-cast':()=>startSample('club','cast'),
    review:()=>{if(doc){closeDrawer();stage.review?.()}},
    demo:()=>startSample('chat'),cast:()=>doCast(),excerpt:doExcerpt,design:()=>doDesign(),
    save:saveCurrent,library,
    create:createProject,import:()=>doc?chooseFiles('append'):createProject(),replace:()=>doc?chooseFiles('replace'):createProject(),
    home:()=>leaveEditor('home'),clear:()=>leaveEditor('clear'),
    export:openDownload,undo:()=>undoRedo('undo'),redo:()=>undoRedo('redo'),
    trim:editEdges,names:reviewNames,'clear-masks':clearMasks,
    'show-sources':focusSources,'show-seams':()=>{if(!doc?.seams.length)return;const first=doc.seams.findIndex(needsReview);showSeam(first>=0?first:selectedSeam??0)},'show-masks':()=>chooseTab('masks',true),
    'seam-list':()=>{if(doc?.seams.length)chooseTab('seams',true)},
    'close-drawer':()=>closeDrawer(true),'close-hint':()=>{dismissedHints.add(tool);updateHint()}
  }
  document.addEventListener('click',e=>{
    const origin=e.target.closest?.('button')
    if(!doc&&origin&&dom.home.contains(origin))returnControl=origin
  },true)
  document.addEventListener('click',e=>{
    if(guarded())return
    const control=e.target.closest('[data-act],[data-tool],[data-tab]')
    if(!control||control.disabled)return
    const {act,tool:toolName,tab:tabName}=control.dataset
    if(act&&Object.hasOwn(actions,act))actions[act]()
    else if(toolName)useTool(toolName===tool?'hand':toolName)
    else if(tabName)chooseTab(tabName)
  })
  dom.files.addEventListener('change',()=>{
    const files=Array.from(dom.files.files||[])
    dom.files.value=''
    importFiles(files,fileMode)
  })
  window.addEventListener('paste',e=>{
    if((!creation&&guarded())||isTextInput(e.target))return
    const files=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'))
    if(files.length){e.preventDefault();creation?.close();importFiles(files)}
  })
  const overlay=$('#drop-overlay')
  const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files')
  let hideTimer
  const hide=()=>{
    overlay.hidden=true
    creation?.dialog.classList.remove('is-dragging')
    clearTimeout(hideTimer)
  }
  window.addEventListener('dragover',e=>{
    if(!fileDrag(e))return
    e.preventDefault()
    if(!creation&&guarded())return
    e.dataTransfer.dropEffect='copy'
    // A native modal is above the page overlay. Use its actual file target
    // instead, so dragging onto "New project" still has a visible response.
    if(creation)creation.dialog.classList.add('is-dragging')
    else overlay.hidden=false
    clearTimeout(hideTimer);hideTimer=setTimeout(hide,300)
  })
  window.addEventListener('drop',e=>{
    if(!fileDrag(e))return
    e.preventDefault();hide()
    if(!e.dataTransfer.files?.length||(creation&&!creation.close()))return
    importFiles(e.dataTransfer.files)
  })
  window.addEventListener('dragend',hide)
  window.addEventListener('keydown',keyDown)
  const resetDrawer=()=>closeDrawer(!!drawer)
  narrow.addEventListener('change',resetDrawer)
  window.addEventListener('beforeunload',e=>{
    if(document.documentElement.hasAttribute('data-exiting'))return
    if(hasUnsaved()){e.preventDefault();e.returnValue=''}
  })
  // On a retained hosted document, the account controller covers the
  // editor on pagehide and checks the same identity again on pageshow.
  // Its onDiscard clears drafts if the verified owner changes or exits.
  // No snapshot is written to disk; an evicted tab cannot be resurrected.
  if(document.documentElement.dataset.runtime!=='site')window.addEventListener('pagehide',e=>{
    if(e.persisted)resetWorkspace()
  })
  // Until all handlers are ready, especially from slow local file previews,
  // don't advertise controls that cannot respond to a first click.
  $('#desk-boot')?.remove()
  dom.home.hidden=false
  recent=mountWorkbench({
    root:dom.home,onOpen:openDocument,blocked:()=>!!doc||guarded(),
    onEdit:editPractice,onOriginal:()=>startSample('club')
  })
}
function isTextInput(target){return target.matches?.('input,textarea,select,[contenteditable=true]')}
function keyDown(e){
  if(scopeId()==='locked'||e.defaultPrevented||e.isComposing||modalOpen())return
  if(busy){if(e.key==='Escape')busy.abort();return}
  if(isTextInput(e.target))return
  if(e.key==='Escape'&&drawer){closeDrawer(true);return}
  if(e.key==='?'){e.preventDefault();openHelp({ui,onExample:startSample,run:key=>commands[key]?.(),inEditor:!!doc,hasProject:!!doc,frameCount:doc?.frames.length});return}
  if((e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey)||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey)){
    e.preventDefault();findTool();return
  }
  if(doc&&e.altKey&&e.key.toLowerCase()==='h'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();historyPanel();return}
  if(!doc||e.altKey)return
  const key=e.key.toLowerCase()
  if(e.ctrlKey||e.metaKey){
    if(key==='z'||key==='y'){e.preventDefault();undoRedo(key==='y'||e.shiftKey?'redo':'undo')}
    else if(key==='e'){e.preventDefault();openDownload()}
    else if(key==='s'){e.preventDefault();saveCurrent()}
    return
  }
  if(e.key==='Escape'){if(tool==='mark'&&selectedMarkId){selectedMarkId=null;refresh({sources:false});return}if(selectedId)selectMask(null);else useTool('hand');return}
  if(key==='n'){e.preventDefault();closeDrawer();stage.atlas?.();return}
  if(key==='r'){e.preventDefault();closeDrawer();stage.read?.();return}
  const toolKey={v:'hand',b:'mask',f:'match',m:'mark'}
  if(Object.hasOwn(toolKey,key)){e.preventDefault();useTool(toolKey[key])}
  else if((e.key==='Delete'||e.key==='Backspace')&&selectedId&&tool!=='mark'){e.preventDefault();deleteMask(selectedId)}
}
bootWorkspace({start:init,onDiscard:()=>{if(stage)resetWorkspace()},hasUnsaved})
