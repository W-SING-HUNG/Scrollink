/* The plate's only sources are the three immutable, public case illustrations.
   Buttons and URLs commit first. The press just moves the ink between their
   measured positions. No old page, dialog, canvas or private frame is copied. */
;(()=>{
  const tray=document.querySelector('.exhibit.mounted')
  if(!tray||typeof MutationObserver==='undefined'||!window.matchMedia)return
  const plates=[...tray.querySelectorAll('.proof')]
  const allowed=window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)')
  const seen=()=>plates.findIndex(p=>!p.hidden)
  const playing=new Set()
  let prior=seen(),spent=false,drag=null
  function cancelDrag(){
    if(!drag)return
    const end=drag
    drag=null
    end.sheet.style.removeProperty('translate')
    try{end.sheet.releasePointerCapture(end.id)}catch{}
  }
  function stop(){
    cancelDrag()
    for(const fx of playing)try{fx.cancel()}catch{}
    playing.clear()
  }
  function mark(node,frames,duration,easing='cubic-bezier(.19,.82,.19,1)'){
    if(!node?.animate)return
    try{
      const fx=node.animate(frames,{duration,easing})
      if(!fx?.cancel)return
      playing.add(fx)
      fx.onfinish=fx.oncancel=()=>playing.delete(fx)
    }catch{stop()}
  }
  function dock(print,thumb){
    const box=print?.getBoundingClientRect?.(),port=thumb?.getBoundingClientRect?.()
    if(!box?.width||!port?.width)return null
    // CSS contact sheet: index labels live BELOW the image, not at its centre.
    const pixels=Math.min(74,Math.max(32,port.width-10,0),port.height*.75)
    const x=port.left+port.width/2-box.left-box.width/2
    const y=port.top+pixels*(2/3)-box.top-box.height/2
    return 'translate('+x+'px,'+y+'px) scale('+pixels/box.width+')'
  }
  function shift(){
    const next=seen(),last=prior
    if(next===last)return
    const repeat=playing.size>0
    prior=next
    stop()
    if(repeat||next<0||last<0||document.hidden||!allowed.matches)return
    const paper=plates[next],sheet=paper.querySelector('.proof-print')
    const sign=next>last?1:-1
    const start=dock(sheet,paper.querySelector('[data-print="'+next+'"]'))
    // Scale uniformly: no keystone, skew or rotation of the exported pixels.
    // A mono-direction transfer rather than a crossfade between two answers.
    mark(sheet,[
      {transform:start||'translateY('+sign*25+'px) scale(.96)',opacity:.88},
      {transform:'translateY('+(-sign*4)+'px) scale(.996)',opacity:1,offset:.79},
      {transform:'translateY(0) scale(1)',opacity:1}
    ],475,'cubic-bezier(.16,.64,.19,1)')
    mark(paper.querySelector('.proof-index span'),[
      {transform:'translateY('+sign*15+'px)',opacity:.2},
      {transform:'translateY(0)',opacity:1}
    ],320)
  }
  const observer=new MutationObserver(shift)
  for(const paper of plates)observer.observe(paper,{attributeFilter:['hidden']})
  // Direct swipe complements, never replaces, the labelled choices and keys.
  // Only intentionally horizontal motion captures a touch. A tap still zooms.
  if(window.PointerEvent&&tray.addEventListener){
    const buttons=[...tray.querySelectorAll('.proof-choices button')]
    function start(e){
      spent=false
      if(e.isPrimary===false||drag){cancelDrag();spent=true;return}
      if(e.button!==0||e.pointerType==='mouse')return
      const sheet=e.target.closest('.proof-print')
      if(!sheet||!sheet.setPointerCapture)return
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,sheet,held:false}
    }
    function move(e,finish=false){
      if(!drag||drag.id!==e.pointerId)return
      const d=drag,dx=e.clientX-d.x,dy=e.clientY-d.y
      if(!d.held){
        if(Math.max(Math.abs(dx),Math.abs(dy))<9){if(finish)cancelDrag();return}
        spent=true
        if(Math.abs(dx)<Math.abs(dy)*1.5){cancelDrag();return}
        if(!finish)try{d.sheet.setPointerCapture(d.id)}catch{cancelDrag();return}
        d.held=true
      }
      if(finish){
        const pick=Math.abs(dx)>=43&&Math.abs(dx)>1.25*Math.abs(dy)
        cancelDrag()
        const n=buttons.length,index=(seen()+(dx<0?1:n-1))%n
        if(pick)buttons[index]?.click()
      }else if(allowed.matches){
        // Stay within the page gutter even on a 320px display.
        d.sheet.style.setProperty('translate',Math.round(13*Math.tanh(dx/70))+'px 0')
      }
    }
    tray.addEventListener('pointerdown',start)
    tray.addEventListener('pointermove',e=>move(e),{passive:true})
    tray.addEventListener('pointerup',e=>move(e,true))
    for(const event of ['pointercancel','lostpointercapture'])tray.addEventListener(event,cancelDrag)
    tray.addEventListener('click',e=>{
      if(spent&&e.detail!==0&&e.target.closest('.proof-print')){
        e.preventDefault()
        e.stopImmediatePropagation()
        spent=false
      }
    },true)
    tray.addEventListener('keydown',e=>{if(e.key==='Escape')cancelDrag()})
    window.addEventListener('blur',cancelDrag)
  }
  allowed.addEventListener?.('change',stop)
  document.addEventListener('visibilitychange',stop)
  window.addEventListener('pagehide',e=>{stop();if(!e.persisted)observer.disconnect()})
})()
