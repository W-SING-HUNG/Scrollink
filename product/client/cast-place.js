/**
 * The original may be hundreds of thousands of rows. Use one moving window
 * rather than creating a full-resolution canvas or a long data URL.
 */
import {button,dialog,el} from './ui.js'
import {clamp} from './core.js'
import {drawMini} from './panels.js'
import {groupTitle,addPlacements,finishCast} from './cast-model.js'
import {adjustBox,adjustPlacement,manualProblem,patchSize,placeBox,similarPatches} from './cast-edit.js'

function press(b,val){b.setAttribute('aria-pressed',String(!!val))}
function labelled(tag,cls,label) {
  const item=el(tag,cls)
  item.setAttribute('aria-label',label)
  return item
}

function reviewMatches({doc,box,hits,send,owner,kind}){
  const pop=dialog({title:'补选相似位置',width:660,className:'cast-inspect cast-related'})
  const {body,footer,signal,close}=pop
  const chosen=new Set()
  const all=el('label','cast-check'),toggle=el('input')
  toggle.type='checkbox'
  all.append(toggle,el('span',null,'全选相似位置'))
  const hint=el('p','cast-small','包含手动框选的 1 处。下方是另外找到的 '+hits.length+' 处相似图案，请逐一核对。'+(kind==='name'?'尤其留意相近的字母和数字。':hits.some(h=>h.toneChanged)?'异色图案已标注，可能是其他人。':''))
  const grid=el('div','cast-reviews')
  const cancel=button('返回调整',{cls:'btn ghost',onClick:()=>close()})
  const apply=button('补选 1 处',{cls:'btn primary',onClick:()=>{
    const result=[box,...hits.filter((_,i)=>chosen.has(i))]
    close()
    if(!owner.aborted)send(result)
  }})
  const cells=hits.map((hit,i)=>{
    const outer=el('label','cast-photo')
    const canvas=el('canvas')
    const input=labelled('input',null,(hit.toneChanged?'颜色不同的':'')+'相似位置 '+(i+1))
    if(hit.toneChanged)outer.append(el('span','cast-tone-warning','异色'))
    input.type='checkbox'
    outer.append(canvas,input)
    input.addEventListener('change',()=>{
      if(input.checked)chosen.add(i);else chosen.delete(i)
      update()
    })
    const pad=Math.max(2,Math.round(hit.h*.2)),x=Math.max(0,hit.x-pad),y=Math.max(0,hit.y-pad)
    const w=Math.min(hit.x+hit.w+pad,doc.layout.width)-x,h=Math.min(hit.y+hit.h+pad,doc.layout.height)-y
    drawMini(canvas,doc,{x,y,w,h},256,152)
    grid.append(outer)
    return {outer,input}
  })
  function update(){
    cells.forEach(({outer,input},i)=>{
      input.checked=chosen.has(i)
      outer.dataset.selected=String(input.checked)
    })
    toggle.checked=chosen.size===hits.length
    toggle.indeterminate=chosen.size>0&&!toggle.checked
    apply.textContent='补选 '+(1+chosen.size)+' 处'
  }
  toggle.onchange=()=>{
    chosen.clear()
    if(toggle.checked)hits.forEach((_,i)=>chosen.add(i))
    update()
  }
  body.append(hint,grid);footer.append(all,cancel,apply)
  update()
  if(signal.aborted)return
  toggle.focus({preventScroll:true})
}

export function openPlacement({doc,draft,onDone,adjust=null,initialKind='avatar',focusY}){
  const {width,height}=doc.layout
  if(adjust&&(adjust.prior||!draft.icons.includes(adjust)&&!draft.names.includes(adjust)))return
  const editingText=adjust&&draft.names.includes(adjust)
  const roles=draft.output==='roles'
  const pop=dialog({title:adjust?(adjust.qr?'调整图码范围':editingText?'调整文字范围':'调整头像范围'):'手动补漏',className:'cast-place',width:1160})
  const {body,footer,signal,close}=pop
  const empty=!draft.icons.length
  const focus=draft.icons[draft.active]
  let kind='avatar',label='',box=null,down=null,draw=false,scale=1,zoom=1,frame=0,ready=false,busy=false
  let size=patchSize(doc.layout,draft,kind,focus?.label)
  const previewDoc={...doc,masks:finishCast(doc,draft).masks.filter(m=>m.id!==adjust?.id)}
  const wrap=el('div','cast-place-layout')
  const settings=el('div','cast-target')
  const types=el('div','cast-tabs')
  const avatar=button('补头像',{cls:'cast-tab',onClick:()=>choose('avatar')})
  const name=button('补文字',{cls:'cast-tab',onClick:()=>choose('name')})
  name.title=roles?'用角色短名或实色遮挡替换文字':'用实色遮住群名、号码或其他文字'
  types.append(avatar,name)
  const target=labelled('select','cast-target-select',roles?'对应角色':'对应分组')
  target.onchange=()=>{label=target.value;if(!box)size=patchSize(doc.layout,draft,kind,label);sync()}
  settings.append(types,target)
  if(empty)target.disabled=true
  if(adjust){
    const actor=draft.cast.get(adjust.icon?.label||adjust.label)
    settings.replaceChildren(el('strong',null,adjust.plain?'实色遮挡':groupTitle(draft,actor)))
    settings.classList.add('cast-readonly')
  }

  const canvasShell=el('div','cast-place-display')
  const area=el('div','cast-area')
  const screen=el('canvas','cast-place-screen')
  const pane=labelled('div','cast-window','定位图片。点按或回车放置选框，方向键移动；按住 Alt 和方向键改大小。')
  pane.tabIndex=0
  pane.setAttribute('role','application')
  const spacer=el('div','cast-size')
  const marker=el('div','cast-probe')
  marker.hidden=true
  spacer.append(marker)
  pane.append(spacer)
  area.append(screen,pane)
  const nav=el('div','cast-place-nav')
  const point=button('点放',{cls:'cast-tab',onClick:()=>setDraw(false)})
  const drag=button('框选',{cls:'cast-tab',onClick:()=>setDraw(true)})
  const mode=el('div','cast-tabs')
  mode.append(point,drag)
  const previous=button('上一屏',{cls:'btn small icon-btn',glyph:'up',iconOnly:true,onClick:()=>turn(-1)})
  const next=button('下一屏',{cls:'btn small icon-btn',glyph:'down',iconOnly:true,onClick:()=>turn(1)})
  const zoomOut=button('缩小查看',{cls:'btn small icon-btn',glyph:'zoom-out',iconOnly:true,onClick:()=>magnify(-1)})
  const zoomIn=button('放大查看',{cls:'btn small icon-btn',glyph:'zoom-in',iconOnly:true,onClick:()=>magnify(1)})
  nav.append(mode,previous,next,zoomOut,zoomIn)
  const how=el('p','cast-small cast-place-how')
  canvasShell.append(area,nav,how)
  const details=el('div','cast-place-adjust')
  const controls=el('div','cast-adjustments')
  function dimension(label,axis){
    const group=el('label','cast-dimension')
    const name=el('span',null,label)
    const slider=el('input')
    slider.type='range'
    slider.min='8';slider.step='1'
    const value=el('span','cast-number')
    group.append(name,slider,value)
    slider.oninput=()=>{
      const side=Number(slider.value)
      if(box)box=adjustBox(doc.layout,kind,box,0,0,axis==='w'?side-box.w:0,axis==='h'?side-box.h:0)
      else if(kind==='avatar')size={w:side,h:side}
      else size[axis]=side
      sync()
    }
    return {group,name,slider,value}
  }
  const horizontal=dimension('大小','w'),vertical=dimension('高度','h')
  controls.append(horizontal.group,vertical.group)
  const locate=button('定位选框',{cls:'cast-link',onClick:()=>{reveal();pane.focus({preventScroll:true})}})
  const info=el('p','cast-small cast-place-info')
  info.setAttribute('aria-live','polite')
  const heading=el('div','cast-adjust-head')
  heading.append(el('strong',null,'调整选框'),locate)
  const find=button('查找相似位置',{cls:'btn cast-find',glyph:'match',onClick:search})
  const note=el('p','cast-small cast-place-note')
  const status=el('progress','sl-progress-bar')
  status.hidden=true;status.max=1;status.setAttribute('aria-label','查找相似位置进度')
  details.append(heading,controls,info,find,status,note)
  wrap.append(settings,canvasShell,details)
  body.append(wrap)
  const cancel=button('取消',{cls:'btn ghost',onClick:()=>close()})
  const confirm=button(adjust?'确认范围':'补选 1 处',{cls:'btn primary',onClick:()=>send([box])})
  const count=el('span','cast-footer-count')
  footer.append(count,cancel,confirm)
  function choose(nextKind){
    if(busy||nextKind===kind&&target.options.length)return
    const before=label
    kind=nextKind;box=null
    target.replaceChildren()
    if(kind==='avatar'){
      const op=el('option',null,'新建分组')
      op.value='';target.append(op)
    }else{
      const op=el('option',null,'实色遮挡')
      op.value='solid';target.append(op)
    }
    for(const a of draft.cast.values()){
      if(kind==='name'&&(!roles||!draft.icons.some(row=>row.label===a.alias&&row.enabled)))continue
      const op=el('option',null,(roles?a.alias+' · ':'')+groupTitle(draft,a))
      op.value=a.alias;target.append(op)
    }
    const preferred=kind==='name'?'solid':before==='solid'?focus?.label:before||focus?.label
    if([...target.options].some(op=>op.value===preferred))target.value=preferred
    label=target.value
    target.hidden=target.disabled=target.options.length<2
    size=patchSize(doc.layout,draft,kind,label)
    press(avatar,kind==='avatar');press(name,kind==='name')
    vertical.group.hidden=kind==='avatar'
    horizontal.name.textContent=kind==='avatar'?'大小':'宽度'
    sync()
  }
  function setDraw(value){
    draw=value
    press(point,!draw);press(drag,draw)
    pane.classList.toggle('is-drawing',draw)
    guide()
  }
  let conflict=''
  function guide(){
    how.textContent=conflict||(draw?'按住拖出选框。切回「点放」可滚动图片。':box?'拖动选框微调位置。点其他区域可重新放置。':'点一下放置选框。滚动浏览，或用上下按钮翻屏。')
    how.classList.toggle('bad',!!conflict)
  }
  function turn(d){
    pane.scrollTop+=d*pane.clientHeight*.80
    redraw()
  }
  function magnify(direction){
    const old=zoom
    zoom=clamp(zoom*(direction>0?1.6:1/1.6),1,4.096)
    if(old!==zoom)layout()
  }
  function reveal(){
    if(!box)return
    pane.scrollLeft=Math.round((box.x+box.w*.5)*scale-pane.clientWidth*.5)
    pane.scrollTop=Math.round((box.y+box.h*.5)*scale-pane.clientHeight*.5)
    redraw()
  }
  function layout(){
    if(signal.aborted||!pane.clientWidth||!pane.clientHeight)return
    const x=ready?(pane.scrollLeft+pane.clientWidth*.5)/scale:width/2
    const y=ready?(pane.scrollTop+pane.clientHeight*.5)/scale:Number.isFinite(focusY)?focusY:focus?focus.box.y+focus.box.h/2:0
    // A newly introduced vertical scrollbar can change the width. Recompute
    // from the client area before projecting any rectangle.
    for(let i=0;i<2;i++){
      scale=pane.clientWidth*zoom/width
      spacer.style.width=Math.ceil(width*scale)+'px'
      spacer.style.height=Math.ceil(height*scale)+'px'
    }
    pane.scrollLeft=Math.round(x*scale-pane.clientWidth*.5)
    pane.scrollTop=Math.round(y*scale-pane.clientHeight*.5)
    ready=true
    zoomIn.disabled=zoom>=4.095;zoomOut.disabled=zoom<=1.001
    drawBorder();redraw()
  }
  function drawBorder(){
    marker.hidden=!box
    if(!box)return
    marker.style.left=box.x*scale+'px';marker.style.top=box.y*scale+'px'
    marker.style.width=box.w*scale+'px';marker.style.height=box.h*scale+'px'
  }
  function redraw(){
    if(frame||signal.aborted)return
    frame=requestAnimationFrame(()=>{
      frame=0
      if(!ready||signal.aborted)return
      const x=clamp(Math.floor(pane.scrollLeft/scale),0,width-1)
      const y=clamp(Math.floor(pane.scrollTop/scale),0,height-1)
      const endX=Math.min(width,Math.ceil((pane.scrollLeft+pane.clientWidth)/scale))
      const endY=Math.min(height,Math.ceil((pane.scrollTop+pane.clientHeight)/scale))
      const w=endX-x,h=endY-y
      if(w<1||h<1)return
      drawMini(screen,previewDoc,{x,y,w,h},1300,1340)
      screen.style.left=(x*scale-pane.scrollLeft)+'px'
      screen.style.top=(y*scale-pane.scrollTop)+'px'
      screen.style.width=w*scale+'px';screen.style.height=h*scale+'px'
      previous.disabled=pane.scrollTop<1
      next.disabled=pane.scrollTop+pane.clientHeight>=pane.scrollHeight-1
    })
  }
  function report(text,warning=false){
    info.textContent=text
    info.classList.toggle('bad',warning)
  }
  function sync(){
    const values=box||size
    for(const [item,key] of [[horizontal,'w'],[vertical,'h']]){
      const v=values[key]
      const max=key==='w'?Math.min(2048,width,kind==='avatar'?height:Infinity):Math.min(2048,height)
      item.slider.max=String(Math.min(max,Math.max(v,Math.round(width*(key==='h'?.16:kind==='avatar'?.32:.56)))))
      item.slider.value=String(v)
      item.value.textContent=String(v)
      item.slider.setAttribute('aria-label',item.name.textContent)
      item.slider.setAttribute('aria-valuetext',v+' 像素')
    }
    const issue=box?manualProblem(doc,draft,box,kind,label,adjust):''
    conflict=issue;guide()
    confirm.disabled=find.disabled=busy||!box||!!issue
    locate.hidden=!box
    count.classList.toggle('bad',!!issue)
    count.textContent=issue?(issue.includes('候选')?'已有候选':'请调整范围'):box?box.w+' × '+box.h+' px':empty?'未找到明显头像':'尚未框选'
    marker.classList.toggle('is-blocked',!!issue)
    report(issue?'调整后才能确认，不会覆盖原来的位置。':(box?'请覆盖完整图案，四边留一点空白。':empty&&kind==='avatar'?'没找到明显头像。点选一处，试试查找相似位置。':'点选漏掉的'+(kind==='avatar'?'头像':'文字')+'，或按回车从画面中央开始。'),!!issue)
    note.textContent=adjust?'仅修改这一处，并将它勾选。方向键可微调位置，按住 Alt 调大小。':kind==='name'?'群名、号码用实色遮挡。只比对图案，不读字，请核对相近数字。':'相似图案仅供核对，需手动勾选。返回批量匿名后，再统一应用。'
    drawBorder()
  }
  function send(boxes){
    if(signal.aborted||busy)return
    try{
      if(adjust)adjustPlacement(doc,draft,adjust,boxes[0])
      else addPlacements(doc,draft,{kind,label,boxes})
      close()
      onDone(boxes.length)
    }catch(error){report(error.message,true)}
  }
  async function search(){
    if(busy||!box||find.disabled)return
    busy=true;wrap.inert=true
    status.hidden=false;status.value=0
    confirm.disabled=true
    cancel.focus({preventScroll:true})
    try{
      const hits=await similarPatches(doc,draft,box,kind,label,{signal,onProgress:v=>status.value=v})
      if(signal.aborted)return
      if(hits.length)reviewMatches({doc:previewDoc,box,hits,send,owner:signal,kind})
      else report('没有找到其他未覆盖的相似位置。仍可补选这一处。')
    }catch(error){
      if(!signal.aborted)report('暂时无法查找相似位置，仍可补选这一处。',true)
    }finally{
      busy=false;wrap.inert=false;status.hidden=true
      confirm.disabled=false
    }
  }
  const pointAt=e=>{
    const r=pane.getBoundingClientRect()
    return {x:(pane.scrollLeft+e.clientX-r.left)/scale,y:(pane.scrollTop+e.clientY-r.top)/scale}
  }
  pane.onpointerdown=e=>{
    if(!ready||busy||!e.isPrimary||e.button!==0)return
    if(e.offsetX>spacer.clientWidth||e.offsetY>spacer.clientHeight)return
    const start=pointAt(e)
    if(start.x>=width||start.y>=height||start.x<0||start.y<0)return
    down={id:e.pointerId,start,box,px:e.clientX,py:e.clientY,moving:!draw&&!!box&&e.target===marker}
    marker.classList.toggle('moving',down.moving)
    pane.setPointerCapture?.(e.pointerId)
    pane.focus({preventScroll:true})
  }
  pane.onpointermove=e=>{
    if(!down||e.pointerId!==down.id||(!draw&&!down.moving))return
    const p=pointAt(e)
    box=down.moving?adjustBox(doc.layout,kind,down.box,p.x-down.start.x,p.y-down.start.y):placeBox(doc.layout,kind,down.start,p,size)
    drawBorder()
  }
  pane.onpointerup=e=>{
    if(!down||e.pointerId!==down.id)return
    const p=pointAt(e)
    const distance=Math.hypot(e.clientX-down.px,e.clientY-down.py)
    marker.classList.remove('moving')
    if(down.moving){
      box=adjustBox(doc.layout,kind,down.box,p.x-down.start.x,p.y-down.start.y)
    }else if(draw&&distance>=4){
      box=placeBox(doc.layout,kind,down.start,p,size)
      if(!box){down=null;sync();report('选框太小，请重新拖动或使用「点放」。',true);return}
    }else if(distance<8)box=placeBox(doc.layout,kind,down.start,null,size)
    else box=down.box
    down=null
    if(box)size={w:box.w,h:box.h}
    sync()
  }
  pane.onpointercancel=pane.onlostpointercapture=e=>{
    if(down&&e.pointerId===down.id){marker.classList.remove('moving');box=down.box;down=null;sync()}
  }
  pane.onkeydown=e=>{
    if(busy||e.metaKey||e.ctrlKey)return
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault()
      box=placeBox(doc.layout,kind,{x:(pane.scrollLeft+pane.clientWidth*.5)/scale,y:(pane.scrollTop+pane.clientHeight*.5)/scale},null,size)
      sync();reveal()
      return
    }
    if(!box||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    const step=e.shiftKey?8:1
    const x=e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0
    const y=e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0
    box=e.altKey?adjustBox(doc.layout,kind,box,0,0,kind==='avatar'?x+y:x,y):adjustBox(doc.layout,kind,box,x,y)
    size={w:box.w,h:box.h}
    sync()
    if(box.x*scale<pane.scrollLeft||box.y*scale<pane.scrollTop||
       (box.x+box.w)*scale>pane.scrollLeft+pane.clientWidth||
       (box.y+box.h)*scale>pane.scrollTop+pane.clientHeight)reveal()
  }
  pane.addEventListener('scroll',redraw,{passive:true})
  const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(layout):null
  ro?.observe(pane)
  signal.addEventListener('abort',()=>{
    ro?.disconnect();if(frame)cancelAnimationFrame(frame)
    screen.width=screen.height=1
  },{once:true})
  choose(adjust?editingText?'name':'avatar':initialKind==='name'?'name':'avatar')
  setDraw(!adjust&&kind==='name'&&matchMedia('(pointer:fine)').matches)
  if(adjust){
    find.hidden=true
    label=adjust.plain?'solid':adjust.icon?.label||adjust.label
    const r=adjust.box
    const side=Math.max(r.w,r.h)
    size=kind==='avatar'?{w:side,h:side}:{w:r.w,h:r.h}
    box=placeBox(doc.layout,kind,{x:r.x+r.w/2,y:r.y+r.h/2},null,size)
    if(box)zoom=clamp(width*.31/box.w,1,4.096)
    sync()
  }
  layout()
  if(adjust)reveal()
  pane.focus({preventScroll:true})
}
