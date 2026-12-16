/* The native range owns the value, keyboard and assistive controls. Use
   one pointer surface for the picture and the visible grip, not a second
   browser-dependent thumb. Without JS the exported excerpt still works. */
;(()=>{
  'use strict';
  const root=document.querySelector('#examples');
  if(!root||root.dataset.showReady)return;
  const node=s=>root.querySelector('.show-'+s);
  const slider=node('drag'),photo=node('photo'),before=node('before'),after=node('after');
  const guide=node('guide'),choices=node('choices'),tip=node('tip');
  if(!slider||!photo||!before||!after||!guide||!choices||!tip)return;
  const buttons=Array.from(choices.querySelectorAll('[data-show-position]'));
  const original=before.querySelector('img');
  if(!original||buttons.length!==3)return;
  root.dataset.showReady='true';
  let drag=null;
  let closeInspect=()=>{};
  function show(value,still=false){
    if(slider.hidden||!Number.isFinite(value))return;
    closeInspect();
    const x=Math.max(0,Math.min(100,Math.round(value)));
    const view=x===0?'after':x===100?'before':'mix';
    const mode=still?view:'mix';
    if(slider.value!==String(x))slider.value=String(x);
    photo.style.setProperty('--reveal',x+'%');
    slider.setAttribute('aria-valuetext',view==='mix'?'左侧原截图 '+x+'%，右侧匿名后 '+(100-x)+'%':x?'原截图':'匿名后');
    tip.textContent=mode==='mix'?'原图 '+x+'% · 左右拖动 · 匿名后 '+(100-x)+'%':x?'两条回复使用同一相机头像。':'两处头像均已替换为 B，引用中的昵称已遮挡。';
    if(photo.dataset.mode===mode&&photo.dataset.view===view&&mode==='mix')return;
    photo.dataset.mode=mode;
    photo.dataset.view=view;
    before.setAttribute('aria-hidden',String(x===0));
    after.setAttribute('aria-hidden',String(x===100));
    guide.hidden=mode!=='mix';
    for(const button of buttons){
      const p=Number(button.dataset.showPosition);
      button.setAttribute('aria-pressed',String(mode==='mix'?p>0&&p<100:p===x));
    }
  }
  function stop(){
    if(!drag)return;
    const id=drag.id;
    drag=null;
    if(photo.hasPointerCapture?.(id))photo.releasePointerCapture(id);
  }
  function unavailable(){
    stop();
    closeInspect();
    if(node('inspect'))node('inspect').hidden=true;
    delete photo.dataset.pointer;
    before.hidden=true;choices.hidden=true;guide.hidden=true;slider.hidden=true;
    after.removeAttribute('aria-hidden');
    if(after.complete&&!after.naturalWidth){
      photo.hidden=true;tip.textContent='示例图片加载失败。请刷新页面重试。';
    }else tip.textContent='器材问答 · 匿名后';
  }
  const assets=[original,after];
  for(const img of assets)img.addEventListener('error',unavailable,{once:true});
  if(assets.some(img=>img.complete&&!img.naturalWidth)){unavailable();return;}
  const fromRange=()=>{stop();show(slider.valueAsNumber);};
  slider.addEventListener('input',fromRange);
  slider.addEventListener('change',fromRange);
  for(const button of buttons)button.addEventListener('click',()=>{
    stop();
    show(Number(button.dataset.showPosition),true);
  });
  if(typeof PointerEvent==='function'&&typeof photo.setPointerCapture==='function'){
    photo.dataset.pointer='true';
    photo.addEventListener('pointerdown',event=>{
      if(event.isPrimary===false||drag){stop();return;}
      if(event.button!==0||slider.hidden)return;
      const {left,width}=photo.getBoundingClientRect();
      if(!width)return;
      const x=event.clientX,y=event.clientY,id=event.pointerId;
      const handle=guide.hidden?null:guide.querySelector('span').getBoundingClientRect();
      const grip=!!handle&&Math.abs(x-handle.left-handle.width/2)<=Math.max(22,handle.width/2)
                         &&Math.abs(y-handle.top-handle.height/2)<=Math.max(22,handle.height/2);
      drag={id,x,y,left,width,grip,value:slider.valueAsNumber,active:false,
            slop:event.pointerType==='mouse'?1:6};
      photo.setPointerCapture(id);
      if(event.pointerType==='mouse')slider.focus({preventScroll:true});
    });
    function move(event,up){
      const d=drag;
      if(!d||d.id!==event.pointerId)return;
      const dx=event.clientX-d.x,dy=event.clientY-d.y;
      // Wait for direction before moving the divider. A vertical pan or
      // cancelled pinch should neither seek on contact nor tap on release.
      if(!d.active){
        if(Math.max(Math.abs(dx),Math.abs(dy))<d.slop){
          if(!up)return;
          if(d.grip){stop();return;}
        }else if(Math.abs(dy)>=Math.abs(dx)){stop();return;}
        d.active=true;
      }
      let p=(event.clientX-d.left)/d.width*100;
      if(d.grip){
        // An off-centre grab starts at the current value, with the two
        // photograph edges still reachable (no jump or inset dead zone).
        const span=dx<0?d.x-d.left:d.left+d.width-d.x;
        p=dx===0?d.value:span<=0?(dx<0?0:100):
          d.value+dx/span*(dx<0?d.value:100-d.value);
      }
      show(p);
      if(up)stop();
    }
    photo.addEventListener('pointermove',event=>move(event,false));
    photo.addEventListener('pointerup',event=>move(event,true));
    for(const type of ['pointercancel','lostpointercapture'])
      photo.addEventListener(type,event=>{if(drag?.id===event.pointerId)stop();});
    window.addEventListener('blur',stop);
    window.addEventListener('resize',stop);
  }
  before.hidden=choices.hidden=slider.hidden=false;
  show(32);

  // An optical bench for exactly three known regions on the fictional sheet.
  // No other image (not even a user project) can feed this controller.
  const station=node('inspect');
  if(!station||typeof original.cloneNode!=='function')return;
  const keys=[...station.querySelectorAll('[data-lens]')];
  const windows=[[[668,173,88,88],[668,415,88,88]],[[298,325,60,44]]];
  const label=after.alt, fragments=[],loops=[];
  if(keys.length!==windows.length)return;
  function crop(target,source,[x,y,w,h],raw){
    const frame=document.createElement('span');
    frame.className='lens-cut';
    frame.setAttribute('aria-hidden','true');
    frame.style.aspectRatio=w+'/'+h;
    const image=source.cloneNode(false);
    image.alt='';
    image.className='';
    image.style.width=(780/w*100)+'%';
    image.style.left=(-x/w*100)+'%';
    image.style.top=(-(y+(raw?237:0))/h*100)+'%';
    frame.append(image);
    target.append(frame);
    return frame;
  }
  for(const [i,rects] of windows.entries()){
    const mini=keys[i].querySelector('.lens-pair');
    crop(mini,original,rects[0],true);
    crop(mini,after,rects[0],false);
    const cohort=[];
    for(const [x,y,w,h] of rects){
      const pane=crop(photo,original,[x,y,w,h],true);
      pane.classList.add('lens-window');
      pane.hidden=true;
      pane.style.width=(100*w/780)+'%';
      pane.style.top=(100*y/736)+'%';
      pane.style.left=(100*x/780)+'%';
      cohort.push(pane);
    }
    fragments.push(cohort);
  }
  let current=-1;
  const cancel=()=>{while(loops.length)loops.pop().cancel();};
  const allowed=window.matchMedia?.('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  allowed?.addEventListener?.('change',cancel);
  document.addEventListener('visibilitychange',cancel);
  closeInspect=()=>{
    cancel();
    if(current<0)return;
    delete photo.dataset.inspect;
    after.alt=label;
    for(const pane of fragments[current])pane.hidden=true;
    keys[current].setAttribute('aria-pressed','false');
    current=-1;
  };
  function pull(i){
    // The animation never owns the final state. Repeated changes, a real
    // slider drag or loss of focus can cancel it at any point.
    const again=current===i;
    stop();
    delete photo.dataset.sweep;
    show(0,true);
    if(again)return;
    current=i;
    photo.dataset.inspect=keys[i].dataset.lens;
    keys[i].setAttribute('aria-pressed','true');
    for(const b of buttons)b.setAttribute('aria-pressed','false');
    for(const pane of fragments[i])pane.hidden=false;
    const text=i===0?'两处相机头像 · 再点换回 B':'引用里的「阿橘」 · 再点遮住';
    tip.textContent=text;
    slider.setAttribute('aria-valuetext',text);
    after.alt=label.replace('引用的名字已遮挡。',i?'引用里显示虚构昵称阿橘。':'两处 B 已还原成原图的相机头像。引用的名字已遮挡。');
    // A click below the photo can otherwise put an avatar outside a phone.
    // Move by the minimum needed, and only if its own trigger remains visible.
    const retain=()=>{
      if(current!==i||!photo.getBoundingClientRect)return;
      const frame=photo.getBoundingClientRect(),key=keys[i].getBoundingClientRect();
      // Use the fixed print coordinates, not the travelling loupe bounds.
      const top=frame.top+windows[i][0][1]/736*frame.height;
      if(top<16&&key.bottom+16-top<=window.innerHeight-8){
        window.scrollBy({top:Math.floor(top)-16,behavior:'instant'});
      }
    };
    retain();
    // Native focus scrolling and scroll anchoring can complete one frame
    // later. Recheck once; never chase subsequent reader movement.
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(retain);
    if(!allowed?.matches||document.hidden)return;
    for(const [index,pane] of fragments[i].entries()){
      const now=pane.getBoundingClientRect(),source=keys[i].querySelector('.lens-cut').getBoundingClientRect();
      if(now.width<1||source.width<1||typeof pane.animate!=='function')continue;
      // Fly from the exact proof loupe to its location on the sheet.
      const dx=source.left+source.width/2-now.left-now.width/2;
      const dy=source.top+source.height/2-now.top-now.height/2;
      const from='translate('+dx+'px,'+dy+'px) scale('+(source.width/now.width)+')';
      try{
        const fx=pane.animate([{transform:from,opacity:0},{opacity:1,offset:.14},
          {transform:'translate(0,0) scale(1.15)',opacity:1,offset:.81},{transform:'none',opacity:1}],
          {duration:534,delay:72*index,fill:'backwards',easing:'cubic-bezier(.2,.65,.15,1)'});
        if(fx?.cancel)loops.push(fx);
      }catch{cancel();break;}
    }
  }
  station.hidden=false;
  for(const [i,key] of keys.entries())key.addEventListener('click',()=>pull(i));
  // A pointer arrest takes over the same photo, never leaves an overlay.
  photo.addEventListener('pointerdown',()=>{if(current!==-1)show(0,true);},true);
})();
