/**
 * Sparse foreground verification for chat wallpaper. Operates on the same
 * horizontally reduced luminance strips as the full-row registration path.
 * No hidden source pixels are ever synthesized or blended into the result.
 */
// Keep the width shared with the primary strip reader.
export const STRIP_WIDTH=96;
const W=STRIP_WIDTH;
const stepFor=n=>Math.min(4,Math.max(1,Math.round(n/850)));
// Signed vertical edges within a 12-cell horizontal window produce a short
// descriptor of a text stroke. Repeated descriptors are intentionally capped:
// they add little information and a busy texture must not exhaust memory.
function landmarks({pixels:p,n},step){
  const hop=step*W, found=new Map();
  for(let y=step;y<n-step;y++){
    let up=0,down=0;
    for(let x=3;x<W-3;x++){
      const i=y*W+x,v=p[i-hop]-p[i+hop];
      up=((up<<1)|Number(v>38))&4095;
      down=((down<<1)|Number(v< -38))&4095;
      if(x<14||(x-14)%4||!up||!down)continue;
      const active=up|down,rest=active&(active-1);
      if(!(rest&(rest-1)))continue;
      const key=up+(down<<12)+(x<<24);
      const rows=found.get(key);
      if(rows){if(rows.length<4) rows.push(y);}
      else {
        if(found.size>=24000)return null;
        found.set(key,[y]);
      }
    }
  }
  return found;
}
// Require a single motion supported by many one-to-one landmarks, spread
// over the document in both axes. A single avatar must not decide the join.
function vote(a,b,n,step){
  const A=landmarks(a,step);
  if(!A||A.size<40)return null;
  const B=landmarks(b,step);
  if(!B||B.size<40)return null;
  const scores=new Float32Array(a.n+b.n);
  for(const [key,I] of A){
    const J=B.get(key);
    if(!J||I.length>=4||J.length>=4)continue;
    const weight=1/(I.length*J.length);
    for(const i of I)for(const j of J)if(i!==j)scores[i-j+b.n]+=weight;
  }
  let winner=0;
  for(let k=1;k<scores.length;k++)if(scores[k]>scores[winner])winner=k;
  const d=winner-b.n,score=scores[winner];
  if(d<Math.max(12,n*.02)||d+b.n<=a.n||a.n-d<n*.18||score<Math.max(45,n*.05))return null;
  let runner=0;
  for(let k=1;k<scores.length;k++)if(Math.abs(k-winner)>2)runner=Math.max(runner,scores[k]);
  if(runner>score*.22)return null;
  const columns=new Set(),rows=new Set();
  let unique=0;
  for(const [key,I] of A){
    const J=B.get(key);
    if(I.length===1&&J?.length===1&&I[0]-J[0]===d){
      columns.add((key>>>24)>>3);rows.add(J[0]);unique++;
    }
  }
  if(columns.size<5||rows.size<Math.max(14,n*.019)||unique<Math.max(35,n*.04))return null;
  const ys=Array.from(rows).sort((p,q)=>p-q),tail=Math.floor(ys.length*.12);
  if(ys.at(-tail-1)-ys[tail]<n*.09)return null;
  return {d,margin:1-runner/score};
}
function strength(src,i,hop){
  return Math.max(Math.abs(src[i-hop]-src[i+hop]),Math.abs(src[i-1]-src[i+1]),
    Math.abs(src[i]-src[i-hop]),Math.abs(src[i]-src[i+hop]));
}
function moving(a,b,i,k){
  return i>=b.length-k||Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i-k]-b[i-k]),
    Math.abs(a[i+k]-b[i+k]),Math.abs(a[i-1]-b[i-1]),Math.abs(a[i+1]-b[i+1]))>22;
}
// Verify every high-contrast moving edge, not only those that voted for d.
// Compare local gradient directions rather than raw colour: a stationary
// wallpaper changes the brightness and antialiasing underneath the same text.
function foreground(a,b,d,top,bottom,n,step){
  const A=a.pixels,B=b.pixels,k=W*step;
  const begin=Math.max(top,step),stop=Math.min(a.n-d,b.n)-Math.max(step,bottom);
  if(stop-begin<n*.12)return null;
  let active=0,good=0,miss=0,strong=0,badRows=0,lo=Infinity,hi=0;
  for(let j=begin;j<stop;j++){
    let hit=0,bad=0;
    for(let x=4;x<W-4;x++){
      const p=(j+d)*W+x,q=j*W+x;
      const left=strength(A,p,k),right=strength(B,q,k);
      if(!((left>=105&&moving(A,B,p,k))||(right>=105&&moving(B,A,q,k))))continue;
      active++;
      const av=A[p],bv=B[q];
      const ax=av-A[p-1],ay=av-A[p+1],az=av-A[p-k],aw=av-A[p+k];
      const bx=bv-B[q-1],by=bv-B[q+1],bz=bv-B[q-k],bw=bv-B[q+k];
      const powerA=ax*ax+ay*ay+az*az+aw*aw;
      const powerB=bx*bx+by*by+bz*bz+bw*bw;
      const dot=ax*bx+ay*by+az*bz+aw*bw;
      const ratio=Math.min(powerA,powerB)/Math.max(powerA,powerB);
      const cosine2=dot*Math.abs(dot)/Math.max(1,powerA*powerB);
      if(cosine2>=.925&&ratio>=.22)hit++;
      else if(cosine2<.53||ratio<.08)bad++;
    }
    good+=hit;miss+=bad;
    if(hit>=5&&hit>bad*2){strong++;lo=Math.min(lo,j);hi=j+1;}
    else if(bad>=5&&bad>hit)badRows++;
  }
  const precision=good/(good+miss);
  if(good<Math.max(165,n*.27)||strong<Math.max(13,n*.019)||badRows>strong*.16||
      precision<.83||good/active<.48||hi-lo<n*.1)return null;
  return {d,lo,hi,precision};
}
export function matchForeground(a,b,top,bottom){
  const n=Math.min(a.n,b.n);
  if(n<240||n>5000||Math.max(a.n,b.n)>n*1.12||Math.max(top,bottom)<n*.025)return null;
  const step=stepFor(n),lead=vote(a,b,n,step);
  if(!lead)return null;
  const result=foreground(a,b,lead.d,top,bottom,n,step);
  return result?{...result,confidence:+(.60*result.precision+.40*lead.margin).toFixed(3)}:null;
}

// A repeated avatar at the same y-coordinate can be mistaken for a taller
// header. Translate the foreground by d; if another matching feature begins
// before the estimated bar ends, include it in the shared source interval.
export function refineBands(a,b,d,top,bottom){
  const stop=Math.min(a.n-d,b.n);
  const step=stepFor(Math.min(a.n,b.n)),k=step*W;
  const A=a.pixels,B=b.pixels;
  function bound(size,lower){
    let first=-1,count=0;
    for(let t=step;t<Math.min(stop-step,size+step*4);t++){
      const j=lower?stop-1-t:t;
      let hit=0,bad=0;
      for(let x=4;x<W-4;x++){
        const p=(j+d)*W+x,q=j*W+x;
        const left=strength(A,p,k),right=strength(B,q,k);
        if(Math.max(left,right)<75)continue;
        if(Math.min(left,right)>=50&&Math.abs(A[p]-B[q])<14&&
           Math.abs(A[p-k]-B[q-k])+Math.abs(A[p+k]-B[q+k])<40)hit++;
        else bad++;
      }
      if(hit>=3&&bad<=Math.max(16,hit*3)){
        if(first<0||t-first>step*8){first=t;count=0;}
        if(++count>=2)return Math.max(0,Math.min(size,first-6*step));
      }
    }
    return size;
  }
  return {top:bound(top,false),bottom:bound(bottom,true)};
}
