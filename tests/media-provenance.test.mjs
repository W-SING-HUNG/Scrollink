/** Check auditable media sources without opening the network or user inputs. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {approvedFiles,hash} from '../scripts/archive.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=path=>readFileSync(new URL('../'+path,import.meta.url))

test('Media inventory covers packaged images, type, inline visuals and their sources',()=>{
 const {files}=approvedFiles(root)
 const {schema,entries}=JSON.parse(read('docs/media-inventory.json'))
 assert.equal(schema,1)
 const expected=[...files.keys()].filter(p=>/\.(?:png|webp|svg)$/.test(p)||
  ['product/client/press.css','product/web/press.css','product/web/proof.css','product/web/hero-art.html'].includes(p))
 assert.deepEqual(entries.map(entry=>entry.path),expected)
 for(const entry of entries){
  assert.equal(hash(files.get(entry.path)),entry.sha256,entry.path)
  for(const p of entry.source)assert.ok(files.has(p),p)
 }
 assert.ok(read('product/web/show-before.webp').equals(read('product/client/assets/club-1.webp')))
 assert.ok(![...files.keys()].some(p=>/dinner\.jpg|\.(?:woff2?|ttf|otf)$/i.test(p)))
 const glyphs=['product/client/press.css','product/web/press.css'].map(p=>read(p).toString().match(/data:font\/woff;base64,([A-Za-z0-9+/=]+)/)?.[1])
 assert.ok(glyphs[0])
 assert.equal(glyphs[0],glyphs[1])
})

test('Fictional vector drawings have dimensions and no external resources',t=>{
 const temp=mkdtempSync(join(tmpdir(),'scrollink-drawings-'))
 t.after(()=>rmSync(temp,{recursive:true,force:true}))
 const out=join(temp,'新 样稿')
 const command=[join(root,'product/scripts/sample-art.cjs'),out]
 const result=spawnSync(process.execPath,command,{cwd:temp,encoding:'utf8'})
 assert.equal(result.status,0,result.stderr)
 const names=readdirSync(out).filter(x=>x.endsWith('.svg')).sort()
 assert.deepEqual(names,['club-1.svg','club-2.svg','club-3.svg','demo-1.svg','demo-2.svg','demo-3.svg','demo-long.svg','ticket.svg','walk-1.svg','walk-2.svg','walk-3.svg','walk-4.svg'])
 const illustration=read('docs/hotpot.svg').toString('base64')
 for(const name of names){
  const doc=readFileSync(join(out,name),'utf8')
  assert.match(doc,new RegExp('<svg [^>]*width="780" height="'+(name==='demo-long.svg'?3252:1688)+'"'))
  assert.doesNotMatch(doc,/<script|foreignObject|url\((?:https?:|\/\/)/i)
  for(const [,target] of doc.matchAll(/(?:xlink:)?href="([^"]*)"/g))
   assert.ok(target.startsWith('#')||target==='data:image/svg+xml;base64,'+illustration,name)
 }
 const dinner=JSON.parse(readFileSync(join(out,'dinner-geometry.json'),'utf8'))
 assert.equal(dinner.targetHeight,3252)
 assert.equal(dinner.faces.length,16)
 assert.deepEqual(dinner.offsets,[0,766,1564])
 assert.notEqual(spawnSync(process.execPath,command,{cwd:temp}).status,0)
})
