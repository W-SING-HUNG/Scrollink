/**
 * Editable, source-pixel annotations. No DOM or project imports are needed to
 * validate, reproject, hit-test or resize these. They never count as privacy
 * covers: paint them only after merging the screenshot and opaque masks.
 */
export const MARK_TOOLS = {arrow:'箭头',ring:'圈选',highlight:'荧光',step:'编号',text:'文字',pen:'画笔',stamp:'贴纸'};
export const STAMPS = {heart:'爱心',star:'星星',check:'勾选',bang:'重点',wow:'惊喜',question:'疑问'};
export const MARK_LIMIT = 256;
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
const round = (v,a,b) => clamp(Math.round(v),a,b);
const unitFor = layout => round(layout.width/112,1,64);
const thickness = m => (m.unit || 1)*([0,.62,1,1.6][m.weight] || 1);
const within = (n,lo,hi) => Number.isSafeInteger(n) && n>=lo && n<=hi;
const formatError = () => { throw new Error('标注格式或位置无效，请使用完整的叠影工程文件。'); };
const known = (map,key) => typeof key==='string' && Object.hasOwn(map,key);
const colors = /^#[0-9a-f]{6}$/i;
const newID = () => 'mark-'+(globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));

export const validNote = text => typeof text==='string' && text.length<=160 &&
  text.trim().length>0 && Array.from(text).length<=80 && text.split('\n').length<=4 &&
  !/[\0-\x09\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text);

/** Validate a complete list before replacing a project. Never keep unknown
 * properties, external font/image names, scriptable styles or live references.
 * Path coordinates are alternating integers, local to the box, in thousandths.
 */
export function sanitizeMarks(raw,layout) {
  if (!Array.isArray(raw) || raw.length>MARK_LIMIT || !layout ||
    !within(layout.width,1,4096) || !within(layout.height,1,24*16384)) formatError();
  const ids=new Set(), out=[];
  for (const row of raw) {
    if (!row || typeof row!=='object' || Array.isArray(row)) formatError();
    const {id,kind,x,y,w,h,color,weight=2,unit=unitFor(layout)}=row;
    if (typeof id!=='string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids.has(id) ||
        !known(MARK_TOOLS,kind) || !within(x,0,layout.width-1) || !within(y,0,layout.height-1) ||
        !within(w,1,layout.width-x) || !within(h,1,layout.height-y) || typeof color!=='string' ||
        !colors.test(color) || !within(weight,1,3) || !within(unit,1,64)) formatError();
    ids.add(id);
    const m={id,kind,x,y,w,h,color,weight,unit};
    if (kind==='arrow' || kind==='pen') {
      const p=row.points;
      if (!Array.isArray(p) || p.length<4 || p.length>(kind==='arrow'?4:1536) || p.length%2) formatError();
      for (const value of p) if (!within(value,0,1000)) formatError();
      m.points=p.slice();
    } else if (kind==='text') {
      if (!validNote(row.text) || !['label','paper','outline'].includes(row.style??'label')) formatError();
      m.text=row.text; m.style=row.style??'label';
    } else if (kind==='step') {
      if (!within(row.n,1,999)) formatError();
      m.n=row.n;
    } else if (kind==='stamp') {
      if (!known(STAMPS,row.stamp)) formatError();
      m.stamp=row.stamp;
    }
    out.push(m);
  }
  return out;
}

export function markLabel(m) {
  if (m.kind==='step') return '编号 '+m.n;
  if (m.kind==='text') return '文字 · '+m.text.replace(/\s+/g,' ');
  if (m.kind==='stamp') return STAMPS[m.stamp]+'贴纸';
  return MARK_TOOLS[m.kind] || '标注';
}
export function nextStep(marks) {
  const used=new Set(marks.filter(m=>m.kind==='step').map(m=>m.n));
  const start=Math.max(0,...used)+1;
  if (start<=999) return start;
  let n=1;
  while (used.has(n)) n++;
  return n;
}

function fromPath(m,i) {
  return {x:m.x+m.w*m.points[i]/1000,y:m.y+m.h*m.points[i+1]/1000};
}
export function arrowEnds(m) { return [fromPath(m,0),fromPath(m,2)]; }

/** Unlike redactions, a step number or comment must not be duplicated across
 * an overlap. Follow the arrow tip (or centre) on the original source first,
 * then matching registered rows in its neighbours. Never move a mark to an
 * unrelated screen simply because it now has the same global y. */
export function remapMarks(marks,previous,next) {
  if (!marks?.length || !previous?.segments?.length || !next?.segments?.length) return [];
  const targets=new Map(next.segments.map(seg=>[seg.frame.id,seg]));
  const mapped=[];
  for (const m of marks) {
    const pin=clamp(Math.floor(m.kind==='arrow'?fromPath(m,2).y:m.y+m.h/2),m.y,m.y+m.h-1);
    const origin=previous.segments.find(s=>s.y<=pin && pin<s.y+s.h);
    if (!origin) continue;
    let newRow=null;
    function test(seg,row) {
      const target=targets.get(seg.frame.id);
      if (target && row>=target.top && row<target.top+target.h) newRow=target.y+row-target.top;
    }
    const row=pin-origin.y+origin.top;
    test(origin,row);
    for (const step of [-1,1]) {
      let at=row;
      for (let i=origin.index; newRow==null && previous.segments[i+step]; i+=step) {
        const link=previous.links?.[step>0?i:i-1];
        if (!link) break;
        const lower=step>0 ? at-link.d : at;
        if (lower<link.start || lower>=link.end) break;
        at=step>0?lower:lower+link.d;
        test(previous.segments[i+step],at);
      }
    }
    if (newRow==null) continue;
    const h=Math.min(m.h,next.height), w=Math.min(m.w,next.width);
    const y=clamp(newRow-Math.round((pin-m.y)*h/m.h),0,next.height-h), x=clamp(m.x,0,next.width-w);
    mapped.push(y===m.y && x===m.x && w===m.w && h===m.h ? m : {...m,x,y,w,h});
  }
  return mapped;
}

/* Use a bounded, font-independent wrapping heuristic so editing on another
 * device won't reorder the lines when the host font metrics change. */
const measure = s => Array.from(s).reduce((n,ch)=>n+(/[\u0020-\u00ff]/.test(ch)?.58:1),0);
export function textLines(text) {
  const raw=text.split('\n');
  for (let limit=16;limit<=80;limit+=2) {
    const out=[];
    for (const line of raw) {
      let chunk='',width=0;
      for (const c of line) {
        const add=measure(c);
        if (width+add>limit) {out.push(chunk);chunk='';width=0;}
        chunk+=c; width+=add;
      }
      out.push(chunk);
    }
    if (out.length<=4) return out;
  }
  return raw;
}

function centered(p,w,h,doc) {
  w=round(w,1,doc.width); h=round(h,1,doc.height);
  return {x:round(p.x-w/2,0,doc.width-w),y:round(p.y-h/2,0,doc.height-h),w,h};
}
function clipped(p,doc) {return {x:clamp(p.x,0,doc.width),y:clamp(p.y,0,doc.height)};}
function rectangle(a,b,doc,pad=0) {
  const x=clamp(Math.floor(Math.min(a.x,b.x)-pad),0,doc.width-1);
  const y=clamp(Math.floor(Math.min(a.y,b.y)-pad),0,doc.height-1);
  const w=clamp(Math.ceil(Math.max(a.x,b.x)+pad)-x,1,doc.width-x);
  const h=clamp(Math.ceil(Math.max(a.y,b.y)+pad)-y,1,doc.height-y);
  return {x,y,w,h};
}
function pathBox(points,doc,pad) {
  const min={x:doc.width,y:doc.height},max={x:0,y:0};
  for (const p of points) {
    min.x=Math.min(min.x,p.x); min.y=Math.min(min.y,p.y);
    max.x=Math.max(max.x,p.x); max.y=Math.max(max.y,p.y);
  }
  const r=rectangle(min,max,doc,pad);
  const path=[];
  for (const p of points) {
    path.push(round((p.x-r.x)*1000/r.w,0,1000),round((p.y-r.y)*1000/r.h,0,1000));
  }
  return {...r,points:path};
}

export function textSize(m,doc) {
  const lines=textLines(m.text), widest=Math.max(...lines.map(measure),1);
  const font=(m.unit||unitFor(doc))*([0,3.65,4.55,5.8][m.weight]||4.55);
  const w=font*(widest+1.12), h=font*(lines.length*1.26+.55);
  const scale=Math.min(1,doc.width*.92/w,doc.height/h);
  return {w:Math.max(1,Math.round(w*scale)),h:Math.max(1,Math.round(h*scale))};
}
export function fitNote(m,doc) {
  const {w,h}=textSize(m,doc);
  return {...m,...centered({x:m.x+m.w/2,y:m.y+m.h/2},w,h,doc)};
}

export function addPoint(points,p,scale=1) {
  const tail=points.at(-1);
  if (tail && Math.hypot(tail.x-p.x,tail.y-p.y)*scale<.75) return;
  if (points.length>=768) {
    let count=1;
    for (let i=2;i<points.length;i+=2) points[count++]=points[i];
    points.length=count;
  }
  points.push(p);
}

/** Pointer down is the tail of an arrow; a single tap places the tip. */
export function makeMark(doc,opts,a,b=null,samples=null) {
  a=clipped(a,doc);
  const {kind='arrow',id=newID(),weight=2,unit=unitFor(doc)}=opts;
  const color=opts.color || (kind==='highlight'?'#ffce23':'#da322c');
  const m={id,kind,color,weight,unit}, stroke=thickness(m);
  const size=unit*([0,.78,1,1.28][weight]||1);
  if (b) b=clipped(b,doc);
  if (kind==='arrow') {
    if (!b) {
      b=a;
      a=clipped({x:b.x+(b.x>doc.width*.4?-1:1)*unit*24,
        y:b.y+(b.y>doc.height*.35?-1:1)*unit*13},doc);
    }
    return {...m,...pathBox([a,b],doc,Math.ceil(2.45*stroke+1))};
  }
  if (kind==='pen') {
    const points=samples?.length>1?samples.map(p=>clipped(p,doc)):[a,b||a];
    return {...m,...pathBox(points,doc,Math.ceil(stroke*.93+1))};
  }
  if (kind==='highlight' || kind==='ring') {
    const ring=kind==='ring';
    let rect;
    if (b) {
      rect=rectangle(a,b,doc);
      // Sweeping horizontally should highlight a line, not a one-pixel rule.
      const minSide=ring?Math.max(3,unit*2):Math.max(3,size*3.6);
      if (rect.h<minSide || rect.w<minSide) {
        rect=centered({x:(a.x+b.x)/2,y:(a.y+b.y)/2},Math.max(rect.w,minSide),Math.max(rect.h,minSide),doc);
      }
    } else rect=centered(a,unit*(ring?29:34),size*(ring?14:5),doc);
    return {...m,...rect};
  }
  if (kind==='text') {
    m.text=opts.text||'看这里'; m.style=opts.style||'label';
    const dim=textSize(m,doc);
    return {...m,...(b&&Math.abs(a.x-b.x)>unit*4&&Math.abs(a.y-b.y)>unit*2?
      rectangle(a,b,doc):centered(a,dim.w,dim.h,doc))};
  }
  if (kind==='step') m.n=opts.n||1;
  if (kind==='stamp') m.stamp=opts.stamp||'heart';
  const side=kind==='stamp'?size*16:size*9;
  if (!b) return {...m,...centered(a,side,side,doc)};
  const len=Math.max(unit*3,Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y)));
  return {...m,...centered({x:(a.x+b.x)/2,y:(a.y+b.y)/2},len,len,doc)};
}

export function adjustArrow(m,endpoint,p,doc) {
  const ends=arrowEnds(m);
  ends[endpoint]=clipped(p,doc);
  return {...m,...pathBox(ends,doc,Math.ceil(2.45*thickness(m)+1))};
}
export function duplicateMark(m,doc,marks) {
  const shift=(v,size,limit)=>{
    const amount=Math.max(6,(m.unit||unitFor(doc))*3);
    return v+size+amount<=limit?v+amount:Math.max(0,v-amount);
  };
  const copy={...m,id:newID(),x:shift(m.x,m.w,doc.width),y:shift(m.y,m.h,doc.height)};
  if (m.kind==='step') copy.n=nextStep(marks);
  return copy;
}
function segmentDistance(p,a,b) {
  const x=b.x-a.x,y=b.y-a.y;
  const t=clamp(((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1),0,1);
  return Math.hypot(a.x+t*x-p.x,a.y+t*y-p.y);
}
export function hitsMark(m,p,slop=0) {
  const {x,y,w,h}=m;
  if (p.x<x-slop || p.x>x+w+slop || p.y<y-slop || p.y>y+h+slop) return false;
  const stroke=thickness(m);
  if (m.kind==='arrow') return segmentDistance(p,...arrowEnds(m))<=stroke*1.8+slop;
  if (m.kind==='pen') {
    let a=fromPath(m,0);
    for (let i=2;i<m.points.length;i+=2) {
      const b=fromPath(m,i);
      if (segmentDistance(p,a,b)<=stroke*.93+slop) return true;
      a=b;
    }
    return false;
  }
  if (m.kind==='ring') {
    const rx=Math.max(.5,w/2-stroke), ry=Math.max(.5,h/2-stroke);
    const d=Math.hypot((p.x-x-w/2)/rx,(p.y-y-h/2)/ry);
    return Math.abs(d-1)*Math.min(rx,ry)<=slop+stroke;
  }
  return true;
}

/* Visuals are canvas paths or plain text, never images, markup or remote
 * fonts. Each primitive is local to its box, including its white keyline. */
const TAU=Math.PI*2;
const fontStack='system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
function inkOn(hex) {
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(s=>s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
  const l=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  return l>.179?'#111218':'#ffffff';
}
function roundBox(c,x,y,w,h,r) {
  r=Math.max(0,Math.min(r,w/2,h/2));
  c.beginPath();
  c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);
  c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);
  c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath();
}
function edge(c,stroke,color) {
  c.lineWidth=stroke; c.strokeStyle=color; c.stroke();
}
function bubble(c,weight,color) {
  edge(c,weight,inkOn(color)); c.fillStyle=color; c.fill();
}
function centerText(c,text,w,h,color,weight=800) {
  c.font=weight+' '+Math.max(1,h)+'px '+fontStack;
  c.textAlign='center'; c.textBaseline='middle'; c.fillStyle=color;
  c.fillText(text,0,0,Math.max(1,w));
}
function drawSticker(c,m) {
  const {w,h,color,stamp}=m;
  c.translate(w/2,h/2);
  const side=Math.min(w,h)/100;
  c.scale(side,side); c.rotate(stamp==='star'?.14:-.12);
  const weight=[0,3,5,7][m.weight]||5;
  c.beginPath();
  if (stamp==='heart') {
    c.moveTo(0,40);
    c.bezierCurveTo(-3,37,-45,11,-43,-12);
    c.bezierCurveTo(-42,-39,-13,-44,0,-24);
    c.bezierCurveTo(15,-44,42,-37,43,-13);
    c.bezierCurveTo(45,11,15,32,0,40);
    c.closePath(); bubble(c,weight,color);
    c.beginPath();c.moveTo(-32,-9);c.quadraticCurveTo(-32,-21,-23,-22);edge(c,4,inkOn(color));
  } else if (stamp==='check') {
    c.arc(0,0,42,0,TAU); bubble(c,weight,color);
    c.beginPath();c.moveTo(-22,-2);c.lineTo(-5,17);c.lineTo(23,-16);
    edge(c,8+weight*.6,inkOn(color));
  } else {
    const count=stamp==='star'?5:stamp==='question'?8:11;
    for (let i=0;i<count*2;i++) {
      const radius=i%2?(stamp==='star'?24:36):46;
      const angle=i*TAU/(count*2)-Math.PI/2;
      const x=radius*Math.cos(angle), y=radius*Math.sin(angle);
      if (i) c.lineTo(x,y);else c.moveTo(x,y);
    }
    c.closePath();bubble(c,weight,color);
    if (stamp==='star') {
      c.fillStyle=inkOn(color);
      for (const x of [-9,9]) {
        c.beginPath(); c.ellipse(x,0,2.8,5.2,0,0,TAU); c.fill();
      }
      c.beginPath();c.moveTo(-6,10);c.quadraticCurveTo(0,17,6,10);edge(c,2.8,inkOn(color));
    } else {
      const text=stamp==='question'?'?':stamp==='bang'?'!':'WOW';
      centerText(c,text,64,stamp==='wow'?25:51,inkOn(color),900);
    }
  }
}
function drawNote(c,m) {
  const {w,h,text,color,style}=m, lines=textLines(text);
  const widest=Math.max(1,...lines.map(measure));
  const font=Math.max(1,Math.min(w/(widest+1.06),h/(lines.length*1.26+.5)));
  const contrast=inkOn(color);
  let textColor=contrast;
  if (style!=='outline') {
    const border=Math.max(1,font*.056);
    roundBox(c,border,border,w-2*border,h-2*border,font*.34);
    c.fillStyle=style==='paper'?'#fffdf5':color; c.fill();
    edge(c,border,style==='paper'?color:contrast);
    if (style==='paper') {
      roundBox(c,font*.24,h*.18,font*.105,h*.64,font*.05);
      c.fillStyle=color; c.fill(); textColor='#1b1c1d';
    }
  }
  c.textAlign='center'; c.textBaseline='middle'; c.fillStyle=style==='outline'?color:textColor;
  c.font=([0,500,700,900][m.weight]||720)+' '+font+'px '+fontStack;
  const maxWidth=Math.max(1,w-font*.86);
  lines.forEach((line,i)=>{
    const y=h/2+(i-(lines.length-1)/2)*font*1.26;
    if (style==='outline') {
      c.strokeStyle=contrast; c.lineWidth=Math.max(1,font*.19);
      c.strokeText(line,w/2,y,maxWidth);
    }
    c.fillText(line,w/2,y,maxWidth);
  });
}
function drawLocal(c,m) {
  const {kind,w,h,color}=m, stroke=thickness(m), contrast=inkOn(color);
  c.lineCap='round'; c.lineJoin='round';
  c.globalAlpha=1; c.globalCompositeOperation='source-over';
  if (kind==='arrow') {
    const [a,b]=arrowEnds(m), dx=b.x-a.x,dy=b.y-a.y;
    const len=Math.max(1,Math.hypot(dx,dy)), size=Math.min(stroke,len/5);
    c.translate(a.x-m.x,a.y-m.y); c.rotate(Math.atan2(dy,dx));
    const base=len-size*4,half=size*.52;
    c.beginPath(); c.moveTo(0,-half); c.lineTo(base,-half);
    c.lineTo(base,-2*size); c.lineTo(len,0); c.lineTo(base,2*size);
    c.lineTo(base,half); c.lineTo(0,half); c.arc(0,0,half,Math.PI/2,Math.PI*1.5); c.closePath();
    bubble(c,Math.max(.8,size*.62),color);
  } else if (kind==='pen') {
    const p=m.points;
    c.beginPath();
    c.moveTo(w*p[0]/1000,h*p[1]/1000);
    for (let i=2;i<p.length-2;i+=2) {
      c.quadraticCurveTo(w*p[i]/1000,h*p[i+1]/1000,
        w*(p[i]+p[i+2])/2000,h*(p[i+1]+p[i+3])/2000);
    }
    c.lineTo(w*p.at(-2)/1000,h*p.at(-1)/1000);
    edge(c,stroke*1.52,contrast);edge(c,stroke,color);
  } else if (kind==='ring') {
    const size=Math.min(stroke,Math.min(w,h)/3);
    c.beginPath();
    c.ellipse(w/2,h/2,Math.max(.1,w/2-size),Math.max(.1,h/2-size),0,0,TAU);
    edge(c,size*1.6,contrast);edge(c,size,color);
  } else if (kind==='highlight') {
    c.globalAlpha=[0,.24,.4,.6][m.weight]||.4;
    c.fillStyle=color;
    roundBox(c,0,0,w,h,Math.min(h*.17,stroke*.5));
    c.fill();
  } else if (kind==='step') {
    c.translate(w/2,h/2);
    const d=Math.min(w,h);
    c.beginPath(); c.arc(0,0,d*.435,0,TAU);
    bubble(c,d*.092,color);
    centerText(c,String(m.n),d*.68,d*([0,.46,.53,.59][m.weight]||.53),contrast);
  } else if (kind==='stamp') drawSticker(c,m);
  else if (kind==='text') drawNote(c,m);
}

/** Direct preview for a temporary pencil stroke or editing card. */
export function paintMarkPreview(ctx,m) {
  ctx.save();
  try {
    ctx.translate(m.x,m.y);
    ctx.beginPath();ctx.rect(0,0,m.w,m.h);ctx.clip();
    drawLocal(ctx,m);
  } finally {ctx.restore();}
}

/* Band rendering in browsers otherwise changes antialiasing near the cut.
 * Rasterize each graphic on a transparent local grid first. The grid only
 * contains the annotation, never screenshot or mask pixels. Drop all live
 * tiles when the project closes. Limit both canvas count and total RGBA area.
 */
const side=512, maxPixels=4*1024*1024, lru=new Map();
let tiles=new WeakMap(), pixels=0;
function release(canvas) {
  const {bucket,key,area}=lru.get(canvas);
  bucket.delete(key);lru.delete(canvas);
  canvas.width=canvas.height=1;
  pixels-=area;
}
export function clearMarkCache() {
  for (const c of lru.keys()) release(c);
  tiles=new WeakMap();
}
function part(factory,m,x,y) {
  const key=x+':'+y;
  let bucket=tiles.get(m);
  if (!bucket) {bucket=new Map();tiles.set(m,bucket);}
  let canvas=bucket.get(key);
  if (canvas) {
    const cached=lru.get(canvas), c=canvas.getContext('2d');
    if (c && !c.isContextLost?.()) {
      lru.delete(canvas);lru.set(canvas,cached);
      return canvas;
    }
    release(canvas);
  }
  const w=Math.min(side,m.w-x),h=Math.min(side,m.h-y),area=w*h;
  while (pixels+area>maxPixels || lru.size>=96) release(lru.keys().next().value);
  canvas=factory.createElement('canvas');
  canvas.width=w; canvas.height=h;
  const c=canvas.getContext('2d');
  if (!c || c.isContextLost?.()) throw new Error('标注绘制失败，请释放设备内存再试。');
  c.translate(-x,-y);
  drawLocal(c,m);
  if (c.isContextLost?.()) throw new Error('标注绘制失败，请释放设备内存再试。');
  // A restored canvas reports healthy but has lost all its old pixels.
  canvas.addEventListener?.('contextlost',()=>{
    if (lru.has(canvas)) release(canvas);
  },{once:true});
  bucket.set(key,canvas); lru.set(canvas,{bucket,key,area});pixels+=area;
  return canvas;
}
/** Called by core after opaque masks and before downsampling.
 * clip is a source-pixel rectangle within the stitched document. */
export function paintMarks(ctx,marks,clip) {
  if (!marks?.length) return;
  const factory=ctx.canvas?.ownerDocument || globalThis.document;
  ctx.save();
  try {
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    if (clip) {ctx.beginPath();ctx.rect(clip.x,clip.y,clip.w,clip.h);ctx.clip();}
    for (const m of marks) {
      const l=clip?Math.max(0,clip.x-m.x):0,t=clip?Math.max(0,clip.y-m.y):0;
      const r=clip?Math.min(m.w,clip.x+clip.w-m.x):m.w;
      const b=clip?Math.min(m.h,clip.y+clip.h-m.y):m.h;
      if (r<=l || b<=t) continue;
      if (!factory?.createElement) {paintMarkPreview(ctx,m);continue;}
      for (let y=Math.floor(t/side)*side;y<b;y+=side) {
        for (let x=Math.floor(l/side)*side;x<r;x+=side) {
          ctx.drawImage(part(factory,m,x,y),m.x+x,m.y+y);
        }
      }
    }
  } finally {ctx.restore();}
}
