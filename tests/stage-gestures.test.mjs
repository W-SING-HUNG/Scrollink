/**
 * Small in-process port doubles. These exercise the same createStage listeners
 * without a browser, layout engine, captured screenshots or user material. The
 * browser visual pass is separate; this is not a substitute for phone testing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARK_TOOLS, arrowEnds, sanitizeMarks } from '../product/client/marks.js';
import { createStage } from '../product/client/stage.js';
import { makeLayout, paintMask, paintScene, remapMasks } from '../product/client/core.js';

class Port extends EventTarget {
  constructor() {
    super();
    this.attrs = new Map(); this.refs = new Map(); this.captures = new Set();
    this.style = {}; this.dataset = {}; this.children = [];
    this.classList = {toggle() {}, add() {}, remove() {}};
    // 444×720 stage minus the 52px phone dock, now outside .sl-mat.
    this.clientWidth = 444; this.clientHeight = 668;
    this.offsetWidth = 180; this.offsetHeight = 40;
    this.width = 100; this.height = 100;
    this.context = new Proxy({}, {get: (obj, key) => obj[key] || (() => {})});
  }
  get firstElementChild() { return this.children[0] ??= new Port(); }
  get lastElementChild() { return this.children.at(-1) || this.firstElementChild; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k); }
  getContext() { return this.context; }
  closest() { return null; }
  append(node) { this.children.push(node); node.parent = this; }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); }
  focus() {}
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
  getBoundingClientRect() { return {left: 0, top: 0}; }
  querySelector(name) {
    if (!this.refs.has(name)) this.refs.set(name, new Port());
    return this.refs.get(name);
  }
  querySelectorAll() {
    return ['prev-mask','next-mask','match','delete','out','in','actual','width','all','retry'].map(op => {
      const b = this.querySelector('op:' + op);
      b.dataset.slOp = op;
      return b;
    });
  }
  emit(name, props) {
    const e = Object.assign(new Event(name, {cancelable: true}), props);
    this.dispatchEvent(e);
    return e;
  }
}

function setup(t, tool = 'mask', useCore = false, scene = false, extra = {}) {
  const queue = new Map();
  let frameNo = 0;
  const env = {
    window: new Port(),
    document: Object.assign(new Port(), {createElement: () => new Port()}),
    requestAnimationFrame: fn => { queue.set(++frameNo, fn); return frameNo; },
    cancelAnimationFrame: id => { queue.delete(id); },
  };
  const entries = Object.keys(env).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  Object.assign(globalThis, env);
  const root = new Port(), calls = [];
  const state = {layout: {width: 416, height: 1800}, tool, masks: [], selectedId: null, marks: [], selectedMarkId: null};
  const marksHost = tool === 'mark' ? new Port() : null;
  const kinds = {};
  if (marksHost) {
    for (const name of Object.keys(MARK_TOOLS)) {
      kinds[name]=new Port(); kinds[name].dataset.mkTool=name;
    }
    marksHost.querySelectorAll=key=>key==='[data-mk-tool]'?Object.values(kinds):[];
    marksHost.querySelector('input').parentElement={style:{setProperty(){}}};
    marksHost.replaceChildren=()=>{};
  }
  const update = patch => { Object.assign(state, patch); api.update(state); };
  const api = createStage(root, {
    paint: (ctx, rect, scale) => {
      calls.push(['paint', rect, scale]);
      if (useCore && state.layout.segments) paintScene(ctx, state.layout, [], rect);
    },
    paintMask: useCore ? paintMask : undefined,
    marksHost,
    onSelectMark: id => { calls.push(['selectMark',id]);update({selectedMarkId:id}); },
    onMarks: (marks,id) => { calls.push(['marks',marks,id]);update({marks,selectedMarkId:id}); },
    paintScene: scene ? (ctx,rect,masks,marks)=>{
      calls.push(['scene',rect,masks.map(m=>({...m})),marks]);
    } : undefined,
    onZoom: n => calls.push(['zoom', n]),
    onCreate: (r, how) => {
      calls.push(['create', r, how]);
      const id = String(state.masks.length + 1);
      update({selectedId: id, masks: state.masks.concat({...r, id})});
    },
    onChange: (id, r) => {
      calls.push(['change', id, r]);
      update({masks: state.masks.map(m => m.id === id ? {...m, ...r} : m)});
    },
    onSelect: id => { calls.push(['select', id]); update({selectedId: id}); },
    onDelete: id => update({selectedId: null, masks: state.masks.filter(m => m.id !== id)}),
    onTool: name => update({tool: name}),
    onError: e => { throw e; },
    ...extra,
  });
  const surface = root.firstElementChild, mat = surface.querySelector('.sl-mat');
  const send = (name, x, y, id = 1, type = 'mouse') => mat.emit('pointer' + name, {
    pointerId: id, pointerType: type, button: 0, clientX: x, clientY: y,
  });
  const flush = () => {
    const frames = [...queue.values()];
    queue.clear();
    for (const f of frames) f(performance.now() + 16);
  };
  t.after(() => {
    api.destroy();
    for (const [k, descriptor] of entries) {
      if (descriptor) Object.defineProperty(globalThis, k, descriptor); else delete globalThis[k];
    }
  });
  update({});
  flush();
  return {root, surface, mat, update, api, send, calls, state, flush, marksHost, kinds};
}

test('pointer drafts are not committed until release; move and resize send exactly one action each', t => {
  const {send, flush, state, calls} = setup(t);
  send('down', 54, 116); send('move', 114, 176); flush();
  assert.equal(state.masks.length, 0);
  send('up', 114, 176); flush();
  assert.deepEqual(state.masks, [{x: 40, y: 100, w: 60, h: 60, id: '1'}]);
  send('down', 84, 146); send('move', 98, 166); send('move', 108, 186); flush();
  send('up', 108, 186); flush();
  assert.deepEqual(state.masks, [{x: 64, y: 140, w: 60, h: 60, id: '1'}]);
  send('down', 138, 216); send('up', 158, 230); flush();
  assert.deepEqual(state.masks, [{x: 64, y: 140, w: 80, h: 74, id: '1'}]);
  assert.equal(calls.filter(x => x[0] === 'change').length, 2);
});

test('pointer cancellation, tool change or leaving the window aborts an unfinished mask', t => {
  const {send, flush, update, state} = setup(t);
  send('down', 61, 130); send('move', 100, 177); flush();
  send('cancel', 97, 191); send('up', 110, 180);
  send('down', 70, 120); send('move', 115, 182);
  update({tool: 'match'}); send('up', 200, 260);
  send('down', 80, 121); send('move', 103, 199); flush();
  window.emit('blur'); send('up', 114, 203);
  assert.equal(state.masks.length, 0);
});

test('adding a second touch during a draw cancels the draft, zooms and pans without creating a mask', t => {
  const {send, flush, state, calls} = setup(t, 'match');
  send('down', 100, 150, 4, 'touch'); send('move', 120, 170, 4, 'touch'); flush();
  send('down', 220, 170, 5, 'touch'); send('move', 320, 170, 5, 'touch'); flush();
  assert.equal(calls.filter(x => x[0] === 'zoom').at(-1)[1], 2);
  send('up', 320, 170, 5, 'touch'); send('move', 90, 145, 4, 'touch'); send('up', 90, 145, 4, 'touch'); flush();
  assert.equal(state.masks.length, 0);
});

// Model a 10 ms swipe followed by one animation frame. A real scheduler
// delay must not silently change the geometry of this synthetic scene.
for (const lag of [0, 6, 18]) test('hand mode pans on touch from an unselected mask; a separate tap selects it' + (lag ? ' (+' + lag + ' ms frame delay)' : ''), t => {
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  const {api, send, flush, update, state, calls} = setup(t, 'hand');
  update({masks: [{id:'m', x: 10, y: 100, w: 80, h: 80}]});
  const start = api.view();
  send('down', 70, 150, 4, 'touch');
  clock += 10;
  send('move', 70, 80, 4, 'touch'); send('up', 70, 80, 4, 'touch');
  clock += lag; flush();
  assert.equal(state.selectedId, null);
  assert.equal(calls.filter(x => x[0] === 'change').length, 0);
  const after = api.view();
  const delta = (after.center - start.center) * after.scale;
  assert.ok(delta > 70, 'swipe carries inertia past the release point');
  // The mask initially covers y=116..196. With a delayed frame its bottom
  // has scrolled past y=70; a tap there must NOT hit the old position.
  if (lag) {
    assert.ok(196 - delta < 70);
    send('down', 70, 70, 5, 'touch'); send('up', 70, 70, 5, 'touch'); flush();
    assert.equal(state.selectedId, null);
  }
  const y = lag ? (Math.max(0, 116 - delta) + 196 - delta) / 2 : 70;
  assert.ok(y > 0 && y < 196 - delta);
  send('down', 70, y, 6, 'touch'); send('up', 70, y, 6, 'touch'); flush();
  assert.equal(state.selectedId, 'm');
  assert.equal(api.view().center, after.center, 'a fresh tap cancels remaining inertia');
  assert.equal(calls.filter(x => x[0] === 'change').length, 0);
});

test('wheel zoom, scroll, document reset and disposal leave no stale visual or listeners', t => {
  const {surface, api, flush, update, root, calls, send} = setup(t);
  const canvas = surface.querySelector('.sl-view');
  const wheel = (dy, ctrlKey) => surface.emit('wheel', {deltaMode: 0, deltaX: 0, deltaY: dy, clientX: 120, clientY: 230, ctrlKey});
  wheel(220, false); flush();
  assert.equal(calls.filter(x => x[0] === 'paint').at(-1)[1].y, 202);
  wheel(-55, true); flush();
  assert.ok(calls.filter(x => x[0] === 'zoom').at(-1)[1] > 1);
  update({layout: null}); flush();
  assert.equal(surface.hidden, true);
  assert.equal(canvas.width * canvas.height, 1);
  api.destroy(); api.destroy();
  assert.equal(root.children.length, 0);
  const before = calls.length;
  send('down', 50, 110); send('up', 112, 182); flush();
  assert.equal(calls.length, before);
});

function press(surface, key, modifiers = {}) {
  const e = Object.assign(new Event('keydown', {cancelable: true}), {key, ...modifiers});
  Object.defineProperty(e, 'target', {value: surface.querySelector('.sl-mat')});
  surface.dispatchEvent(e);
  return e.defaultPrevented;
}

test('keyboard review navigates hidden masks, nudges, resizes, cancels a draft, and deletes', t => {
  const {surface, update, state, send, flush, calls} = setup(t);
  update({masks: [{id:'first', x: 65, y: 113, w: 50, h: 47}, {id:'last', x: 40, y: 1377, w: 68, h: 55}]});
  assert.equal(press(surface, '['), true);
  assert.equal(state.selectedId, 'last');
  flush();
  assert.ok(calls.filter(x => x[0] === 'paint').at(-1)[1].y > 900);
  press(surface, 'ArrowRight'); press(surface, 'ArrowUp', {shiftKey: true});
  press(surface, 'ArrowRight', {altKey: true, shiftKey: true}); press(surface, 'ArrowUp', {altKey: true});
  assert.deepEqual(state.masks[1], {id:'last', x: 41, y: 1367, w: 78, h: 54});
  press(surface, ']'); flush();
  assert.equal(state.selectedId, 'first');
  press(surface, 'Delete'); flush();
  assert.deepEqual(state.masks.map(x => x.id), ['last']);
  send('down', 224, 225); send('move', 307, 380); press(surface, 'Escape'); send('up', 301, 389);
  assert.equal(state.masks.length, 1);
  press(surface, 'Escape'); assert.equal(state.tool, 'hand');
  assert.equal(press(surface, 'a', {ctrlKey: true}), false);
  assert.equal(press(surface, 'Backspace'), false);
});

test('recomputed but equivalent layout cannot interrupt an in-flight privacy edit', t => {
  const {update, send, state, flush} = setup(t);
  send('down', 40, 100); send('move', 70, 130); flush();
  update({layout: {...state.layout}, selectedSeam: 0});
  send('up', 90, 145); flush();
  assert.equal(state.masks.length, 1);
  assert.deepEqual(state.masks[0], {id: '1', x: 26, y: 84, w: 50, h: 45});
});

test('recropping frames at equal height and undoing a move both cancel stale gestures', t => {
  const {update, send, calls, state, flush} = setup(t);
  const frame = {id: 'A'};
  const map = top => ({width: 416, height: 1800, segments: [{frame, y: 0, h: 1800, top, bottom: 4 - top}]});
  update({layout: map(0)});
  send('down', 40, 100); send('move', 70, 130); flush();
  update({layout: map(1)});
  send('up', 90, 145); flush();
  assert.equal(state.masks.length, 0);
  update({masks: [{id: 'one', x: 40, y: 100, w: 80, h: 80}], selectedId: 'one'});
  send('down', 94, 156); send('move', 125, 187); flush();
  update({masks: [], selectedId: null});
  send('up', 140, 199); flush();
  assert.equal(calls.filter(x => x[0] === 'change').length, 0);
});

test('mouse hand-drag cannot accidentally move an unselected redaction', t => {
  const {update, send, calls, state, flush} = setup(t, 'hand');
  const mask = {id: 'A', x: 40, y: 100, w: 80, h: 80};
  update({masks: [mask]});
  send('down', 94, 156); send('move', 125, 136); send('up', 140, 116); flush();
  assert.equal(calls.filter(x => x[0] === 'change').length, 0);
  assert.deepEqual(state.masks[0], mask);
});

test('paint failure drops the partial raster, and a restored context redraws the current state', t => {
  const {surface, update, flush, state} = setup(t);
  const canvas = surface.querySelector('.sl-view'), failure = surface.querySelector('.sl-failure');
  const mask = {id: 'A', x: 40, y: 100, w: 80, h: 80};
  update({masks: [mask]});
  canvas.context.isContextLost = () => true;
  assert.throws(flush, /画布暂时不可用/);
  assert.equal(failure.hidden, false);
  assert.equal(canvas.hidden, true);
  assert.equal(canvas.width * canvas.height, 1);
  canvas.context.isContextLost = () => false;
  canvas.emit('contextrestored'); flush();
  assert.equal(failure.hidden, true);
  assert.equal(canvas.hidden, false);
  assert.equal(canvas.width, 444);
  assert.deepEqual(state.masks[0], mask);
});

test('core and stage use identical source pixels for a mask straddling a seam before and after seam review', t => {
  const {api, update, send, flush, surface, state} = setup(t, 'mask', true);
  const context = surface.querySelector('.sl-view').context;
  const painted = [];
  context.drawImage = (canvas, ...parts) => painted.push([canvas.frameId, ...parts]);
  context.fillRect = (...rect) => painted.push([context.fillStyle, ...rect]);
  const frames = ['A','B'].map(id => ({id, width: 416, height: 720, canvas: {frameId: id}}));
  const layout = makeLayout(frames, [{cutBefore: 70, cutAfter: 70, status: 'auto'}]);
  assert.equal(layout.seams[0].y, 650);
  update({layout});
  api.scrollTo(650, .5); flush();
  assert.deepEqual(painted.slice(1).map(item => item[0]), ['A','B']);
  // At a 1:1 smart fit, row 650 appears at screen y=334, paper left=14.
  send('down', 52, 308); send('move', 128, 360); flush();
  assert.deepEqual(painted.at(-1), ['#1b1c1d', 38, 624, 76, 52]);
  send('up', 128, 360); flush();
  assert.deepEqual(state.masks, [{id: '1', x: 38, y: 624, w: 76, h: 52}]);
  const preview = painted.at(-1);
  paintScene(context, layout, state.masks);
  assert.deepEqual(painted.at(-1), preview);
  const shifted = makeLayout(frames, [{cutBefore: 95, cutAfter: 45, status: 'manual'}]);
  const remapped = remapMasks(state.masks, layout, shifted);
  assert.equal(remapped.clipped, 0);
  update({layout: shifted, masks: remapped.masks, selectedSeam: 0}); flush();
  assert.deepEqual(painted.at(-1), preview);
  paintScene(context, shifted, state.masks);
  assert.deepEqual(painted.at(-1), preview);
});

test('review strip and keyboard follow top-to-bottom order even for masks added in reverse', t => {
  const {surface, update, state, flush} = setup(t);
  const tap = op => {
    const b = surface.querySelector('op:' + op);
    const e = new Event('click', {cancelable: true});
    Object.defineProperty(e, 'target', {value: {closest: () => b}});
    surface.dispatchEvent(e);
    flush();
  };
  const masks = [{id: 'third', x: 334, y: 1305, w: 45, h: 48},
    {id: 'second', x: 80, y: 180, w: 45, h: 48},
    {id: 'first', x: 25, y: 180, w: 45, h: 48}];
  update({masks, selectedId: 'first'}); flush();
  assert.equal(surface.querySelector('.sl-mask-nav').hidden, false);
  assert.equal(surface.querySelector('.sl-mask-index').textContent, '1/3');
  tap('prev-mask');
  assert.equal(state.selectedId, 'third');
  assert.equal(surface.querySelector('.sl-mask-index').textContent, '3/3');
  tap('next-mask');
  assert.equal(state.selectedId, 'first');
  press(surface, ']'); flush();
  assert.equal(state.selectedId, 'second');
  assert.equal(surface.querySelector('.sl-mask-index').textContent, '2/3');
  assert.deepEqual(state.masks.map(m => m.id), ['third','second','first']);
  update({masks: [masks[1]]}); flush();
  assert.equal(surface.querySelector('.sl-mask-nav').hidden, true);
});

test('source-thumbnail jump restores a readable zoom after overview; keyboard End keeps overview', t => {
  const {api, surface, flush, calls} = setup(t, 'hand');
  const lastPaint = () => calls.filter(x => x[0] === 'paint').at(-1);
  api.fit('all'); flush();
  const overview = lastPaint()[2];
  assert.ok(overview < .4);
  press(surface, 'End'); flush();
  assert.equal(lastPaint()[2], overview);
  api.scrollTo(1140, .13); flush();
  assert.equal(lastPaint()[2], 1);
  assert.ok(lastPaint()[1].y > 1000);
  api.zoomTo(1.65); api.scrollTo(750, .13); flush();
  assert.equal(lastPaint()[2], 1.65);
});

test('no stale accessible position survives deselect or clear', t => {
  const {api, surface, update, flush} = setup(t);
  update({selectedId:'m', masks: [{x: 50, y: 800, w: 42, h: 73, id:'m'}]});
  api.focusMask('m'); flush();
  press(surface, 'ArrowDown');
  const live = surface.querySelector('[role=status]');
  assert.match(live.textContent, /801/);
  update({selectedId: null, masks: []});
  assert.equal(live.textContent, '');
});

test('when a seam badge cannot fit in the margin it does not intercept near-seam masking or resizing', t => {
  const {surface, update, state, flush, api} = setup(t, 'hand');
  update({seams: [{index: 0, y: 260, warning: false}]}); flush();
  const line = surface.querySelector('.sl-lines').children[0];
  const badge = line.firstElementChild;
  assert.equal(badge.hidden, false);
  update({tool: 'mask'}); flush();
  assert.equal(badge.hidden, true);
  assert.equal(surface.querySelector('.sl-lines').children.length, 1);
  update({tool: 'match'}); flush();
  assert.equal(badge.hidden, true);
  update({tool: 'hand', selectedId: 'a', masks: [{id: 'a', x: 0, y: 248, w: 55, h: 35}]}); flush();
  assert.equal(badge.hidden, true);
  update({selectedId: null}); flush();
  assert.equal(badge.hidden, false);
  update({tool: 'mask'}); api.fit('all'); flush();
  assert.equal(badge.hidden, false);
  assert.equal(state.masks.length, 1);
  update({showSeams: false}); flush();
  assert.equal(surface.querySelector('.sl-lines').children.length, 0);
});

test('Home leaves a QR mask intact; arrows scroll and Backspace cannot undo a hidden redaction', t => {
  const {api, surface, update, state, flush, calls} = setup(t, 'hand');
  const qr = Object.freeze({id: 'qr', x: 84, y: 1022, w: 248, h: 248});
  update({masks: [qr]});
  api.focusMask(qr.id); flush();
  assert.equal(state.selectedId, qr.id);
  press(surface, 'Home'); flush();
  assert.equal(state.selectedId, null);
  assert.equal(surface.querySelector('.sl-maskbar').hidden, true);
  press(surface, 'ArrowDown'); press(surface, 'Backspace'); flush();
  assert.equal(calls.filter(c => c[0] === 'change').length, 0);
  assert.equal(surface.querySelector('.sl-scroll').getAttribute('aria-valuenow'), '40');
  assert.deepEqual(state.masks, [qr]);
  press(surface, ']'); flush();
  assert.equal(state.selectedId, qr.id);
  assert.equal(surface.querySelector('.sl-maskbar').hidden, false);
  press(surface, 'Delete'); flush();
  assert.deepEqual(state.masks, []);
});

test('fast wheel then delete before a paint frame, and keypresses during pointer drags, cannot remove a mask', t => {
  const {api, surface, update, state, flush, send} = setup(t, 'hand');
  const mask = Object.freeze({id: 'p', x: 30, y: 95, w: 88, h: 72});
  update({masks: [mask], selectedId: mask.id}); flush();
  const wheel = dy => surface.emit('wheel', {deltaMode: 0, deltaX: 0, deltaY: dy, clientX: 120, clientY: 265});
  wheel(104); flush();
  assert.equal(state.selectedId, mask.id);
  wheel(267);
  press(surface, 'Backspace');
  assert.deepEqual(state.masks, [mask]);
  assert.equal(state.selectedId, null);
  api.focusMask(mask.id); flush();
  send('down', 216, 316); send('move', 222, 246);
  // A page-level shortcut might otherwise delete the selection mid-pan.
  assert.equal(press(surface, 'Delete'), true);
  send('up', 222, 246); flush();
  assert.deepEqual(state.masks, [mask]);
});

test('zoom controls keep the selected corner in view when returning from overview', t => {
  const {api, surface, update, state, flush} = setup(t, 'hand');
  const bottom = {id: 'n', x: 385, y: 1664, w: 25, h: 35};
  update({masks: [bottom]});
  api.focusMask(bottom.id); flush();
  for (const key of ['2', '1', '2', '0', '+', '+', '+', '+']) {
    press(surface, key); flush();
    assert.equal(state.selectedId, bottom.id);
    assert.equal(surface.querySelector('.sl-maskbar').hidden, false);
  }
});

function readLayer(node) {
  const [, x, y] = node.style.transform.match(/translate\(([^p]+)px,([^p]+)px\)/);
  return {x:Number(x), y:Number(y), w:parseFloat(node.style.width) || node.offsetWidth,
    h:parseFloat(node.style.height) || node.offsetHeight};
}

test('on a 629 × 211 landscape canvas, review controls do not eat either lower handle', t => {
  const {api, surface, update, state, mat, flush} = setup(t, 'hand');
  mat.clientWidth = 629; mat.clientHeight = 211;
  const bar = surface.querySelector('.sl-maskbar'), zoom = surface.querySelector('.sl-zoombar');
  bar.offsetWidth = 336; bar.offsetHeight = 44; zoom.offsetWidth = 217; zoom.offsetHeight = 44;
  update({layout: {width: 780, height: 3252}, masks: [
    {id: 'left', x: 26, y: 282, w: 88, h: 88},
    {id: 'right', x: 662, y: 460, w: 88, h: 88},
  ]});
  api.zoomTo(52 / 88);
  let home;
  for (const id of ['right', 'left','right']) {
    api.focusMask(id); flush();
    assert.equal(state.selectedId, id);
    const mask = readLayer(surface.querySelector('.sl-select')), tools = readLayer(bar);
    assert.equal(tools.w, 336);
    assert.ok(mask.x + mask.w + 10 <= tools.x || mask.x >= tools.x + tools.w + 10 ||
      mask.y + mask.h + 10 <= tools.y || mask.y >= tools.y + tools.h + 10,
      'Review toolbar interferes with a selected avatar handle: ' + JSON.stringify({mask, tools}));
    if (home) assert.deepEqual(tools, home);
    home = tools;
  }
});

test('rotating while editing at actual size keeps a visible corner mask accessible', t => {
  const {api, surface, update, state, mat, flush} = setup(t, 'hand');
  mat.clientWidth = 390; mat.clientHeight = 682;
  update({layout: {width: 780, height: 3252}}); api.fit('actual'); flush();
  update({masks: [{id:'edit', x: 314, y: 512, w: 74, h: 56}], selectedId:'edit'}); flush();
  const current = surface.querySelector('.sl-select');
  assert.equal(current.hidden, false);
  mat.clientWidth = 629; mat.clientHeight = 211;
  window.emit('resize'); flush();
  assert.equal(state.selectedId, 'edit');
  assert.equal(current.hidden, false);
  const r = readLayer(current);
  assert.ok(r.y >= 8 && r.y + r.h <= 145);
  assert.equal(r.h, 56);
});

test('Touch: a finger on the adjacent mask wins over an invisible 18px resize halo', t => {
  const {send, update, state, flush} = setup(t, 'hand');
  const a = {id: 'A', x: 50, y: 150, w: 44, h: 20}, b = {id: 'B', x: 52, y: 178, w: 44, h: 22};
  update({masks: [a,b], selectedId: a.id}); flush();
  // World (55,182) lies inside B, 13 px from A's bottom-left grip.
  send('down', 69, 198, 7, 'touch'); send('up', 69, 198, 7, 'touch'); flush();
  assert.equal(state.selectedId, b.id);
  assert.deepEqual(state.masks, [a,b]);
  // Dragging a visible grip remains a resize.
  send('down', 66, 194, 8, 'touch'); send('up', 56, 183, 8, 'touch'); flush();
  assert.deepEqual(state.masks[0], a);
  assert.deepEqual(state.masks[1], {id: 'B', x: 42, y: 167, w: 54, h: 33});
});

test('Touch: short-window loupe uses the masked stage, stays clear of the finger, and disappears on pinch', t => {
  const {send, mat, surface, update, state, flush} = setup(t, 'mask');
  mat.clientWidth = 629; mat.clientHeight = 211;
  update({layout: {width: 780, height: 3252}}); flush();
  const loupe = surface.querySelector('.sl-loupe'), canvas = surface.querySelector('.sl-view');
  const reads = [];
  loupe.context.drawImage = img => reads.push(img);
  send('down', 224, 68, 21, 'touch'); send('move', 275, 107, 21, 'touch'); flush();
  assert.equal(loupe.hidden, false);
  assert.deepEqual(reads, [canvas]);
  const lens = readLayer(loupe);
  assert.ok(lens.x + 96 <= 275 - 48 || lens.x >= 275 + 48);
  assert.ok(lens.y >= 0 && lens.y + 96 <= mat.clientHeight);
  send('down', 410, 107, 22, 'touch'); flush();
  assert.equal(loupe.hidden, true);
  send('up', 410, 107, 22, 'touch'); send('up', 275, 107, 21, 'touch'); flush();
  assert.equal(state.masks.length, 0);
});

test('Review: all sixteen sample avatars are fully reviewable across seven different viewports', async t => {
  // Anonymous rectangles measured on the synthetic 3-screen group chat.
  const truth = {"width":780,"targetHeight":3252,"faces":[{"x":28,"y":270,"w":80,"h":80},{"x":672,"y":428,"w":80,"h":80},{"x":672,"y":548,"w":80,"h":80},{"x":28,"y":896,"w":80,"h":80},{"x":28,"y":1054,"w":80,"h":80},{"x":672,"y":1212,"w":80,"h":80},{"x":28,"y":1332,"w":80,"h":80},{"x":672,"y":1490,"w":80,"h":80},{"x":672,"y":1868,"w":80,"h":80},{"x":28,"y":1988,"w":80,"h":80},{"x":672,"y":2146,"w":80,"h":80},{"x":28,"y":2266,"w":80,"h":80},{"x":28,"y":2502,"w":80,"h":80},{"x":28,"y":2660,"w":80,"h":80},{"x":672,"y":2818,"w":80,"h":80},{"x":28,"y":2938,"w":80,"h":80}]};
  const {api, surface, update, state, mat, flush} = setup(t, 'hand');
  const bar = surface.querySelector('.sl-maskbar'), zoom = surface.querySelector('.sl-zoombar');
  const visible = surface.querySelector('.sl-select'), canvas = surface.querySelector('.sl-view');
  const masks = truth.faces.map(({x,y,w,h}, i) => ({id: String(i+1), x: x-4, y: y-4, w: w+8, h: h+8}));
  assert.equal(masks.length, 16);
  const drawn = [];
  canvas.context.fillRect = (...rect) => drawn.push(rect);
  const sizes = [[320,406],[350,578],[390,682],[629,211],[553,845],[839,810],[1328,954]];
  for (const [w,h] of sizes) {
    mat.clientWidth = w; mat.clientHeight = h;
    bar.offsetWidth = w < 480 ? 274 : 336; bar.offsetHeight = w < 480 ? 50 : 44;
    zoom.offsetWidth = w < 340 ? 241 : w < 480 ? 295 : h < 320 ? 217 : 283;
    zoom.offsetHeight = w < 480 ? 50 : 44;
    update({layout: {width: truth.width, height: truth.targetHeight}, masks, selectedId: null});
    api.fit('all'); flush();
    for (const mask of masks) {
      drawn.length = 0;
      press(surface, ']'); flush();
      const context = w+'×'+h+', mask '+mask.id;
      assert.equal(state.selectedId, mask.id, context);
      assert.equal(visible.hidden, false, context);
      assert.equal(bar.hidden, false, context);
      const box = readLayer(visible), toolbar = readLayer(bar);
      assert.ok(box.x >= 6 && box.y >= 6 && box.x+box.w <= w-6 && box.y+box.h <= h-6, context);
      assert.ok(toolbar.x >= 0 && toolbar.y >= 0 &&
        toolbar.x+toolbar.w <= w && toolbar.y+toolbar.h <= h, context);
      assert.ok(box.x+box.w+10 <= toolbar.x || box.x >= toolbar.x+toolbar.w+10 ||
        box.y+box.h+10 <= toolbar.y || box.y >= toolbar.y+toolbar.h+10,
        context + ': ' + JSON.stringify({box,toolbar}));
      assert.ok(drawn.some(([x,y,mw,mh])=>x===mask.x&&y===mask.y&&mw===mask.w&&mh===mask.h),context);
    }
  }
});

test('stage and core keep alias strokes above a fully opaque base on move, resize and colour edit', t => {
  const {surface,update,send,state,flush}=setup(t,'hand',true);
  const ctx=surface.querySelector('.sl-view').context;
  const painted=[];
  ctx.drawImage=(canvas,x,y)=>painted.push(['stamp',canvas,x,y]);
  ctx.fillRect=(...parts)=>painted.push(['base',ctx.fillStyle,...parts]);
  const original=Object.freeze({id:'1',x:40,y:100,w:80,h:80,color:'#334dae',alias:'A'});
  update({masks:[original],selectedId:'1'});flush();
  const stamp=painted.at(-1)[1];
  assert.deepEqual(painted.at(-2),['base','#334dae',40,100,80,80]);
  assert.deepEqual(painted.at(-1),['stamp',stamp,40,100]);
  send('down',94,156);send('move',135,169);flush();
  assert.deepEqual(painted.at(-2),['base','#334dae',81,113,80,80]);
  assert.deepEqual(painted.at(-1),['stamp',stamp,81,113]);
  send('up',135,169);flush();
  assert.deepEqual(state.masks[0],{...original,x:81,y:113});
  press(surface,'ArrowRight',{altKey:true});flush();
  const resized=painted.at(-1)[1];
  assert.notEqual(resized,stamp);
  assert.deepEqual(painted.at(-2),['base','#334dae',81,113,81,80]);
  assert.deepEqual(painted.at(-1),['stamp',resized,81,113]);
  update({masks:[{...state.masks[0],color:'#ffffff'}]});flush();
  const dark=painted.at(-1)[1];
  assert.notEqual(dark,resized);
  assert.equal(dark.context.strokeStyle,'#111315');
  assert.deepEqual(painted.at(-2),['base','#ffffff',81,113,81,80]);
  assert.equal(state.masks[0].alias,original.alias);
});

test('losing the viewport mid-drag never commits a move the user could not see', t => {
  const {surface,update,send,state,flush}=setup(t,'hand',true);
  const canvas=surface.querySelector('.sl-view');
  const mask={id:'1',x:40,y:100,w:80,h:80,color:'#334dae',alias:'A'};
  update({masks:[mask],selectedId:'1'});flush();
  send('down',94,156);send('move',123,183);flush();
  canvas.context.isContextLost=()=>true;
  canvas.emit('contextlost');
  send('up',185,240);
  assert.deepEqual(state.masks,[mask]);
  press(surface,'Delete');
  assert.deepEqual(state.masks,[mask]);
  assert.throws(flush,/画布暂时不可用/);
  canvas.context.isContextLost=()=>false;
  canvas.emit('contextrestored');flush();
  assert.equal(surface.querySelector('.sl-failure').hidden,true);
  press(surface,'ArrowRight');flush();
  assert.deepEqual(state.masks,[{...mask,x:41}]);
});

test('an exception while composing a draft aborts the gesture, but retains prior covers', t => {
  const {surface,update,send,state,flush}=setup(t,'mask',true);
  const canvas=surface.querySelector('.sl-view');
  const mask={id:'1',x:40,y:100,w:80,h:80};
  update({masks:[mask]});flush();
  send('down',200,300);send('move',272,326);
  canvas.context.fillRect=()=>{throw new Error('No drawing memory')};
  assert.throws(flush,/No drawing memory/);
  assert.equal(surface.querySelector('.sl-failure').hidden,false);
  send('up',280,329);
  assert.deepEqual(state.masks,[mask]);
  canvas.context.fillRect=()=>{};
  canvas.emit('contextrestored');flush();
  assert.equal(surface.querySelector('.sl-failure').hidden,true);
  assert.deepEqual(state.masks,[mask]);
});

test('Enter only starts a keyboard box on the focused, idle canvas in mask or match mode',t=>{
  const {surface,update,state,flush}=setup(t,'hand');
  const enterOn=target=>{
    const e=Object.assign(new Event('keydown',{cancelable:true}),{key:'Enter'});
    Object.defineProperty(e,'target',{value:target});
    surface.dispatchEvent(e);
    return e.defaultPrevented;
  };
  assert.equal(press(surface,'Enter'),false);
  update({tool:'mask',busy:true});flush();
  assert.equal(press(surface,'Enter'),false);
  update({busy:false});flush();
  assert.equal(enterOn(surface.querySelector('.sl-scroll')),false);
  assert.equal(enterOn(surface.querySelector('op:next-mask')),false);
  for(const modifiers of [{altKey:true},{metaKey:true},{ctrlKey:true},{isComposing:true}]){
    assert.equal(press(surface,'Enter',modifiers),false);
  }
  assert.equal(press(surface,'Enter'),true);flush();
  assert.equal(surface.querySelector('.sl-key-guide').hidden,false);
  assert.equal(surface.querySelector('.sl-select').hidden,false);
  assert.equal(state.masks.length,0);
  press(surface,'Enter',{repeat:true});flush();
  assert.equal(state.masks.length,0);
  press(surface,'Enter');flush();
  assert.equal(state.masks.length,1);
  assert.equal(surface.querySelector('.sl-key-guide').hidden,true);
  press(surface,'Enter',{repeat:true});flush();
  assert.equal(surface.querySelector('.sl-key-guide').hidden,true);
});

test('a pending keyboard box never looks like a saved cover or modifies a selected alias',t=>{
  const {surface,update,state,calls,flush}=setup(t,'mask',true);
  const original=Object.freeze({id:'old',x:28,y:83,w:80,h:80,color:'#334dae',alias:'A'});
  const drawn=[];
  surface.querySelector('.sl-view').context.fillRect=(...rect)=>drawn.push(rect);
  update({masks:[original],selectedId:'old'});flush();
  drawn.length=0;
  press(surface,'Enter');flush();
  assert.deepEqual(drawn,[[28,83,80,80]],'Draft should be an outline until Enter');
  const box=surface.querySelector('.sl-select');
  const before=readLayer(box);
  assert.ok(before.w>0&&before.h>0);
  press(surface,'ArrowRight',{shiftKey:true});press(surface,'ArrowUp');
  press(surface,'ArrowRight',{altKey:true});press(surface,'ArrowDown',{altKey:true,shiftKey:true});
  flush();
  const adjusted={x:before.x+10,y:before.y-1,w:before.w+1,h:before.h+10};
  assert.deepEqual(readLayer(box),adjusted);
  assert.deepEqual(state.masks,[original]);
  assert.equal(state.selectedId,'old');
  assert.match(surface.querySelector('[role=status]').textContent,/草稿/);
  assert.equal(press(surface,'Delete'),true);
  assert.deepEqual(state.masks,[original]);
  press(surface,'Enter');flush();
  assert.equal(calls.filter(c=>c[0]==='change').length,0);
  assert.deepEqual(calls.filter(c=>c[0]==='create'),[
    ['create',{x:adjusted.x-14,y:adjusted.y-16,w:adjusted.w,h:adjusted.h},'mask']]);
  assert.equal(state.masks[0],original);
  assert.equal(state.masks.length,2);
});

test('Escape, focus leaving the canvas, undo, changing tool and a new pointer never commit a keyboard draft',t=>{
  const {mat,surface,update,send,state,flush,calls}=setup(t,'mask');
  for(const cancel of [()=>press(surface,'Escape'),()=>mat.emit('blur'),
    ()=>press(surface,'z',{ctrlKey:true}),()=>update({tool:'hand'}),()=>send('down',48,100)]){
    update({tool:'mask'});flush();
    press(surface,'Enter');flush();
    assert.equal(surface.querySelector('.sl-key-guide').hidden,false);
    cancel();flush();
    assert.equal(surface.querySelector('.sl-key-guide').hidden,true);
    assert.equal(state.masks.length,0);
  }
  send('up',90,137);flush();
  assert.deepEqual(calls.filter(c=>c[0]==='create'),[['create',{x:34,y:84,w:42,h:37},'mask']]);
});

test('match boxes work from overview, auto-scroll at edges, and clamp to source pixels',t=>{
  const {api,surface,state,calls,flush}=setup(t,'match');
  api.fit('all');flush();
  press(surface,'Enter');flush();
  const rect=readLayer(surface.querySelector('.sl-select'));
  assert.equal(rect.w,rect.h);
  assert.ok(rect.w>=32);
  for(let n=0;n<210;n++)press(surface,'ArrowDown',{shiftKey:true});
  for(let n=0;n<50;n++)press(surface,'ArrowLeft',{shiftKey:true});
  flush();
  const moved=readLayer(surface.querySelector('.sl-select'));
  assert.ok(moved.y>=16&&moved.y+moved.h<=652);
  assert.equal(moved.x,14);
  assert.equal(state.masks.length,0);
  press(surface,'Enter');flush();
  assert.deepEqual(calls.filter(c=>c[0]==='create'),[
    ['create',{x:0,y:1800-rect.h,w:rect.w,h:rect.h},'match']]);
});

test('if the magnifier alone fails, the main touch edit remains usable',t=>{
  const {surface,send,state,flush}=setup(t,'mask');
  const lens=surface.querySelector('.sl-loupe');
  lens.context.drawImage=()=>{throw Error('Lens allocation failed')};
  send('down',64,116,4,'touch');send('move',116,186,4,'touch');
  assert.doesNotThrow(flush);
  assert.equal(lens.hidden,true);
  assert.equal(surface.querySelector('.sl-failure').hidden,true);
  send('up',116,186,4,'touch');flush();
  assert.deepEqual(state.masks,[{x:50,y:100,w:52,h:70,id:'1'}]);
});

test('nonvisual review announces the alias, cancellation, and actual commit rather than a draft',t=>{
  const {surface,update,flush}=setup(t,'mask',true);
  const live=surface.querySelector('[role=status]');
  update({masks:[{id:'A',alias:'BZ',x:30,y:150,w:88,h:88}]});flush();
  press(surface,']');flush();
  assert.match(live.textContent,/代号 BZ/);
  press(surface,'Enter');flush();
  assert.match(live.textContent,/草稿/);
  press(surface,'Escape');flush();
  assert.match(live.textContent,/取消.*草稿/);
  press(surface,'Enter');flush();
  press(surface,'Enter');flush();
  assert.match(live.textContent,/已添加.*共 2 处/);
});

test('keyboard box positions remain valid on tiny crops, panoramic frames and a 393216px overview',t=>{
  const {api,surface,update,mat,flush,state}=setup(t,'mask');
  let i=0;
  for(const [w,h] of [[320,406],[629,211],[1440,900]]){
    mat.clientWidth=w;mat.clientHeight=h;
    for(const [width,height] of [[1,1],[4096,1],[5,16384],[780,3252],[154,393216]]){
      for(const tool of ['mask','match']){
        update({layout:{width,height},masks:[],tool,documentId:++i,selectedId:null});
        api.fit('all');flush();
        press(surface,'Enter');flush();
        const box=surface.querySelector('.sl-select'),r=readLayer(box);
        const label=JSON.stringify({w,h,width,height,tool,r});
        assert.equal(box.hidden,false,label);
        assert.ok(r.w>0&&r.h>0&&r.x>=-1e-6&&r.y>=-1e-6&&r.x+r.w<=w+1e-6&&r.y+r.h<=h+1e-6,label);
        for(const key of ['ArrowLeft','ArrowDown','ArrowRight','ArrowUp']){
          press(surface,key,{shiftKey:true});press(surface,key,{shiftKey:true,altKey:true});flush();
        }
        press(surface,'Enter');flush();
        assert.equal(state.masks.length,1,label);
        const m=state.masks[0];
        assert.ok([m.x,m.y,m.w,m.h].every(Number.isInteger),label);
        assert.ok(m.x>=0&&m.y>=0&&m.w>0&&m.h>0&&m.x+m.w<=width&&m.y+m.h<=height,label);
      }
    }
  }
  assert.equal(i,30);
});

test('a wrapped keyboard hint never covers the active edge on a 320px screen',t=>{
  const {surface,mat,update,flush}=setup(t,'match');
  mat.clientWidth=320;mat.clientHeight=406;
  const guide=surface.querySelector('.sl-key-guide');
  guide.offsetHeight=75; // Actual 320px Chromium three-line wrap: 74.67 CSS px.
  update({layout:{width:780,height:3252}});flush();
  press(surface,'Enter');flush();
  assert.equal(guide.dataset.side,'bottom');
  const times=(n,key,altKey=false)=>{
    for(let i=0;i<n;i++)press(surface,key,{shiftKey:true,altKey});
    flush();
  };
  times(45,'ArrowDown');times(14,'ArrowRight',true);times(11,'ArrowDown',true);
  const box=readLayer(surface.querySelector('.sl-select'));
  assert.ok(box.y+box.h>mat.clientHeight-guide.offsetHeight-10);
  assert.ok(box.y>guide.offsetHeight+16);
  assert.equal(guide.dataset.side,'top');
  times(48,'ArrowUp');
  assert.equal(guide.dataset.side,'bottom');
  press(surface,'Escape');flush();
  assert.equal(guide.hidden,true);
});

test('the stage composites all visible masks before interpolation, including a small live edit',t=>{
  const {surface,send,flush,state,update,calls}=setup(t,'hand',true,true);
  const latest=()=>calls.filter(c=>c[0]==='scene').at(-1)?.[2];
  const m={id:'1',x:40,y:100,w:80,h:80,color:'#334dae',alias:'A'};
  const offscreen={...m,id:'bottom',y:1150};
  const canvas=surface.querySelector('.sl-view');
  const separate=[];
  canvas.context.fillRect=(...rect)=>separate.push(rect);
  update({masks:[m,offscreen],selectedId:'1'});flush();
  assert.deepEqual(latest(),[m]);
  send('down',94,156);send('move',125,180);flush();
  assert.deepEqual(latest(),[{...m,x:71,y:124}]);
  assert.deepEqual(state.masks[0],m);
  send('cancel',125,180);flush();
  assert.deepEqual(latest(),[m]);
  update({tool:'mask'});flush();
  send('down',236,305);send('move',302,382);flush();
  assert.deepEqual(latest().map(({x,y,w,h})=>[x,y,w,h]),[[40,100,80,80],[222,289,66,77]]);
  assert.equal(calls.filter(c=>c[0]==='paint').length,0);
  assert.equal(separate.length,0);
});

test('for a full 62MP logical overview only commit or geometry change rebuilds the viewport',t=>{
  const {surface,update,api,calls,send,state,flush}=setup(t,'mask',true,true);
  const count=()=>calls.filter(c=>c[0]==='scene').length;
  const mask={id:'1',x:1,y:18,w:72,h:72,color:'#334dae',alias:'A'};
  update({layout:{width:1080,height:57600},masks:[mask]});api.fit('all');flush();
  const base=count();
  assert.ok(base>0);
  update({showSeams:false,selectedId:'1'});flush();
  update({selectedId:null});flush();
  assert.equal(count(),base);
  send('down',218,100);
  for(let i=0;i<90;i++){send('move',224,120+i);flush()}
  assert.equal(count(),base);
  assert.equal(state.masks.length,1);
  assert.equal(surface.dataset.slOutline,'deferred');
  send('up',224,209);flush();
  assert.equal(state.masks.length,2);
  assert.equal(count(),base+1);
  assert.equal(surface.dataset.slOutline,undefined);
  update({masks:[{...mask,alias:'B'},state.masks[1]]});flush();
  update({masks:[{...mask,color:'#ffffff'},state.masks[1]]});flush();
  assert.equal(count(),base+3);
  const canvas=surface.querySelector('.sl-view');
  canvas.emit('contextrestored');flush();
  assert.equal(count(),base+4);
  update({layout:null});flush();
  assert.equal(canvas.width*canvas.height,1);
});

test('same-position source replacements, pan, zoom and device scale changes never reuse stale pixels',t=>{
  const {surface,update,api,calls,flush}=setup(t,'hand',true,true);
  const count=()=>calls.filter(c=>c[0]==='scene').length;
  const layout=id=>({width:416,height:1800,segments:[{y:0,top:0,bottom:0,h:1800,frame:{id,canvas:{}}}]});
  update({layout:layout('one')});flush();
  const before=count();
  update({layout:layout('one')});flush();
  update({layout:layout('two')});flush();
  surface.emit('wheel',{deltaMode:0,deltaX:0,deltaY:100,clientX:135,clientY:160});flush();
  api.zoomBy(1.25);flush();
  window.devicePixelRatio=2;window.emit('resize');flush();
  assert.equal(count(),before+5);
});

test('all seven annotation tools commit through the real pointer listeners and never enter privacy state',t=>{
  const {marksHost,kinds,send,flush,update,state,calls,surface}=setup(t,'mark',true,true);
  const cover={id:'mask',x:0,y:0,w:414,h:800,color:'#1b1c1d'};
  update({masks:[cover]});flush();
  assert.equal(marksHost.hidden,false);
  let i=0;
  for (const kind of Object.keys(kinds)) {
    kinds[kind].onclick();flush();
    const y=60+i*80;
    send('down',70,y,1,'touch');send('move',135,y+16,1,'touch');flush();
    assert.equal(state.marks.length,i);
    assert.equal(surface.querySelector('.sl-ink').hidden,false);
    send('up',160,y+32,1,'touch');flush();
    assert.equal(state.marks[++i-1].kind,kind);
    assert.equal(state.selectedMarkId,kind==='pen'?null:state.marks.at(-1).id);
    assert.equal(surface.querySelector('.sl-ink').hidden,true);
    assert.equal(surface.querySelector('.sl-maskbar').hidden,true);
    assert.equal(surface.querySelector('.sl-markbar').hidden,kind==='pen');
    assert.deepEqual(state.masks,[cover]);
  }
  assert.deepEqual(sanitizeMarks(state.marks,state.layout),state.marks);
  assert.equal(calls.filter(c=>c[0]==='marks').length,7);
  assert.ok(!calls.some(c=>['change','select','create'].includes(c[0])));
  update({tool:'hand'});flush();
  assert.equal(marksHost.hidden,true);
  assert.equal(calls.filter(c=>c[0]==='scene').at(-1)[3].length,7);
});

test('an arrow tip can move without moving its tail, editing its blank corner still draws',t=>{
  const {send,flush,state,calls,surface}=setup(t,'mark',true,true);
  send('down',75,95);send('move',283,199);send('up',283,199);flush();
  const [a,b]=arrowEnds(state.marks[0]);
  assert.equal(surface.querySelector('.sl-select').children.length,2);
  send('down',283,199);send('move',125,311);send('up',125,311);flush();
  const [c,d]=arrowEnds(state.marks[0]);
  assert.ok(Math.abs(c.x-a.x)<1 && Math.abs(c.y-a.y)<1);
  assert.ok(Math.abs(d.x-111)<1 && Math.abs(d.y-295)<1);
  assert.notDeepEqual(d,b);
  send('down',57,260);send('move',226,238);send('up',226,238);flush();
  assert.equal(state.marks.length,2);
  assert.equal(calls.filter(c=>c[0]==='marks').length,3);
});

test('reordering a selected layer, changing its color or label, and changing an alias role invalidate the raster',t=>{
  const {update,flush,calls,state,kinds,send}=setup(t,'mark',true,true);
  kinds.step.onclick();send('down',90,90);send('up',90,90);flush();
  send('down',155,235);send('up',155,235);flush();
  const [a,b]=state.marks;
  const count=()=>calls.filter(c=>c[0]==='scene').length;
  const u=count();
  update({marks:[b,a]});flush();
  update({marks:[b,{...a,n:8}]});flush();
  update({marks:[b,{...a,color:'#049ad3'}]});flush();
  const cover={id:'m',x:28,y:65,w:84,h:84,color:'#1b1c1d',alias:'B',role:'pear'};
  update({masks:[cover]});flush();
  update({masks:[{...cover,role:'cat'}]});flush();
  assert.equal(count(),u+5);
});

test('Enter, arrows, Alt resize, layer navigation, escape and deletion respect mode and viewport',t=>{
  const {surface,flush,state,kinds}=setup(t,'mark',true,true);
  kinds.step.onclick();press(surface,'Enter');flush();
  assert.equal(state.marks[0].n,1);
  const first=state.marks[0];
  press(surface,'ArrowRight',{shiftKey:true});press(surface,'ArrowDown',{altKey:true});flush();
  assert.equal(state.marks[0].x,first.x+10);
  assert.equal(state.marks[0].h,first.h+1);
  press(surface,'Enter');flush();
  assert.equal(state.marks.at(-1).n,2);
  press(surface,'[');flush();
  assert.equal(state.selectedMarkId,first.id);
  press(surface,'Escape');flush();
  assert.equal(state.selectedMarkId,null);
  press(surface,']');press(surface,'End');flush();press(surface,'Delete');flush();
  assert.equal(state.marks.length,2);
  press(surface,']');flush();press(surface,'Backspace');flush();
  assert.equal(state.marks.length,1);
  assert.equal(state.masks.length,0);
});

test('a second touch, cancellation, tool change, blur and undo discard an uncommitted annotation',t=>{
  const {surface,send,state,update,flush,kinds}=setup(t,'mark',true,true);
  kinds.pen.onclick();
  const start=()=>{send('down',120,100,1,'touch');send('move',180,140,1,'touch');flush();};
  start();send('cancel',180,140,1,'touch');flush();
  start();send('down',265,100,2,'touch');send('move',287,80,2,'touch');flush();
  send('up',180,140,1,'touch');send('up',287,80,2,'touch');flush();
  start();window.emit('blur');send('up',180,140,1,'touch');flush();
  start();press(surface,'z',{ctrlKey:true});send('up',180,140,1,'touch');flush();
  start();update({tool:'mask'});send('up',180,140,1,'touch');flush();
  assert.equal(state.marks.length,0);assert.equal(state.masks.length,0);
  assert.equal(surface.querySelector('.sl-ink').hidden,true);
});

test('62MP overview ink previews use a viewport overlay without rebuilding the 62MP source each time',t=>{
  const {surface,api,kinds,send,flush,state,calls,update}=setup(t,'mark',true,true);
  const count=()=>calls.filter(c=>c[0]==='scene').length;
  update({layout:{width:1080,height:57600}});api.fit('all');flush();
  kinds.pen.onclick();flush();
  const before=count();
  send('down',219,112);
  for (let k=0;k<100;k++){send('move',222+Math.sin(k*.4)*4,116+k*2);flush();}
  assert.equal(count(),before);
  const overlay=surface.querySelector('.sl-ink');
  assert.ok(overlay.width*overlay.height<500000);
  send('up',222,320);flush();
  assert.equal(count(),before+1);assert.equal(state.marks.length,1);
  assert.equal(overlay.width*overlay.height,1);
  update({layout:null});flush();
  assert.equal(overlay.width*overlay.height,1);
});

test('deliberately drawing on a prior ring cannot steal the ring; crossing two pen strokes stays continuous',t=>{
  const {kinds,send,flush,state,surface}=setup(t,'mark',true,true);
  kinds.ring.onclick();
  send('down',65,100);send('move',315,230);send('up',315,230);flush();
  const first=state.marks[0];
  kinds.pen.onclick();
  send('down',190,225);send('move',254,302);send('up',254,302);flush();
  assert.deepEqual(state.marks.map(m=>m.kind),['ring','pen']);
  assert.equal(state.marks[0],first);
  assert.equal(state.selectedMarkId,null);
  assert.equal(surface.querySelector('.sl-markbar').hidden,true);
  send('down',220,261);send('move',330,245);send('up',330,245);flush();
  assert.deepEqual(state.marks.map(m=>m.kind),['ring','pen','pen']);
  send('down',240,285);send('up',240,285);flush();
  assert.equal(state.selectedMarkId,state.marks[1].id);
  assert.equal(surface.querySelector('.sl-markbar').hidden,false);
  kinds.step.onclick();send('down',240,285);send('up',240,285);flush();
  assert.deepEqual(state.marks.map(m=>m.kind),['ring','pen','pen','step']);
  assert.equal(state.marks[0],first);
});

test('a tap at the landscape bottom reveals the new note above the zoom dock without zooming',t=>{
  const {state,mat,surface,send,flush,kinds,update,calls}=setup(t,'mark',true,true);
  mat.clientWidth=630;mat.clientHeight=208;
  update({layout:{width:780,height:1688},documentId:'ticket'});flush();
  const before=calls.filter(c=>c[0]==='zoom').at(-1)[1];
  kinds.text.onclick();send('down',216,203);send('up',216,203);flush();
  const mark=state.marks[0];
  assert.equal(mark.kind,'text');
  const select=readLayer(surface.querySelector('.sl-select'));
  // The simulated .sl-mat height no longer includes any toolbar. Leave
  // the 12px bottom gutter free and the whole annotation in the image.
  assert.ok(select.y>=9 && select.y+select.h<=mat.clientHeight-12,JSON.stringify(select));
  // The paper's CSS shadow is clipped to a 28px overscan. Check the
  // original tapped world coordinate and true raster crop, not that proxy.
  assert.ok(Math.abs((203-12)/before-mark.y-mark.h/2)<1);
  assert.ok(calls.filter(c=>c[0]==='scene').at(-1)[1].y>0);
  assert.equal(calls.filter(c=>c[0]==='zoom').at(-1)[1],before);
});

test('align to a visible layer, hold Shift to override mid-drag, leave overlays out of the transaction',t=>{
  const {kinds,send,state,flush,surface,calls}=setup(t,'mark',true,true);
  kinds.step.onclick();
  send('down',104,154);send('up',104,154);flush();
  send('down',263,262);send('up',263,262);flush();
  const [a,b]=state.marks;
  const measure=surface.querySelector('.sl-measure');
  const where=()=>readLayer(surface.querySelector('.sl-select'));
  send('down',263,262);send('move',107,262);flush();
  assert.equal(measure.hidden,false);
  assert.match(measure.textContent,/Shift/);
  assert.equal(where().x,a.x+14);
  assert.equal(state.marks[1],b);
  press(surface,'Shift',{shiftKey:true});flush();
  assert.equal(measure.hidden,true);
  assert.equal(where().x,a.x+17);
  window.emit('keyup',{key:'Shift'});flush();
  assert.equal(where().x,a.x+14);
  send('up',107,262);flush();
  assert.equal(measure.hidden,true);
  assert.deepEqual(state.marks[1],{...b,x:a.x});
  assert.equal(calls.filter(c=>c[0]==='marks').length,3);
  assert.deepEqual(calls.filter(c=>c[0]==='scene').at(-1)[3],state.marks);
  press(surface,'ArrowRight');flush();
  assert.equal(state.marks[1].x,a.x+1);
  send('down',105,262);send('move',107,262);flush();
  press(surface,'Shift',{shiftKey:true});flush();
  send('up',107,262);flush();
  assert.equal(state.marks[1].x,a.x+3);
});
test('touch alignment can be canceled; redaction, new drawing and resizing never use magnets',t=>{
  const {kinds,send,flush,state,surface,update}=setup(t,'mark',true,true);
  kinds.ring.onclick();send('down',53,71);send('up',145,141);flush();
  kinds.ring.onclick();send('down',55,184);send('up',149,254);flush();
  const [a,b]=state.marks;
  assert.equal(b.x,a.x+2);
  send('down',149,254);send('move',146,258);send('up',146,258);flush();
  assert.equal(state.marks[1].x+state.marks[1].w,a.x+a.w+1);
  send('down',94,220,1,'touch');send('move',94,237,1,'touch');flush();
  const tip=surface.querySelector('.sl-measure');
  assert.equal(tip.textContent,'已对齐');
  send('cancel',94,237,1,'touch');flush();
  assert.equal(tip.hidden,true);
  assert.equal(state.marks[1].y,b.y);
  const mask={id:'cover',x:78,y:135,w:50,h:52,color:'#1b1c1d'};
  update({tool:'mask',masks:[mask],selectedId:mask.id,selectedMarkId:null});flush();
  send('down',112,171);send('move',75,171);send('up',75,171);flush();
  assert.equal(state.masks[0].x,a.x+2);
  assert.equal(state.masks[0].x,41);
});

test('an explicitly selected lower layer can be dragged out from under an identical upper layer',t=>{
  const {kinds,send,state,flush,update}=setup(t,'mark',true,true);
  for (const type of ['mouse','touch']) {
    kinds.step.onclick();send('down',125,175,1,type);send('up',125,175,1,type);flush();
    kinds.step.onclick();send('down',125,175,1,type);send('up',125,175,1,type);flush();
    const [lower,upper]=state.marks;
    assert.equal(lower.x,upper.x);assert.equal(lower.y,upper.y);
    update({selectedMarkId:lower.id});flush();
    send('down',125,175,1,type);send('move',280,175,1,type);send('up',280,175,1,type);flush();
    assert.equal(state.selectedMarkId,lower.id);
    assert.deepEqual(state.marks,[{...lower,x:lower.x+155},upper]);
    update({marks:[lower,upper],selectedMarkId:null});flush();
    send('down',125,175,1,type);send('up',125,175,1,type);flush();
    assert.equal(state.selectedMarkId,upper.id);
    update({marks:[],selectedMarkId:null});flush();
  }
});

test('reader camera: advances CSS distance, stops on gesture, end, disposal; edits are not solicited',t=>{
  let view;
  const {api,send,calls,flush,update,mat}=setup(t,'hand',false,true,{readOnly:true,onView:r=>{view=r}});
  api.readFit();flush();
  assert.equal(mat.getAttribute('aria-label'),'成片阅读画布');
  const first=api.view();
  assert.equal(first.progress,0);assert.equal(first.end,false);
  assert.equal(api.advance(17),true);flush();
  assert.equal(view.center,first.center+17);
  send('down',120,345);assert.equal(api.advance(17),false);
  send('up',120,345);flush();
  api.scrollTo(1800,1);assert.equal(api.view().end,true);
  assert.equal(api.advance(34),false);
  assert.equal(calls.some(c=>['change','create','marks','selectMark'].includes(c[0])),false);
  update({layout:{width:416,height:300}});api.readFit();flush();
  assert.equal(api.view().canScroll,false);
  assert.equal(api.advance(0),false);assert.equal(api.advance(Infinity),false);
  api.destroy();assert.equal(api.view(),null);assert.equal(api.advance(3),false);
});

test('reader: overlapping opens, stale async snapshots, cancel and editor auto-scroll all stop safely',async t=>{
  let resolve,attempts=0,modals=0;
  const {api,update,flush}=setup(t,'hand',false,true,{
    ui:{dialog(){modals++;throw Error('unexpected dialog')}},
    readerSnapshot(){attempts++;return new Promise(r=>{resolve=r})}
  });
  const opening=api.read();
  await api.read();
  assert.equal(attempts,1);assert.equal(api.advance(10),false);
  update({documentId:2});flush();
  resolve({layout:{width:780,height:3252},paint(){}});
  await opening;
  assert.equal(modals,0);
  const cancel=api.read();resolve(null);await cancel;assert.equal(modals,0);
  update({busy:true});flush();await api.read();assert.equal(attempts,2);
});

test('adjacent mark toolbar avoids the other annotation without moving the selected item',t=>{
  const {api,surface,update,flush}=setup(t,'mark',false,true);
  const pair=[{id:'h',kind:'stamp',stamp:'heart',weight:2,unit:2,color:'#df5431',x:129,y:150,w:92,h:88},
    {id:'a',kind:'arrow',points:[0,0,1000,1000],weight:2,unit:2,color:'#df5431',x:126,y:252,w:112,h:90}];
  update({marks:pair,selectedMarkId:'a'});api.fit('actual');flush();
  const bar=surface.querySelector('.sl-markbar');
  assert.equal(bar.hidden,false);
  const y=parseFloat(bar.style.transform.split(',')[1]);
  assert.ok(y>=16+252+90,bar.style.transform);
});


test('review return resets horizontal zoom, old selection and hand tool without creating or moving coverage',t=>{
  const {api,state,update,calls,surface,flush,mat}=setup(t,'hand',false,true);
  const cover={id:'fixture-a',x:34,y:710,w:89,h:88,color:'#1b1c1d'};
  update({masks:[cover],selectedId:cover.id});api.zoomTo(3.7);api.scrollTo(779,.5);flush();
  assert.ok(calls.filter(c=>c[0]==='scene').at(-1)[1].w<416);
  calls.length=0;
  api.returnToMask(1069);flush();
  assert.equal(api.view().center,1069);
  assert.equal(state.selectedId,null);
  assert.equal(state.tool,'mask');
  assert.deepEqual(state.masks,[cover]);
  const actual=calls.filter(c=>c[0]==='scene').at(-1)[1];
  assert.equal(actual.x,0);assert.equal(actual.w,416);
  assert.match(surface.querySelector('[role=status]').textContent,/1070/);
  assert.equal(mat.getAttribute('data-revisit'),'');
  assert.ok(!calls.some(([event])=>['create','change','marks'].includes(event)));
  api.returnToMask(99999);flush();assert.equal(api.view().end,true);
  api.returnToMask(-5);flush();assert.equal(api.view().progress,0);
  update({tool:'hand',busy:true});api.returnToMask(887);flush();
  assert.equal(state.tool,'hand');assert.equal(api.view().progress,0);
  update({busy:false});api.returnToMask(NaN);flush();assert.equal(state.tool,'hand');
});

test('review entry shares the reader lock and refuses stale pending snapshots or a discarded project',async t=>{
  let attempts=0,show=0,finish;
  const {api,flush,update}=setup(t,'hand',false,true,{
    ui:{dialog(){show++;throw Error('stale review must stay closed')}},
    readerSnapshot(){attempts++;return new Promise(resolve=>{finish=resolve;})}
  });
  const opening=api.review();
  await api.review();await api.read();
  assert.equal(attempts,1);
  update({layout:null,documentId:null});flush();
  finish({layout:{width:780,height:1495},paint(){}});
  await opening;assert.equal(show,0);
  api.returnToMask(400);assert.equal(api.view(),null);
  update({layout:{width:416,height:1800},documentId:'new'});flush();
  const cancel=api.review();finish(null);await cancel;
  assert.equal(show,0);assert.equal(attempts,2);
});

test('a read-only camera never turns into a redaction editor',t=>{
  const {api,state,calls,flush}=setup(t,'hand',false,true,{readOnly:true});
  const before=api.view();
  api.returnToMask(914);flush();
  assert.equal(state.tool,'hand');
  assert.deepEqual(api.view(),before);
  assert.ok(!calls.some(([kind])=>['create','change','marks','select','selectMark'].includes(kind)));
});

test('preview: double tap magnifies exactly once, then restores even an explicit whole-image fit',t=>{
  const {api,send,flush,calls}=setup(t,'hand',false,true,{readOnly:true});
  const double=(x=222,y=338,type='mouse')=>{
    for(let i=0;i<2;i++){send('down',x,y,i+1,type);send('up',x,y,i+1,type);flush();}
  };
  api.readFit();flush();
  const reading=api.view();
  double();assert.ok(api.view().scale>reading.scale);
  double();assert.equal(api.view().scale,reading.scale);assert.equal(api.view().mode,'reading');
  api.fit('all');flush();
  const all=api.view();assert.equal(all.canScroll,false);
  double(222,330,'touch');assert.ok(api.view().scale>all.scale);assert.ok(api.view().canScroll);
  double(222,330,'touch');assert.equal(api.view().mode,'all');assert.equal(api.view().canScroll,false);
  assert.ok(!calls.some(([k])=>['change','marks','create','delete'].includes(k)));
});

test('preview: pinch, movement and canceled taps never count as a second tap; editing stays literal',t=>{
  const {api,send,flush}=setup(t,'hand',false,true,{readOnly:true});
  const start=api.view().scale;
  send('down',145,300,2,'touch');send('up',145,300,2,'touch');
  send('down',145,300,2,'touch');send('move',145,266,2,'touch');send('up',145,266,2,'touch');
  send('down',145,300,2,'touch');send('up',145,300,2,'touch');
  send('down',145,300,2,'touch');send('cancel',145,300,2,'touch');
  send('down',145,300,2,'touch');send('up',145,300,2,'touch');flush();
  assert.equal(api.view().scale,start);
  send('down',145,300,2,'touch');send('down',249,302,4,'touch');
  send('up',249,302,4,'touch');send('up',145,300,2,'touch');
  send('down',145,300,2,'touch');send('up',145,300,2,'touch');flush();
  assert.equal(api.view().scale,start);
});
test('double taps on an editing canvas never trigger read zoom',t=>{
  const {api,send,flush,state}=setup(t,'hand',false,true);
  const initial=api.view();
  for(const type of ['touch','mouse'])for(let i=0;i<2;i++){
    send('down',145,300,1,type);send('up',145,300,1,type);flush();
  }
  assert.deepEqual(api.view(),initial);
  assert.equal(state.masks.length,0);
});
