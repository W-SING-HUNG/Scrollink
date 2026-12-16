import {paintFrame} from './design.js';
/*
 * Image delivery pipeline. Only paint() sees user's images. All derivatives
 * come from fully composited pixels; the encoder does not access originals.
 */
import {checkAbort,encodeRaster,pngFile,pdfFile,zipFile} from './export-binary.js';
import {rowActivity,formats} from './export-plan.js';

const memoryHint='当前浏览器无法分配画布。请关闭其他标签页或减少图片后再试。';
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
const now=()=>globalThis.performance?.now()??Date.now();
const ctxFor=canvas=>{
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if (!ctx||ctx.isContextLost?.()) throw new Error(memoryHint);
  return ctx;
};
function opaquePixels(ctx,width,height) {
  // A lost canvas sometimes returns a buffer of clear pixels instead of
  // throwing. Don't turn that into a plausible-looking, blank delivery.
  const pixels=ctx.getImageData(0,0,width,height).data;
  if(ctx.isContextLost?.()||pixels[3]!==255||pixels[pixels.length-1]!==255) throw new Error(memoryHint);
  return pixels;
}
function prepare(canvas,w,h) {
  if (canvas.width!==w) canvas.width=w;
  if (canvas.height!==h) canvas.height=h;
  const ctx=ctxFor(canvas);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation='source-over';
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,w,h);
  return ctx;
}

export function makeBandReader(width,paint) {
  const canvas=document.createElement('canvas');
  return {
    read(y,rows) {
      const ctx=prepare(canvas,width,rows);
      ctx.save();
      try {
        ctx.translate(0,-y);
        paint(ctx,{x:0,y,w:width,h:rows});
      } finally { ctx.restore(); }
      return opaquePixels(ctx,width,rows);
    },
    dispose(){canvas.width=canvas.height=1;}
  };
}

/** Compute a compact texture signal, never retaining whole screenshot data. */
export async function analyzeComposition({width,height,paint,signal}) {
  const sampleWidth=Math.min(360,width);
  const sampleHeight=Math.max(1,Math.round(height*sampleWidth/width));
  const kx=sampleWidth/width, ky=sampleHeight/height;
  const profile=new Float32Array(sampleHeight);
  const canvas=document.createElement('canvas');
  let last=now();
  try {
    for (let at=0;at<sampleHeight;at+=512) {
      checkAbort(signal);
      const n=Math.min(512,sampleHeight-at);
      const ctx=prepare(canvas,sampleWidth,n);
      ctx.save();
      try {
        ctx.setTransform(kx,0,0,ky,0,-at);
        const start=Math.max(0,Math.floor(at/ky)-2);
        const end=Math.min(height,Math.ceil((at+n)/ky)+2);
        paint(ctx,{x:0,y:start,w:width,h:end-start});
      } finally {ctx.restore();}
      const rgba=opaquePixels(ctx,sampleWidth,n);
      profile.set(rowActivity(rgba,sampleWidth,n),at);
      if (now()-last>16) { await yieldUI();last=now(); }
    }
    checkAbort(signal);
    return {profile,profileWidth:sampleWidth};
  } finally { canvas.width=canvas.height=1; }
}

export function safeStem(value) {
  let name=String(value??'').normalize('NFC').replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069<>:"/\\|?*]/gu,' ')
    .replace(/\s+/gu,' ').trim().replace(/^[ .]+|[ .]+$/gu,'');
  // Windows also treats superscript 1, 2, 3 as device numbers, including
  // before an extension. Keep the same portable stem for direct and ZIP saves.
  const reserved=/^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/iu;
  if (reserved.test(name)) name='_'+name;
  name=Array.from(name).slice(0,48).join('').replace(/[ .]+$/gu,'');
  while (/\.(?:png|pdf|zip)$/iu.test(name)) name=name.slice(0,-4).replace(/[ .]+$/gu,'');
  return name||'Scrollink';
}

/** Social dimensions never drift by one pixel on odd widths. Use one extra
 * *white* edge pixel unit when an even divisor is needed for 50% output. */
export function outputPage(page,{mode,format='portrait',reduced=false}) {
  const d=reduced?2:1;
  let width=page.width,height=page.height;
  if (mode==='slices'&&reduced) {
    const ratio=formats[format];
    const units=Math.ceil(width/(2*ratio.w));
    width=units*2*ratio.w;
    height=units*2*ratio.h;
  }
  return {
    ...page,width,height,scaleDivisor:d,
    x:page.x+Math.floor((width-page.width)/2),
    y:page.y+Math.floor((height-page.height)/2),
    pixelWidth:Math.ceil(width/d),pixelHeight:Math.ceil(height/d)
  };
}

/** Count actual output pixels (including social page padding), not input
 * pixels. Small deliveries prepare automatically, larger ones wait for a tap. */
export function outputBudget(pages,options) {
  let pixels=0;
  for (const page of pages) {
    const p=outputPage(page,options);
    pixels+=p.pixelWidth*p.pixelHeight;
  }
  return {pixels,automatic:pixels>0&&pixels<=12500000};
}

// A 2x2 box reduction done AFTER opaque masking. Downscaling the source
// and the mask separately would let fractional boundary pixels show through.
function halve(rgba,width,height) {
  const out=new Uint8ClampedArray(Math.ceil(width/2)*Math.ceil(height/2)*4);
  let t=0;
  const stride=4*width;
  for (let y=0; y<height; y+=2) {
    for (let x=0; x<width; x+=2) {
      const a=stride*y+x*4;
      const b=x+1===width?a:a+4;
      const dy=y+1===height?0:stride;
      for (let c=0; c<3; c++) out[t++]=(rgba[a+c]+rgba[b+c]+rgba[a+dy+c]+rgba[b+dy+c]+2)>>2;
      out[t++]=255;
    }
  }
  return out;
}

/**
 * read() supplies fully flattened, opaque RGBA rows at 1:1. Cut and pad at
 * native resolution, including at band boundaries. The final page is never
 * extended by replicating an unselected source row.
 */
export function pageBand(page,y,rows,sourceWidth,read,mat) {
  const d=page.scaleDivisor;
  const {from,to,x,y:top,width,height}=page;
  const start=y*d,end=Math.min(height,start+d*rows);
  const y0=Math.max(start,top), y1=Math.min(end,top+to-from);
  if (start<0||end<=start||end>height||sourceWidth+x>width) throw new Error('导出区域无效。');
  const pixels=y1>y0?read(from+y0-top,y1-y0):null;
  if (pixels && pixels.length!==(y1-y0)*sourceWidth*4) throw new Error('图像数据不完整。');
  let rgba;
  if (width===sourceWidth && y0===start && y1===end && pixels) {
    rgba=pixels;
  } else {
    if(page.design&&!mat)throw new Error('缺少套版渲染器。');
    rgba=page.design?mat.read(page,start,end-start):new Uint8ClampedArray((end-start)*width*4).fill(255);
    if (pixels) {
      const stride=4*sourceWidth;
      for (let r=0;r<y1-y0;r++) {
        rgba.set(pixels.subarray(r*stride,(r+1)*stride),4*(x+(r+y0-start)*width));
      }
    }
  }
  return d===2?halve(rgba,width,end-start):rgba;
}

// The mat is rasterised separately so the same native, fully masked source
// rows win over every decoration, including titles, shadows and corner radii.
// This also keeps the 50% path a reduction of the complete, final composition.
function makeMatReader() {
  const canvas=document.createElement('canvas');
  return {
    read(page,start,rows) {
      const ctx=prepare(canvas,page.width,rows);
      ctx.save();
      try {
        ctx.translate(0,-start);
        paintFrame(ctx,page);
      } finally {ctx.restore();}
      return opaquePixels(ctx,page.width,rows);
    },
    dispose(){canvas.width=canvas.height=1;}
  };
}

/**
 * Returns a primary file, plus individual pictures for sharing one by one.
 * ZIP is a convenience for downloading, never passed to a photos share sheet.
 */
export async function buildOutput({width,paint,pages,mode,format='portrait',reduced=false,
  name='Scrollink',signal,onProgress,reader,skipAlbumZip=false}) {
  checkAbort(signal);
  if (!pages.length||!['long','slices','pdf'].includes(mode)) throw new Error('请重新选择导出格式。');
  const base=safeStem(name), multi=mode==='slices'&&pages.length>1;
  const output=pages.map(page=>outputPage(page,{mode,format,reduced}));
  const total=output.reduce((n,p)=>n+p.pixelWidth*p.pixelHeight,0);
  if (!Number.isSafeInteger(total)||total>153600000) throw new RangeError('输出内容过大，建议选择 50% 尺寸。');
  if (total>34000000 && typeof CompressionStream!=='function') {
    throw new RangeError('当前浏览器缺少压缩支持，请选择 50% 尺寸或使用新版浏览器。');
  }
  const source=reader||makeBandReader(width,paint);
  const mat=output.some(page=>!!page.design)?makeMatReader():null;
  const pictures=[],embedded=[];
  let done=0,last=now();
  const digits=Math.max(2,String(output.length).length);
  try {
    for (const [i,page] of output.entries()) {
      const {pixelWidth:w,pixelHeight:h}=page;
      checkAbort(signal);
      // The same native bands for both sizes avoid subpixel rounding drift
      // along anti-aliased decorations on browsers that rasterise by tile.
      const stripRows=page.design
        ? Math.max(1,Math.min(160,Math.floor(160000/page.width)))*2/page.scaleDivisor
        : Math.max(1,Math.min(320,Math.floor(320000/(page.width*page.scaleDivisor))));
      const raster=await encodeRaster({
        width:w,height:h,signal,stripRows,
        read:async (y,rows)=>{
          if (now()-last>28) { await yieldUI();last=now(); }
          checkAbort(signal);
          return pageBand(page,y,rows,width,source.read,mat);
        },
        onProgress:f=>onProgress?.(((done+f*w*h)/total)*(multi?0.92:0.98),i+1)
      });
      done+=w*h;
      if (mode==='pdf') embedded.push(raster);
      else {
        const suffix=multi?'-'+String(i+1).padStart(digits,'0'):'';
        pictures.push({name:base+suffix+'.png',blob:pngFile(raster),width:w,height:h});
      }
    }
    checkAbort(signal);
    let file;
    if (mode==='pdf') file={name:base+'.pdf',blob:pdfFile(embedded)};
    else if (multi&&skipAlbumZip) file=null;
    else if (multi) {
      const blob=await zipFile(pictures,{
        signal,onProgress:p=>onProgress?.(0.92+p*0.08,output.length)
      });
      file={name:base+'.zip',blob};
    } else file=pictures[0];
    checkAbort(signal);
    onProgress?.(1,output.length);
    return {file,pictures};
  } finally { mat?.dispose(); if (!reader) source.dispose(); }
}

/** A filename edit must not rerasterize a screenshot. Single-file downloads
 * reuse the existing Blob. Only ZIP's UTF-8 directory references need rebuilding.
 */
export async function retitleOutput(output,name,{signal,onProgress}={}) {
  checkAbort(signal);
  const base=safeStem(name);
  const {file,pictures}=output;
  const ext=pictures.length>1?'zip':pictures.length?'png':'pdf';
  const full=base+'.'+ext;
  if(file?.name===full) return output;
  if(!pictures.length) return {file:{...file,name:full},pictures};
  if(pictures.length===1) {
    const picture={...pictures[0],name:full};
    return {file:picture,pictures:[picture]};
  }
  const digits=Math.max(2,String(pictures.length).length);
  const renamed=pictures.map((item,i)=>({...item,name:base+'-'+String(i+1).padStart(digits,'0')+'.png'}));
  const blob=await zipFile(renamed,{signal,onProgress});
  return {file:{name:full,blob},pictures:renamed};
}
