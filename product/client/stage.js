/**
 * Scrollink editor. World coordinates are full-resolution stitched pixels;
 * view coordinates are CSS px measured from the stage. Only the visible
 * rectangle is rasterized, including when the document is millions of px tall.
 */
import {makeMark, hitsMark, addPoint, arrowEnds, adjustArrow, clearMarkCache} from './marks.js';
import {createMarkTools} from './mark-tools.js';
import {navigationMap,showAtlas} from './stage-atlas.js';
import {openReader} from './focus-view.js';
import {openShareReview} from './share-review.js';
import {clamp, distance, midpoint, contains, overlaps, changed, sameGeometry, box, adjust, handles, hitEdge, rasterSize, Camera, alignMark} from './stage-geometry.js';
import {makeUI, place, createSeamLayer} from './stage-surface.js';
import {createStagePainter} from './stage-painter.js';

export const stageMath = {Camera, box, adjust, handles, hitEdge, rasterSize, alignMark};

export function createStage(root, actions = {}) {
  const dom = makeUI(root,actions);
  const {mat, canvas, surface, scroll} = dom;
  let ctx = canvas.getContext('2d');
  const cam = new Camera();
  const controller = new AbortController();
  const listen = (target, event, fn, options) =>
    target.addEventListener(event, fn, {...options, signal: controller.signal});
  const controls = new Map([...surface.querySelectorAll('[data-sl-op]')].map(node => [node.dataset.slOp, node]));
  const contacts = new Map();
  const markers = createSeamLayer(dom, cam);
  const painter = createStagePainter(dom, cam, actions);
  const defaults = {layout: null, masks: [], marks: [], selectedMarkId: null, tool: 'hand', selectedId: null, showSeams: true, guides: []};
  let model = defaults, gesture = null, thumbDrag = null, draft = null;
  let space = false, destroyed = false, pendingReset = true;
  let paintFrame = 0, motionFrame = 0, edgeFrame = 0, zoomSent = null;
  let thumb = {len: 0, top: 0, travel: 0};
  let review = [], lastBar = null, pinnedBar = null;
  const active = () => !destroyed && model.layout && cam.doc && cam.w > 0 && cam.h > 0;
  const editableView = () => dom.failure.hidden && !canvas.hidden && ctx && !ctx.isContextLost?.();
  const seams = () => model.seams ?? model.layout?.seams ?? [];
  const marking = () => model.tool === 'mark';
  const selected = () => marking() ? model.marks.find(m => m.id === model.selectedMarkId)
    : model.selectedId == null ? null : model.masks.find(m => m.id === model.selectedId);
  const unselect = () => marking() ? actions.onSelectMark?.(null) : actions.onSelect?.(null);
  const panTool = () => model.tool === 'hand' || space || model.busy;
  const announce = message => { dom.live.textContent = message; };

  const tools = createMarkTools(actions.marksHost, {
    ui: actions.ui, announce, focusMark, reveal: revealMark,
    save: (list, id) => actions.onMarks?.(list, id),
    select: id => actions.onSelectMark?.(id),
    focus: () => mat.focus({preventScroll: true}),
  });

  function invalidate() {
    if (!destroyed && !paintFrame) paintFrame = requestAnimationFrame(render);
  }

  // Keyboard actions must never edit a redaction which has left the viewport.
  // Navigation is handled synchronously, even if the next paint is pending.
  function visibleSelection() {
    const m = selected();
    if (!m) return null;
    const r = cam.toView(m);
    return overlaps(r, {x: 0, y: 0, w: cam.w, h: cam.h}) ? r : null;
  }
  function navigated() {
    if (mat.hasAttribute?.('data-revisit')) mat.removeAttribute('data-revisit');
    if (!model.busy && selected() && !visibleSelection()) unselect();
    invalidate();
  }
  function zoomAnchor() {
    const r = visibleSelection();
    if (!r) return null;
    // Use the visible portion, not a potentially far-off centre of a tall mask.
    return {
      x: (Math.max(0, r.x) + Math.min(cam.w, r.x + r.w)) / 2,
      y: (Math.max(0, r.y) + Math.min(cam.h, r.y + r.h)) / 2,
    };
  }

  function zoomLabel(scale) {
    const n = scale * 100;
    if (n < .01) return '<0.01%';
    return Number(n.toFixed(n < 1 ? 2 : n < 10 ? 1 : 0)) + '%';
  }

  function render() {
    paintFrame = 0;
    if (!active()) return;
    try {
      ctx ||= canvas.getContext('2d');
      if (!ctx || ctx.isContextLost?.()) throw new Error('画布暂时不可用');
      painter.draw(ctx, model, draft, gesture);
      if (ctx.isContextLost?.()) throw new Error('画布暂时不可用');
      canvas.hidden = dom.lines.hidden = false;
      dom.failure.hidden = true;
    } catch (err) {
      // Never display a partially composed (potentially unmasked) screenshot.
      // Release the active pointer too: the next pointerup must not commit a
      // draft or move the person could no longer see. Do not spin on retries.
      if (gesture || thumbDrag || motionFrame) {
        cancel();
        cancelAnimationFrame(paintFrame);
        paintFrame = 0;
      }
      canvas.width = canvas.height = 1;
      painter.reset();
      ctx = null;
      for (const layer of [canvas, dom.ink, dom.markbar, dom.paper, dom.lines, dom.selection, dom.maskbar,
        dom.measure, dom.loupe, dom.zoombar, dom.keyGuide, scroll]) layer.hidden = true;
      const firstFailure = dom.failure.hidden;
      dom.failure.hidden = false;
      if (firstFailure) {
        if (actions.onError) actions.onError(err);
        else console.error('Scrollink canvas render failed', err);
      }
      return;
    }
    markers.draw(model, seams());
    drawBar();
    drawSelection();
    drawScroll();
    actions.onView?.(viewState());
    if (zoomSent !== cam.scale) {
      zoomSent = cam.scale;
      actions.onZoom?.(cam.scale);
    }
  }

  function drawSelection() {
    const m = selected();
    const r = draft || m;
    const moving = !!draft;
    dom.measure.hidden = dom.loupe.hidden = dom.keyGuide.hidden = dom.markbar.hidden = true;
    const view = r && cam.toView(r), screen = {x: 0, y: 0, w: cam.w, h: cam.h};
    if (!view || !overlaps(view, screen)) {
      dom.selection.hidden = dom.maskbar.hidden = true;
      lastBar = pinnedBar = null;
      // Also cover layout changes that didn't go through a navigation command.
      if (m && !gesture && !model.busy) unselect();
      return;
    }
    dom.maskbar.hidden = marking() || moving || !!model.busy || !!gesture;
    dom.selection.hidden = false;
    // A clipped border avoids giant DOM layers for unusually tall masks.
    const selection = dom.selection;
    const left = Math.max(-30, view.x), top = Math.max(-30, view.y);
    place(selection, left, top, Math.min(cam.w + 30, view.x + view.w) - left, Math.min(cam.h + 30, view.y + view.h) - top);
    const arrow = marking() && r.kind === 'arrow';
    selection.classList.toggle('sl-arrow', arrow);
    selection.classList.toggle('sl-inking', marking() && moving);
    const dots = moving || model.busy ? [] : arrow
      ? arrowEnds(r).map((p,i) => [i,cam.x+p.x*cam.scale,cam.y+p.y*cam.scale]) : handles(view);
    while (selection.children.length < dots.length) selection.append(document.createElement('i'));
    while (selection.children.length > dots.length) selection.lastElementChild.remove();
    dots.forEach(([, x, y], i) => place(selection.children[i], x - left, y - top));
    if (marking()) {
      if (moving && gesture?.aligned) {
        const tip=dom.measure;
        tip.textContent=gesture.touch?'已对齐':'已对齐 · 按住 Shift 暂停';
        tip.hidden=false;
        place(tip,Math.max(4,(cam.w-tip.offsetWidth)/2),gesture.last.y<cam.h/2?cam.h-tip.offsetHeight-12:12);
      }
      if (!moving && !model.busy && !gesture) {
        const title = {arrow:'反向',text:'改文字',stamp:'换贴纸',step:'改编号'}[r.kind];
        dom.editMark.hidden = !title;
        dom.editMark.textContent = title || '编辑';
        dom.frontMark.hidden = model.marks.at(-1)?.id === r.id;
        dom.markbar.hidden = false;
        lastBar = reviewPosition(view, dom.markbar.offsetWidth, dom.markbar.offsetHeight);
        place(dom.markbar, lastBar.x, lastBar.y);
      }
      return;
    }
    if (moving) {
      if (gesture.keyboard) {
        const title = cam.w < 360 ? '' : gesture.tool === 'match' ? '找相似' : '遮挡';
        dom.keyStatus.textContent = title + '草稿 · ' + r.w + ' × ' + r.h;
        dom.keyGuide.hidden = false;
        // A larger font or extra digits can turn the guide into three rows.
        // Prefer the free margin, otherwise protect the edge being adjusted.
        const clearance = dom.keyGuide.offsetHeight + (cam.w < 480 ? 13 : 17);
        const atBottom = cam.h - view.y - view.h < clearance;
        const preferTop = view.y >= clearance || gesture.edgeY !== 'top';
        dom.keyGuide.dataset.side = atBottom && preferTop ? 'top' : 'bottom';
        return;
      }
      const p = gesture.last;
      dom.measure.textContent = r.w + ' × ' + r.h;
      dom.measure.hidden = false;
      const above = p.y > 57 ? p.y - 47 : p.y + 22;
      place(dom.measure, clamp(p.x - 45, 8, Math.max(8, cam.w - 122)), clamp(above, 4, Math.max(4, cam.h - 32)));
      if (gesture.touch && gesture.kind !== 'move') {
        try { drawLoupe(p); }
        catch { dom.loupe.hidden = true; } // Optional magnifier; retain the main draft.
      }
      return;
    }
    if (model.busy || gesture) return;
    const ix = review.findIndex(item => item.id === m.id);
    dom.maskNav.hidden = review.length < 2 || ix < 0;
    if (!dom.maskNav.hidden) {
      dom.maskIndex.textContent = (ix + 1) + '/' + review.length;
      dom.maskIndex.setAttribute('aria-label', '第 ' + (ix + 1) + ' 处，共 ' + review.length + ' 处');
    }
    controls.get('match').hidden = !actions.onMatch;
    controls.get('delete').hidden = !actions.onDelete;
    dom.maskbar.hidden = dom.maskNav.hidden && !actions.onMatch && !actions.onDelete;
    if (dom.maskbar.hidden) return;
    lastBar = reviewPosition(view, dom.maskbar.offsetWidth, dom.maskbar.offsetHeight);
    place(dom.maskbar, lastBar.x, lastBar.y);
  }

  function reviewPosition(view, w, h) {
    const clear = (x, y) => x + w + 12 <= view.x || x >= view.x + view.w + 12 ||
      y + h + 12 <= view.y || y >= view.y + view.h + 12;
    // In a short landscape window the handles and the toolbar cannot both
    // fit in the space above the zoom controls. Share the bottom row instead.
    const dockY = cam.h - h - 11;
    if (cam.flat && w + dom.zoombar.offsetWidth + 38 <= cam.w && dockY >= 6 && clear(10, dockY)) {
      return {x: 10, y: dockY};
    }
    const centered = !marking() && !dom.maskNav.hidden && cam.w < 560;
    const targetX = centered ? cam.w / 2 : view.x + view.w / 2;
    const maxX = Math.max(6, cam.w - w - 6), maxY = Math.max(6, cam.b - h);
    const x = clamp(pinnedBar?.x ?? targetX - w / 2, 6, maxX);
    const y = clamp(pinnedBar?.y ?? (cam.center.y - 40 - h), 6, maxY);
    // Keep a thumb on the same button through successive reviews.
    if ((pinnedBar || centered) && clear(x, y)) return {x, y};
    const above = view.y - h - 13, below = view.y + view.h + 14;
    const sideY = clamp(view.y + (view.h - h) / 2, 6, maxY);
    if (marking() && model.marks.length>1) {
      // Prefer an adjacent free area. The contextual controls of one
      // annotation must not routinely hide the next one in the same story.
      const candidates=[];
      if (above >= 6) candidates.push({x,y:Math.min(above,maxY)});
      if (below <= maxY) candidates.push({x,y:below});
      if (view.x-w-14>=6) candidates.push({x:view.x-w-14,y:sideY});
      if (view.x+view.w+14<=maxX) candidates.push({x:view.x+view.w+14,y:sideY});
      let best=null,cost=Infinity;
      for (const p of candidates) {
        let score=0;
        for (const mark of model.marks) {
          if (mark.id===model.selectedMarkId) continue;
          const r=cam.toView(mark);
          const dx=Math.min(p.x+w+3,r.x+r.w)-Math.max(p.x-3,r.x);
          const dy=Math.min(p.y+h+3,r.y+r.h)-Math.max(p.y-3,r.y);
          if (dx>0&&dy>0) score+=dx*dy/Math.max(1,Math.min(w*h,r.w*r.h));
        }
        if (score===0) return p;
        if (score<cost) {best=p;cost=score;}
      }
      if (best) return best;
    }
    if (above >= 6) return {x, y: Math.min(above, maxY)};
    if (below <= maxY) return {x, y: below};
    if (view.x - w - 14 >= 6) return {x: view.x - w - 14, y: sideY};
    if (view.x + view.w + 14 <= maxX) return {x: view.x + view.w + 14, y: sideY};
    // Very large masks can fill the whole viewport at extreme zoom.
    return {x, y: view.y > cam.b - view.y - view.h ? 6 : maxY};
  }

  function drawLoupe(p) {
    const lens = dom.loupe, painter = lens.getContext('2d');
    if (!painter || cam.w < 112 || cam.h < 112) return;
    const w = canvas.width / cam.w, h = canvas.height / cam.h;
    let x = clamp(p.x - 48, 8, cam.w - 104);
    let y = p.y > 166 ? p.y - 160 : p.y + 64;
    if (y + 104 > cam.h || y < 8) {
      // In landscape there may not be room above or below the finger.
      x = p.x < cam.w / 2 ? p.x + 72 : p.x - 168;
      if (x < 8 || x + 104 > cam.w) return;
      y = clamp(p.y - 48, 8, cam.h - 104);
    }
    painter.clearRect(0, 0, 192, 192);
    // Read the composited view, never the underlying unredacted source.
    painter.imageSmoothingEnabled = false;
    painter.drawImage(canvas, (p.x - 20) * w, (p.y - 20) * h, 40 * w, 40 * h, 0, 0, 192, 192);
    painter.beginPath();
    painter.moveTo(76, 96); painter.lineTo(116, 96);
    painter.moveTo(96, 76); painter.lineTo(96, 116);
    painter.strokeStyle = '#fff'; painter.lineWidth = 5; painter.stroke();
    painter.strokeStyle = '#bf3521'; painter.lineWidth = 2; painter.stroke();
    place(lens, x, y);
    lens.hidden = false;
  }

  function drawBar() {
    dom.zoombar.hidden = false;
    controls.get('out').disabled = cam.scale <= cam.min + 1e-9;
    controls.get('in').disabled = cam.scale >= cam.max - 1e-9;
    const percent = controls.get('actual').firstElementChild;
    const text = zoomLabel(cam.scale);
    if (percent.textContent !== text) {
      percent.textContent = text;
      controls.get('actual').setAttribute('aria-label', '当前缩放 ' + text + '，恢复原始大小 (1)');
    }
    const full = Math.abs(cam.scale - cam.all) < 1e-8;
    controls.get('all').setAttribute('aria-pressed', String(full && cam.mode !== 'width'));
    controls.get('width').setAttribute('aria-pressed', String(Math.abs(cam.scale - cam.widthFit) < 1e-8 && (!full || cam.mode === 'width')));
  }

  function drawScroll() {
    scroll.hidden = cam.maxScroll <= .01 || cam.h < 115;
    if (scroll.hidden) return;
    const rail = cam.h - 24, thumbSize = Math.max(32, rail * cam.visibleHeight / (cam.doc.height * cam.scale));
    const travel = Math.max(0, rail - thumbSize);
    thumb = {len: thumbSize, top: travel * cam.scroll / cam.maxScroll, travel};
    place(scroll.firstElementChild, 0, thumb.top, null, thumb.len);
    scroll.setAttribute('aria-valuemax', Math.round(cam.maxScroll));
    scroll.setAttribute('aria-valuenow', Math.round(cam.scroll));
    scroll.setAttribute('aria-valuetext', Math.round(100 * cam.scroll / cam.maxScroll) + '%');
  }

  function stopMotion() {
    cancelAnimationFrame(motionFrame);
    motionFrame = 0;
  }
  function stopEdge() {
    cancelAnimationFrame(edgeFrame);
    edgeFrame = 0;
  }

  function finishGesture() {
    stopEdge();
    if (gesture?.keyboard) {
      dom.keyGuide.hidden = true;
      announce('');
    }
    gesture = null; draft = null;
    delete surface.dataset.slDrag;
    delete surface.dataset.slOutline;
    mat.style.cursor = '';
    invalidate();
  }

  function cancel() {
    const hadKeyBox = gesture?.keyboard;
    stopMotion();
    finishGesture();
    if (hadKeyBox) announce('已取消草稿');
    for (const id of contacts.keys()) {
      if (mat.hasPointerCapture(id)) mat.releasePointerCapture(id);
    }
    contacts.clear();
    if (thumbDrag) {
      if (scroll.hasPointerCapture(thumbDrag.id)) scroll.releasePointerCapture(thumbDrag.id);
      thumbDrag = null;
      scroll.classList.remove('sl-active');
    }
  }

  function coords(e) {
    const rect = mat.getBoundingClientRect();
    return {x: e.clientX - rect.left, y: e.clientY - rect.top};
  }

  function maskAt(world) {
    const current = selected();
    if (current && contains(current, world)) return current;
    for (let i = model.masks.length - 1; i >= 0; i--) {
      if (contains(model.masks[i], world)) return model.masks[i];
    }
    return null;
  }

  function markHit(world,screen,touch=false) {
    const current=selected();
    if (current?.kind==='arrow') {
      const ends=arrowEnds(current);
      let nearest=touch?16:9, edge='';
      const a=ends[0], b=ends[1], length=distance(a,b);
      if (length>0 && distance(world,midpoint(a,b))>length*.23) {
        for (let i=0;i<ends.length;i++) {
          const d=distance(ends[i],world)*cam.scale;
          if (d<nearest) {edge=i?'tip':'tail';nearest=d;}
        }
      }
      if (edge) return {mark:current,edge};
    }
    // A user can select a completely covered layer in the inspector. Let
    // them pull it out without reordering; only the actual path gets priority
    // (a blank corner of a selected arrow is still available for drawing).
    let target=current && hitsMark(current,world) ? current : null;
    // A visible stroke wins over the invisible touch padding of its neighbour.
    if (!target) for (const slop of [0,(touch?10:4)/Math.max(.1,cam.scale)]) {
      for (let i=model.marks.length-1;i>=0;i--) {
        const m=model.marks[i];
        if (hitsMark(m,world,slop)) {target=m;break;}
      }
      if (target) break;
    }
    if (current && current.kind!=='arrow') {
      const edge=hitEdge(cam.toView(current),screen,touch,target && current!==target);
      if (edge) return {edge,mark:current};
      if (!target && contains(current,world)) target=current;
    }
    return {mark:target,edge:''};
  }

  function beginMark(e,p,world,touch,forcePan) {
    const placing=tools.armed() && contains(cam.paper,p);
    const hit=forcePan || e.altKey || placing ? {} : markHit(world,p,touch);
    const freehand=!model.selectedMarkId && tools.current().kind==='pen' && contains(cam.paper,p);
    const {mark,edge}=freehand ? {} : hit;
    if (mark) {
      gesture={kind:edge?'resize':'move',edge,touch,start:p,last:p,origin:world,id:mark.id,mark};
      mat.style.cursor=edge ? (mark.kind==='arrow'?'crosshair':edge+'-resize') : 'move';
      if (model.selectedMarkId!==mark.id) actions.onSelectMark?.(mark.id);
    } else if (forcePan || !contains(cam.paper,p)) {
      beginPan(e.pointerId,p,touch,forcePan?undefined:null);
    } else {
      const options=tools.current();
      if (model.selectedMarkId!=null) actions.onSelectMark?.(null);
      gesture={kind:'draw',touch,start:p,last:p,origin:world,tool:'mark',options,samples:[world],
        selectOnTap:freehand?hit.mark?.id:null};
      mat.style.cursor='crosshair';
    }
    invalidate();
  }
  function markDraft(g,world) {
    if (g.kind==='draw') {
      if (g.options.kind==='pen') addPoint(g.samples,world,cam.scale);
      const next=makeMark(cam.doc,g.options,g.origin,world,g.samples);
      g.options.id=next.id;
      return next;
    }
    if (g.mark.kind==='arrow' && g.edge) return adjustArrow(g.mark,g.edge==='tip'?1:0,world,cam.doc);
    const rect={...g.mark,...adjust(g.mark,world.x-g.origin.x,world.y-g.origin.y,g.edge,cam.doc)};
    g.aligned=null;
    if (g.kind==='move' && !g.unsnapped) {
      const result=alignMark(rect,model.marks,cam);
      if (result.guideX!=null || result.guideY!=null) {
        g.aligned=result;
        rect.x=result.x;rect.y=result.y;
      }
    }
    return rect;
  }
  function changeMark(m) {
    if (model.marks.some(other=>other.id===m.id)) {
      actions.onMarks?.(model.marks.map(other=>other.id===m.id?m:other),m.id);
    }
  }

  function hover(e, p) {
    if (e.pointerType === 'touch') return;
    const m = selected();
    if (space || model.busy) { mat.style.cursor = 'grab'; return; }
    const world = cam.toWorld(p);
    if (marking()) {
      const {mark,edge}=e.altKey || tools.armed()?{}:markHit(world,p);
      mat.style.cursor=edge?(mark.kind==='arrow'?'crosshair':edge+'-resize'):
        mark?'move':contains(cam.paper,p)?'crosshair':'grab';
      return;
    }
    const target = !e.altKey && maskAt(world);
    const edge = m && !e.altKey && hitEdge(cam.toView(m), p, false, target && target !== m);
    if (edge) { mat.style.cursor = edge + '-resize'; return; }
    if (target) { mat.style.cursor = !panTool() || target === m ? 'move' : 'pointer'; return; }
    mat.style.cursor = panTool() || !contains(cam.paper, p) ? 'grab' : 'crosshair';
  }

  let lastReadTap = null, beforeMagnification = null;
  function beginPinch() {
    lastReadTap = beforeMagnification = null;
    finishGesture();
    const [a, b] = contacts.values();
    gesture = {kind: 'pinch', touch: true, distance: Math.max(4, distance(a, b)),
      anchor: cam.toWorld(midpoint(a, b)), scale: cam.scale};
    surface.dataset.slDrag = 'pan';
  }

  function beginPan(id, p, touch, tapId, fromPinch = false) {
    gesture = {id, kind: 'pan', touch, start: p, last: p, tapId, moved: fromPinch,
      stamp: performance.now(), vx: 0, vy: 0};
    mat.style.cursor = 'grabbing';
  }

  function pointerStart(e) {
    if (!active() || !editableView() || (e.button !== 0 && e.button !== 1) || e.target.closest('button') || thumbDrag) return;
    const touch = e.pointerType === 'touch';
    if (contacts.size && (!touch || !gesture?.touch)) return;
    e.preventDefault();
    if (gesture?.keyboard) cancel();
    stopMotion();
    mat.focus({preventScroll: true});
    const p = coords(e), world = cam.toWorld(p);
    pinnedBar = null;
    contacts.set(e.pointerId, p);
    mat.setPointerCapture(e.pointerId);
    if (contacts.size >= 2) { beginPinch(); return; }
    const forcePan = space || model.busy || e.button === 1;
    if (marking()) {beginMark(e,p,world,touch,forcePan);return;}
    const activeMask = selected();
    const direct = !forcePan && !e.altKey ? maskAt(world) : null;
    const edge = !forcePan && !e.altKey && activeMask
      ? hitEdge(cam.toView(activeMask), p, touch, direct && direct !== activeMask) : '';
    const hit = edge ? activeMask : direct;
    const movable = hit && (!panTool() || activeMask?.id === hit.id);
    if (movable) {
      gesture = {kind: edge ? 'resize' : 'move', edge, touch, start: p, last: p, origin: world, id: hit.id, mask: hit};
      mat.style.cursor = edge ? edge + '-resize' : 'move';
      if (activeMask?.id !== hit.id) actions.onSelect?.(hit.id);
    } else if (forcePan || panTool() || !contains(cam.paper, p)) {
      beginPan(e.pointerId, p, touch, forcePan ? undefined : hit?.id ?? null);
    } else {
      gesture = {kind: 'draw', touch, start: p, last: p, origin: world, tool: model.tool};
      mat.style.cursor = 'crosshair';
    }
    invalidate();
  }

  function makeDraft() {
    const g = gesture, world = cam.toWorld(g.last);
    draft = marking() ? markDraft(g,world)
      : g.kind === 'draw' ? box(g.origin, world, cam.doc)
      : adjust(g.mask, world.x - g.origin.x, world.y - g.origin.y, g.edge, cam.doc);
    invalidate();
  }

  function autoPan() {
    if (edgeFrame || !draft) return;
    let when = performance.now();
    const step = now => {
      edgeFrame = 0;
      if (!draft || !gesture?.last) return;
      const dt = clamp(now - when, 1, 35);
      when = now;
      const {x, y} = gesture.last;
      const velocity = (at, length) => {
        const band = Math.min(42, length * .15);
        if (at < band) return .72 * clamp((band - at) / band, 0, 1);
        if (at > length - band) return -.72 * clamp((at - length + band) / band, 0, 1);
        return 0;
      };
      if (cam.pan(velocity(x, cam.w) * dt, velocity(y, cam.h) * dt)) {
        makeDraft();
        edgeFrame = requestAnimationFrame(step);
      }
    };
    edgeFrame = requestAnimationFrame(step);
  }

  function pointerMove(e) {
    if (!active()) return;
    const p = coords(e);
    if (!contacts.has(e.pointerId) || !gesture) {
      if (!gesture) hover(e, p);
      return;
    }
    if (e.cancelable) e.preventDefault();
    contacts.set(e.pointerId, p);
    const g = gesture;
    if (g.kind === 'pinch') {
      const [a, b] = contacts.values();
      cam.zoom(g.scale * Math.max(4, distance(a, b)) / g.distance, midpoint(a, b), g.anchor);
      navigated();
      return;
    }
    if (!g.moved && distance(g.start, p) < (g.touch ? 4 : 2)) return;
    g.moved = true;
    surface.dataset.slDrag = g.kind;
    const prev = g.last;
    g.last = p;
    if (g.kind === 'pan') {
      const now = performance.now(), dt = clamp(now - g.stamp, 6, 90);
      const dx = p.x - prev.x, dy = p.y - prev.y;
      cam.pan(dx, dy);
      g.vx = .4 * g.vx + .6 * dx / dt; g.vy = .4 * g.vy + .6 * dy / dt;
      g.stamp = now;
      navigated();
    } else {
      if (g.kind==='move' && g.mark) g.unsnapped=!!e.shiftKey;
      if (g.options?.kind==='pen' && e.getCoalescedEvents) {
        for (const sample of e.getCoalescedEvents()) addPoint(g.samples,cam.toWorld(coords(sample)),cam.scale);
      }
      makeDraft(); autoPan();
    }
  }

  function kinetic(g) {
    if (!g.touch || performance.now() - g.stamp > 110 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let vx = clamp(g.vx, -2.7, 2.7), vy = clamp(g.vy, -2.7, 2.7);
    let last = performance.now();
    function step(now) {
      motionFrame = 0;
      if (gesture || Math.hypot(vx, vy) < .04) return;
      const dt = clamp(now - last, 1, 34);
      last = now;
      if (!cam.pan(vx * dt, vy * dt)) return;
      vx *= Math.exp(-dt / 145); vy *= Math.exp(-dt / 145);
      navigated();
      motionFrame = requestAnimationFrame(step);
    }
    motionFrame = requestAnimationFrame(step);
  }

  // Reader only: a second tap near the same point magnifies the chosen
  // detail, never a seam click, a pan, a cancelled pinch or an edit.
  function readTap(g) {
    const at=g.start, now=performance.now();
    const prior=lastReadTap;
    if (g.moved || g.tapId===undefined || !contains(cam.paper,at)) {lastReadTap=null;return;}
    if (!prior || prior.touch!==g.touch || now-prior.time>350 || distance(prior.at,at)>(g.touch?28:14)) {
      lastReadTap={at,time:now,touch:g.touch};
      return;
    }
    lastReadTap=null;
    if (beforeMagnification) {
      // Return to the precise preceding mode. In particular, double-click
      // a complete overview to read, double-click again to see the ends.
      const previous=beforeMagnification;
      beforeMagnification=null;
      cam.zoom(previous.mode==='free'?previous.scale:cam.preset(previous.mode),at);
      cam.mode=previous.mode;
    } else {
      const scale=cam.preset('reading');
      const target=cam.scale<scale*.85?scale:Math.min(cam.max,Math.max(1,cam.scale*1.8));
      if (target<=cam.scale)cam.fit('reading');
      else {
        beforeMagnification={mode:cam.mode,scale:cam.scale};
        cam.zoom(target,at);
      }
    }
    navigated();
  }
  function pointerEnd(e) {
    if (!contacts.has(e.pointerId)) return;
    if (e.type !== 'pointerup' || !editableView()) { lastReadTap=null;cancel(); return; }
    if (gesture && distance(contacts.get(e.pointerId), coords(e)) > .01) pointerMove(e);
    contacts.delete(e.pointerId);
    const g = gesture, rect = draft;
    finishGesture();
    if (!g || !active()) return;
    if (g.kind === 'pinch') {
      if (contacts.size >= 2) beginPinch();
      else if (contacts.size === 1) {
        const [[id, p]] = contacts;
        beginPan(id, p, true, undefined, true);
      }
      return;
    }
    if (g.kind === 'pan') {
      if (actions.readOnly) readTap(g);
      if (g.moved) kinetic(g);
      else if (g.tapId !== undefined && !model.busy) {
        if (marking()) { if (model.selectedMarkId!=null) actions.onSelectMark?.(null); }
        else if (g.tapId!==model.selectedId) actions.onSelect?.(g.tapId);
      }
    } else if (!model.busy && marking()) {
      if (g.kind==='draw') {
        if (!rect && g.selectOnTap) {actions.onSelectMark?.(g.selectOnTap);return;}
        const next=rect||makeMark(cam.doc,g.options,g.origin);
        const sized=!!rect && Math.abs(g.last.x-g.start.x)>next.unit*4*cam.scale &&
          Math.abs(g.last.y-g.start.y)>next.unit*2*cam.scale;
        tools.insert(next,sized);
      } else if (rect && (changed(rect,g.mark) || rect.points!==g.mark.points)) changeMark(rect);
    } else if (!model.busy) {
      if (rect && g.kind === 'draw') actions.onCreate?.(rect, g.tool);
      else if (rect && changed(rect, g.mask)) actions.onChange?.(g.id, rect);
      else if (!rect && g.kind === 'draw' && model.selectedId != null) actions.onSelect?.(null);
    }
  }

  function wheel(e) {
    if (!active() || !Number.isFinite(e.deltaY)) return;
    lastReadTap=null;
    pinnedBar = null;
    // Capture only the editor; browser zoom outside it remains native.
    const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? cam.visibleHeight : 1;
    if (e.cancelable) e.preventDefault();
    if (gesture || thumbDrag) return;
    stopMotion();
    if (e.ctrlKey || e.metaKey) {
      beforeMagnification=null;
      cam.zoom(cam.scale * Math.exp(clamp(-e.deltaY * step * .006, -.6, .6)), coords(e));
    } else {
      const horizontal = e.shiftKey && !e.deltaX;
      cam.pan(-(horizontal ? e.deltaY : e.deltaX) * step, horizontal ? 0 : -e.deltaY * step);
    }
    navigated();
  }

  function thumbMove(e) {
    if (!thumbDrag || thumbDrag.id !== e.pointerId || !thumb.travel) return;
    const p = e.clientY - scroll.getBoundingClientRect().top;
    cam.scrollTo(cam.maxScroll * clamp((p - thumbDrag.offset) / thumb.travel, 0, 1), 0);
    navigated();
  }

  function thumbStart(e) {
    if (gesture || !active() || e.button !== 0 || thumbDrag) return;
    e.preventDefault();
    stopMotion();
    scroll.focus({preventScroll: true});
    scroll.setPointerCapture(e.pointerId);
    const top = e.clientY - scroll.getBoundingClientRect().top;
    const offset = top >= thumb.top && top <= thumb.top + thumb.len ? top - thumb.top : thumb.len / 2;
    thumbDrag = {id: e.pointerId, offset};
    scroll.classList.add('sl-active');
    thumbMove(e);
  }
  function thumbEnd(e) {
    if (thumbDrag?.id === e.pointerId) { thumbDrag = null; scroll.classList.remove('sl-active'); }
  }

  function fit(mode = 'width') {
    if (!active()) return;
    lastReadTap=beforeMagnification=null;
    cancel();
    const anchor = zoomAnchor();
    if (anchor && (mode === 'width' || mode === 'actual')) {
      cam.zoom(cam.preset(mode), anchor);
      cam.mode = mode;
    } else cam.fit(mode);
    navigated();
  }
  function zoomTo(scale) {
    if (!active()) return;
    lastReadTap=beforeMagnification=null;
    cancel();
    cam.zoom(scale, zoomAnchor() ?? cam.center);
    navigated();
  }
  function zoomBy(factor) { zoomTo(cam.scale * factor); }
  function viewState() {
    if (!active()) return null;
    const center = clamp(cam.toWorld(cam.center).y, 0, cam.doc.height - 1);
    const rows = Math.min(cam.doc.height, cam.visibleHeight / cam.scale);
    const canScroll = cam.maxScroll > .01;
    const progress = canScroll ? clamp(cam.scroll / cam.maxScroll, 0, 1) : 1;
    const left=clamp(-cam.x/cam.scale,0,cam.doc.width);
    const right=clamp((cam.w-cam.x)/cam.scale,0,cam.doc.width);
    return {rows, center, progress, canScroll, left, right, scale:cam.scale, mode:cam.mode, end: !canScroll || cam.maxScroll - cam.scroll < .2};
  }
  function readFit() {
    if (!active() || !actions.readOnly) return;
    lastReadTap=beforeMagnification=null;
    cancel();
    cam.fit('reading');
    cam.scrollTo(0, 0);
    navigated();
  }
  function advance(pixels) {
    if (!actions.readOnly || !active() || !editableView() || model.busy || gesture || thumbDrag ||
        !Number.isFinite(pixels) || pixels <= 0) return false;
    stopMotion();
    if (!cam.pan(0, -pixels)) return false;
    navigated();
    return true;
  }
  let pendingReader = false;
  function canNavigate() {
    return active() && editableView() && !model.busy && !gesture && !thumbDrag && !pendingReader && actions.ui;
  }
  function atlas() {
    if (!canNavigate()) return;
    stopMotion();
    const map = actions.atlasMap || navigationMap({...model, seams:seams()});
    const id = model.documentId;
    const targetScale = cam.maxScroll>=1 && cam.scale>=cam.smart ? cam.scale : Math.min(cam.max, Math.max(cam.scale, cam.smart,
      Math.min(cam.widthFit, 1.2), cam.visibleHeight * 1.6 / cam.doc.height));
    const view = viewState();
    // A scrub must actually move even if the full picture was previously
    // visible. Preview the destination's true viewport, not a full-height lens.
    view.rows = Math.min(view.rows, cam.visibleHeight / targetScale);
    showAtlas({ui:actions.ui, map, view, onPick(row, item) {
      if (!canNavigate() || model.documentId!==id) return;
      if (!actions.readOnly && item?.type === 'marks') {
        if (!marking()) actions.onTool?.('mark');
        focusMark(item.id);
      } else if (!actions.readOnly && item?.type === 'masks') {
        if (marking()) actions.onTool?.('hand');
        focusMask(item.id);
      } else if (!actions.readOnly && item?.type === 'seams') {
        focusSeam(item.index);
      } else {
        // Land at the opening line if a range is taller than the viewport.
        if (cam.scale<targetScale && (cam.maxScroll<1 || cam.scale<cam.smart)) cam.zoom(targetScale);
        if (item && (item.type==='masks' || item.type==='marks')) {
          const p={x:item.x+item.w/2,y:row};
          const fit=Math.min(.85*cam.w/item.w,.72*cam.visibleHeight/item.h);
          cam.zoom(Math.min(fit,Math.max(cam.scale,cam.smart,Math.min(2,52/Math.max(item.w,item.h)))),cam.center,p);
          navigated();
        } else if (item?.type==='frames' && item.h>cam.visibleHeight/cam.scale) scrollTo(item.y,.06);
        else scrollTo(row, row<=0?0:row>=cam.doc.height-1?1:.5);
      }
      mat.focus({preventScroll:true});
    }});
  }
  function read() {return openOutput(false);}
  function beginReview() {return openOutput(true);}
  async function openOutput(reviewing) {
    if (!canNavigate() || !actions.readerSnapshot || actions.readOnly) return;
    stopMotion();
    pendingReader = true;
    const id = model.documentId, origin = cam.scroll < .5 ? null : viewState().center;
    try {
      // A changed source can trigger excerpt confirmation. Cancellation
      // is a stop, never permission to fall back to the original pixels.
      const snapshot = await actions.readerSnapshot();
      if (!snapshot || !active() || model.documentId!==id || model.busy) return;
      const returnTo=(row,mask=false)=>{
        if (!active() || model.documentId!==id || model.busy || !Number.isFinite(row)) return;
        if (mask) return returnToMask(row);
        scrollTo(row,.5);
        mat.focus({preventScroll:true});
      };
      if(reviewing)return openShareReview({
        ui:actions.ui,snapshot,returnLabel:'回到编辑',
        state:snapshot.initialReviewState,onProgress:snapshot.onReviewState,
        onEdit:row=>returnTo(snapshot.toSource?snapshot.toSource(row):row,true)
      });
      return openReader({ui:actions.ui,snapshot,origin,spawn:createStage,returnTo});
    } catch (err) {
      if (actions.onError) actions.onError(err);
      else actions.ui.toast?.('暂时无法打开'+(reviewing?'逐屏检查':'预览成片')+'，请重试。','error');
    } finally { pendingReader=false; }
  }
  function returnToMask(row) {
    if(!active()||actions.readOnly||model.busy||!Number.isFinite(row))return;
    cancel();
    if(selected())unselect();
    actions.onTool?.('mask');
    if(!active())return;
    // Reset an extreme horizontal pan: the reported row may be on either
    // side. Two temporary margin ticks help locate near-edge target rows.
    cam.fit('smart');
    const y=clamp(Math.floor(row),0,cam.doc.height-1);
    scrollTo(y,.5);
    const paper=cam.paper;
    mat.style.setProperty?.('--sl-revisit-x',Math.max(0,paper.x-9)+'px');
    mat.style.setProperty?.('--sl-revisit-y',clamp(cam.y+(y+.5)*cam.scale,5,cam.h-5)+'px');
    mat.setAttribute('data-revisit','');
    announce('已定位到第 '+(y+1)+' 行，请拖动框选需要遮挡的位置。');
    mat.focus({preventScroll:true});
  }
  function focusFromPanel() {
    // A sidebar row is re-rendered after selection. Move focus to the canvas
    // instead of losing it on document.body, so arrow nudges immediately work.
    if (document.activeElement && !surface.contains(document.activeElement)) mat.focus({preventScroll: true});
  }
  function scrollTo(y, ratio = .45, navigate = true) {
    if (!active() || !Number.isFinite(y)) return;
    cancel();
    if (navigate) {
      // At overview zoom the whole image already fits: a plain scroll would
      // appear to do nothing when the user clicks a source thumbnail.
      if (cam.scale < cam.smart) cam.fit('smart');
      focusFromPanel();
    }
    cam.scrollTo(y, Number.isFinite(ratio) ? ratio : .45);
    navigated();
  }
  function focusMask(id) {
    if (!active()) return;
    const m = model.masks.find(item => item.id === id);
    if (!m) return;
    cancel();
    const center = {x: m.x + m.w / 2, y: m.y + m.h / 2};
    const full = Math.min(.79 * cam.w / m.w, .7 * cam.visibleHeight / m.h);
    const goal = Math.min(full, Math.max(cam.scale, cam.smart, Math.min(2, 52 / Math.max(m.w, m.h))));
    cam.zoom(goal, cam.center, center);
    if (model.selectedId !== id && !model.busy) actions.onSelect?.(id);
    focusFromPanel();
    invalidate();
  }
  function revealMark(id) {
    // Keep new labels and copies clear of the zoom dock without recentering,
    // changing scale or moving the document under an in-progress gesture.
    if (!active() || gesture || !marking() || model.selectedMarkId!==id) return;
    const m=selected();
    if (!m) return;
    const v=cam.toView(m);
    const fit=(p,size,first,last)=>size>last-first?0:
      p<first ? first-p : p+size>last ? last-p-size : 0;
    const dx=fit(v.x,v.w,10,cam.w-10),dy=fit(v.y,v.h,10,cam.b-5);
    if ((dx || dy) && cam.pan(dx,dy)) invalidate();
  }
  function focusMark(id) {
    if (!active() || !marking() || model.busy) return;
    const m=model.marks.find(item=>item.id===id);
    if (!m) return;
    cancel();
    const center={x:m.x+m.w/2,y:m.y+m.h/2};
    const fit=Math.min(.79*cam.w/m.w,.68*cam.visibleHeight/m.h);
    cam.zoom(Math.min(fit,Math.max(cam.smart,cam.scale,Math.min(2,60/Math.max(m.w,m.h)))),cam.center,center);
    if (model.selectedMarkId!==id) actions.onSelectMark?.(id);
    mat.focus({preventScroll:true});
    invalidate();
  }
  function focusSeam(index) {
    if (!active()) return;
    const seam = seams().find(s => s.index === index);
    if (!seam) return;
    cancel();
    if (cam.scale < cam.smart) cam.fit('smart');
    cam.scrollTo(seam.y, .5);
    navigated();
  }

  function cycleMask(direction) {
    if (!review.length || model.busy) return;
    const n = review.length, ix = review.findIndex(r => r.id === model.selectedId);
    const next = ix < 0 ? (direction < 0 ? n - 1 : 0) : (ix + n + direction) % n;
    pinnedBar = lastBar;
    const mask = review[next];
    focusMask(mask.id);
    announce('第 ' + (next + 1) + ' 处遮挡，共 ' + n + ' 处' + (mask.alias ? '，代号 ' + mask.alias : ''));
  }

  function removeSelected() {
    const m = selected();
    if (m && !model.busy && visibleSelection() && actions.onDelete) {
      mat.focus({preventScroll: true});
      actions.onDelete(m.id);
    }
  }

  function click(e) {
    const b = e.target.closest('button');
    if (!active() || !b || b.disabled || gesture || (b.dataset.slOp !== 'retry' && !editableView())) return;
    lastReadTap=null;
    if (b.dataset.mkDo && marking() && !model.busy && visibleSelection()) {
      tools.run(b.dataset.mkDo);
      return;
    }
    if (b.dataset.slSeam != null && !model.busy) {
      const index = Number(b.dataset.slSeam);
      focusSeam(index);
      actions.onSeam?.(index);
      return;
    }
    switch (b.dataset.slOp) {
      case 'prev-mask': cycleMask(-1); break;
      case 'next-mask': cycleMask(1); break;
      case 'retry': invalidate(); break;
      case 'atlas': atlas(); return;
      case 'read': read(); return;
      case 'out': zoomBy(.8); break;
      case 'in': zoomBy(1.25); break;
      case 'width': fit('width'); break;
      case 'actual': fit('actual'); break;
      case 'all': fit('all'); break;
      case 'match': if (selected() && !model.busy) actions.onMatch?.(model.selectedId); break;
      case 'delete': removeSelected(); break;
      default: return;
    }
    if (e.detail && b.dataset.slOp !== 'match' && !destroyed) mat.focus({preventScroll: true});
  }

  function describeBox(initial = false) {
    const {x, y, w, h} = draft;
    announce((gesture.tool === 'match' ? '找相似' : '遮挡') +
      '草稿。左 ' + x + '，上 ' + y + '。宽 ' + w + '，高 ' + h + '。' +
      (initial ? '方向键移动，Alt 加方向键调尺寸，Shift 加速。Enter 确认，Esc 取消。' : ''));
  }

  function beginKeyBox() {
    stopMotion();
    if (cam.scale < cam.smart) cam.zoom(cam.smart);
    const a = cam.toWorld({x: 0, y: cam.t}), b = cam.toWorld({x: cam.w, y: cam.b});
    const l = Math.max(0, a.x), t = Math.max(0, a.y);
    const r = Math.min(cam.doc.width, b.x), bottom = Math.min(cam.doc.height, b.y);
    const maxW = Math.max(1, Math.floor((r - l) * .64));
    const maxH = Math.max(1, Math.floor((bottom - t) * .42));
    const side = clamp(Math.round(cam.doc.width / 80) * 8, 1, Math.min(maxW, maxH));
    const match = model.tool === 'match';
    const w = match ? side : clamp(Math.round(cam.doc.width * .2), 1, maxW);
    const h = match ? side : clamp(Math.round(cam.doc.width * .06), 1, maxH);
    const x = clamp(Math.round((l + r - w) / 2), 0, cam.doc.width - w);
    const y = clamp(Math.round((t + bottom - h) / 2), 0, cam.doc.height - h);
    draft = {x, y, w, h};
    gesture = {kind: 'draw', keyboard: true, tool: model.tool};
    surface.dataset.slDrag = 'keyboard';
    describeBox(true);
    invalidate();
  }

  function stepKeyBox(dx, dy, resize) {
    const next = adjust(draft, dx, dy, resize ? 'se' : null, cam.doc);
    if (!changed(next, draft)) return;
    draft = next;
    if (dy) gesture.edgeY = resize || dy > 0 ? 'bottom' : 'top';
    const r = cam.toView(draft);
    // Keep the edge being edited in view, even for a box taller than the
    // viewport. Arrow travel and dimensions stay in source pixels.
    const reveal = (start, size, min, max, delta) => {
      if (!delta) return 0;
      if (size <= max - min) return clamp(start, min, max - size) - start;
      const edge = resize || delta > 0 ? start + size : start;
      return clamp(edge, min, max) - edge;
    };
    cam.pan(reveal(r.x, r.w, cam.pad, cam.w - cam.pad, dx),
      reveal(r.y, r.h, cam.t, cam.b, dy));
    describeBox();
    invalidate();
  }

  function keydown(e) {
    if (!active() || e.defaultPrevented || e.isComposing) return;
    const fromScroll = e.target === scroll;
    if (e.target !== mat && !fromScroll) return;
    const key = e.key;
    const consume = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.ctrlKey || e.metaKey) {
      // Undo the uncommitted box, never an unrelated redaction underneath.
      if ((gesture?.keyboard || marking() && gesture) && !e.shiftKey && key.toLowerCase() === 'z') { consume(); cancel(); }
      return;
    }
    if (!e.shiftKey && !e.altKey && actions.ui) {
      if (key.toLowerCase()==='n') {consume();if (!e.repeat) atlas();return;}
      if (key.toLowerCase()==='r' && actions.readerSnapshot) {consume();if (!e.repeat) read();return;}
    }
    if (key==='Shift' && !e.repeat) shiftAlignment(true);
    const axes = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    const dir = Object.hasOwn(axes, key) && axes[key];
    if (key === 'Escape') {
      consume();
      if (gesture || thumbDrag) cancel();
      else if (selected() && !model.busy) unselect();
      else if (model.tool !== 'hand' && !model.busy) actions.onTool?.('hand');
      return;
    }
    if (!fromScroll && !model.busy && editableView() && !thumbDrag) {
      if (marking() && key==='Enter' && !gesture && !space && !e.altKey && !e.shiftKey) {
        consume();
        if (!e.repeat) {
          if (cam.scale<cam.smart) cam.zoom(cam.smart);
          tools.insert(makeMark(cam.doc,tools.current(),cam.toWorld(cam.center)),false,true);
          invalidate();
        }
        return;
      }
      if (gesture?.keyboard && dir) {
        consume();
        const step = e.shiftKey ? 10 : 1;
        stepKeyBox(dir[0] * step, dir[1] * step, e.altKey);
        return;
      }
      if (key === 'Enter' && !e.altKey && !e.shiftKey && !space &&
        (model.tool === 'mask' || model.tool === 'match') && (!gesture || gesture.keyboard)) {
        consume();
        if (e.repeat) return;
        if (!gesture) beginKeyBox();
        else {
          const rect = draft, tool = gesture.tool, count = model.masks.length;
          finishGesture();
          actions.onCreate?.(rect, tool);
          if (model.masks.length > count) announce('已添加遮挡，共 ' + model.masks.length + ' 处');
        }
        return;
      }
    }
    if (key === ' ' && !fromScroll) {
      consume();
      if (!gesture) { space = true; mat.style.cursor = 'grab'; }
      return;
    }
    if (gesture || thumbDrag || !editableView()) {
      if (key === 'Delete' || key === 'Backspace') consume();
      return;
    }
    const m = !fromScroll && visibleSelection() ? selected() : null;
    if (dir) {
      consume();
      stopMotion();
      const [dx, dy] = dir;
      if (m && !model.busy && !space) {
        const step = e.shiftKey ? 10 : 1;
        const next = adjust(m, step * dx, step * dy, e.altKey ? 'se' : null, cam.doc);
        if (changed(m, next)) {
          const before = cam.toView(next);
          const moveX = before.x + before.w < 0 || before.x > cam.w;
          const moveY = before.y + before.h < 0 || before.y > cam.b;
          if (moveX || moveY) cam.pan(moveX ? cam.center.x - before.x - before.w / 2 : 0, moveY ? cam.center.y - before.y - before.h / 2 : 0);
          if (marking()) changeMark({...m,...next});
          else actions.onChange?.(m.id, next);
          announce((marking()?'标注位置 ':'遮挡位置 ') + next.x + '，' + next.y + '。宽 ' + next.w + '，高 ' + next.h);
        }
      } else {
        const step = e.shiftKey ? 120 : 40;
        cam.pan(-dx * step, -dy * step);
        navigated();
        return;
      }
      invalidate();
      return;
    }
    switch (key) {
      case '+': case '=': zoomBy(1.25); break;
      case '-': case '_': zoomBy(.8); break;
      case '0': fit('width'); break;
      case '1': fit('actual'); break;
      case '2': fit('all'); break;
      case 'Home': scrollTo(0, 0, false); break;
      case 'End': scrollTo(cam.doc.height, 1, false); break;
      case 'PageUp': scrollTo(cam.scroll - .87 * cam.visibleHeight / cam.scale, 0, false); break;
      case 'PageDown': scrollTo(cam.scroll + .87 * cam.visibleHeight / cam.scale, 0, false); break;
      case 'Delete': case 'Backspace':
        if (marking()) {if (m) tools.run('delete');break;}
        if (model.selectedId == null) return;
        if (m) removeSelected();
        break;
      case '[': case ']': {
        if (marking()) {
          if (!fromScroll) tools.cycle(key==='['?-1:1);
          break;
        }
        if (!model.masks.length || model.busy || fromScroll) return;
        cycleMask(key === '[' ? -1 : 1);
        break;
      }
      default: return;
    }
    consume();
  }

  function shiftAlignment(held) {
    if (gesture?.mark && gesture.kind==='move' && gesture.moved && gesture.unsnapped!==held) {
      gesture.unsnapped=held;makeDraft();
    }
  }
  function releaseSpace() {
    if (!space) return;
    space = false;
    if (!gesture) mat.style.cursor = '';
  }

  function configure(anchor) {
    if (destroyed || !model.layout) return;
    const w = mat.clientWidth, h = mat.clientHeight;
    if (w < 1 || h < 1) return;
    if (!pendingReset && sameGeometry(cam.doc, model.layout)) cam.doc = model.layout;
    if (cam.w !== w || cam.h !== h || cam.doc !== model.layout || pendingReset) {
      if (gesture || thumbDrag) cancel();
      pinnedBar = null;
      const rotating = !pendingReset && !anchor && (cam.w !== w || cam.h !== h) && visibleSelection();
      cam.configure(model.layout, w, h, pendingReset, anchor);
      if (rotating) {
        // Rotation is not a user scroll. Do not lose the mask being edited
        // when the available stage height changes from portrait to landscape.
        const r = cam.toView(selected());
        const outsideX = r.x < 8 || r.x + r.w > w - 8;
        const outsideY = r.y < 8 || r.y + r.h > cam.b;
        cam.pan(outsideX ? cam.center.x - r.x - r.w / 2 : 0,
          outsideY ? cam.center.y - r.y - r.h / 2 : 0);
      }
      pendingReset = false;
      surface.classList.toggle('sl-small', w < 480);
      surface.classList.toggle('sl-narrow', w < 340);
      surface.classList.toggle('sl-flat', cam.flat);
    }
    invalidate();
  }

  function update(input = {}) {
    if (destroyed) return;
    if (mat.hasAttribute?.('data-revisit')) mat.removeAttribute('data-revisit');
    const prev = model;
    const next = {...defaults, ...input};
    next.masks ||= [];
    next.marks ||= [];
    let anchor = null;
    if (!next.layout?.width || !next.layout?.height) next.layout = null;
    if (!next.layout || !prev.layout || prev.layout.width !== next.layout.width || next.documentId !== prev.documentId) {
      pendingReset = true;
    } else if (prev.layout !== next.layout) {
      const oldId = prev.layout.segments?.[0]?.frame?.id;
      if (oldId && next.layout.segments && !next.layout.segments.some(s => s.frame?.id === oldId)) pendingReset = true;
      if (next.selectedSeam != null && !pendingReset) {
        const old = seams().find(s => s.index === next.selectedSeam);
        const fresh = (next.seams ?? next.layout.seams ?? []).find(s => s.index === next.selectedSeam);
        if (old && fresh) anchor = {screenY: cam.y + old.y * cam.scale, worldY: fresh.y};
      }
    }
    const staleMask = gesture?.mask && changed(gesture.mask, next.masks.find(m => m.id === gesture.id));
    const staleMark = gesture?.mark && !next.marks.includes(gesture.mark);
    if (staleMask || staleMark || next.tool !== prev.tool || next.busy !== prev.busy || pendingReset) {
      cancel();
      releaseSpace();
    }
    if (pendingReset || next.layout !== prev.layout) painter.reset();
    if (!next.layout || next.selectedId !== prev.selectedId || next.selectedMarkId!==prev.selectedMarkId) announce('');
    if (pendingReset) {clearMarkCache();lastReadTap=beforeMagnification=null;}
    model = next;
    tools.update(model,pendingReset);
    review = [...model.masks].sort((a, b) => a.y - b.y || a.x - b.x);
    surface.dataset.slTool = next.tool;
    surface.setAttribute('aria-busy', String(!!next.busy));
    surface.hidden = !next.layout;
    if (!next.layout) {
      // Do not retain the last rendered screenshot when the document is cleared.
      canvas.width = canvas.height = 1;
      dom.ink.width = dom.ink.height = 1;
      dom.loupe.getContext('2d')?.clearRect(0, 0, dom.loupe.width, dom.loupe.height);
      markers.clear();
      cam.doc = null; zoomSent = null;
      return;
    }
    configure(anchor);
  }

  listen(canvas, 'contextlost', () => {
    painter.reset();
    canvas.hidden = dom.ink.hidden = true;
    dom.loupe.hidden = true;
    releaseSpace();
    cancel();
  });
  listen(canvas, 'contextrestored', () => { painter.reset(); invalidate(); });
  listen(mat, 'pointerdown', pointerStart);
  listen(mat, 'pointermove', pointerMove);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(mat, name, pointerEnd);
  listen(mat, 'auxclick', e => { if (e.button === 1) e.preventDefault(); });
  listen(mat, 'blur', () => {
    releaseSpace();
    if (gesture?.keyboard) cancel();
  });
  listen(surface, 'click', click);
  listen(surface, 'wheel', wheel, {passive: false});
  listen(surface, 'keydown', keydown);
  listen(scroll, 'pointerdown', thumbStart);
  listen(scroll, 'pointermove', thumbMove);
  for (const name of ['pointerup','pointercancel','lostpointercapture']) listen(scroll, name, thumbEnd);
  listen(window, 'keyup', e => {
    if (e.key === ' ') releaseSpace();
    else if (e.key==='Shift') shiftAlignment(false);
  });
  listen(window, 'blur', () => { releaseSpace(); cancel(); });
  listen(document, 'visibilitychange', () => { if (document.hidden) { releaseSpace(); cancel(); } });
  listen(window, 'resize', () => configure());
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => configure()) : null;
  observer?.observe(mat);
  surface.hidden = true;

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancel();
    controller.abort();
    observer?.disconnect();
    cancelAnimationFrame(paintFrame);
    tools.destroy();clearMarkCache();dom.ink.width = dom.ink.height = 1;
    surface.remove();
    markers.clear();
    model = defaults;
    painter.reset();
    review = [];
    cam.doc = null;
    canvas.width = canvas.height = 1;
    dom.loupe.width = dom.loupe.height = 1;
  }
  return {update, fit, zoomBy, zoomTo, scrollTo, focusMask, focusMark, focusSeam, readFit, advance, atlas, read, review:beginReview, returnToMask, view:viewState, destroy};
}
