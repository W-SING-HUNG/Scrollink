// Small UI primitives. Only constant icon names are ever converted to HTML.
const paths={
  person:'M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  plus:'M12 5v14M5 12h14',minus:'M5 12h14',check:'M4.5 12l5 5 10-10',close:'M6 6l12 12M18 6L6 18',
  download:'M12 3v12m0 0l-5-5m5 5l5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  upload:'M12 15V3m0 0l-5 5m5-5l5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  copy:'M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2M15 6V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1',
  share:'M9 12H5a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-4M12 15V2M8 6l4-4 4 4',
  trash:'M3 6h18M6 6l1 14c0 .5.5 1 1 1h8c.5 0 1-.5 1-1l1-14M9 6V3h6v3m-5 4v7m4-7v7',
  reset:'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',
  info:'M12 7.7h.01M12 11v5.2M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Z',
  help:'M9.5 9a2.55 2.55 0 1 1 4.25 1.9c-.9.7-1.75 1.1-1.75 2.4m0 3.2h.02M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Z',
  'zoom-in':'M15.5 15.5 21 21M7 10.5h7M10.5 7v7M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
  'zoom-out':'M15.5 15.5 21 21M7 10.5h7M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
  hand:'M6.5 13V6a1.6 1.6 0 0 1 3.2 0v5m0-5V4a1.6 1.6 0 0 1 3.2 0v7m0-5V5a1.6 1.6 0 0 1 3.2 0v6m0-3a1.65 1.65 0 0 1 3.3 0v6c0 4.8-2.2 7.7-6.8 7.7H12c-2 0-4-1-5.5-3.2L3 13c-1.2-2.1.9-3.6 2.3-2.1L6.5 13Z',
  mask:'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M6 10h12v4H6zM7 12h10',
  match:'M4 4h10v10H4zM8 17v2a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-2M8 9h2m-1-1v2',
  eye:'M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  'eye-off':'M3 3l18 18M9.5 5.3A9 9 0 0 1 12 5c6.3 0 10 7 10 7a16 16 0 0 1-3 3.7m-3.8 2.7a9 9 0 0 1-3.2.6C5.7 19 2 12 2 12s1.1-2.2 3.2-4.2M10 10a3 3 0 1 0 4 4',
  settings:'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h8m4 0h4M17 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm5 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 14 5-5 4 4 3-3 6 6M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  'image-plus':'M20 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7M3 16l5-5 4 4 2-2 6 6M18 2v8m-4-4h8M11.5 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
  file:'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM14 2v6h5M8 12h7M8 16h5',
  slice:'M3 9V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M2 12h4m4 0h4m4 0h4',
  lock:'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm1 0V7a5 5 0 1 1 10 0v3m-5 4v3',
  undo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12',redo:'M15 4l6 6-6 6m6-6H10a6 6 0 0 0 0 12',
  warning:'M10.4 4.1a1.85 1.85 0 0 1 3.2 0l8.1 14.1A1.85 1.85 0 0 1 20.1 21H3.9a1.85 1.85 0 0 1-1.6-2.8ZM12 9v5m0 3h.01',
  edit:'M5 15 16.5 3.5a2.8 2.8 0 0 1 4 4L9 19l-5 1ZM13.5 6.5l4 4',
  grip:'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  search:'M15.5 15.5 21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
  crop:'M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13',
  shield:'M12 2 4 5v6c0 5 3.4 8.4 8 11 4.6-2.6 8-6 8-11V5Zm-3.5 9.5L11 14l4.5-5',
  stack:'M3 7l9-4.5L21 7l-9 4.5L3 7Zm0 5 9 4.5 9-4.5m-18 5 9 4.5 9-4.5',
  scan:'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M8 9v1m8-1v1m-8 4c2 3 6 3 8 0',
  folder:'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
  restore:'M3 4v6h6M3 10a9 9 0 1 1 1.5 7M12 7v5l3 2',
  keyboard:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
  wand:'m3 21 13-13-3-3L0 18zM9 9l3 3m6-10v4m-2-2h4m0 8v4m-2-2h4M6 2v4M4 4h4',
  more:'M4 12h.1m7.85 0h.1m7.85 0h.1 M4 11.3a.7.7 0 1 1 0 1.4.7.7 0 1 1 0-1.4M12 11.3a.7.7 0 1 1 0 1.4.7.7 0 1 1 0-1.4M20 11.3a.7.7 0 1 1 0 1.4.7.7 0 1 1 0-1.4',
  play:'M8 5v14l11-7z',
  code:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 9v6m4-7v8m4-7v6',
  cast:'M3 9V4a1 1 0 0 1 1.5-.9L9 5.5q3-1 6 0l4.5-2.4A1 1 0 0 1 21 4v5q1 2 1 4c0 4.9-4 8-10 8S2 17.9 2 13q0-2 1-4ZM8 12v1m8-1v1M10 16q2 2 4 0',
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.5 5-3.7M14 9c1.3-2 2.5-3 4-3h3m-3-3 3 3-3 3',
  layout:'M4 3h16v18H4zM4 9h16M11 9v12',
  save:'M5 3h11l5 5v11q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM8 3v6h8V3m1 18v-8H7v8',
  snip:'M10 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm0 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 9l11 11M9 15 20 4',
  'chevron-down':'M5 9l7 7 7-7',
}
export function icon(name,size=20) {
  const d=Object.hasOwn(paths,name)?paths[name]:paths.info
  const n=Number(size)||20
  return '<svg class="sl-icon" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='grip'?3.2:1.85)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+d+'"/></svg>'
}
export function el(tag,cls,text) {
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text!=null)node.textContent=text
  return node
}
export function button(label,{cls='btn',glyph,size=18,iconOnly=false,onClick,title,disabled=false}={}){
  const node=el('button',cls); node.type='button'
  if(glyph)node.innerHTML=icon(glyph,size)
  if(iconOnly) node.setAttribute('aria-label',label)
  else node.append(document.createTextNode(label))
  if(title||iconOnly) node.title=title||label
  if(onClick)node.addEventListener('click',onClick)
  node.disabled=disabled
  return node
}
let dialogCounter=0
const opened=new Set()
export function closeAllDialogs(){
  for(const close of [...opened].reverse())close(true)
}

export function dialog({title,description='',width=560,className='',onBeforeClose}={}) {
  const d=el('dialog','sl-dialog '+className)
  d.style.setProperty('--dialog-width',Number(width)+'px')
  const hd=el('header','sl-dialog-header'), words=el('div','sl-dialog-title')
  const name=el('h2',null,title)
  name.id='sl-modal-title-'+(++dialogCounter)
  d.setAttribute('aria-labelledby',name.id)
  words.append(name)
  if(description){
    const sub=el('p','sl-dialog-description',description)
    sub.id='sl-modal-desc-'+dialogCounter;d.setAttribute('aria-describedby',sub.id)
    words.append(sub)
  }
  const ctl=new AbortController(),{signal}=ctl
  let closed=false
  function close(force=false) {
    if(closed||force!==true&&onBeforeClose?.()===false)return false
    closed=true
    opened.delete(close)
    if(d.open)d.close()
    d.remove()
    ctl.abort()
    if(!document.querySelector('dialog[open]'))document.body.classList.remove('sl-modal-open')
    return true
  }
  const x=button('关闭窗口',{cls:'btn ghost icon-btn',glyph:'close',iconOnly:true,onClick:()=>close()})
  hd.append(words,x)
  const body=el('div','sl-dialog-body'), footer=el('footer','sl-dialog-footer')
  d.append(hd,body,footer);document.body.append(d)
  d.addEventListener('cancel',e=>{e.preventDefault();close()})
  d.addEventListener('close',()=>close(true))
  const isOutside=e=>{
    const r=d.getBoundingClientRect()
    return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom
  }
  let outside=false
  d.addEventListener('pointerdown',e=>{outside=e.target===d&&isOutside(e)})
  d.addEventListener('click',e=>{if(outside&&e.target===d&&isOutside(e))close();outside=false})
  document.body.classList.add('sl-modal-open')
  d.showModal()
  opened.add(close)
  return {body,footer,close,signal,dialog:d,el:d,header:hd}
}
export function confirmAction({title,message,ok='确认',cancel='取消',danger=false,iconName,closeResult=false}){
  return new Promise(resolve=>{
    const {body,footer,signal,close}=dialog({title,width:438,className:'sl-confirm'})
    if(iconName){const i=el('div','sl-confirm-ico');i.innerHTML=icon(iconName,24);body.append(i)}
    body.append(el('p','sl-confirm-text',message))
    const no=button(cancel,{onClick:()=>{resolve(false);close()}})
    const yes=button(ok,{cls:'btn '+(danger?'danger':'primary'),onClick:()=>{resolve(true);close()}})
    footer.append(no,yes)
    signal.addEventListener('abort',()=>resolve(closeResult),{once:true})
    no.focus({preventScroll:true})
  })
}
let toastTimer=0
export function toast(message,type='info'){
  document.getElementById('sl-toast')?.remove()
  clearTimeout(toastTimer)
  const card=el('div','sl-toast '+type)
  card.id='sl-toast'
  card.setAttribute('role',type==='error'?'alert':'status')
  const glyph=el('span','sl-toast-icon')
  glyph.innerHTML=icon(type==='success'?'check':type==='error'?'warning':'info',17)
  card.append(glyph,el('span',null,String(message)))
  const host=Array.from(document.querySelectorAll('dialog[open]')).at(-1)||document.body
  host.append(card)
  toastTimer=setTimeout(()=>card.remove(),type==='error'?6200:3800)
}
export function progressUI(title,cancel){
  const node=el('div','sl-progress')
  node.setAttribute('role','status')
  const overlay=el('div','sl-progress-wrap')
  const label=el('span','sl-progress-label',title)
  const line=el('progress','sl-progress-bar')
  const top=el('div','sl-progress-top')
  top.append(label,button('取消',{cls:'btn small',onClick:cancel}))
  node.append(top,line)
  overlay.append(node)
  document.body.append(overlay)
  return {
    update(n,caption) {
      if(Number.isFinite(n)) line.value=Math.min(1,Math.max(0,n));else line.removeAttribute('value')
      if(caption)label.textContent=caption
    },
    remove(){overlay.remove()}
  }
}
export const ui=Object.freeze({dialog,icon,toast,confirm:confirmAction})
