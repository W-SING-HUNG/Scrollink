import {coverGestures} from './cover-gestures.js';
import {normalizeCover} from './design.js';
import {coverSizes,coverStyles,coverGeometry} from './design-cover.js';
import {suggestFraming} from './cover-framing.js';
import {coverLink,renderCover} from './cover-download.js';

export function coverButtons(){
  return `<div class="dlv-tabs ds-cover-formats" role="radiogroup" aria-label="封面尺寸" hidden>
    ${Object.entries(coverSizes).map(([key,t])=>`<label class="dlv-option"><input type="radio" name="ds-cover-size" value="${key}" aria-label="${t.label}"><span>${t.label}</span></label>`).join('')}
    </div>`;
}
export function coverControls(){
  return `<div class="ds-cover-controls" hidden>
     <span class="cv-info"></span><span class="cv-progress" role="status"></span>
     <a class="btn small cv-dl" download hidden target="_blank" rel="noopener">下载封面</a>
   </div>`;
}
export function coverFields(){
  return `<label class="ds-check cv-toggle"><span>封面加入发布包</span><input type="checkbox" class="cv-enabled"></label>
   <div class="cv-picks" role="radiogroup" aria-label="封面构图">
    ${coverStyles.map(t=>`<label class="cv-tile"><input type="radio" name="ds-cover-layout" value="${t.key}" aria-label="${t.name}">
      <span><i class="cv-wire cv-${t.key}" aria-hidden="true"><b></b><em></em></i>${t.name}</span></label>`).join('')}
   </div>
   <div><label class="ds-label" for="cv-title">标题 <small>与正文同步</small></label>
     <input class="ds-input cv-title" id="cv-title" type="text" maxlength="42" autocomplete="off" placeholder="一句话提炼这段故事"></div>
   <div><label class="ds-label" for="cv-kicker">专栏标签 <small>最多 18 字</small></label>
     <input class="ds-input cv-kicker" id="cv-kicker" type="text" maxlength="18" autocomplete="off" placeholder="例如：周末提案 · 05"></div>
   <div class="cv-crop"><label class="ds-label" for="cv-anchor">取景位置<output class="cv-value" for="cv-anchor"></output></label>
     <input class="ds-range cv-anchor" id="cv-anchor" type="range" min="0" max="100" step="1" aria-label="取景位置">
     <div class="cv-jumps"><button type="button" data-anchor="0">开头</button><button type="button" data-anchor="50">中段</button><button type="button" data-anchor="100">末尾</button>
       <button type="button" class="cv-snap">智能取景</button></div>
     <p class="ds-hint cv-feedback" role="status" hidden></p></div>
   <p class="ds-hint cv-caption"></p>`;
}

export function createCoverEditor({dialog,signal,layout,paint,state,alter,getProfile,avoid}){
  const q=k=>dialog.querySelector('.cv-'+k),canvas=q('poster');
  const link=coverLink({el:q('dl'),progress:q('progress'),signal});
  const sizes=Array.from(dialog.querySelectorAll('[name="ds-cover-size"]'));
  const kinds=Array.from(dialog.querySelectorAll('[name="ds-cover-layout"]'));
  const on=(el,k,fn)=>el.addEventListener(k,fn,{signal});
  let retained=normalizeCover({kind:'lead'}),active=false;
  const actual=()=>state().enabled&&state().style.cover;
  const effective=()=>({...state().style,cover:state().style.cover||retained});
  const change=(v,field='')=>{
    const style=effective();retained=normalizeCover({...style.cover,frame:null,...v});
    alter({...style,cover:retained},field);
  };
  const gestures=coverGestures({canvas,layout,paint,signal,change,
    redraw:()=>{sync();display();},
    moving:({anchor,frame})=>{
      link.reset();q('progress').textContent='松开确定';
      q('anchor').value=anchor;q('value').textContent='起点 '+frame.from+' px';
      q('feedback').hidden=true;
    }
  });
  function sync(skip=''){
    if(!active)return;
    gestures.set(null);
    const style=effective(),c=style.cover;
    retained=c;
    q('enabled').checked=!!actual();
    for(const input of sizes)input.checked=c.format===input.value;
    for(const input of kinds)input.checked=c.kind===input.value;
    if(skip!=='cv-title')q('title').value=style.title;
    if(skip!=='cv-kicker')q('kicker').value=c.kicker;
    q('anchor').value=c.anchor;q('value').textContent=c.anchor+'%';
    const selected=coverSizes[c.format];
    q('info').textContent='PNG · '+selected.width+' × '+selected.height;
    q('caption').textContent=c.kind==='quote'&&!style.title?'输入标题后切换为纯文字引语。':
      c.kind==='quote'?'使用「文字」中的标题、副标题和署名生成纯文字封面。':
      '用编辑后的画面制作独立 PNG 封面，可单独下载，也可随发布包导出。';
    q('feedback').hidden=true;
    link.reset();
  }
  on(q('enabled'),'change',()=>{if(q('enabled').checked)alter(effective());else alter({...state().style,cover:null});});
  for(const input of sizes)on(input,'change',()=>{if(input.checked)change({format:input.value});});
  for(const input of kinds)on(input,'change',()=>{if(input.checked)change({kind:input.value});});
  on(q('anchor'),'input',()=>change({anchor:Number(q('anchor').value)},'cv-anchor'));
  for(const b of dialog.querySelectorAll('.cv-jumps [data-anchor]'))on(b,'click',()=>change({anchor:Number(b.dataset.anchor)}));
  const notify=text=>{
    q('feedback').textContent=text;q('feedback').hidden=false;
  };
  on(q('snap'),'click',async()=>{
    const before=state(),current=effective(),cover={...current.cover,frame:null};
    const design={...current,cover},size=coverSizes[cover.format];
    const base=coverGeometry({layout,design,...size});
    if(!base.media?.available)return;
    q('snap').disabled=true;q('snap').textContent='分析中…';
    try{
      const profile=await getProfile();
      if(!active||signal.aborted||state().style!==before.style||state().enabled!==before.enabled)return;
      const result=suggestFraming({layout,media:base.media,...profile,masks:avoid});
      if(!result)return;
      if(result.changed){
        change({frame:result.frame,anchor:result.anchor});
        notify(result.risk>.24?'取景位置已调整。拖动滑块可避开边缘内容。':'已移到附近留白，可用滑块调整。');
      }else notify(result.risk>.24?'拖动滑块，将取景边缘移到留白处。':'已保留当前取景。');
    }catch{if(!signal.aborted)notify('暂时无法分析，请手动移动取景位置。');}
    finally{
      if(!signal.aborted){q('snap').disabled=false;q('snap').textContent='智能取景';}
    }
  });
  for(const key of ['title','kicker']){
    const el=q(key),apply=()=>{
      if(key==='title'){
        const d=effective();alter({...d,cover:{...d.cover,frame:null},title:el.value},'cv-title');
      }else change({kicker:el.value},'cv-kicker');
    };
    on(el,'input',e=>{if(!e.isComposing)apply();});
    on(el,'compositionend',apply);
    on(el,'blur',()=>{const d=effective();el.value=key==='title'?d.title:d.cover.kicker;});
  }
  function activate(next){
    active=next;
    if(next)sync();
    else{gestures.set(null);link.reset();canvas.width=canvas.height=1;}
  }
  function display(){
    const design=effective();
    const g=renderCover(canvas,{layout,paint,design});
    gestures.set(g);
    q('crop').hidden=!g.media?.available;
    q('value').textContent=g.media?.framed?'起点 '+g.media.crop+' px':design.cover.anchor+'%';
    if(g.media?.available){
      q('caption').textContent='在预览上拖动取景，或用 ↑ ↓ 每次微调 1 像素。修改封面会自动加入发布包。';
    }
    link.prepare({layout,paint,design,name:'Scrollink',canvas});
    return actual()?'封面已加入发布包':'预览封面 · 未加入发布包';
  }
  signal.addEventListener('abort',()=>{canvas.width=canvas.height=1;},{once:true});
  return {activate,sync,display};
}
