/* Drag the picture, not the entire poster. Moving remains transient
 * until release: one gesture, one undo step. The low-cost preview uses
 * precisely the same composited painting API at a smaller target size. */
import {paintCover} from './design-cover.js';

export function windowAt(layout,m,y){
  if(!m?.available||!Number.isFinite(y))return null;
  const from=Math.min(m.available,Math.max(0,Math.round(y)));
  const anchor=Math.max(0,Math.min(100,Math.round(100*from/m.available)));
  return {anchor,frame:{width:layout.width,height:layout.height,from,to:from+m.count}};
}

export function coverGestures({canvas,layout,paint,signal,change,redraw,moving}){
  let geometry=null,drag=null,raf=0;
  const on=(el,k,fn)=>el.addEventListener(k,fn,{signal});
  function reset(){
    if(raf)cancelAnimationFrame(raf);raf=0;
    const prev=drag;drag=null;
    if(prev&&canvas.hasPointerCapture?.(prev.id))canvas.releasePointerCapture(prev.id);
    canvas.classList.remove('cv-dragging');
  }
  function set(next){
    reset();geometry=next;
    const enabled=!!next?.media?.available;
    canvas.classList.toggle('cv-draggable',enabled);canvas.tabIndex=enabled?0:-1;
    canvas.setAttribute('aria-label',enabled?'独立封面预览，拖动画面或按上下键调整取景':'独立封面预览');
  }
  function preview(){
    raf=0;
    if(!drag||!geometry||signal.aborted)return;
    const {W,H,media,design}=geometry;
    const frame=windowAt(layout,media,drag.y);
    if(!frame)return;
    const unit=Math.min(.68,892/Math.max(W,H));
    const width=Math.round(W*unit),height=Math.round(H*unit);
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    try{
      paintCover(ctx,{width,height,layout,paint,design:{...design,cover:{...design.cover,...frame}}});
    }catch{reset();redraw();}
  }
  on(canvas,'pointerdown',e=>{
    if(!geometry?.media?.available||!e.isPrimary||drag||e.button!==0)return;
    const {W,H,media:m}=geometry,r=canvas.getBoundingClientRect();
    const k=Math.min(r.width/W,r.height/H);
    const x=(e.clientX-r.x-(r.width-k*W)/2)/k;
    const y=(e.clientY-r.y-(r.height-k*H)/2)/k;
    if(!k||x<m.x||x>m.x+m.w||y<m.y||y>m.y+m.h)return;
    e.preventDefault();canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,at:e.clientY,px:1/(k*m.k),y:m.crop,moved:false};
    canvas.classList.add('cv-dragging');
  });
  const update=e=>{
    if(!drag||!geometry||drag.id!==e.pointerId)return;
    const m=geometry.media;
    const y=Math.min(m.available,Math.max(0,Math.round(m.crop+(drag.at-e.clientY)*drag.px)));
    if(y===drag.y)return;
    drag.y=y;drag.moved=true;moving(windowAt(layout,m,y));
    if(!raf)raf=requestAnimationFrame(preview);
  };
  on(canvas,'pointermove',update);
  on(canvas,'pointerup',e=>{
    if(!drag||drag.id!==e.pointerId||!geometry)return;
    update(e);
    const done=drag;reset();
    if(!done.moved)return;
    if(geometry.media.crop===done.y)redraw();
    else change(windowAt(layout,geometry.media,done.y));
  });
  const cancel=e=>{
    if(!drag||e?.pointerId!=null&&e.pointerId!==drag.id)return;
    const moved=drag.moved;reset();
    if(moved&&!signal.aborted)redraw();
  };
  on(canvas,'pointercancel',cancel);on(canvas,'lostpointercapture',cancel);on(window,'blur',cancel);
  on(canvas,'keydown',e=>{
    const m=geometry?.media;
    if(!m?.available||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.key==='Escape'&&drag){e.preventDefault();e.stopPropagation();cancel();return;}
    if(drag)return;
    const pixels=e.shiftKey?10:1;
    const positions={ArrowDown:m.crop+pixels,ArrowUp:m.crop-pixels,PageDown:m.crop+m.count*.8,
      PageUp:m.crop-m.count*.8,Home:0,End:m.available};
    if(!Object.hasOwn(positions,e.key))return;
    e.preventDefault();e.stopPropagation();
    const next=windowAt(layout,m,positions[e.key]);
    if(next&&next.frame.from!==m.crop)change(next,'cv-nudge');
  });
  signal.addEventListener('abort',reset,{once:true});
  return {set};
}
