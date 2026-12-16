/** Build only the behind-login workspace assets.
 * The server controls access to the result. Do not serve dist/ directly. */
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import {compile} from './bundle.mjs'
import assert from 'node:assert/strict'

assert.ok(process.argv.includes('--hosted')&&process.argv[2]?.endsWith('.html'),'Use npm run build')
const dir=fileURLToPath(new URL('../client/',import.meta.url))
const read=name=>readFileSync(resolve(dir,name),'utf8').replace(/\r\n?/g,'\n')
const images={}
for(const name of readdirSync(resolve(dir,'assets')).sort()){
  if(!/^[A-Za-z0-9._-]+\.(svg|webp)$/.test(name))throw Error('Unexpected asset: '+name)
  const mime=name.endsWith('.svg')?'image/svg+xml':'image/webp'
  images[name]='data:'+mime+';base64,'+readFileSync(resolve(dir,'assets',name)).toString('base64')
}

const worker=compile(read,'stitch-worker.js')
const app=compile(read,'app.js')
const code=[
  "(()=>{'use strict';",
  'const __images='+JSON.stringify(images)+';',
  'let __url;',
  'function __workerURL(){return __url||=URL.createObjectURL(new Blob(['+JSON.stringify(worker)+"],{type:'text/javascript'}))}",
  "addEventListener('pagehide',()=>{if(__url)URL.revokeObjectURL(__url);__url=null})",
  "for(const item of document.querySelectorAll('[data-embedded]'))item.src=__images[item.dataset.embedded]",
  app, '})();'
].join('\n')
new Script(code)
const hash=createHash('sha256').update(code).digest('base64')
// One source of truth for public, account and studio design tokens.
const css=[read('../web/ink.css')]
let html=read('index.html')
  .replace(/<link rel="stylesheet" href="([\w-]+\.css)">/g,(_,name)=>{css.push(read(name));return ''})
  .replace(/<link rel="preload" [^>]*>/,'')
  .replace('href="assets/mark.svg"','href="'+images['mark.svg']+'"')
  .replace(/src="assets\/([\w.-]+)"/g,(_,name)=>{
    assert.ok(images[name],'Missing inline image: '+name)
    return 'data-embedded="'+name+'"'
  })
  .replace(/<script type="module" src="app.js"><\/script>/,'')
  .replace(/content="default-src [^"]+"/,"content=\"default-src 'none'; script-src 'sha256-"+hash+"'; img-src blob: data:; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; worker-src blob:; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\"")
  .replace(/<\/head>/,()=>'<style>\n'+css.join('\n')+'\n</style>\n</head>')
  .replace(/<\/body>/,()=>'<script>'+code+'</script>\n</body>')
html=html.replace('<html lang="zh-Hans">','<html lang="zh-Hans" data-runtime="site" data-verifying>')
  .replace("connect-src 'none'","connect-src 'self'")
assert.ok(css.length>=5)
assert.ok(!/ (?:src|href)="(?!data:)|\burl\((?!data:font\/woff;base64,[A-Za-z\d+/]+=*\))/.test(html.split('<script>')[0]),'Unexpected external asset or document link in the workspace')
assert.ok(html.includes("script-src 'sha256-"+hash+"'"))
assert.equal((html.match(/<script>/g)||[]).length,1)
const output=resolve(process.argv[2])
assert.ok(output.endsWith('.html')&&output!==resolve(dir,'index.html'))
writeFileSync(output,html,'utf8')
console.log('Hosted HTML ready:',Buffer.byteLength(html),'bytes, SHA256',createHash('sha256').update(html).digest('hex'))
