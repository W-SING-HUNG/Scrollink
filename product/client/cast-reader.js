// A scrollable full document, not a series of cropped thumbnails. Only a
// window plus a small guard band is rasterized; a native scrollbar owns
// movement, keyboard navigation, momentum and accessibility.
import {el,button} from './ui.js'
import {drawMini} from './panels.js'
import {clamp} from './core.js'

export function castGeometry({width,height},{w,h},mode='width') {
  const fit=w/width
  const scale=Math.min(mode==='all'?Math.min(fit,h/height):mode==='detail'?fit*2:fit,
    8000000/height,8000000/width)
  const sw=Math.max(1,Math.round(width*scale)),sh=Math.max(1,Math.round(height*scale))
  return {w,h,sw,sh,sx:sw/width,sy:sh/height,ox:Math.max(0,Math.floor((w-sw)/2)),oy:Math.max(0,Math.floor((h-sh)/2))}
}
export function castWindow({width,height},g,left,top,guard=0){
  const x=clamp(Math.floor((left-g.ox-guard)/g.sx),0,width-1)
  const y=clamp(Math.floor((top-g.oy-guard)/g.sy),0,height-1)
  const right=clamp(Math.ceil((left-g.ox+g.w+guard)/g.sx),x+1,width)
  const end=clamp(Math.ceil((top-g.oy+g.h+guard)/g.sy),y+1,height)
  return {x,y,w:right-x,h:end-y}
}
// Common phone screenshots fit one bounded raster. This also makes fast
// jumps to the last line immediate. A large source uses a moving window.
export function castRaster(layout,g,left,top,dpr=1){
  const compact=g.sw<=2048&&g.sh<=4096&&g.sw*g.sh<=4194304&&layout.width*layout.height<=6291456
  const r=compact?{x:0,y:0,w:layout.width,h:layout.height}:castWindow(layout,g,left,top,Math.min(180,Math.ceil(g.h*.35)))
  const w=r.w*g.sx,h=r.h*g.sy
  const ratio=Math.min(2,dpr,2304/w,4096/h,Math.sqrt(4194304/(w*h)))
  return {r,w,h,ratio}
}
export function castCenter({width,height},g,left,top){
  return {x:clamp((left+g.w/2-g.ox)/g.sx,0,width),y:clamp((top+g.h/2-g.oy)/g.sy,0,height)}
}
export function castAnchor(layout,g,left,top,viewportHeight=g.h){
  const point=castCenter(layout,g,left,top)
  // Keep the edge when rotating a phone or when a notice changes the
  // height. A browser may already have clamped the old scroll position.
  if(top<1)point.y=0
  else if(top+Math.max(g.h,viewportHeight)>=g.sh-1)point.y=layout.height
  return point
}
export function castScroll(g,point){
  return {left:clamp(point.x*g.sx+g.ox-g.w/2,0,Math.max(0,g.sw-g.w)),
    top:clamp(point.y*g.sy+g.oy-g.h/2,0,Math.max(0,g.sh-g.h))}
}

export function castReader({doc,signal,stage,compare,controls,position}){
  const {layout}=doc
  const pane=el('div','cast-reader'),sheet=el('div','cast-sheet'),scene=el('canvas')
  pane.tabIndex=0;pane.setAttribute('role','region')
  pane.setAttribute('aria-label','长图预览，可滚动查看。按回车切换放大，按 Home 或 End 查看首尾。')
  scene.setAttribute('aria-label','当前遮挡预览')
  sheet.append(scene);pane.append(sheet)
  const flag=el('span','cast-old-flag','改动前')
  const error=el('p','cast-read-error','暂时无法显示。请切回适宽，或减少图片后重试。')
  error.setAttribute('role','alert')
  error.hidden=flag.hidden=true
  stage.append(pane,flag,error)
  let g,mode='width',remember,frame=0,clip,shown,output,comparing=false,drag=null
  const modes=['all','width','detail']
  const tabs=modes.map((key,i)=>button(['全图','适宽','放大'][i],{
    cls:'cast-tab',title:['查看完整长图','宽度铺满，下滑阅读','放大两倍，可拖动查看'][i],
    onClick:()=>change(key)
  }))
  controls.append(...tabs)
  const center=()=>mode==='all'&&remember?remember:g?castCenter(layout,g,pane.scrollLeft,pane.scrollTop):{x:layout.width/2,y:0}
  function anchor(){
    if(!g||mode==='all')return center()
    return castAnchor(layout,g,pane.scrollLeft,pane.scrollTop,pane.clientHeight)
  }
  function change(next,point){
    if(!g||signal.aborted||mode===next&&!point)return
    const target=point||anchor()
    if(next==='all')remember=target
    mode=next;size(target)
  }
  function reveal(box){
    if(!box||!g)return
    const point={x:box.x+box.w/2,y:box.y+box.h/2}
    if(mode!=='width'){change('width',point);return}
    const top=box.y*g.sy+g.oy-pane.scrollTop
    if(top>8&&top+box.h*g.sy<g.h-8)return
    const scroll=castScroll(g,point)
    pane.scrollLeft=scroll.left;pane.scrollTop=scroll.top
    paint()
  }
  function size(target=anchor()){
    if(signal.aborted||!pane.clientWidth||!pane.clientHeight)return
    if(frame)cancelAnimationFrame(frame)
    frame=0
    // Remove the previous content's scrollbars before measuring. A narrow
    // desktop scrollbar must never make width mode scroll horizontally.
    sheet.style.width=sheet.style.height='0px'
    const whole=pane.clientWidth/layout.width*layout.height<=pane.clientHeight+.5
    tabs[0].hidden=whole
    if(whole&&mode==='all')mode='width'
    for(let i=0;i<3;i++){
      g=castGeometry(layout,{w:pane.clientWidth,h:pane.clientHeight},mode)
      sheet.style.width=g.sw+'px';sheet.style.height=g.sh+'px'
      sheet.style.marginLeft=g.ox+'px';sheet.style.marginTop=g.oy+'px'
      if(pane.clientWidth===g.w&&pane.clientHeight===g.h)break
    }
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(modes[i]===mode)))
    pane.dataset.mode=mode
    const p=castScroll(g,target)
    pane.scrollTop=p.top;pane.scrollLeft=p.left
    clip=null
    paint()
  }
  function paint(){
    if(signal.aborted||!g||!output)return
    const left=pane.scrollLeft,top=pane.scrollTop
    const visible=castWindow(layout,g,left,top)
    const source=comparing?doc:output
    const depth=g.sh-g.h
    position.textContent=mode==='all'?'点选一处放大':mode==='detail'?'拖动查看细节':depth<1?'已显示全图':
      top<1?'上下滚动查看':top>=depth-1?'已到图底':'阅读位置 '+clamp(Math.round(top/depth*100),1,99)+'%'
    if(clip&&shown===source&&clip.x<=visible.x&&clip.y<=visible.y&&
       clip.x+clip.w>=visible.x+visible.w&&clip.y+clip.h>=visible.y+visible.h)return
    // Guarding only a fraction of the viewport bounds memory and avoids
    // repainting the whole slice for every pixel of wheel movement.
    const {r,w,h,ratio}=castRaster(layout,g,left,top,window.devicePixelRatio||1)
    try{
      drawMini(scene,source,r,w*ratio,h*ratio)
      const ctx=scene.getContext('2d')
      if(!ctx||ctx.isContextLost?.())throw Error('Preview unavailable')
      scene.style.left=r.x*g.sx+'px';scene.style.top=r.y*g.sy+'px'
      scene.style.width=w+'px';scene.style.height=h+'px'
      error.hidden=true;clip=r;shown=source
    }catch{
      scene.width=scene.height=1;clip=shown=null;error.hidden=false
    }
  }
  function schedule(){
    if(!frame&&!signal.aborted)frame=requestAnimationFrame(()=>{frame=0;paint()})
  }
  function zoomAt(x,y){
    const p={x:clamp(x/g.sx,0,layout.width),y:clamp(y/g.sy,0,layout.height)}
    change(mode==='width'?'detail':'width',p)
  }
  // Browser touch panning is never intercepted. A simple tap zooms at the
  // point under the finger. Drag a zoomed desktop image in either direction.
  pane.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||!g||!sheet.contains(e.target))return
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:pane.scrollLeft,top:pane.scrollTop,
      shift:e.pointerType==='mouse'&&mode!=='all',moved:false}
    if(drag.shift)pane.setPointerCapture?.(e.pointerId)
  }
  pane.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(Math.hypot(dx,dy)>5)drag.moved=true
    if(drag.shift&&drag.moved){
      pane.classList.add('panning')
      pane.scrollLeft=drag.left-dx;pane.scrollTop=drag.top-dy
    }
  }
  function cancelDrag(){drag=null;pane.classList.remove('panning')}
  pane.onlostpointercapture=pane.onpointercancel=cancelDrag
  pane.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    const tap=!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=5
    cancelDrag()
    if(tap){
      const r=sheet.getBoundingClientRect()
      zoomAt(e.clientX-r.left,e.clientY-r.top)
    }
  }
  pane.onkeydown=e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return
    if(e.key==='Enter'){e.preventDefault();change(mode==='width'?'detail':'width')}
    if(e.key==='Home'||e.key==='End'){
      e.preventDefault();pane.scrollTop=e.key==='Home'?0:pane.scrollHeight
      paint()
    }
  }
  function contrast(on){
    if(signal.aborted||on===comparing||on&&compare.disabled)return
    comparing=on
    flag.hidden=!on
    compare.classList.toggle('comparing',on)
    // Synchronous release: the uncommitted image must not outlive the hold.
    paint()
  }
  const stop=()=>contrast(false)
  compare.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return
    compare.setPointerCapture?.(e.pointerId);contrast(true)
  }
  compare.onpointerup=compare.onpointercancel=compare.onlostpointercapture=compare.onblur=stop
  compare.oncontextmenu=e=>e.preventDefault()
  compare.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();contrast(true)}}
  compare.onkeyup=e=>{if(e.key===' '||e.key==='Enter')stop()}
  window.addEventListener('blur',stop,{signal})
  document.addEventListener('visibilitychange',stop,{signal})
  pane.addEventListener('scroll',schedule,{passive:true,signal})
  const resize=()=>{if(!g||g.w!==pane.clientWidth||g.h!==pane.clientHeight)size()}
  const ro=typeof ResizeObserver==='undefined'?null:new ResizeObserver(resize)
  ro?.observe(pane)
  window.addEventListener('resize',resize,{signal})
  signal.addEventListener('abort',()=>{
    ro?.disconnect();if(frame)cancelAnimationFrame(frame)
    scene.width=scene.height=1
    output=shown=clip=null
  },{once:true})
  size()
  return {center,reveal,focus:()=>pane.focus({preventScroll:true}),update(result){
    output={...doc,masks:result.masks}
    compare.disabled=!result.added&&!result.updated
    if(comparing)stop()
    else paint()
  }}
}
