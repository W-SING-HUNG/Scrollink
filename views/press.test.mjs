// Normal rendering only: no real identity, credentials, storage, SMTP or network.
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {renderAccount,renderProblem} from './account.mjs'
import {titles} from './account-copy.mjs'
import {proofArt} from './account-art.mjs'
const css=readFileSync(new URL('./account.css',import.meta.url),'utf8')
const all=Object.keys(titles)
test('Each account step has one non-interactive proof, independent of who is signing in',()=>{
 for(const step of [...all,'problem']){
  const art=proofArt(step)
  assert.match(art,/class="proof-art" aria-hidden="true"/)
  assert.ok(art.includes('focusable="false"'))
  assert.doesNotMatch(art,/<(?:input|script|button|foreignObject|a |use )|href=|tabindex=/i)
  assert.equal(art.match(/class="blind"/g)?.length,2)
  for(const trial of [false,true]){
   const html=step==='problem'?renderProblem({status:503,trial}):renderAccount({step,trial,email:'test@example.invalid',name:'本机示例'})
   assert.equal(html.split(art).length,2)
   assert.ok(!art.includes('example.invalid')&&!art.includes('本机示例'))
   assert.ok(html.indexOf('<main>')<html.indexOf(art)&&html.indexOf(art)<html.indexOf('<h1'))
   assert.equal(html.match(/<h1\b/g)?.length,1)
   assert.ok(Buffer.byteLength(html)<52000,'account page budget: '+step)
  }
 }
})
test('Showing a password drives both ink strips solely through existing presentation state',()=>{
 assert.match(css,/input\[id\$="password"\]\[type="text"\]\) \.blind/)
 assert.match(css,/input\[id\$="password"\]\[type="text"\]\) \.look/)
 assert.doesNotMatch(css,/input\[value|:user-valid|:user-invalid|\.proof-art[^{}]*[^a-z-]content:/)
 assert.match(css,/@media\(prefers-reduced-motion:no-preference\)\s*\{\s*@media\(forced-colors:none\)/)
 assert.doesNotMatch(css,/\binfinite\b|:focus-within\s*\{\s*transform:/)
 assert.doesNotMatch(css,/@import\b|url\(\s*['"]?https?:/i)
 assert.ok(!proofArt('login').includes('#b9f6ce')&&proofArt('changed').includes('#b9f6ce'))
})
test('The login page leads into private editing and distinguishes manual saves from cloud sync',()=>{
 const intro=renderAccount({step:'login'})
 assert.ok(intro.includes('处理自己的截图')&&intro.includes('项目需手动保存'))
 assert.ok(intro.includes('不随账户同步')&&!intro.includes('type="file"'))
 assert.ok(renderAccount({step:'signup'}).includes('受邀邮箱'))
 assert.ok(renderAccount({step:'login',trial:true}).includes('启动窗口'))
 assert.ok(renderAccount({step:'account'}).includes('下载加密项目文件'))
})
test('Registration shows the current stage without submitting or linking an incomplete form',()=>{
 const steps=['signup','create','verify']
 for(const step of all){
  const html=renderAccount({step})
  const progress=html.match(/<ol class="join-route".*?<\/ol>/)?.[0]
  if(!steps.includes(step)){assert.equal(progress,undefined);continue}
  assert.ok(progress)
  assert.equal(progress.match(/aria-current="step"/g)?.length,1)
  assert.equal(progress.match(/<li\b/g)?.length,3)
  assert.ok(progress.includes('aria-current="step">'+['填写邮箱','设置密码','验证邮箱'][steps.indexOf(step)]))
  assert.doesNotMatch(progress,/<(?:a\b|button|input|form)/)
 }
})

test('Attention stays on the problem when a page needs a correction',()=>{
 const html=renderAccount({step:'verify',error:'请核对最新验证码。',errorField:'code'})
 assert.ok(html.includes('class="notice problem" role="alert"'))
 assert.ok(html.includes('aria-describedby="code-hint error"'))
 assert.ok(css.includes('.folio:has(.notice.problem) :is(.plate,.proof-seal)'))
 assert.ok(css.includes('[data-step=problem] .proof-art :is(.plate,.proof-seal){animation:none}'))
 assert.doesNotMatch(css,/text-overflow:\s*ellipsis/)
})

test('Account forms reserve scrollbar width when validation or help adds height',()=>{
 assert.match(css,/html\{scrollbar-gutter:stable\}/)
 assert.match(css,/@media\(min-width:730px\)\s*\{\s*html\{scrollbar-gutter:stable both-edges\}/)
 assert.match(css,/@supports not \(scrollbar-gutter:stable\)\{html\{overflow-y:scroll\}/)
 assert.doesNotMatch(css,/(?:html|body)\s*\{[^}]*overflow(?:-y)?:\s*(?:hidden|clip)/)
})
