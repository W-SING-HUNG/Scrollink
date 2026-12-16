import {el} from './ui.js'
import {drawDemoPage,demoPaper} from './demo-core.js'

const texts=['手机也能参加吗？可以，用前景给画面加个框。','下雨也去吗？小雨照常，暴雨会改期。','拍完能把大合照发出去吗？先征得入镜朋友同意。']
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
function canvas(w,h,paint){
  const c=el('canvas')
  c.width=w;c.height=h;c.setAttribute('aria-hidden','true')
  const ctx=c.getContext('2d',{alpha:false})
  if(!ctx||ctx.isContextLost?.())throw Error('无法读取画面。')
  paint(ctx)
  if(ctx.isContextLost?.())throw Error('无法读取画面。')
  return c
}
function dispose(canvas){canvas.width=canvas.height=1}

export function demoViewport(view,W,H,isZoom){
  // This borderless viewport owns the scrollbars. Its outer height is a
  // layout input, whereas clientHeight depends on whether the result of
  // this very calculation has triggered a horizontal track. Never feed
  // that decision back into the next resize.
  const {offsetWidth,offsetHeight,clientWidth}=view
  const pad=offsetWidth<470?10:23
  const side=Math.max(4,pad-Math.max(0,offsetWidth-clientWidth)/2)
  const h=Math.max(90,offsetHeight-pad*2),w=Math.max(100,clientWidth-2*side)
  const lim=Math.min(w,W*.88,570)
  const fit=Math.min(lim,h*W/H)
  const large=Math.min(W,Math.max(lim,fit*1.52))
  // Keep the whole row readable when the nominal zoom would require a
  // second scrollbar just to pan through the final few edge pixels.
  const zoom=fit<w*.9&&large>w&&large-w<=Math.max(4,offsetWidth-clientWidth)?w:large
  return {pad,side,h,w,width:isZoom?zoom:fit}
}

export function lightTable({root,source,signal,onZoom,onTurn}){
  const $=s=>root.querySelector(s),view=$('.dm-view'),well=$('.dm-well'),rail=$('.dm-map')
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const animations=new Set()
  let dimensions="", current=null,isRaw=false,isZoom=false,bands=[],sheets=[],W=1,H=1,paper
  const rotate=(node,frames,duration=520,delay=0)=>{
    if(!node?.animate||motion?.matches||signal.aborted)return
    try{
      const a=node.animate(frames,{duration,easing:'cubic-bezier(.18,.81,.19,1)',delay,fill:'backwards'})
      animations.add(a)
      a.onfinish=a.oncancel=()=>animations.delete(a)
    }catch{/* A motion primitive is never required to use the editor. */}
  }
  function clearFx(){
    for(const a of animations)a.cancel()
    animations.clear()
    for(const n of well.querySelectorAll('.dm-flash,.dm-impression'))n.remove()
  }
  motion?.addEventListener?.('change',clearFx,{signal})
  function clearSheets(){
    for(const c of well.querySelectorAll('canvas'))dispose(c)
    well.replaceChildren();sheets=[];bands=[]
  }
  const center=()=>paper?(view.scrollTop+view.clientHeight/2-paper.offsetTop)*H/(paper.offsetHeight||1):0
  function jump(y){
    if(!paper||!isZoom)return
    view.scrollTop=paper.offsetTop+Math.round(y*paper.offsetHeight/H)-view.clientHeight*.5
    updateMap()
  }
  function updateMap(){
    if(!paper||rail.hidden)return
    const top=clamp((view.scrollTop-paper.offsetTop)/paper.offsetHeight,0,1)
    const bottom=clamp((view.scrollTop+view.clientHeight-paper.offsetTop)/paper.offsetHeight,0,1)
    const box=rail.lastElementChild
    box.style.top=100*top+'%'
    box.style.height=100*(bottom-top)+'%'
    rail.setAttribute('aria-valuenow',Math.round(100*view.scrollTop/Math.max(1,view.scrollHeight-view.clientHeight)))
  }
  function resize(target){
    const y=target??center()
    const {pad,side,h,w,width}=demoViewport(view,W,H,isZoom)
    well.style.setProperty('--dm-pad',pad+'px')
    well.style.setProperty('--dm-side',side+'px')
    if(isRaw){
      well.style.setProperty('--dm-strip',Math.max(60,Math.min((w-18)/3,(h-17)*780/1688))+'px')
      return
    }
    if(!paper)return
    well.style.setProperty('--dm-width',width+'px')
    if(isZoom){
      view.scrollLeft=(view.scrollWidth-view.clientWidth)/2
      jump(y)
    }
    else view.scrollTop=0
    updateMap()
  }
  const measure=()=>view.clientWidth+'x'+view.offsetHeight+'@'+view.offsetWidth
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
    const after=measure()
    if(after===dimensions)return
    dimensions=after
    resize()
  }):null
  observer?.observe(view)
  globalThis.addEventListener('resize',()=>resize(),{signal})
  view.addEventListener('scroll',updateMap,{passive:true,signal})
  rail.addEventListener('keydown',e=>{
    const by={ArrowRight:.1,ArrowLeft:-.1,ArrowDown:.1,ArrowUp:-.1,PageDown:.7,PageUp:-.7}
    if(e.key==='Home'||e.key==='End'||Object.hasOwn(by,e.key)){
      e.preventDefault()
      view.scrollTop=e.key==='Home'?0:e.key==='End'?view.scrollHeight:view.scrollTop+view.clientHeight*by[e.key]
    }
  },{signal})
  function seek(e){
    const r=rail.getBoundingClientRect()
    jump(H*(e.clientY-r.top)/r.height)
  }
  rail.addEventListener('pointerdown',e=>{
    if(e.isPrimary&&e.button===0){rail.setPointerCapture?.(e.pointerId);seek(e)}
  },{signal})
  rail.addEventListener('pointermove',e=>{if(rail.hasPointerCapture?.(e.pointerId))seek(e)},{signal})
  function map(){
    rail.hidden=!isZoom||!paper||!['stitch','redact'].includes(current.state.step)
    if(rail.firstElementChild)dispose(rail.firstElementChild)
    rail.replaceChildren()
    if(rail.hidden)return
    const thumb=canvas(110,Math.round(110*H/W),c=>{
      c.fillStyle='#fff';c.fillRect(0,0,c.canvas.width,c.canvas.height)
      for(const {c:p,y,h} of bands){
        const from=Math.round(y*c.canvas.height/H),to=Math.round((y+h)*c.canvas.height/H)
        c.drawImage(p,0,from,110,to-from)
      }
    })
    rail.style.aspectRatio=W+'/'+H
    rail.append(thumb,el('span'))
  }
  function addBand(key,y,h,draw){
    const row=el('div','dm-piece')
    const c=canvas(W,h,draw)
    row.append(c);paper.append(row)
    row.dataset.key=key
    bands.push({key,y,h,c,row})
    return row
  }
  function guide(y,idx){
    const mark=el('i','dm-seam')
    mark.style.top=100*y/H+'%'
    mark.setAttribute('aria-hidden','true')
    mark.dataset.index=String(idx+1)
    paper.append(mark)
  }
  function fxPulse(kind){
    if(motion?.matches||!paper)return
    const marks=kind==='redact'?current.masks:kind==='excerpt'?current.snap.excerptInfo.gaps:[]
    const middle=center()
    for(const [i,m] of marks.entries()){
      if(Math.abs(m.y-middle)>(view.clientHeight+200)*.82*H/(paper.offsetHeight||1))continue
      const ring=el('i','dm-impression')
      ring.setAttribute('aria-hidden','true')
      Object.assign(ring.style,{left:100*(m.x||0)/W+'%',top:100*m.y/H+'%',width:100*(m.w||W)/W+'%',height:100*m.h/H+'%'})
      paper.append(ring)
      const delay=Math.min(310,Math.abs(m.y-middle)*.27)+i%3*27
      if(m.alias){
        const decal=el('i','dm-mark-fx')
        decal.setAttribute('aria-hidden','true')
        Object.assign(decal.style,{left:ring.style.left,top:ring.style.top,width:ring.style.width,height:ring.style.height,
          background:m.color})
        paper.append(decal)
        rotate(decal,[{opacity:0,transform:'translate('+(m.x>390?'60':'-60')+'%,-52%) scale(1.4)'},
          {opacity:.92,offset:.37,transform:'translate(0,0) scale(1.08)'},{opacity:0,transform:'scale(.75)'}],560,delay)
      }
      rotate(ring,[
        {opacity:0,transform:m.alias?'translateY(-25px) scale(1.7)':'scaleX(.05)'},
        {opacity:1,offset:.37,transform:'none'},
        {opacity:0,transform:m.alias?'scale(1.6)':'scaleX(1.08)'}],690,delay)
    }
    const line=el('i','dm-flash')
    line.setAttribute('aria-hidden','true')
    line.style.top=clamp(100*center()/H,0,100)+'%'
    paper.append(line)
    const reach=view.clientHeight*.56
    rotate(line,[{opacity:0,transform:'translateY(-'+reach+'px) scaleX(.2)'},
      {opacity:1,offset:.25},{opacity:1,offset:.72},{opacity:0,transform:'translateY('+reach+'px) scaleX(.94)'}],740)
  }
  function animatePieces(before,kind){
    const frame=view.getBoundingClientRect()
    const unit=Math.min((frame.width-32)/3.2,frame.height*.38)
    for(const [i,{key,row}] of bands.entries()){
      const r=row.getBoundingClientRect()
      if(!r.width||!r.height)continue
      let b=before.get(key)
      if(!b&&kind==='stitch'&&!isRaw){
        b={x:frame.left+frame.width*.5+(i-1)*unit*1.07-unit/2,y:frame.top+frame.height*.5-r.height*unit/r.width/2,width:unit}
      }
      if(b){
        const dx=b.x-r.x,dy=b.y-r.y,f=b.width/r.width
        if(Math.abs(dx)+Math.abs(dy)<.5&&Math.abs(f-1)<.004)continue
        const start='translate('+dx+'px,'+dy+'px) scale('+f+')'
        rotate(row,[{transform:start},{transform:'translateY('+((i%2?-1:1)*3)+'px)',offset:.84},{transform:'none'}],kind==='stitch'?780:475,Math.min(i,3)*48)
      }else{
        rotate(row,[{transform:'translateX('+(i%2?-62:62)+'px) scale(.89)',opacity:.4},{transform:'none',opacity:1}],510,i*44)
      }
    }
  }
  function paint(doc,{raw=false,zoom=false,page=0,at,reason='entry',direction=1,target=null}={}){
    releaseGesture(false);activePage=page
    clearFx()
    const before=new Map(bands.map(({key,row})=>[key,row.getBoundingClientRect()]))
    const prev=center(),kind=doc.state.step
    current=doc;isRaw=raw&&!zoom;isZoom=zoom
    clearSheets()
    view.scrollLeft=0
    paper=null
    const words=texts.filter((_,i)=>doc.state.bits&(1<<i)).join('')
    let what=words
    if(kind==='export'){
      const {from,to}=doc.pages[page]
      what=texts.filter((_,i)=>doc.state.bits&(1<<i)).filter((_,i)=>{
        const s=doc.snap.excerptInfo.spans[i]
        return s.y+s.h>from&&s.y<to
      }).join('')
    }
    well.dataset.kind=kind;well.classList.toggle('dm-raw',isRaw)
    view.classList.toggle('dm-read',isZoom)
    view.classList.toggle('dm-pages',raw&&zoom||kind==='export'&&doc.pages.length>1)
    if(isRaw){
      for(const [i,f] of source.frames.entries()){
        const row=el('button','dm-frame')
        row.dataset.do='frame';row.dataset.val=String(i);row.type='button'
        row.setAttribute('aria-label','放大第 '+(i+1)+' 张原图')
        const c=canvas(f.width,f.height,ctx=>ctx.drawImage(f.canvas,0,0))
        row.append(c,el('span','',String(i+1)))
        well.append(row);bands.push({key:'frame'+i,row,c})
      }
      well.setAttribute('role','group')
      well.setAttribute('aria-label','原始三张截图按顺序排列，含重复对话和工具栏。')
      map();resize();dimensions=measure();animatePieces(before,kind);return
    }
    const identity=doc.state.anonymous?'已按预设匿名。':'未匿名，导出保留原头像与昵称。'
    well.setAttribute('role','img')
    paper=el('div','dm-paper')
    well.append(paper)
    if(raw){
      const frame=source.frames[page]
      W=frame.width;H=frame.height
      addBand('frame'+page,0,H,c=>c.drawImage(frame.canvas,0,0))
      well.setAttribute('aria-label','原始截图 '+(page+1)+' / 3，未匿名。')
    }else if(kind==='stitch'||kind==='redact'){
      W=source.layout.width;H=source.layout.height
      for(const seg of source.layout.segments){
        addBand('frame'+seg.index,seg.y,seg.h,c=>{
          if(kind==='stitch')c.drawImage(seg.frame.canvas,0,seg.top,W,seg.h,0,0,W,seg.h)
          else{c.translate(0,-seg.y);doc.paint(c,{x:0,y:seg.y,w:W,h:seg.h})}
        })
      }
      if(kind==='stitch')for(const marker of source.layout.seams)guide(marker.y,marker.index)
      well.setAttribute('aria-label','周末摄影社，三张聊天截图已拼成一张。'+(kind==='redact'&&doc.state.anonymous?'头像与昵称等已替换。':'原始对话。')+texts.join(''))
    }else if(kind==='excerpt'){
      W=doc.width;H=doc.height
      const {spans,gaps}=doc.snap.excerptInfo
      for(const r of [...spans,...gaps].sort((a,b)=>a.y-b.y)){
        addBand((spans.includes(r)?'cut':'gap')+r.start,r.y,r.h,c=>{
          c.translate(0,-r.y);doc.snap.paint(c,{x:0,y:r.y,w:W,h:r.h})
        })
      }
      well.setAttribute('aria-label',identity+words)
    }else{
      const p=doc.pages[page],mat=demoPaper(doc,p)
      W=mat.width;H=mat.height
      paper.style.aspectRatio=W+'/'+H
      if(doc.pages.length>1&&!isZoom){
        for(let k=doc.pages.length-1;k>=1;k--){
          const edge=el('i','dm-under')
          edge.style.setProperty('--dm-sheet',k)
          paper.append(edge);sheets.push(edge)
        }
      }
      const pageCanvas=canvas(p.width,p.height,c=>drawDemoPage(c,doc,page))
      Object.assign(pageCanvas.style,{position:'absolute',top:100*mat.y/H+'%',left:100*mat.x/W+'%',width:100*p.width/W+'%'})
      const face=el('div','dm-face')
      face.append(pageCanvas)
      paper.append(face)
      well.setAttribute('aria-label',identity+'成片 '+(page+1)+' / '+doc.pages.length+'。'+what)
      if(reason!=='zoom'){
        rotate(face,[{transform:'translate('+(direction*26)+'%, -7%) scale(.89)',opacity:.94},{transform:'translateX('+(-direction*2)+'%)',offset:.72},{transform:'none',opacity:1}],reason==='turn'?355:620)
        for(const [i,s] of sheets.entries())rotate(s,[{opacity:.3,transform:'translateX(-28%)'},{opacity:1}],450,i*85)
      }
    }
    if(target){
      const focus=el('i','dm-target')
      focus.setAttribute('aria-hidden','true')
      Object.assign(focus.style,{left:100*target.x/W+'%',top:100*target.y/H+'%',width:100*target.w/W+'%',height:100*target.h/H+'%'})
      paper.append(focus)
    }
    map();resize(at??(reason==='zoom'?prev:0));dimensions=measure()
    if(reason!=='zoom'){
      if(kind!=='export'&&kind!=='redact'&&reason!=='seam')animatePieces(before,kind)
      if(!raw&&(kind==='stitch'||kind==='excerpt'||(kind==='redact'&&doc.state.anonymous)))fxPulse(kind)
    }
  }

  // Do not capture vertical scroll, pinch or assist clicks. Page swipes have
  // keyboard/tap equivalents; only a committed horizontal stroke changes pages.
  // A physical page drag reveals the actual neighbouring, already edited
  // sheet. Place it on the same paper, not a duplicate of the current card.
  // Only one extra raster exists, only for a deliberate horizontal drag.
  let gesture=null,activePage=0
  function releaseGesture(reset=true){
    const g=gesture
    gesture=null
    if(!g)return
    const start=g.face?.style.transform
    if(g.face)g.face.style.transform=''
    if(g.under){dispose(g.under.firstChild);g.under.remove()}
    if(reset&&start)rotate(g.face,[{transform:start},{transform:'none'}],230)
  }
  function attachNeighbor(g,index){
    if(g.under){dispose(g.under.firstChild);g.under.remove();g.under=null}
    g.index=index
    const q=current.pages[index]
    if(!q)return
    const raster=canvas(q.width,q.height,c=>drawDemoPage(c,current,index))
    const layout=demoPaper(current,q)
    Object.assign(raster.style,{position:'absolute',left:100*layout.x/layout.width+'%',top:100*layout.y/layout.height+'%',width:100*q.width/layout.width+'%'})
    g.under=el('div','dm-page-beneath')
    g.under.setAttribute('aria-hidden','true')
    g.under.append(raster)
    g.face.before(g.under)
  }
  function slide(dx){
    const g=gesture
    if(!g?.face||motion?.matches||g.vertical||g.unavailable)return
    const index=activePage+(dx<0?1:-1),valid=!!current.pages[index]
    if(index!==g.index){
      try{attachNeighbor(g,index)}catch{g.unavailable=true;return}
    }
    const x=clamp(dx*(valid ? .86 : .17),-g.width*.92,g.width*.92)
    const tilt=Math.min(1,Math.abs(x)/g.width)
    g.face.style.transform='translateX('+x+'px) scale('+(1-tilt*.042)+')'
  }
  view.addEventListener('pointerdown',e=>{
    releaseGesture()
    if(!e.isPrimary||e.button!==0||e.target.closest('button'))return
    const pages=view.classList.contains('dm-pages')&&view.scrollWidth<=view.clientWidth+1
    const face=pages&&!isZoom&&paper?.querySelector('.dm-face')
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,vertical:false,pages,face:face||null,width:paper?.offsetWidth||1}
  },{signal})
  view.addEventListener('pointermove',e=>{
    if(!gesture||gesture.id!==e.pointerId)return
    const dx=e.clientX-gesture.x,x=Math.abs(dx),y=Math.abs(e.clientY-gesture.y)
    if(Math.max(x,y)>9)gesture.moved=true
    if(y>10&&y>x){
      gesture.vertical=true
      if(gesture.face?.style.transform)releaseGesture()
      return
    }
    if(gesture.pages&&!gesture.vertical&&x>9&&x>1.5*y){
      if(!gesture.captured){
        gesture.captured=true
        try{view.setPointerCapture?.(e.pointerId)}catch{}
      }
      slide(dx)
    }
  },{signal})
  view.addEventListener('pointercancel',()=>releaseGesture(),{signal})
  view.addEventListener('lostpointercapture',e=>{if(e.target===view)releaseGesture()},{signal})
  globalThis.addEventListener('blur',()=>releaseGesture(),{signal})
  globalThis.addEventListener('keydown',e=>{if(e.key==='Escape')releaseGesture()},{signal})
  motion?.addEventListener?.('change',()=>releaseGesture(false),{signal})
  view.addEventListener('pointerup',e=>{
    const g=gesture
    if(!g||g.id!==e.pointerId)return
    const dx=e.clientX-g.x,dy=e.clientY-g.y
    const flip=g.pages&&!g.vertical&&Math.abs(dx)>Math.max(36,Math.abs(dy)*1.5)
    releaseGesture(!flip)
    if(flip)onTurn(dx<0?1:-1)
    else if(!g.moved&&Math.max(Math.abs(dx),Math.abs(dy))<=9&&well.contains(e.target)){
      const r=paper?.getBoundingClientRect()
      onZoom(r?(e.clientY-r.y)*H/r.height:0)
    }
  },{signal})
  view.addEventListener('keydown',e=>{
    if(e.target!==view)return
    if(e.key==='Enter'&&!isRaw){e.preventDefault();onZoom(center());return}
    if(view.classList.contains('dm-pages')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      e.preventDefault();onTurn(e.key==='ArrowLeft'?-1:1)
    }
  },{signal})
  signal.addEventListener('abort',()=>{
    releaseGesture(false);clearFx();observer?.disconnect();clearSheets();rail.replaceChildren()
  },{once:true})
  return {paint,jump,center,rotate,clearFx}
}
