/** Build the visitor surface as one offline file, without an extra
 * navigation menu. Never read account pages, a data directory or app.html. */
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import assert from 'node:assert/strict'
import {singleNavigation,offlineLinks} from './reader.mjs'
import {renderPortal} from '../product/web/portal.mjs'

const sha=(s,type='hex')=>createHash('sha256').update(s).digest(type)
const token=code=>"'sha256-"+sha(code,'base64')+"'"
const labels={'/':'产品','/examples':'成片案例','/help':'帮助','/privacy':'隐私与账户数据','/demo':'试用一段聊天'}
const code=fn=>'('+fn.toString()+')();'
const run=code(singleNavigation)
const inside=code(offlineLinks)
new Script(run)
new Script(inside)
function licenseNotice(){
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
 if(pkg.license==='UNLICENSED')return ''
 const terms=readFileSync(new URL('../LICENSE',import.meta.url),'utf8').trimEnd()
 assert.ok(terms.length>0)
 assert.doesNotMatch(terms,/--|[<>\0]/)
 return '\n<!--\n'+terms+'\n-->'
}
export function makeOffline(){
 const pages={},sources={},tokens=new Set([token(run)])
 for(const path of Object.keys(labels)){
   const key=path==='/'?'home':path.slice(1)
   const built=readFileSync(new URL('../dist/'+key+'.html',import.meta.url),'utf8')
   sources[key]=sha(built)
   // Keep the same actions and scripts; standalone readers have a different
   // support channel and no account or project data in this file.
   const input=['/help','/privacy'].includes(path)?renderPortal({path,offline:true}):built
   const script=input.match(/<script>([\s\S]+?)<\/script>/)?.[1]
   assert.ok(script&&input.includes(token(script)))
   // Only intercept authored anchors, never change the shipped application.
   const next=script+'\n;\n'+inside
   const source=input.replace('<script>'+script+'</script>','')
     .replace(/<a\b[^>]*>/g,a=>a.replace(/\s+target="[^"]*"/g,'')
       .replace(/href="(\/[a-z-]*(?:#[a-z0-9-]+)?)"/,'href="#ink-offline" data-local-route="$1"'))
     .replace(token(script),token(next))
   const html=source.replace('</body>',()=>'<script>'+next+'</script></body>')
   new Script(next)
   assert.ok(html.includes("connect-src 'none'")&&html.includes("form-action 'none'"),key)
   assert.ok(!/<form\b|<input[^>]*\btype\s*=\s*["']?(?:file|password|email)\b|<script[^>]*\bsrc=|<iframe|<meta[^>]+refresh|<a[^>]+\btarget="_top"|<img[^>]+src\s*=\s*["']https?:|\/\/127\.0\.0\.1|localhost:|\/api\/|data-verifying(?:>| )/i.test(html),key)
   assert.doesNotMatch(source,/<a\b[^>]*href="\//)
   assert.ok(!/fetch\s*\(|XMLHttpRequest|new WebSocket|indexedDB|localStorage|sessionStorage|\.cookie\s*=|new FileReader|navigator\.sendBeacon|navigator\.share\(/.test(next),key+' offline boundary')
   pages[path]=html
   tokens.add(token(next))
 }
 const payload=JSON.stringify({pages,labels,sources}).replaceAll('<','\\u003c')
 const csp="default-src 'none'; img-src blob: data:; font-src data:; frame-src 'self' data: blob:; script-src "+[...tokens].join(' ')+"; style-src 'unsafe-inline'; connect-src 'none'; media-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
 const html=`<!doctype html><html lang="zh-Hans">
<head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">${licenseNotice()}
<title>叠影 · 产品体验</title>
<style>
*{box-sizing:border-box}
html,body,main{width:100%;height:100%;margin:0}
body{max-height:100dvh;overflow:hidden;background:#f8f7f2;color:#191b18;font:16px/1.6 -apple-system,system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
main{position:relative}
iframe{display:block;position:absolute;inset:0;width:100%;height:100%;border:0;background:#f8f7f2}
iframe.park{visibility:hidden;pointer-events:none}
dialog{width:min(420px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;color:#191b18;background:#fffefa;border:0;border-radius:18px;padding:25px;box-shadow:0 16px 70px #15151336}
dialog::backdrop{background:#20211fa6}
h2{margin:0;font-size:1.4rem;letter-spacing:-.02em}
p{overflow-wrap:anywhere;margin:10px 0}
small{display:block;color:#4b4f49;line-height:1.55}
dialog div{display:flex;gap:10px;justify-content:flex-end;margin-top:22px;flex-wrap:wrap}
a,button{display:inline-flex;align-items:center;min-height:44px;font:inherit;color:inherit;text-decoration:none;padding:9px 16px;font-weight:620;line-height:1.4;border-radius:11px;background:#f0efe9;border:0;cursor:pointer}
a,#trySample{background:#191b18;color:#fffefa}[hidden]{display:none!important}
a:focus-visible,button:focus-visible{outline:3px solid #2c478f;outline-offset:2px}
noscript{display:block;width:min(90%,460px);margin:8vh auto}
@media(prefers-reduced-motion:no-preference){dialog[open]{animation:press-in .2s cubic-bezier(.19,.82,.19,1)} @keyframes press-in{from{transform:translateY(10px);opacity:.6}} button:active,a:active{transform:translateY(1px)}}
</style></head><body><main>
<noscript>请在桌面浏览器中打开此文件并启用 JavaScript，开始体验摄影社示例。</noscript>
</main>
<dialog id="fullVersion" aria-labelledby="fullTitle"><h2 id="fullTitle">启动叠影工作台</h2><p>请打开配套压缩包中的《快速开始》（START-HERE.txt），启动叠影并登录账户，即可导入自己的截图。</p><small>此处提供摄影社示例的编辑和下载。</small><div><button id="closeFull" type="button">返回</button><button id="trySample" type="button">试用一段聊天</button></div></dialog>
<dialog id="saveBox" aria-labelledby="saveTitle" aria-describedby="saveText"><h2 id="saveTitle">保存示例成片</h2><p id="saveText"></p><small>选择保存，将成片下载到本机。</small><div><button id="cancelSave" type="button">取消</button><a id="saveExample" download>保存到本机</a></div></dialog>
<script id="pages" type="application/json">${payload}</script><script>${run}</script></body></html>
`
 assert.equal((html.match(/<\/script>/g)||[]).length,2)
 assert.ok(!html.includes('allow-same-origin')&&!html.includes('allow-popups'))
 return html
}
if(import.meta.main){
 const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
 const filename='Scrollink-'+version+'-Preview.html'
 const dest=resolve(process.argv[2]||fileURLToPath(new URL('./'+filename,import.meta.url)))
 assert.equal(dest.split(/[\\/]/).at(-1),filename)
 const html=makeOffline()
 writeFileSync(dest,html)
 console.log('Offline sample',Buffer.byteLength(html),sha(html))
}
