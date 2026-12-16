/** Fictional screenshots. They deliberately follow the same processing path as user images. */
const catalog = [
  {
    id: 'chat', title: '成都干饭小队',
    description: '3 张群聊截图 · 找出重复的猫咪头像',
    sources: ['demo-1', 'demo-2', 'demo-3'],
  },
  {
    id: 'article', title: '沿河散步指南',
    description: '4 张深色长文截图 · 检查接缝和分页',
    sources: ['walk-1', 'walk-2', 'walk-3', 'walk-4'],
  },
  {
    id: 'ticket', title: '露天放映票',
    description: '1 张电子票 · 遮姓名、票号和两种入场码',
    sources: ['ticket'],
  },
  {
    id: 'club', title: '周末摄影社',
    description: '3 张群聊截图 · 整理活动答疑，补遮引用',
    sources: ['club-1', 'club-2', 'club-3'],
  },
];
const sourceURL = base => new URL('./assets/' + base + '.webp', import.meta.url).href;
export const examples = Object.freeze(catalog.map(({id, title, description, sources}) =>
  Object.freeze({ id, title, description, count: sources.length, thumbnail: sourceURL(sources[0]) })
));

let session = 0;
function decodeImage(base, signal) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    function done(error) {
      signal?.removeEventListener('abort', cancel);
      img.onload = img.onerror = null;
      if (error) reject(error);
      else resolve(img);
    }
    function cancel() {
      done(new DOMException('已取消打开示例', 'AbortError'));
      img.removeAttribute('src');
    }
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    img.onerror = () => done(new Error('示例图片载入失败，请重试或选择自己的截图。'));
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        done(new Error('未能读取示例图片，请重试。'));
        return;
      }
      done();
    };
    img.src = sourceURL(base);
  });
}

export async function loadExample(id = 'chat', { signal,onlyFrame } = {}) {
  const item = catalog.find(candidate => candidate.id === id);
  if (!item||onlyFrame!==undefined&&(!Number.isInteger(onlyFrame)||!item.sources[onlyFrame])) throw new Error('找不到这个示例，请重新选择。');
  const batch = ++session;
  const frames = [];
  try {
    for (const [i, base] of item.sources.entries()) {
      if(onlyFrame!==undefined&&i!==onlyFrame)continue;
      const img = await decodeImage(base, signal);
      if (signal?.aborted) throw new DOMException('已取消打开示例', 'AbortError');
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      frames.push({
        id: 'example-' + item.id + '-' + batch + '-' + (i + 1),
        name: item.title + (item.sources.length > 1 ? ' ' + (i + 1) : '') + '.webp',
        width, height, canvas,
      });
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
      if (!ctx || ctx.isContextLost?.()) throw new Error('暂时无法读取示例，请关闭其他页面后重试。');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      if (ctx.isContextLost?.()) throw new Error('暂时无法读取示例，请关闭其他页面后重试。');
    }
    return frames;
  } catch (error) {
    for (const { canvas } of frames) canvas.width = canvas.height = 0;
    throw error;
  }
}
