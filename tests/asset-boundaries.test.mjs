import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
const digest=x=>createHash('sha256').update(x).digest('hex')
function normalized(file){
 const bytes=readFileSync(new URL('../'+file,import.meta.url))
 return /\.(?:js|mjs|css|html|svg)$/.test(file)?bytes.toString('utf8').replace(/\r\n?/g,'\n'):bytes
}
// These hashes lock *fixtures*, not implementation files. Changes to layout,
// account handling, project persistence and exports must satisfy executable
// contracts, the contracts exercised below.
const baseline={
  "product/client/assets/proof-1.webp": "969eaa9425f7e5d8ae35801c572a757178ae86a47c40202984effbe9be1d02c6",
  "product/client/assets/proof-2.webp": "9bd54fa6d421dfba54d9952569aada6830074293c0705788301ba09d825f7cc0",
  "product/client/assets/proof-3.webp": "65af77db23886bee51e6f304bbb68fffba3800c3deacb0ea509923f24d8a4abd",
  "product/client/assets/club-1.webp": "1a2ce0d4fa9902744b3301e7cf9008d2044bd99f3070903f65eb6ea11276f062",
  "product/client/assets/club-2.webp": "5dd52f29f7a8dc2fab858518e068e438ecec2e3ecdf1889bd51073ffadb083a1",
  "product/client/assets/club-3.webp": "7d053d630bbe303e8bd7d7973287774c6688fa70c9b18c6ceec188d2e58831b2",
  "product/client/assets/demo-1.webp": "e33f254b76443466488f4da1de517a496519d30df92772f7ece3dffd5ffd223d",
  "product/client/assets/demo-2.webp": "32081706ae2cecdfb36a371fb052b5f95e074515bce43d470a31c2e796acbbbd",
  "product/client/assets/demo-3.webp": "81bc406c37e5c315531c65c24d42ebb92dd7b2a07f0a64933092d729087d7402",
  "product/client/assets/demo-long.webp": "8119a123b449ceb7ddf1113f260046a3dd3af4a3caeee91d28603083da709899",
  "product/client/assets/ticket.webp": "de32eb0c2d1310b916148f782c9d88719b42d7517d6d69b20a08a07558e2aa25",
  "product/client/assets/walk-1.webp": "cd3f4b493bf7f046b48fdad0bda0a8af1c1bca0712e15ef594d6f31ed70e124a",
  "product/client/assets/walk-2.webp": "d51ce827cb38ba8802b9ac0487af9e47b96d50d02f7d0a98bf52e16f96b4cb69",
  "product/client/assets/walk-3.webp": "6a8d3f7d3646b2a35af02b75fc53275ba52c1ad65e2e8a92fbcadaa17a51e7aa",
  "product/client/assets/walk-4.webp": "e647a52d703cf0973fe4b8c92db5fa61277103f8b17c85a40e536e655fbdb27e",
  "product/client/assets/mark.svg": "f4cb35eac0b79496b13b9dd5e50edda7a64f9c1ceb95ddc3ae48fc5265fa62cc",
  "product/web/case-1.png": "67c0f1ac28d44f0438b6ce804a061026cf678bf83f5eec837bf5dd73100e0787",
  "product/web/case-2.png": "e93bd3358d70d6fed60311bc4cee77e77f2844fad7bfdb0971f18f643213218e",
  "product/web/case-3.png": "08194c3bde72a2b8c3a47ccec4d959d1699c7a4dd3947b9f3d9276c4c5196093",
  "product/web/show-after.png": "663aaec3361d18cf663a0161a840ef5114dd0c82f1de0ef275fe56e0d7f54f47",
  "product/web/show-before.webp": "1a2ce0d4fa9902744b3301e7cf9008d2044bd99f3070903f65eb6ea11276f062"
}
test('Fixtures: bundled examples and original comparison pairs match the reviewed images',()=>{
 for(const [path,hash] of Object.entries(baseline)) assert.equal(digest(normalized(path)),hash,path)
})
const states=['examples','member-examples','trial-examples','trial-member-examples']
test('all four cases carry the precise three exported PNGs, never decorated replacements',()=>{
 const expected=[1,2,3].map(i=>baseline['product/web/case-'+i+'.png'])
 for(const state of states){
  const html=normalized('dist/'+state+'.html')
  const actual=Array.from(html.matchAll(/data:image\/png;base64,([+a-zA-Z0-9\/=]+)/g),m=>digest(Buffer.from(m[1],'base64')))
  assert.deepEqual(actual,expected,state)
 }
})
test('one shared colour, type and timing system; no account or local imagery embedded on public pages',()=>{
 const tokens=normalized('product/web/ink.css').trim()
 const docs=['home','member','demo','member-demo','workspace',...['','trial-','member-','trial-member-'].flatMap(prefix=>['examples','help','privacy'].map(page=>prefix+page))]
 assert.equal(docs.length,17)
 for(const name of docs){
  const html=normalized('dist/'+name+'.html')
  assert.ok(html.includes(tokens),name+' ink.css')
  if(name==='workspace'){
   assert.ok(html.includes('data-runtime="site" data-verifying'))
   continue
  }
  assert.ok(!html.includes('/api/session')&&!html.includes('type="file"')&&!/[\w.+-]+@example\.invalid/i.test(html),name)
  if(!name.startsWith('trial-'))assert.ok(!html.includes('@example.invalid'),name)
  assert.ok(html.includes("connect-src 'none'"))
 }
})
test('page-specific style and interactions only enhance /examples',()=>{
 const css=normalized('product/web/proof.css').trim()
 const js=normalized('product/web/proof.js').trim()
 assert.ok(css.length>100&&js.length>40)
 for (const k of states) {
   const html=normalized('dist/'+k+'.html')
   assert.ok(html.includes(css)&&html.includes(js))
   assert.equal((html.match(/data:image\/png;base64,/g)||[]).length,3)
 }
})
