/**
 * On-device privacy suggestions. Everything works in the visible, stitched
 * coordinate system. No long canvas, decoding QR payloads, OCR or face ID.
 * Scores rank visual similarity / geometry only; a user must review the result.
 */
import {placeInk,inkBand} from './line-ink.js'
const MAX_RESULTS = 180;

const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const area = box => box.w * box.h;
function overlap(a, b) {
  const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return dx > 0 && dy > 0 ? dx * dy / Math.min(area(a), area(b)) : 0;
}

function bounded(layout, x1, y1, x2, y2) {
  const x = clamp(Math.floor(x1), 0, layout.width);
  const y = clamp(Math.floor(y1), 0, layout.height);
  return { x, y, w: clamp(Math.ceil(x2), x, layout.width) - x,
    h: clamp(Math.ceil(y2), y, layout.height) - y };
}

function check(signal) {
  if (signal?.aborted) throw new DOMException('查找已取消', 'AbortError');
}

/** Yield on long scans so the user can still cancel or leave the tool. */
function reporter({ signal, onProgress }) {
  check(signal);
  let last = performance.now();
  return async value => {
    check(signal);
    onProgress?.(value);
    if (value < 1 && performance.now() - last > 18) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise(done => setTimeout(done, 0));
      last = performance.now();
    }
    check(signal);
  };
}

/** Read *visible* source rows only. A band may span any number of seams. */
function read(layout, x, y, w, h, data) {
  let copied = 0;
  for (const seg of layout.segments) {
    const start = Math.max(y, seg.y), end = Math.min(y + h, seg.y + seg.h);
    if (start >= end) continue;
    const frame = seg.frame;
    const src = seg.top + start - seg.y;
    if (frame.canvas) {
      const ctx = frame.canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('设备内存不足，暂时无法读取图片');
      const part = ctx.getImageData(x, src, w, end - start).data;
      if (!data && end - start === h) return part;
      data ??= new Uint8ClampedArray(w * h * 4);
      data.set(part, (start - y) * w * 4);
    } else {
      // The off-screen codec suite shares the stitcher's raw RGBA format.
      if (frame.data?.length !== frame.width * frame.height * 4)
        throw new Error('未能读取图片，请重新导入');
      data ??= new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < end-start; row++) {
        const offset = 4 * ((src + row) * frame.width + x);
        data.set(frame.data.subarray(offset, offset + w*4), (start - y + row) * w * 4);
      }
    }
    copied += end - start;
  }
  if (copied !== h) throw new Error('接缝已改变，请重新查找');
  return data;
}

/** Reuse the overlap so the same canvas row is not read repeatedly. */
function rollingReader(layout, capacity) {
  const stride = 4 * layout.width;
  const buffer = new Uint8ClampedArray(stride * Math.min(capacity, layout.height));
  let start = 0, end = 0;
  return (row, h) => {
    const kept = clamp(end - row, 0, h);
    if (kept > 0) buffer.copyWithin(0, (row - start)*stride, (row - start + kept)*stride);
    if (h > kept) read(layout, 0, row+kept, layout.width, h-kept, buffer.subarray(kept * stride));
    start = row;
    end = row + h;
    return buffer;
  };
}

function ranked(list) {
  return list.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
}

// A tighter manual mask may already hide the complete icon while not hiding
// the suggestion's extra safety padding. A one-pixel gap is NOT a full cover.
function covered(box, exclude) {
  return exclude?.some(m => m.x <= box.x && m.y <= box.y &&
    m.x + m.w >= box.x + box.w && m.y + m.h >= box.y + box.h);
}

// Only accept a match once its entire vertical neighborhood was searched.
// Otherwise the 180th item could be a shifted near-match cut off before its
// exact neighbor. Existing covers also must not consume a fresh review batch.
function takeReady(pending, results, row, exclude) {
  let write = 0;
  for (const item of pending) {
    if (item.y + item.h > row) pending[write++] = item;
    else if (results.length < MAX_RESULTS && !covered(item, exclude)) results.push(item);
  }
  pending.length = write;
}

function addBest(list, candidate) {
  const index = list.findIndex(item => overlap(item, candidate) > 0.45);
  if (index < 0) list.push(candidate);
  else if (list[index].score < candidate.score) list[index] = candidate;
}

const diff = (r, g, b, p) => Math.abs(r-p.r) + Math.abs(g-p.g) + Math.abs(b-p.b);

/**
 * Reject content that is translation-invariant on either axis: a divider,
 * fine stripes or a repeated tile yields thousands of equally valid places.
 */
function ambiguous(data, w, h, points) {
  for (const extent of [1, 2, 3, 4, 6, 8, 10, 12, 16]) {
    for (const vert of [false, true]) {
      if (extent * 3 >= (vert ? h : w)) continue;
      let delta = 0, count = 0;
      for (const p of points) {
        const x = p.x + (vert ? 0 : extent), y = p.y + (vert ? extent : 0);
        if (x >= w || y >= h) continue;
        const i = 4 * (y*w+x);
        delta += Math.min(160, diff(data[i], data[i+1], data[i+2], p));
        count++;
      }
      if (delta < count * 1.4) return true;
    }
  }
  return false;
}

/**
 * A long line of digits can agree at 99% of pixels yet differ at its end.
 * For probable text, compare *local* contrast in vertical strips, including
 * the two edges. Light low-pass filtering tolerates JPEG and interpolation.
 */
function inkAt(data, i, stride, bg) {
  const y = 2 * data[i] + 5 * data[i+1] + data[i+2];
  const around = data[i-3] + data[i+5] + data[i-stride+1] + data[i+stride+1];
  return Math.max(0, Math.abs(y / 16 + around / 8 - bg) - 7);
}

function describeInk(data, w, h, stride, bg) {
  const ground = (2*bg.r + 5*bg.g + bg.b)/8;
  const count = clamp(Math.round(2.5*w/h), 3, 32);
  const samples = Array.from({ length: count }, () => []);
  const step = Math.max(1, Math.floor(Math.sqrt(w*h/4000)));
  const contrast = new Float64Array(count);
  for (let x = 1; x < w-1; x += step) {
    const bin = Math.floor(x*count/w);
    for (let y = 1; y < h-1; y += step) {
      const ink = inkAt(data, 4*(y*w+x), w*4, ground);
      samples[bin].push({ offset: 4*(y*stride+x), ink });
      contrast[bin] += ink;
    }
  }
  let active = 0;
  const blocks = [];
  for (let j = 0; j < count; j++) {
    const block = samples[j];
    if (contrast[j] < block.length * 4) continue;
    blocks.push({ samples: block, contrast: contrast[j] });
    active += contrast[j];
  }
  if (blocks.length < 2 || active < 700) return null;
  return { blocks, ground, stride: 4*stride };
}

function checkInk(data, origin, { blocks, ground, stride }) {
  let max = 0, total = 0, norm = 0;
  for (const block of blocks) {
    let error = 0, mass = block.contrast;
    for (const p of block.samples) {
      const ink = inkAt(data, origin+p.offset, stride, ground);
      error += Math.max(0, Math.abs(ink-p.ink) - 4);
      mass += ink;
    }
    total += error;
    norm += mass;
    max = Math.max(max, error / mass);
  }
  const mean = total / norm;
  return 1 - 0.68 * mean - 0.96 * Math.max(0, max - mean * 1.35);
}

/**
 * Compare the selected object rather than a large, often flat background.
 * Quantized colour frequencies identify low-information samples. Anchor
 * selection rewards distinct colours at well-separated, stable locations.
 * The full check then weights ink and edges more than flat white space.
 */
function describe(data, w, h, stride) {
  const insetX = Math.floor(w * 0.075), insetY = Math.floor(h * 0.075);
  const innerW = w - 2 * insetX, innerH = h - 2 * insetY;
  const nx = Math.min(40, innerW), ny = Math.min(34, innerH);
  const points = [], counts = new Uint16Array(4096);
  let bg, max = 0;
  for (let j = 0; j < ny; j++) {
    const y = insetY + Math.floor((j + 0.5) * innerH / ny);
    for (let k = 0; k < nx; k++) {
      const x = insetX + Math.floor((k + 0.5) * innerW / nx);
      const i = 4 * (y * w + x);
      const r = data[i], g = data[i+1], b = data[i+2];
      const bin = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
      const point = { x, y, r, g, b, offset: 4 * (y * stride + x), bin };
      const count = ++counts[bin];
      if (count > max) { max = count; bg = point; }
      let noise = 0;
      for (const d of [-4, 4, -w*4, w*4]) {
        if (i + d >= 0 && i + d + 2 < data.length)
          noise += diff(data[i+d], data[i+d+1], data[i+d+2], point);
      }
      point.stability = 1 / (1 + noise / 460);
      points.push(point);
    }
  }
  // With dense bold labels the ink can occupy more pixels than its ground.
  // Prefer a flat surrounding edge if it also occurs inside the selection.
  if (w > h * 1.25) {
    const edge = new Uint16Array(4096);
    let top = 0, samples = 0;
    for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 128))) {
      for (const row of [0, h - 1]) {
        const i = 4 * (row*w+x);
        const bin = (data[i] >> 4) * 256 + (data[i+1] >> 4) * 16 + (data[i+2] >> 4);
        if (++edge[bin] > edge[top]) top = bin;
        samples++;
      }
    }
    if (edge[top] > samples*0.62 && counts[top] > points.length*0.1)
      bg = points.find(p => p.bin === top);
  }
  let distinctive = 0, mass = 0;
  for (const p of points) {
    const contrast = diff(p.r, p.g, p.b, bg);
    if (contrast > 62) distinctive++;
    p.weight = 1 + 5 * Math.min(1, contrast / 160);
    p.rank = (0.28 + Math.min(contrast / 240, 1)) *
      (0.5 + p.stability) * (1.06 - 0.6 * counts[p.bin] / points.length);
    p.spread = 1;
    mass += p.weight;
  }
  // A blank patch is not evidence of a repeat, even if its pixels are identical.
  if (distinctive < Math.max(5, points.length * 0.015)) return null;
  if (ambiguous(data, w, h, points)) return null;
  const ink = w >= 1.25*h && max > points.length*0.34 ? describeInk(data, w, h, stride, bg) : null;
  const anchors = [];
  for (let j = 0; j < 16; j++) {
    let best, highest = 0;
    for (const p of points) {
      // The first pair must disagree in colour. Otherwise a blank area can
      // reach the expensive stage just by matching several white samples.
      const rank = j === 1 ? Math.min(1, diff(p.r, p.g, p.b, anchors[0]) / 240) *
        (0.4 + p.stability) * (0.8 + p.spread) : p.rank * p.spread;
      if (rank > highest) { highest = rank; best = p; }
    }
    anchors.push(best);
    for (const p of points) {
      const colour = diff(p.r, p.g, p.b, best) / 330;
      const dx = (p.x - best.x) / w, dy = (p.y - best.y) / h;
      const distance = Math.sqrt(dx * dx + dy * dy);
      p.spread = Math.min(p.spread, Math.min(1, 3.7 * distance) *
        (0.22 + Math.min(1.2, colour * (j === 0 ? 1.8 : 1))));
    }
  }
  const icon = !ink && w > 0.7*h && w < 1.42*h && w >= 16 && h >= 16;
  return { anchors, points, mass, ink, icon, stride:4*stride, template:data, w };
}

// When a small icon is downscaled before a screenshot is split, identical
// edges often land on opposite halves of a pixel. Compare four consistent
// half-row shifts, never independently moving pixels inside the patch.
function alignSmallIcon(data, origin, descriptor, pixel) {
  const { stride, template, w, points, mass } = descriptor;
  const errors = [0, 0, 0, 0];
  for (const p of points) {
    const t = (p.y*w+p.x) * 4, i = origin + p.offset;
    let north = 0, south = 0, back = 0, ahead = 0;
    for (let k = 0; k < 3; k++) {
      const a = template[t+k], b = data[i+k];
      north += Math.abs(2*a-b-data[i+k-stride]);
      south += Math.abs(2*a-b-data[i+k+stride]);
      back += Math.abs(2*b-a-template[t+k-w*4]);
      ahead += Math.abs(2*b-a-template[t+k+w*4]);
    }
    errors[0] += Math.max(0, Math.min(114, north/6 - 5)) * p.weight;
    errors[1] += Math.max(0, Math.min(114, south/6 - 5)) * p.weight;
    errors[2] += Math.max(0, Math.min(114, back/6 - 5)) * p.weight;
    errors[3] += Math.max(0, Math.min(114, ahead/6 - 5)) * p.weight;
  }
  return Math.max(pixel, 1 - Math.min(...errors) / (mass * 65));
}

function verify(data, origin, descriptor) {
  let error = 0;
  const small = descriptor.icon && descriptor.w <= 112;
  const limit = descriptor.mass * (descriptor.ink ? 38 : small ? 34 : 22);
  for (const p of descriptor.points) {
    const i = origin + p.offset;
    const d = diff(data[i], data[i+1], data[i+2], p) / 3;
    // Small RGB fluctuations are common with screenshots shared as JPEG.
    error += Math.max(0, Math.min(114, d - 5)) * p.weight;
    if (error > limit) return 0;
  }
  const pixel = 1 - error / (descriptor.mass * 65);
  if (small && pixel < 0.95)
    return alignSmallIcon(data, origin, descriptor, pixel);
  if (!descriptor.ink) return pixel;
  const shape = checkInk(data, origin, descriptor.ink);
  return Math.min(shape + 0.04 * (1 - shape), 0.32 * pixel + 0.68 * shape);
}


// In a small profile image, similar eyes or strokes can dominate the weighted
// matcher while an otherwise conspicuous colour changes. For review, demote
// rather than remove those candidates. The disk avoids background corners.
// The matching kernel, template coordinates and selected seed stay unchanged.
function differsInTone(data, origin, points) {
  let r=0,g=0,b=0;
  for(const p of points){
    const i=origin+p.offset;
    r+=data[i]-p.r; g+=data[i+1]-p.g; b+=data[i+2]-p.b;
  }
  return Math.max(r,g,b)-Math.min(r,g,b)>14*points.length ||
    Math.max(Math.abs(r),Math.abs(g),Math.abs(b))>24*points.length;
}

// A scaled avatar can put the strongest facial detail one row to either
// side of the actual silhouette. Realign using the outer annulus only;
// never move the seed, enlarge the box, or access another source image.
function iconContour(data, origin, descriptor) {
  const {stride,ring}=descriptor;
  let up=0,down=0,current=0;
  for(const p of ring) {
    const i=origin+p.offset;
    const delta=(i)=>Math.min(312,Math.abs(data[i]-p.r)+Math.abs(data[i+1]-p.g)+Math.abs(data[i+2]-p.b));
    up+=delta(i-stride); down+=delta(i+stride); current+=delta(i);
  }
  const best=Math.min(up,down);
  if(best*1.24>=current||current-best<ring.length*2||up===down)return 0;
  return up<down?-1:1;
}
function contourPoints(art,w,h,width) {
  const ring=[],step=Math.max(1,Math.floor(Math.max(w,h)/54));
  for(let y=1;y<h-1;y+=step)for(let x=0;x<w;x+=step){
    const rr=((x+.5)/w-.5)**2+((y+.5)/h-.5)**2;
    if(rr<.195||rr>.32)continue;
    const i=(y*w+x)*4;
    ring.push({offset:(y*width+x)*4,r:art[i],g:art[i+1],b:art[i+2]});
  }
  return ring;
}
function scanBand(data, yOffset, rows, width, rect, descriptor, pending, results, exclude) {
  const { anchors } = descriptor;
  const anchorLimit = descriptor.ink ? 78 : descriptor.icon ? 86 : 48;
  const a = anchors[0], b = anchors[1];
  const aOffset = a.offset, bOffset = b.offset;
  const minContrast = Math.min(110, diff(a.r, a.g, a.b, b) * 0.40);
  const w = rect.w, h = rect.h;
  for (let dy = 0; dy < rows; dy++) {
    let origin = 4 * dy * width;
    const y = yOffset + dy;
    if (pending.length) takeReady(pending, results, y, exclude);
    if (results.length >= MAX_RESULTS) return;
    positions: for (let x = 0; x <= width - w; x++, origin += 4) {
      let i = origin + aOffset;
      let d = Math.abs(data[i]-a.r) + Math.abs(data[i+1]-a.g) + Math.abs(data[i+2]-a.b);
      if (d > 170) continue;
      i = origin + bOffset;
      d += Math.abs(data[i]-b.r) + Math.abs(data[i+1]-b.g) + Math.abs(data[i+2]-b.b);
      if (d > 235) continue;
      const j = origin + aOffset;
      if (Math.abs(data[i]-data[j]) + Math.abs(data[i+1]-data[j+1]) +
          Math.abs(data[i+2]-data[j+2]) < minContrast) continue;
      for (let n = 2; n < anchors.length; n++) {
        const p = anchors[n];
        i = origin + p.offset;
        d += Math.min(200, diff(data[i], data[i+1], data[i+2], p));
        if (d > (descriptor.icon ? 350 : 215) + n * anchorLimit) continue positions;
      }
      if (Math.abs(rect.x - x) < w && Math.abs(rect.y - y) < h &&
          (w - Math.abs(rect.x - x)) * (h - Math.abs(rect.y - y)) > 0.4 * w * h) continue;
      const score = verify(data, origin, descriptor);
      if (score < 0.71) continue;
      const proposal={ x, y, w, h, score, kind: 'match' };
      if(descriptor.disc){
        if(differsInTone(data,origin,descriptor.disc))proposal.toneChanged=true;
        if(!proposal.toneChanged && descriptor.ring && score<.995){
          const shift=iconContour(data,origin,descriptor);
          if(y+shift>=0 && y+shift+h<=descriptor.maxHeight)proposal.y+=shift;
        }
      }
      addBest(pending, proposal);
    }
  }
}

/**
 * Find other occurrences of one user-selected visual patch, not a person's
 * identity. A scale, theme, layout or content change can prevent a match.
 */
export async function findMatches(layout, rect, options = {}) {
  const progress = reporter(options);
  await progress(0);
  const { width, height } = layout;
  const bounds = bounded(layout, rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
  const { x, y, w, h } = bounds;
  if (!(w >= 8 && h >= 8 && w <= 2048 && h <= 2048 && w * h <= 2_000_000)) {
    await progress(1);
    return [];
  }
  const artwork = read(layout, x, y, w, h);
  const descriptor = describe(artwork, w, h, width);
  const line = descriptor && options.compareInk && placeInk(artwork, w, h, width);
  const results = [], pending = [];
  if (descriptor) {
    if (options.iconReview && descriptor.icon && !line && rect.kind!=='name' &&
        Math.max(w,h)<=Math.min(256,layout.width*.24) &&
        (rect.alias || x+w<=layout.width*.30 || x>=layout.width*.70)){
      descriptor.maxHeight=height;
      if(!rect.alias && !rect.role && Math.max(w,h)<=152)descriptor.ring=contourPoints(artwork,w,h,width);
      descriptor.disc=descriptor.points.filter(p=>
        ((p.x+.5)/w-.5)**2 + ((p.y+.5)/h-.5)**2 < .21);
    }
    const step = clamp(Math.floor(620_000 / width), 64, 700);
    const end = height - h + 1;
    const band = rollingReader(layout, step + h - 1);
    for (let row = 0; row < end; row += step) {
      const rows = Math.min(end - row, step);
      const pixels = band(row, rows + h - 1);
      if (line) {
        inkBand(pixels, rows, line, dy => {
          if (pending.length) takeReady(pending, results, row+dy, options.exclude);
          return results.length < MAX_RESULTS;
        }, (left, dy, similarity) => {
          const top = row + dy;
          if (Math.max(0, w-Math.abs(left-x))*Math.max(0, h-Math.abs(top-y)) > 0.4*w*h) return;
          // Appearance-only matches on different backgrounds always remain
          // below the usual preselection threshold. Review individually.
          addBest(pending, { x:left, y:top, w, h, score:0.84*similarity, kind:'match' });
        });
      } else scanBand(pixels, row, rows, width, bounds, descriptor, pending, results, options.exclude);
      if (results.length >= MAX_RESULTS) break;
      if (row + rows < end) await progress((row + rows) / end);
    }
  }
  takeReady(pending, results, Infinity, options.exclude);
  await progress(1);
  if(descriptor?.disc)for(const box of results){
    if(box.toneChanged)box.score=Math.min(.84,box.score);
  }
  return ranked(results);
}

/**
 * Chat layouts usually have small square / circular pictures aligned in a
 * margin. Compare each row against its own edge colour, flood the resulting
 * foreground, and demand consistency across rows before preselecting a box.
 */
function collectSide(data, width, height, y0, from, to, right, candidates, fallback = false) {
  const pitch = Math.max(1, Math.floor(width / 400));
  const cols = Math.ceil(width * 0.24 / pitch), rows = Math.floor(height / pitch);
  if (cols < 12 || rows < 12) return;
  const dir = right ? -4 : 4;
  const bins = fallback ? new Uint16Array(4096) : null;
  let modal = -1, high = 0;
  if (fallback) for (let y = 0; y < rows; y++) {
    const start = 4 * ((y * pitch + (pitch >> 1)) * width + (right ? width - 1 : 0));
    const i = start + dir * Math.max(1, Math.floor(width * 0.006));
    const bin = (data[i] >> 4) * 256 + (data[i+1] >> 4) * 16 + (data[i+2] >> 4);
    const count = ++bins[bin];
    if (count > high) { high = count; modal = i; }
  }
  // Second pass: ignore small wallpaper contrasts relative to the strip's
  // dominant colour. Skip if no such colour exists or the margin is uniform.
  if (fallback && (high < 0.12 * rows || high > 0.95 * rows)) return;
  const binary = new Uint8Array(cols * rows);
  const solid = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    const start = 4 * ((y * pitch + (pitch >> 1)) * width + (right ? width - 1 : 0));
    const edge = fallback ? modal : start + dir * Math.max(1, Math.floor(width * 0.006));
    const r = data[edge], g = data[edge+1], b = data[edge+2];
    for (let x = 0; x < cols; x++) {
      const i = start + dir * (x * pitch + (pitch >> 1));
      const contrast = Math.abs(data[i]-r) + Math.abs(data[i+1]-g) + Math.abs(data[i+2]-b);
      if (contrast > (fallback ? 240 : 62)) binary[y * cols + x] = 1;
      if (contrast > 138) solid[y * cols + x] = 1;
    }
  }
  const queue = new Int32Array(binary.length);
  for (let p = 0; p < binary.length; p++) {
    if (!binary[p]) continue;
    binary[p] = 0;
    let left = cols, top = rows, bottom = 0, rightX = 0;
    let a = cols, b = rows, c = -1, d = -1;
    let n = 1;
    queue[0] = p;
    for (let j = 0; j < n; j++) {
      const v = queue[j], x = v % cols, y = Math.floor(v / cols);
      if (solid[v]) {
        a = Math.min(a, x); b = Math.min(b, y);
        c = Math.max(c, x); d = Math.max(d, y);
      }
      left = Math.min(left, x); top = Math.min(top, y);
      rightX = Math.max(rightX, x); bottom = Math.max(bottom, y);
      for (let yy = Math.max(0, y-1); yy <= Math.min(rows-1, y+1); yy++) {
        let i = yy * cols + Math.max(x-1, 0);
        const end = yy * cols + Math.min(cols-1, x+1);
        for (; i <= end; i++) {
          if (binary[i]) { binary[i] = 0; queue[n++] = i; }
        }
      }
    }
    const w = (rightX-left+1) * pitch, h = (bottom-top+1) * pitch;
    const y = y0 + top * pitch;
    const centerY = y + h / 2;
    const margin = left * pitch;
    const fill = n * pitch * pitch / (w * h);
    if (centerY < from || centerY >= to || margin < width * 0.006 ||
        margin > width * 0.107 || w < Math.max(10, width * 0.055) ||
        w > width * 0.175 || h < w * 0.29 || h > w * 1.26 ||
        fill < 0.35 || rightX >= cols-1) continue;
    // A JPEG edge can bleed one sample beyond the original object. Use the
    // stronger outline only to test existing coverage, never to shrink a mask.
    const core = a-left <= 1 && b-top <= 1 && rightX-c <= 1 && bottom-d <= 1 && c >= a && d >= b
      ? { x: right ? width-(c+1)*pitch : a*pitch, y:y0 + b*pitch,
          w:(c-a+1)*pitch, h:(d-b+1)*pitch } : null;
    candidates.push({ x: right ? width - margin - w : margin, y, w, h, margin, fill, core });
  }
}

// A strong-colour island may be wallpaper too. Accept it only when at least
// four shapes line up and at least two were supported by the normal pass.
function mergeAlternate(width, existing, alternate) {
  if (existing.length < 2 || alternate.length < 4) return;
  const tolerance = Math.max(3, width*0.012);
  const reliable = alternate.filter(c => Math.abs(c.w-c.h) < c.w*0.15 &&
    c.w >= width*0.06 && c.w <= width*0.15 && c.fill > 0.37);
  const peers = new Set(reliable.filter(c => existing.some(e => overlap(c,e) > 0.8)));
  for (const c of reliable) {
    let n = 0, support = 0;
    for (const other of reliable) {
      if (Math.abs(c.w-other.w) > tolerance || Math.abs(c.margin-other.margin) > tolerance) continue;
      n++;
      if (peers.has(other)) support++;
      if (n >= 4 && support >= 2) break;
    }
    if (n < 4 || support < 2) continue;
    const pos = existing.findIndex(e => overlap(e,c) > 0.45);
    if (pos < 0) existing.push(c);
    else {
      const previous = existing[pos];
      if (Math.abs(previous.w-previous.h) > c.w*0.10 &&
          c.w >= previous.w*0.72 && c.h >= previous.h*0.72) existing[pos] = c;
    }
  }
}

function avatarSuggestions(layout, candidates, results, exclude) {
  if (results.length >= MAX_RESULTS) return;
  const minGap = Math.max(3, Math.ceil(layout.width / 230));
  const alignment = Math.max(3, layout.width * 0.012);
  const regular = c => Math.abs(c.h-c.w) <= c.w * 0.21;
  const shapes = candidates.filter(regular);
  for (const c of candidates) {
    if (covered(c.core || c, exclude)) continue;
    let aligned = 0;
    for (const other of shapes) {
      if (other !== c && Math.abs(other.w-c.w) <= alignment &&
          Math.abs(other.margin - c.margin) <= alignment &&
          Math.abs(other.y-c.y) > Math.max(3, c.h * 0.45)) aligned++;
      if (aligned >= 3) break;
    }
    const whole = regular(c);
    if (!whole && aligned < 2) continue;
    if (!aligned && (c.fill < 0.63 || c.w < layout.width * 0.074)) continue;
    const score = whole ? 0.68 + Math.min(3, aligned) * 0.085 +
      Math.min(0.05, c.fill * 0.06) - Math.abs(c.h - c.w) / c.w * 0.4 : 0.73;
    const box = bounded(layout, c.x - minGap, c.y - minGap, c.x + c.w + minGap, c.y + c.h + minGap);
    addBest(results, { ...box, score, kind: 'avatar' });
    if (results.length >= MAX_RESULTS) break;
  }
}

// QR finder patterns have 1:1:3:1:1 runs in two perpendicular directions.
// This detector only estimates image bounds. It never reads the encoded data.
const dark = (data, i) => 2 * data[i] + 5 * data[i+1] + data[i+2] < 1024;
function moduleWidth(a, b, c, d, e) {
  const u = (a+b+c+d+e) / 7;
  if (u < 1 || Math.abs(c - 3*u) > u * 0.78 ||
      Math.abs(a-u) > u * 0.49 || Math.abs(b-u) > u * 0.49 ||
      Math.abs(d-u) > u * 0.49 || Math.abs(e-u) > u * 0.49) return 0;
  return u;
}

function perpendicular(data, stride, n, center, pos, colour, unit) {
  const limit = Math.ceil(unit*5.6);
  let l = 0, r = 0;
  while (l < limit && pos-l >= 0 && dark(data, center-l*stride) === colour) l++;
  while (r < limit && pos+r+1 < n && dark(data, center+(r+1)*stride) === colour) r++;
  let a = l, b = r;
  while (a < limit && pos-a >= 0 && dark(data, center-a*stride) !== colour) a++;
  while (b < limit && pos+b+1 < n && dark(data, center+(b+1)*stride) !== colour) b++;
  let c = a, d = b;
  while (c < limit && pos-c >= 0 && dark(data, center-c*stride) === colour) c++;
  while (d < limit && pos+d+1 < n && dark(data, center+(d+1)*stride) === colour) d++;
  const u = moduleWidth(c-a, a-l, l+r, b-r, d-b);
  if (!u || Math.abs(u-unit) > unit*0.27) return null;
  return { center: pos + (r+2-l)/2, unit: u };
}

// Tiny printed patterns can have only one pixel per module. Verify all
// three concentric rings in addition to the two orthogonal run lengths.
function squareRings(data, width, height, x, y, unit, colour) {
  let misses = 0;
  for (let j = -3; j <= 3; j++) {
    const row = Math.floor(y+j*unit);
    if (row < 0 || row >= height) return false;
    for (let i = -3; i <= 3; i++) {
      const col = Math.floor(x+i*unit);
      if (col < 0 || col >= width) return false;
      const expected = Math.max(Math.abs(i), Math.abs(j)) === 2 ? !colour : colour;
      if (dark(data, 4*(row*width+col)) !== expected && ++misses > 4) return false;
    }
  }
  return true;
}

function collectFinders(data, width, height, y0, from, to, spots) {
  const step = width > 480 ? 2 : 1;
  for (let y = from - y0; y < to - y0; y += step) {
    const start = y * width * 4;
    let colour = dark(data, start), a = 0, b = 0, c = 0, d = 0, e = 1;
    for (let x = 1; x <= width; x++) {
      if (x < width && dark(data, start + 4*x) === colour) { e++; continue; }
      const u = moduleWidth(a, b, c, d, e);
      if (u && u <= width / 19) {
        const cx = x - e - d - c/2;
        const axis = perpendicular(data, width*4, height, start + Math.floor(cx)*4, y, colour, u);
        if (axis && (u >= 2.5 || squareRings(data, width, height, cx, axis.center, (u+axis.unit)/2, colour))) {
          const cy = y0 + axis.center;
          const existing = spots.find(p => Math.abs(cx-p.x) < u && Math.abs(cy-p.y) < u);
          if (existing) existing.hits++;
          else if (spots.length < 400) spots.push({ x: cx, y: cy, u: (u+axis.unit)/2, colour, hits: 1 });
        }
      }
      colour = !colour;
      a = b; b = c; c = d; d = e; e = 1;
    }
  }
}

function qrSuggestions(layout, spots, results, exclude) {
  for (const corner of spots) {
    const { x, y, u, colour } = corner;
    const row = [], col = [];
    for (const p of spots) {
      if (p === corner || p.colour !== colour || Math.abs(p.u - u) > u * 0.23) continue;
      const dx = Math.abs(x-p.x), dy = Math.abs(y-p.y);
      if (dx < u && dy > 12*u && dy < 175*u) col.push(p);
      if (dy < u && dx > 12*u && dx < 175*u) row.push(p);
    }
    for (const h of row) for (const v of col) {
      const side = Math.abs(x - h.x);
      if (Math.abs(side - Math.abs(y - v.y)) > 1.2*u) continue;
      const module = Math.max(u, h.u, v.u);
      const edge = 3.5 * module;
      const core = bounded(layout, Math.min(x, h.x)-edge, Math.min(y, v.y)-edge,
        Math.max(x, h.x)+edge, Math.max(y, v.y)+edge);
      if (covered(core, exclude)) continue;
      const pad = 4.5 * module;
      const box = bounded(layout, Math.min(x, h.x)-pad, Math.min(y, v.y)-pad,
        Math.max(x, h.x)+pad, Math.max(y, v.y)+pad);
      addBest(results, { ...box, score: 0.98, kind: 'qr' });
      if (results.length >= MAX_RESULTS) return;
    }
  }
}

/** Suggest margins with chat avatars and axis-aligned QR-like markers. */
export async function suggestMasks(layout, options = {}) {
  const progress = reporter(options);
  await progress(0);
  const { width, height } = layout;
  const candidates = [], alternate = [], spots = [], results = [];
  // Overlap only for context: each actual row belongs to exactly one band.
  const step = clamp(Math.floor(1_000_000 / width), 128, 880);
  const halo = Math.ceil(width * 0.22);
  const band = rollingReader(layout, step + 2*halo);
  for (let from = 0; from < height; from += step) {
    const to = Math.min(height, from + step);
    const y0 = Math.max(0, from - halo), rows = Math.min(height, to + halo) - y0;
    const data = band(y0, rows);
    for (const side of [false, true]) {
      collectSide(data, width, rows, y0, from, to, side, candidates);
      collectSide(data, width, rows, y0, from, to, side, alternate, true);
    }
    collectFinders(data, width, rows, y0, from, to, spots);
    await progress(0.96 * to / height);
  }
  qrSuggestions(layout, spots, results, options.exclude);
  mergeAlternate(width, candidates, alternate);
  avatarSuggestions(layout, candidates, results, options.exclude);
  await progress(1);
  return ranked(results);
}

// Anonymous labels group repeated artwork, NOT people. Resample each icon
// onto a small colour grid by pooling true pixel areas, so a one-pixel halo
// or a new JPEG grid has little influence. No identifier survives this call.
const GRID = 28;
const IN_DISC = Uint8Array.from({length:GRID*GRID}, (_, index) => {
  const x = index%GRID - (GRID-1)/2;
  const y = Math.floor(index/GRID) - (GRID-1)/2;
  return x*x+y*y <= ((GRID-5)/2)**2 ? 1 : 0;
});
// A low-contrast or compressed background can add a few pixels on one
// side of a mask. Estimate the boundary from the middle of each edge,
// not from the corners (rounded and circular avatars differ there).
function profileBounds(image,w,h) {
  const edge = (vertical, far) => {
    const n = vertical ? h : w, m = vertical ? w : h;
    const step = vertical ? w*4 : 4, stride = vertical ? 4 : w*4;
    const start = Math.ceil(m*0.40), stop = Math.ceil(m*0.60);
    const last = Math.floor(n*0.25);
    let best = 0, peak = 0;
    const gradients = new Float32Array(last+1);
    for (let k = 1; k <= last; k++) {
      let sum = 0;
      for (let i = start; i < stop; i++) {
        const p = (far ? n-k : k)*step + i*stride;
        sum += Math.abs(image[p]-image[p-step]) + Math.abs(image[p+1]-image[p-step+1]) +
          Math.abs(image[p+2]-image[p-step+2]);
      }
      gradients[k] = sum;
      if (sum > peak) {peak = sum; best = k;}
    }
    if (peak < 54*(stop-start)) return 0;
    // Prefer the first credible silhouette over an eye or glyph inside it.
    for (let k = 1; k < best-1; k++) {
      if (gradients[k] > 0.55*peak && gradients[k] > 50*(stop-start)) { best = k; break; }
    }
    let mass=0, offset=0;
    for (let k = Math.max(1,best-1); k <= Math.min(last,best+1); k++) {
      offset += k*gradients[k];
      mass += gradients[k];
    }
    return offset/mass;
  };
  const l=edge(false,false), r=edge(false,true), t=edge(true,false), b=edge(true,true);
  const sideX=w-l-r, sideY=h-t-b;
  if (!l || !r || !t || !b || Math.abs(sideX-sideY)>0.10*Math.max(sideX,sideY)) {
    return {x0:0, y0:0, sw:w, sh:h};
  }
  const padX=Math.min(l,r,sideX*0.0625), padY=Math.min(t,b,sideY*0.0625);
  return {x0:l-padX,y0:t-padY,sw:sideX+2*padX,sh:sideY+2*padY};
}
// JPEG ringing sometimes grows a 51×51 crop to 52×51. Measure the
// actual edge depths on the long axis. If a strong edge on the same
// surrounding colour really is one pixel deeper, compare a second square
// fingerprint. This never changes a proposed or exported rectangle.
function singlePixelHalo(image,w,h){
  if(Math.abs(w-h)!==1||Math.min(w,h)<24||Math.max(w,h)>96)return null;
  const horizontal=w>h,n=Math.max(w,h),m=Math.min(w,h);
  const inset=Math.round(m*.25),end=m-inset;
  const limit=Math.min(11,Math.floor(n*.16));
  const edge=far=>{
    const step=(horizontal?4:w*4)*(far?-1:1),stride=horizontal?w*4:4;
    const start=far?-(n-1)*step:0;
    let paper=0,depth=0,jump=0;
    for(let y=inset;y<end;y++) {
      const i=start+y*stride;
      paper+=image[i]+image[i+1]+image[i+2];
    }
    for(let x=1;x<=limit;x++){
      let change=0;
      for(let y=inset;y<end;y++){
        const i=start+x*step+y*stride;
        change+=Math.abs(image[i]-image[i-step])+Math.abs(image[i+1]-image[i+1-step])+Math.abs(image[i+2]-image[i+2-step]);
      }
      if(change>jump){jump=change;depth=x}
    }
    return {paper:paper/(3*(end-inset)),depth,jump:jump/(3*(end-inset))};
  };
  const a=edge(false),b=edge(true);
  if(Math.abs(a.depth-b.depth)!==1||Math.min(a.depth,b.depth)<2||
      Math.abs(a.paper-b.paper)>12||Math.min(a.jump,b.jump)<25)return null;
  const shift=Number(a.depth>b.depth);
  return poolProfile(image,w,h,{x0:horizontal?shift:0,y0:horizontal?0:shift,sw:m,sh:m},false);
}
function avatarProfile(layout, item) {
  if (item?.kind !== 'avatar') return null;
  const {x,y,w,h} = item;
  if (![x,y,w,h].every(Number.isInteger) || x < 0 || y < 0 ||
      x+w > layout.width || y+h > layout.height || Math.min(w,h) < 16 ||
      Math.max(w,h) > 1024 || Math.abs(w-h) > Math.max(w,h) * 0.17) return null;
  const image = read(layout, x, y, w, h);
  const whole = poolProfile(image, w, h, {x0:0,y0:0,sw:w,sh:h}, false);
  if (!whole) return null;
  // A circular avatar exposes the chat wallpaper in the corners. Keep a
  // second, edge-registered signature for the inscribed disc only.
  const inner = poolProfile(image, w, h, profileBounds(image,w,h), true);
  return {whole,inner,halo:singlePixelHalo(image,w,h)};
}

function poolProfile(image, w, h, {x0,y0,sw,sh}, disc) {
  const values = new Uint8ClampedArray(GRID*GRID*3);
  const means = [0,0,0];
  let variance = 0, count = 0, samples = 0;
  const interior = [0,0,0];
  for (let j = 0; j < GRID; j++) {
    const t = y0+j*sh/GRID, b = Math.min(h,y0+(j+1)*sh/GRID);
    for (let i = 0; i < GRID; i++) {
      const l = x0+i*sw/GRID, r = Math.min(w,x0+(i+1)*sw/GRID);
      let red = 0, green = 0, blue = 0;
      for (let yy = Math.floor(t); yy < b; yy++) {
        const dy = Math.min(b,yy+1) - Math.max(t,yy);
        for (let xx = Math.floor(l); xx < r; xx++) {
          const a = dy * (Math.min(r,xx+1) - Math.max(l,xx));
          const p = 4*(yy*w+xx);
          red += image[p]*a;
          green += image[p+1]*a;
          blue += image[p+2]*a;
        }
      }
      const index = 3*(j*GRID+i);
      const weight = GRID*GRID/(sw*sh);
      values[index] = red*weight;
      values[index+1] = green*weight;
      values[index+2] = blue*weight;
      if (disc && !IN_DISC[j*GRID+i]) continue;
      samples++;
      const center = i >= 5 && j >= 5 && i < GRID-5 && j < GRID-5;
      if (center) count++;
      for (let channel = 0; channel < 3; channel++) {
        const v = values[index+channel];
        means[channel] += v;
        if (center) {
          variance += v*v;
          interior[channel] += v;
        }
      }
    }
  }
  for (const sum of interior) variance -= sum*sum/count;
  // A uniform fill surrounded by a frame cannot distinguish two avatars.
  const spread = Math.sqrt(Math.max(0,variance/(3*count)));
  if (spread < 8) return null;
  return {values, means:means.map(c => c/samples), spread, samples, size:(sw+sh)/2};
}

// Whole-grid mean colour will not distinguish (say) two emoji differing
// only in the eyes. Bound local patches and the strongest difference too.
// Try a single rigid fractional-cell alignment in each direction, not independent
// per-pixel shifts that could make different artwork look coincident.
function sameArtwork(left, right) {
  if (closeProfiles(left.whole,right.whole,false)) return true;
  if(left.inner && right.inner && closeProfiles(left.inner,right.inner,true))return true;
  if(!left.halo&&!right.halo)return false;
  const a=left.halo||left.whole,b=right.halo||right.whole;
  return a.size===b.size&&closeProfiles(a,b,false)&&closeProfiles(b,a,false);
}

function closeProfiles(left,right,disc) {
  const spread = Math.min(left.spread, right.spread);
  if (Math.max(left.spread,right.spread) > 1.28*spread ||
      Math.abs(left.size-right.size) > 0.13*Math.max(left.size,right.size)) return false;
  for (let c = 0; c < 3; c++) if (Math.abs(left.means[c]-right.means[c]) > (disc ? 10 : 7)) return false;
  const a = left.values, b = right.values, stride = GRID*3;
  const limit = Math.min(18, 0.36*spread);
  const samples = disc ? left.samples : (GRID-4)*(GRID-4);
  const maxSquared = limit*limit*samples*3;
  const maxTotal = 12*samples*3;
  // On tiny JPEGs a half cell already spans most of a source pixel.
  // Try finer registration instead of relaxing our worst-patch threshold.
  // A nearly exact match with a discrepancy concentrated in one small
  // detail (e.g. a corner badge) is a different icon, not codec drift.
  let diffuse=0;
  if(Math.max(left.size,right.size)<54) {
    for(let i=0;i<a.length;i+=3){
      if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>15)diffuse++;
    }
  }
  const shiftsByAxis = diffuse>GRID*GRID*.32 ? [0,-2,2,-1,1,-3,3] : [0,-2,2];
  for (const dy of shiftsByAxis) shifts: for (const dx of shiftsByAxis) {
    let total = 0, square = 0;
    const oy = Math.sign(dy)*stride, ox = Math.sign(dx)*3, fy = Math.abs(dy), fx = Math.abs(dx);
    const bilinear = (fy%2 || fx%2);
    const off=ox+oy;
    for (let by = 2; by < GRID-2; by += 4) for (let bx = 2; bx < GRID-2; bx += 4) {
      let patch = 0;
      for (let y = by; y < by+4; y++) {
        for (let i = y*stride+bx*3, end = i+12; i < end; i++) {
          if (disc && !IN_DISC[Math.floor(i/3)]) continue;
          const d = bilinear
            ? Math.abs(16*a[i] - (4-fy)*((4-fx)*b[i]+fx*b[i+ox])
              - fy*((4-fx)*b[i+oy]+fx*b[i+off]))/16
            : Math.abs(2*a[i]-b[i]-b[i+off])/2;
          if (d > 100) continue shifts;
          patch += d;
          square += d*d;
        }
      }
      total += patch;
      if (patch > 26*48 || square > maxSquared || total > maxTotal) continue shifts;
    }
    return true;
  }
  return false;
}

/**
 * Return one integer per input. Non-avatar or insufficient detail: -1.
 * Each complete icon, even a singleton, has an alias. Aliases are assigned
 * top-to-bottom, then left-to-right, never by confidence or array order.
 */
export async function groupAvatars(layout, items, options = {}) {
  const progress = reporter(options);
  await progress(0);
  const ids = new Array(items.length).fill(-1);
  const order = items.map((item,i) => ({item,i}))
    .filter(({item}) => item?.kind === 'avatar' && Number.isFinite(item.x) && Number.isFinite(item.y))
    .sort((a,b) => a.item.y-b.item.y || a.item.x-b.item.x || a.i-b.i);
  const groups = [];
  for (let n = 0; n < order.length; n++) {
    const {item,i} = order[n];
    const profile = avatarProfile(layout,item);
    if (profile) {
      // Match every member, never just a neighbouring instance: similarity
      // is not transitive. If two groups could fit, do not guess.
      let match = -1;
      for (let j = 0; j < groups.length; j++) {
        if (!groups[j].every(other => sameArtwork(other,profile))) continue;
        if (match >= 0) { match = -2; break; }
        match = j;
      }
      if (match !== -2) {
        if (match < 0) { match = groups.length; groups.push([]); }
        groups[match].push(profile);
        ids[i] = match;
      }
    }
    if (n+1 < order.length) await progress((n+1)/order.length);
  }
  await progress(1);
  return ids;
}

// Shared by adjacent-label review; keeps the same seam and cancellation rules.
export { read as readPatch, reporter as scanProgress };
