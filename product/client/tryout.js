/** First-run exercise. Its only artwork is a crop of the bundled fictional
 * camera club, never a user project. Nothing is stored or imported on hover.
 * The three regions are authored for this one scene, NOT detector results. */
import {loadExample} from './examples.js'
import {paintMask} from './core.js'
import {aliasColor} from './aliases.js'
import {button,el,icon} from './ui.js'

// Frame 2 starts at document row 924. The edited excerpt is [1689,2030).
const width=780,height=341,top=1689-924
const spots=[
  {key:'C',label:'提问者头像',type:'ask',x:24,y:17,w:88,h:88,color:aliasColor('C'),alias:'C'},
  {key:'name',label:'提问者昵称',type:'name',x:125,y:17,w:65,h:38,color:'#1b1c1d'},
  {key:'B',label:'回答者头像',type:'reply',x:668,y:177,w:88,h:88,color:aliasColor('B'),alias:'B'}
]
const ordered=spots.map(s=>s.key)
const mounted=new WeakMap()

// A fresh, ordered snapshot is the entire handoff. It does not pass sample
// bitmaps, arbitrary rectangles, or coordinates for use on other images.
export function tryoutSelection(selected){
  const parts=ordered.filter(k=>selected.has(k))
  return {masked:parts.length===ordered.length,parts}
}

// The editor receives its own mutable objects in crop coordinates. The
// user may restore one item, delete a mask, or move it without affecting
// the next exercise. Always filter against this scene's authored spots.
export function tryoutMasks(parts){
  const selected=new Set(Array.isArray(parts)?parts:[])
  return spots.filter(s=>selected.has(s.key)).map(({key,x,y,w,h,color,alias})=>({
    id:'tryout-'+key,x,y,w,h,color,
    ...(alias?{alias,source:'cast',kind:'avatar'}:{source:'name',kind:'name'})
  }))
}

function context(canvas){
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx||ctx.isContextLost?.())throw Error('无法显示示例')
  ctx.imageSmoothingEnabled=false
  return ctx
}

// No device-pixel scaling: both source and destination use the actual
// pixels. The ordinary editor renderer draws the solid masks and letters.
export function cropTryout(frame){
  const src=frame?.canvas
  if(!src||src.width!==width||src.height!==1688)throw Error('示例尺寸不符')
  const dest=el('canvas')
  dest.width=width;dest.height=height
  const ctx=context(dest)
  ctx.drawImage(src,0,top,width,height,0,0,width,height)
  if(ctx.isContextLost?.())throw Error('示例读取中断')
  return dest
}
export function paintTryout(canvas,raw,selected){
  if(raw.width!==width||raw.height!==height||canvas.width!==width||canvas.height!==height)
    throw Error('示例尺寸不符')
  const ctx=context(canvas)
  ctx.drawImage(raw,0,0)
  for(const spot of spots)if(selected.has(spot.key))paintMask(ctx,spot)
  if(ctx.isContextLost?.())throw Error('示例绘制中断')
}

export function renderTryout({root,onEdit,onOriginal}){
  mounted.get(root)?.dispose()
  const controller=new AbortController(),{signal}=controller
  const selected=new Set()
  let raw=null,loading=false,editing=false
  const panel=el('section','trial')
  panel.setAttribute('aria-label','用虚构示例试一试')
  const intro=el('div','trial-head')
  const tag=el('p','trial-source')
  const sep=el('span',null,'/')
  sep.setAttribute('aria-hidden','true')
  const club=el('i','trial-club')
  club.setAttribute('aria-hidden','true')
  club.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2 9a2 2 0 0 1 2-2h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="4"/></svg>'
  tag.append(club,'周末摄影社',sep,'虚构示例')
  const title=el('h2','trial-title','把头像换成代号')
  const tip=el('p','trial-hint')
  tip.setAttribute('role','status')
  tip.setAttribute('aria-atomic','true')
  intro.append(tag,title,tip)

  const figure=el('div','trial-shot')
  const scene=el('div','trial-crop')
  const canvas=el('canvas')
  canvas.width=width;canvas.height=height
  canvas.setAttribute('role','img')
  const message=el('span','trial-message','正在载入示例…')
  scene.append(canvas)
  figure.append(scene,message)
  const controls=el('div','trial-actions')
  const all=button('',{cls:'trial-button trial-all'})
  const edit=button('',{cls:'trial-button trial-edit'})
  controls.append(all,edit)
  // Each caption activates the *existing* image button. There is still
  // just one keyboard target per spot, and no duplicate mask/selection.
  const ticks=el('div','ink-ticks')
  const labels=[]
  const targets=spots.map((spot,i)=>{
    const caption=el('label','ink-caption')
    const chip=el('i','ink-chip',String(i+1).padStart(2,'0'))
    chip.setAttribute('aria-hidden','true')
    const label=['提问头像','昵称','回答头像'][i]
    caption.append(chip,el('span',null,label))
    ticks.append(caption)
    labels.push(caption)
    const hit=button('',{cls:'trial-hit trial-'+spot.type})
    const frame=el('span','trial-ring trial-ring-'+spot.type)
    frame.setAttribute('aria-hidden','true')
    hit.id='tryout-hit-'+spot.key
    caption.htmlFor=hit.id
    caption.addEventListener('pointerenter',()=>frame.classList.add('ink-over'),{signal})
    caption.addEventListener('pointerleave',()=>frame.classList.remove('ink-over'),{signal})
    hit.addEventListener('focus',()=>{caption.dataset.focus='true'},{signal})
    hit.addEventListener('blur',()=>{delete caption.dataset.focus},{signal})
    const st=frame.style
    st.left=100*spot.x/width+'%';st.top=100*spot.y/height+'%'
    st.width=100*spot.w/width+'%';st.height=100*spot.h/height+'%'
    hit.setAttribute('aria-label','遮住'+spot.label)
    hit.setAttribute('aria-pressed','false')
    hit.addEventListener('click',()=>{
      if(!raw||editing)return
      if(selected.has(spot.key))selected.delete(spot.key)
      else selected.add(spot.key)
      update()
    },{signal})
    scene.append(hit,frame)
    return hit
  })
  // Keep the keyboard sequence identical at narrow widths: title, image
  // controls, batch action and edit, without a dialog or keyboard trap.
  figure.append(ticks)
  panel.append(intro,figure,controls)
  root.replaceChildren(panel)

  function action(node,label,glyph,after=false){
    if(node.textContent===label)return
    const symbol=el('span','trial-symbol')
    symbol.innerHTML=icon(glyph,18)
    if(after)node.replaceChildren(label,symbol)
    else node.replaceChildren(symbol,label)
  }
  function lock(){
    for(const hit of targets)hit.disabled=!raw||editing
    all.disabled=loading||editing
    edit.disabled=loading||editing
    edit.hidden=!raw&&typeof onOriginal!=='function'
    panel.setAttribute('aria-busy',String(loading||editing))
  }
  function failed(){
    if(signal.aborted)return
    if(raw)raw.width=raw.height=1
    raw=null;selected.clear();loading=false
    ticks.hidden=true
    scene.hidden=true;message.hidden=false
    title.textContent='把头像换成代号'
    message.textContent='无法载入示例图片。'
    panel.dataset.step='error'
    tip.textContent='可重试加载，或直接打开完整示例。'
    if(typeof onOriginal!=='function')tip.textContent='请重新载入这段示例。'
    action(all,'重新载入','reset')
    action(edit,'完整示例','right',true)
    lock()
  }
  function update(){
    if(signal.aborted||!raw)return
    try{paintTryout(canvas,raw,selected)}catch{failed();return}
    const count=selected.size,done=count===spots.length
    const actor=selected.has('C')?'代号 C':'花朵头像的群友'
    const who=selected.has('name')?actor:'小满（'+actor+'）'
    const reply=selected.has('B')?'代号 B':'相机头像的群友'
    canvas.setAttribute('aria-label',who+' 问：下雨也去吗？'+reply+' 回答：小雨照常，暴雨会改期。上午十点前我在群里通知。')
    for(const [i,hit] of targets.entries()){
      const covered=selected.has(spots[i].key)
      hit.setAttribute('aria-pressed',String(covered))
      hit.title=(covered?'还原':'遮住')+spots[i].label
      const caption=labels[i]
      if(caption.dataset.covered!==String(covered)){
        caption.dataset.covered=String(covered)
        caption.firstElementChild.textContent=covered?(spots[i].alias||'••'):String(i+1).padStart(2,'0')
      }
      caption.title=hit.title
    }
    panel.dataset.count=String(count)
    panel.dataset.step=done?'done':count?'partial':'original'
    title.textContent=count?'已遮住 '+count+' 处':'把头像换成代号'
    tip.textContent=done?'点代号或黑块还原，或进入编辑。':
      count?'还剩 '+(spots.length-count)+' 处，点已遮位置可还原。':'点橙框遮住头像和昵称，再点还原。'
    action(all,done?'还原示例':(count?'再遮 ':'遮住 ')+(spots.length-count)+' 处',done?'reset':'mask')
    action(edit,'编辑这段','right',true)
    ticks.hidden=false
    scene.hidden=false;message.hidden=true
    lock()
  }
  async function read(){
    if(loading||signal.aborted)return
    loading=true
    ticks.hidden=true
    scene.hidden=true;message.hidden=false
    message.textContent='正在载入示例…'
    tip.textContent='点橙框遮住头像和昵称，再点还原。'
    action(all,'遮住 3 处','mask')
    action(edit,'编辑这段','right',true)
    lock()
    let frames
    try{
      frames=await loadExample('club',{onlyFrame:1,signal})
      if(signal.aborted)return
      raw=cropTryout(frames[0])
      loading=false
      update()
    }catch{failed()}
    finally{
      if(frames)for(const frame of frames)frame.canvas.width=frame.canvas.height=1
    }
  }
  canvas.addEventListener('contextlost',failed,{signal})
  all.addEventListener('click',()=>{
    if(loading||editing)return
    if(!raw){read();return}
    if(selected.size===spots.length)selected.clear()
    else for(const key of ordered)selected.add(key)
    update()
  },{signal})
  edit.addEventListener('click',async()=>{
    if(loading||editing||signal.aborted)return
    const hadFocus=edit.ownerDocument?.activeElement===edit
    editing=true
    lock()
    try{
      if(raw)await onEdit(tryoutSelection(selected))
      else await onOriginal?.()
    }catch{
      if(!signal.aborted)tip.textContent='无法打开示例。请重试。'
    }finally{
      editing=false
      if(!signal.aborted){
        lock()
        if(hadFocus&&edit.ownerDocument.activeElement===edit.ownerDocument.body&&edit.isConnected)
          edit.focus({preventScroll:true})
      }
    }
  },{signal})
  function dispose(){
    if(signal.aborted)return
    controller.abort()
    if(raw)raw.width=raw.height=1
    raw=null
    canvas.width=canvas.height=1
    selected.clear()
    panel.remove()
    mounted.delete(root)
  }
  const mount={dispose}
  mounted.set(root,mount)
  read()
  return mount
}
