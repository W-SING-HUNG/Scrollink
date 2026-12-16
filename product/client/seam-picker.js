/** Two unmodified, independently scrollable source sheets. Never display a
 * raw source under a smaller, second mask surface. paintScene flattens the
 * original and all its known redactions before interpolation. */
import {makeLayout,paintScene} from './core.js';
import {createSheet} from './excerpt-view.js';
import {pointGuide,pointLimits,readPointGuide} from './seam-anchor.js';

export function anchoredSheet(frame,masks) {
  const layout=makeLayout([frame]);
  const paint=(ctx,r)=>paintScene(ctx,layout,masks||[],r);
  return {layout,paint};
}

export function pointMarkup(i,index) {
  const kind=i?'下图':'上图';
  return '<section class="seam-pick-pane">'+
    '<header><strong>'+kind+' · 第 '+(index+i+1)+' 张</strong>'+
      '<button type="button" class="seam-pick-fit" aria-label="'+kind+'切换缩放">概览</button>'+
    '</header>'+
    '<div class="seam-pick-scroll" role="region" aria-label="'+kind+'，可上下滚动" tabindex="0">'+
      '<div class="seam-pick-page">'+
        '<canvas aria-hidden="true"></canvas>'+
        '<div class="seam-pick-bar" hidden aria-hidden="true"></div>'+
        '<div class="seam-pick-denied" hidden aria-hidden="true"></div>'+
      '</div>'+
    '</div>'+
    '<div class="seam-pick-input">'+
      '<button type="button" class="seam-pick-center" title="用当前可视区域的中心行">选中间行</button>'+
      '<input type="number" inputmode="numeric" step="1" placeholder="未选" aria-label="'+kind+'起接行位置，像素">'+
    '</div>'+
  '</section>';
}

export function openPointPicker({ui,frames,index,masks,bounds,seam,stage}) {
  const limits=pointLimits(frames,bounds);
  if(limits.some(({lo,hi})=>lo>hi)){
    ui.toast('当前接缝没有可对齐的区域。请先调整相邻接缝。');return;
  }
  const {body,footer,signal,close}=ui.dialog({title:'点同一行',className:'seam-pick-dialog',width:800});
  body.innerHTML='<p class="seam-pick-lead">在两张图里分别点同一行文字，避开固定栏。</p>'+
    '<div class="seam-pick-grid">'+pointMarkup(0,index)+pointMarkup(1,index)+'</div>'+
    '<div class="seam-pick-result">'+
      '<p role="status" aria-live="polite"></p>'+
      '<label hidden><input type="checkbox" checked>自动微调</label>'+
    '</div>';
  footer.innerHTML='<span class="seam-pick-caption">先看接缝效果，不会直接改图。</span>'+
    '<button type="button" class="btn seam-pick-back">取消</button>'+
    '<button type="button" class="btn primary seam-pick-apply" disabled>查看试拼</button>';
  const accept=footer.querySelector('.seam-pick-apply'),help=body.querySelector('[role=status]');
  const snap=body.querySelector('input[type=checkbox]');
  const points=[null,null],entries=[];
  let guide=null,failed=false;
  const failedText='加载失败，请返回接缝手动调整。';
  function failure() {
    failed=true;accept.disabled=true;
    help.textContent=failedText;
    help.classList.add('is-warning');
  }
  function refresh(recalculate=true) {
    if(failed||signal.aborted)return;
    const invalid=entries.find(({input})=>input.getAttribute('aria-invalid')==='true');
    if(recalculate)guide=pointGuide(frames,points,bounds,masks);
    const value=readPointGuide(guide,snap.checked);
    accept.disabled=!!invalid||!value.cuts;
    snap.parentNode.hidden=!!invalid||!guide?.valid||!guide.delta;
    help.textContent=invalid?'请输入 '+invalid.input.min+' 到 '+invalid.input.max+' 之间的整数。':
      points.every(p=>p==null)?'可以上下滚动，也可以输入像素位置。':value.text;
    help.classList.toggle('is-warning',!!(invalid||value.warning||(!guide?.valid&&points.every(v=>v!==null))));
    for(const [k,entry] of entries.entries()){
      const y=points[k],p=entry.bar;
      p.hidden=y==null;
      if(y!=null)p.style.top=(y/frames[k].height*100)+'%';
      entry.wrap.classList.toggle('has-picked',y!=null);
    }
    if(entries.length===2){
      const ghost=entries[1].ghost;
      const suggested=guide?.aligned&&snap.checked&&guide.delta;
      ghost.hidden=!suggested;
      if(suggested)ghost.style.top=guide.aligned.cutAfter/frames[1].height*100+'%';
    }
  }
  const panes=[...body.querySelectorAll('.seam-pick-pane')];
  for(const [k,wrap] of panes.entries()){
    const {lo,hi}=limits[k],frame=frames[k],h=frame.height;
    const source=anchoredSheet(frame,masks.get(frame.id));
    const page=wrap.querySelector('.seam-pick-page'),scroll=wrap.querySelector('.seam-pick-scroll');
    const sheet=createSheet(scroll,signal,failure,{page,inset:8,pad:10,minWidth:54,pinRow:()=>points[k]});
    const bar=wrap.querySelector('.seam-pick-bar'),cover=wrap.querySelector('.seam-pick-denied');
    const ghost=document.createElement('i');
    ghost.className='seam-pick-correction';ghost.hidden=true;
    page.append(ghost);
    const input=wrap.querySelector('input'),fit=wrap.querySelector('.seam-pick-fit');
    const blocked=k?bounds.bottom:bounds.top;
    if(blocked){
      cover.hidden=false;cover.style.height=100*blocked/h+'%';
      cover.style[k?'bottom':'top']='0';
    }
    input.min=String(lo);input.max=String(hi);
    const at=y=>Math.max(lo,Math.min(hi,Math.round(y)));
    const middle=()=>at(sheet.center());
    const point=(row,reveal=false)=>{
      points[k]=row;input.value=String(row);input.removeAttribute('aria-invalid');
      refresh();
      if(reveal)sheet.focus(row);
    };
    input.oninput=()=>{
      const row=input.valueAsNumber;
      if(!Number.isSafeInteger(row)||row<lo||row>hi){
        input.setAttribute('aria-invalid','true');refresh(false);return;
      }
      input.removeAttribute('aria-invalid');
      points[k]=row;sheet.focus(row);refresh();
    };
    input.onkeydown=e=>{
      if(e.key==='Enter'&&!input.matches('[aria-invalid=true]')){e.preventDefault();scroll.focus()}
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation();
        input.value=points[k]==null?'':String(points[k]);
        input.removeAttribute('aria-invalid');refresh(false);scroll.focus();
      }
    };
    let overview=false;
    fit.onclick=()=>{
      const target=points[k]??middle();
      overview=!overview;sheet.update(source,overview);sheet.focus(target);
      fit.textContent=overview?'适宽':'概览';
    };
    wrap.querySelector('.seam-pick-center').onclick=()=>point(middle());
    page.onclick=e=>{
      const row=sheet.rowAt(e.clientY);
      if(row<lo||row>hi){
        help.classList.add('is-warning');
        help.textContent='这里已被相邻接缝或首尾裁剪占用，请换一行。';return;
      }
      point(row);
    };
    scroll.onkeydown=e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key==='Enter'||e.key===' '){e.preventDefault();point(middle());return}
      if(points[k]!=null&&(e.key==='ArrowUp'||e.key==='ArrowDown')){
        e.preventDefault();const dir=e.key==='ArrowUp'?-1:1;
        point(at(points[k]+dir*(e.shiftKey?10:1)),true);
      }
    };
    entries.push({input,wrap,bar,ghost,sheet});
    sheet.update(source,false);
  }
  const focusPair=()=>{
    if(signal.aborted)return;
    const selected=seam.cutAfter+seam.cutBefore>0;
    for(const [k,{sheet}] of entries.entries()){
      const base=k?seam.cutAfter:frames[k].height-seam.cutBefore;
      sheet.resize(true);
      sheet.focus(selected?base:k?0:frames[k].height);
    }
  };
  refresh();
  focusPair();requestAnimationFrame(focusPair);
  snap.onchange=()=>refresh(false);
  footer.querySelector('.seam-pick-back').onclick=()=>close();
  accept.onclick=()=>{
    if(accept.disabled||failed||!guide?.valid)return;
    const value=readPointGuide(guide,snap.checked);
    if(!value.cuts)return;
    close();stage(value.cuts,!!value.warning);
  };
}
