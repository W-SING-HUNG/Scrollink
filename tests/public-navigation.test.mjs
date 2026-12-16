/**
 * Ordinary public-site journeys, run against the compiled pages.
 * The accounts, contact strings and transport are synthetic; no mail leaves.
 */
import test from 'node:test'
import {strict as assert} from 'node:assert'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createSite} from '../server/app.mjs'
import {email,pilot,register,makePassword} from './fixture.mjs'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const paths=['/','/examples','/help','/privacy']
const office='team+support@example.org'

test('complete visitor round trip from the real landing links, without assigning a visitor account',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const visitor=f.browser()
  const home=await visitor.request('/')
  for(const path of paths.slice(1))assert.ok(home.html.includes('href="'+path+'"'),path+' should have its own website link')
  for(const path of paths){
    const r=await visitor.request(path)
    assert.equal(r.status,200)
    assert.ok(!r.headers.has('Set-Cookie'))
    assert.ok(r.headers.get('Content-Type').startsWith('text/html'))
    assert.ok(r.headers.get('X-Robots-Tag').includes('noindex'))
    assert.ok(!/data-runtime="site"|name="csrf"|type="file"|<form\b/.test(r.html))
    assert.ok(!/mailto:|@example\.invalid/.test(r.html),'only a configured public contact can be displayed')
    if(path==='/help')assert.ok(r.html.includes('id="contact"'))
    if(path==='/privacy')assert.ok(r.html.includes('id="account"'))
  }
  for(const path of ['/account','/app'])assert.equal((await visitor.request(path)).location,'/login')
  assert.equal((await visitor.request('/api/session')).status,401)
  assert.deepEqual(f.messages,[])
  assert.deepEqual(f.events,[])
})

test('an operator may publish a separate role address on Help only; never mailed by the website',async t=>{
  const f=await pilot({publicSupport:office})
  t.after(()=>f.site.close())
  const b=f.browser()
  async function visit(){
    for(const path of paths){
      const r=await b.request(path)
      assert.equal(r.status,200)
      if(path==='/help'){
        assert.ok(r.html.includes('href="mailto:'+office+'"'))
        assert.ok(r.html.includes('>'+office+'</a>'))
      }else assert.ok(!r.html.includes(office))
      assert.ok(!r.html.includes('<!--SCROLLINK_CONTACT-->'))
      assert.ok(!r.html.includes(email))
    }
  }
  await visit()
  assert.equal(f.messages.length,0)
  await register(f,b,email,makePassword())
  const before=f.messages.length
  await visit()
  assert.equal(f.messages.length,before)
})

test('loopback trial has its own support directions and no published email link',async t=>{
  let deliveries=0
  const origin='http://127.0.0.1:4391'
  const site=await createSite({origin,trial:true,secret:randomBytes(48).toString('base64url'),
    directory:':memory:',permit:()=>false,deliver:async()=>{deliveries++},publicSupport:office})
  t.after(()=>site.close())
  for(const path of paths.slice(1)){
    const res=await site.fetch(new Request(origin+path))
    assert.equal(res.status,200)
    const body=await res.text()
    const compiled=read('dist/trial-'+path.slice(1)+'.html')
    assert.equal(body===compiled.replace('<!--SCROLLINK_CONTACT-->',''),true)
    assert.ok(!body.includes(office)&&!body.includes('mailto:'))
    if(path==='/help')assert.ok(body.includes('example.invalid'))
  }
  assert.equal(deliveries,0)
})

test('reading public pages is not a workbench activity receipt; an idle visitor still gets help',async t=>{
  let now=Date.now()
  const f=await pilot({clock:()=>now})
  t.after(()=>f.site.close())
  const b=f.browser()
  await register(f,b,email,makePassword())
  const first=JSON.parse((await b.request('/api/session')).html)
  now=first.idleExpiresAt-180000
  assert.ok((await b.request('/help')).html.includes('href="/account"'))
  assert.equal(JSON.parse((await b.request('/api/session')).html).idleExpiresAt,first.idleExpiresAt)
  now=first.idleExpiresAt+1000
  const help=await b.request('/help')
  assert.equal(help.status,200)
  assert.ok(help.html.includes('href="/login"')&&help.html.includes('id="contact"'))
  assert.equal((await b.request('/app')).location,'/login')
  assert.equal((await b.request('/account')).location,'/login')
})

test('live editor help links contain no search, project data or credentials and leave the editor open',()=>{
  const workspace=read('dist/workspace.html')
  const links=Array.from(workspace.matchAll(/<a\b[^>]*href="(\/(?:help|privacy)(?:#(?:account|contact))?)"[^>]*>/g))
  for(const path of ['/help','/help#contact','/privacy#account']){
    const tag=links.find(m=>m[1]===path)?.[0]
    assert.ok(tag,'missing '+path)
    assert.match(tag,/target="_blank"/)
    assert.match(tag,/rel="noopener noreferrer"/)
  }
})
