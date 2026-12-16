import {openShareReview} from './share-review.js';
import {exportCheck} from './example-book.js';
import {reviewReceipt} from './share-lens.js';
import {preparePublication,excludedLabels,publicationLabelNote,openLabelCheck} from './export-labels.js';
import {scopeId,scopeEpoch} from './account-scope.js';
import {recalledDesignFormat,bindDraftScope} from './design-store.js';
import {openPageAtlas,pageChecks} from './design-atlas.js';
import {openCoverReview} from './cover-download.js';
import {openPackage,packageLayouts} from './export-pack.js';
import {normalizeDesign,themes,paintDesignedPage,planningWidth} from './design.js';
import {groupPlan,groupableSpans,defaultGroups,publicationPages,tunableCuts,excerptPageIndex} from './export-series.js';
import {paper,checkAbort} from './export-binary.js';
import {adjustCut,cutRange,formats,maskStops} from './export-plan.js';
import {safeStem,analyzeComposition,buildOutput,outputPage,outputBudget,retitleOutput} from './export-render.js';

const number=n=>Number(n).toLocaleString('en-US');
const bytes=n=>n<1024?number(n)+' B':n<1024*1024?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const textError=err=>/[\u3400-\u9fff]/u.test(err?.message||'')?err.message:'生成失败，请尝试 50% 尺寸，或关闭其他标签页后重试。';
const list=(node,query)=>Array.from(node.querySelectorAll(query));
// A single round trip back to an existing drawing may reuse form choices.
// No source, Blob, URL, cut coordinates, rendered pixels or storage records.
const corrections=new WeakMap();

/**
 * Virtual paper. A viewport-sized canvas, not a full-height image, follows
 * scrolling. Preview never assumes a 50,000px-tall canvas or image decoder.
 */
export function proofMagnification(page,aw,ah,mode,zoom) {
  const wide=aw/page.width, whole=Math.min(wide,ah/page.height);
  // A short post starts with all four edges visible. Filling the width is
  // more useful for tall chats that would otherwise shrink to a thin strip.
  const auto=mode==='long'&&page.width*whole<Math.min(aw*.64,350);
  const enlarged=zoom??auto;
  const close=mode==='long'&&whole<wide*.985?wide:Math.max(wide,whole*1.85);
  return {scale:enlarged?close:whole,enlarged};
}
export function createProof(root,{layout,paint,signal,onError,onStep,onZoom,onScale}) {
  const stage=root.querySelector('.dlv-paper-stage');
  const sheet=root.querySelector('.dlv-paper');
  const marker=root.querySelector('.dlv-marker');
  const canvas=root.querySelector('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  if (!ctx) throw new Error('无法打开图片预览，请关闭其他标签页后重试。');
  let state=null, geometry=null, raf=0,scrollPending=null;
  function draw(){
    raf=0;
    if (!geometry||!state||signal.aborted) return;
    try {
      const {x,y,w,h,k,ox,oy,from,to}=geometry;
      const left=Math.max(0,Math.floor(root.scrollLeft-x-32));
      const top=Math.max(0,Math.floor(root.scrollTop-y-48));
      const right=Math.min(w,Math.ceil(root.scrollLeft-x+root.clientWidth+32));
      const bottom=Math.min(h,Math.ceil(root.scrollTop-y+root.clientHeight+48));
      if (right<=left||bottom<=top) return;
      const factor=Math.min(window.devicePixelRatio||1,2);
      const cw=Math.ceil((right-left)*factor),ch=Math.ceil((bottom-top)*factor);
      if(canvas.width!==cw) canvas.width=cw;
      if(canvas.height!==ch) canvas.height=ch;
      Object.assign(canvas.style,{left:left+'px',top:top+'px',width:(cw/factor)+'px',height:(ch/factor)+'px'});
      ctx.setTransform(1,0,0,1,0,0);
      ctx.fillStyle='#fff';
      ctx.fillRect(0,0,cw,ch);
      if(state.page.design&&state.cut==null) {
        const p=state.page,dx=ox-p.x*k,dy=oy-p.y*k;
        const y0=Math.floor((top-dy)/k)-2,y1=Math.ceil((bottom-dy)/k)+2;
        ctx.save();
        try {
          ctx.setTransform(factor*k,0,0,factor*k,factor*(dx-left),factor*(dy-top));
          paintDesignedPage(ctx,p,paint,{y:y0,h:y1-y0});
        } finally {ctx.restore();}
        return;
      }
      const first=Math.max(from,Math.floor(from+(top-oy)/k)-2);
      const last=Math.min(to,Math.ceil(from+(bottom-oy)/k)+2);
      if (first>=last) return;
      ctx.save();
      try {
        ctx.setTransform(factor*k,0,0,factor*k,factor*(ox-left),factor*(oy-top-k*from));
        paint(ctx,{x:0,y:first,w:layout.width,h:last-first});
      } finally { ctx.restore(); }
    } catch (err) { onError(err); }
  }
  function schedule(){ if(!raf&&!signal.aborted) raf=requestAnimationFrame(draw); }
  function dimensions(){
    if (!state||signal.aborted) return;
    const {mode,page,pages,cut,zoom,mark}=state;
    const vw=root.clientWidth, vh=root.clientHeight;
    if(!vw||!vh) return;
    const margin=vw<510?8:14;
    const aw=Math.max(1,vw-2*margin), ah=Math.max(1,vh-2*margin);
    let w,h,k,ox,oy,from=page.from,to=page.to,enlarged=!!zoom;
    if (cut!=null) {
      w=vw;h=vh;k=w/layout.width;
      from=0; to=layout.height;
      ox=0; oy=vh/2-cut*k;
    } else if(mode==='pdf') {
      const s=zoom?aw*1.8/paper.width:Math.min(aw/paper.width,ah/paper.height);
      const mag=Math.min((paper.width-2*paper.margin)/page.width,
        (paper.height-2*paper.margin)/Math.max(...pages.map(p=>p.height)));
      w=paper.width*s;h=paper.height*s;k=mag*s;
      ox=(w-k*page.width)/2+page.x*k;oy=s*paper.margin+page.y*k;
    } else {
      const view=proofMagnification(page,aw,ah,mode,zoom);
      enlarged=view.enlarged;
      k=mark?aw*1.85/page.width:view.scale;
      w=page.width*k;h=page.height*k;ox=page.x*k;oy=page.y*k;
    }
    // A separate DOM outline is intentionally never drawn into an export.
    // Fit large horizontal bars in the viewport, avoiding concealed edges.
    marker.hidden=!mark;
    if(mark) {
      const factor=Math.min(1,aw/(k*mark.w),ah/(k*mark.h));
      w*=factor;h*=factor;k*=factor;ox*=factor;oy*=factor;
      Object.assign(marker.style,{
        left:(ox+mark.x*k)+'px',top:(oy+(mark.y-from)*k)+'px',
        width:mark.w*k+'px',height:mark.h*k+'px'
      });
    }
    const pad=cut==null?margin:0;
    const x=Math.max(pad,(vw-w)/2),y=Math.max(pad,(vh-h)/2);
    geometry={x,y,w,h,k,ox,oy,from,to,enlarged};
    if(!mark&&cut==null)onScale?.(enlarged);
    root.classList.toggle('dlv-expand',!!onZoom&&!mark&&cut==null&&!enlarged);
    root.classList.toggle('dlv-pan',!!onZoom&&!mark&&cut==null&&enlarged);
    Object.assign(stage.style,{width:Math.max(vw,Math.ceil(w+2*pad))+'px',height:Math.max(vh,Math.ceil(h+2*pad))+'px'});
    Object.assign(sheet.style,{width:w+'px',height:h+'px',left:x+'px',top:y+'px'});
    root.classList.toggle('dlv-is-cut',cut!=null);
    if(mark) {
      root.scrollLeft=x+ox+(mark.x+mark.w/2)*k-vw/2;
      root.scrollTop=y+oy+(mark.y+mark.h/2-from)*k-vh/2;
      scrollPending=null;
    } else if (scrollPending) {
      const [sx,sy]=scrollPending;
      root.scrollLeft=sx==null?0:Math.max(0,x+w*sx-vw/2);
      root.scrollTop=sy==null?0:Math.max(0,y+h*sy-vh/2);
      scrollPending=null;
    }
    schedule();
  }
  // Horizontal review gestures are limited to fully fitted pages. Zoomed
  // views, manual adjustments and privacy reviews keep normal pan controls.
  const canPage=()=>!!onStep&&state?.pages?.length>1&&!state.zoom&&!state.mark&&state.cut==null;
  let swipe=null;
  root.addEventListener('pointerdown',e=>{
    swipe=e.isPrimary&&e.pointerType==='touch'&&canPage()?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
  },{passive:true,signal});
  root.addEventListener('pointercancel',()=>{swipe=null;},{passive:true,signal});
  root.addEventListener('pointerup',e=>{
    const p=swipe;swipe=null;
    if(!p||p.id!==e.pointerId||!canPage())return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(Math.abs(dx)>Math.max(38,root.clientWidth*.14)&&Math.abs(dx)>2*Math.abs(dy))onStep(dx<0?1:-1);
  },{passive:true,signal});
  root.addEventListener('keydown',e=>{
    if(!canPage()||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();onStep(e.key==='ArrowLeft'?-1:1);
    }
  },{signal});
  // Pointer users can zoom at the point they want to inspect, then drag
  // the enlarged proof. Touch retains native pan, pinch and swipe handling.
  let grip=null;
  function letGo(){
    if(!grip)return;
    const id=grip.id;grip=null;
    root.classList.remove('dlv-gripped');
    if(root.hasPointerCapture?.(id))root.releasePointerCapture(id);
  }
  root.addEventListener('pointerdown',e=>{
    if(!onZoom||e.pointerType!=='mouse'||e.button!==0||!e.isPrimary||
        !geometry||!state||state.mark||state.cut!=null||grip)return;
    const bounds=root.getBoundingClientRect(),px=e.clientX-bounds.left,py=e.clientY-bounds.top;
    if(px>=root.clientWidth||py>=root.clientHeight)return;
    const {x,y,w,h}=geometry,sx=(root.scrollLeft+px-x)/w,sy=(root.scrollTop+py-y)/h;
    if(!(sx>=0&&sx<=1&&sy>=0&&sy<=1))return;
    e.preventDefault();
    root.focus({preventScroll:true});
    grip={id:e.pointerId,x:e.clientX,y:e.clientY,left:root.scrollLeft,top:root.scrollTop,sx,sy,moved:false};
    root.setPointerCapture(e.pointerId);
  },{signal});
  root.addEventListener('pointermove',e=>{
    if(!grip||e.pointerId!==grip.id)return;
    const dx=e.clientX-grip.x,dy=e.clientY-grip.y;
    if(!grip.moved&&Math.abs(dx)+Math.abs(dy)<4)return;
    grip.moved=true;
    if(!geometry.enlarged)return;
    root.classList.add('dlv-gripped');
    root.scrollLeft=grip.left-dx;root.scrollTop=grip.top-dy;
  },{signal});
  root.addEventListener('pointerup',e=>{
    if(!grip||e.pointerId!==grip.id)return;
    const {sx,sy,moved}=grip;letGo();
    if(!moved)onZoom([sx,sy]);
  },{signal});
  for(const event of ['pointercancel','lostpointercapture'])root.addEventListener(event,letGo,{signal});
  root.addEventListener('scroll',schedule,{passive:true,signal});
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(dimensions):null;
  observer?.observe(root);
  window.addEventListener('resize',dimensions,{signal});
  signal.addEventListener('abort',()=>{
    if(raf) cancelAnimationFrame(raf);
    observer?.disconnect();
    canvas.width=canvas.height=1;
    state=null;
  },{once:true});
  return {
    get enlarged(){return geometry?.enlarged??false;},
    show(next,position='reset') {
      letGo();
      if(Array.isArray(position))scrollPending=position;
      else if(position==='center'&&geometry) {
        scrollPending=[
          (root.scrollLeft+root.clientWidth/2-geometry.x)/geometry.w,
          (root.scrollTop+root.clientHeight/2-geometry.y)/geometry.h
        ];
      } else if(position==='reset') scrollPending=[null,null];
      state=next;
      root.classList.toggle('dlv-can-page',canPage());
      dimensions();
    }
  };
}

/** Preflight the exact set a user can send. Never substitute a ZIP for
 * photos, never silently send every page under a single-page label. */
export function prepareShare(result,platform=globalThis.navigator) {
  if (!result||typeof File!=='function'||typeof platform?.share!=='function'||typeof platform.canShare!=='function') return null;
  try {
    const items=result.pictures.length?result.pictures:[result.file];
    const files=items.map(({blob,name})=>new File([blob],name,{type:blob.type}));
    const supports=files=>{
      try { return platform.canShare({files}); }
      catch { return false; }
    };
    if(supports(files)) {
      const choice={files,label:files.length>1?'分享 '+files.length+' 张':'分享'};
      return ()=>choice;
    }
    if(files.length<2) return null;
    // Some phones allow one picture but not an entire set. The preflight
    // follows the actual page, not the first picture or a stale file name.
    const choices=new Map();
    return index=>{
      if(!files[index]) return null;
      if(!choices.has(index)) {
        const current=[files[index]];
        choices.set(index,supports(current)?{files:current,label:'分享本张',currentOnly:true}:null);
      }
      return choices.get(index);
    };
  } catch { return null; }
}
function canCopy() {
  return !!(navigator.clipboard?.write && typeof ClipboardItem!=='undefined' &&
    (!ClipboardItem.supports||ClipboardItem.supports('image/png')));
}
const modes=[
  ['long','image','长图'],['slices','slice','分张'],['pdf','file','PDF']
];
const radio=(group,value,label,checked,icon='')=>`<label class="dlv-option">
  <input type="radio" name="dlv-${group}" value="${value}" ${checked?'checked':''}>
  <span>${icon}${label}</span></label>`;

function markup(icon) {
  return `
    <div class="dlv-grid">
      <section class="dlv-visual" aria-label="导出预览">
        <div class="dlv-viewport" tabindex="0" role="region" aria-label="成片预览，可滚动查看">
          <div class="dlv-paper-stage"><div class="dlv-paper"><canvas aria-label="成片预览"></canvas><span class="dlv-marker" aria-hidden="true" hidden></span></div></div>
          <span class="dlv-cut-line" hidden aria-hidden="true"></span>
        </div>
        <div class="dlv-nav">
          <div class="dlv-index">
            <button class="btn icon-btn small dlv-prev" type="button" aria-label="上一页">${icon('left',17)}</button>
            <span class="dlv-page" aria-live="polite" tabindex="-1"></span>
            <button class="btn icon-btn small dlv-next" type="button" aria-label="下一页">${icon('right',17)}</button>
          </div>
          <div class="dlv-preview-actions">
            <button class="btn small ghost dlv-review-mask" hidden type="button" aria-label="调整这处遮挡" title="返回画布，定位当前遮挡">调整<span>这处</span></button>
            <button class="btn small ghost dlv-zoom" type="button">${icon('zoom-in',17)}放大</button>
          </div>
        </div>
      </section>
      <section class="dlv-settings" aria-label="导出与检查">
        <div class="dlv-fields">
          <div class="dlv-format-wrap" id="dlv-format">
          <fieldset><legend>导出格式</legend>
            <div class="dlv-tabs">${modes.map(([v,i,s])=>radio('mode',v,s,v==='long',icon(i,17))).join('')}</div>
          </fieldset>
          </div>
          <div class="dlv-quick">
          <div class="dlv-overview">
            <strong class="dlv-kind"></strong>
            <span class="dlv-dims"></span>
            <span class="dlv-description"></span>
          </div>
          <div class="dlv-checks">
          <div class="dlv-risk-line" hidden>${icon('warning',16)}<div>
            <span class="dlv-risk-text"></span>
            <button type="button" class="dlv-link dlv-risks">检查分页</button>
          </div></div>
          <div class="dlv-warning" hidden>${icon('warning',17)}<div><span class="dlv-issue"></span>
            <button type="button" class="dlv-link dlv-review" hidden>检查接缝</button>
          </div></div>
          <div class="dlv-privacy">
            <button type="button" class="btn small dlv-screen" aria-haspopup="dialog">${icon('eye',16)}<span>逐屏检查</span></button>
            <span class="dlv-privacy-text"></span>
          </div>
          <div class="dlv-words-note" hidden>
            <button type="button" class="btn small dlv-open-words" aria-haspopup="dialog">${icon('edit',16)}检查导出文字</button>
            <span class="dlv-words-text"></span>
          </div>
          </div>
          </div>
          <div class="dlv-options" id="dlv-options" hidden>

          <fieldset class="dlv-ratio" hidden><legend>分张比例</legend>
            <div class="dlv-tabs">${['portrait','story','square'].map(v=>radio('ratio',v,formats[v].label,v==='portrait')).join('')}</div>
            <label class="dlv-by-group" hidden><input type="checkbox" class="dlv-grouping"><span>按摘录分张</span><small></small></label>
          </fieldset>
          <fieldset><legend>输出尺寸</legend>
            <div class="dlv-tabs">${radio('size','full','原尺寸',true)}${radio('size','half','50% 尺寸',false)}</div>
          </fieldset>
          <label class="dlv-design" hidden><input type="checkbox" class="dlv-apply-design"><span class="dlv-design-name"></span><small class="dlv-sign"></small></label>
          <div class="dlv-cover-switch" hidden>
            <strong class="dlv-cover-title">独立封面</strong>
            <button type="button" class="dlv-link dlv-cover-review" aria-haspopup="dialog" hidden>预览封面</button>
            <button type="button" class="dlv-link dlv-cover-edit" hidden>制作封面</button>
          </div>
          <div class="dlv-basename">
            <label for="dlv-stem">文件名</label>
            <div class="dlv-input"><input type="text" id="dlv-stem" value="Scrollink" maxlength="48" autocomplete="off" spellcheck="false"><span class="dlv-ext">.png</span></div>
          </div>
          <div class="dlv-summary">
            <span class="dlv-detail"></span>
            <button type="button" class="dlv-link dlv-tune" hidden>${icon('edit',15)}调整断点</button>
          </div>
          <div class="dlv-extras">
            <button type="button" class="dlv-link dlv-inspect" hidden>查看遮挡</button>
            <button type="button" class="dlv-link dlv-atlas" aria-haspopup="dialog" hidden>整组预览</button>
            <button type="button" class="dlv-link dlv-copy" hidden><span>复制图片</span></button>
            <button type="button" class="dlv-link dlv-package" aria-haspopup="dialog">多规格打包</button>
          </div>
          </div>
        </div>
        <section class="dlv-adjust" aria-label="手动调整断点" hidden>
          <div>
            <h3 class="dlv-cut-title"></h3>
            <p>拖动画面或滑块，将分页线移到段落之间。</p>
          </div>
          <div class="dlv-tuner">
            <label for="dlv-cut-value">断点位置 <output for="dlv-cut-value" class="dlv-row"></output></label>
            <div class="dlv-range">
              <button type="button" class="btn icon-btn dlv-before" aria-label="向上移动 1 像素">${icon('minus',16)}</button>
              <input type="range" id="dlv-cut-value" step="1" aria-label="断点纵坐标">
              <button type="button" class="btn icon-btn dlv-after" aria-label="向下移动 1 像素">${icon('plus',16)}</button>
            </div>
            <button type="button" class="dlv-link dlv-reset">${icon('reset',15)}恢复自动分页</button>
          </div>
          <div class="dlv-cut-guide"></div>
        </section>
        <div class="dlv-feedback" role="alert" hidden></div>
      </section>
    </div>`;
}
function footerMarkup(icon) {
  return `
    <div class="dlv-bottom">
      <div class="dlv-stage-note">
        <span class="dlv-note" role="status"></span>
        <progress class="dlv-progress" max="1" value="0" aria-label="生成进度" hidden></progress>
      </div>
      <div class="dlv-buttons">
        <a class="btn dlv-current" hidden download target="_blank" rel="noopener"></a>
        <button type="button" class="btn dlv-share" hidden>${icon('share',17)}<span>分享</span></button>
        <button type="button" class="btn dlv-stop" hidden>取消生成</button>
        <button type="button" class="btn primary dlv-create" aria-busy="true" disabled>正在准备…</button>
        <a class="btn primary dlv-save" hidden download target="_blank" rel="noopener"></a>
        <button type="button" class="btn primary dlv-done" hidden>完成微调</button>
        <button type="button" class="btn primary dlv-back" hidden>返回预览</button>
      </div>
    </div>`;
}

/** Export controls do not modify editorial state or persist any image data. */
export function openExport({layout,sourceLayout,sample,frameCount,excerpt,excerptInfo,masks=[],markRects=[],paint,ui,onReviewSeam,onReviewMask,onReviewDesign,onReviewRow,initialReviewState,onReviewState,needsRecheck=false,design:rawDesign,initialFormat}) {
  if(scopeId()==='locked')return;
  if (!layout?.width||!layout?.height||typeof paint!=='function') {
    ui.toast('请先添加图片。','error');
    return;
  }
  const {dialog,body,footer,header,close,signal}=ui.dialog({
    title:'导出',width:1190,className:'dlv-dialog'
  });
  // Returning from the cover editor keeps only delivery preferences; never
  // cache old thumbnail pixels, source frames or a hand-adjusted cut list.
  const origin=sourceLayout||layout,epoch=scopeEpoch();
  const pending=corrections.get(origin);
  const activeDraft=bindDraftScope({signal,close});
  const delivery=initialFormat&&typeof initialFormat==='object'?initialFormat:null;
  if(delivery)initialFormat=delivery.format;
  if(!initialFormat&&pending?.epoch!==epoch)initialFormat=recalledDesignFormat(rawDesign);
  const spans=groupableSpans(excerptInfo,layout.height);
  const defaultGrouped=defaultGroups(excerpt,spans,layout.width);
  if(!initialFormat&&pending?.epoch!==epoch&&defaultGrouped)initialFormat='portrait';
  const firstPreset=['portrait','square','story'].includes(initialFormat)?initialFormat:null;
  const resume=firstPreset||initialFormat==='a4'||initialFormat==='long'?
    {mode:firstPreset?'slices':initialFormat==='a4'?'pdf':'long',ratio:firstPreset||'portrait',name:safeStem(delivery?.name),
      reduced:delivery?.reduced===true,excluded:delivery?.excluded,grouped:delivery?.grouped,
      index:Number.isSafeInteger(delivery?.index)&&delivery.index>=0?delivery.index:0}:pending?.epoch===epoch?pending:null;
  const original=normalizeDesign(rawDesign);
  let excluded=excludedLabels(resume?.excluded);
  let {design,lockedFrame,skipCover}=preparePublication(original,layout,excluded);
  // A counter alone is insufficient: the complete receipt must be tied to
  // this exact flattened painter and geometry, never cached by size alone.
  let reviewState=reviewReceipt({layout,paint},initialReviewState);
  corrections.delete(origin);
  const {width,height}=layout;
  const icon=ui.icon;
  body.innerHTML=markup(icon);
  footer.innerHTML=footerMarkup(icon);
  const config=document.createElement('button');
  config.type='button';config.className='btn small dlv-config';
  config.setAttribute('aria-controls','dlv-options dlv-format');
  config.setAttribute('aria-expanded','false');
  config.innerHTML='<span></span>'+icon('settings',16);
  header.insertBefore(config,header.lastElementChild);
  const at=sel=>dialog.querySelector(sel);
  const $=key=>at('.dlv-'+key);
  const listen=(el,event,cb)=>el.addEventListener(event,cb,{signal});
  const click=(name,cb)=>listen($(name),'click',cb);
  const issues=layout.seams?.filter(seam=>seam.warning)||[];
  const sizes=new Map(),packState={};
  let mode=resume?.mode??'long',ratio=resume?.ratio??'portrait',reduced=resume?.reduced??false;
  let plan=null,pages=[],index=0,tuning=0,zoom=false;
  let stops=[],inspected=-1;
  let result=null,shareFor=null,task=null,timer=null,profiling=null,revision=0;
  let slow=false,slowTimer=null;
  let building=false,planning=false,renameCache=null,configuring=false;
  const urls=new Map(),usedURLs=new Set();
  const ext=()=>mode==='pdf'?'pdf':mode==='slices'&&pages.length>1?'zip':'png';
  const format=()=>mode==='pdf'?'a4':ratio;
  const split=()=>mode!=='long'&&pages.length>1;
  const options=()=>({mode,format:format(),reduced});
  let styled=!!design&&resume?.styled!==false;
  let grouped=!!spans&&(resume?.grouped??defaultGrouped);
  const byGroup=key=>key!=='a4'&&grouped&&spans;
  const cacheKey=(key=format())=>key+(styled?':designed':'')+(byGroup(key)?':groups':'');
  if(spans){
    $('by-group').hidden=false;
    $('grouping').checked=grouped;
    $('by-group').querySelector('small').textContent=spans.length+' 段，过长的段落会续页';
    listen($('grouping'),'change',()=>{grouped=$('grouping').checked;refresh();});
  }
  function tuneIndex(){
    if(!split())return 0;
    const cuts=tunableCuts(plan);
    return cuts.includes(index+1)?index+1:cuts.includes(index)?index:0;
  }
  if(design){
    $('design').hidden=false;
    $('apply-design').checked=styled;
    $('design-name').textContent='使用「'+themes.find(t=>t.key===design.theme).name+'」套版';
    listen($('apply-design'),'change',()=>{styled=$('apply-design').checked;refresh(index);});
  }
  const pageAt=()=>pages[index];
  function showConfig(show,focus=true) {
    configuring=show;
    dialog.classList.toggle('dlv-configuring',show);
    config.setAttribute('aria-expanded',String(show));
    config.setAttribute('aria-label',show?'收起导出设置':'导出设置');
    $('options').hidden=!show;
    $('quick').hidden=show;
    $('back').hidden=!show;
    $('settings').scrollTop=0;
    refreshConfigLabel();
    if(focus)config.focus({preventScroll:true});
    if(!show&&pages.length)display('keep');
  }
  const condensed=matchMedia('(max-width:665px) and (min-height:540px),(max-width:560px)');
  listen(window,'resize',refreshConfigLabel);
  function refreshConfigLabel(){
    const formatName=mode==='long'?'长图':mode==='pdf'?'PDF':'分张';
    const visibleLabel=configuring?'收起设置':condensed.matches?formatName+' · 换格式':'更多设置';
    config.querySelector('span').textContent=visibleLabel;
    config.setAttribute('aria-label',visibleLabel+(configuring?'':'，导出设置'));
    config.title=configuring?'收起导出设置':'导出设置：长图、分张或 PDF';
    $('kind').textContent=mode==='slices'?(grouped?'按摘录分张':'连续分张'):mode==='long'?'长图':'A4 文档';
  }
  config.setAttribute('aria-label','导出设置');
  listen(config,'click',()=>showConfig(!configuring));
  click('back',()=>showConfig(false));
  listen(dialog,'keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.key!=='Escape'||!configuring)return;
    e.preventDefault();showConfig(false);
  });
  const stem=at('#dlv-stem'),slider=at('#dlv-cut-value'),viewport=$('viewport');
  if(resume) {
    stem.value=resume.name;
    for (const [group,value] of [['mode',mode],['ratio',ratio],['size',reduced?'half':'full']]) {
      for(const input of list(body,'input[name="dlv-'+group+'"]')) input.checked=input.value===value;
    }
  }
  const manualBreaks=()=>Array.from(sizes.values()).some(({auto,active})=>
    active!==auto&&active.cuts.some((y,i)=>y!==auto.cuts[i]));
  function message(text) {
    $('feedback').hidden=!text;
    $('feedback').textContent=text||'';
  }
  function release() {
    for(const url of urls.values()) {
      if (usedURLs.has(url)) setTimeout(()=>URL.revokeObjectURL(url),60000);
      else URL.revokeObjectURL(url);
    }
    urls.clear();usedURLs.clear();
    for(const el of [$('current'),$('save')]) el.removeAttribute('href');
    result=null;shareFor=null;
  }
  function link(el,item) {
    if(!urls.has(item.blob)) urls.set(item.blob,URL.createObjectURL(item.blob));
    el.href=urls.get(item.blob);
    el.download=item.name;el.title=item.name;
  }
  let preview;
  function zoomProof(position='center'){
    const fromMask=inspected>=0;
    inspected=-1;
    zoom=fromMask?null:!preview.enlarged;
    display(fromMask?'reset':position);
  }
  function syncZoom(enlarged){
    const button=$('zoom');
    if(button.dataset.level===String(enlarged))return;
    button.dataset.level=String(enlarged);
    button.innerHTML=enlarged?icon('zoom-out',17)+'全图':icon('zoom-in',17)+'放大';
    button.removeAttribute('aria-label');
    // The label describes the next action, not a persistent pressed state.
    button.removeAttribute('aria-pressed');
  }
  try { preview=createProof($('viewport'),{layout,paint,signal,onError:err=>message(textError(err)),onStep:navigate,onZoom:zoomProof,onScale:syncZoom}); }
  catch(err) { close();ui.toast(textError(err),'error');return; }

  function cancel(keepPixels=false) {
    // Revising a filename reuses the rendered bytes, including very large
    // outputs that were explicitly generated by the user. Drop the old ZIP
    // wrapper but keep its PNGs. A visual edit invalidates all cached bytes.
    if(keepPixels===true) {
      if(result) renameCache=result.pictures.length>1?{pictures:result.pictures}:result;
    } else renameCache=null;
    revision++;
    clearTimeout(timer);
    timer=null;
    task?.abort();
    clearTimeout(slowTimer);slowTimer=null;slow=false;
    task=null;
    building=false;planning=false;
    release();
  }
  signal.addEventListener('abort',cancel,{once:true});
  for(const el of [$('current'),$('save')]) listen(el,'click',()=>{if(el.href)usedURLs.add(el.href);});

  function fileSuffix() {
    const field=$('ext');
    field.textContent='.'+ext();
    field.hidden=stem.value.trim().toLowerCase().endsWith(field.textContent);
  }
  function reviewSummary() {
    const label=reviewState?.complete?'正文已检查 · 重看':reviewState?.checked?
      '继续检查 '+reviewState.checked+' / '+reviewState.total:'逐屏检查';
    $('screen').querySelector('span').textContent=label;
    $('screen').classList.toggle('dlv-reviewed',!!reviewState?.complete);
    const note=publicationLabelNote(styled?original:null,stem.value,excluded,skipCover);
    $('words-note').hidden=!note;
    $('words-text').textContent=note;
  }
  function summary() {
    refreshConfigLabel();
    config.hidden=!!tuning||inspected>=0;
    dialog.classList.toggle('dlv-tuning',!!tuning);
    dialog.classList.toggle('dlv-inspecting',inspected>=0);
    $('ratio').hidden=mode!=='slices';
    reviewSummary();
    const hasCover=styled&&!!design?.cover;
    $('cover-switch').hidden=!hasCover&&!onReviewDesign;
    $('cover-title').textContent=hasCover?'封面 · 发布包另附':skipCover&&styled?'已隐藏引语封面':design?.cover?'未使用封面':'独立封面';
    $('cover-review').hidden=!hasCover;
    $('cover-edit').hidden=!onReviewDesign||hasCover;
    $('cover-edit').textContent=skipCover&&styled?'恢复标题':design?.cover?'编辑封面':'制作封面';
    $('atlas').hidden=!split()||tuning>0||inspected>=0;
    const concerns=pageChecks(pages,plan);
    $('risk-line').hidden=!concerns.length||inspected>=0;
    $('risk-text').textContent=concerns.length+' 处分页线靠近正文。';
    $('sign').textContent=styled&&design?.byline?'含署名':styled&&original?.byline?'本次不含署名':'';
    fileSuffix();
    $('tune').hidden=!tuneIndex()||tuning>0;
    $('warning').hidden=!issues.length;
    $('issue').textContent=issues.length?issues.length+' 处接缝待检查。':'';
    $('review').hidden=!issues.length||!onReviewSeam;
    $('inspect').hidden=!masks.length||!pages.length||inspected>=0;
    $('inspect').textContent=masks.length>1?'逐处查看':'查看遮挡';
    $('privacy').classList.toggle('dlv-recheck',(needsRecheck||!masks.length)&&inspected<0);
    $('privacy').classList.toggle('dlv-in-mask',inspected>=0);
    const location=split()?'第 '+(index+1)+(mode==='pdf'?' 页':' 张')+'，':'';
    $('privacy-text').textContent=inspected>=0?location+'橙框标记当前遮挡。'+
      (onReviewMask&&manualBreaks()?'调整后将重新分页。':''):
      needsRecheck?(masks.length?'画面已更新 · 复查 '+masks.length+' 处遮挡':'画面已更新 · 未设置遮挡'):
      exportCheck(sample,frameCount,masks.length);
    if(!pages.length) {
      $('dims').textContent=planning?'正在计算分页…':'预览未生成';
      $('description').textContent='';
      $('detail').textContent='';
      return;
    }
    const p=outputPage(pages[0],options());
    const res=number(p.pixelWidth)+' × '+number(p.pixelHeight)+' px';
    let desc='',longHint='';
    if(mode==='long') {
      $('dims').textContent='PNG · '+res;
      longHint=p.pixelHeight>16384?'相册可能无法打开超长图。可改用分张或 PDF。':'';
      desc=longHint||(reduced?'宽高各为原尺寸的 50%。':'');
    } else if(mode==='slices') {
      $('dims').textContent=pages.length+' 张 PNG · '+res;
      desc=plan?.groups?'段间样式用于长图和 PDF。'+(pages.length>spans.length?'长段已续页。':''):
        pages.length>1?'':'留白适配画幅，正文保持完整。';
    } else {
      $('dims').textContent=pages.length+' 页 · A4 纵向 · 图像宽 '+number(p.pixelWidth)+' px';
      desc='A4 纵向，适合打印。';
    }
    if (outputBudget(pages,options()).pixels>24000000) desc=[desc,'大文件建议使用 50% 尺寸。'].filter(Boolean).join(' ');
    $('detail').textContent=desc;
    $('description').textContent=mode==='long'?longHint:mode==='pdf'?'图片型 PDF，按页预览。':
      plan?.groups?spans.length+' 段摘录，'+(pages.length>spans.length?'长段已续页。':'每段一张。'):
      pages.length>1?'可下载本张或全部 ZIP。':'';
    if(split()) {
      $('tune').innerHTML=icon('edit',15)+(tuneIndex()===index?'调整上方断点':'调整下方断点');
    }
  }

  function buttons(note) {
    const ready=!!result&&!tuning;
    const current=ready&&result.pictures[index];
    const share=ready&&shareFor?.(index);
    const unit=ext().toUpperCase();
    const queued=timer!==null;
    const busy=queued||building||planning;
    $('package').disabled=planning||!pages.length;
    $('note').textContent=note??(tuning?'拖动调整分页':
      ready?bytes(result.file.blob.size)+(share?.currentOnly?' · 分享本张':' · 已生成'):
      planning?'正在分析画面…':building?'正在生成…':queued?'正在准备文件…':'');
    const stoppable=building&&slow;
    $('progress').hidden=!stoppable;
    $('stop').hidden=!stoppable;
    $('create').hidden=ready||!!tuning||stoppable;
    $('create').disabled=busy||!pages.length;
    $('create').setAttribute('aria-busy',String(busy));
    $('create').textContent=busy?'正在准备…':'生成 '+unit;
    $('save').hidden=!ready;
    $('copy').hidden=!(current&&canCopy());
    $('share').hidden=!share;
    if(share) $('share').querySelector('span').textContent=share.label;
    $('current').hidden=!(current&&result.pictures.length>1);
    $('done').hidden=!tuning;
    if(ready) {
      link($('save'),result.file);
      $('save').innerHTML=icon('download',17)+(unit==='ZIP'?'下载全部 ZIP':'下载 '+unit);
      $('save').setAttribute('aria-label',unit==='ZIP'?'下载 ZIP，全部 '+pages.length+' 张':'下载 '+unit);
      if(current) {
        const multiple=result.pictures.length>1;
        $('copy').querySelector('span').textContent=multiple?'复制本张':'复制图片';
        if(multiple) {
          link($('current'),current);
          $('current').textContent='下载本张';
        }
      }
    }
  }
  function display(pos='reset') {
    const has=pages.length>0;
    const mark=stops[inspected];
    $('paper').hidden=!has;
    $('nav').hidden=!has;
    $('fields').hidden=!!tuning;
    $('adjust').hidden=!tuning;
    $('cut-line').hidden=!tuning;
    $('zoom').hidden=!!tuning;
    $('review-mask').hidden=mark?.id==null||!onReviewMask;
    $('preview-actions').hidden=!!tuning;
    $('nav').classList.toggle('dlv-inspecting',!!mark);
    $('prev').hidden=$('next').hidden=mark?stops.length<2:!split();
    $('prev').setAttribute('aria-label',mark?'上一处遮挡':tuning?'上一个断点':'上一页');
    $('next').setAttribute('aria-label',mark?'下一处遮挡':tuning?'下一个断点':'下一页');
    viewport.setAttribute('aria-label',tuning?'拖动画面调整断点，方向键微调':'成片预览，可滚动查看');
    const adjustable=tuning?tunableCuts(plan):[];
    $('prev').disabled=mark?inspected===0:tuning?tuning===adjustable[0]:index===0;
    $('next').disabled=mark?inspected===stops.length-1:tuning?tuning===adjustable.at(-1):index>=pages.length-1;
    $('page').textContent=!has?'':mark?(stops.length>masks.length?'片段 ':'遮挡 ')+(inspected+1)+' / '+stops.length:
      tuning?'断点 '+(adjustable.indexOf(tuning)+1)+' / '+adjustable.length:
      mode==='long'?'长图预览':(pageAt()?.group?'第 '+(pageAt().group.index+1)+' 段 · ':'')+
        (index+1)+' / '+pages.length+(mode==='slices'?' 张':' 页');
    if(mark) {
      delete $('zoom').dataset.level;
      $('zoom').innerHTML='返回<span>预览</span>';
      $('zoom').setAttribute('aria-label','返回预览');
      $('zoom').removeAttribute('aria-pressed');
    }
    if(tuning) {
      const cut=plan.cuts[tuning];
      const bounds=cutRange(plan,tuning);
      $('cut-title').textContent=mode==='pdf'?'第 '+tuning+'、'+(tuning+1)+' 页之间':'第 '+tuning+'、'+(tuning+1)+' 张之间';
      slider.min=String(bounds.min);slider.max=String(bounds.max);slider.value=String(cut);
      slider.setAttribute('aria-valuetext','第 '+number(cut)+' 像素');
      $('row').textContent=number(cut)+' px';
      $('before').disabled=cut<=bounds.min;$('after').disabled=cut>=bounds.max;
      const blocked=plan.costsAt(cut)>0.24;
      $('cut-guide').textContent=blocked?'红线可能穿过文字或图片，请确认位置。':
        matchMedia('(pointer: coarse)').matches?'轻触减号或加号，可逐像素调整。':'上下方向键可微调 1 像素，按住 Shift 可调 10 像素。';
      $('cut-guide').classList.toggle('dlv-crosses',blocked);
    }
    if(has) preview.show({mode,page:pageAt(),pages,zoom,mark,cut:tuning?plan.cuts[tuning]:null},pos);
    summary();buttons();
  }
  function setPages() {
    pages=publicationPages({width,height,format:format(),mode,plan,design:styled?design:null});
    index=clamp(index,0,pages.length-1);
  }
  async function generate(manual=false) {
    if(!pages.length||signal.aborted||tuning||building||planning||result) return;
    const focused=manual&&document.activeElement===$('create');
    clearTimeout(timer);timer=null;
    const current=++revision;
    task=new AbortController();
    const localSignal=task.signal;
    building=true;message('');
    // Never present a fleeting start or cancel action while an automatic
    // export is already en route. Large/manual jobs are still cancellable.
    slow=!outputBudget(pages,options()).automatic;
    if(!slow)slowTimer=setTimeout(()=>{
      if(!signal.aborted&&revision===current&&building){slow=true;buttons();}
    },350);
    $('progress').value=0;
    buttons();
    try {
      let data=renameCache||await buildOutput({
        width,paint,pages,...options(),name:safeStem(stem.value),signal:localSignal,
        onProgress:(p,page)=>{
          if (signal.aborted||revision!==current) return;
          $('progress').value=p;
          $('note').textContent=(mode==='slices'&&p>0.92&&pages.length>1?'正在打包':
            '正在生成'+(pages.length>1?' '+page+' / '+pages.length:''))+' · '+Math.round(p*100)+'%';
        }
      });
      while(!localSignal.aborted&&revision===current) {
        const latest=safeStem(stem.value);
        data=await retitleOutput(data,latest,{signal:localSignal,onProgress:p=>{
          if(revision!==current||signal.aborted) return;
          $('progress').value=p;
          $('note').textContent='正在更新压缩包 · '+Math.round(p*100)+'%';
        }});
        if(latest===safeStem(stem.value)) break;
      }
      checkAbort(localSignal);
      if(signal.aborted||revision!==current) return;
      renameCache=null;result=data;shareFor=prepareShare(result);
    } catch(err) {
      if (revision!==current||signal.aborted) return;
      if(err.name!=='AbortError') message(textError(err));
    } finally {
      if(revision===current&&!signal.aborted) {
        clearTimeout(slowTimer);slowTimer=null;slow=false;
        const wasStopping=document.activeElement===$('stop');
        building=false;task=null;buttons();
        if(!configuring&&(wasStopping||focused&&[document.body,$('create')].includes(document.activeElement)))
          (result?$('save'):$('create')).focus({preventScroll:true});
      }
    }
  }
  function queue(delay=220) {
    clearTimeout(timer);timer=null;
    if(!pages.length||tuning||(!renameCache&&!outputBudget(pages,options()).automatic)||signal.aborted||result) return;
    timer=setTimeout(generate,delay);
    buttons();
  }
  function scanSource(){
    if(!profiling)profiling=analyzeComposition({width,height,paint,signal}).catch(err=>{profiling=null;throw err;});
    return profiling;
  }
  function cachedPlan(key,pixels) {
    const id=cacheKey(key);
    if(!sizes.has(id)){
      // Keep the established page order and any hand-tuned cuts when
      // an attribution is suppressed. Only the mat and poster reflow.
      const auto=groupPlan({width:planningWidth(width,key,styled?original:null),sourceWidth:width,spans:byGroup(key),height,...pixels,format:key,
        masks:markRects.length?[...masks,...markRects]:masks});
      sizes.set(id,{auto,active:auto});
    }
    return sizes.get(id);
  }
  async function reviseDesign(){
    if(!onReviewDesign||signal.aborted)return;
    const warnings=[];
    if(excluded.length)warnings.push('排版编辑器和其中单独下载的封面会显示原文。点「应用并导出」可保留本次隐藏设置。');
    if(manualBreaks())warnings.push('修改排版会重新计算手动分页。');
    if(warnings.length&&ui.confirm&&!await ui.confirm({
      title:'编辑排版？',message:warnings.join(' '),ok:'继续设计',cancel:'留在导出'
    }))return;
    if(signal.aborted)return;
    const delivery={format:mode==='long'?'long':format(),name:safeStem(stem.value),reduced,grouped,index,excluded:[...excluded]};
    close();onReviewDesign('cover',delivery);
  }
  function reviewCover(){
    if(!styled||!design?.cover||signal.aborted)return;
    openCoverReview({ui,layout,paint,design,name:safeStem(stem.value),reduced,lockedFrame,
      onEdit:onReviewDesign?reviseDesign:undefined});
  }
  click('cover-edit',()=>skipCover&&styled?checkWords():reviseDesign());
  click('cover-review',reviewCover);
  click('atlas',()=>{
    openPageAtlas({ui,pages,mode,paint,plan,index,fileSize:outputPage(pages[0],options()),onJump:i=>{
      if(configuring)showConfig(false,false);
      index=i;zoom=false;inspected=-1;display('reset');body.scrollTop=0;
      viewport.focus({preventScroll:true});
    }});
  });
  click('risks',()=>{
    const hot=pageChecks(pages,plan);
    if(!hot.length||!split())return;
    index=hot.find(k=>k>=index)??hot[0];
    $('tune').click();
  });
  click('package',()=>{
    if(planning||tuning||!pages.length)return;
    const current=mode==='long'?'long':format();
    const name=safeStem(stem.value);
    // Pause automatic single-format production while the package is open.
    // A completed file can be reused when the size and layout both match.
    clearTimeout(timer);timer=null;
    if(building){cancel();buttons();}
    const reuse=result?{key:current,name,reduced,output:result}:null;
    const themeName=styled?themes.find(t=>t.key===design.theme).name:null;
    const hasCover=styled&&!!design.cover;
    const selectedState=packState[hasCover]??={};
    openPackage({ui,width,paint,name,state:selectedState,hasCover,current,initialReduced:reduced,parentSignal:signal,
      risk:needsRecheck||issues.length>0,masks:masks.length,themeName,hasByline:styled&&!!design.byline,reuse,
      collect:async child=>{
        const pixels=await scanSource();
        checkAbort(child);checkAbort(signal);
        return packageLayouts({width,height,design:styled?design:null,lockedFrame,planFor:key=>cachedPlan(key,pixels)});
      },
      onReturn:(key,half)=>{
        if(signal.aborted)return;
        const cover=key==='cover';
        if(cover)key=null;
        const changed=half!==reduced;
        reduced=half;
        if(key){
          mode=key==='a4'?'pdf':key==='long'?'long':'slices';
          if(mode==='slices')ratio=key;
        }
        if(key&&configuring)showConfig(false,false);
        if(changed||key){
          for(const [group,value] of [['mode',mode],['ratio',ratio],['size',reduced?'half':'full']]){
            for(const input of list(body,'input[name="dlv-'+group+'"]'))input.checked=input.value===value;
          }
          refresh();
          if(key){body.scrollTop=0;viewport.focus({preventScroll:true});}
        }else queue();
        if(cover)reviewCover();
      }
    });
  });
  let pendingPage=null;
  async function refresh(startIndex=0) {
    // If several format changes share a pending analysis, keep the last
    // visible proof through all of them; stale completions cannot overwrite it.
    if(pages.length)pendingPage=pageAt();
    cancel();message('');tuning=0;pages=[];plan=null;index=startIndex;zoom=null;
    inspected=-1;stops=[];
    const current=revision;
    try {
      if(mode!=='long') {
        planning=true;display();
        const pixels=await scanSource();
        if(signal.aborted||current!==revision) return;
        plan=cachedPlan(format(),pixels).active;
        planning=false;
      }
      setPages();
      index=excerptPageIndex(pages,pendingPage,index);
      pendingPage=null;
      display();queue();
    } catch(err) {
      if(signal.aborted||current!==revision) return;
      planning=false;pages=[];display();
      if(err.name!=='AbortError') message(textError(err));
    }
  }
  function navigate(step) {
    if(!pages.length) return;
    const active=document.activeElement;
    if(inspected>=0) {
      inspected=clamp(inspected+step,0,stops.length-1);
      index=stops[inspected].index;
    } else if(tuning) {
      const adjustable=tunableCuts(plan);
      tuning=adjustable[clamp(adjustable.indexOf(tuning)+step,0,adjustable.length-1)];
    }
    else index=clamp(index+step,0,pages.length-1);
    display();
    // Disabling a focused button otherwise drops keyboard users onto the
    // document. A neutral count also absorbs a held Enter without exiting.
    if((active===$('prev')||active===$('next'))&&active.disabled)
      $('page').focus({preventScroll:true});
  }
  function changeCut(y) {
    if(!tuning) return;
    const updated=adjustCut(plan,tuning,y);
    if(updated.cuts[tuning]===plan.cuts[tuning]) return;
    const active=document.activeElement;
    plan=updated;
    sizes.get(cacheKey()).active=plan;
    setPages();display();
    if((active===$('before')||active===$('after'))&&active.disabled)
      slider.focus({preventScroll:true});
  }
  for(const el of list(body,'input[name="dlv-mode"]')) listen(el,'change',()=>{mode=el.value;refresh();});
  for(const el of list(body,'input[name="dlv-ratio"]')) listen(el,'change',()=>{ratio=el.value;refresh(pageAt()?.group?index:0);});
  for(const el of list(body,'input[name="dlv-size"]')) listen(el,'change',()=>{
    reduced=el.value==='half';
    if (planning) return;
    cancel();message('');display('keep');queue();
  });
  listen(stem,'input',()=>{
    fileSuffix();reviewSummary();
    if(planning||building) return;
    cancel(true);message('');buttons();queue(renameCache&&mode!=='slices'?0:250);
  });
  listen(stem,'blur',()=>{ stem.value=safeStem(stem.value);fileSuffix();reviewSummary(); });
  listen(stem,'keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();stem.blur();generate();}});
  click('review',()=>{
    if(issues.length&&onReviewSeam) { close();onReviewSeam(issues[0].index); }
  });
  function editDrawing(callback,value) {
    if(!callback||!activeDraft())return;
    const resetCuts=manualBreaks();
    const form={mode,ratio,reduced,index,styled,grouped,epoch:scopeEpoch(),name:safeStem(stem.value),excluded:[...excluded]};
    if(close()===false) return;
    corrections.set(origin,form);
    callback(value);
    if(resetCuts) ui.toast('已记住导出设置。手动断点将按新画面重新计算。');
  }
  click('review-mask',()=>{
    const id=stops[inspected]?.id;
    if(id!=null)editDrawing(onReviewMask,id);
  });
  click('screen',()=>{
    if(!activeDraft())return;
    openShareReview({ui,snapshot:{layout,paint,masks,markRects,excerptInfo},state:reviewState,
      checkExtras:Boolean(!($('words-note').hidden&&$('cover-review').hidden)),
      onProgress:next=>{
        if(!signal.aborted){reviewState=next;reviewSummary();onReviewState?.(next);}
      },
      onEdit:onReviewRow?row=>editDrawing(onReviewRow,row):undefined});
  });
  function checkWords(){
    if(!activeDraft())return;
    openLabelCheck({ui,original:styled?original:null,filename:stem.value,excluded,onApply:next=>{
      if(!activeDraft())return;
      const changed=next.name!==stem.value||String(next.excluded)!==String(excluded);
      if(!changed)return;
      stem.value=next.name;
      excluded=next.excluded;
      ({design,lockedFrame,skipCover}=preparePublication(original,layout,excluded));
      refresh(index);
      if($('words-note').hidden)config.focus({preventScroll:true});
    }});
  }
  click('open-words',checkWords);
  click('prev',()=>navigate(-1));
  click('next',()=>navigate(1));
  listen($('index'),'keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
    e.preventDefault();
    navigate(e.key==='ArrowLeft'?-1:1);
  });
  click('inspect',()=>{
    if(configuring)showConfig(false,false);
    stops=maskStops(pages,masks);
    if(!stops.length) return;
    inspected=0;zoom=true;index=stops[0].index;
    display();
    $('visual').scrollIntoView({block:'nearest'});
    $(stops.length>1?'next':'zoom').focus({preventScroll:true});
  });
  click('zoom',()=>zoomProof());
  click('tune',()=>{
    const cut=tuneIndex();
    if(!cut)return;
    if(configuring)showConfig(false,false);
    cancel();message('');zoom=false;inspected=-1;
    tuning=cut;
    display();
    // On short phone screens the entry point may be below the preview.
    // Don't inherit that scroll offset or the horizontal guide disappears.
    body.scrollTop=0;
    slider.focus({preventScroll:true});
  });
  // Keep the red guide fixed and move the image beneath it. The movement
  // is expressed in source pixels; a cancelled gesture restores its origin.
  let drag=null;
  function dragMove(e) {
    if (!drag||e.pointerId!==drag.id||drag.index!==tuning) return;
    changeCut(drag.start-(e.clientY-drag.anchor)*drag.pixelsPerPoint);
  }
  function finishDrag(e,rollback) {
    if (!drag||(e.pointerId!=null&&e.pointerId!==drag.id)) return;
    const last=drag;
    drag=null;
    viewport.classList.remove('dlv-dragging');
    if(viewport.hasPointerCapture?.(last.id)) viewport.releasePointerCapture(last.id);
    if(rollback&&last.index===tuning) changeCut(last.start);
  }
  listen(viewport,'pointerdown',e=>{
    if(!tuning||drag||!e.isPrimary||e.button!==0) return;
    e.preventDefault();
    viewport.focus({preventScroll:true});
    drag={id:e.pointerId,index:tuning,start:plan.cuts[tuning],anchor:e.clientY,
      pixelsPerPoint:width/Math.max(1,viewport.clientWidth)};
    viewport.classList.add('dlv-dragging');
    viewport.setPointerCapture(e.pointerId);
  });
  listen(viewport,'pointermove',dragMove);
  listen(viewport,'pointerup',e=>{dragMove(e);finishDrag(e,false);});
  for(const event of ['pointercancel','lostpointercapture']) listen(viewport,event,e=>finishDrag(e,true));
  listen(window,'blur',e=>finishDrag(e,true));
  for(const control of [slider,viewport]) listen(control,'keydown',e=>{
    if(!tuning||drag||e.ctrlKey||e.metaKey||e.altKey||!['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    changeCut(plan.cuts[tuning]+(e.key==='ArrowUp'?-1:1)*(e.shiftKey?10:1));
  });
  click('before',()=>changeCut(plan.cuts[tuning]-1));
  click('after',()=>changeCut(plan.cuts[tuning]+1));
  listen(slider,'input',()=>changeCut(Number(slider.value)));
  click('reset',()=>{
    const stored=sizes.get(cacheKey());
    plan=stored.active=stored.auto;
    setPages();display();
  });
  click('done',()=>{
    index=clamp(index,tuning-1,tuning);tuning=0;display();queue();
    config.focus({preventScroll:true});
  });
  click('create',()=>generate(true));
  click('stop',()=>{cancel();buttons('已取消生成。');(configuring?$('back'):$('create')).focus({preventScroll:true});});
  click('share',async()=>{
    const choice=result&&shareFor?.(index);
    if(!choice) return;
    try { await navigator.share({files:choice.files}); }
    catch(err) {
      if(!signal.aborted&&err.name!=='AbortError') ui.toast('此浏览器无法分享该文件，请先下载。','error');
    }
  });
  click('copy',async()=>{
    const file=result?.pictures[index];
    if(!file) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({'image/png':file.blob})]);
      if(!signal.aborted) ui.toast('图片已复制。','success');
    } catch {
      if(!signal.aborted) ui.toast('浏览器无法复制这张图片，请直接下载。','error');
    }
  });
  refresh(resume?.index??0);
  return {close,signal};
}
