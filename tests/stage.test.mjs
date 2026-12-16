import test from 'node:test';
import assert from 'node:assert/strict';
import {stageMath} from '../product/client/stage.js';

const {Camera, box, adjust, handles, hitEdge, rasterSize} = stageMath;
const screen = {width: 780, height: 3252};
const camera = (w = 980, h = 760, doc = screen) => {
  const cam = new Camera();
  cam.configure(doc, w, h, true);
  return cam;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' not near ' + b);
const rectValid = (r, doc) => {
  assert.ok([r.x, r.y, r.w, r.h].every(n => Number.isInteger(n)));
  assert.ok(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0);
  assert.ok(r.x + r.w <= doc.width && r.y + r.h <= doc.height);
};

test('mask geometry rounds the entire touched area outwards in either direction', () => {
  const a = {x: 101.1, y: 2230.4}, b = {x: 39.8, y: 2210.99};
  const rect = {x: 39, y: 2210, w: 63, h: 21};
  assert.deepEqual(box(a, b, screen), rect);
  assert.deepEqual(box(b, a, screen), rect);
  assert.deepEqual(box({x: -1.5, y: -10}, {x: 805, y: 5657}, screen), {x: 0, y: 0, w: 780, h: 3252});
  assert.deepEqual(box({x: 0, y: 3252}, {x: 0, y: 3252}, screen), {x: 0, y: 3251, w: 1, h: 1});
});

test('mask move and all eight resize handles clamp without mutating original', () => {
  const r = Object.freeze({x: 30, y: 50, w: 82, h: 100});
  assert.deepEqual(adjust(r, -200, 6000, null, screen), {x: 0, y: 3152, w: 82, h: 100});
  assert.deepEqual(adjust(r, 10, -12, 'nw', screen), {x: 40, y: 38, w: 72, h: 112});
  assert.deepEqual(adjust(r, 900, -900, 'se', screen), {x: 30, y: 50, w: 750, h: 1});
  for (const [key, x, y] of handles(r)) {
    assert.equal(hitEdge(r, {x, y}), key);
    rectValid(adjust(r, 99000, -98000, key, screen), screen);
    rectValid(adjust(r, -1990, 17600, key, screen), screen);
  }
  assert.equal(handles(r).length, 8);
});

test('tiny masks keep a centre hit zone; touch corners are easier to reach', () => {
  const r = {x: 45, y: 88, w: 10, h: 8};
  assert.equal(handles(r).length, 4);
  assert.equal(hitEdge(r, {x: 50, y: 92}, true), '');
  assert.equal(hitEdge(r, {x: 33, y: 88}, true), 'nw');
  assert.equal(hitEdge(r, {x: 33, y: 88}, false), '');
});

test('smart and width fit center the document and initially show its start', () => {
  const cam = camera();
  assert.ok(cam.scale < cam.widthFit);
  near(cam.paper.w / 2 + cam.x, cam.w / 2);
  near(cam.scroll, 0);
  near(cam.y, cam.t);
  cam.fit('width');
  near(cam.paper.w + 2 * cam.pad, cam.w);
  near(cam.y, cam.t);
  cam.fit('all');
  near(cam.paper.h, cam.visibleHeight);
  near(cam.scroll, 0);
  near(cam.maxScroll, 0);
  assert.deepEqual(cam.visible(), {x: 0, y: 0, w: 780, h: 3252});
});

test('anchored pinch and trackpad zoom maintain source pixel under pointer', () => {
  const cam = camera(380, 637);
  cam.zoom(1.4);
  cam.scrollTo(1700);
  const at = {x: 257, y: 313};
  const before = cam.toWorld(at);
  cam.zoom(2.08, at);
  near(cam.toWorld(at).x, before.x);
  near(cam.toWorld(at).y, before.y);
  const moved = {x: 267, y: 335};
  cam.zoom(2.4, moved, before);
  near(cam.toWorld(moved).x, before.x);
  near(cam.toWorld(moved).y, before.y);
  const prev = cam.scale;
  for (const s of [0, -1, NaN, Infinity]) cam.zoom(s);
  near(cam.scale, prev);
  cam.zoom(1e-9); near(cam.scale, cam.min);
  cam.zoom(1e8); near(cam.scale, cam.max);
});

test('document edits retain the chosen seam world row at its screen location', () => {
  const cam = camera(570, 792);
  cam.scrollTo(1375, .42);
  const screenY = cam.y + cam.scale * 1375;
  cam.configure({width: 780, height: 3240}, 570, 792, false, {worldY: 1363, screenY});
  near(cam.y + cam.scale * 1363, screenY);
  cam.configure({width: 780, height: 3240}, 380, 680, true);
  near(cam.scroll, 0);
});

test('orientation and sidebar changes keep focus while preserving fit mode', () => {
  const cam = camera();
  cam.fit('width');
  cam.scrollTo(1780, .5);
  cam.configure(screen, 390, 530);
  near(cam.toWorld(cam.center).y, 1780);
  near(cam.scale, cam.widthFit);
  cam.zoom(1.73);
  cam.configure(screen, 1040, 693);
  near(cam.scale, 1.73);
  near(cam.toWorld(cam.center).y, 1780);
});

test('scroll endpoints expose every edge of a 24-image document with a bounded raster', () => {
  const tall = {width: 128, height: 24 * 16384};
  const cam = camera(393, 789, tall);
  cam.zoom(1);
  cam.scrollTo(tall.height, 1);
  near(cam.scroll, cam.maxScroll);
  const last = cam.visible();
  assert.equal(last.y + last.h, tall.height);
  assert.ok(last.h <= 800);
  cam.pan(0, 1e7);
  assert.equal(cam.visible().y, 0);
  cam.pan(0, -1e7);
  near(cam.scroll, cam.maxScroll);
  cam.fit('all');
  assert.equal(cam.visible().h, tall.height);
  const raster = rasterSize(cam.w, cam.h, 3);
  assert.ok(raster.width * raster.height < 2e6);
  for (const [w, h, dpr] of [[9000, 10000, 3], [5000, 3400, 1], [380, 720, 4], [1520, 936, 2]]) {
    const size = rasterSize(w, h, dpr);
    assert.ok(size.width <= 4096 && size.height <= 4096 && size.width * size.height <= 8e6);
  }
});

test('deterministic stress: camera round trips and mask bounds on 4000 randomized documents', () => {
  let seed = 20261214;
  const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
  const n = max => Math.floor(rand() * max);
  for (let i = 0; i < 4000; i++) {
    const doc = {width: n(4096) + 1, height: n(16384 * 24) + 1};
    const cam = camera(150 + n(1800), 110 + n(1260), doc);
    cam.zoom(rand() * 10 + .001);
    cam.scrollTo(n(doc.height), rand());
    cam.pan(rand() * 700 - 350, rand() * 800 - 400);
    const visible = cam.visible();
    rectValid(visible, doc);
    const testRect = box({x: rand() * doc.width, y: rand() * doc.height}, {x: rand() * doc.width, y: rand() * doc.height}, doc);
    const p = cam.toWorld(cam.toView(testRect));
    near(p.x, testRect.x);
    near(p.y, testRect.y);
    const edge = ['nw','n','ne','e','se','s','sw','w',''][n(9)];
    rectValid(adjust(testRect, n(doc.width * 4) - doc.width * 2, n(doc.height * 4) - doc.height * 2, edge, doc), doc);
    assert.ok(cam.scroll >= 0 && cam.scroll <= cam.maxScroll);
  }
});

test('guide limits never pull offscreen annotations, break bounds or exceed four CSS / twelve source pixels',()=>{
  const subject={id:'a',x:115,y:210,w:60,h:56};
  const visible={id:'b',x:112,y:95,w:60,h:84};
  const hidden={id:'c',x:114,y:1670,w:60,h:56};
  const lines=(s,list,scale,top=0)=>stageMath.alignMark(s,list,{scale,doc:screen,visible:()=>({x:0,y:top,w:780,h:680})});
  assert.deepEqual(lines(subject,[visible,hidden],1),{x:112,y:210,guideX:142,guideY:null});
  assert.equal(lines(subject,[visible,hidden],2).x,115);
  assert.equal(lines({...subject,x:128},[{...visible,w:60}],.1).x,128);
  assert.equal(lines({...subject,x:124},[{...visible,w:60}],.1).x,112);
  assert.equal(lines({...subject,x:359},[],1).x,360);
  assert.equal(lines({...subject,y:1595},[],1,1300).y,1598);
  let seq=3570;
  const roll=n=>((seq=(Math.imul(seq,1664525)+1013904223)>>>0)%n);
  const gen=id=>{
    const w=1+roll(screen.width),h=1+roll(screen.height);
    return {id,x:roll(screen.width-w+1),y:roll(screen.height-h+1),w,h};
  };
  for (let i=0;i<2000;i++) {
    const subject=gen(0),list=Array.from({length:17},(_,j)=>gen(j+1)),scale=.01+roll(800)/100;
    const {x,y}=lines(subject,list,scale,roll(2572));
    rectValid({...subject,x,y},screen);
    assert.ok(Math.max(Math.abs(x-subject.x),Math.abs(y-subject.y))<=Math.min(12,4/scale));
  }
});

test('short viewport: readable square-card defaults; explicit fit-all still fits',()=>{
  for (const [w,h,min] of [[320,279,292],[627,204,336],[844,330,336]]) {
    const cam=camera(w,h,{width:780,height:800});
    assert.ok(cam.paper.w>=min-.01);
    assert.equal(cam.scroll,0);
    cam.fit('reading');
    assert.ok(cam.paper.w>=min-.01);
    cam.fit('all');
    assert.ok(cam.paper.h<=cam.visibleHeight+.01);
    near(cam.maxScroll,0);
  }
});
