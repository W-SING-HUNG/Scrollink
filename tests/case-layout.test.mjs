/** Inspect case layout and the unchanged source assets. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { renderPortal } from '../product/web/portal.mjs'
import { publicCopy } from '../product/web/copy.mjs'

const read = n => readFileSync(new URL('../product/web/'+n, import.meta.url),'utf8')
const css=read('proof.css').trim(), js=read('proof.js').trim()
const modes=[false,true].flatMap(member=>[true,false].map(trial=>({member,trial})))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const imageHashes=[
 '67c0f1ac28d44f0438b6ce804a061026cf678bf83f5eec837bf5dd73100e0787',
 'e93bd3358d70d6fed60311bc4cee77e77f2844fad7bfdb0971f18f643213218e',
 '08194c3bde72a2b8c3a47ccec4d959d1699c7a4dd3947b9f3d9276c4c5196093'
]
const printHashes=[
 '969eaa9425f7e5d8ae35801c572a757178ae86a47c40202984effbe9be1d02c6',
 '9bd54fa6d421dfba54d9952569aada6830074293c0705788301ba09d825f7cc0',
 '65af77db23886bee51e6f304bbb68fffba3800c3deacb0ea509923f24d8a4abd'
]
test('The proof layer is added to examples only, on all four auth and trial variants',()=>{
 for(const mode of modes){
  for(const path of ['/help','/privacy','/examples']){
   const html=renderPortal({path,...mode}),on=path==='/examples'
   assert.equal(html.includes(css),on)
   assert.equal(html.includes(js),on)
   assert.equal(html.includes('class="proof-board case-set"'),on)
  }
 }
 assert.doesNotMatch(js,/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|innerHTML|eval|indexedDB|sendBeacon)\b/)
 assert.doesNotMatch(css,/url\s*\(\s*['"]?https?|@import|object-fit\s*:\s*cover|\binfinite\b/)
})
test('The primary 870 × 1160 image stays unaltered; the stand-alone caption and plate links do not cover it',()=>{
 for(const mode of modes){
  const html=renderPortal({path:'/examples',...mode})
  const figures=Array.from(html.matchAll(/<figure class="proof-board case-set">([\s\S]*?)<\/figure>/g),m=>m[1])
  assert.equal(figures.length,3)
  const sections=publicCopy(mode).examples.sections
  figures.forEach((s,i)=>{
   const picture=s.match(/<div class="proof-print">\s*<img width="870" height="1160" src="data:image\/png;base64,([^"]+)" alt="([^"]+)">\s*<\/div>/)
   assert.ok(picture)
   assert.equal(sha(Buffer.from(picture[1],'base64')),imageHashes[i])
   assert.equal(picture[2],sections[i].alt)
   const nav=s.match(/<nav class="case-strip"[^>]*>([\s\S]*?)<\/nav>/)[1]
   const links=[...nav.matchAll(/<a href="#([^"]+)" data-print="(\d)"([^>]*)>/g)]
   assert.equal(links.length,3)
   links.forEach(([,id,ordinal,attrs],j)=>{
    assert.equal(id,sections[j].id)
    assert.equal(Number(ordinal),j)
    assert.equal(attrs.includes('aria-current="true"'),j===i)
    assert.ok(attrs.includes(sections[j].title))
   })
   assert.match(s,/<figcaption class="case-key">[\s\S]*?<button class="zoom-print" type="button" hidden aria-haspopup="dialog"/)
   assert.equal((s.match(/<img /g)||[]).length,1)
  })
 }
 assert.match(css,/\.case-set \.zoom-print\s*\{position:static;/)
 assert.match(css,/\.case-set\:\:after\s*\{content:none\}/)
})
test('Three and only three full 3:4 contact prints; no duplicate full-size embeds',()=>{
 const thumbBytes=[...css.matchAll(/url\(data:image\/webp;base64,([a-zA-Z0-9+/=]+)\)/g)].map(m=>Buffer.from(m[1],'base64'))
 assert.equal(thumbBytes.length,3)
 for(const [i,b] of thumbBytes.entries()){
  assert.equal(b.toString('ascii',8,16),'WEBPVP8 ')
  assert.equal(b.readUInt16LE(26)&0x3fff,120)
  assert.equal(b.readUInt16LE(28)&0x3fff,160)
  assert.equal(sha(b),printHashes[i])
 }
 assert.ok(thumbBytes.reduce((s,b)=>s+b.length,0)<9000)
 const html=renderPortal({path:'/examples'})
 assert.equal(html.match(/data:image\/webp;base64/g).length,3)
 assert.equal(html.match(/data:image\/png;base64/g).length,3)
})

test('The contact stack delegates to the existing choice and opens the existing dialog. Image and link focus are established without a second late close handler.',()=>{
 const mock=(props={})=>Object.assign({
  handlers:{},focused:false,
  focus(options){this.focused=true;this.options=options},
  addEventListener(event,fn){this.handlers[event]=fn}
 },props)
 const dialog=mock(),seen=[],opened=[]
 const choices=[0,1,2].map(i=>({click:()=>seen.push(i)}))
 const sheets=choices.map((_,i)=>{
  const img=mock({classList:{add(){}},closest(){return null}})
  const zoom={hidden:false,click(){opened.push(i)}}
  const links=choices.map(()=>mock())
  return {links,img,querySelectorAll:()=>links,
   querySelector:selector=>selector==='.case-set'?panel:selector==='.proof-print img'?img:selector==='.zoom-print'?zoom:links[i]}
 })
 const group={querySelector:()=>dialog,querySelectorAll:selector=>selector==='.proof'?sheets:choices}
 runInNewContext(js,{document:{querySelector:()=>null}})
 const shifts=[]
 const rect={top:-129,height:446}
 const panel={getBoundingClientRect:()=>rect}
 const window={innerWidth:320,innerHeight:568,scrollBy:o=>shifts.push([o.top,o.behavior])}
 runInNewContext(js,{document:{querySelector:()=>group},window})
 const event={button:0,preventDefault(){this.prevented=true}}
 sheets[0].links[1].handlers.click({...event,ctrlKey:true})
 assert.deepEqual(seen,[])
 sheets[0].links[1].handlers.click(event)
 assert.equal(event.prevented,true)
 assert.deepEqual(seen,[1])
 assert.deepEqual(shifts,[[-135,'instant']])
 rect.top=45
 assert.equal(sheets[1].links[1].focused,true)
 assert.equal(sheets[1].links[1].options.preventScroll,true)
 sheets[1].links[1].handlers.keydown({...event,key:'ArrowDown'})
 rect.top=-50
 rect.height=589
 sheets[2].links[2].handlers.keydown({...event,key:'Home'})
 rect.height=446
 window.innerWidth=1322
 sheets[0].links[0].handlers.keydown({...event,key:'End'})
 sheets[2].links[2].handlers.keydown({...event,key:'ArrowRight'})
 assert.deepEqual(seen,[1,2,0,2,0])
 assert.deepEqual(shifts,[[-135,'instant']])
 sheets[0].img.handlers.click()
 assert.deepEqual(opened,[0])
 assert.equal(sheets[0].img.focused,true)
 assert.equal(sheets[0].img.options.preventScroll,true)
 assert.equal(dialog.handlers.close,undefined,'the contact sheet must not compete with the dialog close handler')
})
