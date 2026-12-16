/* A virtual contact sheet. Each thumbnail gets the same projected page,
 * redactions, excerpt and annotations as the file. No source thumbnails. */
import {paintDesignedPage} from './design.js';
import {paper} from './export-binary.js';

export function pageChecks(pages,plan){
  if(!plan||!pages||pages.length<2||typeof plan.costsAt!=='function')return [];
  const issues=[];
  for(let i=0;i<pages.length-1;i++){
    if(plan.costsAt(pages[i].to)>.24)issues.push(i);
  }
  return issues;
}

export function openPageAtlas({ui,pages,paint,mode,plan,index=0,onJump,fileSize}){
  if(!pages?.length)return;
  const {body,footer,signal,close}=ui.dialog({title:'整组预览',width:Math.min(872,52+pages.length*235),className:'atlas-dialog'});
  const risks=new Set(pageChecks(pages,plan)),pdf=mode==='pdf',unit=pdf?'页':'张';
  body.innerHTML=`<div class="atlas-head"><strong></strong>
     <button type="button" class="btn small atlas-filter" aria-pressed="false" hidden></button></div>
     <div class="atlas-grid" role="group" aria-label="选择要查看的成片"></div>`;
  footer.innerHTML=`<span class="atlas-note" role="status">选择${pdf?'页面':'图片'}回到大图预览</span>
     <button class="btn primary atlas-close" type="button">返回</button>`;
  const grid=body.querySelector('.atlas-grid'),filter=body.querySelector('.atlas-filter'),note=footer.querySelector('.atlas-note');
  const first=fileSize||pages[0];
  const w=first.pixelWidth??first.width,h=first.pixelHeight??first.height;
  body.querySelector('strong').textContent=pages.length+' '+unit+(pdf?' · A4':' · '+w+' × '+h);
  filter.textContent='仅看待检查的断点 · '+risks.size;filter.hidden=!risks.size;
  const buttons=[],toDraw=new Set();
  const maxHeight=pages.reduce((m,p)=>Math.max(m,p.height),0);
  let frame=0,observer,onlyRisk=false;
  function clear(el){
    toDraw.delete(el);
    const canvas=el.querySelector('canvas');
    canvas.width=canvas.height=1;el.classList.remove('atlas-ready');
  }
  function draw(el){
    const i=Number(el.dataset.page),page=pages[i];
    const canvas=el.querySelector('canvas');
    const width=pdf?paper.width:page.width,height=pdf?paper.height:page.height;
    const k=Math.min(416/width,540/height,2);
    canvas.width=Math.max(1,Math.round(width*k));canvas.height=Math.max(1,Math.round(height*k));
    const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('预览不可用');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(k,k);
    if(pdf){
      const mag=Math.min((paper.width-2*paper.margin)/page.width,(paper.height-2*paper.margin)/maxHeight);
      ctx.translate((paper.width-page.width*mag)/2,paper.margin);ctx.scale(mag,mag);
    }
    paintDesignedPage(ctx,page,paint);
    el.classList.add('atlas-ready');
  }
  function run(){
    frame=0;if(signal.aborted)return;
    const start=performance.now();
    for(const el of toDraw){
      toDraw.delete(el);
      try{draw(el);}catch{note.textContent='部分缩略图暂不可用，请选中查看大图。';}
      if(performance.now()-start>14)break;
    }
    if(toDraw.size)frame=requestAnimationFrame(run);
  }
  const enqueue=el=>{
    if(el.hidden||signal.aborted||el.classList.contains('atlas-ready'))return;
    toDraw.add(el);if(!frame)frame=requestAnimationFrame(run);
  };
  if(typeof IntersectionObserver==='function'){
    observer=new IntersectionObserver(entries=>{
      if(signal.aborted)return;
      for(const entry of entries){
        if(entry.isIntersecting)enqueue(entry.target);else clear(entry.target);
      }
    },{root:body,rootMargin:'210px 0px'});
  }
  const drawNear=()=>{
    if(observer)return;
    const box=body.getBoundingClientRect();
    for(const el of buttons){
      const r=el.getBoundingClientRect();
      if(!el.hidden&&r.bottom>box.top-180&&r.top<box.bottom+180)enqueue(el);
      else clear(el);
    }
  };
  for(const [i,page] of pages.entries()){
    const el=document.createElement('button');el.type='button';el.className='atlas-thumb';el.dataset.page=i;
    el.setAttribute('aria-label','查看第 '+(i+1)+' '+unit+(risks.has(i)?'，页末有内容':''));
    if(index===i)el.setAttribute('aria-current','page');
    el.innerHTML=`<span class="atlas-card"><canvas width="1" height="1" aria-hidden="true"></canvas></span>
       <span class="atlas-caption"><strong>${i+1} / ${pages.length}</strong><small></small></span>`;
    const hint=el.querySelector('small');
    hint.textContent=risks.has(i)?'检查页末':index===i?'当前':'';
    if(risks.has(i))el.classList.add('atlas-risk');
    el.addEventListener('click',()=>{close();onJump?.(i);},{signal});
    grid.append(el);buttons.push(el);observer?.observe(el);
  }
  const on=(el,k,fn)=>el.addEventListener(k,fn,{signal});
  if(!observer){on(body,'scroll',drawNear);on(window,'resize',drawNear);drawNear();}
  on(footer.querySelector('.atlas-close'),'click',()=>close());
  on(filter,'click',()=>{
    onlyRisk=!onlyRisk;filter.setAttribute('aria-pressed',String(onlyRisk));
    filter.textContent=onlyRisk?'查看全部 '+pages.length+' '+unit:'仅看待检查的断点 · '+risks.size;
    for(const [i,el] of buttons.entries())el.hidden=onlyRisk&&!risks.has(i);
    body.scrollTop=0;drawNear();
    note.textContent=onlyRisk?'这些页末靠近画面内容，请检查切分位置。':'选择'+(pdf?'页面':'图片')+'回到大图预览';
  });
  on(grid,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    const active=buttons.filter(v=>!v.hidden);
    const i=active.indexOf(e.target);if(i<0)return;
    const columns=Math.max(1,active.filter(el=>el.offsetTop===active[0].offsetTop).length);
    const steps={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns,Home:-i,End:active.length-i-1};
    if(!Object.hasOwn(steps,e.key))return;
    e.preventDefault();active[Math.max(0,Math.min(active.length-1,i+steps[e.key]))].focus();
  });
  signal.addEventListener('abort',()=>{
    observer?.disconnect();cancelAnimationFrame(frame);
    for(const el of buttons)clear(el);
  },{once:true});
  requestAnimationFrame(()=>{
    if(signal.aborted)return;
    const current=buttons[index]||buttons[0];
    current.focus({preventScroll:true});current.scrollIntoView({block:'nearest'});drawNear();
  });
  return {close,signal};
}
