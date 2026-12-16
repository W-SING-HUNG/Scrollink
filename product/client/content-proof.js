/**
 * Independent veto on a registration that has already passed. This audit
 * never supplies a new translation. It receives the same width-reduced
 * analysis strips as the matcher, not user pixels at source resolution.
 * A large shared illustration must not outvote a local text change.
 */
export function contentProof(a,b,{d,lo,hi},width,sparse=false) {
  const W=width,A=a.pixels,B=b.pixels;
  const from=Math.max(1,lo,1-d),to=Math.min(a.n-d-1,b.n-1,hi);
  const n=to-from, height=Math.min(a.n,b.n);
  if(n<10)return null;
  const edge=Math.max(3,Math.min(42,Math.ceil(n*.08)));
  const histogram=n<height*.20?new Uint32Array(32):null;
  const band=new Uint16Array(W*8),columns=new Uint16Array(W);
  const altered=sparse?new Uint16Array(W):null;
  let peak=0,strongest=0,dense=0,spread=0;
  for(let j=from;j<to;j++){
    const outside=j<from+edge||j>=to-edge;
    if(outside&&!histogram)continue;
    let sharp=0;
    for(let x=3;x<W-3;x++){
      const p=(j+d)*W+x,q=j*W+x;
      if(histogram)histogram[A[p]>>>3]++;
      if(outside)continue;
      // Some source pairs were independently resized. Permit equivalent
      // comparisons at the two adjacent quarter-row phases. Count remaining
      // disagreement after suppressing typical low-end codec noise.
      const delta=A[p]-B[q];
      const diff=Math.round(Math.min(Math.abs(delta),
        Math.abs(3*delta+A[p-W]-B[q+W])*.25,
        Math.abs(3*delta+A[p+W]-B[q-W])*.25));
      const val=Math.max(0,diff-14),slot=(j%8)*W+x;
      columns[x]+=val-band[slot];
      band[slot]=val;
      if(x>3)peak=Math.max(peak,columns[x]+columns[x-1]);
      strongest=Math.max(strongest,diff);
      if(diff>=30){
        sharp++;
        if(altered && ++altered[x]===4)spread++;
      }
    }
    if(sharp>=4)dense++;
  }
  // Real stationary wallpaper appears at different translated locations on
  // most rows. Only the sparse matcher independently verifies that case.
  // A single badge can cover several rows in a short overlap. It does
  // not qualify as a wallpaper unless changes also span many columns.
  const wallpaper=sparse && dense>(n-edge*2)*.34 && spread>(W-6)*.44;
  if(!wallpaper && peak>=140 && strongest>55){
    return '相似区域内有局部变动。已完整保留两张，请核对接缝。';
  }
  // A short strip containing mostly two widely separated flat tones may be
  // a repeated decoration. Prefer review to assuming document continuity.
  if(histogram && !sparse){
    let best=-1,first=0,second=0;
    for(let i=1;i<31;i++){
      const amount=histogram[i-1]+histogram[i]+histogram[i+1];
      if(amount>first){best=i;first=amount;}
    }
    for(let i=1;i<31;i++)if(Math.abs(i-best)>=11){
      second=Math.max(second,histogram[i-1]+histogram[i]+histogram[i+1]);
    }
    const cells=(W-6)*n;
    if(second>cells*.16 && first+second>cells*.85){
      return '重叠处主要是相似图形，已保留完整图片。请核对接缝。';
    }
  }
  return null;
}
