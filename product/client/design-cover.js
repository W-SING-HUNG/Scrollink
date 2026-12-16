import {paintScaled} from './flatten.js';
/* Cover art is an independent publication asset. The only image handed
 * to this module is the same composited paint callback as the finished story.
 * Coordinates for a crop are in that view, never in the user's source frames.
 */
import {normalizeCover,normalizeDesign,paintBackdrop,themes} from './design.js';

export const coverSizes=Object.freeze({
  portrait:Object.freeze({width:1080,height:1440,label:'3:4'}),
  square:Object.freeze({width:1080,height:1080,label:'1:1'}),
  story:Object.freeze({width:1080,height:1920,label:'9:16'}),
  wide:Object.freeze({width:1920,height:1080,label:'16:9'})
});
export const coverStyles=Object.freeze([
  {key:'lead',name:'头版'},{key:'focus',name:'特写'},{key:'quote',name:'引语'}
].map(Object.freeze));

const sans='ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const serif='"Songti SC", "STSong", "Noto Serif CJK SC", Georgia, serif';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const units=s=>Array.from(s).reduce((sum,ch)=>sum+(/[^\x00-\xff]/.test(ch)?1:.56),0);
const filled=(ctx,x,y,w,h,r,color)=>{
  const radius=Math.max(0,Math.min(r,.5*w,.5*h));
  ctx.beginPath();ctx.moveTo(x+radius,y);
  ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);
  ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);
  ctx.closePath();
  if(color){ctx.fillStyle=color;ctx.fill();}
};
function contrast(hex){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
  return .2126*r+.7152*g+.0722*b>.179?'#090909':'#ffffff';
}

// Balance CJK lines without splitting combining glyphs when Segmenter is
// available. English words and opening / closing punctuation stay together
// where possible. Long titles shrink rather than lose their final words.
function balance(text,count){
  if(count<2||!text)return [text];
  const chars=typeof Intl!=='undefined'&&typeof Intl.Segmenter==='function'
    ? Array.from(new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(text),v=>v.segment)
    : Array.from(text);
  const lines=[];
  let start=0;
  for(let remain=Math.min(count,chars.length);remain>1;remain--){
    const target=units(chars.slice(start).join(''))/remain;
    let best=Infinity,pos=start+1,used=0;
    for(let j=start+1;j<=chars.length-remain+1;j++){
      used+=units(chars[j-1]);
      let loss=Math.abs(used-target);
      if(/[。！？：，、；）”’」】.!?;:,%]/.test(chars[j])||/[“‘（「【]/.test(chars[j-1]))loss+=2.6;
      if(/[a-zA-Z0-9]/.test(chars[j-1])&&/[a-zA-Z0-9]/.test(chars[j]))loss+=3.8;
      if(/[。！？：，、；）”’」】.!?;:,]/.test(chars[j-1]))loss-=1.35;
      if(loss<best){best=loss;pos=j;}
    }
    lines.push(chars.slice(start,pos).join('').trim());
    start=pos;
  }
  lines.push(chars.slice(start).join('').trim());
  return lines.filter(Boolean);
}

function type(ctx,{rect,label,rows,size,weight=700,color,align='left',face=sans}){
  if(!label||!rows)return;
  const {x,y,w,h}=rect;
  const lines=balance(label,rows),lead=h/Math.max(1,lines.length);
  const font=n=>weight+' '+Math.max(.25,n).toFixed(2)+'px '+face;
  ctx.save();
  try {
    ctx.textBaseline='middle';ctx.textAlign=align;
    ctx.fillStyle=color;ctx.font=font(size);
    const measured=Math.max(...lines.map(s=>ctx.measureText(s).width),1);
    if(measured>w)ctx.font=font(size*w/measured);
    ctx.beginPath();ctx.rect(x-2,y-3,w+4,h+6);ctx.clip();
    lines.forEach((s,i)=>ctx.fillText(s,align==='center'?x+w/2:x,y+lead*(i+.5),w));
  } finally {ctx.restore();}
}

function visualData(raw){
  const design=normalizeDesign(raw)||normalizeDesign({theme:themes[0].key});
  const theme=themes.find(v=>v.key===design.theme);
  const cover=design.cover||normalizeCover({kind:'lead'});
  return {design,theme,cover};
}

/** Returns source-window and type geometry. The window always spans the
 * finished screenshot width; no horizontal content is dropped or stretched.
 * This same model powers static exports and on-screen proofs.
 */
export function coverGeometry({width,height,layout,design:raw,lockedFrame}){
  const {design:d,theme,cover}=visualData(raw);
  if(![width,height,layout?.width,layout?.height].every(n=>Number.isFinite(n)&&n>0)){
    throw new RangeError('缺少成片尺寸。');
  }
  const scale=Math.min(width,height)/1000,W=width/scale,H=height/scale;
  const wide=W>H*1.18;
  const kind=cover.kind==='quote'&&!d.title?'lead':cover.kind;
  const quote=kind==='quote',focus=kind==='focus';
  const pad=clamp(42+d.margin*2.7,49,89);
  const align=quote?'left':d.align;
  const fraction=wide?(focus ? .39 : .45):1;
  const column=wide&&!quote&&!!(d.title||d.subtitle||cover.kicker);
  const w=column?(W-2*pad-58)*fraction:W-2*pad;
  const x=column&&focus?W-w-pad:pad;
  const kicker=cover.kicker;
  const titleCols=quote?(wide?13:9):(wide?9:10);
  const titleRows=d.title?clamp(Math.ceil(units(d.title)/titleCols),1,quote?5:3):0;
  const rows=d.subtitle?clamp(Math.ceil(units(d.subtitle)/(column?17:23)),1,3):0;
  const maxText=column?H-2*pad-(d.byline?96:20):quote?H-2*pad-200:H*(focus ? .36 : .44);
  const natural=titleRows*(quote?133:112)+rows*51+(kicker?79:0)+(rows&&titleRows?16:0);
  const factor=Math.min(1,maxText/Math.max(1,natural));
  const headH=natural*factor;
  const bylineH=d.byline?69:0;
  const gap=headH?36:0;
  const y=quote?(H-headH-bylineH)/2+33:
    column?(H-headH-bylineH)/2:
    focus?H-pad-bylineH-headH:pad;
  const text={x,y,w,h:headH,align,rows,titleRows,factor};
  const author={x,y:H-pad-bylineH+6,w,h:bylineH};
  let media=null;
  if(!quote){
    const mx=column?(focus?pad:x+w+58):pad;
    const mw=column?W-2*pad-w-58:W-2*pad;
    const my=column||focus?pad:pad+headH+gap;
    const bound=column?H-2*pad:H-2*pad-bylineH-headH-gap;
    const naturalK=mw/layout.width;
    const budget=clamp(Math.floor(bound/naturalK),1,layout.height);
    const frame=cover.frame,framed=frame&&frame.width===layout.width&&frame.height===layout.height&&
      frame.to-frame.from<=budget&&frame.to-frame.from>=.68*budget;
    // Removing a heading or author must not pull adjacent, unreviewed
    // messages into a share cover. This lock is calculated in memory from
    // the approved composition. It is not a project or template field.
    if(lockedFrame&&(!Number.isSafeInteger(lockedFrame.from)||!Number.isSafeInteger(lockedFrame.to)||
       lockedFrame.width!==layout.width||lockedFrame.height!==layout.height||
       lockedFrame.from<0||lockedFrame.to<=lockedFrame.from||lockedFrame.to>layout.height)){
      throw new Error('封面取景已变，请重新检查。');
    }
    const count=lockedFrame?lockedFrame.to-lockedFrame.from:framed?frame.to-frame.from:budget;
    const crop=lockedFrame?lockedFrame.from:framed?frame.from:Math.round((layout.height-count)*cover.anchor/100);
    const k=lockedFrame?Math.min(naturalK,bound/count):naturalK;
    const mh=count*k,shownWidth=lockedFrame?k*layout.width:mw;
    media={x:mx+(mw-shownWidth)/2,y:my+Math.max(0,bound-mh)/2,w:shownWidth,h:mh,k,crop,count,
      available:layout.height-count,budget,framed:!!(framed||lockedFrame)};
  }
  return {scale,W,H,pad,kind,theme,cover,design:d,media,text,author};
}

export function paintCover(ctx,opts) {
  const g=coverGeometry(opts);
  const {scale,W,H,kind,theme:t,cover,design:d,media,text,author}=g;
  const {paint,layout}=opts;
  ctx.save();
  try {
    ctx.scale(scale,scale);
    ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();
    paintBackdrop(ctx,W,H,t.key,d.accent);
    if(media){
      if(typeof paint!=='function')throw new Error('没有可用于封面的成片。');
      const {x,y,w,h,crop,count,k}=media;
      // Keep a white (or nocturnal) mat, including at a 0% radius.
      // The screenshot itself is a strict rectangular composited crop.
      const r=d.radius*6,edge=Math.max(9,r*.32+3);
      if(d.shadow){
        for(let i=8;i>0;i--){
          const e=edge+i*2;
          filled(ctx,x-e,y-e+11,w+2*e,h+2*e,r+i*2,t.key==='night'?'#02041314':'#19172a06');
        }
      }
      filled(ctx,x-edge,y-edge,w+2*edge,h+2*edge,r,t.key==='night'?'#424f71':'#ffffff');
      if(t.key==='press'||t.key==='soda'){
        ctx.lineWidth=2.8;ctx.strokeStyle=t.ink;ctx.stroke();
      }
      ctx.save();
      try {
        ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
        ctx.translate(x,y);ctx.scale(k,k);ctx.translate(0,-crop);
        // A path clip alone is insufficient: some browser image kernels
        // include neighbouring unselected pixels in the first/last row.
        // Flatten only the selected rows at native resolution before
        // any interpolation, even when the story has no drawn overlays.
        paintScaled(ctx,{x:0,y:crop,w:layout.width,h:count},paint);
      } finally {ctx.restore();}
    }
    const {x,y,w,align,titleRows,rows,factor:f}=text;
    const quote=kind==='quote';
    if(quote){
      ctx.save();ctx.globalAlpha=.94;
      const mark=112;
      for(let i=0;i<2;i++){
        const left=x+i*(mark*.54);
        ctx.fillStyle=d.accent;
        ctx.beginPath();ctx.moveTo(left,y-38);
        ctx.lineTo(left+42,y-38);ctx.lineTo(left+42,y-81);
        ctx.lineTo(left+19,y-81);ctx.lineTo(left+50,y-131);
        ctx.lineTo(left+27,y-131);ctx.lineTo(left,y-84);ctx.closePath();ctx.fill();
      }
      ctx.restore();
    }
    let at=y;
    if(cover.kicker){
      const label=cover.kicker;
      const tw=Math.min(w,Math.max(112,units(label)*29+48)*f);
      const left=x+(align==='center'?(w-tw)/2:0);
      filled(ctx,left,at+3*f,tw,53*f,26*f,d.accent);
      type(ctx,{label,rect:{x:left+14*f,y:at+3*f,w:tw-28*f,h:53*f},rows:1,size:27*f,
        color:contrast(d.accent),align:'center'});
      at+=79*f;
    }
    const titleH=titleRows*(quote?133:112)*f;
    if(titleRows){
      type(ctx,{label:d.title,rect:{x,y:at,w,h:titleH},rows:titleRows,size:(quote?105:89)*f,
        weight:t.key==='press'?900:700,color:t.ink,align,face:quote||t.key==='bloom'||t.key==='paper'?serif:sans});
      at+=titleH+(rows?16*f:0);
    }
    if(rows){
      ctx.save();ctx.globalAlpha=.84;
      type(ctx,{label:d.subtitle,rect:{x,y:at,w,h:51*rows*f},rows,size:37*f,weight:500,color:t.ink,align});
      ctx.restore();
    }
    if(d.byline){
      const {x:left,y:base,w:space,h}=author;
      filled(ctx,left,base+h*.5-9,18,18,9,d.accent);
      type(ctx,{label:d.byline,rect:{x:left+32,y:base,w:space-32,h},rows:1,size:32,weight:600,color:t.ink});
    }
  } finally {ctx.restore();}
  return g;
}
