/**
 * Deterministic synthetic screen fixtures. No font, network, photo library,
 * prior screenshot, or personally identifying content is required.
 */
export function random(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

export function blank(width, height, color = [255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < data.length; p += 4) {
    data[p] = color[0]; data[p + 1] = color[1]; data[p + 2] = color[2]; data[p + 3] = 255;
  }
  return {width, height, data};
}

export function rectangle(img, x, y, w, h, color) {
  const right = Math.min(img.width, Math.round(x + w)), bottom = Math.min(img.height, Math.round(y + h));
  for (let j = Math.max(0, Math.round(y)); j < bottom; j++) {
    for (let i = Math.max(0, Math.round(x)); i < right; i++) {
      const p = (j * img.width + i) * 4;
      img.data[p] = color[0]; img.data[p + 1] = color[1]; img.data[p + 2] = color[2]; img.data[p + 3] = 255;
    }
  }
}

function symbols(image, x, y, count, unit, tone, rng) {
  for (let k = 0; k < count; k++) {
    const d = x + k * unit * 0.93;
    rectangle(image, d, y, Math.max(1, unit * 0.13), unit * (0.65 + rng() * 0.32), tone);
    rectangle(image, d + unit * 0.22, y + unit * rng() * 0.8, unit * (0.2 + rng() * 0.54), Math.max(1, unit * 0.14), tone);
    if (rng() < 0.75) rectangle(image, d + unit * rng() * 0.71, y, Math.max(1, unit * 0.11), unit * (0.37 + rng() * 0.54), tone);
    if (rng() < 0.5) rectangle(image, d + unit * 0.15, y + unit * 0.33, unit * 0.36, Math.max(1, unit * 0.14), tone);
  }
}

export function feed({width = 360, height = 3000, seed = 5, dark = false, mode = 'chat'} = {}) {
  const rng = random(seed);
  const bg = dark ? [19, 21, 26] : [247, 248, 250];
  const text = dark ? [238, 240, 246] : [26, 27, 33];
  const img = blank(width, height, bg);
  const rect = (...args) => rectangle(img, ...args);
  const unit = Math.max(6, Math.round(width / 26));
  if (mode === 'periodic') {
    for (let y = 0; y < height; y += 90) {
      rect(8, y + 8, 32, 32, [71, 42, 224]);
      symbols(img, 60, y + 16, 11, unit, text, random(92));
      rect(0, y + 89, width, 1, [121, 121, 121]);
    }
  } else if (mode === 'article') {
    for (let y = unit; y < height; y += Math.floor(unit * (1.6 + rng() * 0.6))) {
      const count = Math.floor(7 + 17 * rng());
      symbols(img, unit, y, count, unit, text, rng);
    }
  } else if (mode === 'texture') {
    for (let p = 0; p < img.data.length; p += 4) {
      img.data[p] = rng() * 255;
      img.data[p + 1] = rng() * 255;
      img.data[p + 2] = rng() * 255;
    }
  } else {
    for (let y = unit; y < height;) {
      const own = rng() > 0.64, avatar = own ? width - unit * 3.5 : unit * 0.5;
      const hue = own ? [105, 132, 232] : rng() > 0.5 ? [219, 95, 98] : [29, 134, 143];
      rect(avatar, y, 3 * unit, 3 * unit, hue);
      rect(avatar + unit * 0.65, y + unit * 0.7, 1.2 * unit, 0.5 * unit, [255, 255, 255]);
      const count = Math.floor(4 + rng() * 14);
      const message = own ? width - unit * (5.4 + count) : unit * 4.25;
      const rows = rng() > 0.72 ? 2 : 1;
      rect(message, y, unit * (count + 1.2), unit * (1.1 + 1.4 * rows),
        dark ? (own ? [38, 61, 121] : [55, 56, 62]) : (own ? [175, 234, 145] : [255, 255, 255]));
      for (let line = 0; line < rows; line++) symbols(img, message + unit * 0.6, y + (0.55 + line * 1.4) * unit, count, unit, text, rng);
      y += Math.max(12, Math.round(unit * (2.8 + rows * 1.4 + rng() * 1.5)));
    }
  }
  return img;
}

export function viewport(source, offset, {height = 724, top = 70, bottom = 60, noise = 0,
    dark = false, moving = true, seed = 1, xShift = 0} = {}) {
  const w = source.width;
  const paper = dark ? [45, 47, 52] : [254, 254, 255];
  const ink = dark ? [244, 244, 248] : [23, 23, 28];
  const img = blank(w, height, paper);
  const rng = random(seed);
  for (let row = top; row < height - bottom; row++) {
    const start = ((offset + row - top) * w + Math.max(0, xShift)) * 4;
    const end = start + (w - Math.abs(xShift)) * 4;
    img.data.set(source.data.subarray(start, end), (row * w + Math.max(0, -xShift)) * 4);
  }
  if (top) {
    symbols(img, 0.24 * w, Math.floor(top * 0.35), 8, Math.floor(w / 26), ink, random(42));
    rectangle(img, 0, top - 1, w, 1, [145, 145, 145]);
    if (moving) symbols(img, 0.04 * w, 2, 4, Math.floor(w / 41), ink, rng);
  }
  if (bottom) {
    for (let i = 0; i < 4; i++) rectangle(img, w * (0.1 + i * 0.23), height - bottom * 0.7, bottom / 3, bottom / 3, [85, 85, 100]);
    rectangle(img, 0, height - bottom, w, 1, [185, 185, 185]);
    rectangle(img, w * 0.32, height - bottom * 0.14, w * 0.36, 3, ink);
  }
  if (moving) rectangle(img, w - 4, top + (height - top - bottom) * rng() * 0.7, 3, height * 0.12, [120, 120, 122]);
  if (noise) {
    for (let p = 0; p < img.data.length; p += 4) {
      const jitter = (rng() * 2 - 1) * noise;
      img.data[p] += jitter; img.data[p + 1] += jitter; img.data[p + 2] += jitter;
    }
  }
  return img;
}

// Stationary wallpaper under moving text. The same synthetic seed also
// generates unrelated screens, reversed order and a large shared card.
function wallpaper(w,h,seed,dark){
 const bg=blank(w,h,dark?[32,34,45]:[236,242,251]);
 const r=random(seed);
 for(let i=0;i<55;i++){
  const c=()=>Math.round((dark?27:238)+(dark?1:-1)*r()*110);
  rectangle(bg,w*r()*.95,h*r()*.95,w*(.04+.23*r()),h*(.01+.1*r()),[c(),c(),c()]);
 }
 return bg;
}
function layer(a,wall,top,bottom,dark){
 const n=a.width;
 for(let y=top;y<a.height-bottom;y++)for(let x=0;x<n;x++){
  const p=(y*n+x)*4;
  if(a.data[p] ===(dark?19:247)&&a.data[p+1]===(dark?21:248)){
    a.data[p]=wall.data[p];a.data[p+1]=wall.data[p+1];a.data[p+2]=wall.data[p+2];
  }
 }
}

export function wallpaperPair(type,seed) {
  const r=random(seed*81283),dark=r()>.43,w=Math.floor(275+r()*220),h=Math.round(w*(1.5+r()*.96));
  const top=Math.round(h*(.07+.08*r())), bottom=Math.round(h*(.05+.09*r())),available=h-top-bottom;
  const dy=type==='gap'?available+25:type==='same'?0:Math.round(available*(.14+.53*r()));
  const mode=['chat','periodic','article'].includes(type)?type:r()>.5?'article':'chat';
  const input={width:w,height:available+dy+5,dark,mode,seed};
  const cfg={height:h,top,bottom,dark};
  const source=feed(input);
  const alt=type==='other'||type==='shared-card'?feed({...input,seed:seed+100203}):source;
  const a=viewport(source,0,{...cfg,seed:seed+47}),b=viewport(alt,dy,{...cfg,seed:seed+15});
  const wall=wallpaper(w,h,seed*123,dark);
  layer(a,wall,top,bottom,dark);layer(b,wall,top,bottom,dark);
  if(type==='shared-card'){
    // An unrelated screen may repeat a large card but differ before and after.
    const overlap=available-dy;
    const begin=top+Math.floor(.15*overlap),size=Math.floor(.55*overlap);
    b.data.set(a.data.subarray((begin+dy)*w*4,(begin+dy+size)*w*4),begin*w*4);
  }
  const frames=type==='reverse'?[b,a]:[a,b];
  return {frames,dark,w,h,top,bottom,dy};
}
