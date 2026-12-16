/**
 * Construct the stage controls and visible seam markers. No account, image, or application state
 * is shared between stage instances. Event binding belongs to createStage.
 */
import {clamp} from './stage-geometry.js';

const paths = {
  atlas: '<path d="m3 5 6-2.2L15 5l6-2.2V19l-6 2.2L9 19l-6 2.2ZM9 3v16m6-14v16"/>',
  read: '<path d="M3 4q5-1.5 9 1.5Q16 2.5 21 4v15q-5-1.5-9 1.5Q8 17.5 3 19ZM12 5.5v15"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  width: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9v6m10-6v6M7 12h10"/>',
  all: '<path d="M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3"/><rect x="9" y="7" width="6" height="10" rx="1"/>',
  join: '<path d="M5 8V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3m-2-7h3M4 12h3m4 0h2"/>',
  alert: '<path d="M10.4 4.2a1.9 1.9 0 0 1 3.2 0L22 19a1.4 1.4 0 0 1-1.2 2H3.2A1.4 1.4 0 0 1 2 19L10.4 4.2ZM12 9v4m0 4v.1"/>',
  find: '<rect x="3" y="3" width="12" height="12" rx="2" stroke-dasharray="3 3"/><circle cx="15" cy="15" r="4.5"/><path d="m18.5 18.5 3 3"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>'
};
const svg = name => '<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + paths[name] + '</svg>';
const control = (op, title, icon, label = '') =>
  '<button type="button" data-sl-op="' + op + '" aria-label="' + title + '" title="' + title + '">' +
  (icon ? svg(icon) : '') + (label ? '<span>' + label + '</span>' : '') + '</button>';

let nextStage = 0;
function makeUI(root,actions) {
  const uid = 'sl-stage-' + ++nextStage;
  const surface = document.createElement('div');
  surface.className = 'sl-stage';
  // Only fixed labels and SVG paths are interpolated here.
  surface.innerHTML =
    '<div class="sl-mat" role="region" aria-label="长图编辑画布" aria-describedby="' + uid + '-desc" id="' + uid + '" tabindex="0">' +
      '<div class="sl-paper" hidden></div><canvas class="sl-view" aria-hidden="true">长图预览</canvas>' +
      '<canvas class="sl-view sl-ink" aria-hidden="true" width="1" height="1" hidden></canvas>' +
      '<div class="sl-lines"></div><div class="sl-select" hidden></div>' +
      '<div class="sl-measure" hidden></div><canvas class="sl-loupe" width="192" height="192" hidden aria-hidden="true"></canvas>' +
    '</div>' +
    '<div class="sl-maskbar" role="group" aria-label="所选遮挡" hidden>' +
      '<div class="sl-mask-nav" role="group" aria-label="按长图顺序逐处查看" hidden>' +
      control('prev-mask','查看上一处遮挡 ([)',null,'上一处') + '<span class="sl-mask-index"></span>' +
      control('next-mask','查看下一处遮挡 (])',null,'下一处') + '<i></i></div>' +
      control('match','查找相似图案','find','找相似') + '<i></i>' + control('delete','删除这处遮挡 (Delete)','trash','删除') + '</div>' +
    '<div class="sl-markbar" role="group" aria-label="所选标注" hidden>' +
      '<button type="button" data-mk-do="edit">编辑</button>' +
      '<button type="button" data-mk-do="copy">复制</button>' +
      '<button type="button" data-mk-do="front">置顶</button>' +
      '<button type="button" data-mk-do="delete">删除</button></div>' +
    '<div class="sl-scroll" tabindex="0" role="scrollbar" aria-label="浏览长图" aria-controls="' + uid + '" aria-orientation="vertical" aria-valuemin="0" hidden><i></i></div>' +
    '<div class="sl-zoombar" role="group" aria-label="缩放画布" hidden>' +
      control('out','缩小 (−)','minus') + control('actual','原始大小 (1)',null,'100%') + control('in','放大 (+)','plus') +
      '<i></i>' + control('width','适应宽度 (0)','width','适宽') + control('all','查看全图 (2)','all','全图') +
      (actions.ui && actions.readerSnapshot ? '<i></i>' + control('read','预览成片 (R)','read','预览') : '') + '</div>' +
    '<div class="sl-key-guide" hidden aria-hidden="true"><strong class="sl-key-status"></strong>' +
      '<span>方向键移动 · Alt 调尺寸 · Shift 加速</span><span><kbd>Enter</kbd> 确认　<kbd>Esc</kbd> 取消</span></div>' +
    '<div class="sl-failure" role="alert" hidden>暂时无法显示图片。请关闭不需要的标签页，再重试。' +
      control('retry','重新绘制画布',null,'重试') + '</div>' +
    '<span class="sl-sr" id="' + uid + '-desc">滚轮或拖动浏览，双指或按住 Ctrl 滚轮缩放，空格临时抓手。B 遮挡或 F 找相似，再按 Enter 新建选框，Enter 确认，Esc 取消。方向键移动，Shift 加速，Alt 调尺寸，Delete 删除已选遮挡或标注。标注模式点按或拖画，Enter 在视口中央添加，左右方括号切换标注。拖动标注时，按住 Shift 可关闭自动对齐。</span>' +
    '<span class="sl-sr" role="status" aria-live="polite"></span>';
  root.append(surface);
  const el = selector => surface.querySelector(selector);
  if (actions.readOnly) {
    surface.classList.add('sl-reading');
    el('.sl-mat').setAttribute('aria-label','成片阅读画布');
    el('.sl-sr').textContent='滚轮或拖动浏览，双击放大，再双击还原。双指或按住 Ctrl 滚轮缩放。方向键移动，N 打开导览，Esc 退出阅读。';
  }
  return {surface, failure: el('.sl-failure'), mat: el('.sl-mat'), paper: el('.sl-paper'), canvas: el('.sl-view'), lines: el('.sl-lines'),
    selection: el('.sl-select'), measure: el('.sl-measure'), loupe: el('.sl-loupe'), maskbar: el('.sl-maskbar'),
    ink: el('.sl-ink'), markbar: el('.sl-markbar'), editMark: el('[data-mk-do=edit]'), frontMark: el('[data-mk-do=front]'),
    maskNav: el('.sl-mask-nav'), maskIndex: el('.sl-mask-index'),
    scroll: el('.sl-scroll'), zoombar: el('.sl-zoombar'), keyGuide: el('.sl-key-guide'),
    keyStatus: el('.sl-key-status'), live: el('[role=status]')};
}

function place(el, x, y, w, h) {
  el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
  if (w != null) el.style.width = w + 'px';
  if (h != null) el.style.height = h + 'px';
}

function createSeamLayer(dom, cam) {
  const markers = new Map();

  function clear() {
    for (const node of markers.values()) node.remove();
    markers.clear();
  }

  function draw(model, all) {
    const visible = new Set(), rows = [];
    const paper = cam.paper;
    const start = Math.max(0, paper.x), end = Math.min(cam.w, paper.x + paper.w);
    const add = (id, y, seam = null) => {
      if (!Number.isFinite(y)) return;
      const offset = cam.y + y * cam.scale;
      if (offset < -1 || offset > cam.h + 1) return;
      visible.add(id);
      let node = markers.get(id);
      if (!node) {
        node = document.createElement('div');
        node.className = seam ? 'sl-line' : 'sl-line sl-cut';
        if (seam) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.slSeam = String(seam.index);
          node.append(btn);
        }
        markers.set(id, node);
        dom.lines.append(node);
      }
      place(node, start, offset, end - start);
      if (!seam) return;
      const button = node.firstElementChild;
      const isActive = seam.index === model.selectedSeam;
      node.classList.toggle('sl-review', !!seam.warning);
      node.classList.toggle('sl-chosen', isActive);
      const label = '调整接缝 ' + (seam.index + 1) + (seam.warning ? '，需检查' : '');
      if (button.getAttribute('aria-label') !== label) {
        button.innerHTML = svg(seam.warning ? 'alert' : 'join') + '<span></span>';
        button.lastElementChild.textContent = String(seam.index + 1);
        button.title = label;
        button.setAttribute('aria-label', label);
      }
      button.disabled = !!model.busy;
      const side = start > 73;
      node.classList.toggle('sl-outside', side);
      // With tight margins, park a compact badge at the viewport edge. A
      // button must not swallow the first stroke of a near-seam redaction.
      const coversPaper = !side && start < 44;
      const editing = model.tool !== 'hand' || model.selectedId != null;
      button.style.left = side ? '' : (4 - start) + 'px';
      const rowY = clamp(offset, 21, Math.max(21, cam.h - 21));
      const crowded = rows.some(yy => Math.abs(yy - rowY) < (cam.w < 480 ? 44 : 36));
      // Keep lines accurate at overview scale, but never stack buttons.
      button.hidden = (coversPaper && editing) || (crowded && !isActive);
      if (!button.hidden) rows.push(rowY);
      button.style.top = (rowY - offset) + 'px';
    };
    if (model.showSeams !== false) {
      const prime = all.find(s => s.index === model.selectedSeam);
      if (prime) add('s' + prime.index, prime.y, prime);
      for (const s of all) if (s !== prime) add('s' + s.index, s.y, s);
    }
    for (const [i, y] of (model.guides || []).entries()) add('g' + i, y);
    for (const [key, node] of markers) {
      if (!visible.has(key)) { node.remove(); markers.delete(key); }
    }
  }

  return {draw, clear};
}

export {makeUI, place, createSeamLayer};
