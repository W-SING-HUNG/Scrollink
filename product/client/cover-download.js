/* The poster is an independent, optional publication asset. It is drawn
 * exclusively from the final composed view, never from source image files.
 * The native, opaque raster is shared by the half-size and full-size paths.
 */
import {normalizeDesign} from './design.js';
import {paintCover,coverSizes} from './design-cover.js';
import {checkAbort} from './export-binary.js';
import {buildOutput,safeStem} from './export-render.js';

export const coverSpec=Object.freeze({key:'cover',mode:'cover',folder:'00-cover',label:'独立封面'});
export function coverLayout({width,height,design}){
  const d=normalizeDesign(design);
  if(!d?.cover)return null;
  const {format}=d.cover,{width:w,height:h}=coverSizes[format];
  return {...coverSpec,format,design:d,layout:{width,height},
    pages:[{x:0,y:0,width:w,height:h,from:0,to:h}],risks:0,manual:false};
}

export function renderCover(canvas,{layout,design,paint,lockedFrame}){
  const {width,height}=coverSizes[design.cover.format];
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if(!ctx||ctx.isContextLost?.())throw new Error('当前设备无法绘制封面，请关闭其他大图后重试。');
  return paintCover(ctx,{layout,design,paint,width,height,lockedFrame});
}

export async function buildCover({layout,paint,design,name,signal,onProgress,reduced=false,canvas,lockedFrame}){
  checkAbort(signal);
  const spec=coverLayout({...layout,design});
  if(!spec)throw new Error('请先启用封面。');
  const own=!canvas;
  if(!canvas)canvas=document.createElement('canvas');
  try{
    if(own)renderCover(canvas,{layout,design:spec.design,paint,lockedFrame});
    const {pages}=spec,{width,height}=pages[0];
    if(canvas.width!==width||canvas.height!==height)throw new Error('封面尺寸已变更，请重试。');
    const ctx=canvas.getContext('2d');
    const reader={read:(y,rows)=>{
      const pixels=ctx.getImageData(0,y,width,rows).data;
      if(ctx.isContextLost?.()||pixels[3]!==255||pixels[pixels.length-1]!==255)
        throw new Error('封面画布失效，请重新生成。');
      return pixels;
    }};
    const out=await buildOutput({width,pages,reader,mode:'long',reduced,name,signal,onProgress});
    out.file.name=safeStem(name)+'-封面.png';
    return out;
  } finally {if(own)canvas.width=canvas.height=1;}
}

/* Bind a native download anchor, cancelling encoders and revoking stale
 * objects if the user changes theme, crops again, or closes the studio. */
export function coverLink({el,progress,signal}){
  let task=null,url='',delay=0,used=false;
  function reset(){
    clearTimeout(delay);
    task?.abort();task=null;
    if(url){
      const old=url;
      if(used)setTimeout(()=>URL.revokeObjectURL(old),60000);
      else URL.revokeObjectURL(old);
    }
    url='';used=false;
    el.hidden=true;el.removeAttribute('href');
    progress.hidden=false;progress.textContent='正在准备封面…';
  }
  signal.addEventListener('abort',reset,{once:true});
  el.addEventListener('click',()=>{used=true;},{signal});
  function prepare(opts){
    reset();
    if(signal.aborted)return;
    delay=setTimeout(async()=>{
      const ctl=new AbortController();task=ctl;
      try{
        const {file}=await buildCover({...opts,signal:ctl.signal});
        if(ctl.signal.aborted||signal.aborted||ctl!==task)return;
        url=URL.createObjectURL(file.blob);
        el.download=file.name;el.title=file.name;el.href=url;
        progress.hidden=true;el.hidden=false;
      }catch(e){
        if(ctl.signal.aborted||signal.aborted||ctl!==task)return;
        progress.textContent='封面生成失败，请换个尺寸重试。';
      }
    },180);
  }
  return {reset,prepare};
}

export function openCoverReview({ui,layout,paint,design,name,reduced,onEdit,lockedFrame}){
  const {dialog,body,footer,signal,close}=ui.dialog({title:'独立封面',width:584,className:'cv-review'});
  body.innerHTML=`<div class="cv-display"><canvas aria-label="封面预览"></canvas></div>`;
  footer.innerHTML=`<span class="cv-meta"></span><button type="button" class="btn cv-edit" hidden>编辑封面</button>
    <span class="cv-progress" role="status">正在准备封面…</span>
    <a class="btn primary cv-dl" hidden target="_blank" rel="noopener" download>${ui.icon('download',17)}下载封面</a>`;
  const find=s=>dialog.querySelector(s),canvas=find('canvas');
  if(onEdit){
    find('.cv-edit').hidden=false;
    find('.cv-edit').addEventListener('click',()=>{close();onEdit();},{signal});
  }
  const link=coverLink({el:find('.cv-dl'),progress:find('.cv-progress'),signal});
  try{
    renderCover(canvas,{layout,design,paint,lockedFrame});
    const d=reduced?2:1;
    find('.cv-meta').textContent='PNG · '+canvas.width/d+' × '+canvas.height/d;
    link.prepare({layout,paint,design,name,reduced,canvas,lockedFrame});
  }catch(e){
    find('.cv-progress').textContent='未能预览，请调整后重试。';
  }
  signal.addEventListener('abort',()=>{canvas.width=canvas.height=1;},{once:true});
  return {close,signal};
}
