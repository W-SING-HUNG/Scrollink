// Regression probes for the public landing page. These inspect built artwork
// and the real fallback controller, not screenshots of any private project.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {runInNewContext} from 'node:vm'
import {buildHome} from '../product/scripts/site-home.mjs'
const file=s=>readFileSync(new URL('../product/'+s,import.meta.url),'utf8').replaceAll('\r','')

test('the embedded title face covers the literal landing headline and wordmark',()=>{
 const css=file('web/press.css')
 assert.equal(css,file('client/press.css'))
 const w=Buffer.from(css.match(/font\/woff;base64,([A-Za-z0-9+/=]+)/)[1],'base64')
 assert.ok(w.length<10000)
 assert.equal(w.subarray(0,4).toString(),'wOFF')
 let map
 for(let i=0;i<w.readUInt16BE(12);i++){
   const p=44+20*i
   if(w.subarray(p,p+4).toString()!=='cmap')continue
   const off=w.readUInt32BE(p+4),n=w.readUInt32BE(p+8),len=w.readUInt32BE(p+12)
   const raw=w.subarray(off,off+n)
   map=n<len?inflateSync(raw,{maxOutputLength:len}):raw
   assert.equal(map.length,len)
 }
 // Windows Unicode BMP, format 4. Reject missing glyph / .notdef.
 let t
 for(let i=0;i<map.readUInt16BE(2);i++){
   const p=4+8*i
   if(map.readUInt16BE(p)===3&&map.readUInt16BE(p+2)===1)t=map.subarray(map.readUInt32BE(p+4))
 }
 assert.equal(t.readUInt16BE(0),4)
 const seg=t.readUInt16BE(6)
 function glyph(code){
   for(let i=0;i<seg;i+=2){
     const start=t.readUInt16BE(16+seg+i)
     if(code<start||code>t.readUInt16BE(14+i))continue
     const delta=t.readInt16BE(16+2*seg+i)
     const a=16+3*seg+i, offset=t.readUInt16BE(a)
     if(!offset)return (code+delta)&65535
     const n=t.readUInt16BE(a+offset+2*(code-start))
     return n?(n+delta)&65535:0
   }
   return 0
 }
 const title=buildHome().match(/<h1>([\s\S]+?)<\/h1>/)[1].replace(/<[^>]+>/g,'')
 const chars=new Set([...title+'叠影Scrollink'])
 for(const letter of chars)assert.ok(glyph(letter.codePointAt(0))>0,'Missing '+letter)
 assert.equal(new Set([...chars].map(c=>glyph(c.codePointAt(0)))).size,chars.size)
})

test('the before-and-after viewer keeps just a useful static picture or a clear recovery step',()=>{
 const run=(originalOK,exportOK)=>{
   const make=extra=>({hidden:false,dataset:{},addEventListener(){},removeAttribute(){},...extra})
   const original=make({complete:true,naturalWidth:originalOK?780:0})
   const parts={
     drag:make(),photo:make(),before:make({querySelector:()=>original}),
     after:make({complete:true,naturalWidth:exportOK?780:0}),guide:make(),
     choices:make({querySelectorAll:()=>[make(),make(),make()]}),tip:make(),inspect:make()
   }
   const root=make({querySelector:k=>parts[k.slice(6)]})
   runInNewContext(file('web/showcase.js'),{document:{querySelector:()=>root}})
   for(const k of ['before','drag','guide','choices','inspect'])assert.equal(parts[k].hidden,true,k)
   return parts
 }
 const still=run(false,true)
 assert.equal(still.photo.hidden,false)
 assert.match(still.tip.textContent,/问答.*匿名后/)
 for(const ok of [false,true]){
   const unavailable=run(ok,false)
   assert.equal(unavailable.photo.hidden,true)
   assert.match(unavailable.tip.textContent,/加载失败.*刷新/)
 }
})
