/**
 * Scrollink • 摘录. Only the output changes. Source geometry, registered
 * redactions and their undo history stay in the original coordinate system.
 */
import {normalizeExcerpt,createExcerptSnapshot,EXCERPT_LIMIT} from './excerpt-plan.js';
import {roleLabel} from './roles.js';
import {excerptPaper,starterStrips,paintStrip} from './excerpt-paper.js';
import {paintMask} from './core.js';
import {messageRows,messageAt,nearbyMessages,contextChoices,appendixReview} from './excerpt-context.js';
import {measureExcerpt,bestWhitespace,paragraphAt,actorSelections,fixedRanges} from './excerpt-analyze.js';
import {createSheet,paintSelections,bindSelectionGestures} from './excerpt-view.js';
import {withRanges,replaceInterval,intervalBounds,subtractRanges,dragInterval,newParagraph,addInterval,editHistory} from './excerpt-model.js';
export {normalizeExcerpt,createExcerptSnapshot};

const num=n=>n.toLocaleString('en-US');
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const iconButton=(icon,label,cls,svg)=>'<button type="button" class="btn small icon-btn '+cls+'" title="'+label+
  '" aria-label="'+label+'">'+icon(svg,17)+'</button>';
const pane=(kind,name,quick)=>
  '<section class="excerpt-pane excerpt-'+kind+'">'+
  '<div class="excerpt-panehead"><strong>'+name+'</strong><span class="excerpt-size"></span>'+
  (kind==='result'?'<button type="button" class="excerpt-return" title="应用选段，返回画布补充遮挡" hidden>应用并补遮</button>':'')+
  '<button type="button" class="excerpt-fit" aria-label="'+name+'切换缩放">'+quick+'</button></div>'+
  '<div class="excerpt-scroll" role="region" aria-label="'+name+'，可上下滚动" tabindex="0">'+
  '<div class="excerpt-page"><canvas aria-hidden="true"></canvas>'+
  (kind==='source'?'<div aria-hidden="true" class="excerpt-dim"></div><div aria-hidden="true" class="excerpt-hover" hidden></div><div aria-hidden="true" class="excerpt-layers"></div>':'')+
  '</div></div></section>';
function markup(icon){
  const control=(label,cls,svg)=>iconButton(icon,label,cls,svg);
  return '<div class="excerpt-toolbar">'+
    '<div class="excerpt-toggle excerpt-mode" role="group" aria-label="摘录方式">'+
      '<button type="button" data-mode="keep">只留选段</button><button type="button" data-mode="omit">剪掉选段</button>'+
    '</div>'+
    '<label class="excerpt-snap"><input type="checkbox" checked>吸附<span>空白</span></label>'+
    '<div class="excerpt-actors" hidden><span>按代号重选</span>'+
      '<div class="excerpt-chips" role="group" aria-label="按代号重选，只保留头像附近的片段"></div></div>'+
    '<div class="excerpt-history">'+control('撤销摘录操作','excerpt-undo','undo')+control('重做摘录操作','excerpt-redo','redo')+'</div>'+
  '</div>'+
  '<div class="excerpt-tabs excerpt-toggle" role="group" aria-label="摘录视图">'+
    '<button type="button" data-pane="source">原图选段</button><button type="button" data-pane="result">成片预览</button>'+
  '</div>'+
  '<div class="excerpt-work">'+pane('source','原图','概览')+pane('result','成片','适宽')+
  '<div class="excerpt-controls">'+
    '<div class="excerpt-start">'+
      '<strong></strong><p>点按原图自动选段，也可以上下拖选。</p>'+
      '<div class="excerpt-ideas" hidden><span>试试图中的这几段</span><div role="group" aria-label="从以下片段开始"></div></div>'+
    '</div>'+
    '<div class="excerpt-quick">'+
      '<button type="button" class="btn small excerpt-add">'+icon('plus',16)+'新增选段</button>'+
      '<button type="button" class="btn small excerpt-compact">'+icon('wand',16)+'压缩留白</button>'+
      '<button type="button" class="btn small excerpt-chrome" hidden>'+icon('crop',16)+'去首尾栏</button>'+
    '</div>'+
    '<div class="excerpt-nav">'+
      '<strong class="excerpt-index"></strong>'+
      control('上一选段','excerpt-prev','left')+control('下一选段','excerpt-next','right')+
      control('移除当前选段','excerpt-delete','trash')+
      '<button type="button" class="excerpt-clear">清空</button>'+
    '</div>'+
    '<div class="excerpt-context" role="group" aria-label="补全这段对话" hidden>'+
      '<button type="button" data-context="before">'+icon('plus',15)+'带上前一条</button>'+
      '<button type="button" data-context="after">'+icon('plus',15)+'带上后一条</button>'+
    '</div>'+
    '<div class="excerpt-list" role="group" aria-label="已选段落"></div>'+
    '<p class="excerpt-tip"></p>'+
    '<div class="excerpt-coordinates">'+
      '<label>起点 <input type="number" min="0" step="1" inputmode="numeric" data-pos="start" aria-label="选段起点像素数"></label>'+
      '<label>终点 <input type="number" min="1" step="1" inputmode="numeric" data-pos="end" aria-label="选段终点像素数"></label>'+
      '<span>px</span>'+
    '</div>'+
    '<div class="excerpt-separators">'+
      '<strong>分隔样式</strong>'+
      '<div class="excerpt-styles" role="group" aria-label="分隔样式">'+
        '<button type="button" data-style="dots"><i aria-hidden="true"></i>省略号</button>'+
        '<button type="button" data-style="line"><i aria-hidden="true"></i>虚线</button>'+
        '<button type="button" data-style="fold"><i aria-hidden="true"></i>折痕</button>'+
      '</div>'+
    '</div>'+
    '<p class="excerpt-caption"></p>'+
  '</div></div>';
}

function excerptOrNull(state,layout) {
  return state.ranges.length?normalizeExcerpt(state,layout):null;
}
function intersectsBoundary(rects,intervals) {
  return rects?.some(r=>intervals.some(span=>
    (r.y<span.start&&r.y+r.h>span.start)||(r.y<span.end&&r.y+r.h>span.end)));
}

// A tap can land before the first layout scan has yielded its row breaks.
// Remember the source row (not screen coordinates) but never create a draft
// from an empty profile. New input supersedes the uncommitted intent.
export function excerptPickQueue(signal,run) {
  let pending=null,ready=false;
  return {
    get pending(){return !!pending},
    request(row,add=false){
      if(signal.aborted)return;
      if(ready)run(row,add);
      else pending={row,add};
    },
    cancel(){pending=null},
    settle(ok){
      if(ready)return;
      ready=true;
      const request=pending;
      pending=null;
      if(ok&&request&&!signal.aborted)run(request.row,request.add);
    }
  };
}

export function openExcerpt({doc,paint,ui,onApply,startY=0,initialMode='keep'}) {
  const {layout}=doc||{},width=layout?.width,height=layout?.height;
  if(!width||height<4||!height||typeof paint!=='function'){
    ui.toast('无法读取选段画面。请尝试重新导入截图。','error');return;
  }
  let saved;
  try{saved=normalizeExcerpt(doc.excerpt,layout)}
  catch(e){ui.toast(e.message,'error');return}
  const source={...doc,excerpt:null,paint};
  const isChat=doc.masks?.some(m=>m.kind==='avatar'||(!m.kind&&m.alias));
  const {dialog,body,footer,close,signal}=ui.dialog({title:'选段',width:1152,className:'excerpt-dialog',onBeforeClose:guard});
  const $=q=>body.querySelector(q),all=q=>[...body.querySelectorAll(q)];
  body.innerHTML=markup(ui.icon);
  footer.innerHTML='<div class="excerpt-status" role="status"><strong></strong><span></span></div>'+
    '<button type="button" class="btn excerpt-cancel">取消</button>'+
    '<button type="button" class="btn primary excerpt-apply">应用选段</button>';
  const submit=footer.querySelector('.excerpt-apply'),status=footer.querySelector('.excerpt-status');
  const work=$('.excerpt-work'),list=$('.excerpt-list'),inputs=all('[data-pos]'),snap=$('.excerpt-snap input');
  const history=editHistory(saved?{...saved,selected:0}:
    {sourceWidth:width,sourceHeight:height,mode:initialMode==='omit'?'omit':'keep',separator:'dots',ranges:[],selected:-1});
  let chrome=fixedRanges(layout);
  const compact=matchMedia('(max-width: 760px)');
  const portrait=matchMedia('(max-width: 760px) and (orientation:portrait)');
  let profile={width,height,gaps:[],whitespace:[]},scanned=false,fitSource=false,fitResult=!compact.matches,resultZoomSet=false;
  let scanFailed=false;
  const picks=excerptPickQueue(signal,runPick);
  const actorButtons=[];
  const backToMask=$('.excerpt-return');
  let blanks=[];
  const context=$('.excerpt-context'),extend=all('[data-context]');
  let turns=[];
  const candidate=y=>messageAt(turns,y)||paragraphAt(profile,y);
  const hasContext=()=>state.mode==='keep'&&turns.length>=2;
  function syncContext(){
    const choices=contextChoices(turns,state);
    const kept=view.excerptInfo?.spans;
    const relevant=extra=>extra.some(r=>!kept||kept.some(s=>s.start<r.end&&r.start<s.end));
    if(scanned){
      $('.excerpt-chrome').hidden=!relevant(chrome);
      $('.excerpt-compact').hidden=!relevant(blanks);
    }
    context.hidden=!choices.before&&!choices.after;
    work.dataset.context=String(!context.hidden);
    for(const button of extend){
      const region=choices[button.dataset.context];
      button.hidden=!region;
      button._range=region;
    }
  }
  let state=history.value,view=source,paper=source,invalid=false,unreadable=false,gestures=null,asking=false;
  let lastList='',activePane='source',lastMessage='',invalidGesture='';
  const starter=$('.excerpt-start'),ideas=$('.excerpt-ideas'),hover=$('.excerpt-hover');
  const cancel=footer.querySelector('.excerpt-cancel');
  const changed=()=>JSON.stringify(saved)!==JSON.stringify(excerptOrNull(state,layout));
  function guard(){
    cancelPick();
    if(!changed())return true;
    if(!asking){
      asking=true;
      ui.confirm({title:'放弃这次摘录？',message:'尚未应用的选段和调整会丢失。',ok:'放弃修改',cancel:'继续编辑',danger:true})
        .then(yes=>{asking=false;if(yes)close(true)});
    }
    return false;
  }
  function onError(){
    if(unreadable||signal.aborted)return;
    picks.cancel();
    unreadable=true;
    submit.disabled=backToMask.disabled=true;
    ui.toast('无法生成完整预览，已停止应用。请关闭后重试。','error');
  }
  const left=createSheet($('.excerpt-source .excerpt-scroll'),signal,onError);
  const right=createSheet($('.excerpt-result .excerpt-scroll'),signal,onError,{minWidth:78});
  $('.excerpt-source .excerpt-size').textContent=num(height)+' px';
  $('.excerpt-chrome').hidden=!chrome.length;
  $('.excerpt-chrome').disabled=true;
  $('.excerpt-compact').disabled=true;
  const groupBox=$('.excerpt-actors'),chips=$('.excerpt-chips');
  function showActors() {
    const groups=actorSelections(profile,doc.masks,turns);
    if(!groups.length||groups.length===1&&groups[0].count<2)return;
    const legacy=groups.filter(g=>roleLabel(g.mask)).length;
    const groupLabel=legacy===0?'按代号重选':legacy===groups.length?'按角色重选':'按头像重选';
    groupBox.querySelector('span').textContent=groupLabel;
    chips.setAttribute('aria-label',groupLabel+'，只保留头像附近的片段');
    const holder=document.createDocumentFragment();
    for(const group of groups){
      const {id,count,ranges,skipped,mask}=group;
      const b=document.createElement('button');
      b.type='button';
      const name=roleLabel(mask);
      const title=(name?'按角色 ':'按代号 ')+id+(name?' '+name:'')+' 重选，'+count+' 处头像';
      b.setAttribute('aria-label',title);
      b.title=title+'。将替换当前选段，可撤销。';
      const face=document.createElement('canvas');
      face.width=face.height=68;face.setAttribute('aria-hidden','true');
      try{
        const c=face.getContext('2d');
        if(c)paintMask(c,{...mask,x:0,y:0,w:68,h:68});
      }catch{face.hidden=true}
      const text=document.createElement('span'),number=document.createElement('small');
      text.textContent=name||id;
      text.hidden=!name&&!face.hidden;
      number.textContent=count+' 处';
      b.append(face,text,number);
      b.onclick=()=>safe(()=>{
        if(!ranges.length){
          ui.toast('没有找到清晰的消息边界。请点按原图或手动选段。');return;
        }
        const next=withRanges({...state,mode:'keep'},ranges,0);
        paneTo('source');
        commit(next,true);
        const summary=skipped?'有 '+skipped+' 处边界不清，暂未选中。':'相邻片段会合并。';
        ui.toast('已按头像位置重选。'+summary+'请核对成片。');
      });
      actorButtons.push({b,key:JSON.stringify(ranges)});
      holder.append(b);
    }
    chips.replaceChildren(holder);
    groupBox.hidden=false;
    syncActors();
  }
  function syncActors() {
    if(!actorButtons.length)return;
    const key=state.mode==='keep'&&state.ranges.length?JSON.stringify(state.ranges):null;
    for(const o of actorButtons)o.b.setAttribute('aria-pressed',String(key===o.key));
  }
  const pos=()=>state.ranges[state.selected];
  const whole=()=>state.mode==='keep'&&state.ranges.length===1&&state.ranges[0].start===0&&state.ranges[0].end===height;
  const middle=()=>pos()?(pos().start+pos().end)/2:Math.max(0,left.center());
  const focusRow=(row,sourceToo=false)=>{
    if(sourceToo)left.focus(row);
    right.focus(paper.toOutput?paper.toOutput(row):row);
  };
  function paneTo(which) {
    cancelPick();
    activePane=which;
    work.dataset.pane=which;
    for(const b of all('[data-pane]'))b.setAttribute('aria-pressed',String(b.dataset.pane===which));
    left.resize(true);right.resize(true);
    if(which==='result')focusRow(middle());
    updateHint();
  }
  function updateHint(){
    const has=Boolean(state.ranges.length),keep=state.mode==='keep';
    const mobile=compact.matches,isPreview=mobile&&activePane==='result';
    const gaps=!!view.excerptInfo?.gaps.length;
    starter.hidden=has;
    starter.querySelector('p').textContent=scanFailed?'自动选段未完成。请拖动或选择「新增选段」。':hasContext()?'点击一条消息选择所在区域。可扩展前后的问答。':'点按原图自动选段，也可以上下拖选。';
    starter.querySelector('strong').textContent=hasContext()?'选择要分享的消息':keep?'选择保留的片段':'选择剪掉的片段';
    $('.excerpt-nav').hidden=!has;
    $('.excerpt-coordinates').hidden=!has;
    $('.excerpt-separators').hidden=!gaps;
    $('.excerpt-prev').hidden=$('.excerpt-next').hidden=$('.excerpt-clear').hidden=state.ranges.length<=1;
    const warning=intersectsBoundary(doc.masks,state.ranges)||intersectsBoundary(doc.markRects,state.ranges);
    const tip=$('.excerpt-tip');
    tip.hidden=!has&&!mobile;
    const appendix=!backToMask.hidden&&appendixReview(turns,state)!=null;
    tip.classList.toggle('is-warning',Boolean(warning||appendix));
    tip.textContent=warning?'边界穿过遮挡或标注，请检查成片。':
      appendix?'可能有引用，请核对其中的昵称。':
      isPreview&&!backToMask.hidden?'点成片可定位选段。引用、@ 和号码需另遮。':
      isPreview?'点成片可以跳回原图。':
      !has&&scanFailed?'请拖选，或新增选段后调整范围。':
      !has&&hasContext()?'点一条消息，再带上前后的问答。':
      !has?keep?'点原图选择要保留的内容。':'点原图选择要剪掉的内容。':
      !backToMask.hidden?'检查引用、@ 和号码，必要时回原图补遮。':
      mobile?'拖动选段两端可以微调。':'拖动两端微调。按住 Alt 拖动可临时关闭吸附。';
    const note=$('.excerpt-caption');
    note.hidden=!gaps;
    note.textContent='分隔标记表示原图有省略。';
    note.title=note.textContent;
  }
  function showStarters(){
    const chat=turns.length>=2;
    const picks=chat?nearbyMessages(turns,startY):starterStrips(profile,3,startY);
    if(chat)ideas.querySelector('span').textContent='从附近的对话开始';
    const holder=ideas.querySelector('[role=group]');
    for(const r of picks){
      const item=document.createElement('button');
      item.type='button';
      const speaker=chat?roleLabel(r.mask)||r.mask.alias||'对话':'';
      item.setAttribute('aria-label','选择'+(chat?speaker+' 附近的对话，':'')+'原图 '+r.start+' 至 '+r.end+' 像素');
      item.innerHTML='<canvas aria-hidden="true"></canvas><span></span>'+ui.icon('plus',17);
      item.querySelector('span').textContent=speaker||num(r.end-r.start)+' px';
      item.title='原图 '+num(r.start)+' – '+num(r.end)+' px';
      item.onclick=()=>safe(()=>{
        paneTo('source');commit(addInterval(state,{start:r.start,end:r.end}),true);
        left.scroll.focus({preventScroll:true});
      });
      item.onfocus=item.onpointerenter=()=>{if(!state.ranges.length)hintRange(r)};
      item.onblur=item.onpointerleave=()=>{hover.hidden=true};
      holder.append(item);
      item._range=r;
    }
    ideas.hidden=!picks.length;
    queueThumbs();
  }
  let thumbFrame=0;
  function queueThumbs(){
    if(thumbFrame||signal.aborted||compact.matches)return;
    thumbFrame=requestAnimationFrame(()=>{
      thumbFrame=0;
      if(signal.aborted)return;
      const root=state.ranges.length?list:ideas;
      if(!root.clientWidth)return;
      const start=performance.now();
      for(const item of root.querySelectorAll('button')){
        const r=item._range,key=r.start+':'+r.end;
        if(item.dataset.thumb===key)continue;
        const canvas=item.querySelector('canvas');
        if(!canvas)continue;
        paintStrip(canvas,source,r);item.dataset.thumb=key;
        if(performance.now()-start>=8){queueThumbs();break}
      }
    });
  }
  signal.addEventListener('abort',()=>{if(thumbFrame)cancelAnimationFrame(thumbFrame)},{once:true});
  function fillList(scrollToSelected){
    const key=JSON.stringify(state.ranges);
    if(key!==lastList){
      while(list.children.length>state.ranges.length)list.lastElementChild.remove();
      for(let i=0;i<state.ranges.length;i++){
        const r=state.ranges[i];
        if(!list.children[i]){
          const button=document.createElement('button');
          button.type='button';button.dataset.select=String(i);
          button.innerHTML='<canvas aria-hidden="true" hidden></canvas><span><strong></strong><small></small></span>';
          list.append(button);
        }
        const b=list.children[i];
        b._range=r;
        if(b.dataset.thumb!==r.start+':'+r.end)b.firstElementChild.hidden=true;
        b.querySelector('strong').textContent='第 '+(i+1)+' 段 · '+num(r.end-r.start)+' px';
        b.querySelector('small').textContent=num(r.start)+' – '+num(r.end);
        b.setAttribute('aria-label','选择第 '+(i+1)+' 段，起点 '+r.start+'，终点 '+r.end+' 像素');
      }
      lastList=key;
    }
    list.hidden=!state.ranges.length;
    for(let i=0;i<list.children.length;i++)list.children[i].setAttribute('aria-pressed',String(i===state.selected));
    const b=list.children[state.selected];
    if(scrollToSelected)queueThumbs();
    if(b&&scrollToSelected&&list.clientHeight){
      const y=b.offsetTop;
      if(y<list.scrollTop)list.scrollTop=y;
      else if(y+b.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=y+b.offsetHeight-list.clientHeight;
    }
  }
  function statusLine(message='') {
    const n=state.ranges.length,out=view.layout.height;
    const savedPixels=height-out;
    const percentage=Math.round(savedPixels*100/height);
    const compactStatus=compact.matches;
    const title=message||(picks.pending?'正在定位选段…':whole()?'已选整张图':!n?(doc.excerptReset?'原图有变':saved?'已清空选段':'未选段'):(state.mode==='omit'?'剪掉 ':'保留 ')+n+' 段');
    const caption=message?'':picks.pending?'找到边界后自动选中':whole()?(saved||doc.excerptReset?'将恢复完整内容':'缩小选段后可应用'):(!n?(doc.excerptReset||saved?'将保留完整内容':'只改变成片，原图不变'):
      compactStatus?num(paper.layout.height)+' px · '+(paper.page?'含排版':'缩短 '+percentage+'%'):
      paper.page?'含排版 '+num(paper.layout.width)+' × '+num(paper.layout.height)+' px · 正文缩短 '+percentage+'%':
        '成片 '+num(out)+' px · 缩短 '+percentage+'% · 原图不变');
    status.classList.toggle('is-error',Boolean(message));
    status.firstElementChild.textContent=title;
    status.lastElementChild.textContent=caption;
    status.title=[title,caption].filter(Boolean).join(' · ');
    lastMessage=message;
  }
  function update(next,{reveal=false,sourceToo=false,draft=false}={}) {
    picks.cancel();
    state=next;
    invalid=false;
    work.dataset.mode=state.mode;
    work.dataset.selected=String(Boolean(state.ranges.length));
    const r=pos(),n=state.ranges.length,clip=excerptOrNull(state,layout);
    view=clip?createExcerptSnapshot({...source,excerpt:clip}):source;
    hover.hidden=true;
    paper=excerptPaper(view);
    for(const b of all('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));
    for(const b of all('[data-style]'))b.setAttribute('aria-pressed',String(b.dataset.style===state.separator));
    $('.excerpt-undo').disabled=!history.canUndo;
    $('.excerpt-redo').disabled=!history.canRedo;
    $('.excerpt-prev').disabled=state.selected<=0;
    $('.excerpt-next').disabled=state.selected<0||state.selected===n-1;
    $('.excerpt-delete').disabled=!r;
    $('.excerpt-clear').disabled=!n;
    $('.excerpt-add').disabled=whole()||n>=EXCERPT_LIMIT;
    $('.excerpt-index').textContent=n?'选段 '+(state.selected+1)+' / '+n:'选择内容';
    $('.excerpt-delete').title=n===1?'移除选段':'移除当前选段';
    $('.excerpt-coordinates').classList.toggle('is-inactive',!r);
    $('.excerpt-source .excerpt-fit').textContent=fitSource?'适宽':'概览';
    $('.excerpt-result .excerpt-fit').textContent=fitResult?'适宽':'概览';
    for(const input of inputs){
      const key=input.dataset.pos;
      input.disabled=!r;
      input.removeAttribute('aria-invalid');
      input.value=r?String(r[key]):'';
      if(r){
        const {min,max}=intervalBounds(state,state.selected,height);
        input.min=String(key==='start'?min:r.start+1);
        input.max=String(key==='start'?r.end-1:max);
      }
    }
    $('.excerpt-result .excerpt-size').textContent=(paper.page&&!compact.matches?'含排版 · ':'')+num(paper.layout.height)+' px';
    submit.textContent=!clip&&doc.excerptReset?'使用完整内容':saved&&!clip?'移除选段':'应用选段';
    const edited=changed();
    backToMask.hidden=!(isChat&&state.mode==='keep'&&r&&clip);
    backToMask.textContent=edited?'应用并补遮':'补遮当前段';
    backToMask.title=edited?'应用选段，返回第 '+(state.selected+1)+' 段补充遮挡':'回到第 '+(state.selected+1)+' 段补遮';
    backToMask.disabled=unreadable||invalid||draft;
    cancel.textContent=edited?'放弃修改':'取消';
    submit.disabled=unreadable||invalid||draft||(!doc.excerptReset&&!edited);
    if(!draft)syncContext();
    fillList(!draft);syncActors();updateHint();statusLine();
    left.update(source,fitSource);
    // Do not flatten millions of retained pixels for every pointer move on
    // especially long images. Hide the previous frame until pointer-up.
    const defer=draft&&width*view.layout.height>12000000;
    work.classList.toggle('is-pending',defer);
    if(!defer)right.update(paper,fitResult);
    paintSelections(left,state,height);
    if(reveal&&!defer)focusRow(middle(),sourceToo);
  }
  function commit(next,sourceToo=false) {
    update(history.apply(next),{reveal:true,sourceToo});
  }
  function safe(fn) {
    try{fn()}catch(error){ui.toast(error?.message||'暂时无法生成选段。','error')}
  }
  function select(index,sourceToo=true) {
    if(index<0||index>=state.ranges.length)return;
    const preview=compact.matches&&activePane==='result';
    if(!preview)paneTo('source');
    commit({...state,selected:index},sourceToo&&!preview);
  }
  function remove() {
    if(!pos())return;
    commit(withRanges(state,state.ranges.filter((_,i)=>i!==state.selected),state.selected),true);
  }
  function restore(redo){
    gestures?.cancel();
    update(redo?history.redo():history.undo(),{reveal:true,sourceToo:true});
  }
  function changeInput() {
    if(!pos())return;
    const [start,end]=inputs.map(input=>input.valueAsNumber);
    const next=replaceInterval(state,state.selected,{start,end});
    commit(next,true);
  }
  for(const input of inputs){
    input.oninput=()=>{
      picks.cancel();
      invalid=!Number.isInteger(input.valueAsNumber)||input.valueAsNumber<Number(input.min)||input.valueAsNumber>Number(input.max);
      input.setAttribute('aria-invalid',String(invalid));
      if(invalid)statusLine('范围：'+input.min+' – '+input.max);
      else statusLine();
      submit.disabled=backToMask.disabled=unreadable||invalid;
    };
    input.onblur=()=>{
      if(signal.aborted||!pos())return;
      if(invalid){
        update(state);
        ui.toast('输入超出范围，已保留原选段。');return;
      }
      if(input.valueAsNumber!==pos()[input.dataset.pos]){
        try{changeInput()}catch(e){update(state);ui.toast(e.message,'error')}
      }else update(state);
    };
    input.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();input.blur()}
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();update(state);input.blur()}
    };
  }
  for(const b of all('[data-mode]'))b.onclick=()=>safe(()=>{
    let ranges=state.ranges;
    if(!ranges.length&&b.dataset.mode!==state.mode){
      paneTo('source');
    }
    commit(withRanges({...state,mode:b.dataset.mode},ranges,state.selected));
  });
  for(const b of all('[data-style]'))b.onclick=()=>commit({...state,separator:b.dataset.style});
  for(const b of all('[data-pane]'))b.onclick=()=>paneTo(b.dataset.pane);
  for(const button of extend){
    button.onpointerenter=()=>hintRange(button._range);
    button.onpointerleave=button.onblur=()=>{hover.hidden=true};
    button.onfocus=()=>hintRange(button._range);
    button.onclick=()=>safe(()=>{
      const part=contextChoices(turns,state)[button.dataset.context];
      if(!part||gestures?.moving)return;
      const keyboard=document.activeElement===button&&button.matches(':focus-visible');
      paneTo('source');commit(addInterval(state,part),true);
      focusRow((part.start+part.end)/2,true);
      if(keyboard&&button.hidden)(extend.find(b=>!b.hidden)||left.scroll).focus({preventScroll:true});
    });
  }
  $('.excerpt-prev').onclick=()=>select(state.selected-1);
  $('.excerpt-next').onclick=()=>select(state.selected+1);
  $('.excerpt-delete').onclick=remove;
  $('.excerpt-clear').onclick=()=>commit(withRanges(state,[]));
  $('.excerpt-undo').onclick=()=>restore(false);
  $('.excerpt-redo').onclick=()=>restore(true);
  list.onclick=e=>{
    const item=e.target.closest('[data-select]');
    if(item)select(Number(item.dataset.select));
  };
  $('.excerpt-source .excerpt-fit').onclick=()=>{fitSource=!fitSource;update(state,{reveal:true,sourceToo:!!pos()})};
  $('.excerpt-result .excerpt-fit').onclick=()=>{resultZoomSet=true;fitResult=!fitResult;update(state,{reveal:true})};
  function cancelPick(){
    if(picks.pending)update(state);
  }
  function runPick(row,add){
    if(unreadable||invalid||asking||gestures?.moving||signal.aborted)return;
    safe(()=>{
      if(!add){
        if(scanFailed){ui.toast('无法自动选段，请拖选或点击「新增选段」。');return}
        commit(addInterval(state,candidate(row)));
        return;
      }
      const turn=messageAt(turns,row);
      if(turn&&!state.ranges.some(r=>r.start<turn.end&&turn.start<r.end))commit(addInterval(state,turn),true);
      else commit(newParagraph(state,profile,row),true);
    });
  }
  function requestPick(row,add=false){
    picks.request(clamp(row,0,height-1),add);
    if(picks.pending){
      submit.disabled=backToMask.disabled=true;
      statusLine();
    }
  }
  function settlePicks(ok){
    const hadPick=picks.pending,prior=state;
    picks.settle(ok);
    // A failed proposal or an unavailable scan leaves the previous edit intact.
    if(hadPick&&state===prior&&!unreadable&&!invalid&&!gestures?.moving)update(state);
  }
  $('.excerpt-add').onclick=()=>safe(()=>{
    paneTo('source');
    requestPick(left.center(),true);
  });
  $('.excerpt-compact').onclick=()=>safe(()=>{
    if(!scanned){ui.toast('还在分析留白，请稍后重试。');return}

    if(!blanks.length){ui.toast('没有找到足够长的连续留白，请手动选段。');return}
    const next=subtractRanges(state,blanks);
    if(JSON.stringify(next.ranges)===JSON.stringify(state.ranges)){
      ui.toast('可压缩的留白都已去掉。');return;
    }
    paneTo('source');commit({...next,separator:'line'},true);
    ui.toast('已标出连续留白，请核对后再应用。');
  });
  $('.excerpt-chrome').onclick=()=>safe(()=>{
    const next=subtractRanges(state,chrome);
    if(JSON.stringify(next.ranges)===JSON.stringify(state.ranges)){ui.toast('首尾栏已在摘录之外。');return}
    paneTo('source');commit(next,true);
    ui.toast('已按固定栏估计位置，请检查两端。');
  });

  const tap=(d,y)=>{
    if(d.index>=0){select(d.index,false);return}
    requestPick(d.start??y);
  };
  function onDrag(d,y,done) {
    try{
      const tolerance=snap.checked?Math.max(2,Math.min(width*.05,12/left.scale)):0;
      const next=dragInterval(d,y,profile,tolerance);
      invalidGesture='';
      if(done)commit(next);
      else update(next,{reveal:true,draft:true});
    }catch(e){
      if(done){update(d.before);ui.toast(e.message,'error')}
      else if(invalidGesture!==e.message){
        update(d.before,{draft:true});invalidGesture=e.message;statusLine(e.message);
      }
    }
  }
  gestures=bindSelectionGestures(left,{
    ready:()=>!unreadable,snapshot:()=>{cancelPick();return history.value},tap,
    preview:(d,y)=>onDrag(d,y,false),finish:(d,y)=>onDrag(d,y,true),
    cancel:d=>{invalidGesture='';update(d.before)}
  },signal);
  function hintRange(r){
    if(!r||r.start===0&&r.end===height&&state.mode==='omit'){hover.hidden=true;return}
    hover.hidden=false;
    hover.style.top=r.start/height*100+'%';
    hover.style.height=(r.end-r.start)/height*100+'%';
  }
  left.page.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||!scanned||e.buttons||gestures.moving||e.target.closest('.excerpt-band')){
      hover.hidden=true;return;
    }
    hintRange(candidate(left.rowAt(e.clientY)));
  },{signal});
  for(const action of ['pointerleave','pointerdown','pointercancel'])left.page.addEventListener(action,()=>{hover.hidden=true},{signal});
  left.scroll.addEventListener('scroll',()=>{hover.hidden=true},{passive:true,signal});
  right.page.onclick=e=>{
    const row=right.rowAt(e.clientY);
    const from=paper.toSource?paper.toSource(row):row;
    paneTo('source');
    if(state.mode==='keep'){
      const index=state.ranges.findIndex(r=>r.start<=from&&from<r.end);
      if(index!==-1&&index!==state.selected)select(index,false);
    }
    left.focus(from);
  };
  dialog.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&gestures.moving){e.preventDefault();e.stopPropagation();gestures.cancel();return}
    if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.tagName==='SELECT')return;
    if(e.ctrlKey||e.metaKey){
      if(e.key.toLowerCase()==='z'||e.key.toLowerCase()==='y'){
        e.preventDefault();e.stopPropagation();restore(e.shiftKey||e.key.toLowerCase()==='y');
      }
      return;
    }
    if(e.altKey||gestures.moving)return;
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove()}
    if(e.key==='Enter'&&e.target===left.scroll){e.preventDefault();$('.excerpt-add').click()}
    if(e.key==='Enter'&&e.target===right.scroll){e.preventDefault();const y=right.center();paneTo('source');left.focus(paper.toSource?paper.toSource(y):y);left.scroll.focus({preventScroll:true})}
  },{signal});
  cancel.onclick=()=>close(true);
  backToMask.onclick=()=>safe(()=>{
    if(backToMask.hidden||backToMask.disabled||unreadable||invalid||gestures.moving||!pos())return;
    const clip=excerptOrNull(state,layout);
    if(!clip||clip.mode!=='keep')return;
    const reviewAt=appendixReview(turns,state)??Math.floor(middle());
    close(true);onApply(clip,{reviewAt});
  });
  submit.onclick=()=>safe(()=>{
    if(submit.disabled||unreadable||invalid||gestures.moving)return;
    const clip=excerptOrNull(state,layout);
    if(!clip&&(doc.excerptReset||saved)){
      if(asking)return;
      asking=true;
      ui.confirm({title:'恢复完整内容？',message:'之前省略的片段会重新出现在成品中，现有遮挡保留。',ok:'恢复完整内容',cancel:'继续选段'})
        .then(yes=>{asking=false;if(yes&&!signal.aborted){close(true);onApply(null)}});
      return;
    }
    close(true);
    onApply(clip);
  });
  function resetLayout(){
    work.dataset.pane=activePane;
    if(!resultZoomSet&&fitResult===compact.matches){
      fitResult=!compact.matches;
      right.update(paper,fitResult);
      $('.excerpt-result .excerpt-fit').textContent=fitResult?'适宽':'概览';
    }
    left.resize(true);right.resize(true);
    paintSelections(left,state,height);updateHint();statusLine(lastMessage);queueThumbs();
  }
  compact.addEventListener?.('change',resetLayout,{signal});
  portrait.addEventListener?.('change',resetLayout,{signal});
  update(state);
  paneTo('source');
  focusRow(pos()?middle():clamp(startY,0,height),true);
  requestAnimationFrame(()=>{
    if(signal.aborted)return;
    resetLayout();
    measureExcerpt(source,{signal}).then(result=>{
      if(signal.aborted)return;
      scanned=true;profile=result;
      chrome=result.chrome;
      $('.excerpt-chrome').hidden=!chrome.length;
      $('.excerpt-chrome').disabled=false;
      turns=messageRows(profile,doc);
      blanks=bestWhitespace(profile,EXCERPT_LIMIT);
      showActors();showStarters();syncContext();updateHint();
      $('.excerpt-compact').disabled=false;

      $('.excerpt-compact').title=result.whitespace.length?'按像素寻找连续留白，保留上下间距':'本图没有明显的长留白';
      settlePicks(true);
    }).catch(()=>{
      if(signal.aborted)return;
      snap.checked=false;snap.disabled=true;
      $('.excerpt-compact').hidden=$('.excerpt-chrome').hidden=true;
      scanFailed=true;scanned=false;
      settlePicks(false);updateHint();
      ui.toast('无法自动选段，请拖选或点击「新增选段」后调整范围。');
    });
  });
  return {close,signal};
}
