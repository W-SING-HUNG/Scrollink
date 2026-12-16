/**
 * One raster cache per stage. Inputs belong to this frame only. Gesture
 * handling, fault recovery and the lifetime of a document stay in stage.js.
 * The main canvas and temporary ink overlay never own separate source images.
 */
import {paintMarks, paintMarkPreview} from './marks.js';
import {changed, overlaps, rasterSize} from './stage-geometry.js';
import {place} from './stage-surface.js';

export function createStagePainter(dom, cam, actions) {
  const {canvas, surface} = dom;
  let lastRaster = null;

  function draw(ctx, model, draft, gesture) {
    const marking = model.tool === 'mark';
    paintViewport(ctx, model, marking, draft, gesture);
    drawInk(marking, draft, gesture);
  }

  function reset() {
    lastRaster = null;
  }

  function drawInk(marking, draft, gesture) {
    const overlay = dom.ink;
    if (!marking || !draft) {
      if (!overlay.hidden) {overlay.width = overlay.height = 1; overlay.hidden = true;}
      return;
    }
    // Only the temporary vector is live during a stroke. Large stitched
    // sources and privacy layers reuse their last fully composed viewport.
    const size = rasterSize(cam.w, cam.h, Math.min(window.devicePixelRatio || 1, 2));
    if (overlay.width !== size.width) overlay.width = size.width;
    if (overlay.height !== size.height) overlay.height = size.height;
    const painter = overlay.getContext('2d');
    if (!painter || painter.isContextLost?.()) throw new Error('标注画布暂时不可用');
    const dx = overlay.width / cam.w, dy = overlay.height / cam.h;
    painter.setTransform(1,0,0,1,0,0);
    painter.clearRect(0,0,overlay.width,overlay.height);
    painter.setTransform(dx*cam.scale,0,0,dy*cam.scale,dx*cam.x,dy*cam.y);
    paintMarkPreview(painter,draft);
    if (gesture?.aligned) {
      const {guideX,guideY}=gesture.aligned;
      // The guide is not part of a mark and never enters the shared painter,
      // raster cache, project file, thumbnail or exported scene.
      painter.save();
      painter.setTransform(dx,0,0,dy,0,0);
      painter.beginPath();
      if (guideX!=null) {
        const x=Math.round((cam.x+guideX*cam.scale)*dx)/dx+.5/dx;
        painter.moveTo(x,0);painter.lineTo(x,cam.h);
      }
      if (guideY!=null) {
        const y=Math.round((cam.y+guideY*cam.scale)*dy)/dy+.5/dy;
        painter.moveTo(0,y);painter.lineTo(cam.w,y);
      }
      painter.strokeStyle='rgba(255,255,255,.85)';painter.lineWidth=2.5;painter.stroke();
      painter.strokeStyle='#2755cd';painter.lineWidth=1.25;painter.setLineDash([6,3]);painter.stroke();
      painter.restore();
    }
    overlay.hidden = false;
  }

  function paintViewport(ctx, model, marking, draft, gesture) {
    const ratio = rasterSize(cam.w, cam.h, window.devicePixelRatio);
    if (canvas.width !== ratio.width) canvas.width = ratio.width;
    if (canvas.height !== ratio.height) canvas.height = ratio.height;
    const paper = cam.paper;
    const real = cam.visible();
    const dprX = canvas.width / cam.w, dprY = canvas.height / cam.h;
    const composite = typeof actions.paintScene === 'function';
    // At overview scale, even a small view can represent tens of millions
    // of source pixels. Hold the last committed covers in place and update
    // just the editing outline until release, instead of allocating source
    // strips for every movement. Smaller views keep full live composition.
    const outline = composite && draft && !marking && !gesture?.keyboard && real.w * real.h > 3145728;
    if (outline) surface.dataset.slOutline = 'deferred';
    else delete surface.dataset.slOutline;
    const layers = [];
    for (const source of model.masks) {
      const moving = !outline && draft && gesture?.mask && gesture.id === source.id;
      const mask = moving ? {...source, ...draft} : source;
      if (overlaps(mask, real)) layers.push(mask);
    }
    // Keyboard drafts can sit on screen indefinitely: never preview them as
    // solid covers since they have not yet been included in the export.
    if (!marking && !outline && draft && gesture?.kind === 'draw' && !gesture.keyboard) {
      layers.push({...draft, color: model.color || '#1b1c1d', source: 'manual'});
    }
    // Reuse the existing canvas itself, not another copy of the screenshot.
    // Selection/toolbar and draft-outline changes need only a DOM redraw.
    const activeMark = draft && gesture?.mark;
    const marks = model.marks.filter(m => m !== activeMark && overlaps(m, real));
    const prior = lastRaster;
    if (composite && prior && prior.layout === model.layout && prior.x === cam.x &&
      prior.y === cam.y && prior.scale === cam.scale && prior.w === cam.w && prior.h === cam.h &&
      prior.dx === dprX && prior.dy === dprY && prior.layers.length === layers.length &&
      prior.marks.length === marks.length && marks.every((m,i) => m === prior.marks[i]) &&
      layers.every((m, i) => !changed(prior.layers[i], m) &&
        prior.layers[i].alias === m.alias && prior.layers[i].color === m.color && prior.layers[i].role === m.role &&
        prior.layers[i].kind === m.kind)) return;
    lastRaster = null;
    // Never allocate a backing layer the height of the document.
    const l = Math.max(-28, paper.x), t = Math.max(-28, paper.y);
    place(dom.paper, l, t, Math.min(cam.w + 28, paper.x + paper.w) - l, Math.min(cam.h + 28, paper.y + paper.h) - t);
    dom.paper.hidden = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    try {
      ctx.setTransform(dprX * cam.scale, 0, 0, dprY * cam.scale, dprX * cam.x, dprY * cam.y);
      ctx.beginPath();
      ctx.rect(0, 0, model.layout.width, model.layout.height);
      ctx.clip();
      ctx.imageSmoothingEnabled = cam.scale < 2;
      ctx.imageSmoothingQuality = 'medium';
      if (composite) {
        // The scaling kernel must sample the already-covered source pixels.
        actions.paintScene(ctx, real, layers, marks);
        lastRaster = {layout: model.layout, x: cam.x, y: cam.y, scale: cam.scale,
          w: cam.w, h: cam.h, dx: dprX, dy: dprY,
          marks, layers: layers.map(({x,y,w,h,color,alias,role,kind}) => ({x,y,w,h,color,alias,role,kind}))};
      } else {
        ctx.save();
        try { actions.paint?.(ctx, real, cam.scale); }
        finally { ctx.restore(); }
        for (const layer of layers) drawMask(ctx, layer);
        paintMarks(ctx, marks, real);
      }
    } finally { ctx.restore(); }
  }

  function drawMask(ctx, mask) {
    if (actions.paintMask) return actions.paintMask(ctx, mask);
    ctx.fillStyle = mask.color || '#1b1c1d';
    ctx.fillRect(mask.x, mask.y, mask.w, mask.h);
  }

  return {draw, reset};
}
