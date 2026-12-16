/**
 * Compare a high-contrast line of artwork across e.g. white and green
 * chat backgrounds. This is a secondary, manual-review path. No OCR.
 * Different scales, rotations or rendering modes may prevent a match. Compare strips separately so one changed digit matters.
 */
function luminance(data,pixels) {
  const out=new Uint8Array(pixels)
  for(let i=0,k=0;i<pixels;i++,k+=4)out[i]=(2*data[k]+5*data[k+1]+data[k+2]+4)>>3
  return out
}
const boundedShift=(l,c,r)=>l+r-2*c>=-1e-6?0:Math.max(-.55,Math.min(.55,.5*(l-r)/(l+r-2*c)))
export function placeInk(data,w,h,stride){
  if(w<20||h<10||h>110||w>600||w*h>28000||w<h*1.6||w>h*17)return null
  const gray=luminance(data,w*h),edge=[]
  for(let x=0;x<w;x++)edge.push(gray[x],gray[w*(h-1)+x])
  edge.sort((a,b)=>a-b)
  const bg=edge[w],sign=bg>132?1:-1
  if(edge.filter(v=>Math.abs(v-bg)<20).length<w*1.45)return null
  let peak=0,ink=0,flat=0
  const template=new Float32Array(w*h)
  for(let n=0;n<gray.length;n++){
    const amount=Math.max(0,(bg-gray[n])*sign-5)
    template[n]=amount
    peak=Math.max(peak,amount)
    if(amount>=54)ink++
    if(amount<=10)flat++
  }
  if(peak<80||ink<Math.max(22,.045*w*h)||flat<.28*w*h||ink>.56*w*h)return null
  // A tight manual crop may shave a sliver from punctuation which follows
  // a code. Ignore ONLY blank side padding and a short disconnected mark
  // in the lower half that touches the outermost edge, never a whole digit.
  const margin=Math.min(9,Math.floor(w*.065),Math.floor(h*.2))
  function boundary(reverse){
    let first=0,last=-1,top=h,bottom=0
    for(let j=0;j<margin;j++){
      const x=reverse?w-j-1:j
      let occupied=false
      for(let y=1;y<h-1;y++)if(template[y*w+x]>peak*.32){
        occupied=true;top=Math.min(top,y);bottom=Math.max(bottom,y)
      }
      if(!occupied){
        if(last<0)first=j+1
        else if(j-last>=2)break
      }else last=j
    }
    const clipped=first<=1&&last>=0&&last+2<margin&&top>=h*.49&&bottom-top<h*.21
    return Math.max(1,clipped?last+2:first-1)
  }
  const left=boundary(false),right=w-boundary(true)
  const count=Math.max(4,Math.min(13,Math.round(2.5*w/h)))
  const anchors=[],grounds=[]
  for(let k=0;k<count;k++){
    let high=-1,low=Infinity,fg=0,empty=0
    for(let x=Math.max(left,Math.floor(k*w/count));x<Math.min(right,Math.floor((k+1)*w/count));x++){
      for(let y=1;y<h-1;y++){
        const i=y*w+x
        const s=(4*template[i]+template[i-1]+template[i+1]+template[i-w]+template[i+w])/8
        if(s>high){high=s;fg=y*stride+x}
        if(s<low){low=s;empty=y*stride+x}
      }
    }
    if(low<16)grounds.push(empty)
    if(high>peak*.32)anchors.push({offset:fg,score:high})
  }
  if(anchors.length<4||grounds.length<4)return null
  anchors.sort((a,b)=>b.score-a.score)
  // Test a sparse, uniformly distributed grid before dense comparison.
  const sparse=[],step=Math.max(1,Math.ceil(Math.sqrt(w*h/140)))
  for(let y=1;y<h-1;y+=step)for(let x=left;x<right;x+=step)
    sparse.push([y*stride+x,template[y*w+x]])
  return {w,h,stride,template,anchors,grounds,sign,sparse,peak,bg,left,right,checks:0}
}
function similarity(data,o,d){
  const {w,h,stride:s,template:t,sign,sparse,grounds,left,right}=d
  let floor=0,min=255,max=0
  for(const k of grounds){
    const v=data[o+k]
    floor+=v
    if(v<min)min=v
    if(v>max)max=v
  }
  const bg=(floor-min-max)/(grounds.length-2)
  if(Math.abs(bg-d.bg)>102)return 0
  let sa=0,sb=0,ab=0
  for(let n=0;n<sparse.length;n++){
    const p=sparse[n],a=p[1],b=Math.max(0,sign*(bg-data[o+p[0]])-5)
    sa+=a*a;sb+=b*b;ab+=a*b
  }
  if(!sa||!sb||ab*ab<.45*sa*sb)return 0
  // Excessive repeated texture can make every shift look plausible; avoid
  // spending an entire frame checking duplicate alignments of one tile.
  if(++d.checks>Math.ceil(4_000_000/(w*h))+200)return 0
  // A single translation for the whole string, never per character.
  let l=0,r=0,u=0,b=0,c=0,aa=0,bb=0
  for(let y=1;y<h-1;y++)for(let x=left;x<right;x++){
    const j=y*w+x,i=o+y*s+x
    const a=t[j],v=Math.max(0,sign*(bg-data[i])-5)
    aa+=a*a;bb+=v*v;c+=a*v
    l+=a*Math.max(0,sign*(bg-data[i-1])-5)
    r+=a*Math.max(0,sign*(bg-data[i+1])-5)
    u+=a*Math.max(0,sign*(bg-data[i-s])-5)
    b+=a*Math.max(0,sign*(bg-data[i+s])-5)
  }
  const cos=c/Math.sqrt(aa*bb)
  if(!(cos>.69))return 0
  const dx=boundedShift(l,c,r),dy=boundedShift(u,c,b)
  const xSign=dx>0?1:-1,ySign=dy>0?1:-1
  const q=Math.abs(dx)/2,p=Math.abs(dy)/2,amp=Math.sqrt(aa/bb)
  const e00=(1-p)*(1-q),ex=(1-p)*q,ey=p*(1-q),exy=p*q
  const tile=Math.max(3,Math.ceil(h*.29))
  let energy=0,error=0,worst=0,hot=0
  for(let x0=left;x0<right;x0+=tile){
    const end=Math.min(x0+tile,right)
    let sum=0,diff=0
    for(let y=1;y<h-1;y++)for(let x=x0;x<end;x++){
      const j=y*w+x,i=o+y*s+x
      const a=e00*t[j]+ex*t[j-xSign]+ey*t[j-ySign*w]+exy*t[j-xSign-ySign*w]
      const v=e00*data[i]+ex*data[i+xSign]+ey*data[i+ySign*s]+exy*data[i+xSign+ySign*s]
      const z=amp*Math.max(0,sign*(bg-v)-5)
      sum+=a*a+z*z
      const delta=Math.max(0,Math.abs(a-z)-5)
      hot=Math.max(hot,delta)
      diff+=delta*delta
    }
    energy+=sum;error+=diff
    worst=Math.max(worst,diff/(sum+d.peak*d.peak*h*.24))
  }
  const mean=error/energy
  // Bound the worst cell as well as the average. A distinctive last
  // stroke must not disappear in the rest of a long, identical line.
  const measure=mean+.8*Math.max(0,worst-mean*1.7)
  return hot>d.peak*.40?0:1-measure
}
export function inkBand(rgba,rows,d,startRow,fn){
  d.checks=0
  const {w,h,stride:s,anchors,grounds,sign}=d
  const g=luminance(rgba,(rows+h-1)*s)
  const a=anchors[0].offset,b=anchors[1].offset,e=grounds[0]
  const min=Math.min(52,anchors[0].score*.30)
  const allowed=Math.floor(anchors.length*.31)
  for(let y=0;y<rows;y++){
    if(!startRow(y))break
    seek:for(let x=0,i=y*s;x<=s-w;x++,i++){
      const base=g[i+e]
      if((base-g[i+a])*sign<min&&(base-g[i+b])*sign<min)continue
      let misses=0
      for(let k=0;k<anchors.length;k++){
        const anchor=anchors[k]
        if((base-g[i+anchor.offset])*sign<anchor.score*.22&&++misses>allowed)continue seek
      }
      const value=similarity(g,i,d)
      if(value>.973)fn(x,y,value)
    }
  }
}
