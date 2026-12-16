import {coverButtons,coverFields,coverControls,createCoverEditor} from './design-cover-ui.js';
/* Visual publishing studio. A draft is isolated until Apply / Export. */
import {themes,normalizeDesign,designPage,paintDesignedPage,planningWidth} from './design.js';
import {designStore,templateDesign,rememberDesignFormat,recalledDesignFormat,bindDraftScope} from './design-store.js';
import {scopeId} from './account-scope.js';
import {sampleColors} from './design-palette.js';
import {createProof} from './export.js';
import {groupPlan,groupableSpans,defaultGroups,publicationPages,excerptPageIndex} from './export-series.js';
import {analyzeComposition} from './export-render.js';

const choices=[['long','长图'],['portrait','3:4'],['square','1:1'],['story','9:16'],['a4','A4']];
const tabs=[['themes','主题'],['text','文字'],['cover','封面']];
const nameFor=key=>themes.find(t=>t.key===key)?.name||'原样';
const limit=(v,max)=>Math.max(0,Math.min(max,v));
const labels=(field,label,placeholder,max)=>`<label class="ds-label" for="ds-${field}">${label}<small class="ds-${field}-count"></small></label>
  <input class="ds-input ds-${field}" type="text" autocomplete="off" maxlength="${max}" id="ds-${field}" placeholder="${placeholder}">`;
const tabbar=()=>tabs.map(([k,label])=>`<button type="button" role="tab" id="ds-tab-${k}" aria-controls="ds-pane-${k}" data-tab="${k}">${label}</button>`).join('');
const panel=k=>`<section role="tabpanel" id="ds-pane-${k}" aria-labelledby="ds-tab-${k}" data-pane="${k}" class="ds-panel" hidden>`;
const fileChoice=()=>choices.map(([k,label])=>`<option value="${k}">${label}</option>`).join('');
function editorMarkup(icon) {
  return `<div class="ds-layout">
    <section class="ds-left" aria-label="成片实时预览">
      ${coverButtons()}
      <div class="ds-stage">
        <div class="ds-cover-view cv-display" hidden><canvas class="cv-poster" aria-label="独立封面预览"></canvas></div>
        <div class="dlv-viewport ds-viewport" role="region" tabindex="0" aria-label="成片预览，可滚动查看">
          <div class="dlv-paper-stage"><div class="dlv-paper"><canvas aria-label="套版预览"></canvas><span class="dlv-marker" hidden></span></div></div>
        </div>
        <div class="ds-loading" role="status" hidden>正在分析分页…</div>
      </div>
      ${coverControls()}
      <div class="ds-controls">
        <div class="ds-index">
          <button class="btn icon-btn small ds-prev" type="button" aria-label="上一张预览">${icon('left',17)}</button>
          <span class="ds-position" tabindex="-1" aria-live="polite"></span>
          <button class="btn icon-btn small ds-next" type="button" aria-label="下一张预览">${icon('right',17)}</button>
        </div>
        <div class="ds-view-actions">
          <select class="ds-formats" aria-label="预览画幅">${fileChoice()}</select>
          <button class="btn icon-btn small ghost ds-zoom" type="button" aria-label="放大预览">${icon('zoom-in',17)}</button>
        </div>
      </div>
    </section>
    <section class="ds-right" aria-label="套版设置">
      <div class="ds-tabs" role="tablist" aria-label="设计选项">${tabbar()}</div>
      <div class="ds-scroll">
        ${panel('themes')}
          <button class="ds-latest" type="button" hidden>
            <i class="ds-dot" aria-hidden="true"></i>
            <span class="ds-saved-title"><strong></strong><small></small></span>
            <b>沿用模板</b>
          </button>
          <div class="ds-line">
            <button class="ds-plain" type="button" aria-pressed="false">原样，不套版</button>
          </div>
          <div class="ds-swatches" role="group" aria-label="选择主题">
            ${themes.map(t=>`<button type="button" data-template="${t.key}" class="ds-theme" aria-pressed="false" aria-label="${t.name}"><canvas aria-hidden="true"></canvas><span>${t.name}</span><i>${icon('check',13)}</i></button>`).join('')}
          </div>
          <div class="ds-fine">
            <details class="ds-layout-panel">
              <summary>颜色与边框</summary>
              <div class="ds-fine-body">
                <div class="ds-brand">
                  <div class="ds-line">
                    <label class="ds-label" for="ds-hex">品牌色</label>
                    <button class="ds-action ds-default-color" type="button">还原主题色</button>
                  </div>
                  <div class="ds-colors">
                    <div class="ds-picker">
                      <input type="color" class="ds-color" aria-label="选择品牌色">
                      <input type="text" class="ds-hex" id="ds-hex" autocomplete="off" spellcheck="false" maxlength="7" aria-label="品牌色值" placeholder="#635BD9">
              </div>
              <div class="ds-auto" role="group" aria-label="从已处理画面提取的颜色"><small>画面取色</small></div>
            </div>
            <p class="ds-color-warning ds-hint" hidden>请输入 6 位色值，例如 #635BD9。</p>
          </div>
          <div class="ds-fields">
            <div>
              <label class="ds-label" for="ds-margin">留白<output class="ds-margin-value" for="ds-margin"></output></label>
              <input class="ds-range ds-margin" type="range" id="ds-margin" min="3" max="14" step="1">
            </div>
            <div>
              <label class="ds-label" for="ds-radius">外框圆角<output class="ds-radius-value" for="ds-radius"></output></label>
              <input class="ds-range ds-radius" type="range" id="ds-radius" min="0" max="9" step="1">
            </div>
            <label class="ds-check"><span>投影</span><input class="ds-shadow" type="checkbox"></label>
            <label class="ds-check"><span>多张时显示页码</span><input class="ds-numbering" type="checkbox"></label>
          </div>
          <p class="ds-hint">留白和圆角按截图宽度计算，应用于截图外框。</p>
          <button class="ds-reset ds-action" type="button">${icon('reset',15)}还原当前主题版式</button>
              </div>
            </details>
            <details class="ds-templates">
              <summary>我的模板</summary>
              <div class="ds-fine-body">
                <div class="ds-save-form">
                  <label for="ds-template-name" class="ds-label">模板名</label>
                  <div class="ds-line">
                    <input type="text" class="ds-input ds-template-name" id="ds-template-name" maxlength="20" autocomplete="off" placeholder="例如：每周精选">
                    <button class="btn ds-store" type="button">保存</button>
                  </div>
                  <label class="ds-check ds-save-sign" hidden>
                    <input type="checkbox" class="ds-include-byline"><span></span>
                  </label>
                  <p class="ds-hint ds-retention"></p>
                </div>
                <p class="ds-save-result" role="status" hidden></p>
                <div class="ds-saved-list"></div>
              </div>
            </details>
          </div>
        </section>
        ${panel('text')}
          <div class="ds-fields">
            <div>${labels('title','标题','例如：周末去哪儿？',42)}</div>
            <div>${labels('subtitle','副标题','加一句简短的说明',64)}</div>
            <div>${labels('byline','署名','作者、系列名或账号',28)}</div>
            <div>
              <span class="ds-label">标题对齐</span>
              <div class="dlv-tabs" role="radiogroup" aria-label="标题对齐">
                <label class="dlv-option"><input type="radio" name="ds-align" value="left"><span>靠左</span></label>
                <label class="dlv-option"><input type="radio" name="ds-align" value="center"><span>居中</span></label>
              </div>
            </div>
          </div>
          <p class="ds-hint">这些文字会印在每一张成片上。保持空白就不显示。</p>
        </section>
        ${panel('cover')}${coverFields()}
          <div class="cv-palette" role="group" aria-label="换个主题">
            <strong>主题</strong>
            ${themes.map(t=>`<button type="button" data-cover-theme="${t.key}" aria-pressed="false" title="${t.name}" aria-label="切换到${t.name}"><i style="--theme-bg:${t.base};--theme-fg:${t.accent}"></i></button>`).join('')}
          </div>
        </section>
      </div>
    </section>
  </div>`;
}
function editorFooter(icon,canExport) {
  return `<div class="ds-history">
    <button type="button" class="btn small icon-btn ghost ds-undo" aria-label="撤销设计" title="撤销设计">${icon('undo',18)}</button>
    <button type="button" class="btn small icon-btn ghost ds-redo" aria-label="重做设计" title="重做设计">${icon('redo',18)}</button>
  </div>
  <span class="ds-status" role="status"></span>
  <button type="button" class="btn ds-apply ${canExport?'':'primary'}">应用设计</button>
  ${canExport?'<button type="button" class="btn ds-export primary">应用并导出</button>':''}`;
}

// One small composited crop for all six swatches; two more strips sample
// colours from farther down the work. No original frame is accessed here.
function sampleWork(layout,paint,canvases) {
  const src=document.createElement('canvas');
  const {width,height}=layout;
  const w=240,scale=w/width,h=Math.min(height,Math.max(1,Math.floor(166/scale)));
  src.width=w;src.height=Math.ceil(h*scale);
  const ctx=src.getContext('2d',{willReadFrequently:true,alpha:false});
  if(!ctx)return [];
  const stops=[...new Set([0,Math.floor((height-h)*.46),Math.floor((height-h)*.88)])];
  const sample=new Uint8ClampedArray(src.width*src.height*4*stops.length);
  try {
    for(const [i,y] of stops.entries()){
      ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,src.height);
      ctx.setTransform(scale,0,0,scale,0,-scale*y);
      paint(ctx,{x:0,y,w:width,h});
      if(!i)for(const [j,canvas] of canvases.entries()) {
        const theme=themes[j];
        const page=designPage({width:w,height:src.height,design:{theme:theme.key,margin:12}});
        canvas.width=260;canvas.height=172;
        const c=canvas.getContext('2d',{alpha:false});
        if(!c)continue;
        const k=canvas.width/page.width;
        c.setTransform(k,0,0,k,0,0);
        paintDesignedPage(c,page,target=>target.drawImage(src,0,0));
        if(page.height*k<canvas.height){
          c.fillStyle=theme.base;
          c.fillRect(0,page.height,page.width,canvas.height/k-page.height);
        }
      }
      const data=ctx.getImageData(0,0,w,src.height).data;
      sample.set(data,i*data.length);
    }
    return sampleColors(sample);
  } finally {src.width=src.height=1;}
}

export function openDesign({doc,ui,paint,onApply,onExport,preset,initialFormat,initialTab,delivery}) {
  if(!doc?.layout?.width||!doc.layout.height||typeof paint!=='function'||typeof onApply!=='function'){
    ui.toast('请先添加图片。','error');return;
  }
  if(scopeId()==='locked')return;
  const {layout,masks=[],markRects=[]}=doc;
  const {width,height}=layout;
  const {icon}=ui;
  const presetData=typeof preset==='string'?{theme:preset}:preset;
  const original=normalizeDesign(doc.design);
  const fallback=normalizeDesign({theme:themes[0].key});
  const withLabels=(fresh,d)=>({...fresh,...(d?.cover?{cover:d.cover}:{}),title:d?.title||'',subtitle:d?.subtitle||'',byline:d?.byline||''});
  const chosen=presetData?normalizeDesign({...withLabels({},original),...presetData}):null;
  let style=chosen||original||fallback,enabled=presetData?.theme!=='none';
  if(delivery)initialFormat=delivery.format;
  if(!initialFormat)initialFormat=recalledDesignFormat(doc.design);
  const spans=groupableSpans(doc.excerptInfo,height);
  const grouped=!!spans&&(delivery?.grouped??defaultGroups(doc.excerpt,spans,width));
  let format=choices.some(([key])=>key===initialFormat)?initialFormat:
    grouped||height>width*1.8?'portrait':'long';
  let pagePlan=null;
  const firstPage=Number.isSafeInteger(delivery?.index)&&delivery.index>=0?delivery.index:0;
  let zoom=null,expanded=false,at=firstPage,displayPages=[],committed=false;
  let busyClose=false,version=0,raf=0,job=null,pane='themes',recent='',lastEdit=0;
  const history=[],future=[],plans=new Map(),avoid=[...masks,...markRects];
  const state=()=>({enabled,style});
  const signature=v=>JSON.stringify(v);
  const first=signature(state());
  const {body,footer,dialog,close,signal}=ui.dialog({
    title:'成片设计',width:1190,className:'ds-dialog',
    onBeforeClose:()=>{
      if(expanded&&!committed){togglePreview();return false;}
      if(committed||signature(state())===first||!ui.confirm)return true;
      if(!busyClose){
        busyClose=true;
        ui.confirm({title:'放弃本次设计？',message:'退出后将保留已保存的模板，放弃未应用的更改。',ok:'放弃更改',cancel:'继续设计'}).then(ok=>{
          busyClose=false;if(ok&&!signal.aborted)close(true);
        });
      }
      return false;
    }
  });
  const activeDraft=bindDraftScope({signal,close,onResume(){
    if(node('templates').open)fillSaved();
    if(pane==='themes')fillLatest();
  }});
  const expand=document.createElement('button');
  expand.type='button';expand.className='btn small ghost ds-expand';expand.textContent='大图预览';
  expand.setAttribute('aria-pressed','false');
  const top=dialog.querySelector('.sl-dialog-header');
  top?.insertBefore(expand,top.lastElementChild);
  body.innerHTML=editorMarkup(icon);
  footer.innerHTML=editorFooter(icon,!!onExport);
  const q=s=>dialog.querySelector(s);
  const all=s=>Array.from(dialog.querySelectorAll(s));
  const node=k=>q('.ds-'+k);
  const bind=(el,event,fn)=>el.addEventListener(event,fn,{signal});
  const tap=(key,fn)=>bind(node(key),'click',fn);
  const getProfile=()=>{
    if(!job)job=analyzeComposition({width,height,paint,signal}).catch(e=>{job=null;throw e;});
    return job;
  };
  const coverPanel=createCoverEditor({dialog,signal,layout,paint,state,alter,getProfile,avoid});
  const flash=(text,bad=false)=>{
    const note=node('save-result');
    note.hidden=!text;note.textContent=text||'';
    note.classList.toggle('ds-bad',bad);
  };
  const say=text=>{node('status').textContent=text;};
  const failure=err=>{
    const label=/[\u3400-\u9fff]/.test(err?.message||'')?err.message:'预览未完成，请换一种画幅。';
    node('loading').hidden=false;
    node('loading').textContent=label;say(label);
  };
  function togglePreview(){
    expanded=!expanded;
    dialog.classList.toggle('ds-expanded',expanded);
    expand.setAttribute('aria-pressed',String(expanded));
    expand.textContent=expanded?'返回编辑':'大图预览';
    zoom=false;
    display('reset');
    expand.focus({preventScroll:true});
  }
  bind(expand,'click',togglePreview);
  let proof;
  function zoomProof(pos='center'){zoom=!proof.enlarged;display(pos);}
  function syncZoom(enlarged) {
    const btn=node('zoom'),label=enlarged?'查看整张':'放大预览';
    if(btn.title===label)return;
    btn.innerHTML=icon(enlarged?'zoom-out':'zoom-in',17);
    btn.setAttribute('aria-label',label);btn.title=label;
    btn.setAttribute('aria-pressed',String(enlarged));
  }
  try{proof=createProof(node('viewport'),{layout,paint,signal,onError:failure,onStep:move,onZoom:zoomProof,onScale:syncZoom});}
  catch(err){close(true);ui.toast('暂时无法打开预览，请稍后重试。','error');return;}
  function display(pos='reset'){
    if(pane==='cover'||!displayPages.length||signal.aborted)return;
    at=limit(at,displayPages.length-1);
    const page=displayPages[at],multi=displayPages.length>1;
    const focus=document.activeElement;
    const mode=format==='a4'?'pdf':format==='long'?'long':'slices';
    proof.show({mode,page,pages:displayPages,zoom,mark:null,cut:null},pos);
    const prev=node('prev'),next=node('next');
    prev.hidden=next.hidden=!multi;
    prev.disabled=at===0;next.disabled=at===displayPages.length-1;
    node('position').textContent=multi?(at+1)+' / '+displayPages.length:format==='long'?'长图预览':'1 / 1';
    if((focus===prev||focus===next)&&(focus.disabled||focus.hidden))node('position').focus({preventScroll:true});
    const tag=!enabled?'原样':nameFor(style.theme);
    say(tag+(page.group?' · 摘录 '+(page.group.index+1)+' / '+page.group.total:'')+' · '+page.width+' × '+page.height+' px');
  }
  function move(step){at+=step;display();}
  function previewMode(){return format==='long'?'long':format==='a4'?'pdf':'slices';}
  async function updatePreview(v,position) {
    if(signal.aborted||version!==v)return;
    const d=enabled?style:null,mode=previewMode();
    try {
      if(pane==='cover'){
        node('loading').hidden=true;
        say(coverPanel.display());return;
      }
      pagePlan=null;
      if(mode!=='long'){
        const virtual=planningWidth(width,format,d);
        const id=format+':'+virtual;
        if(!plans.has(id)){
          if(!job){
            node('loading').hidden=false;node('loading').textContent='正在分析分页…';
          }
          const pixels=await getProfile();
          if(signal.aborted||version!==v)return;
          const plan=groupPlan({width:virtual,sourceWidth:width,height,...pixels,format,masks:avoid,spans:grouped?spans:null});
          if(plans.size>20)plans.delete(plans.keys().next().value);
          plans.set(id,plan);
        }
        pagePlan=plans.get(id);
      }
      const previous=displayPages[at];
      displayPages=publicationPages({width,height,mode,format,plan:pagePlan,design:d});
      at=excerptPageIndex(displayPages,previous,at);
      node('loading').hidden=true;
      display(position);
    } catch(err){if(!signal.aborted&&v===version)failure(err);}
  }
  function schedule(position='keep'){
    cancelAnimationFrame(raf);
    const v=++version;
    raf=requestAnimationFrame(()=>updatePreview(v,position));
  }
  function sync(skip='') {
    coverPanel.sync(skip);
    for(const el of all('[data-cover-theme]'))el.setAttribute('aria-pressed',String(style.theme===el.dataset.coverTheme));
    for(const b of all('[data-template]')){
      b.setAttribute('aria-pressed',String(enabled&&style.theme===b.dataset.template));
    }
    node('plain').setAttribute('aria-pressed',String(!enabled));
    node('apply').textContent=enabled?'应用设计':'恢复原样';
    node('store').disabled=!enabled;
    if(node('templates').open)savedNote(designStore.list());
    const resetColor=themes.find(t=>t.key===style.theme).accent;
    node('default-color').disabled=resetColor===style.accent;
    for(const field of ['title','subtitle','byline','margin','radius']){
      const el=node(field);
      if(skip!==field)el.value=style[field];
      if(el.type==='text')node(field+'-count').textContent=String(el.value.length)+' / '+el.maxLength;
      else node(field+'-value').textContent=style[field]+'%';
    }
    node('color').value=style.accent;
    if(skip!=='hex'){
      node('hex').value=style.accent.toUpperCase();
      node('color-warning').hidden=true;
      node('hex').removeAttribute('aria-invalid');
    }
    for(const swatch of all('[data-color]'))swatch.setAttribute('aria-pressed',String(swatch.dataset.color===style.accent));
    for(const k of ['shadow','numbering'])node(k).checked=style[k];
    for(const r of all('input[name="ds-align"]'))r.checked=style.align===r.value;
    node('formats').value=format;
    node('undo').disabled=!history.length;node('redo').disabled=!future.length;
  }
  function alter(next,field='',allow=true,nextFormat='') {
    const updated=normalizeDesign(next)||style;
    const changeFormat=!!nextFormat&&nextFormat!==format;
    if(!changeFormat&&enabled===allow&&JSON.stringify(updated)===JSON.stringify(style))return;
    const time=performance.now();
    if(!field||recent!==field||time-lastEdit>950||!history.length) {
      history.push(changeFormat?{...state(),format}:state());if(history.length>60)history.shift();
    }
    recent=field;lastEdit=time;future.length=0;
    if(changeFormat){format=nextFormat;at=0;zoom=null;}
    style=updated;enabled=allow;
    sync(field);schedule();
  }
  function roll(source,dest){
    if(!source.length)return;
    const active=document.activeElement;
    const old=source.pop();
    dest.push(old.format?{...state(),format}:state());
    if(old.format){format=old.format;at=0;zoom=null;}
    style=old.style;enabled=old.enabled;recent='';
    sync();schedule();
    if(active?.disabled&&(active===node('undo')||active===node('redo')))(pane==='cover'?node('cover-view'):node('viewport')).focus({preventScroll:true});
  }
  function choose(key) {
    const preset=normalizeDesign({theme:key});
    if(!preset)return;
    alter(withLabels(preset,style));
  }
  function onTab(key,focus=false) {
    if(!tabs.some(([k])=>k===key))return;
    const wasCover=pane==='cover',cover=key==='cover';
    pane=key;
    if(wasCover!==cover){
      for(const k of ['viewport','controls'])node(k).hidden=cover;
      node('left').classList.toggle('ds-cover-open',cover);
      for(const k of ['cover-formats','cover-view','cover-controls'])node(k).hidden=!cover;
      node('cover-view').tabIndex=-1;
      coverPanel.activate(cover);
      schedule('reset');
    }
    for(const b of all('[data-tab]')){
      const current=b.dataset.tab===key;
      b.setAttribute('aria-selected',String(current));b.tabIndex=current?0:-1;
      if(current&&focus)b.focus({preventScroll:true});
    }
    for(const p of all('[data-pane]'))p.hidden=p.dataset.pane!==key;
    node('scroll').scrollTop=0;
    if(key==='themes')fillLatest();
  }
  let latest=null,signed='';
  function describe(item){
    const format=choices.find(([k])=>k===item.format)?.[1];
    return [nameFor(item.style.theme),format,item.coverPreset?'含封面':'',
      item.style.byline?'署名：'+item.style.byline:'',item.temporary?'临时':''].filter(Boolean).join(' · ');
  }
  function fillLatest() {
    latest=designStore.list().items[0]||null;
    const button=node('latest');
    button.hidden=!latest;
    if(!latest)return;
    button.querySelector('i').style.background=latest.style.accent;
    button.querySelector('strong').textContent=latest.name;
    const hint=describe(latest);
    button.querySelector('small').textContent=hint;
    button.setAttribute('aria-label','沿用模板 '+latest.name+'，'+hint);
  }
  function useTemplate(item) {
    if(!item||!activeDraft())return;
    const found=designStore.list().items.find(x=>x.name===item.name&&signature(x)===signature(item));
    if(!found){fillLatest();fillSaved();ui.toast('模板已变更，请重新选择。','error');return;}
    const next=templateDesign(found,style,format);
    alter(next.design,'',true,next.format);
    const note='已套用「'+item.name+'」'+(next.needsTitle?'。填写标题后再启用引语封面。':
      item.style.byline?'，含署名「'+item.style.byline+'」。':'，保留本篇文字。');
    if(node('templates').open&&pane==='themes')flash(note);else ui.toast(note);
  }
  tap('latest',()=>useTemplate(latest));
  function savedNote({items,persistent,locked,limit:max}) {
    const sign=enabled?style.byline:'';
    if(signed!==sign){node('include-byline').checked=false;signed=sign;}
    node('save-sign').hidden=!sign;
    node('save-sign').querySelector('span').textContent='一并保存署名「'+sign+'」';
    const place=scopeId()==='device'?'本机工作区':'此账号的本机工作区';
    node('retention').textContent=(!enabled?'请先在“主题”中选一个样式。':
      locked?'请先确认工作区。':
      persistent?'在'+place+'保存样式、画幅和封面版式，不存图片、标题或取景。':
      '存储不可用，模板仅在本次页面有效。')+' '+items.length+' / '+max;
    node('store').disabled=!enabled||locked;
  }
  function fillSaved() {
    const state=designStore.list();
    savedNote(state);
    const {items}=state;
    const list=node('saved-list');
    list.replaceChildren();
    if(!items.length){
      const p=document.createElement('p');p.className='ds-empty';
      p.textContent='保存常用设计，下次换张图就能用。';
      list.append(p);
    }
    for(const item of items){
      const row=document.createElement('div');row.className='ds-saved-item';
      const apply=document.createElement('button');apply.type='button';apply.className='ds-reuse';
      const remove=document.createElement('button');remove.type='button';remove.className='btn icon-btn ghost ds-delete';
      const badge=document.createElement('span');badge.className='ds-dot';badge.style.background=item.style.accent;
      const title=document.createElement('span');title.className='ds-saved-title';
      const text=document.createElement('strong'),sub=document.createElement('small');
      text.textContent=item.name;
      sub.textContent=describe(item);
      title.append(text,sub);
      apply.setAttribute('aria-label','套用模板 '+item.name);apply.append(badge,title);
      remove.setAttribute('aria-label','删除模板 '+item.name);remove.innerHTML=icon('trash',17);
      row.append(apply,remove);list.append(row);
      apply.addEventListener('click',()=>useTemplate(item));
      remove.addEventListener('click',async()=>{
        if(ui.confirm&&!await ui.confirm({title:'删除「'+item.name+'」？',message:'当前画面的设计会保留。',ok:'删除模板',danger:true}))return;
        if(!activeDraft())return;
        try{designStore.remove(item);fillSaved();fillLatest();flash('模板已删除。');node('template-name').focus({preventScroll:true});}
        catch(e){flash(e.message,true);}
      });
    }
  }
  function save(){
    try{
      if(!activeDraft())return;
      const stored=designStore.add(node('template-name').value,enabled?style:null,{
        format,includeByline:node('include-byline').checked&&!node('save-sign').hidden
      });
      node('include-byline').checked=false;
      node('template-name').value='';fillSaved();fillLatest();
      flash(stored.persistent?'已保存到此浏览器。':'存储不可用，模板已临时保留到关闭或刷新页面。');
    }catch(err){flash(err.message,true);node('template-name').focus({preventScroll:true});}
  }
  function commit(exporting){
    if(committed||!activeDraft())return;
    committed=true;
    const next=enabled?normalizeDesign(style):null;
    rememberDesignFormat(next,format);
    if(signature(next)===signature(original))rememberDesignFormat(doc.design,format);
    close(true);
    if(exporting&&onExport)onExport(next,{...delivery,format,index:at,grouped});
    else onApply(next);
  }
  for(const b of all('[data-tab]'))bind(b,'click',()=>onTab(b.dataset.tab));
  bind(node('tabs'),'keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const ix=tabs.findIndex(([key])=>key===pane);
    const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(ix+(e.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
    onTab(tabs[n][0],true);
  });
  for(const b of all('[data-template]'))bind(b,'click',()=>choose(b.dataset.template));
  for(const el of all('[data-cover-theme]'))bind(el,'click',()=>choose(el.dataset.coverTheme));
  tap('plain',()=>alter(style,'',!enabled));
  for(const key of ['layout-panel','templates'])bind(node(key),'toggle',()=>{
    const box=node(key);
    if(!box.open)return;
    node(key==='templates'?'layout-panel':'templates').open=false;
    if(key==='templates'){flash('');fillSaved();}
    const area=node('scroll');
    area.scrollTop+=box.getBoundingClientRect().top-area.getBoundingClientRect().top-6;
  });
  tap('default-color',()=>alter({...style,accent:themes.find(t=>t.key===style.theme).accent}));
  tap('reset',()=>choose(style.theme));
  tap('undo',()=>roll(history,future));tap('redo',()=>roll(future,history));
  tap('prev',()=>move(-1));tap('next',()=>move(1));
  bind(node('index'),'keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();move(e.key==='ArrowLeft'?-1:1);
  });
  tap('zoom',()=>zoomProof());
  tap('store',save);
  bind(node('template-name'),'keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&enabled){e.preventDefault();save();}});
  tap('apply',()=>commit(false));
  if(onExport)tap('export',()=>commit(true));
  bind(node('formats'),'change',({currentTarget:el})=>{
    if(!displayPages[at]?.group||['a4','long'].includes(el.value))at=0;
    format=el.value;zoom=null;
    schedule('reset');
  });
  for(const el of all('input[name="ds-align"]'))bind(el,'change',()=>{if(el.checked)alter({...style,align:el.value});});
  for(const key of ['title','subtitle','byline','margin','radius']){
    const el=node(key);
    bind(el,'input',e=>{
      if(e.isComposing)return;
      alter({...style,[key]:el.type==='range'?Number(el.value):el.value},key);
    });
    bind(el,'compositionend',()=>alter({...style,[key]:el.value},key));
    bind(el,'blur',()=>{el.value=style[key];recent='';if(el.type==='text')node(key+'-count').textContent=String(el.value.length)+' / '+el.maxLength;});
  }
  for(const key of ['shadow','numbering'])bind(node(key),'change',e=>alter({...style,[key]:e.target.checked}));
  bind(node('color'),'input',e=>alter({...style,accent:e.target.value},'color'));
  bind(node('hex'),'input',e=>{
    const val=e.target.value.trim().replace(/^#/,'');
    const ok=/^[a-fA-F0-9]{6}$/.test(val);
    node('color-warning').hidden=ok;
    node('hex').setAttribute('aria-invalid',String(!ok));
    if(ok)alter({...style,accent:'#'+val},'hex');
  });
  bind(node('hex'),'blur',()=>{
    node('hex').value=style.accent.toUpperCase();
    node('color-warning').hidden=true;
    node('hex').removeAttribute('aria-invalid');recent='';
  });
  bind(dialog,'keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.altKey||(!e.ctrlKey&&!e.metaKey))return;
    if(e.target instanceof HTMLInputElement&&e.target.type==='text')return;
    const key=e.key.toLowerCase();
    if(key==='z'||key==='y'){
      e.preventDefault();
      if(key==='y'||e.shiftKey)roll(future,history);else roll(history,future);
    }
  });
  const swatches=all('.ds-theme canvas');
  let colors=[];
  try {colors=sampleWork(layout,paint,swatches);}
  catch {/* A thumbnail failing to fit must never fall back to an original. */}
  for(const value of colors){
    const swatch=document.createElement('button');
    swatch.type='button';swatch.dataset.color=value;
    swatch.style.background=value;swatch.title=value.toUpperCase();
    swatch.setAttribute('aria-label','使用画面取色 '+value.toUpperCase());
    bind(swatch,'click',()=>alter({...style,accent:value}));
    node('auto').append(swatch);
  }
  node('auto').hidden=!colors.length;
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(raf);plans.clear();
    for(const c of swatches)c.width=c.height=1;
    displayPages=[];
  },{once:true});
  sync();onTab(tabs.some(([k])=>k===initialTab)?initialTab:'themes');schedule('reset');
  if(initialTab==='saved'||initialTab==='layout')node(initialTab==='saved'?'templates':'layout-panel').open=true;
  return {close,signal};
}
