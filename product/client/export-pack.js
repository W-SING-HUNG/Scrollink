import {coverSpec,coverLayout,buildCover} from './cover-download.js';
/* Multi-format production package. No inputs, project data or thumbnails
 * enter this ZIP: only already-composited final PNGs and the image PDF.
 * Keep the archive writer's ban on arbitrary paths. Only known folder names
 * are generated below, separately from the user's sanitised basename.
 */
import {checkAbort,zipFile} from './export-binary.js';
import {buildOutput,outputBudget,outputPage,safeStem} from './export-render.js';
import {publicationPages} from './export-series.js';

export const packSpecs=Object.freeze([
  {key:'long',label:'长图',folder:'01-long',mode:'long',format:'long'},
  {key:'portrait',label:'3:4 竖图',folder:'02-3x4',mode:'slices',format:'portrait'},
  {key:'square',label:'1:1 方图',folder:'03-1x1',mode:'slices',format:'square'},
  {key:'story',label:'9:16 全屏',folder:'04-9x16',mode:'slices',format:'story'},
  {key:'a4',label:'A4 文档',folder:'05-A4',mode:'pdf',format:'a4'}
].map(Object.freeze));

export function packageLayouts({width,height,design,planFor,lockedFrame}) {
  const cover=coverLayout({width,height,design});
  if(cover&&lockedFrame)cover.lockedFrame=lockedFrame;
  const variants=packSpecs.map(spec=>{
    const plan=spec.mode==='long'?null:planFor(spec.key);
    const {active,auto}=plan||{};
    if(spec.mode!=='long'&&!active)throw new Error('分页尚未完成，请稍后再试。');
    const cuts=active?.cuts;
    const manual=!!cuts&&cuts.some((v,i)=>v!==auto?.cuts[i]);
    const risks=cuts?.slice(1,-1).filter(y=>active.costsAt(y)>.24).length||0;
    const pages=publicationPages({width,height,design,plan:active,mode:spec.mode,format:spec.format});
    return {...spec,pages,manual,risks};
  });
  return cover?[cover,...variants]:variants;
}

export function packageBudget(layouts,{reduced=false,smallDevice=false,compressed=typeof CompressionStream==='function'}={}) {
  const limit=compressed?(smallDevice?48000000:120000000):32000000;
  let pixels=0,files=0,warnings=0;
  for(const entry of layouts){
    const {mode,format,pages}=entry;
    pixels+=outputBudget(pages,{mode,format,reduced}).pixels;
    files+=mode==='pdf'?1:pages.length;
    warnings+=entry.risks||0;
  }
  const error=!layouts.length?'请至少选择一种规格。':
    !Number.isSafeInteger(pixels)||pixels<=0?'没有可导出的画面。':
    pixels>limit?(reduced?'文件体积可能过大，请减少规格，分批导出。':'文件体积可能过大，请选择 50% 尺寸或减少规格。'):'';
  return {pixels,files,warnings,error};
}

/** Sequential rendering plus Blob-backed ZIP entries limits working memory.
 * reuse is scoped to the currently open export sheet, including manual cuts.
 */
export async function buildPackage({width,paint,layouts,reduced=false,smallDevice=false,
  name,signal,onProgress,reuse,reader}) {
  checkAbort(signal);
  const {pixels,error}=packageBudget(layouts,{reduced,smallDevice});
  if(error)throw new RangeError(error);
  const base=safeStem(name);
  const entries=[];
  let done=0,totalBytes=0;
  const emit=(p,label)=>onProgress?.(p,label);
  for(const layout of layouts){
    checkAbort(signal);
    const {key,mode,format,pages,folder,label}=layout;
    const opts={mode,format,reduced};
    const portion=outputBudget(pages,opts).pixels;
    emit(.94*done/pixels,label);
    const out=reuse?.key===key&&reuse.reduced===reduced&&reuse.name===base?reuse.output:
      mode==='cover'?await buildCover({layout:layout.layout,design:layout.design,lockedFrame:layout.lockedFrame,paint,reduced,name:base,signal,
        onProgress:p=>emit(.94*(done+portion*p)/pixels,label)}):
      await buildOutput({width,paint,pages,...opts,reader,name:base,signal,skipAlbumZip:true,
        onProgress:p=>emit(.94*(done+portion*p)/pixels,label)});
    checkAbort(signal);
    const files=mode==='pdf'?[out.file]:out.pictures;
    for(const f of files){
      totalBytes+=f.blob.size;
      if(totalBytes>(smallDevice?96:240)*1048576)throw new RangeError('压缩包较大，请减少规格或选择较小尺寸。');
      entries.push({folder,name:f.name,blob:f.blob});
    }
    done+=portion;
  }
  checkAbort(signal);
  const blob=await zipFile(entries,{signal,folders:true,onProgress:p=>emit(.94+p*.06,'整理文件夹')});
  checkAbort(signal);
  return {name:base+'-发布包.zip',blob,files:entries.length};
}

const compactSize=n=>n<1048576?Math.max(1,Math.ceil(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';
const messageFor=e=>/[\u3400-\u9fff]/.test(e?.message||'')?e.message:'打包未完成，请减少规格或选择 50% 尺寸。';
const statusLine=({themeName,hasByline,risk,masks})=>{
  const style=themeName?themeName+(hasByline?'，含署名':''):'原样排版';
  const status=masks?'正文已遮挡 '+masks+' 处':'正文未遮挡';
  return [style,status,...(risk?['接缝或遮挡待复核']:[])].join(' · ');
};

export function openPackage({ui,width,paint,name,collect,state,current,initialReduced,
  risk,masks,themeName,hasByline,hasCover,reuse,onReturn,parentSignal}) {
  const specs=hasCover?[coverSpec,...packSpecs]:packSpecs;
  const {body,footer,signal,close,dialog}=ui.dialog({
    title:'多规格打包',width:492,className:'dlv-bundle'
  });
  const smallDevice=matchMedia('(max-width: 680px)').matches||navigator.deviceMemory<=4;
  let selected=new Set(state.selected??[...(hasCover?['cover']:[]),'long','portrait','story',current]);
  let reduced=initialReduced,layouts=null,task=null,url='',used=false,review=null,ready=null;
  const $=name=>dialog.querySelector('.pk-'+name);
  const on=(el,event,fn)=>el.addEventListener(event,fn,{signal});
  const tap=(key,fn)=>on($(key),'click',fn);
  const listenParent=()=>close(true);
  parentSignal?.addEventListener('abort',listenParent,{once:true});
  body.innerHTML=`
    <p class="pk-context"></p>
    <div class="pk-head"><strong>选择规格</strong><button type="button" class="dlv-link pk-toggle">全选</button></div>
    <div class="pk-choices" role="group" aria-label="打包规格">
      ${specs.map(s=>`<div class="pk-row">
        <label><input aria-label="${s.label}" value="${s.key}" type="checkbox">
          <span class="pk-info"><strong>${s.label}</strong><small>正在分析…</small></span>
        </label>
        <button type="button" aria-label="预览${s.label}" class="dlv-link" data-review="${s.key}" disabled>预览</button>
      </div>`).join('')}
    </div>
    <div class="pk-size"><span>输出尺寸</span>
      <div class="dlv-tabs" role="radiogroup" aria-label="打包尺寸">
        <label class="dlv-option"><input type="radio" name="pk-size" value="full"><span>原尺寸</span></label>
        <label class="dlv-option"><input type="radio" name="pk-size" value="half"><span>50% 尺寸</span></label>
      </div>
    </div>
    <p class="pk-detail"></p>
    <p class="pk-alert" role="alert" hidden></p>`;
  footer.innerHTML=`
    <div class="pk-total"><span role="status" class="pk-summary"></span>
      <progress class="pk-progress" max="1" value="0" aria-label="打包进度" hidden></progress></div>
    <button type="button" class="btn pk-cancel" hidden>取消打包</button>
    <button type="button" class="btn primary pk-make" disabled>生成发布包</button>
    <a class="btn primary pk-save" hidden download target="_blank" rel="noopener">${ui.icon('download',16)}下载发布包</a>`;
  $('context').textContent=statusLine({themeName,hasByline,risk,masks});
  const rows=Array.from(body.querySelectorAll('.pk-row'));
  const radios=Array.from(body.querySelectorAll('input[type="radio"]'));
  const chosen=()=>layouts?.filter(l=>selected.has(l.key))||[];
  const say=message=>{$('alert').hidden=!message;$('alert').textContent=message||'';};
  function release(){
    const previous=url;
    if(previous){
      if(used)setTimeout(()=>URL.revokeObjectURL(previous),60000);
      else URL.revokeObjectURL(previous);
    }
    ready=null;url='';used=false;$('save').removeAttribute('href');
  }
  function render(){
    const picked=chosen(),busy=!!task;
    const summary=packageBudget(picked,{smallDevice,reduced});
    for(const [i,row] of rows.entries()){
      const check=row.querySelector('input');
      const key=specs[i].key,layout=layouts?.[i];
      check.disabled=busy;
      check.checked=selected.has(key);
      row.classList.toggle('pk-active',check.checked);
      row.querySelector('button').disabled=busy||!layout;
      if(!layout)continue;
      const {pages,mode,format,risks,manual}=layout;
      const p=outputPage(pages[0],{mode,format,reduced});
      const meta=mode==='pdf'?pages.length+' 页 PDF':(pages[0].group?pages[0].group.total+' 段 · ':'')+pages.length+' 张 · '+p.pixelWidth+' × '+p.pixelHeight;
      const detail=row.querySelector('small');
      detail.textContent=meta+(manual?' · 已微调':'')+(risks?' · 有断点需复查':'');
      detail.classList.toggle('pk-risk',!!risks&&check.checked);
    }
    for(const radio of radios){radio.checked=(radio.value==='half')===reduced;radio.disabled=busy;}
    $('toggle').disabled=busy;
    $('toggle').textContent=selected.size===specs.length?'清空':'全选';
    $('cancel').hidden=!busy;
    $('progress').hidden=!busy;
    $('make').hidden=busy||!!ready;
    $('make').disabled=!layouts||!!summary.error;
    $('save').hidden=!ready;
    $('detail').textContent=ready?'成片已按规格分文件夹。':
      '预览各规格的分页效果。打包时会保留手动断点。';
    $('summary').textContent=busy?'正在生成…':!layouts?'正在分析版面…':ready?
      ready.files+' 个文件 · '+compactSize(ready.blob.size):
      summary.error&&!picked.length?'未选择规格':picked.length+' 种规格 · '+summary.files+' 个文件';
    say(layouts?summary.error:'');
  }
  function change(){release();render();}
  const stop=()=>{
    task?.abort();task=null;
    if(!signal.aborted){render();$('summary').textContent='打包已取消';$('make').focus({preventScroll:true});}
  };
  signal.addEventListener('abort',()=>{
    task?.abort();task=null;release();
    parentSignal?.removeEventListener('abort',listenParent);
    state.selected=Array.from(selected);
    if(!parentSignal?.aborted)onReturn?.(review,reduced);
  },{once:true});
  for(const row of rows){
    const input=row.querySelector('input'),jump=row.querySelector('button');
    on(input,'change',()=>{
      if(input.checked)selected.add(input.value);else selected.delete(input.value);
      change();
    });
    on(jump,'click',()=>{review=jump.dataset.review;close();});
  }
  for(const radio of radios)on(radio,'change',()=>{if(radio.checked){reduced=radio.value==='half';change();}});
  tap('toggle',()=>{
    selected=new Set(selected.size===specs.length?[]:specs.map(s=>s.key));
    change();
  });
  tap('cancel',stop);
  tap('save',()=>{used=true;});
  tap('make',async()=>{
    if(task||!layouts||!selected.size||ready)return;
    const controller=new AbortController();
    task=controller;render();
    $('progress').value=0;$('cancel').focus({preventScroll:true});
    try {
      const file=await buildPackage({width,paint,layouts:chosen(),reduced,smallDevice,
        name,reuse,signal:controller.signal,onProgress:(p,label)=>{
          if(task!==controller)return;
          $('progress').value=p;
          $('summary').textContent=label+' · '+Math.round(p*100)+'%';
        }});
      if(task!==controller||signal.aborted)return;
      url=URL.createObjectURL(file.blob);ready=file;
      const el=$('save');el.href=url;el.download=file.name;el.title=file.name;
      task=null;render();el.focus({preventScroll:true});
    } catch(e){
      if(task!==controller||signal.aborted)return;
      task=null;render();say(messageFor(e));$('make').focus({preventScroll:true});
    }
  });
  render();
  collect(signal).then(data=>{
    if(signal.aborted)return;
    layouts=data;render();
  }).catch(e=>{
    if(signal.aborted)return;
    $('summary').textContent='分析未完成';
    say(messageFor(e));
  });
  return {close,signal};
}
