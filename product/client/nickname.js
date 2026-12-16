// Detect a repeated text pattern in the small gap between an avatar and
// its speech bubble. No text decoding, identity inference or network access.
import { readPatch, scanProgress } from './privacy.js';

const clamp = (v,a,b) => Math.max(a,Math.min(v,b));

// A bubble must have a clear, near-flat top strip separated from the
// previous background. Never treat the first words in the bubble as a name.
function bubbleTop(gray, w, h, origin, d) {
  const reach = Math.max(2, Math.round(d*0.047));
  const span = Math.round(d*0.68);
  let best = 0, line = -1;
  for (let y = origin+Math.round(0.32*d); y <= origin+Math.round(0.68*d) && y+reach<h; y++) {
    for (const f of [0.49,0.74,1.04]) {
      const start = Math.round(f*d);
      if (start+span > w) continue;
      const before = (y-reach)*w+start, after = (y+reach-1)*w+start;
      let a=0, b=0;
      for (let x=0;x<span;x++) { a+=gray[before+x]; b+=gray[after+x]; }
      a/=span;b/=span;
      if (Math.abs(b-a)<6) continue;
      let diff=0, devA=0, devB=0;
      const sign = b>a ? 1 : -1;
      for (let x=0;x<span;x++) {
        const p=gray[before+x], q=gray[after+x];
        devA+=Math.abs(p-a);
        devB+=Math.abs(q-b);
        if ((q-p)*sign>=5) diff++;
      }
      if (diff<span*0.70 || devA>span*12 || devB>span*7) continue;
      const score=Math.min(24,Math.abs(b-a))-0.4*devA/span-devB/span-8*Math.abs((y-origin)/d-0.5);
      if (score>best) { best=score;line=y; }
    }
  }
  return line;
}

// Robust local luminance quantiles around the expected label start.
// Avoid confusing a bright or dark chat wallpaper with the letters.
function strokeMap(gray,w,h,d,origin) {
  const values=new Uint8Array(gray.length);
  let bg=0;
  for (const v of gray) bg+=v;
  const invert=bg<127*gray.length;
  const hist=new Uint16Array(256);
  let count=0;
  for (let y=origin;y<origin+Math.round(d*0.35);y++) {
    for(let x=Math.round(0.1*d);x<Math.round(0.94*d);x++) {
      const v=gray[y*w+x];
      hist[invert?255-v:v]++;
      count++;
    }
  }
  let fg=0,ground=0,n=0;
  for(let i=0;i<256;i++) {
    n+=hist[i];
    if(n<count*0.04) fg=i;
    if(n<count*0.85) ground=i;
  }
  if(ground-fg<46)return null;
  const t=fg+0.34*(ground-fg);
  const contrast=new Uint8Array(gray.length);
  for(let i=0;i<gray.length;i++) {
    const v=invert?255-gray[i]:gray[i];
    values[i]=clamp(Math.round(140*(t-v)/(ground-fg)+16),0,100);
    contrast[i]=clamp(Math.round((ground-v)*120/(ground-fg)-17),0,100);
  }
  return {values,contrast};
}

function extract(layout, item, avatarIndex) {
  if (item?.kind!=='avatar'||!(Number.isInteger(item.groupId)&&item.groupId>=0)) return null;
  const {x,y,w,h}=item;
  if (![x,y,w,h].every(Number.isInteger)||x<0||y<0||w<18||h<18||
      x+w>layout.width*0.265||y+h>layout.height||Math.abs(w-h)>0.20*Math.max(w,h)) return null;
  const pad=Math.max(3, Math.ceil(layout.width/230));
  const d=Math.round((w+h)/2-2*pad);
  if (d<15||d>0.18*layout.width) return null;
  const x0=x+w, y0=Math.max(0,y-Math.ceil(d*0.1));
  const ww=Math.min(layout.width-x0, Math.ceil(d*4.6)), hh=Math.min(layout.height-y0,Math.ceil(d*1.03));
  const origin=y+pad-y0;
  const raw=readPatch(layout,x0,y0,ww,hh);
  const gray=new Uint8Array(ww*hh);
  for (let i=0;i<gray.length;i++) gray[i]=(2*raw[i*4]+5*raw[i*4+1]+raw[i*4+2])>>3;
  const edge=bubbleTop(gray,ww,hh,origin,d);
  if(edge<0) return null;
  const field=strokeMap(gray,ww,hh,d,origin);
  if (!field) return null;
  const {values:ink,contrast}=field;
  const stop=edge-Math.max(1,Math.round(d*0.045));
  const maxGap=Math.max(3,Math.round(d*0.19));
  let first=-1,last=-1,top=hh,bottom=0,mass=0;
  for (let i=Math.floor(d*0.06);i<ww;i++) {
    let a=hh,b=0,n=0;
    for(let j=Math.max(0,origin-Math.round(d*0.10));j<stop;j++) {
      if(ink[j*ww+i]<17)continue;
      a=Math.min(a,j); b=Math.max(b,j); n++;
    }
    if(n>=Math.max(1,Math.floor(d*0.022))) {
      if(first<0)first=i;
      last=i;top=Math.min(a,top);bottom=Math.max(b,bottom);mass+=n;
    } else if (last>=0&&i-last>maxGap)break;
  }
  const tw=last-first+1, th=bottom-top+1;
  if (first<0 || first>d*0.56 || last>ww-d*0.11 || tw<d*0.12 || th<Math.max(4,d*0.13) ||
      th>d*0.43 || top>origin+d*0.19 || bottom>origin+d*0.47 ||
      mass<tw*th*0.07 || edge-bottom<Math.max(2,d*0.06)) return null;
  // Smooth the stroke field before comparing. Margin is kept in the
  // comparison but never expands into the body of the next message.
  const border=Math.max(2,Math.round(d*0.055));
  const left=first-border, top0=top-border, cols=tw+2*border, rows=th+2*border;
  const map=new Float32Array(cols*rows), sharpInk=new Uint8Array(cols*rows);
  for (let j=0;j<rows;j++) for (let i=0;i<cols;i++) {
    const gx=left+i,gy=top0+j;
    if(gx<1||gy<1||gx>=ww-1||gy>=stop) continue;
    const p=gy*ww+gx;
    sharpInk[j*cols+i]=(contrast[p-ww]+2*contrast[p]+contrast[p+ww])/4;
    map[j*cols+i]=(4*ink[p]+2*(ink[p-1]+ink[p+1]+ink[p-ww]+ink[p+ww])+
      ink[p-ww-1]+ink[p-ww+1]+ink[p+ww-1]+ink[p+ww+1])/16;
  }
  const padding=Math.max(border,Math.ceil(d*0.082));
  const l=Math.max(1,first-padding), t=Math.max(0,top-padding);
  const r=Math.min(ww,last+1+padding), b=Math.min(edge-1,bottom+padding+1);
  return {group:item.groupId,avatarIndex,d,cols,rows,map,sharpInk,tw,th,
    rect:{x:x0+l,y:y0+t,w:r-l,h:b-t}};
}

function patchError(a,b,x0,y0) {
  const e=new Float64Array(a.cols), m=new Float64Array(a.cols);
  let total=0,power=0;
  for (let j=0;j<a.rows;j++) for(let i=0;i<a.cols;i++) {
    const y=j+y0,x=i+x0;
    const p=a.sharpInk[j*a.cols+i],q=x<0||x>=b.cols||y<0||y>=b.rows?0:b.sharpInk[y*b.cols+x];
    const err=(p-q)**2, mass=p*p+q*q;
    m[i]+=mass; e[i]+=err;
    total+=err;power+=mass;
  }
  const span=Math.max(3,Math.round(a.th*0.48));
  let worst=0;
  for (let i=0;i<=a.cols-span;i++) {
    let energy=0,error=0;
    for(let k=i;k<i+span;k++){energy+=m[k];error+=e[k];}
    if (energy < 0.35*power*span/a.tw)continue;
    worst=Math.max(worst,error/energy);
  }
  const average=total/Math.max(1,power);
  // Shared prefixes can dominate the width of a label. An entire differing
  // number or glyph near its end should veto the global match. Compression
  // and fractional resampling, by contrast, usually affect many columns.
  return a.tw>Math.max(2.5*a.th,0.62*a.d) ? worst<=Math.min(0.145,2.4*average+0.028) : worst<=0.22&&average<=0.09;
}
function sameLabel(a,b) {
  const d=Math.min(a.d,b.d);
  if (Math.abs(a.tw-b.tw)>Math.max(d*0.07,a.tw*0.12) ||
      Math.abs(a.th-b.th)>d*0.09 || Math.abs(a.rect.x-b.rect.x)>d*0.16 ||
      Math.abs(a.rect.y-b.rect.y)<d*0.65) return false;
  let best=0, chosen;
  const radius=Math.max(1,Math.min(3, Math.round(d*0.025)));
  const bins=Math.max(1, Math.min(12,Math.round(a.tw/a.th)));
  const cross=new Float64Array(bins), scale=new Float64Array(bins);
  const shifts=[0];
  for(let i=1;i<=radius;i++)shifts.push(-i,i);
  const step=Math.max(1,Math.floor(Math.sqrt(a.cols*a.rows/2800)));
  for (const dy of shifts) for (const dx of shifts) {
    cross.fill(0); scale.fill(0);
    const x0=Math.round((b.cols-a.cols)/2)+dx, y0=Math.round((b.rows-a.rows)/2)+dy;
    for(let j=0;j<a.rows;j+=step) {
      const y=j+y0;
      for(let i=0;i<a.cols;i+=step) {
        const x=i+x0;
        const p=a.map[j*a.cols+i], q=x<0||x>=b.cols||y<0||y>=b.rows ? 0:b.map[y*b.cols+x];
        const bin=Math.floor(i*bins/a.cols);
        scale[bin]+=p*p+q*q;cross[bin]+=2*p*q;
      }
    }
    let total=0,mass=0,worst=1;
    for(let k=0;k<bins;k++) {
      total+=cross[k];mass+=scale[k];worst=Math.min(worst,cross[k]/Math.max(1,scale[k]));
    }
    const candidate=Math.min(total/Math.max(1,mass),worst+0.07);
    if(candidate>best){best=candidate;chosen={x0,y0};}
  }
  if (!chosen || best<0.795) return false;
  if (a.tw<=Math.max(2.5*a.th,0.62*a.d) && best>=0.84) return true;
  return patchError(a,b,chosen.x0,chosen.y0);
}

/**
 * Candidates only. A label must repeat next to the same repeated left
 * artwork and have its own speech-bubble boundary below. The editor leaves
 * all these boxes unchecked until the user reviews them. 0.8 is a review
 * tier, NOT an estimate of recognition accuracy.
 */
export async function suggestNames(layout,items,options={}) {
  const progress=scanProgress(options);
  await progress(0);
  const lines=[];
  for(let i=0;i<items.length;i++) {
    const line=extract(layout,items[i],i);
    if(line)lines.push(line);
    await progress(0.6*(i+1)/items.length);
  }
  const confirmed=new Set();
  for(let i=0;i<lines.length;i++) {
    const a=lines[i];
    if(!confirmed.has(i)) {
      let checks=0;
      for(let j=0;j<lines.length;j++) {
        const b=lines[j];
        if(i===j||a.group!==b.group) continue;
        // A common default icon can accompany hundreds of different names.
        // Keep review responsive; an uncertain location is not auto-applied.
        if(++checks>24) break;
        if(!sameLabel(a,b) || !sameLabel(b,a)) continue;
        confirmed.add(i); confirmed.add(j);
        break;
      }
    }
    if (i+1<lines.length) await progress(0.6+0.4*(i+1)/lines.length);
  }
  const found=[];
  for(let i=0;i<lines.length;i++) {
    if(!confirmed.has(i))continue;
    const {rect:r,avatarIndex}=lines[i];
    const hidden=options.exclude?.some(m=>m.x<=r.x&&m.y<=r.y&&m.x+m.w>=r.x+r.w&&m.y+m.h>=r.y+r.h);
    if(!hidden)found.push({...r,kind:'name',avatarIndex,score:0.8});
  }
  await progress(1);
  return found;
}
