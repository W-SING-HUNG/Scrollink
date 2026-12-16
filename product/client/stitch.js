/**
 * Scrollink — local vertical registration (no network, model or frame upload).
 *
 * Each source is reduced horizontally, never vertically. A reliable row in B
 * votes for every plausible row in A; repeated rows get less influence. The
 * resulting translations are verified against the complete row sequence.
 * No registration, weak structure, competing peaks or reverse scroll => keep
 * both images. A seam is a pair of integer cuts, never a blended image.
 */
import {matchForeground, refineBands, STRIP_WIDTH as W} from './foreground.js';
import {contentProof} from './content-proof.js';
const PAD = 3;
const INNER = W - PAD * 2;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const keep = (status, reason, confidence = 0) => ({cutBefore: 0, cutAfter: 0, status, reason, confidence});

function checkCancelled(signal) {
  if (signal?.aborted) throw signal.reason || new DOMException('操作已取消', 'AbortError');
}

// A pure ImageData route also lets deterministic, annotated test fixtures run
// outside the browser. End users do not need a specific canvas implementation.
function readPixels(frame) {
  const {width, height} = frame;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new TypeError('图片尺寸无效');
  }
  if (frame.data?.length === width * height * 4) {
    const data = new Uint8ClampedArray(W * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < W; x++) {
        const left = Math.floor(x * width / W);
        const right = Math.max(left + 1, Math.floor((x + 1) * width / W));
        let r = 0, g = 0, b = 0, alpha = 0;
        for (let i = (y * width + left) * 4, end = (y * width + right) * 4; i < end; i += 4) {
          r += frame.data[i];
          g += frame.data[i + 1];
          b += frame.data[i + 2];
          alpha += frame.data[i + 3];
        }
        const p = (y * W + x) * 4, count = right - left;
        data[p] = r / count;
        data[p + 1] = g / count;
        data[p + 2] = b / count;
        data[p + 3] = alpha / count;
      }
    }
    return data;
  }
  if (!frame.canvas) throw new TypeError('无法读取所选图片');
  const strip = document.createElement('canvas');
  strip.width = W;
  strip.height = height;
  try {
    const ctx = strip.getContext('2d', {willReadFrequently: true});
    if (!ctx) throw new Error('无法处理图片');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frame.canvas, 0, 0, W, height);
    return ctx.getImageData(0, 0, W, height).data;
  } finally {
    strip.width = strip.height = 1;
  }
}

function featureStrip(frame) {
  const rgba = readPixels(frame);
  const n = frame.height;
  const pixels = new Uint8Array(n * W), mean = new Float32Array(n);
  const red = new Float32Array(n), blue = new Float32Array(n), energy = new Float32Array(n);
  const ink = new Uint32Array(n), light = new Uint32Array(n);
  // White is the analytical background for transparency. The compositor
  // remains in charge of the actual pixels, including any alpha channel.
  for (let y = 0, p = 0; y < n; y++) {
    let sy = 0, sr = 0, sb = 0;
    for (let x = 0; x < W; x++, p += 4) {
      const a = rgba[p + 3] / 255;
      const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
      const v = Math.round((0.24 * r + 0.65 * g + 0.11 * b) * a + 255 * (1 - a));
      pixels[y * W + x] = v;
      if (x >= PAD && x < W - PAD) {
        sy += v;
        sr += (r - g) * a;
        sb += (b - g) * a;
      }
    }
    mean[y] = sy / INNER;
    red[y] = sr / INNER;
    blue[y] = sb / INNER;
  }
  for (let y = 0; y < n; y++) {
    const p = y * W, up = Math.max(0, y - 2) * W, down = Math.min(n - 1, y + 2) * W;
    let e = 0, lo = 0, hi = 0;
    for (let x = PAD; x < W - PAD; x++) {
      const v = pixels[p + x];
      e += Math.abs(v - mean[y]) + 0.32 * Math.abs(v - pixels[p + x - 1])
        + 0.25 * Math.abs(pixels[up + x] - pixels[down + x]);
    }
    // One bit per horizontal group, excluding outer scrollbar/inset pixels.
    for (let x = PAD; x < W - PAD; x += 3) {
      const v = (pixels[p + x] + pixels[p + x + 1] + pixels[p + x + 2]) / 3;
      lo = (lo << 1) | (v < mean[y] - 6 ? 1 : 0);
      hi = (hi << 1) | (v > mean[y] + 6 ? 1 : 0);
    }
    energy[y] = e / INNER;
    ink[y] = lo;
    light[y] = hi;
  }
  return {n, pixels, mean, red, blue, energy, ink, light};
}

function bitCount(v) {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function samePreview(a, b) {
  if (a.n !== b.n) return false;
  for (let y = 0; y < a.n; y++) {
    if (a.red[y] !== b.red[y] || a.blue[y] !== b.blue[y]) return false;
  }
  for (let i = 0; i < a.pixels.length; i++) {
    if (a.pixels[i] !== b.pixels[i]) return false;
  }
  return true;
}

/** Find offsets A.y - B.y. Do not assume that the fixed top or bottom bars
 * have known heights; they form a zero-offset peak and are ignored later. */
function peaks(a, b) {
  const bin = b.n;
  const histogram = new Float32Array(a.n + b.n);
  const matches = new Int32Array(a.n), weights = new Float32Array(a.n);
  const step = Math.max(3, Math.ceil(b.n / 240));
  for (let first = 0; first < b.n; first += step) {
    let j = first, strongest = 1.6;
    for (let y = first; y < Math.min(b.n, first + step); y++) {
      // Prefer fine horizontal detail over long featureless bands.
      const score = b.energy[y] + 0.06 * Math.abs(b.mean[Math.max(0, y - 1)] - b.mean[Math.min(b.n - 1, y + 1)]);
      if (score > strongest) { strongest = score; j = y; }
    }
    if (strongest <= 1.6) continue;
    const bp = j * W;
    let count = 0;
    for (let i = 0; i < a.n; i++) {
      if (Math.abs(a.mean[i] - b.mean[j]) > 16 ||
          Math.abs(a.energy[i] - b.energy[j]) > 20 ||
          Math.abs(a.red[i] - b.red[j]) + Math.abs(a.blue[i] - b.blue[j]) > 30) continue;
      const distance = bitCount(a.ink[i] ^ b.ink[j]) + bitCount(a.light[i] ^ b.light[j]);
      if (distance > 16) continue;
      let residual = 0;
      const ap = i * W;
      for (let x = 5; x < W - PAD; x += 6) {
        residual += Math.max(0, Math.abs(a.pixels[ap + x] - b.pixels[bp + x]) - 2);
      }
      if (residual > 150) continue;
      const near = Math.abs(a.mean[Math.max(0, i - 2)] - b.mean[Math.max(0, j - 2)]) +
        Math.abs(a.mean[Math.min(a.n - 1, i + 2)] - b.mean[Math.min(b.n - 1, j + 2)]);
      const penalty = 0.043 * residual + 0.1 * distance + 0.05 * near;
      matches[count] = i - j + bin;
      weights[count++] = 1 / (1 + penalty * penalty);
    }
    const influence = Math.min(1, strongest * 0.15) / Math.sqrt(Math.max(1, count));
    for (let i = 0; i < count; i++) histogram[matches[i]] += weights[i] * influence;
  }
  const local = [];
  for (let i = 1; i < histogram.length - 1; i++) {
    const value = histogram[i];
    if (value > 0.09 && value >= histogram[i - 1] && value >= histogram[i + 1]) {
      local.push({d: i - bin, value});
    }
  }
  local.sort((p, q) => q.value - p.value);
  const chosen = new Set([0]);
  let distinct = 0;
  for (const {d, value} of local) {
    if (chosen.has(d) || Math.abs(d) < 1) continue;
    if (distinct > 5 && value < local[0].value * 0.015) break;
    chosen.add(d);
    if (distinct < 3) { chosen.add(d - 1); chosen.add(d + 1); }
    if (++distinct >= 12) break;
  }
  return [...chosen];
}

function rowError(a, i, b, j) {
  let total = 0;
  const aOffset = i * W, bOffset = j * W;
  // Subtract a small per-pixel dead band so that JPEG re-encoding and text
  // antialiasing don't outweigh genuinely matching rows.
  for (let x = PAD; x < W - PAD; x++) {
    total += Math.max(0, Math.abs(a.pixels[aOffset + x] - b.pixels[bOffset + x]) - 2);
  }
  return total / INNER + 0.16 * Math.max(0, Math.abs(a.red[i] - b.red[j]) +
    Math.abs(a.blue[i] - b.blue[j]) - 4);
}

// A second independent read of a clearly dominant but noisy peak. Pool
// adjacent columns only. Vertical resolution must never change: even one
// omitted row changes how text and user-specified redactions line up.
function pooledError(a, i, b, j) {
  let total = 0;
  const aOffset = i * W, bOffset = j * W;
  for (let x = PAD; x < W - PAD; x += 3) {
    const p = aOffset + x, q = bOffset + x;
    const diff = a.pixels[p] + a.pixels[p + 1] + a.pixels[p + 2] -
      b.pixels[q] - b.pixels[q + 1] - b.pixels[q + 2];
    total += Math.max(0, Math.abs(diff) - 8);
  }
  return total / INNER + 0.12 * Math.max(0, Math.abs(a.red[i] - b.red[j]) +
    Math.abs(a.blue[i] - b.blue[j]) - 5);
}

// A resize can put the true motion halfway between two image rows. Compare
// quarter-pixel samples on opposite sides of that boundary for *verification*
// only. The actual composition still uses the original, unfiltered pixels.
function halfStepError(step) {
  return (a, i, b, j) => {
    if (i + step < 0 || i + step >= a.n || j - step < 0 || j - step >= b.n) {
      return rowError(a, i, b, j);
    }
    let total = 0;
    const aOffset = i * W, bOffset = j * W;
    for (let x = PAD; x < W - PAD; x++) {
      const delta = 3 * (a.pixels[aOffset + x] - b.pixels[bOffset + x]) +
        a.pixels[aOffset + x + step * W] - b.pixels[bOffset + x - step * W];
      total += Math.max(0, Math.abs(delta) - 10);
    }
    return total / (4 * INNER) + 0.10 * Math.max(0, Math.abs(a.red[i] - b.red[j]) +
      Math.abs(a.blue[i] - b.blue[j]) - 6);
  };
}

function fixedArea(a, b, bottom) {
  const length = Math.min(a.n, b.n);
  const limit = Math.floor(length * 0.34);
  let end = 0, misses = 0, evidence = 0;
  for (let t = 0; t < limit; t++) {
    const i = bottom ? a.n - 1 - t : t;
    const j = bottom ? b.n - 1 - t : t;
    const err = rowError(a, i, b, j);
    const detail = (a.energy[i] + b.energy[j]) / 2;
    if (err < Math.min(6, 1.2 + detail * 0.2)) {
      if (detail > 3) { evidence++; end = t + 1; }
      misses = Math.max(0, misses - 0.2);
    } else {
      // A changed clock or battery icon is normal between mobile captures.
      // Do not let a tiny change in a top corner hide a fixed navigation bar.
      if (!bottom && t < length * 0.06) {
        let middle = 0;
        for (let x = 20; x < W - 20; x++) middle += Math.abs(a.pixels[i * W + x] - b.pixels[j * W + x]);
        if (middle / (W - 40) < 4) continue;
      }
      if ((misses += 1) > Math.max(4, length * 0.009)) break;
    }
  }
  return evidence >= 4 ? end : 0;
}

/**
 * Score the best contiguous run of explained texture, not the total number
 * of equal pixels. Blank chat wallpaper is neutral, conflicting text costs
 * evidence, and identical menu bars are not evidence for a scroll.
 */
function inspectOffset(a, b, d, top, bottom, error = rowError) {
  let first = Math.max(0, -d), stop = Math.min(b.n, a.n - d);
  const n = stop - first, sourceH = Math.min(a.n, b.n);
  if (n < Math.max(10, Math.min(30, sourceH * 0.035))) return null;
  if (d !== 0) {
    // Only crop common chrome that lies within the candidate's visible span.
    const startContent = Math.max(top, top - d), endContent = Math.min(b.n - bottom, a.n - d - bottom);
    if (endContent - startContent >= 8) { first = startContent; stop = endContent; }
  }
  const marks = new Float32Array(stop - first);
  let best = 0, current = 0, lo = first, hi = first, start = first;
  for (let j = first; j < stop; j++) {
    const i = j + d;
    const detail = (a.energy[i] + b.energy[j]) / 2;
    const err = error(a, i, b, j);
    const ratio = err / (3 + detail);
    const support = clamp((detail - 1.3) * 0.18, 0, 1);
    const value = ratio <= 0.28 && err < 11
      ? support * Math.max(0.2, 1 - ratio * 2.2)
      : -Math.min(2, 0.35 + ratio * 2.4);
    marks[j - first] = value;
    if (current + value <= 0) { current = 0; start = j + 1; }
    else {
      current += value;
      if (current > best) { best = current; lo = start; hi = j + 1; }
    }
  }
  if (best < 4 || hi - lo < 5) return null;
  let matches = 0, conflicts = 0, support = 0;
  const signatureSet = new Set();
  // Once stationary bars are removed, a large unexplained band at either
  // edge points to a coincident card/avatar rather than a genuine scroll.
  const flex = Math.min((stop - first) * 0.08, 0.07 * sourceH);
  for (let j = first; j < stop; j++) {
    const v = marks[j - first];
    if (j >= lo && j < hi) {
      if (v > 0.05) {
        matches += v; support++;
        // A coincident avatar or bubble edge is not enough: collect shape
        // diversity only from strongly matching, visibly textured rows.
        if (v >= 0.52 && signatureSet.size < 32) signatureSet.add(b.ink[j] ^ (b.light[j] * 31));
      } else if (v < 0) conflicts += 1;
    } else if (v < 0 && j >= first + flex && j < stop - flex) {
      conflicts += 1;
    }
  }
  const precision = matches / (matches + conflicts);
  const richness = Math.min(1, signatureSet.size / 8);
  const score = best * precision * (0.45 + richness * 0.55);
  const minRows = Math.max(8, Math.min(28, sourceH * 0.013));
  const minSpan = Math.max(12, Math.min(65, sourceH * 0.035));
  const valid = matches >= minRows && hi - lo >= minSpan && signatureSet.size >= 4 &&
      precision >= 0.86 && matches / support >= 0.38;
  return {d, lo, hi, score, matches, precision, richness, valid};
}

function chooseCut(a, b, hit, priorTop) {
  const {lo, hi, d} = hit;
  const lower = Math.max(1, lo + 1, priorTop + 1 - d);
  const upper = Math.min(b.n - 1, hi - 1, a.n - d);
  if (lower > upper) return null;
  const target = (lower + upper) / 2;
  let best = Infinity, cut = lower;
  for (let j = lower; j <= upper; j++) {
    const i = j + d;
    // Prefer whitespace near the middle. When every row has detail (e.g.
    // a photo), the centre of the verified region is still a valid join.
    let cost = 6 * Math.abs(j - target) / Math.max(1, upper - lower);
    for (let k = -2; k <= 1; k++) {
      if (j + k < 0 || j + k >= b.n || i + k < 0 || i + k >= a.n) continue;
      cost += 0.08 * Math.min(32, b.energy[j + k]) + rowError(a, i + k, b, j + k);
    }
    if (cost < best) { best = cost; cut = j; }
  }
  return {cutBefore: a.n - d - cut, cutAfter: cut};
}

// The same avatar and bubble can dominate a short overlap even when the
// letters inside it differ. Do not let a high *mean* row similarity hide a
// compact cluster of conflicting glyphs in an otherwise plausible join.
function conflictingDetail(a, b, {lo, hi, d}) {
  let rows = 0;
  for (let j = lo; j < hi; j++) {
    const ap = (j + d) * W, bp = j * W;
    let sum = 0;
    for (let x = PAD; x < W - PAD; x++) {
      sum += Math.abs(a.pixels[ap + x] - b.pixels[bp + x]);
      if (x >= PAD + 4) sum -= Math.abs(a.pixels[ap + x - 4] - b.pixels[bp + x - 4]);
      if (sum <= 190) continue;
      if (++rows > Math.max(1, (hi - lo) * 0.015)) return true;
      break;
    }
  }
  return false;
}

// A keyboard or bottom sheet may open while the document scrolls. If its
// upper edge moved farther than the content, the lower capture ends EARLIER
// in the document. Even a perfect text match would drop the last rows of A.
// Look for matching, nearly full-width panel edges near the end of the match.
function shorterBody(a,b,{d,hi}) {
  const n=Math.min(a.n,b.n);
  if (n<150 || d+b.n-a.n<n*.04 || d+b.n-a.n>n*.55) return false;
  function edges(strip,start,end) {
    const rows=[];
    for(let y=Math.max(1,Math.floor(start));y<end;y++) {
      const change=strip.mean[y]-strip.mean[y-1];
      if(Math.abs(change)<9) continue;
      const sign=Math.sign(change), p=y*W, tone=strip.mean[y];
      let count=0;
      for(let x=PAD;x<W-PAD;x++) {
        const v=strip.pixels[p+x];
        if(Math.abs(v-tone)<9 && (v-strip.pixels[p+x-W])*sign>=8) count++;
      }
      if(count>INNER*.70) rows.push({y,tone,sign,full:count>INNER*.92});
    }
    return rows;
  }
  const later=edges(b, Math.max(b.n*.42,hi-n*.07), Math.min(a.n-d-n*.018,b.n*.91));
  if (!later.length) return false;
  const earlier=edges(a,Math.max(a.n-n*.35,later[0].y+d),a.n-n*.018);
  return later.some(q=>{
    // An aligned, broad bubble edge belongs to the document. When offsets
    // coincide, only a full-width break or a thin rule near the end counts.
    const p=earlier.find(p=>p.y>=q.y+d && p.sign===q.sign &&
      Math.abs(p.tone-q.tone)<9 && Math.abs(a.mean[p.y+1]-b.mean[q.y+1])<12);
    if(!p)return false;
    if(p.y>q.y+d)return true;
    if(hi-q.y>Math.max(5,n*.05))return false;
    if(p.full&&q.full)return true;
    for(let i=1;i<=Math.ceil(n*.005);i++){
      if((q.tone-b.mean[q.y+i])*q.sign>8 && (p.tone-a.mean[p.y+i])*p.sign>8)return true;
    }
    return false;
  });
}

export function compareStrips(a, b, priorTop = 0) {
  if (samePreview(a, b)) return keep('duplicate', '两张图看起来相同，均已保留。可回到列表移除多余的图片。');
  const top = fixedArea(a, b, false), bottom = fixedArea(a, b, true);

  function finish(hit, certainty, sparse = false) {
    if(shorterBody(a,b,hit)) {
      return keep('review', '底部面板高度可能变化，已保留完整图片。请检查接缝。');
    }
    const problem = contentProof(a,b,hit,W,sparse);
    if(problem) return keep('review',problem);
    const cuts = chooseCut(a, b, hit, priorTop);
    if (!cuts) return keep('review', '与相邻接缝冲突，未自动裁剪。');
    // d describes the original source pair, not manual crop changes. Extend
    // the projection interval to include matching detail inside an over-
    // estimated stationary band, without changing fixed-bar recognition.
    const bounds = refineBands(a, b, hit.d, top, bottom);
    const lo = bounds.top < top ? Math.min(hit.lo, bounds.top) : hit.lo;
    const hi = bounds.bottom < bottom ? Math.max(hit.hi, Math.min(a.n - hit.d, b.n) - bounds.bottom) : hit.hi;
    return {
      ...cuts, confidence: +certainty.toFixed(3), status: 'auto',
      match: {d:hit.d, top, bottom, lo, hi, method:sparse ? 'foreground' : 'rows'},
      reason: sparse ? '已按前景内容对齐，固定背景可能有分界。' : '已自动对齐并去除重复区域。'
    };
  }
  function retryForeground(expected) {
    const hit = matchForeground(a,b,top,bottom);
    if (!hit || expected && Math.abs(hit.d-expected)>1) return null;
    return finish(hit,hit.confidence,true);
  }
  const candidates = peaks(a, b).map(d => inspectOffset(a, b, d, top, bottom))
      .filter(Boolean).sort((p, q) => q.score - p.score);
  // A header alone can give a very strong zero peak; require large, near-
  // complete agreement before considering an unchanged screenshot.
  const stationary = candidates.find(c => c.d === 0);
  const moving = candidates.filter(c => c.d !== 0);
  let best = moving.find(c => c.valid);
  const lead = moving[0];
  const sourceH = Math.min(a.n, b.n);
  if (lead && !lead.valid && lead.richness >= 0.875 && lead.precision >= 0.55 &&
      lead.hi - lead.lo >= sourceH * 0.14 && lead.matches >= Math.max(25, sourceH * 0.07) &&
      !moving.some(c => Math.abs(c.d - lead.d) > 2 && c.score > lead.score * 0.32)) {
    const pooled = inspectOffset(a, b, lead.d, top, bottom, pooledError);
    if (pooled?.valid && pooled.precision >= 0.91 && pooled.matches >= sourceH * 0.08 &&
        pooled.richness >= 0.875) {
      best = {...pooled, score:lead.score};
    } else {
      const neighbor = moving.find(c => Math.abs(c.d - lead.d) === 1 && c.score >= lead.score * 0.60);
      if (neighbor) {
        const half = inspectOffset(a, b, lead.d, top, bottom, halfStepError(neighbor.d - lead.d));
        if (half?.valid && half.precision >= 0.94 && half.matches >= sourceH * 0.09 && half.richness >= 0.875) {
          best = {...half, score:lead.score};
        }
      }
    }
  }
  if (stationary?.valid && stationary.precision >= 0.96 &&
      stationary.hi - stationary.lo > 0.62 * Math.min(a.n, b.n) &&
      stationary.score > 1.25 * (best?.score || 0)) {
    return keep('duplicate', '画面非常接近，均已保留。请核对后再决定是否移除。');
  }
  if (!best) {
    const foreground = retryForeground();
    if (foreground) return foreground;
    const possible = candidates.some(c => c.d !== 0 && c.matches > 6 && c.precision > 0.65);
    if (possible) return keep('review', '相似区域太少，已保留完整图片。请检查接缝。');
    return keep('none', '未找到可靠重叠，已直接拼接。');
  }
  // Reject competing shifts, including a high-scoring peak that only just
  // missed the acceptance threshold. Periodic lists otherwise look perfect.
  const competing = moving.find(c => Math.abs(c.d - best.d) > 2 &&
    (c.valid || c.precision >= 0.68 || c.score > best.score));
  const lattice = moving.some(p => p.valid && Math.abs(p.d - best.d) > 2 &&
    p.precision > 0.92 && moving.some(q => q.d === 2 * best.d - p.d &&
      q.precision > 0.92 && q.matches >= 8 && q.richness >= 0.5));
  if (lattice || competing && competing.score >= best.score * 0.43) {
    if (!lattice && best.d > 0 && !competing.valid) {
      const foreground = retryForeground(best.d);
      if (foreground) return foreground;
    }
    return keep('review', '有多处相似内容，已保留完整图片。请手动对齐。');
  }
  if (best.d < 0) return keep('review', '截图顺序可能相反，建议先回到列表调整顺序。');
  // Tiny offsets and a single repeated bubble can look convincing against
  // stationary wallpaper. Prefer a full, reviewable image over a false crop.
  if (best.d <= Math.max(6,sourceH*.01)) return keep('review', '两张图位移很小，已保留完整图片。请检查是否重复。');
  const limited = best.hi - best.lo < sourceH * 0.18 || best.matches < Math.max(24,sourceH * 0.085);
  if (limited && (best.precision < 0.96 || best.richness < 0.75 || conflictingDetail(a,b,best))) {
    return keep('review', '相似细节不足，已保留完整图片。请检查接缝。');
  }
  if (best.d + b.n <= a.n) {
    return keep('review', '下图可能已包含在上图中，暂时保留两张。');
  }
  const certainty = clamp(0.32 * best.precision + 0.16 * best.richness +
      0.26 * Math.min(1, best.matches / 55) +
      0.26 * (1 - (competing?.score || 0) / best.score), 0, 1);
  if (certainty < 0.70) return keep('review', '重叠区域不够明确，已保留完整图片。');
  return finish(best,certainty);
}

// Long captures and larger batches should not occupy the main thread while
// searching thousands of offsets. The worker is same-origin and receives two
// reduced strips, never the DOM canvases. Offline/unsupported workers fall
// back to the same algorithm, with no loss of source pixels.
function comparator(frames, signal) {
  let worker;
  const useWorker = frames.length >= 4 || frames.some(frame => frame.height > 3000);
  const stop = () => { worker?.terminate(); worker = null; };
  async function run(a, b, priorTop) {
    if (worker === undefined && useWorker && typeof Worker === 'function') {
      try {
        worker = new Worker(new URL('./stitch-worker.js', import.meta.url),
          {type:'module', name:'scrollink-align'});
      } catch { worker = null; }
    }
    if (!worker) return compareStrips(a, b, priorTop);
    return new Promise((resolve, reject) => {
      const channel = worker;
      let settled = false;
      const timer = setTimeout(fallback, 4000);
      function clean() {
        if (settled) return false;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancelled);
        channel.onmessage = channel.onmessageerror = channel.onerror = null;
        return true;
      }
      function cancelled() {
        if (!clean()) return;
        stop();
        reject(signal?.reason || new DOMException('操作已取消', 'AbortError'));
      }
      function fallback(event) {
        event?.preventDefault?.();
        if (!clean()) return;
        stop();
        try {
          checkCancelled(signal);
          resolve(compareStrips(a, b, priorTop));
        } catch (err) { reject(err); }
      }
      channel.onmessage = ({data}) => {
        if (!data?.seam) { fallback(); return; }
        if (clean()) resolve(data.seam);
      };
      channel.onerror = channel.onmessageerror = fallback;
      signal?.addEventListener('abort', cancelled, {once:true});
      if (signal?.aborted) { cancelled(); return; }
      try { channel.postMessage({a,b,priorTop}); }
      catch { fallback(); }
    });
  }
  return {run, stop};
}

/** Process one pair at a time. A cooperative yield also preserves cancel
 * and progress interactions in browsers without dedicated Worker support. */
export async function detectSeams(frames, {onProgress, signal} = {}) {
  if (!Array.isArray(frames)) throw new TypeError('图片列表无效');
  checkCancelled(signal);
  if (frames.length < 2) { onProgress?.(1); return []; }
  const result = [];
  onProgress?.(0);
  checkCancelled(signal);
  const engine = comparator(frames, signal);
  try {
    let a = featureStrip(frames[0]);
    for (let i = 1; i < frames.length; i++) {
      await new Promise(resolve => setTimeout(resolve, 0));
      checkCancelled(signal);
      const b = featureStrip(frames[i]);
      const seam = frames[i - 1].width === frames[i].width
        ? await engine.run(a, b, result.at(-1)?.cutAfter ?? 0)
        : keep('review', '两张图片宽度不同，已保留完整图片。');
      checkCancelled(signal);
      result.push(seam);
      a = b;
      onProgress?.(i / (frames.length - 1));
    }
    checkCancelled(signal);
    return result;
  } finally { engine.stop(); }
}
