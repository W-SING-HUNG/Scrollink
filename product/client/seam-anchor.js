/**
 * Two-point registration, for uncertain joins. A human points at the same
 * line in each image. Only a small neighbourhood can be corrected, and the
 * suggestion is never accepted without a review. It is NOT an automatic
 * registration and must never be used to propagate masks between frames.
 */
const BINS=96;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const invalid=reason=>({valid:false,reason});
const show=(n)=>n.toLocaleString('zh-CN');

/** Extract a narrow, local luminance strip, excluding mask pixels plus a
 * safety rim. The UI draws original-resolution opaque masks before scaling.
 * The same sentinel is used for both point and surrounding-context probes. */
function localRows(frame,y,half,masks) {
  const {width,height}=frame;
  const first=Math.max(0,y-half),last=Math.min(height,y+half+1);
  const n=last-first;
  const data=frame.data?frame.data.subarray(first*width*4,last*width*4):
    frame.canvas.getContext('2d').getImageData(0,first,width,n).data;
  const luminance=new Float32Array(n*BINS);
  const lo=new Int32Array(BINS),hi=new Int32Array(BINS);
  for(let i=0;i<BINS;i++){
    lo[i]=Math.floor(i*width/BINS);
    hi[i]=Math.max(lo[i]+1,Math.floor((i+1)*width/BINS));
  }
  for(let j=0;j<n;j++){
    for(let i=0;i<BINS;i++){
      let sum=0;
      for(let p=(j*width+lo[i])*4,end=(j*width+hi[i])*4;p<end;p+=4){
        const alpha=data[p+3]/255;
        sum+=alpha*(.237*data[p]+.677*data[p+1]+.086*data[p+2])+255*(1-alpha);
      }
      luminance[j*BINS+i]=sum/(hi[i]-lo[i]);
    }
  }
  for(const m of masks||[]){
    const x0=clamp(Math.floor((m.x-1)*BINS/width),0,BINS);
    const x1=clamp(Math.ceil((m.x+m.w+1)*BINS/width),0,BINS);
    const y0=Math.max(0,Math.floor(m.y-first)-1),y1=Math.min(n,Math.ceil(m.y+m.h-first)+1);
    for(let j=y0;j<y1;j++)luminance.fill(-1,j*BINS+x0,j*BINS+x1);
  }
  // Signed, clipped vertical gradients ignore large constant or slowly
  // changing backgrounds. A pixel is not evidence when either row is hidden.
  const lines=new Int16Array(n*BINS);
  for(let i=BINS;i<lines.length-BINS;i++){
    const a=luminance[i-BINS],b=luminance[i+BINS];
    if(a<0||b<0||luminance[i]<0)lines[i]=-512;
    else lines[i]=Math.abs(a-b)<5?0:clamp(Math.round(a-b),-52,52);
  }
  return {first,last,lines};
}

function evidence(a,b,top,bottom,half) {
  const start=Math.max(-half,a.first+1-top,b.first+1-bottom);
  const stop=Math.min(half+1,a.last-1-top,b.last-1-bottom);
  let aa=0,bb=0,ab=0,rows=0,detail=0;
  for(let j=start;j<stop;j++){
    const p=(j+top-a.first)*BINS,q=(j+bottom-b.first)*BINS;
    let row=0;
    for(let i=3;i<BINS-3;i++){
      const x=a.lines[p+i],y=b.lines[q+i];
      if(x===-512||y===-512)continue;
      aa+=x*x;bb+=y*y;ab+=x*y;
      if(Math.abs(x)>12&&Math.abs(y)>12&&x*y>0)row++;
    }
    if(row>=3)rows++;
    detail+=row;
  }
  const cc=aa&&bb?ab/Math.sqrt(aa*bb):0;
  return {cc,energy:Math.min(aa,bb),rich:rows>=6&&detail>=58&&stop-start>=12};
}

/** Exact copies of an attachment sometimes occur in otherwise unrelated
 * conversations. Check at most two other narrow bands of the proposed
 * overlap, away from both the pointed region and likely fixed controls.
 * One agreement outside the selected detail is required, and a strong
 * disagreement vetoes that evidence. Neither is a global registration. */
function surroundingEvidence(a,b,i,j,bounds,masks) {
  const d=i-j,w=a.width,r=clamp(Math.round(w*.045),13,51);
  const lo=Math.max(1,Math.ceil(.27*w),(bounds?.top||0)+1-d);
  const hi=Math.min(b.height-(bounds?.bottom||0)-1,a.height-d-Math.ceil(.26*w));
  if(hi-lo<2*r+1)return 'local';
  let supported=false;
  for(const c of [lo+r,hi-r]){
    if(Math.abs(c-j)<Math.max(2*r,w*.12))continue;
    const upper=localRows(a,c+d,r+1,masks.get(a.id));
    const lower=localRows(b,c,r+1,masks.get(b.id));
    const s=evidence(upper,lower,c+d,c,r);
    if(s.energy>130000&&s.cc<.25)return 'conflict';
    if(s.energy>50000&&s.cc>.59&&s.rich)supported=true;
  }
  return supported?'supported':'local';
}

export function pointGuide(frames,points,bounds,maskMap=new Map()) {
  const [a,b]=frames||[],[i,j]=points||[];
  if(!a||!b||a.width!==b.width)return invalid('两图宽度不同，无法按同一行对齐。');
  if(![i,j].every(Number.isSafeInteger))return invalid(i==null&&j==null?
    '分别点两张图里相同的一行文字或图案。':i==null?'再点上图里的同一行。':'再点下图里的同一行。');
  const minA=(bounds?.top||0)+1,maxB=b.height-(bounds?.bottom||0)-1;
  if(i<minA||i>=a.height||j<1||j>maxB)return invalid('该位置已超出可保留范围，请换一行。');
  if(i<=j||i-j+b.height<=a.height)return invalid('点位顺序不对。请避开固定栏，或检查截图顺序。');
  const radius=Math.max(3,Math.min(52,Math.round(a.width*.053)));
  const half=Math.max(22,Math.min(105,Math.round(a.width*.102)));
  const lo=Math.max(1,j-radius),hi=Math.min(j+radius,maxB,i-1,i+b.height-a.height-1);
  let refined=null,context=null;
  if(a.width>=32){
    try{
      const upper=localRows(a,i,half+1,maskMap.get(a.id));
      const lower=localRows(b,j,half+radius+1,maskMap.get(b.id));
      const scores=[];
      for(let y=lo;y<=hi;y++)scores.push({...evidence(upper,lower,i,y,half),y});
      scores.sort((l,r)=>r.cc-l.cc||Math.abs(l.y-j)-Math.abs(r.y-j));
      const best=scores[0],runner=scores.find(s=>Math.abs(s.y-best.y)>2);
      // No arbitrary choice between repeated glyphs or uniform bands.
      if(best?.rich&&best.cc>.76&&(!runner||best.cc-runner.cc>.08)){
        context=surroundingEvidence(a,b,i,best.y,bounds,maskMap);
        if(context==='supported')refined=best.y;
      }
    }catch{/* No access to the local band: offer a manual preview only. */}
  }
  const result=y=>({cutBefore:a.height-i,cutAfter:y});
  return {valid:true,disputed:context==='conflict',local:context==='local',manual:result(j),aligned:refined==null?null:result(refined),delta:refined==null?null:refined-j};
}

/** An explicit, reversible proposal for the join editor, never a new link. */
export function readPointGuide(guide,snap=true) {
  if(!guide?.valid)return {text:guide?.reason||'请重新选择。',cuts:null};
  const corrected=snap&&guide.aligned;
  const cuts=corrected||guide.manual;
  const amount='共裁 '+show(cuts.cutBefore+cuts.cutAfter)+'\u00a0px';
  const text=corrected?(guide.delta?'下图微调 '+Math.abs(guide.delta)+'\u00a0px，':'两处细节吻合，'):
    guide.disputed?'局部相似，别处不一致。仅按点位试拼。':
    guide.local?'仅局部相似，未微调。请核对前后文。':
    !guide.aligned?'未找到明确重合，仅按点位试拼。':'按点位试拼，';
  return {text:text+amount,cuts,warning:!guide.aligned};
}

/** Use a strict range for each editor. The first row retained below must
 * exist and the upper frame must contribute at least one row above it. */
export function pointLimits(frames,bounds) {
  return [
    {lo:(bounds.top||0)+1,hi:frames[0].height-1},
    {lo:1,hi:frames[1].height-(bounds.bottom||0)-1}
  ];
}
