import test from 'node:test';
import assert from 'node:assert/strict';
import {detectSeams} from '../product/client/stitch.js';
import {seamLimits, shiftCut, cutRange, seamAction, sourceMaskMap} from '../product/client/seams.js';
import {documentState, rebuild} from '../product/client/core.js';
import {PALETTE} from '../product/client/aliases.js';
import {feed, viewport, blank} from './stitch-fixtures.mjs';

function assertExact(frames, seams, offsets, top, bottom) {
  assert.equal(seams.length, frames.length - 1);
  let height = frames[0].height;
  for (const [i, seam] of seams.entries()) {
    const offset = offsets[i + 1] - offsets[i];
    assert.equal(seam.status, 'auto', JSON.stringify(seam));
    assert.equal(frames[i].height - seam.cutBefore - seam.cutAfter, offset, 'pixel-perfect displacement');
    const {d, top:fixedTop, bottom:fixedBottom, lo, hi} = seam.match;
    assert.equal(d, offset);
    assert.ok(fixedTop >= 0 && fixedBottom >= 0);
    assert.ok(0 <= lo && lo < seam.cutAfter && seam.cutAfter < hi && hi <= frames[i+1].height);
    assert.ok(lo + d >= 0 && hi + d <= frames[i].height);
    assert.ok(Number.isInteger(seam.cutBefore) && seam.cutBefore >= bottom);
    assert.ok(Number.isInteger(seam.cutAfter) && seam.cutAfter >= top);
    assert.ok(seam.cutBefore + (seams[i - 1]?.cutAfter || 0) < frames[i].height);
    assert.ok(seam.confidence > 0 && seam.confidence <= 1);
    height += frames[i + 1].height - seam.cutBefore - seam.cutAfter;
  }
  assert.equal(height, frames.at(-1).height + offsets.at(-1) - offsets[0]);
}

for (const [mode, dark, noise, offsets] of [
  ['chat', false, 0, [0, 235, 601, 978]],
  ['article', true, 5, [0, 354, 643, 1040]],
  ['texture', false, 4, [0, 357, 680]]
]) {
  test('Stitch: ' + mode + ' with fixed bars, moving clock/scrollbar and noisy pixels', async () => {
    const source = feed({mode, dark, height: 1900});
    const frames = offsets.map((dy, i) => viewport(source, dy, {noise, dark, seed: i + 4}));
    const progress = [];
    const seams = await detectSeams(frames, {onProgress: p => progress.push(p)});
    assertExact(frames, seams, offsets, 70, 60);
    assert.equal(progress[0], 0);
    assert.equal(progress.at(-1), 1);
    assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  });
}

test('Stitch: unequal heights and shallow consecutive scrolls keep all sources usable', async () => {
  const src = feed({height: 2400, mode: 'article'});
  const offsets = [0, 61, 146, 172, 523, 855];
  const frames = offsets.map((dy, i) => viewport(src, dy, {height: [720, 700, 714, 724, 824, 640][i], seed:i}));
  assertExact(frames, await detectSeams(frames), offsets, 70, 60);
});

test('Stitch: reverse order must not silently discard anything', async () => {
  const src = feed();
  const frames = [viewport(src, 283), viewport(src, 0)];
  const [seam] = await detectSeams(frames);
  assert.equal(seam.status, 'review');
  assert.equal(seam.match, undefined, 'an unverified shift must not drive mask projection');
  assert.match(seam.reason, /顺序/);
  assert.equal(seam.cutBefore + seam.cutAfter, 0);
});

test('Stitch: duplicate, unrelated frames and low-information wallpaper are preserved', async () => {
  const a = viewport(feed(), 0), b = viewport(feed({seed:87}), 0);
  const wallpaper = blank(360, 724, [157, 158, 161]);
  const different = blank(360, 724, [156, 159, 160]);
  const seams = await detectSeams([a, a, b, wallpaper, different]);
  assert.equal(seams[0].status, 'duplicate');
  for (const s of seams) {
    assert.notEqual(s.status, 'auto');
    assert.equal(s.cutBefore + s.cutAfter, 0);
  }
});

test('Stitch: repetitive list patterns must not trigger an arbitrary automatic cut', async () => {
  const content = feed({mode:'periodic'});
  const [s] = await detectSeams([viewport(content, 0), viewport(content, 227)]);
  assert.notEqual(s.status, 'auto');
  assert.equal(s.cutAfter + s.cutBefore, 0);
});

test('Stitch: mismatch, tiny, empty and one-frame inputs remain non-destructive', async () => {
  assert.deepEqual(await detectSeams([]), []);
  assert.deepEqual(await detectSeams([blank(2, 1)]), []);
  const seams = await detectSeams([blank(1, 1), blank(2, 1), blank(2, 3, [0,0,0])]);
  for (const seam of seams) assert.equal(seam.cutBefore + seam.cutAfter, 0);
});

test('Stitch: cancellation before and during a batch aborts without partial results', async () => {
  const src = feed(), frames = [0, 100, 200].map(y => viewport(src, y));
  const first = new AbortController();
  first.abort();
  await assert.rejects(detectSeams(frames, {signal: first.signal}), {name:'AbortError'});
  const next = new AbortController();
  await assert.rejects(detectSeams(frames, {signal: next.signal, onProgress(p) {if (p > 0) next.abort();}}), {name:'AbortError'});
});

test('Seam editor: manual cuts respect both adjacent seams and external end trims', () => {
  const frames = Array.from({length:4}, () => ({height:600}));
  const seams = [{cutBefore:180,cutAfter:120}, {cutBefore:50,cutAfter:100}, {cutBefore:160,cutAfter:125}];
  const layout = {segments:[{top:77},{},{},{bottom:39}]};
  assert.deepEqual(seamLimits(frames, seams, 0, layout), {top:77,bottom:50,cutBefore:522,cutAfter:549});
  assert.deepEqual(seamLimits(frames, seams, 1, layout), {top:120,bottom:160,cutBefore:479,cutAfter:439});
  assert.deepEqual(seamLimits(frames, seams, 2, layout), {top:100,bottom:39,cutBefore:499,cutAfter:560});
  assert.equal(shiftCut(100, 10, 0.5, 'cutBefore', 190), 120);
  assert.equal(shiftCut(100, 10, 0.5, 'cutAfter', 190), 80);
  assert.equal(shiftCut(100, -500, 0.5, 'cutAfter', 190), 190);
  assert.equal(shiftCut(100, -500, 0.5, 'cutBefore', 190), 0);
});

test('Seam editor: locking a join preserves total height without exceeding adjacent cuts', () => {
  const seam = {cutBefore: 151, cutAfter: 240};
  const limits = {cutBefore: 253, cutAfter: 266};
  assert.deepEqual(cutRange(limits, seam, 'cutBefore', true), {min:125,max:253});
  assert.deepEqual(cutRange(limits, seam, 'cutAfter', true), {min:138,max:266});
  assert.deepEqual(cutRange(limits, seam, 'cutBefore', false), {min:0,max:253});
  for (let before = 125; before <= 253; before++) {
    const after = seam.cutBefore + seam.cutAfter - before;
    assert.ok(after >= 138 && after <= 266);
  }
});

test('Stitch: similar-looking bubbles with different text must not pass as the same conversation', async () => {
  for (const {width,height,seed,dark,top,bottom,dy,noise,other} of [
    {width:273,height:465,seed:37799,dark:true,top:61,bottom:50,dy:191,noise:8,other:67799},
    {width:358,height:450,seed:37570,dark:false,top:20,bottom:0,dy:227,noise:0,other:67570},
    {width:350,height:651,seed:37601,dark:false,top:30,bottom:62,dy:69,noise:0,other:67601},
    {width:337,height:525,seed:33,dark:false,top:21,bottom:0,dy:39,noise:0,other:30033},
    {width:177,height:431,seed:186,dark:true,top:38,bottom:57,dy:330,noise:2},
    {width:174,height:242,seed:242,dark:false,top:26,bottom:26,dy:181,noise:7}
  ]) {
    const input = {width,height:height - top - bottom + dy + 4,seed,dark};
    const content = feed(input);
    const a = viewport(content, 0, {height, top, bottom, dark, seed:seed*1000+1});
    const b = viewport(other ? feed({...input,seed:other}) : content, dy,
      {height, top, bottom, dark, noise, seed:seed*1000+2});
    const [seam] = await detectSeams([a,b]);
    assert.notEqual(seam.status,'auto');
    assert.equal(seam.cutBefore + seam.cutAfter,0);
  }
});

test('Stitch: very small changes keep near-duplicates for human review', async () => {
  const src = feed({mode:'article'});
  for (const step of [1,2,4,6]) {
    const [s] = await detectSeams([viewport(src,0),viewport(src,step)]);
    assert.notEqual(s.status,'auto');
    assert.equal(s.cutBefore+s.cutAfter,0);
  }
});

test('Stitch: do not lose the last rows of the first source to a new keyboard', async () => {
  for(const seed of [3107,3108,3113]){
    const mode=(seed>>1)%2?'article':'chat',dark=seed%2===1;
    const source=feed({width:380,height:1620,seed,mode,dark});
    const screen=(d,bottom)=>viewport(source,d,{height:810,top:78,bottom,dark,seed:seed+d});
    const first=screen(0,66);
    for(const d of [160,180,183,184]){
      const [s]=await detectSeams([first,screen(d,250)]);
      assert.notEqual(s.status,'auto');
      assert.equal(s.cutBefore+s.cutAfter,0);
      assert.equal(s.match,undefined);
    }
    // Same keyboard, but this time the document really does get longer.
    const [s]=await detectSeams([first,screen(200,250)]);
    assert.equal(s.status,'auto');
    assert.equal(810-s.cutBefore-s.cutAfter,200);
  }
});

test('Seam editor: distinguish inspection, explicit review and applying only staged changes', () => {
  const normal = {cutBefore:180,cutAfter:120,status:'auto'};
  const pending = {cutBefore:0,cutAfter:0,status:'review'};
  const original = [normal,pending,pending];
  assert.deepEqual(seamAction(original,original,0), {kind:'focus',label:'完成'});
  assert.deepEqual(seamAction(original,original,1), {kind:'confirm',label:'确认保留两张'});
  const staged = [{...normal,cutBefore:179,status:'manual'},pending,pending];
  assert.deepEqual(seamAction(staged,original,2), {kind:'apply',label:'应用调整'});
  const two = [normal,{...pending,status:'manual'},{...pending,status:'manual'}];
  assert.deepEqual(seamAction(two,original,1), {kind:'apply',label:'应用 2 处调整'});
});

test('Seam editor: both copies and temporarily hidden rows stay masked in the preview', () => {
  const frames = ['a','b','unrelated'].map(id => ({id, width:360, height:720}));
  const reg = {cutBefore:180, cutAfter:130, status:'auto', match:{d:410,top:64,bottom:50,lo:66,hi:260}};
  const direct = {cutBefore:0, cutAfter:0, status:'manual'};
  const mask = {id:'m',x:30,w:58,y:518,h:38,color:'#445de4'};
  const old = documentState({frames,seams:[reg,direct],masks:[mask]});
  const expected = {x:30,w:58,y:518,h:38,color:'#445de4'};
  const check = doc => {
    const result = sourceMaskMap(doc.masks,doc.layout,doc.coverage);
    assert.deepEqual(result.get('a'), [expected]);
    assert.deepEqual(result.get('b'), [{...expected,y:108}]);
    assert.ok(!result.has('unrelated'));
  };
  check(old);
  const hidden = rebuild(old, frames,[{...reg,cutBefore:224,cutAfter:235,status:'manual'},direct]).next;
  assert.equal(hidden.masks.length,0);
  check(hidden);
  const swapped = rebuild(hidden, [frames[1],frames[2],frames[0]], [direct,direct]).next;
  assert.equal(swapped.masks.length,2);
  check(swapped);
  const unsafe = sourceMaskMap([{...mask,color:'transparent'}],old.layout);
  assert.equal(unsafe.get('a')[0].color,'#1b1c1d');
  const aliases = sourceMaskMap([{...mask,color:PALETTE[2],alias:'AB'}],old.layout);
  assert.deepEqual(aliases.get('b')[0], {...expected,y:108,color:PALETTE[2],alias:'AB'});
});
