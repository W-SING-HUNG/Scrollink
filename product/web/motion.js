/* A three-position hand press. The fictional input and the static gallery
   thumbnails are not an editor preview. All links and readable final states
   commit before the optional, interruptible mechanical layers. */
;(()=>{
  'use strict'
  const art=document.querySelector('.brand-art .fold-art')
  if(!art||art.dataset.proof)return
  const parts=name=>[...art.querySelectorAll('.st-'+name)]
  const leaves=parts('leaf'),faces=parts('face'),marks=parts('id')
  const [top]=parts('feed'),[bottom]=parts('tail'),[cover]=parts('cover')
  const [joint]=parts('joint'),[stitch]=parts('stitch'),[ticks]=parts('teeth')
  if(leaves.length!==2||faces.length!==2||marks.length!==2||!top||!bottom||!cover||!joint||!stitch||!ticks)return
  const dock=art.parentNode.querySelector('.st-dock'),deck=art.parentNode.querySelector('.st-deck')
  if(!dock||!deck)return
  const toggles=[...dock.querySelectorAll('button[data-switch]')],prints=[...deck.querySelectorAll('a')]
  const [pair]=parts('pair'),[slide]=parts('slide'),rings=parts('ring')
  if(!pair||!slide||rings.length!==2||toggles.length!==3||prints.length!==3)return
  const button=document.createElement('button'),key=document.createElement('span')
  button.setAttribute('aria-label','重播拼接和匿名')
  button.title='重播拼接和匿名'
  button.type='button'
  button.className='press-switch'
  key.className='st-key'
  key.setAttribute('aria-hidden','true')
  button.append(key)
  const printed=art.getAttribute('aria-label')
  const original='虚构对话，显示头像与昵称。小满问「下雨也去吗？」相机头像的群友答「小雨照常，暴雨会改期。上午十点前我在群里通知。」'
  let free,mouse
  try{
    free=window.matchMedia?.('(prefers-reduced-motion: no-preference) and (forced-colors: none)')
    mouse=window.matchMedia?.('(hover: hover) and (pointer: fine)')
  }catch{}
  const active=new Set()
  function stop(){
    for(const fx of active)try{fx.cancel()}catch{}
    active.clear()
  }
  const release='cubic-bezier(.19,.82,.19,1)'
  function play(node,frames,duration,delay=0,easing=release){
    const fx=node.animate(frames,{duration,delay,easing,fill:'backwards'})
    if(!fx?.cancel)throw Error('No cancellation')
    active.add(fx)
    fx.onfinish=fx.oncancel=()=>active.delete(fx)
  }
  function select(which){
    dock.style.setProperty('--slot',String(toggles.findIndex(t=>t.dataset.switch===which)))
    for(const t of toggles)t.setAttribute('aria-pressed',String(t.dataset.switch===which))
    deck.hidden=which!=='output'
    art.dataset.proof=which
  }
  function commit(isPrint){
    select(isPrint?'print':'original')
    art.setAttribute('aria-label',isPrint?printed:original)
  }
  function stamp(isPrint,first=false){
    const busy=active.size>0&&!first,leaving=art.dataset.proof==='output'
    stop()
    commit(isPrint)
    if(document.hidden||!free?.matches||typeof art.animate!=='function')return
    try{
      // Interrupting an entrance should never restart it or briefly expose
      // the opposite state. A short registration tap still acknowledges it.
      if(busy){
        play(key,[{transform:'scale(.89)'},{transform:'scale(1)'}],140)
        return
      }
      if(leaving&&!first){
        play(pair,[{transform:'scale(.77) translateY(-55px)',opacity:.1},{transform:'scale(1.014)',opacity:1,offset:.76},{transform:'scale(1)',opacity:1}],395)
        for(const [i,leaf] of leaves.entries()){
          const to=isPrint?'translate(0,0)':(i?'translate(-44px,29px)':'translate(44px,-29px)')
          play(leaf,[{transform:'translate(0,'+(i?-54:54)+'px)'},{transform:to}],380,i*25)
        }
        return
      }
      if(!first)play(key,[{transform:'translateX(-2px)'},{transform:'translateX(2px)',offset:.45},{transform:'translateX(0)'}],215)
      const tight='translate(0,0)', flat='scale(1)'
      const collapse={transform:'scale(.09,1)',opacity:1}
      const full={transform:flat,opacity:1}
      const near=first?660:216
      for(const [i,paper] of leaves.entries()){
        const offset=i?'translate(-44px,29px)':'translate(44px,-29px)'
        const recoil=i?'translate(3px,-5px)':'translate(-3px,5px)'
        play(paper,isPrint?[{transform:offset},{transform:offset,offset:first?.15:0},{transform:recoil,offset:.79},{transform:tight}]:[{transform:tight},{transform:recoil,offset:.18},{transform:offset}],first?568:320,first?85:0,'cubic-bezier(.35,.08,.24,1)')
        const was=isPrint?faces[i]:marks[i],now=isPrint?marks[i]:faces[i]
        const at=near+(first?258:125)*i, pinch=first?109:82
        play(was,[full,collapse],pinch,at,'cubic-bezier(.52,0,.76,.4)')
        play(now,[{...collapse,opacity:0},{...collapse,offset:.02},
          {transform:'scale(1.19,1.13)',opacity:1,offset:.69},full],first?255:214,at+pinch)
        // Keep the round-ended ticks within the 113-unit type clearance,
        // including the sheet's 3-unit registration recoil.
        play(rings[i],[{transform:'scale(.64)',opacity:0},{transform:'scale(1)',opacity:1,offset:.34},{transform:'scale(1.03)',opacity:1,offset:.61},{transform:'scale(1.06)',opacity:0}],first?397:292,at+pinch-23)
      }
      for(const [i,part] of [top,bottom].entries()){
        const draw='translateY('+(i?-1:1)*(first?91:44)+'px)'
        play(part,first?[{transform:draw},{transform:tight}]:
          [{transform:tight},{transform:draw,offset:.39},{transform:tight}],first?719:390,first?i*90:0)
      }
      const out={transform:'scaleX(.015)',opacity:0},ink={transform:flat,opacity:1}
      play(cover,isPrint?[out,ink]:[ink,out],first?317:209,first?750:252)
      play(ticks,isPrint?[{transform:'scaleY(.38)',opacity:.24},ink]:[ink,{transform:'scaleY(.38)',opacity:.24}],205,first?985:354)
      if(isPrint){
        play(joint,[{opacity:0},{opacity:1}],100,first?395:148)
        play(slide,[{opacity:0,transform:'translateX(-15px)'},{opacity:1,offset:.09},{opacity:1,transform:'translateX(884px)',offset:.90},{opacity:0,transform:'translateX(892px)'}],first?563:390,first?403:165,'cubic-bezier(.45,.06,.2,1)')
        play(stitch,[out,{transform:flat,opacity:1,offset:.64},{transform:flat,opacity:0}],first?740:441,first?420:160)
      }
    }catch{stop()}
  }
  // The same three gallery images arrive in registration, then separate into
  // linked sheets. Use native links so jumping straight to a sheet works
  // with Enter, touch, auxiliary clicks, and the offline viewer.
  function eject(){
    const again=art.dataset.proof==='output'
    stop()
    select('output')
    art.setAttribute('aria-label','三张虚构群聊成片，点选下方纸页查看完整问答。')
    if(again||document.hidden||!free?.matches||typeof art.animate!=='function')return
    try{
      play(pair,[{transform:'scale(1)',opacity:1},{transform:'scale(.94,.81)',opacity:1,offset:.3},{transform:'translateY(140px) scale(.24,.2)',opacity:0}],349)
      play(top,[{transform:'translateY(0)'},{transform:'translateY(63px)',offset:.34},{transform:'translateY(0)'}],450)
      play(bottom,[{transform:'translateY(0)'},{transform:'translateY(-59px)',offset:.51},{transform:'translateY(0)'}],492)
      for(const [i,print] of prints.entries()){
        const shift=(1-i)*110
        play(print,[{transform:'translate('+shift+'%,23%) scale(.36)',opacity:0},
          {transform:'translate('+shift+'%,-7%) scale(.94)',opacity:1,offset:.27},
          {transform:'translate('+(-.033*shift)+'%,0) scale(1)',opacity:1,offset:.80},
          {transform:'translate(0,0) scale(1)',opacity:1}],577,174+Math.abs(i-1)*45+i*23,'cubic-bezier(.24,.01,.21,1)')
      }
    }catch{stop()}
  }
  // An optional direct feed. Pull either way; move back before release
  // to cancel. Touch screens keep native pan-y and pinch zoom. Only a
  // horizontal gesture captures a pointer. Escape also returns the stock.
  let grip=null,swallow=false
  const unit=x=>Math.max(0,Math.min(1,x))
  function draw(p,dx){
    const pull=Math.sin(Math.PI*p),away=1-p
    const tracks=[]
    for(const [i,leaf] of leaves.entries()){
      const d=i?-1:1
      const x=d*44*away+dx*pull*29
      const y=-d*(29*away+19*pull)
      tracks.push([leaf,{transform:'translate('+x+'px,'+y+'px)'}])
      const t=unit((p-.18-i*.12)/.5)
      tracks.push([marks[i],{transform:'scaleX('+(.05+.95*unit(2*t-1))+')',opacity:t>.5?1:0}])
      tracks.push([faces[i],{transform:'scaleX('+(.05+.95*unit(1-2*t))+')',opacity:t<=.5?1:0}])
    }
    tracks.push([cover,{transform:'scaleX('+unit((p-.24)/.44)+')',opacity:p>.24?1:0}])
    tracks.push([ticks,{opacity:.24+.76*p}],[joint,{opacity:unit((p-.82)/.18)}])
    return tracks
  }
  function settle(release=false){
    const g=grip
    if(!g)return
    grip=null
    if(!g.last)return
    swallow=true
    delete art.dataset.pulling
    try{art.releasePointerCapture(g.id)}catch{}
    const print=release?g.p>=.5:g.print
    const end=draw(print?1:0,0)
    commit(print)
    for(const [node,frame] of g.last){
      for(const k of Object.keys(frame))node.style.removeProperty(k)
    }
    if(!release||!g.live||!free?.matches||document.hidden)return
    try{
      for(const [i,[node,frame]] of g.last.entries()){
        play(node,[frame,end[i][1]],177)
      }
    }catch{stop()}
  }
  if(window.PointerEvent&&typeof art.setPointerCapture==='function'){
    art.dataset.canPull='true'
    art.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){settle();swallow=true;return}
      swallow=false
      if(grip)settle()
      if(e.button!==0||document.hidden||art.dataset.proof==='output')return
      const width=art.getBoundingClientRect().width
      grip={id:e.pointerId,x:e.clientX,y:e.clientY,travel:Math.max(76,Math.min(158,width*.29)),
        live:free?.matches&&typeof art.animate==='function',print:art.dataset.proof==='print'}
    })
    art.addEventListener('pointermove',e=>{
      if(!grip||e.pointerId!==grip.id)return
      const g=grip,dx=e.clientX-g.x,dy=e.clientY-g.y
      if(!g.last){
        if(Math.max(Math.abs(dx),Math.abs(dy))<9)return
        if(Math.abs(dx)<1.4*Math.abs(dy)){grip=null;swallow=true;return}
        try{art.setPointerCapture(g.id)}catch{grip=null;swallow=true;return}
        stop()
        art.dataset.pulling='true'
      }
      const amount=unit(Math.abs(dx)/g.travel)
      g.p=g.print?1-amount:amount
      // A reduced-motion drag still needs to consume the browser's click.
      // Commit on pointerup only. Never draw an intermediate frame.
      if(!g.live){g.last=[];return}
      g.last=draw(g.p,Math.sign(dx))
      for(const [node,frame] of g.last){
        for(const [k,v] of Object.entries(frame))node.style.setProperty(k,String(v))
      }
    },{passive:true})
    art.addEventListener('pointerup',e=>{
      const g=grip
      if(!g||e.pointerId!==g.id)return
      // The release can be newer than the last coalesced pointer move.
      const dx=Math.abs(e.clientX-g.x),dy=Math.abs(e.clientY-g.y)
      if(!g.last&&Math.max(dx,dy)<9){grip=null;return}
      swallow=true
      if(dx<1.4*dy){settle();return}
      const amount=unit(dx/g.travel)
      g.p=g.print?1-amount:amount
      g.last??=[]
      settle(true)
    })
    window.addEventListener('keydown',e=>{
      if(grip&&e.key==='Escape'){swallow=true;settle()}
    })
    for(const event of ['pointercancel','lostpointercapture','pointerleave']){
      art.addEventListener(event,e=>{
        if(grip&&grip.id===e.pointerId&&(event!=='pointerleave'||!grip.last))settle()
      })
    }
    art.addEventListener('click',e=>{
      if(swallow&&e.detail!==0){swallow=false;e.preventDefault()}
    },true)
    window.addEventListener('blur',()=>settle())
  }
  // A tiny mechanical gaze follows an actual mouse, never the press or
  // the text. Sample bounds once per visit, not in the pointermove loop.
  let bounds=null
  function reset(){
    bounds=null
    art.style.removeProperty('--gaze-x')
    art.style.removeProperty('--gaze-y')
  }
  function setReplay(){
    button.hidden=!free?.matches||typeof art.animate!=='function'
  }
  function clear(){settle();stop();reset();setReplay()}
  art.addEventListener('pointerenter',e=>{
    if(free?.matches&&mouse?.matches&&e.pointerType==='mouse')bounds=art.getBoundingClientRect()
  })
  art.addEventListener('pointermove',e=>{
    if(grip||!bounds?.width||!bounds.height||e.pointerType!=='mouse')return
    const {left,top,width,height}=bounds
    const x=Math.round(Math.max(-5,Math.min(10,16*(e.clientX-left)/width-5)))
    const y=Math.round(Math.max(-10,Math.min(4,14*(e.clientY-top)/height-10)))
    art.style.setProperty('--gaze-x',x+'px')
    art.style.setProperty('--gaze-y',y+'px')
  },{passive:true})
  for(const name of ['pointerleave','pointercancel'])art.addEventListener(name,reset)
  art.id='press-proof'
  button.setAttribute('aria-controls',art.id)
  deck.id='press-cases'
  for(const toggle of toggles){
    toggle.setAttribute('aria-controls',toggle.dataset.switch==='output'?deck.id:art.id)
    toggle.addEventListener('click',()=>{
      settle()
      const next=toggle.dataset.switch
      if(next==='output')eject()
      else if(next!==art.dataset.proof)stamp(next==='print')
      else if(next==='print')stamp(true,true)
      else stop()
    })
  }
  button.addEventListener('click',()=>{settle();stamp(true,true)})
  setReplay()
  dock.append(button)
  dock.hidden=false
  free?.addEventListener?.('change',clear)
  mouse?.addEventListener?.('change',reset)
  document.addEventListener('visibilitychange',clear)
  window.addEventListener('pagehide',clear)
  stamp(true,true)
})()
