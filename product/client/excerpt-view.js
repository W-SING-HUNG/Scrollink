/**
 * Virtual sheets keep the full source scrollable, but render only the
 * viewport plus a small guard. Selections are DOM handles, never image pixels.
 */
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

export function createSheet(scroll,signal,onError,{page=scroll.querySelector('.excerpt-page'),inset=18,pad=22,minWidth=54,pinRow=null}={}) {
  const canvas=page.querySelector('canvas');
  const ctx=canvas.getContext('2d');
  let source=null,scale=1,fit=false,raf=0,top=-1,bottom=-1;
  let failed=false,lastWidth=0,lastHeight=0,requested=null;
  // A responsive pane can be hidden or clamped before its resize callback.
  // Keep the last meaningful *source row*, not a stale DOM scroll offset.
  let readingRow=null,placedTop=null;
  const center=()=>scale?(scroll.scrollTop+scroll.clientHeight/2-page.offsetTop)/scale:0;
  function focus(y) {
    readingRow=y;
    if(!scroll.clientHeight){requested=y;return}
    scroll.scrollTop=page.offsetTop+scale*y-scroll.clientHeight/2;
    placedTop=scroll.scrollTop;
    requested=null;
    schedule();
  }
  function draw() {
    raf=0;
    if(!source||signal.aborted||!scroll.clientHeight||!scroll.clientWidth||failed)return;
    const {width,height}=source.layout;
    const a=Math.max(0,(scroll.scrollTop-page.offsetTop)/scale);
    const b=Math.min(height,(scroll.scrollTop-page.offsetTop+scroll.clientHeight)/scale);
    if(top>=0&&a>=top&&b<=bottom)return;
    if(!ctx||ctx.isContextLost?.()){failed=true;onError();return}
    const first=clamp(Math.floor(a-24/scale),0,height-1);
    const last=clamp(Math.ceil(b+24/scale),first+1,height);
    const ratio=Math.min(2,window.devicePixelRatio||1);
    const w=Math.max(1,Math.min(2048,Math.ceil(width*scale*ratio)));
    const h=Math.max(1,Math.min(3000,Math.ceil((last-first)*scale*ratio)));
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    canvas.style.top=first*scale+'px';
    canvas.style.height=(last-first)*scale+'px';
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,w,h);
    const sy=h/(last-first);
    ctx.setTransform(w/width,0,0,sy,0,-first*sy);
    try {
      source.paint(ctx,{x:0,y:first,w:width,h:last-first});
      if(ctx.isContextLost?.())throw new Error('读取失败');
      top=first;bottom=last;
    } catch(error) {
      canvas.width=canvas.height=1;failed=true;onError(error);
    }
  }
  function schedule() {
    if(!raf&&!signal.aborted)raf=requestAnimationFrame(draw);
  }
  function resize(force=false) {
    if(signal.aborted||!source||!scroll.clientWidth||!scroll.clientHeight)return;
    const cw=scroll.clientWidth,ch=scroll.clientHeight;
    if(!force&&cw===lastWidth&&ch===lastHeight)return;
    // On a rotation the DOM already has the new clientHeight. Deriving the
    // old centre from that new size can strand the marker offscreen.
    const old=requested??pinRow?.()??readingRow??(lastWidth?(scroll.scrollTop+lastHeight/2-page.offsetTop)/scale:null);
    lastWidth=cw;lastHeight=ch;
    const {width,height}=source.layout;
    const sw=Math.max(1,cw-2*inset),sh=Math.max(1,ch-2*pad);
    const normal=Math.min(3,sw/width);
    scale=fit?Math.min(normal,Math.max(Math.min(sw,minWidth)/width,sh/height)):normal;
    page.style.width=scale*width+'px';
    page.style.height=scale*height+'px';
    page.style.marginBlockStart=Math.max(pad,(ch-scale*height)/2)+'px';
    top=bottom=-1;
    if(old!=null)focus(old);
    schedule();
  }
  function update(v,overview=fit){
    if(source!==v||fit!==overview){
      source=v;
      fit=overview;
      if(!scroll.clientHeight){lastWidth=0;top=bottom=-1}
      resize(true);
    }
  }
  function rowAt(clientY){
    const bounds=page.getBoundingClientRect();
    return clamp(Math.round((clientY-bounds.top)/Math.max(1,bounds.height)*source.layout.height),
      0,source.layout.height);
  }
  scroll.addEventListener('scroll',()=>{
    if(scroll.scrollTop!==placedTop&&lastWidth&&lastHeight&&
       scroll.clientWidth===lastWidth&&scroll.clientHeight===lastHeight){
      readingRow=center();
      placedTop=scroll.scrollTop;
    }
    schedule();
  },{passive:true,signal});
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(()=>resize());
    observer.observe(scroll);
    signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  }else window.addEventListener('resize',()=>resize(),{signal});
  signal.addEventListener('abort',()=>{
    if(raf)cancelAnimationFrame(raf);
    canvas.width=canvas.height=1;source=null;
  },{once:true});
  return {update,focus,center,rowAt,scroll,page,resize,get scale(){return scale}};
}

// An arbitrary document may exceed the maximum canvas height. The thin rail
// remains addressable in source coordinates without rasterizing a second copy.
export function paintSelections(sheet,state,height) {
  const root=sheet.page.querySelector('.excerpt-layers');
  const {ranges,selected,mode}=state;
  root.dataset.mode=mode;
  root.classList.toggle('has-ranges',Boolean(ranges.length));
  while(root.children.length>ranges.length)root.lastElementChild.remove();
  while(root.children.length<ranges.length){
    const band=document.createElement('div');
    band.className='excerpt-band';
    band.innerHTML='<span class="excerpt-chip"></span><i data-edge="start"></i><i data-edge="end"></i>';
    root.append(band);
  }
  let prior=0;
  const areas=[];
  for(const [index,r] of ranges.entries()){
    const band=root.children[index];
    band.classList.toggle('is-selected',index===selected);
    band.dataset.index=String(index);
    band.style.top=(r.start/height*100)+'%';
    band.style.height=((r.end-r.start)/height*100)+'%';
    const label=band.firstElementChild;
    label.textContent=String(index+1);
    label.hidden=(r.end-r.start)*sheet.scale<21&&index!==selected;
    if(r.start>prior)areas.push({a:prior,b:r.start});
    prior=r.end;
  }
  if(prior<height)areas.push({a:prior,b:height});
  const dim=sheet.page.querySelector('.excerpt-dim');
  // In keep mode dim everything outside the selected strips.
  if(!ranges.length||mode!=='keep')areas.length=0;
  while(dim.children.length>areas.length)dim.lastElementChild.remove();
  for(let i=0;i<areas.length;i++) {
    const {a,b}=areas[i];
    if(!dim.children[i])dim.append(document.createElement('i'));
    const shade=dim.children[i];
    shade.style.top=a/height*100+'%';
    shade.style.height=(b-a)/height*100+'%';
  }
}

/** Touch scrolls naturally on the image; the handles own vertical drags.
 * A mouse can also rubber-band a new selection or move an existing one. */
export function bindSelectionGestures(sheet,actions,signal) {
  let drag=null,frame=0;
  const {page,scroll}=sheet;
  function track() {
    frame=0;
    if(!drag?.moving)return;
    const r=scroll.getBoundingClientRect(),edge=Math.min(42,r.height*.16);
    const delta=drag.last<r.top+edge?drag.last-r.top-edge:
      drag.last>r.bottom-edge?drag.last-r.bottom+edge:0;
    if(!delta)return;
    const old=scroll.scrollTop;
    scroll.scrollTop+=Math.sign(delta)*Math.min(24,Math.max(2,Math.round(Math.abs(delta)*.4)));
    if(scroll.scrollTop===old)return;
    actions.preview(drag,sheet.rowAt(drag.last));
    frame=requestAnimationFrame(track);
  }
  function stop(event,cancelled=false) {
    if(!drag||event&&event.pointerId!==drag.id)return;
    const before=drag;
    drag=null;
    if(frame){cancelAnimationFrame(frame);frame=0}
    delete page.dataset.dragging;
    if(page.hasPointerCapture?.(before.id))page.releasePointerCapture(before.id);
    const y=sheet.rowAt(event?.clientY??before.last);
    if(cancelled){
      if(before.moving)actions.cancel(before);
    }else if(before.moving)actions.finish(before,y);
    else if(!before.scrolling)actions.tap(before,y);
  }
  page.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||drag||e.button!==0||!actions.ready())return;
    const band=e.target.closest('.excerpt-band');
    const edge=e.target.dataset.edge;
    const manual=e.pointerType==='mouse'||Boolean(edge);
    if(manual){e.preventDefault();page.setPointerCapture(e.pointerId)}
    drag={id:e.pointerId,manual,edge,index:band?Number(band.dataset.index):-1,
      y0:e.clientY,x0:e.clientX,last:e.clientY,start:sheet.rowAt(e.clientY),
      before:actions.snapshot(),moving:false,scrolling:false,alt:e.altKey};
  },{signal});
  page.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    if(!drag.manual) {
      if(Math.hypot(e.clientY-drag.y0,e.clientX-drag.x0)>8)drag.scrolling=true;
      return;
    }
    if(!drag.moving&&Math.abs(e.clientY-drag.y0)<3)return;
    drag.moving=true;
    drag.last=e.clientY;
    drag.alt=e.altKey;
    page.dataset.dragging='true';
    actions.preview(drag,sheet.rowAt(e.clientY));
    if(!frame)frame=requestAnimationFrame(track);
  },{signal});
  page.addEventListener('pointerup',e=>stop(e),{signal});
  page.addEventListener('pointercancel',e=>stop(e,true),{signal});
  page.addEventListener('lostpointercapture',e=>stop(e,true),{signal});
  signal.addEventListener('abort',()=>{if(frame)cancelAnimationFrame(frame);drag=null},{once:true});
  return {cancel:()=>stop(null,true),get moving(){return Boolean(drag?.moving)}};
}
