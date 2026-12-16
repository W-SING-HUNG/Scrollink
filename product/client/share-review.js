/*
 * A human review, not an automatic clearance. All coordinates, counts and
 * render calls refer to the visible body AFTER redaction and excerpting.
 */
import {reviewSession,fitBand,reviewViewport,paintReview} from './share-lens.js';
import {icon,el,button} from './ui.js';

const limit=(value,min,max)=>Math.min(max,Math.max(min,value));
const fmt=n=>n.toLocaleString('zh-CN');
const focus=node=>node.focus({preventScroll:true});
const buttonIcon=(label,glyph,fn)=>button(label,{cls:'btn ghost icon-btn',glyph,iconOnly:true,onClick:fn});

export function openShareReview({ui,snapshot,state=null,onProgress,onEdit,returnLabel='返回导出',checkExtras=null}={}) {
  const {dialog,header,body,footer,signal,close}=ui.dialog({
    title:'逐屏检查',width:1120,className:'sl-sweep'
  });
  const title=header.querySelector('.sl-dialog-title');
  const additional=checkExtras??Boolean(snapshot?.design?.cover||snapshot?.design?.title||snapshot?.design?.subtitle||snapshot?.design?.byline);
  const note=el('p','sw-scope','检查范围：成片正文');
  const checked=el('span','sw-count');
  const progress=el('progress','sw-progress');
  progress.setAttribute('aria-label','已看屏数');
  title.append(checked,note);header.append(progress);
  const toolbar=el('div','sw-toolbar');
  const prev=buttonIcon('上一屏','left',()=>jump(model.index-1));
  const next=buttonIcon('下一屏','right',()=>jump(model.index+1));
  const selectWrap=el('label','sw-select');
  const select=el('select');
  select.setAttribute('aria-label','跳到第几屏');
  selectWrap.append(select);
  selectWrap.insertAdjacentHTML('beforeend',icon('chevron-down',16));
  const uncheck=button('改为未看',{cls:'btn small ghost sw-undo',onClick:()=>{
    model.uncheck();sync();focus(ok);
  }});
  const zoom=button('放大',{cls:'btn small sw-zoom',glyph:'zoom-in',onClick:()=>toggle()});
  const counter=el('span','sw-location');
  const spacer=el('div','sw-space');
  toolbar.append(prev,selectWrap,next,counter,spacer,uncheck,zoom);
  const mat=el('div','sw-mat'),bed=el('div','sw-window'),sheet=el('div','sw-sheet');
  const canvas=el('canvas','sw-image');
  canvas.width=canvas.height=1;
  bed.setAttribute('role','region');
  bed.setAttribute('aria-label','本屏正文。点图放大，放大后可滚动查看。');
  bed.tabIndex=0;
  canvas.setAttribute('role','img');
  sheet.append(canvas);bed.append(sheet);mat.append(bed);
  const retry=button('重新载入',{onClick:()=>fit()});
  const failure=el('div','sw-failure');
  failure.setAttribute('role','alert');failure.hidden=true;
  failure.append(el('p',null,'本屏未能载入。'),retry);
  mat.append(failure);
  const info=el('aside','sw-info');
  const context=el('div','sw-context');
  const details=el('strong','sw-detail');
  const tip=el('p','sw-tip');
  context.append(details,tip);
  const reminder=el('div','sw-prompt');
  reminder.append(el('h3',null,'检查项'));
  for (const [glyph,label,example] of [
    ['cast','对话两侧','头像、群昵称、自己给对方的备注'],
    ['stack','聊天气泡','引用消息里的姓名、电话和地址'],
    ['image','附图','订单号、二维码和照片背景'],
  ]) {
    const line=el('div','sw-reminder');
    line.innerHTML=icon(glyph,18);
    const msg=el('div');
    msg.append(el('strong',null,label),el('p',null,example));line.append(msg);
    reminder.append(line);
  }
  const stack=el('div','sw-stack');
  const help=el('p','sw-help');
  const live=el('span','sl-sr');
  live.setAttribute('role','status');live.setAttribute('aria-live','polite');
  info.append(context,reminder,stack,help,live);
  body.append(toolbar,mat,info);
  const local=el('p','sw-local','检查进度保留在当前窗口。');
  const edit=button('补充遮挡',{cls:'btn sw-edit',glyph:'mask',title:'返回画布并定位到当前画面',onClick:goEdit});
  edit.hidden=typeof onEdit!=='function';
  const ok=button('看过，下一屏',{cls:'btn primary sw-ok',onClick:accept});
  footer.append(local,edit,ok);

  let model,box=null,zoomed=false,renderOK=false,frame=0,lastPress=-Infinity;
  let dragging=null,panned=false,observer=null,anchor=null,lastW=0,lastH=0;
  const listen=(target,type,fn,options)=>target.addEventListener(type,fn,{...options,signal});
  function abort(){
    cancelAnimationFrame(frame);observer?.disconnect();
    canvas.width=canvas.height=1;
    bed.classList.remove('sw-dragging');dragging=null;
  }
  signal.addEventListener('abort',abort,{once:true});
  try {
    model=reviewSession(snapshot,{width:bed.clientWidth,height:bed.clientHeight},state);
    for(let n=0;n<model.total;n++){
      const opt=el('option');opt.value=String(n);select.append(opt);
    }
  } catch(error) {
    close();ui.toast?.(error.message||'请重新确认成片后再检查。','error');return;
  }
  function ready(yes){
    renderOK=yes;ok.disabled=edit.disabled=zoom.disabled=!yes;
    canvas.hidden=!yes;
  }
  function sync(){
    const current=model.index,total=model.total,receipt=model.status();
    const {checked:n,complete}=receipt,seen=model.checked();
    const b=model.band;
    const range='第 '+fmt(b.y+1)+'–'+fmt(b.y+b.h)+' 行';
    prev.disabled=current===0;next.disabled=current===total-1;
    if(document.activeElement===prev&&prev.disabled||document.activeElement===next&&next.disabled)
      focus(bed);
    select.disabled=total===1;
    selectWrap.classList.toggle('sw-single',total===1);
    for(let i=0;i<total;i++) {
      const str=(i+1)+' / '+total+' · '+(model.checked(i)?'已看':'未看');
      if(select.options[i].textContent!==str)select.options[i].textContent=str;
    }
    select.value=String(current);
    counter.textContent=range;
    checked.textContent='已看 '+n+' / '+total+' 屏';
    checked.classList.toggle('sw-complete',complete);
    progress.max=total;progress.value=n;
    progress.setAttribute('aria-valuetext',checked.textContent);
    uncheck.hidden=!seen;
    const prefix=b.section?'第 '+b.section+' 段'+(b.parts>1?' · '+b.part+'/'+b.parts:'')+' · ':'本屏';
    const maskCount=prefix+(b.masks?(b.section?'':' ')+b.masks+' 处遮挡':'没有遮挡');
    details.textContent=complete?'正文已逐屏看过':maskCount;
    const brief=complete?(additional?'请另外检查封面和导出文字。':''):b.marks?'请检查标注周围仍可见的昵称和号码。':
      '检查昵称、电话和二维码。';
    tip.textContent=brief;
    tip.hidden=!brief;
    help.textContent=complete?'再次修改正文后，请重新检查。':
      b.section?'按成片选段检查。点击画面放大，拖动查看。':
      total>1?'相邻画面略有重叠。点击画面放大，拖动查看。':
      '点击画面放大，拖动查看。';
    live.textContent='第 '+(current+1)+' 屏，'+range+'，'+maskCount+'。'+checked.textContent+'。'+brief;
    canvas.setAttribute('aria-label','第 '+(current+1)+' 屏正文，'+range+'，'+maskCount);
    ok.textContent=complete?returnLabel:seen?'继续检查':n+1===total?'本屏看过了':'看过，下一屏';
    updateStack();
    onProgress?.(receipt);
  }
  function updateStack(){
    const n=model.total;
    stack.hidden=n<2||n>20;
    if(stack.hidden)return;
    if(!stack.childElementCount){
      stack.setAttribute('role','group');stack.setAttribute('aria-label','逐屏进度');
      for(let i=0;i<n;i++){
        const tile=button(String(i+1),{cls:'sw-tile',onClick:()=>jump(i)});
        stack.append(tile);
      }
    }
    [...stack.children].forEach((tile,i)=>{
      const seen=model.checked(i);
      tile.classList.toggle('sw-seen',seen);
      tile.setAttribute('aria-current',String(i===model.index));
      tile.setAttribute('aria-label','第 '+(i+1)+' 屏，'+(seen?'已看':'未看'));
    });
  }
  function currentView(){
    return reviewViewport(model.band,box,{
      width:bed.clientWidth,height:bed.clientHeight,left:bed.scrollLeft,top:bed.scrollTop,dpr:window.devicePixelRatio||1,
    });
  }
  function draw(){
    cancelAnimationFrame(frame);frame=0;
    if (signal.aborted||!box||!bed.clientHeight||!bed.clientWidth) return;
    if (lastW!==bed.clientWidth||lastH!==bed.clientHeight) {
      fit(zoomed?anchor:null);return;
    }
    try{
      const v=currentView();
      canvas.style.cssText='left:'+v.x+'px;top:'+v.y+'px;width:'+v.w+'px;height:'+v.h+'px';
      paintReview(canvas,v,snapshot.paint);
      // Capture before rotation. Using half the *new* viewport with the old
      // sheet used to shift the user's reading position by a paragraph.
      anchor={x:box.w<=lastW ? .5:(bed.scrollLeft+lastW/2)/box.w,
        y:box.h<=lastH ? .5:(bed.scrollTop+lastH/2)/box.h};
      failure.hidden=true;ready(true);
    } catch {
      ready(false);failure.hidden=false;
    }
  }
  function scheduleDraw(){
    if(!frame&&!signal.aborted)frame=requestAnimationFrame(draw);
  }
  function fit(pivot){
    if(signal.aborted)return;
    if(!bed.clientWidth||!bed.clientHeight){ready(false);return;}
    bed.classList.toggle('sw-large',zoomed);
    box=fitBand(model.band,bed.clientWidth,bed.clientHeight,zoomed);
    sheet.style.cssText='width:'+box.w+'px;height:'+box.h+'px';
    lastW=bed.clientWidth;lastH=bed.clientHeight;
    bed.scrollLeft=zoomed?Math.round((pivot?.x??.5)*box.w-lastW/2):0;
    bed.scrollTop=zoomed?Math.round((pivot?.y??.5)*box.h-lastH/2):0;
    zoom.innerHTML=icon(zoomed?'zoom-out':'zoom-in',18)+(zoomed?'还原':'放大');
    zoom.title=zoomed?'适合本屏 (0)':'点图可放大细看 (+)';
    draw();
  }
  function toggle(pivot){
    if(!renderOK||signal.aborted)return;
    zoomed=!zoomed;fit(pivot);
  }
  function jump(index){
    if(signal.aborted||!Number.isInteger(index)||index<0||index>=model.total||index===model.index)return;
    const wasUndo=document.activeElement===uncheck;
    model.visit(index);zoomed=false;dragging=null;panned=false;bed.classList.remove('sw-dragging');
    sync();fit();
    if(wasUndo&&uncheck.hidden)focus(bed);
  }
  function accept(e){
    if(!renderOK||signal.aborted||failure.hidden===false||document.hidden)return;
    // A repeated key or double-click must not confirm an unseen next page.
    if(e.detail>1||e.detail&&performance.now()-lastPress<260)return;
    lastPress=performance.now();
    if(model.status().complete){close();return;}
    if(model.checked())model.next();else model.confirm();
    zoomed=false;sync();fit();
    if(model.status().complete)focus(bed);
  }
  function goEdit(){
    if(!renderOK||!onEdit||signal.aborted)return;
    const center=currentView().center;
    if(close()!==false)onEdit(center);
  }
  listen(select,'change',()=>jump(Number(select.value)));
  listen(bed,'scroll',scheduleDraw,{passive:true});
  listen(sheet,'click',e=>{
    if(panned){panned=false;return;}
    const r=sheet.getBoundingClientRect();
    if(!r.width||!r.height)return;
    toggle({x:limit((e.clientX-r.left)/r.width,0,1),y:limit((e.clientY-r.top)/r.height,0,1)});
  });
  listen(sheet,'pointerdown',e=>{
    panned=false;
    if(!zoomed||e.pointerType==='touch'||e.button!==0||e.isPrimary===false)return;
    dragging={id:e.pointerId,x:e.clientX,y:e.clientY,left:bed.scrollLeft,top:bed.scrollTop};
    sheet.setPointerCapture?.(e.pointerId);bed.classList.add('sw-dragging');
  });
  listen(sheet,'pointermove',e=>{
    if(!dragging||dragging.id!==e.pointerId)return;
    const dx=e.clientX-dragging.x,dy=e.clientY-dragging.y;
    if(!panned&&Math.hypot(dx,dy)<4)return;
    panned=true;
    bed.scrollLeft=dragging.left-dx;bed.scrollTop=dragging.top-dy;
  });
  for(const name of ['pointerup','lostpointercapture','pointercancel'])listen(sheet,name,e=>{
    if(dragging?.id===e.pointerId){dragging=null;bed.classList.remove('sw-dragging');}
  });
  listen(dialog,'keydown',e=>{
    if(e.isComposing||e.metaKey||e.altKey||e.ctrlKey)return;
    if(e.key==='Escape'){e.stopPropagation();e.preventDefault();close();return;}
    if(e.repeat&&(e.key==='Enter'||e.key===' ')&&e.target===ok){e.preventDefault();return;}
    if(e.target===select)return;
    if(e.key==='+'||e.key==='='||e.key==='0'||e.key==='-'){
      e.preventDefault();if(!e.repeat&&zoomed!==(e.key==='+'||e.key==='='))toggle();return;
    }
    if(zoomed&&e.target===bed)return; // native keyboard panning
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'||e.key==='End'){
      e.preventDefault();
      jump(e.key==='Home'?0:e.key==='End'?model.total-1:model.index+(e.key==='ArrowLeft'?-1:1));
    }
  },{capture:true});
  listen(canvas,'contextlost',e=>{e.preventDefault();ready(false);failure.hidden=false;});
  listen(canvas,'contextrestored',()=>fit());
  // Never combine a stale page with the next page's confirmation button.
  ready(false);
  sync();fit();
  if(typeof ResizeObserver==='function'){
    observer=new ResizeObserver(()=>{
      if(signal.aborted)return;
      fit(zoomed?anchor:null);
    });
    observer.observe(mat);
  } else listen(window,'resize',()=>fit(zoomed?anchor:null));
  focus(bed);
  return close;
}
