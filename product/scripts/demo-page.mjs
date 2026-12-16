/** Build a bounded anonymous workspace from the actual capture, mask,
 * layout and encoder modules. The authenticated editor and its adapters
 * are intentionally not reachable through the demo import graph. */
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import {compile} from './bundle.mjs'
import {renderDemoBar} from '../web/navigation.mjs'

const dir=new URL('../client/',import.meta.url)
const read=name=>readFileSync(new URL(name,dir),'utf8').replace(/\r\n?/g,'\n')
const asset=(name,mime)=>'data:image/'+mime+';base64,'+readFileSync(new URL('assets/'+name,dir)).toString('base64')
const images=Object.fromEntries([1,2,3].map(i=>['club-'+i+'.webp',asset('club-'+i+'.webp','webp')]))
const css=`
*{box-sizing:border-box}
html{background:var(--ik-base);color:var(--ik-text);font:100%/1.5 var(--ik-ui);-webkit-text-size-adjust:100%}
body{height:100vh;height:100dvh;min-width:0;display:flex;flex-direction:column;margin:0}
button{font:inherit}button:not(:disabled){cursor:pointer}
#demo-root{flex:1;min-height:0;min-width:0;overflow:auto}
.demo-h1{position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden;margin:0}
.demo-wait{display:grid;justify-items:center;gap:12px;text-align:center;align-content:center;min-height:min(320px,80%);padding:24px;color:var(--ik-muted)}
.demo-wait a,.demo-wait button{color:var(--ik-proof);border:1px solid var(--ik-line);background:var(--ik-paper);border-radius:12px;padding:10px 20px;min-height:44px;font:inherit}
.demo-wait progress{max-width:100%;accent-color:var(--ik-accent)}
`
export function buildDemo({member=false}={}){
  const bar=renderDemoBar({member})
  const js=[
    "(()=>{'use strict';",
    'const __images='+JSON.stringify(images)+';',
    // A three-frame, 1688px sample always uses the lightweight comparator.
    "function __workerURL(){throw Error('Sample runs locally')}",
    bar.js,compile(read,'demo-boot.js'),'})();'
  ].join('\n')
  new Script(js)
  const hash=createHash('sha256').update(js).digest('base64')
  const policy="default-src 'none'; script-src 'sha256-"+hash+"'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; connect-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
  const title='试用一段聊天 · 叠影 Scrollink'
  const description='用周末摄影社的示例拼接三张聊天截图、替换头像、选择问答，并导出长图、分张或 PDF。'
  return `<!doctype html>
<html lang="zh-Hans" data-view="${member?'member':'visitor'}"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<title>${title}</title><meta name="description" content="${description}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<link rel="icon" href="${asset('mark.svg','svg+xml')}" type="image/svg+xml">
<style>${[read('../web/ink.css'),css,bar.css,read('demo-desk.css')].join('\n')}</style>
</head><body>${bar.html}<h1 class="demo-h1">试用一段聊天</h1>
<main id="demo-root" data-demo-entry="" aria-label="周末摄影社示例">
<noscript><style>.demo-wait.loading{display:none}</style><section class="demo-wait">启用 JavaScript 后可试用，或直接查看成片。<a href="/examples">看成片案例</a></section></noscript>
<section class="demo-wait loading" role="status"><span class="ik-mark" aria-hidden="true"></span>正在载入摄影社示例…<progress max="1" aria-label="检查两处拼接位置"></progress></section>
</main><template id="demo-error"><section class="demo-wait"><p role="alert">无法载入示例。请重新载入，或查看成片案例。</p><button type="button">重新载入</button> <a href="/examples">看成片案例</a></section></template><script>${js}</script></body></html>`
}
