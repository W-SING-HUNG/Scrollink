// Ordinary successful user flow at the application's reverse-proxy boundary.
// No network, SMTP account, real person or production secret is used here.
import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {Readable} from 'node:stream'
import {gzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {listener} from '../server/network.mjs'
import {publicPath,publicRoutes} from '../server/public.mjs'
import {pilot,email,origin,makePassword,register} from './fixture.mjs'

test('canonical HTTPS behind a proxy, multi-cookie redirects and zero-body workspace sign-out survive the Node adapter',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const relay=listener({site:{fetch:f.site.fetch.bind(f.site)},origin})
  let forwarded=0,sessionSeen=false
  f.site.fetch=async request=>{
    const raw=Buffer.from(await request.arrayBuffer())
    const headers=Object.fromEntries(request.headers)
    headers.host=new URL(origin).host
    if(request.method==='POST')headers['content-length']=String(raw.length)
    const incoming=Object.assign(Readable.from(raw.length?[raw]:[]),{headers,method:request.method,url:new URL(request.url).pathname})
    const response=new Headers()
    let status,payload
    const outgoing={
      setHeader(name,value){for(const v of [].concat(value))response.append(name,v)},
      writeHead(value){status=value},
      end(value){payload=value}
    }
    await relay(incoming,outgoing)
    assert.equal(response.get('strict-transport-security'),'max-age=86400')
    assert.equal(Number(response.get('content-length')),payload.byteLength)
    if(response.getSetCookie().some(line=>line.includes('session_token=')&&!line.includes('Max-Age=0'))){
      sessionSeen=true
      assert.ok(response.getSetCookie().length>=2)
      for(const c of response.getSetCookie())assert.ok(/; Secure(?:;|$)/i.test(c)&&/; HttpOnly(?:;|$)/i.test(c))
    }
    forwarded++
    return new Response(payload,{status,headers:response})
  }
  const b=f.browser()
  for(const path of ['/',...publicRoutes]){
    const page=await b.request(path)
    assert.equal(page.status,200)
    assert.match(page.headers.get('cache-control'),/no-store/)
    assert.equal(page.headers.get('vary'),'Cookie')
  }
  await register(f,b,email,makePassword(),true)
  assert.equal(sessionSeen,true)
  assert.equal((await b.request('/app')).status,200)
  const out=await b.request('/api/logout',{method:'POST',headers:{'x-scrollink-action':'logout','sec-fetch-site':'same-origin'}})
  assert.equal(out.status,200)
  assert.equal(JSON.parse(out.html).ok,true)
  assert.equal((await b.request('/api/session')).status,401)
  assert.equal((await b.request('/login')).heading,'登录叠影')
  assert.equal(f.messages.length,1)
  assert.equal(forwarded,16)
  assert.deepEqual(f.events,[])
})

test('16 public variants stay self-contained within byte budgets, excluding the authenticated workbench',t=>{
  const pages=['dist/home.html','dist/member.html']
  for(const path of publicRoutes)for(const trial of [true,false])for(const member of [true,false])pages.push(publicPath(path,member,trial))
  assert.equal(new Set(pages).size,16)
  let largest=0,compressed=0
  for(const path of new Set(pages)){
    const file=readFileSync(path)
    const zipped=gzipSync(file,{level:6})
    assert.doesNotMatch(file.toString(),/<(?:script|img|iframe|source|audio|video)\b[^>]*\bsrc=["'](?:https?:)?\/\//i)
    assert.ok(file.length<=(path.endsWith('demo.html')?550:440)*1024,path)
    assert.ok(zipped.length<=300*1024,path)
    largest=Math.max(largest,file.length)
    compressed=Math.max(compressed,zipped.length)
  }
  t.diagnostic('max HTML '+largest+' bytes, max gzip-6 '+compressed+' bytes; not a network measurement')
})
