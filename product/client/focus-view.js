/*
 * A temporary, read-only camera. Accept an output snapshot only; no fallback
 * to editing pixels is permitted. The navigator uses the projected geometry
 * and actual layout offset. No presentation overlays enter the export.
 */
import {designPage,paintDesignedPage} from './design.js';
import {navigationMap} from './stage-atlas.js';
import {openShareReview} from './share-review.js';
import {reviewReceipt} from './share-lens.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const icons={
  check:'M10 3.3H5a2 2 0 0 0-2 2v13.4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V10M7 11.8l4.4 4.4L21 4.5',
  edit:'m16 3 5 5-12 12-6 1 1-6ZM14 5l5 5M3 21h18',
};
const icon=key=>'<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="'+icons[key]+'"/></svg>';

export function readingPage(snapshot) {
  if (!snapshot?.layout || typeof snapshot.paint!=='function' || snapshot.excerptReset ||
      snapshot.excerpt && (!snapshot.excerptInfo || !snapshot.toSource || !snapshot.toOutput))
    throw new Error('选段已变化，请重新选段后打开预览。');
  const {paint,layout,design,excerptInfo}=snapshot;
  const page=designPage({width:layout.width,height:layout.height,design,format:'long'});
  const {x,y,width,height}=page;
  const offset=({x:left=0,y:top,w=layout.width,h})=>({x:x+left,y:y+top,w,h});
  const sections=(excerptInfo?.spans||layout.segments||[{y:0,h:layout.height}]).map(offset);
  const masks=(snapshot.masks||[]).map(offset);
  // Do not read snapshot.marks: in an excerpt it still describes the source.
  const marks=(snapshot.markRects||[]).map(offset);
  const projected={width,height};
  const map=navigationMap({layout:projected,sections,masks,marks,seams:[],readOnly:true});
  const bound=row=>clamp(Math.round(row),0,layout.height-1);
  const fromSource=row=>y+bound(snapshot.toOutput?snapshot.toOutput(row):row);
  const toSource=row=>Math.floor(snapshot.toSource?snapshot.toSource(bound(row-y)):bound(row-y));
  return {
    layout:projected,map,toSource,fromSource,
    paint:(ctx,rect)=>paintDesignedPage(ctx,page,paint,rect),
    excerpt:!!excerptInfo,framed:!!page.design
  };
}
export function autoDistance(ms,speed) {
  // A dropped frame or background tab must not skip whole paragraphs.
  return clamp(ms,0,84)*.048*speed;
}
function makeButton(cls,label,action) {
  const b=document.createElement('button');b.type='button';b.className='btn small '+cls;
  b.title=label;b.setAttribute('aria-label',label);b.onclick=action;
  return b;
}

// When shrinking a tall page would turn text into flecks, present *both*
// the actual whole result and a readable detail. No source frames or
// annotations outside the projected output enter this thumbnail.
export function overviewSize(layout,w,h) {
  const {width,height}=layout;
  if (!(w>=650&&h>=270&&width>0&&height>0)||width*height>16777216||height/width<1.35) return null;
  const room=h-86;
  const complete=room*width/height;
  if (complete>=420||complete<42) return null;
  const paper=Math.floor(Math.min(complete,w*.24,238));
  if(w-paper<480||complete>=326&&w-paper<660)return null;
  return {width:paper,height:Math.min(room,Math.round(paper*height/width)),reserve:paper+34};
}

export function paintOverview(canvas,scene,size,dpr=1) {
  // Bounded output plus paintScene's native-pixel source strips. The
  // small copy only redraws when its backing dimensions actually change.
  const factor=Math.min(2,Math.max(1,dpr),Math.sqrt(786432/(size.width*size.height)),4096/size.height);
  const w=Math.max(1,Math.floor(factor*size.width)),h=Math.max(1,Math.floor(factor*size.height));
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d',{alpha:false});
  if(!c||c.isContextLost?.())throw new Error('全图不可用');
  try {
    c.setTransform(w/scene.layout.width,0,0,h/scene.layout.height,0,0);
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
    scene.paint(c,{x:0,y:0,w:scene.layout.width,h:scene.layout.height});
    if(c.isContextLost?.())throw new Error('全图不可用');
  } catch(error){canvas.width=canvas.height=1;throw error;}
}

export function openReader({ui,snapshot,spawn,origin,returnTo}) {
  const scene=readingPage(snapshot);
  const {dialog,body,close,header,signal}=ui.dialog({title:'预览成片',width:1750,className:'sl-reader-dialog'});
  const node=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
  const root=node('div','sl-reader-root'),controls=node('div','sl-read-controls');
  const caption=node('span','sl-read-caption');
  caption.textContent=(scene.excerpt?'已选段 · ':'')+scene.layout.width+' × '+scene.layout.height+' px';
  const exit=header.querySelector('button');
  exit.title='关闭预览 (Esc)';exit.setAttribute('aria-label','关闭预览');
  header.querySelector('.sl-dialog-title').append(caption);
  header.insertBefore(controls,exit);
  const aside=node('div','sl-read-overview'),map=node('div','sl-read-page');
  const img=node('canvas','sl-read-thumb'),outline=node('i','sl-read-outline');
  img.setAttribute('aria-hidden','true');outline.setAttribute('aria-hidden','true');
  const tip=node('span','sl-read-location');
  tip.textContent='点图定位';
  map.setAttribute('role','slider');map.setAttribute('aria-label','成片全图，点按或拖动定位');
  map.setAttribute('aria-orientation','vertical');map.setAttribute('aria-valuemin','0');
  map.setAttribute('aria-valuemax','100');map.tabIndex=0;
  map.append(img,outline);aside.append(map,tip);aside.hidden=true;
  body.append(aside,root);
  let camera=null,latest=null,failed=false,reviewState=reviewReceipt(snapshot,snapshot.initialReviewState),drag=null,rail=null,measure=null,previewKey='';
  const back=makeButton('sl-read-edit','回到此处编辑',()=>{
    if(!latest||failed||!camera)return;
    const source=scene.toSource(camera.view().center);
    if(close()!==false)returnTo(source);
  });
  back.innerHTML=icon('edit')+'<span>回到此处编辑</span>';
  const check=makeButton('ghost sl-read-check','逐屏检查',()=>{
    if(signal.aborted||failed)return;
    openShareReview({
      ui,snapshot,state:reviewState,returnLabel:'回到预览',
      onProgress:receipt=>{
        if(signal.aborted)return;
        reviewState=receipt;
        describeReview();
        snapshot.onReviewState?.(receipt);
      },
      onEdit:row=>{
        if(signal.aborted)return;
        const source=snapshot.toSource?snapshot.toSource(row):row;
        if(close()!==false)returnTo(source,true);
      }
    });
  });
  check.innerHTML=icon('check')+'<span>逐屏检查</span>';
  check.setAttribute('aria-haspopup','dialog');check.disabled=back.disabled=true;
  function describeReview() {
    if(!reviewState)return;
    const {checked,total}=reviewState;
    check.title='逐屏检查 · 已看 '+checked+'/'+total+' 屏';
    check.setAttribute('aria-description','已看 '+checked+' / '+total+' 屏');
  }
  describeReview();
  controls.append(check,back);
  function hideRail(){
    rail=null;previewKey='';aside.hidden=true;root.style.left='0px';
    img.width=img.height=1;drag=null;
  }
  function arrange(){
    if(signal.aborted||failed)return;
    const next=overviewSize(scene.layout,body.clientWidth,body.clientHeight);
    if(!next){hideRail();return;}
    const density=window.devicePixelRatio||1;
    const key=next.width+':'+next.height+':'+density;
    if(previewKey===key)return;
    try {
      paintOverview(img,scene,next,density);
      rail=next;previewKey=key;
      map.style.cssText='width:'+next.width+'px;height:'+next.height+'px';
      aside.style.width=root.style.left=next.reserve+'px';
      aside.hidden=false;
      if(latest)track();
    } catch {hideRail();}
  }
  function track(){
    if(!rail||!latest)return;
    // "全图" must not show two identical miniatures. Keep the bounded
    // bitmap while zoomed out; returning to a detail is then instantaneous.
    const single=latest.mode==='all'||(!latest.canScroll&&['actual','free'].includes(latest.mode));
    aside.hidden=single;
    const inset=single?'0px':rail.reserve+'px';
    if(root.style.left!==inset)root.style.left=inset;
    if(single)return;
    const {height,width}=scene.layout;
    const h=Math.min(height,latest.rows);
    const y=clamp(latest.center-h/2,0,height-h);
    const value=Math.round(latest.progress*100);
    map.setAttribute('aria-valuenow',String(value));
    map.setAttribute('aria-valuetext',latest.canScroll?'已到 '+value+'%':'全图');
    outline.style.cssText='top:'+y/height*100+'%;height:'+h/height*100+'%;left:'+latest.left/width*100+'%;width:'+(latest.right-latest.left)/width*100+'%';
  }
  function report(view){
    latest=view;
    const restore=failed;
    failed=false;back.disabled=check.disabled=false;
    if(restore)arrange();
    track();
  }
  function jump(ratio) {
    if(!camera||failed||!rail||!latest)return;
    if (!latest.canScroll) camera.readFit();
    const fraction=clamp(ratio,0,1);
    camera.scrollTo(fraction*scene.layout.height,.5,false);
  }
  const seek=e=>{
    const r=map.getBoundingClientRect();
    if(r.height>0)jump((e.clientY-r.top)/r.height);
  };
  map.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.isPrimary===false)return;
    e.preventDefault();map.focus({preventScroll:true});
    drag=e.pointerId;map.setPointerCapture?.(drag);seek(e);
  },{signal});
  map.addEventListener('pointermove',e=>{if(e.pointerId===drag)seek(e);},{signal});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])
    map.addEventListener(evt,e=>{if(e.pointerId===drag)drag=null;},{signal});
  map.addEventListener('keydown',e=>{
    if(!latest||e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
    const h=scene.layout.height,step=Math.min(latest.rows*.16,Math.max(24,h*.024));
    const values={Home:0,End:h,ArrowUp:latest.center-step,ArrowDown:latest.center+step,
      PageUp:latest.center-latest.rows*.82,PageDown:latest.center+latest.rows*.82};
    if(Object.hasOwn(values,e.key)){e.preventDefault();jump(values[e.key]/h);}
  },{signal});
  img.addEventListener('contextlost',e=>{e.preventDefault();hideRail();},{signal});
  img.addEventListener('contextrestored',arrange,{signal});
  function unavailable() {failed=true;hideRail();back.disabled=check.disabled=true;}
  signal.addEventListener('abort',()=>{measure?.disconnect();camera?.destroy();camera=null;hideRail();},{once:true});
  dialog.addEventListener('keydown',e=>{
    if (e.isComposing) return;
    if (e.key==='Escape') {e.preventDefault();e.stopPropagation();close();return;}
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase()==='n') {
      e.preventDefault();e.stopPropagation();if(!e.repeat)camera?.atlas();
    }
  },{signal,capture:true});
  try {
    arrange();
    camera=spawn(root,{ui,readOnly:true,atlasMap:scene.map,paintScene:scene.paint,onView:report,onError:unavailable});
    camera.update({layout:scene.layout,tool:'hand',showSeams:false});
    camera.readFit();
    if(origin!=null)camera.scrollTo(scene.fromSource(origin),.5,false);
    if(typeof ResizeObserver==='function'){measure=new ResizeObserver(arrange);measure.observe(body);}
    window.addEventListener('resize',arrange,{signal});
    root.querySelector('.sl-mat').focus({preventScroll:true});
  } catch(error){close();throw error;}
  return close;
}
