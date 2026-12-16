/*
 * Scrollink | layout and colour. All geometry is in the composited source's
 * pixel space, never the source files'. An outer mat carries all decoration:
 * even at maximum radius, not one source pixel is clipped or painted over.
 */
import {formats,makePages} from './export-plan.js';

export const themes=Object.freeze([
  {key:'aurora',name:'晨雾',base:'#dedffb',ink:'#20234e',accent:'#635bd9',margin:7,radius:5,shadow:true,align:'center'},
  {key:'press', name:'画报',base:'#fbf7ed',ink:'#211f1c',accent:'#e14022',margin:5,radius:0,shadow:false,align:'left'},
  {key:'night', name:'夜航',base:'#121933',ink:'#f7f8ff',accent:'#7da9ff',margin:7,radius:4,shadow:true,align:'left'},
  {key:'soda',  name:'青柠',base:'#deee7f',ink:'#162c29',accent:'#176553',margin:8,radius:6,shadow:true,align:'left'},
  {key:'paper', name:'手账',base:'#f5e9d8',ink:'#362b25',accent:'#a34436',margin:7,radius:1,shadow:true,align:'left'},
  {key:'bloom', name:'花信',base:'#ffdfdf',ink:'#581e41',accent:'#b33368',margin:8,radius:7,shadow:true,align:'center'}
].map(Object.freeze));

const cap=(n,a,b)=>Math.max(a,Math.min(b,n));
const setNumber=(v,def,a,b)=>Number.isFinite(v)?cap(Math.round(v),a,b):def;
const clean=(s,n)=>typeof s==='string'?Array.from(s.slice(0,512)
  .replace(/[\u0000-\u001F\u007F\u2028-\u202E\u2066-\u2069]/gu,' ')
  .replace(/\s+/gu,' ').trim()).slice(0,n).join(''):'';
const hex=(value,def)=>typeof value==='string'&&/^#[a-fA-F0-9]{6}$/.test(value)?value.toLowerCase():def;
const match=k=>themes.find(t=>t.key===k);
// Optional per-work cover. Never create a cover when normalising an older
// project. A cover uses the same author and titles, not a second private copy.
export function normalizeCover(raw){
  if(!raw||!['lead','focus','quote'].includes(raw.kind))return null;
  const f=raw.frame;
  const usable=f&&[f.width,f.height,f.from,f.to].every(Number.isSafeInteger)&&
    f.width>=1&&f.width<=4096&&f.height>=1&&f.height<=2000000&&
    f.from>=0&&f.to>f.from&&f.to<=f.height;
  const frame=usable?{width:f.width,height:f.height,from:f.from,to:f.to}:null;
  return {...(frame?{frame}:{}),kind:raw.kind,kicker:clean(raw.kicker,18),
    anchor:setNumber(raw.anchor,0,0,100),
    format:['portrait','square','story','wide'].includes(raw.format)?raw.format:'portrait'};
}

export function normalizeDesign(raw) {
  const t=match(raw?.theme);
  if(!t)return null;
  const cover=normalizeCover(raw.cover);
  return {
    ...(cover?{cover}:{}),
    theme:t.key,accent:hex(raw.accent,t.accent),
    title:clean(raw.title,42),subtitle:clean(raw.subtitle,64),byline:clean(raw.byline,28),
    margin:setNumber(raw.margin,t.margin,3,14),radius:setNumber(raw.radius,t.radius,0,9),
    shadow:typeof raw.shadow==='boolean'?raw.shadow:t.shadow,
    numbering:raw.numbering!==false,align:['left','center'].includes(raw.align)?raw.align:t.align
  };
}

function mix(a,b,q) {
  const color=[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-q)+parseInt(b.slice(i,i+2),16)*q));
  return '#'+color.map(c=>c.toString(16).padStart(2,'0')).join('');
}
const dark='#17222b';
function disc(c,x,y,r,fill){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
}
function ring(c,x,y,r,width,color){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function halo(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color+'cc');g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function round(c,x,y,w,h,r,color,line=0) {
  r=cap(r,0,Math.min(w,h)/2);
  c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);
  c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);
  c.closePath();
  if(line){c.strokeStyle=color;c.lineWidth=line;c.stroke();}
  else{c.fillStyle=color;c.fill();}
}

// Avoid painting hundreds of offscreen motifs on long screenshots. Return
// enough context on both sides so a motif crossing a strip is never lost.
function span(c,h){
  const m=c.getTransform?.();
  if(!m||!c.canvas||m.b||m.c||m.d<=0)return [0,h];
  return [cap(-m.f/m.d,0,h),cap((c.canvas.height-m.f)/m.d,0,h)];
}
function grid(c,w,h,y0,y1,step,color,size){
  c.fillStyle=color;
  for(let x=-step/2;x<w;x+=step)c.fillRect(x,0,size,h);
  for(let y=Math.floor(y0/step)*step-step/2;y<y1+step;y+=step)c.fillRect(0,y,w,size);
}
function flower(c,x,y,r,color){
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    disc(c,x+r*.61*Math.cos(a),y+r*.61*Math.sin(a),r*.39,color);
  }
  disc(c,x,y,r*.42,color);
}
export function paintBackdrop(c,w,h,key,customAccent) {
  const t=match(key);
  if(!t){c.save();c.fillStyle='#fff';c.fillRect(0,0,w,h);c.restore();return;}
  const ink=t.ink,a=hex(customAccent,t.accent),u=w/1000;
  const [lo,hi]=span(c,h);
  c.save();
  try {
    c.beginPath();c.rect(0,0,w,h);c.clip();
    const fill=color=>{c.fillStyle=color;c.fillRect(0,0,w,h);};
    const repeat=(spacing,fn)=>{
      const period=spacing*u;
      for(let i=Math.max(0,Math.floor(lo/period)-1);i<=Math.floor(hi/period)+1;i++)fn(period*i,i);
    };
    if(key==='aurora'){
      const g=c.createLinearGradient(0,0,w,.21*w);
      g.addColorStop(0,mix('#d6f7f2',a,.1));g.addColorStop(.54,mix('#f6ecff',a,.12));g.addColorStop(1,mix('#efddff',a,.23));fill(g);
      repeat(1540,y=>{
        halo(c,.89*w,y+.27*w,.55*w,mix('#ffa8bc',a,.17));
        halo(c,.15*w,y+.78*w,.6*w,mix('#b6f8ee',a,.26));
        halo(c,.74*w,y+1.14*w,.55*w,mix('#ddd1ff',a,.35));
        for(let n=0;n<3;n++) ring(c,.97*w,y+.57*w,(.47+n*.022)*w,1.3*u,'#ffffff77');
        ring(c,.12*w,y+.07*w,.17*w,1.7*u,'#ffffffaa');
      });
    }else if(key==='press'){
      fill(mix(t.base,a,.033));
      c.fillStyle=a;c.fillRect(0,0,w,11*u);c.fillRect(0,h-11*u,w,11*u);
      c.fillStyle=ink;c.fillRect(0,0,.13*w,11*u);
      for(const [x,y] of [[w-15*u,28*u],[15*u,h-28*u]]){
        for(let i=-2;i<=2;i++)disc(c,x,y+i*5*u,1.5*u,a);
      }
    }else if(key==='night'){
      fill(mix(t.base,a,.055));
      repeat(1320,y=>{
        halo(c,w*.85,y+w*.19,.48*w,mix(t.base,a,.43));
        halo(c,0,y+w*.92,.43*w,mix(t.base,a,.35));
        ring(c,.88*w,y+.05*w,w*.24,1.4*u,a+'66');
        ring(c,.88*w,y+.05*w,w*.27,1.4*u,a+'44');
        for(const [x,b] of [[938,143],[740,46],[433,1120],[25,626],[96,1232],[329,92]]){
          const at=y+b*u;
          c.fillStyle='#ffffff9c';
          c.fillRect((x-4)*u,at-u,8*u,2*u);c.fillRect((x-1)*u,at-4*u,2*u,8*u);
        }
      });
      grid(c,w,h,lo,hi,44*u,a+'1e',.8*u);
    }else if(key==='soda'){
      fill(mix(t.base,a,.08));
      repeat(1280,y=>{
        for(const [x,b,r] of [[907,34,142],[-19,662,158],[964,1038,92]]){
          for(let i=0;i<5;i++)ring(c,x*u,y+b*u,(r-i*12)*u,6*u,a+'2c');
        }
        disc(c,70*u,y+1080*u,4*u,a);disc(c,90*u,y+1080*u,4*u,a);
      });
    }else if(key==='paper'){
      fill(mix(t.base,a,.025));grid(c,w,h,lo,hi,36*u,ink+'16',.95*u);
      c.fillStyle=a+'6b';c.fillRect(26*u,0,1.4*u,h);c.fillRect(30*u,0,.8*u,h);
      repeat(104,y=>{disc(c,12*u,y+45*u,6*u,'#58443f36');disc(c,12*u,y+46*u,4.3*u,'#fff8ed');});
    }else{
      const g=c.createLinearGradient(0,0,w,0);
      g.addColorStop(0,mix('#ffe6bc',a,.05));g.addColorStop(.55,mix(t.base,a,.08));g.addColorStop(1,mix('#ead9ff',a,.1));fill(g);
      repeat(1320,y=>{
        flower(c,w*.98,y+.155*w,.155*w,mix('#f8cbda',a,.18));
        disc(c,.98*w,y+.155*w,29*u,'#fff4e8');
        flower(c,w*.01,y+.83*w,.19*w,mix('#fff4d6',a,.11));
        disc(c,.01*w,y+.83*w,46*u,mix('#f3ceb0',a,.36));
        flower(c,w*.84,y+1.15*w,.16*w,mix('#e2c8f2',a,.2));
        disc(c,.84*w,y+1.15*w,30*u,'#fff2de');
      });
    }
  } finally {c.restore();}
}

const fontLabel='ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const fontBook='"Noto Serif CJK SC", "Songti SC", "STSong", Georgia, serif';
const units=s=>Array.from(s).reduce((n,ch)=>n+(/[^\x00-\xff]/.test(ch)?1:.57),0);
function frameMetrics(width,d,multi) {
  const u=width/1000;
  const round=n=>Math.max(0,Math.ceil(n*u));
  const radius=Math.round(d.radius*10*u);
  // The corner of the source must remain inside the mat's inner tangent.
  const pad=Math.max(round(6),Math.ceil(radius*.303)+round(2));
  const side=round(d.margin*10)+pad;
  const titleRows=d.title?units(d.title)>15?2:1:0;
  const subRows=d.subtitle?units(d.subtitle)>26?2:1:0;
  const gap=titleRows&&subRows?round(10):0;
  const titleH=round(76)*titleRows,subH=round(43)*subRows;
  const foot=d.byline||d.numbering&&multi?round(68):0;
  const head=titleH+gap+subH+(titleRows||subRows?round(26):0);
  return {side,top:side+head,bottom:side+foot,head,foot,pad,radius,titleRows,subRows,titleH,subH,gap};
}

// Plan against the height available to real content, not including the
// repeated title strip, byline or the frame. The optimiser remains agnostic
// to typography, and X/Y mask coordinates stay in original content pixels.
export function planningWidth(width,format,design) {
  const d=normalizeDesign(design);
  if(!d||!formats[format])return width;
  const f=formats[format],m=frameMetrics(width,d,true);
  const v=(width+2*m.side)-(m.top+m.bottom)*f.w/f.h;
  return Math.max(1,Math.round(Math.max(width*.52,v)));
}

function pageShape(width,maxH,format,m) {
  const W=width+2*m.side,H=maxH+m.top+m.bottom;
  if(format==='long')return {width:W,height:H};
  const f=formats[format];
  if(!f)throw new RangeError('请选择支持的画幅。');
  if(format==='a4'){
    const w=Math.ceil(Math.max(W,H/f.h));
    return {width:w,height:Math.ceil(w*f.h)};
  }
  // Even units let every 50% card preserve the exact aspect ratio as well.
  const unit=2*Math.ceil(Math.max(W/f.w,H/f.h)/2);
  return {width:unit*f.w,height:unit*f.h};
}

/** Layout for one poster, or a group of posters sharing the same scale. */
export function designPage({width,height,design,format='long',index=0,count=1,from=0,maxHeight=height}) {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)throw new RangeError('无效画面。');
  const d=normalizeDesign(design);
  const m=d?frameMetrics(width,d,count>1):{side:0,top:0,bottom:0};
  const shape=pageShape(width,Math.max(height,maxHeight),format,m);
  const x=Math.floor((shape.width-width)/2);
  const y=m.top+Math.floor((shape.height-height-m.top-m.bottom)/2);
  return {...shape,x,y,from,to:from+height,sourceWidth:width,index,count,design:d,frame:m};
}

export function designedPages({width,height,mode='slices',format='portrait',cuts,design}) {
  const base=makePages({width,height,mode,format,cuts});
  const d=normalizeDesign(design);
  if(!d)return base;
  const maxHeight=Math.max(...base.map(p=>p.to-p.from));
  return base.map(({from,to},i)=>designPage({width,height:to-from,from,maxHeight,design:d,
    format:mode==='long'?'long':mode==='pdf'?'a4':format,index:i,count:base.length}));
}

function copyLines(c,text,rows,x,y,w,lineHeight,size,weight,face,color,align) {
  if(!text||!rows)return;
  const chars=Array.from(text);
  if(!chars.length)return;
  c.save();
  c.beginPath();c.rect(x,y,w,lineHeight*rows);c.clip();
  c.fillStyle=color;c.textBaseline='middle';c.textAlign=align;
  c.font=weight+' '+Math.max(1,size).toFixed(2)+'px '+face;
  const anchor=x+(align==='center'?w/2:0);
  let lines=[text];
  if(rows===2&&chars.length>1) {
    const target=units(text)/2;
    let best=Infinity,choice=1;
    for(let j=1;j<chars.length;j++){
      let cost=Math.abs(units(chars.slice(0,j).join(''))-target);
      if(/[。！？：，、；）”’」】]/.test(chars[j])||/[“‘（「【]/.test(chars[j-1]))cost+=2;
      if(/[a-zA-Z0-9]/.test(chars[j-1])&&/[a-zA-Z0-9]/.test(chars[j]))cost+=3;
      if(cost<best){best=cost;choice=j;}
    }
    lines=[chars.slice(0,choice).join('').trimEnd(),chars.slice(choice).join('').trimStart()];
  }
  const limit=Math.max(1,w);
  const natural=Math.max(...lines.map(line=>c.measureText(line).width),1);
  if(natural>limit)c.font=weight+' '+Math.max(1,size*limit/natural).toFixed(2)+'px '+face;
  lines.forEach((line,i)=>c.fillText(line,anchor,y+lineHeight*(.5+i),limit));
  c.restore();
}

export function paintFrame(c,page) {
  const {design:d,width:W,height:H,sourceWidth:w,from,to,x,y,frame:m}=page;
  if(!d)return;
  const t=match(d.theme),u=w/1000,h=to-from;
  const {pad:p,radius:r}=m;
  const [lo,hi]=span(c,H);
  const mat=d.theme==='night'?'#3f4965':'#ffffff';
  c.save();
  try {
    paintBackdrop(c,W,H,t.key,d.accent);
    if(d.shadow) {
      if(t.key==='soda')round(c,x-p+10*u,y-p+12*u,w+2*p,h+2*p,r,t.ink);
      else {
        for(let n=12;n>=1;n--){
          const e=n*1.5*u;
          round(c,x-p-e,y-p-e+10*u,w+2*p+2*e,h+2*p+2*e,r+e,t.key==='night'?'#0204130c':'#251a3404');
        }
      }
    }
    round(c,x-p,y-p,w+2*p,h+2*p,r,mat);
    const contour=t.key==='soda'||t.key==='press';
    round(c,x-p,y-p,w+2*p,h+2*p,r,contour?t.ink:t.key==='night'?'#ffffff8c':'#28183022',u*(contour?2.9:1.5));
    const start=y-p-m.head;
    if(m.head&&lo<=y&&hi>=start){
      const stripe=d.align==='left'&&(t.key==='press'||t.key==='night'||t.key==='soda');
      const inset=stripe?26*u:0;
      if(stripe){c.fillStyle=d.accent;c.fillRect(x,start+8*u,9*u,m.head-41*u);}
      const titleFace=t.key==='paper'||t.key==='bloom'?fontBook:fontLabel;
      const titleWeight=t.key==='press'?'900':'700';
      copyLines(c,d.title,m.titleRows,x+inset,start,w-inset,76*u,64*u,titleWeight,titleFace,t.ink,d.align);
      copyLines(c,d.subtitle,m.subRows,x+inset,start+m.titleH+m.gap,w-inset,43*u,34*u,'500',fontLabel,t.ink,d.align);
    }
    const base=y+h+p;
    if(m.foot&&hi>=base&&lo<=base+m.foot) {
      const numbered=d.numbering&&page.count>1;
      const sw=numbered?page.group?w*(page.group.parts>1?.37:.235):
        Math.min(w*.34,Math.max(145,64+(''+page.count).length*40)*u):0;
      if(d.byline) {
        const color=t.key==='night'?mix(t.ink,d.accent,.22):mix(t.ink,d.accent,.31);
        disc(c,x+8*u,base+44*u,7.2*u,d.accent);
        copyLines(c,d.byline,1,x+28*u,base+21*u,w-sw-44*u,46*u,31*u,'600',fontLabel,color,'left');
      }
      if(numbered){
        const g=page.group;
        const text=g?'摘录 '+(g.index+1)+' / '+g.total+(g.parts>1?' · '+g.part+'/'+g.parts:''):
          String(page.index+1).padStart(2,'0')+' / '+String(page.count).padStart(2,'0');
        round(c,x+w-sw,base+19*u,sw,50*u,25*u,t.ink);
        copyLines(c,text,1,x+w-sw+8*u,base+19*u,sw-16*u,50*u,26*u,'700',fontLabel,t.key==='night'?dark:'#ffffff','center');
      }
    }
  } finally {c.restore();}
}

/** Draw a decorated frame, followed only by visible, already masked content.
 * visible uses page coordinates. paint() receives original content coordinates. */
export function paintDesignedPage(c,page,paint,visible=null) {
  const {x,y,from,to,sourceWidth:w}=page;
  const lo=Math.max(from,visible?Math.floor(visible.y-y+from):from);
  const hi=Math.min(to,visible?Math.ceil(visible.y+visible.h-y+from):to);
  c.save();
  try {
    c.beginPath();c.rect(0,0,page.width,page.height);c.clip();
    if(page.design)paintFrame(c,page);
    else {c.fillStyle='#fff';c.fillRect(0,0,page.width,page.height);}
    if(lo<hi) {
      c.translate(x,y-from);
      c.beginPath();c.rect(0,lo,w,hi-lo);c.clip();
      paint(c,{x:0,y:lo,w,h:hi-lo});
    }
  } finally {c.restore();}
}
