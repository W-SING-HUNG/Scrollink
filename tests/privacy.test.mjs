import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLayout, overlapsExisting } from '../product/client/core.js';
import { findMatches, suggestMasks } from '../product/client/privacy.js';

// Synthetic public fixtures only. The fake canvas records every requested band.
function image(width, height, bg = [245, 246, 247]) {
  const data = new Uint8ClampedArray(width * height * 4);
  const reads = [];
  const ctx = {
    getImageData(x, y, w, h) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= width && y+h <= height);
      reads.push({ x, y, w, h });
      const pixels = new Uint8ClampedArray(w*h*4);
      for (let i = 0; i < h; i++) {
        const first = 4*((i+y)*width + x);
        pixels.set(data.subarray(first, first + 4*w), i*w*4);
      }
      return { data: pixels };
    },
  };
  function paint(x0, y0, w, h, pixel) {
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const value = typeof pixel === 'function' ? pixel(x, y) : pixel;
      if (value == null) continue;
      const i = 4 * ((y+y0)*width + x+x0);
      data[i] = value[0]; data[i+1] = value[1]; data[i+2] = value[2]; data[i+3] = 255;
    }
  }
  paint(0, 0, width, height, bg);
  return { width, height, reads, paint, data, canvas: { getContext: () => ctx } };
}

function icon(im, x, y, size = 40, shift = 0, circle = false) {
  im.paint(x, y, size, size, (dx, dy) => {
    const ax = dx/size, ay = dy/size;
    if (circle && (ax-0.5)**2 + (ay-0.5)**2 > 0.25) return null;
    const shade = shift * (1 - ((dx + 3*dy) % 3));
    if (ay > 0.16 && ay < 0.38 && (ax < 0.25 || ax > 0.72)) return [32, 51+shade, 75];
    if (ax + ay < 0.9) return [243+shade, 163, 9];
    return [173, 53+shade, 32];
  });
}

const fits = (cover, rect) => cover.x <= rect.x && cover.y <= rect.y &&
  cover.x + cover.w >= rect.x + rect.w && cover.y + cover.h >= rect.y + rect.h;
const points = list => list.map(b => [b.x, b.y]).sort((a,b) => a[1]-b[1]);

test('match: full-width search, mixed colour noise, preserved extent and ranked scores', async () => {
  const im = image(390, 2000);
  icon(im, 14, 44);
  icon(im, 210, 688, 40, 12);
  icon(im, 346, 1410);
  icon(im, 23, 1956, 40, 5);
  im.paint(54, 980, 40, 40, [46, 71, 233]);
  const list = await findMatches(makeLayout([im]), { x:10, y:40, w:48, h:48 });
  assert.deepEqual(points(list), [[206,684], [342,1406], [19,1952]]);
  list.forEach((item, i) => {
    assert.equal(item.kind, 'match');
    assert.equal(item.w, 48);
    assert.equal(item.h, 48);
    assert.ok(item.score >= 0.85 && item.score <= 1);
    if (i) assert.ok(list[i-1].score >= item.score);
  });
});

test('match: source and target both straddle seams; hidden rows never read', async () => {
  const im = image(300, 600);
  icon(im, 16, 70);
  icon(im, 178, 364);
  const frames = [image(300, 140), image(300, 336), image(300, 250)];
  const copy = (index, sourceY, top, h) => frames[index].data.set(
    im.data.subarray(1200*sourceY, 1200*(sourceY+h)), 1200*top);
  copy(0, 0, 0, 95);
  copy(1, 95, 15, 285);
  copy(2, 380, 30, 220);
  icon(frames[0], 150, 96);
  const layout = makeLayout(frames, [{cutBefore:45, cutAfter:15}, {cutBefore:36, cutAfter:30}]);
  assert.deepEqual(points(await findMatches(layout, {x:16,y:70,w:40,h:40})), [[178,364]]);
  for (const seg of layout.segments) {
    assert.ok(seg.frame.reads.length);
    for (const {y,h} of seg.frame.reads) {
      assert.ok(y >= seg.top && y+h <= seg.frame.height-seg.bottom);
    }
  }
});

test('match: distinguish a changed last digit from an otherwise identical long label', async () => {
  const im = image(320, 380);
  const glyphs = { '1':['010','110','010','010','111'], '8':['111','101','111','101','111'] };
  function number(x, y, str) {
    [...str].forEach((digit,index) => im.paint(x + index*16, y, 12, 20,
      (a,b) => glyphs[digit][b>>2][a>>2] === '1' ? [28,28,30] : null));
  }
  number(12, 22, '18811881881');
  number(12, 110, '18811881888');
  number(88, 220, '18811881881');
  const list = await findMatches(makeLayout([im]), {x:10, y:20, w:176, h:24});
  assert.deepEqual(points(list.filter(b => b.score >= 0.85)), [[86,218]]);
});

test('match: no false wall of results on empty, tiny or repeating stripes', async () => {
  const im = image(360, 540);
  const layout = makeLayout([im]);
  const rect = { x:30, y:30, w:80, h:80 };
  assert.deepEqual(await findMatches(layout, rect), []);
  im.paint(0, 0, 360, 540, (x, y) => ((x+y)%2 ? [255,255,255] : [22,22,22]));
  for (const input of [rect, {...rect, w:4}, {...rect, y:995}, {...rect, h:0}]) {
    assert.deepEqual(await findMatches(layout, input), []);
  }
});

test('auto: light and dark themes, round and square avatars, no central artwork', async () => {
  for (const bg of [[245,245,245], [17,18,25]]) {
    const im = image(480, 2250, bg);
    const marks = [[15,120], [420,570], [15,861], [15,922], [420,1748], [420,2070]];
    marks.forEach(([x,y], i) => icon(im, x, y, 44, 0, i%2));
    icon(im, 210, 1530, 44);
    const guesses = await suggestMasks(makeLayout([im]));
    assert.equal(guesses.length, marks.length);
    for (const [x,y] of marks) {
      assert.ok(guesses.some(item => item.kind === 'avatar' && item.score >= 0.85 &&
        fits(item, {x, y, w:44, h:44})));
    }
    // Halo rows come from a rolling buffer, not additional image reads.
    assert.equal(im.reads.reduce((n, r) => n + r.h, 0), im.height);
  }
});

test('auto: find a QR-shaped graphic across a band edge without decoding it', async () => {
  for (const invert of [false,true]) {
    const dark = invert ? [255,255,255] : [0,0,0], light = invert ? [0,0,0] : [255,255,255];
    const im = image(512, 1760, light);
    function finder(x,y) {
      im.paint(x, y, 35, 35, (a,b) => {
        const ring = Math.max(Math.abs(Math.floor(a/5)-3), Math.abs(Math.floor(b/5)-3));
        return ring === 2 ? light : dark;
      });
    }
    finder(193,855); finder(263,855);
    const layout = makeLayout([im]);
    assert.deepEqual(await suggestMasks(layout), []);
    finder(193,925);
    const list = await suggestMasks(layout);
    assert.equal(list.length, 1);
    assert.equal(list[0].kind, 'qr');
    assert.ok(fits(list[0], {x:193,y:855,w:105,h:105}));
  }
});

test('both tools: monotone progress, cancellation before and during scan', async () => {
  const im = image(360, 2600);
  icon(im, 16, 70);
  const layout = makeLayout([im]);
  for (const scan of [opts => findMatches(layout,{x:16,y:70,w:40,h:40},opts),
    opts => suggestMasks(layout,opts)]) {
    const progress = [];
    await scan({onProgress: value => progress.push(value)});
    assert.equal(progress.at(0), 0);
    assert.equal(progress.at(-1), 1);
    assert.ok(progress.every((p,i) => !i || p > progress[i-1]));
    const ctl = new AbortController();
    await assert.rejects(() => scan({signal: ctl.signal, onProgress(v) { if (v > 0) ctl.abort(); }}),
      {name:'AbortError'});
    await assert.rejects(() => scan({signal:ctl.signal}), {name:'AbortError'});
  }
});

test('an existing tight cover suppresses padding-only repeats; a one-pixel gap does not', async () => {
  const im = image(390, 1330);
  for (const y of [50, 310, 580, 770, 1020]) icon(im, 15, y);
  const layout = makeLayout([im]);
  const seed = {x:15, y:50, w:40, h:40};
  const found = await findMatches(layout, seed);
  assert.equal(found.length, 4);
  const exclude = [seed, ...found];
  assert.deepEqual(await suggestMasks(layout, {exclude}), []);
  assert.deepEqual(await findMatches(layout, seed, {exclude}), []);
  const missing = exclude.map((box,i) => i === 1 ? {...box,w:39} : box);
  // Protect the editor's second-stage filter too: 97.5% is not complete.
  assert.equal(overlapsExisting(found[0], exclude), true);
  assert.equal(overlapsExisting(found[0], missing), false);
  assert.equal(overlapsExisting(found[0], [{...found[0], x:found[0].x+1}]), false);
  const pending = await suggestMasks(layout, {exclude:missing});
  assert.equal(pending.length, 1);
  assert.ok(fits(pending[0], found[0]));
  assert.equal((await findMatches(layout, seed, {exclude:missing})).length, 1);
});

test('accepted masks do not consume the next 180-place review allowance', async () => {
  const im = image(256, 6200);
  for (let i = 0; i < 191; i++) icon(im, 12, 12 + i*32, 26);
  const layout = makeLayout([im]);
  const seed = {x:12, y:12, w:26, h:26};
  for (const method of [options => findMatches(layout, seed, options), options => suggestMasks(layout, options)]) {
    const first = await method({exclude:[seed]});
    assert.equal(first.length, 180);
    const rest = await method({exclude:[seed,...first]});
    assert.equal(rest.length, 10);
    const all = [seed, ...first, ...rest];
    assert.equal((await method({exclude:all})).length, 0);
    for (let i = 0; i < 191; i++) {
      assert.ok(all.some(item => fits(item, {...seed, y:seed.y+i*32})), 'not covered: '+i);
    }
  }
});

test('small icons: a global half-row resampling phase can match despite a tight crop', async () => {
  const im = image(360, 720);
  const rect = { x:14, y:30, w:37, h:37 };
  im.paint(rect.x,rect.y,rect.w,rect.h,(x,y)=>{
    if (x<7 || x>28 || y<4 || y>31) return [236,144,23];
    if (x>17 && y<15) return [24,57,92];
    if (Math.floor(x/5 + y/3)%2) return [255,254,251];
    return [30,29,28];
  });
  im.paint(14,411,37,37,(x,y)=>{
    const i = 4*((rect.y+y)*im.width+rect.x+x);
    return [0,1,2].map(c => Math.round((im.data[i+c]+im.data[i+c+4*im.width])/2));
  });
  const matches=await findMatches(makeLayout([im]), rect);
  assert.equal(matches.length,1);
  assert.ok(Math.abs(matches[0].y-411)<=1 && matches[0].score>=0.85);
});

test('tiny QR-like markers require complete rings, not just horizontal and vertical crosses', async () => {
  const im = image(390, 340, [255,255,255]);
  function group(x0,y0,full) {
    for (const [a,b] of [[0,0],[22,0],[0,22]]) {
      im.paint(x0+a,y0+b,7,7,(x,y)=>{
        if (!full && x!==3 && y!==3) return null;
        const r=Math.max(Math.abs(x-3),Math.abs(y-3));
        return r===2 ? null : [0,0,0];
      });
    }
  }
  group(140,65,true);
  group(140,208,false);
  const masks = await suggestMasks(makeLayout([im]));
  assert.equal(masks.length,1);
  assert.equal(masks[0].kind,'qr');
  assert.ok(fits(masks[0],{x:140,y:65,w:29,h:29}));
});
