/** Local, transactional adjustment of the two source cuts at each join. */
import {detectSeams} from './stitch.js';
import {coverageRecords, needsReview, MASK_COLORS, paintScene, rebuild} from './core.js';
import {anchoredSheet,openPointPicker} from './seam-picker.js';
import {pointLimits} from './seam-anchor.js';
import {PALETTE} from './aliases.js';
import {createJoinBoard,joinBoardMarkup} from './seam-review.js';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const cuts = ['cutBefore', 'cutAfter'];
const labels = ['上图底部', '下图顶部'];
const statusText = {auto: '自动对齐', review: '待检查', duplicate: '疑似重复', none: '直接拼接', manual: '已手调'};

/** Each frame must keep at least one row. Take the end crops into account as
 * well as the draft values of the adjacent joins, not the original layout. */
export function seamLimits(frames, seams, index, layout) {
  const top = index ? seams[index - 1].cutAfter : layout?.segments[0]?.top || 0;
  const bottom = index + 1 < seams.length ? seams[index + 1].cutBefore :
    layout?.segments[index + 1]?.bottom || 0;
  return {
    top, bottom,
    cutBefore: Math.max(0, frames[index].height - top - 1),
    cutAfter: Math.max(0, frames[index + 1].height - bottom - 1)
  };
}

export function shiftCut(origin, dy, scale, key, limit) {
  return clamp(Math.round(origin + (key === 'cutBefore' ? dy : -dy) / scale), 0, limit);
}

// Locked adjustment shifts the transition within a verified overlap while
// retaining the exact document height. Either source still needs a visible row.
export function cutRange(bounds, seam, key, locked) {
  if (!locked) return {min: 0, max: bounds[key]};
  const sum = seam.cutBefore + seam.cutAfter;
  const other = key === 'cutBefore' ? 'cutAfter' : 'cutBefore';
  return {min: Math.max(0, sum - bounds[other]), max: Math.min(sum, bounds[key])};
}

function iconButton(ui, icon, text, cls = '') {
  return '<button type="button" class="btn small icon-btn seam-step ' + cls + '" aria-label="' + text +
    '" title="' + text + '">' + ui.icon(icon, 17) + '</button>';
}

function row(ui, i) {
  const text=labels[i],id='seam-'+cuts[i];
  return '<div class="jn-row" data-key="'+cuts[i]+'">'+
    '<label for="'+id+'"></label><div class="jn-steps">'+
    iconButton(ui,'minus',text+'少裁 1 像素','seam-minus')+
    '<input type="number" id="'+id+'" inputmode="numeric" min="0" max="0" step="1" aria-label="'+text+'裁剪像素数">'+
    iconButton(ui,'plus',text+'多裁 1 像素','seam-plus')+'</div><span>px</span></div>';
}

export function seamAction(draft, original, index) {
  const count = draft.reduce((sum, seam, i) => sum + Number(
    seam.cutBefore !== original[i].cutBefore || seam.cutAfter !== original[i].cutAfter ||
    seam.status !== original[i].status
  ), 0);
  if (count) return {kind:'apply', label:count === 1 ? '应用调整' : '应用 ' + count + ' 处调整'};
  if (needsReview(draft[index])) {
    return {kind:'confirm', label: draft[index].cutBefore || draft[index].cutAfter ? '确认此处' : '确认保留两张'};
  }
  return {kind:'focus', label:'完成'};
}

/** Reuse the same source-space anchors as the compositor. A later reorder can
 * break the adjacency of duplicate areas; subtracting a segment's visible y
 * would then reveal the wrong row or hide an unrelated part of the preview. */
export function sourceMaskMap(masks, layout, coverage = []) {
  const map = new Map();
  if (!layout) return map;
  for (const {mask, anchors} of coverageRecords(masks, layout, coverage)) {
    for (const {id, y, h} of anchors) {
      const rows = map.get(id) || [];
      const permitted = MASK_COLORS.includes(mask.color) || PALETTE.includes(mask.color);
      const row = {x: mask.x, w: mask.w, y, h, color: permitted ? mask.color : MASK_COLORS[0]};
      if (mask.alias) row.alias = mask.alias;
      if (mask.role) row.role = mask.role;
      if (mask.kind) row.kind = mask.kind;
      rows.push(row);
      map.set(id, rows);
    }
  }
  return map;
}

/** Each drag, key edit, or two-point proposal is ONE reversible change.
 * The owning dialog applies all joins in one main-document history step. */
export function seamHistory(draft) {
  const entries=[],redo=[];
  function record(index,before){
    const after=draft[index];
    if(!before||after===before||JSON.stringify(after)===JSON.stringify(before))return;
    entries.push({index,before,after});
    if(entries.length>100)entries.shift();
    redo.length=0;
  }
  return {
    record,
    get canUndo(){return !!entries.length},
    get canRedo(){return !!redo.length},
    apply(forward=false){
      const entry=(forward?redo:entries).pop();
      if(!entry)return null;
      (forward?entries:redo).push(entry);
      draft[entry.index]=forward?entry.after:entry.before;
      return entry.index;
    }
  };
}

export function nextReview(seams,at) {
  for(let n=1;n<seams.length;n++){
    const i=(at+n)%seams.length;
    if(needsReview(seams[i]))return i;
  }
  return -1;
}

export function joinPreview(doc,draft) {
  const {next,clipped}=rebuild(doc,doc.frames,draft,doc.trim);
  return {
    layout:next.layout,
    clipped,removed:(doc.marks?.length||0)-next.marks.length,
    excerptReset:!!doc.excerpt&&!next.excerpt,
    paint:(ctx,rect)=>paintScene(ctx,next.layout,next.masks,rect,next.marks)
  };
}

// While checking more than one unresolved join, the first confirmation
// stages precisely this pair. Do not close or silently accept other pairs.
export function reviewButton(draft,original,index) {
  const action=seamAction(draft,original,index);
  if(action.kind!=='confirm')return action;
  const next=nextReview(draft,index);
  if(next<0)return action;
  const seam=draft[index];
  return {kind:'continue',next,label:seam.cutBefore||seam.cutAfter?'确认并继续':'保留并继续'};
}

export function openSeamEditor(doc) {
  const {frames,seams,ui,onApply,onFocus,masks=[],layout,coverage=[]}=doc;
  if(!seams?.length||!frames||frames.length!==seams.length+1){
    ui.toast('至少需要两张图片才能调整接缝。','error');return;
  }
  let index=clamp(Number.isInteger(doc.index)?doc.index:0,0,seams.length-1);
  const first=index,original=seams.map(s=>({...s})),draft=seams.map(s=>({...s}));
  const history=seamHistory(draft);
  const sourceMasks=sourceMaskMap(masks,layout,coverage),sourceCache=new Map();
  const source=i=>{
    if(!sourceCache.has(i))sourceCache.set(i,anchoredSheet(frames[i],sourceMasks.get(frames[i].id)));
    return sourceCache.get(i);
  };
  const {body,footer,dialog,header,close,signal}=ui.dialog({
    title:'调整接缝',width:1360,className:'seam-dialog',onBeforeClose:guard
  });
  const multi=seams.length>1;
  const nav=document.createElement('div');
  nav.className='jn-nav';
  nav.innerHTML=(multi?iconButton(ui,'left','上一处','seam-prev')+
    '<span class="jn-index"></span>'+iconButton(ui,'right','下一处','seam-next'):'')+
    '<span class="jn-state" aria-live="polite"></span>'+
    '<div class="jn-history" hidden>'+iconButton(ui,'undo','撤销接缝调整','seam-undo')+
      iconButton(ui,'redo','重做接缝调整','seam-redo')+'</div>';
  header.insertBefore(nav,header.lastElementChild);
  body.innerHTML=
    '<div class="jn-alert" hidden>'+
      '<span role="status"></span><button type="button" class="jn-confirm">保留两张</button>'+
      '<button type="button" class="jn-skip" hidden>下一处待检查</button>'+
    '</div>'+
    joinBoardMarkup()+
    '<div class="jn-tools" id="jn-tools" hidden>'+
      '<div class="jn-nums">'+row(ui,0)+row(ui,1)+
        '<label class="jn-lock"><input type="checkbox">锁定高度</label>'+
      '</div>'+
      '<div class="jn-actions">'+
        '<button type="button" class="btn small jn-points">'+ui.icon('scan',16)+'点同一行</button>'+
        '<button type="button" class="btn small jn-auto">自动对齐</button>'+
        '<button type="button" class="btn small jn-stack" title="在这处接缝保留两张原图">不裁剪</button>'+
        '<button type="button" class="btn ghost small jn-reset" hidden>还原此处</button>'+
      '</div>'+
    '</div>'+
    '<p class="jn-warning" role="status" hidden></p>';
  footer.innerHTML='<p class="jn-hint"></p>'+
    '<button type="button" class="btn ghost jn-advanced" aria-expanded="false" aria-controls="jn-tools">'+ui.icon('settings',16)+'精细调整</button>'+
    '<button type="button" class="btn primary seam-apply">完成</button>';
  const $=q=>dialog.querySelector(q);
  const applyButton=$('.seam-apply'),advanced=$('.jn-advanced');
  const warning=$('.jn-warning'),state=$('.jn-state'),hint=$('.jn-hint'),lock=$('.jn-lock input');
  const controls=cuts.map(key=>{
    const el=$('[data-key="'+key+'"]');
    return {key,label:el.querySelector('label'),input:el.querySelector('input'),
      minus:el.querySelector('.seam-minus'),plus:el.querySelector('.seam-plus')};
  });
  let busy=false,asking=false,failed=false,invalid=null,dragStart=null;
  let proposal=null,preview=null,previewKey=null;
  const changed=i=>draft[i].cutBefore!==original[i].cutBefore||draft[i].cutAfter!==original[i].cutAfter||draft[i].status!==original[i].status;
  const limit=()=>seamLimits(frames,draft,index,layout);
  function guard(){
    if(!draft.some((_,i)=>changed(i)))return true;
    if(!asking){
      asking=true;
      ui.confirm({title:'放弃接缝调整？',message:'关闭后将保留原来的拼接结果。',ok:'放弃调整',cancel:'继续调整',danger:true})
        .then(yes=>{asking=false;if(yes)close(true)});
    }
    return false;
  }
  function fail(){
    failed=true;applyButton.disabled=true;
    warning.hidden=false;
    warning.textContent='无法完整载入图片，请关闭后重试。';
  }
  const board=createJoinBoard({
    body,signal,ui,onError:fail,
    onPane:k=>{
      hint.textContent=k===2?'切到原图，拖动橙线调整。':
        k===-2?'上下滚动看完整拼图，点图返回。':
        k===-1?'点图放大。拖橙线调整，灰色部分会裁掉。':
        k===-3?'拖橙线调整，灰色部分会裁掉。':'拖动橙线调整。';
    },
    onDrag:(at,k,next)=>{
      if(busy||index!==at)return;
      dragStart??=draft[index];
      if(next===dragStart[cuts[k]]){draft[index]=dragStart;update();return}
      setCut(cuts[k],next,null,false);
    },
    onCommit:(at,k,cancel)=>{
      if(index!==at||!dragStart)return;
      if(cancel)draft[index]=dragStart;
      else history.record(index,dragStart);
      dragStart=null;update();
    },
    onNudge:(at,k,next)=>{if(index===at)setCut(cuts[k],next)}
  });

  function update(keepInput=null){
    if(signal.aborted||failed)return;
    const seam=draft[index],bounds=limit(),check=needsReview(seam);
    const editing=!!dragStart,locked=busy||editing;
    if(multi){
      $('.seam-prev').disabled=locked||index===0;
      $('.seam-next').disabled=locked||index===draft.length-1;
      $('.jn-index').textContent=(index+1)+' / '+draft.length;
      $('.jn-index').setAttribute('aria-label','第 '+(index+1)+' 处接缝，共 '+draft.length+' 处');
    }
    state.textContent=seam.status==='manual'&&!seam.cutBefore&&!seam.cutAfter?'未裁剪':statusText[seam.status]||'待检查';
    state.classList.toggle('is-check',check);
    const total=seam.cutBefore+seam.cutAfter;
    if(!total)lock.checked=false;
    lock.disabled=locked||!total;
    const ranges=[];
    for(const [i,{key,label,input,plus,minus}] of controls.entries()){
      const value=seam[key],range=cutRange(bounds,seam,key,lock.checked);
      ranges.push(range);
      label.textContent='第 '+(index+i+1)+' 张'+(i?'顶部':'底部')+'裁掉';
      input.min=String(range.min);input.max=String(range.max);
      if(keepInput!==input)input.value=String(value);
      input.disabled=locked||range.max<=range.min;
      minus.disabled=locked||value<=range.min;plus.disabled=locked||value>=range.max;
    }
    $('.jn-points').disabled=locked||pointLimits(frames.slice(index,index+2),bounds).some(r=>r.hi<r.lo);
    $('.jn-reset').hidden=!changed(index);
    $('.jn-reset').disabled=locked;
    $('.jn-stack').disabled=locked||!total;
    $('.jn-auto').disabled=locked;
    $('.jn-auto').textContent=busy?'识别中…':'自动对齐';
    $('.seam-undo').disabled=locked||!history.canUndo;
    $('.seam-redo').disabled=locked||!history.canRedo;
    $('.jn-history').hidden=!history.canUndo&&!history.canRedo;
    advanced.disabled=locked;
    const action=reviewButton(draft,original,index);
    applyButton.disabled=locked||!!invalid;
    applyButton.textContent=action.label;
    if(!editing){
      const next=nextReview(draft,index);
      const other=next>=0;
      $('.jn-alert').hidden=!check&&!other;
      $('.jn-alert span').textContent=check?seam.reason||'请检查是否有重复内容。':
        other?'还有 '+draft.filter(needsReview).length+' 处接缝需要检查。':'';
      $('.jn-skip').hidden=!other;$('.jn-skip').disabled=locked;
      $('.jn-confirm').hidden=!check||action.kind!=='apply';
      $('.jn-confirm').textContent=total?'确认此处':'保留两张';
      $('.jn-confirm').disabled=locked;
    }
    try{
      if(!previewKey||draft.some((s,i)=>s!==previewKey[i])){
        preview=joinPreview(doc,draft);previewKey=draft.slice();
      }
      if(!editing){
        warning.textContent=invalid||(
          proposal?.seam===seam&&proposal.weak?'只按所选位置试拼，请检查有无重复或缺字。':
          action.kind!=='apply'?'':preview.excerptReset?'调整后需重新确认摘录。':
          preview.removed?'有 '+preview.removed+' 个标注在裁剪范围外，请检查。':
          preview.clipped||sourceMasks.size?'调整后请复查新露出的内容和已有遮挡。':'');
        warning.hidden=!warning.textContent;
      }
      board.update({index,view:preview,sources:[source(index),source(index+1)],ranges,busy});
    }catch{fail()}
  }

  function manual(patch,keepInput=null,record=true){
    if(busy)return;
    const before=draft[index];
    draft[index]={...before,...patch,status:'manual',reason:'已手动确认。',confidence:0};
    if(record)history.record(index,before);
    update(keepInput);
  }
  function setCut(key,v,keepInput=null,record=true){
    if(!Number.isFinite(v))return;
    const seam=draft[index],{min,max}=cutRange(limit(),seam,key,lock.checked);
    const next=clamp(Math.round(v),min,max);
    if(next===seam[key]){if(keepInput)update(keepInput);return}
    const patch={[key]:next};
    if(lock.checked)patch[key==='cutBefore'?'cutAfter':'cutBefore']=seam.cutBefore+seam.cutAfter-next;
    manual(patch,keepInput,record);
  }
  function replace(next){
    const bounds=limit();
    if(cuts.some(key=>next[key]>bounds[key])){
      ui.toast('会裁掉整张图片。请先减少相邻接缝的裁剪量。','error');return;
    }
    const before=draft[index];
    lock.checked=false;draft[index]={...next};history.record(index,before);update();
    board.result();
  }
  function move(at){
    if(busy||board.dragging||at<0||at>=draft.length)return;
    index=at;lock.checked=false;
    update();body.scrollTop=0;
  }
  function restore(forward){
    if(busy||board.dragging)return;
    const at=history.apply(forward);
    if(at!=null)move(at);
  }
  if(multi){
    $('.seam-prev').onclick=()=>move(index-1);
    $('.seam-next').onclick=()=>move(index+1);
  }
  $('.jn-skip').onclick=()=>move(nextReview(draft,index));
  $('.seam-undo').onclick=()=>restore(false);
  $('.seam-redo').onclick=()=>restore(true);
  advanced.onclick=()=>{
    const tools=$('.jn-tools');
    tools.hidden=!tools.hidden;
    advanced.setAttribute('aria-expanded',String(!tools.hidden));
  };
  for(const {key,input,plus,minus} of controls){
    let beforeTyping;
    input.onfocus=()=>{beforeTyping=draft[index]};
    input.oninput=()=>{
      const value=input.valueAsNumber;
      const {min,max}=cutRange(limit(),draft[index],key,lock.checked);
      const valid=Number.isInteger(value)&&value>=min&&value<=max;
      input.setAttribute('aria-invalid',String(!valid));
      invalid=valid?null:'请输入 '+min+' 到 '+max+' 之间的整数。';
      if(!valid){
        if(beforeTyping)draft[index]=beforeTyping;
        update(input);return;
      }
      if(beforeTyping?.[key]===value){draft[index]=beforeTyping;update(input);return}
      setCut(key,value,input,false);
    };
    input.onblur=()=>{
      if(input.getAttribute('aria-invalid')==='true'){
        if(beforeTyping)draft[index]=beforeTyping;
        ui.toast('无效数值未应用，已保留原裁剪量。');
      }else if(beforeTyping)history.record(index,beforeTyping);
      input.removeAttribute('aria-invalid');invalid=null;
      beforeTyping=undefined;update();
    };
    input.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();input.blur()}
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation();
        if(beforeTyping)draft[index]=beforeTyping;
        input.removeAttribute('aria-invalid');input.blur();
      }
    };
    minus.onclick=()=>setCut(key,draft[index][key]-1);
    plus.onclick=()=>setCut(key,draft[index][key]+1);
  }
  lock.onchange=()=>update();
  $('.jn-stack').onclick=()=>{manual({cutBefore:0,cutAfter:0});board.result()};
  $('.jn-confirm').onclick=()=>manual({});
  $('.jn-reset').onclick=()=>replace(original[index]);
  $('.jn-points').onclick=()=>{
    if(busy||board.dragging)return;
    openPointPicker({ui,frames:frames.slice(index,index+2),index,masks:sourceMasks,bounds:limit(),seam:draft[index],
      stage:(patch,weak)=>{
        if(signal.aborted)return;
        lock.checked=false;
        manual(patch);proposal={seam:draft[index],weak};
        $('.jn-tools').hidden=true;
        advanced.setAttribute('aria-expanded','false');
        update();board.result();body.scrollTop=0;
      }
    });
  };
  $('.jn-auto').onclick=async()=>{
    if(busy)return;
    busy=true;update();
    try{
      const [candidate]=await detectSeams(frames.slice(index,index+2),{signal});
      if(signal.aborted)return;
      if(candidate.status!=='auto')ui.toast(candidate.reason.replace('，已保留完整图片。','。').replace('，已直接拼接。','。')+' 原调整未变。');
      else replace(candidate);
    }catch{if(!signal.aborted)ui.toast('未能自动对齐，请手动调整。','error')}
    finally{if(!signal.aborted){busy=false;update()}}
  };
  dialog.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(board.cancel()||board.exitZoom())){e.preventDefault();e.stopPropagation();return}
    if(e.target.type==='number')return;
    const key=e.key.toLowerCase();
    if((e.ctrlKey||e.metaKey)&&['z','y'].includes(key)){
      e.preventDefault();e.stopPropagation();restore(e.shiftKey||key==='y');
    }
  },{signal});
  applyButton.onclick=()=>{
    if(busy||failed||board.dragging||invalid)return;
    const action=reviewButton(draft,original,index);
    if(action.kind==='continue'){manual({});move(action.next);return}
    if(action.kind==='confirm')manual({});
    close(true);
    if(action.kind!=='focus')onApply(draft,index);
    else if(first!==index)onFocus?.(index);
  };
  update();
}
