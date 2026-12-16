/**
 * Pure transforms between original-image pixels and CSS pixels. Keep this
 * module independent of the view, browser globals, documents and listeners.
 */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const contains = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
const overlaps = (a, b) => a.x < b.x + b.w && a.y < b.y + b.h && b.x < a.x + a.w && b.y < a.y + a.h;
const changed = (a, b) => !a || !b || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h;

// Rendering the same document through a fresh state object must not interrupt
// a gesture. Reordering or recropping frames, even at a constant height, must.
function sameGeometry(a, b) {
  if (a === b) return true;
  if (!a || !b || a.width !== b.width || a.height !== b.height) return false;
  const left = a.segments || [], right = b.segments || [];
  return left.length === right.length && left.every((s, i) => {
    const t = right[i];
    return s.y === t.y && s.h === t.h && s.top === t.top && s.bottom === t.bottom &&
      s.frame?.id === t.frame?.id && s.frame?.canvas === t.frame?.canvas;
  });
}

function box(a, b, doc) {
  // Round outwards: partially touched pixels must not leak at an edge.
  const x = clamp(Math.floor(Math.min(a.x, b.x)), 0, doc.width - 1);
  const y = clamp(Math.floor(Math.min(a.y, b.y)), 0, doc.height - 1);
  const x2 = clamp(Math.ceil(Math.max(a.x, b.x)), x + 1, doc.width);
  const y2 = clamp(Math.ceil(Math.max(a.y, b.y)), y + 1, doc.height);
  return {x, y, w: x2 - x, h: y2 - y};
}

function adjust(r, dx, dy, edge, doc) {
  let {x, y, w, h} = r;
  const right = x + w, bottom = y + h;
  dx = Math.round(dx);
  dy = Math.round(dy);
  if (!edge) {
    x = clamp(x + dx, 0, doc.width - w);
    y = clamp(y + dy, 0, doc.height - h);
  } else {
    if (edge.includes('w')) { x = clamp(x + dx, 0, right - 1); w = right - x; }
    if (edge.includes('n')) { y = clamp(y + dy, 0, bottom - 1); h = bottom - y; }
    if (edge.includes('e')) w = clamp(w + dx, 1, doc.width - x);
    if (edge.includes('s')) h = clamp(h + dy, 1, doc.height - y);
  }
  return {x, y, w, h};
}

function handles(r) {
  const {x, y, w, h} = r, right = x + w, bottom = y + h;
  const list = [['nw', x, y], ['ne', right, y], ['se', right, bottom], ['sw', x, bottom]];
  if (w >= 72) list.push(['n', x + w / 2, y], ['s', x + w / 2, bottom]);
  if (h >= 72) list.push(['w', x, y + h / 2], ['e', right, y + h / 2]);
  return list;
}

function hitEdge(r, p, touch = false, overNeighbor = false) {
  // Even tiny masks keep a movable centre. The larger hit area extends outside.
  if (contains(r, p) && Math.abs(p.x - r.x - r.w / 2) < r.w * .33 &&
      Math.abs(p.y - r.y - r.h / 2) < r.h * .33) return '';
  // The invisible padding around a handle must not steal a nearby mask.
  let nearest = overNeighbor ? 6 : touch ? 18 : 9, hit = '';
  for (const [edge, x, y] of handles(r)) {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d <= nearest) { hit = edge; nearest = d; }
  }
  return hit;
}

function rasterSize(w, h, dpr) {
  const ratio = Math.min(Math.max(1, dpr || 1), 2.5, 4096 / w, 4096 / h, Math.sqrt(8000000 / (w * h)));
  return {width: Math.max(1, Math.floor(w * ratio)), height: Math.max(1, Math.floor(h * ratio))};
}

class Camera {
  constructor() { this.mode = 'smart'; this.scale = 1; this.x = this.y = 0; }
  get center() { return {x: this.w / 2, y: (this.t + this.b) / 2}; }
  get flat() { return this.h < 320 && this.w >= 480; }
  get visibleHeight() { return this.b - this.t; }
  get min() { return Math.min(.05, this.all); }
  get max() { return Math.max(8, this.widthFit); }
  get maxScroll() { return Math.max(0, this.doc.height - this.visibleHeight / this.scale); }
  get scroll() { return clamp((this.t - this.y) / this.scale, 0, this.maxScroll); }
  toWorld(p) { return {x: (p.x - this.x) / this.scale, y: (p.y - this.y) / this.scale}; }
  toView(r) { return {x: this.x + r.x * this.scale, y: this.y + r.y * this.scale, w: r.w * this.scale, h: r.h * this.scale}; }
  get paper() { return {x: this.x, y: this.y, w: this.doc.width * this.scale, h: this.doc.height * this.scale}; }

  configure(doc, w, h, reset = false, anchor = null) {
    const old = !reset && this.doc ? this.toWorld(this.center) : null;
    const pinned = !old || this.scroll < .5;
    this.doc = doc;
    this.w = w;
    this.h = h;
    // The controls have their own strip, outside the actual mat. Reserving
    // footer space here again would crop an extra conversation bubble.
    this.pad = w < 480 ? 14 : 18;
    this.t = Math.min(h * .09, w < 480 ? 16 : 12);
    this.b = Math.max(this.t + 1, h - this.t);
    this.widthFit = Math.max(1, w - 2 * this.pad) / doc.width;
    this.all = Math.min(this.widthFit, this.visibleHeight / doc.height);
    // Prefer *all* when it is already legible instead of clipping just a
    // few rows off an ordinary screenshot. Never force a 20-screen chat
    // into a hairline; long content gets a generous, width-safe column.
    const usable = this.widthFit * doc.width;
    const complete = this.all * doc.width;
    const enough = Math.min(usable, Math.max(336, Math.min(420, usable * .73)),Math.max(80,doc.width*1.25));
    const fits = complete >= enough - .01 || doc.height < doc.width * .78 || doc.width<64 && doc.height<64;
    // Balance text size with context: on wide monitors showing only one
    // oversized message at a time is just as hard to follow as tiny text.
    const column = Math.min(usable, Math.max(416, Math.min(812, this.visibleHeight * .85, Math.max(520,doc.width))));
    this.smart = fits ? this.all : column / doc.width;
    this.reading = fits ? this.all : Math.min(this.widthFit, Math.max(458,Math.min(836,Math.max(540,doc.width),this.visibleHeight*.8)) / doc.width);
    if (reset) this.mode = 'smart';
    this.scale = this.preset(this.mode);
    const x = old ? old.x : doc.width / 2;
    const y = old ? old.y : 0;
    this.x = this.center.x - x * this.scale;
    this.y = anchor ? anchor.screenY - anchor.worldY * this.scale : pinned ? this.t : this.center.y - y * this.scale;
    this.constrain();
  }

  preset(mode) {
    if (mode === 'smart') return this.smart;
    if (mode === 'reading') return this.reading;
    if (mode === 'width') return this.widthFit;
    if (mode === 'all') return this.all;
    if (mode === 'actual') return 1;
    return clamp(this.scale, this.min, this.max);
  }

  constrain() {
    const width = this.doc.width * this.scale, height = this.doc.height * this.scale;
    this.x = width <= this.w - 2 * this.pad ? (this.w - width) / 2
      : clamp(this.x, this.w - this.pad - width, this.pad);
    this.y = height <= this.visibleHeight ? this.center.y - height / 2
      : clamp(this.y, this.b - height, this.t);
  }

  fit(mode) {
    const top = this.scroll < .5;
    this.zoom(this.preset(mode));
    this.mode = mode;
    if (top) this.y = this.t;
    this.x = (this.w - this.doc.width * this.scale) / 2;
    this.constrain();
  }

  zoom(scale, at = this.center, world = this.toWorld(at)) {
    if (!Number.isFinite(scale) || scale <= 0) return;
    this.mode = 'free';
    this.scale = clamp(scale, this.min, this.max);
    this.x = at.x - world.x * this.scale;
    this.y = at.y - world.y * this.scale;
    this.constrain();
  }

  pan(dx, dy) {
    const {x, y} = this;
    this.x += dx; this.y += dy; this.constrain();
    return Math.abs(this.x - x) > 1e-6 || Math.abs(this.y - y) > 1e-6;
  }

  scrollTo(y, ratio = .45) {
    this.y = this.t + this.visibleHeight * clamp(ratio, 0, 1) - y * this.scale;
    this.constrain();
  }

  visible() {
    // Include a narrow overscan border for fractional scaling.
    const left = this.toWorld({x: -2, y: -2});
    const right = this.toWorld({x: this.w + 2, y: this.h + 2});
    return box(left, right, this.doc);
  }
}


// Compare like edges and centres in *source* pixels. An offscreen mark from
// another page must not magnetise this one. A half-pixel parity mismatch is
// rounded onto the integer grid; the actual move never exceeds either cap.
function alignMark(rect, marks, cam) {
  const visible=cam.visible(), limit=Math.min(12,4/cam.scale);
  const {width,height}=cam.doc;
  let sx=0,sy=0,bx=Infinity,by=Infinity,guideX=null,guideY=null;
  function match(xAxis,source,target) {
    const distance=Math.abs(target-source);
    if (distance>limit || distance>=(xAxis?bx:by)) return;
    const delta=Math.round(target-source);
    if (Math.abs(delta)>limit) return;
    if (xAxis) {
      if (rect.x+delta<0 || rect.x+rect.w+delta>width || target<visible.x || target>visible.x+visible.w) return;
      bx=distance;sx=delta;guideX=target;
    } else {
      if (rect.y+delta<0 || rect.y+rect.h+delta>height || target<visible.y || target>visible.y+visible.h) return;
      by=distance;sy=delta;guideY=target;
    }
  }
  const cx=rect.x+rect.w/2,cy=rect.y+rect.h/2;
  match(true,cx,width/2);
  match(false,cy,height/2);
  for (let i=marks.length-1;i>=0;i--) {
    const m=marks[i];
    if (m.id===rect.id || !overlaps(m,visible)) continue;
    match(true,cx,m.x+m.w/2);match(false,cy,m.y+m.h/2);
    match(true,rect.x,m.x);match(false,rect.y,m.y);
    match(true,rect.x+rect.w,m.x+m.w);match(false,rect.y+rect.h,m.y+m.h);
    if (!bx && !by) break;
  }
  return {x:rect.x+sx,y:rect.y+sy,guideX,guideY};
}

export {clamp, distance, midpoint, contains, overlaps, changed, sameGeometry, box, adjust, handles, hitEdge, rasterSize, Camera, alignMark};
