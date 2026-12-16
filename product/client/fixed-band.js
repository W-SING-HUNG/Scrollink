/**
 * Optional second check for propagating a mask within matched fixed chrome.
 * The caller checks the geometry against a registered top/bottom band first.
 * The test only reads the selected patch. No frame data is retained.
 */
function patch(frame,x,y,w,h){
  if (y<0 || y+h>frame.height || x<0 || x+w>frame.width) return null;
  if (frame.canvas?.getContext) {
    const ctx=frame.canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx || ctx.isContextLost?.()) return null;
    return ctx.getImageData(x,y,w,h).data;
  }
  if(frame.data?.length!==frame.width*frame.height*4) return null;
  const out=new Uint8ClampedArray(w*h*4);
  for(let j=0;j<h;j++){
    const p=((y+j)*frame.width+x)*4;
    out.set(frame.data.subarray(p,p+4*w),j*w*4);
  }
  return out;
}

function compare(a,b,{x,y,w,h},atBottom=false){
  if(!a || !b || a.width!==b.width || ![x,y,w,h].every(Number.isInteger) ||
      w<6 || h<6 || w*h>256000) return false;
  const by=atBottom?y+b.height-a.height:y;
  let A,B;
  try { A=patch(a,x,y,w,h); B=patch(b,x,by,w,h); }
  catch { return false; }
  if(!A || !B) return false;
  let min=255,max=0,total=0,colors=0,n=0;
  // Mean error alone misses a single different digit in a wide title. Check
  // 2x2 luma/chroma peaks as well as each 8x8 block. Allow modest codec noise.
  for(let yo=0;yo<h;yo+=8) for(let xo=0;xo<w;xo+=8){
    let block=0, count=0;
    for(let j=yo;j<Math.min(yo+8,h);j+=2) for(let i=xo;i<Math.min(xo+8,w);i+=2){
      const row=Math.min(h-2,j), col=Math.min(w-2,i);
      let r=0,g=0,b=0,lum=0;
      for(let y0=row;y0<row+2;y0++) for(let x0=col;x0<col+2;x0++){
        const k=(y0*w+x0)*4;
        if(A[k+3]!==255 || B[k+3]!==255)return false;
        r+=A[k]-B[k]; g+=A[k+1]-B[k+1]; b+=A[k+2]-B[k+2];
        lum+=2*A[k]+5*A[k+1]+A[k+2];
      }
      const luma=Math.abs(2*r+5*g+b)/32;
      const chroma=Math.max(Math.abs(r-g),Math.abs(b-g))/4;
      if(luma>36 || chroma>42) return false;
      min=Math.min(min,lum/32);max=Math.max(max,lum/32);
      block+=luma; count++; colors+=chroma; n++;
    }
    if(block>count*12)return false;
    total+=block;
  }
  return max-min>=24 && total<=n*3.6 && colors<=n*6;
}

// Source frames are immutable over a document's lifetime. Memoize only small
// booleans keyed by their identity, never selected pixels or image data.
const cached = new WeakMap();
export function sameBandPatch(a,b,box,atBottom=false) {
  if (!a || !b || !box || typeof a!=='object' || typeof b!=='object') return false;
  const {x,y,w,h}=box;
  if (![x,y,w,h].every(Number.isInteger) || w<6 || h<6 || w*h>256000) return false;
  let pairs=cached.get(a);
  if(!pairs){ pairs=new WeakMap();cached.set(a,pairs); }
  let recent=pairs.get(b);
  if(!recent){ recent=new Map();pairs.set(b,recent); }
  const key=[x,y,w,h,Number(!!atBottom)].join(':');
  if(recent.has(key)) return recent.get(key);
  const ok=compare(a,b,box,atBottom);
  if(recent.size>=160) recent.delete(recent.keys().next().value);
  recent.set(key,ok);
  return ok;
}
