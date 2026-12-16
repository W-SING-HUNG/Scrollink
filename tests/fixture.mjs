// Trusted local-only test setup. No delivery outside this process.
import {randomBytes} from 'node:crypto'
import {createSite} from '../server/app.mjs'
import {strict as assert} from 'node:assert'
export const origin='https://pilot.example.invalid'
export const email='studio@example.invalid'
export const makePassword=()=>randomBytes(24).toString('base64url')
export async function pilot({secret=randomBytes(48).toString('base64url'),directory=':memory:',permit=email=>email.endsWith('@example.invalid'),...options}={}){
  const messages=[],events=[]
  const site=await createSite({...options,origin,directory,secret,permit,deliver:async m=>messages.push(m),onFailure:(...e)=>events.push(e)})
  const ttl=new Map()
  function browser(){
    const jar=new Map()
    let csrf=''
    const request=async(path,opts={})=>{
      const headers=new Headers(opts.headers)
      if(jar.size)headers.set('Cookie',[...jar.entries()].map(x=>x.join('=')).join('; '))
      if(opts.method==='POST'&&!headers.has('Origin'))headers.set('Origin',origin)
      const r=await site.fetch(new Request(origin+path,{...opts,headers}))
      for(const c of r.headers.getSetCookie()){
        const [key,val]=c.split(';')[0].split('=')
        if(!val||/Max-Age=0(;|$)/.test(c))jar.delete(key)
        else jar.set(key,val)
        if(key.includes('session_token'))ttl.set(key,Number(c.match(/Max-Age=(\d+)/)?.[1]||0))
      }
      const html=await r.text()
      const field=html.match(/name="csrf" value="([a-f0-9]+)"/)
      if (field) csrf=field[1]
      await site.flush()
      return {status:r.status,location:r.headers.get('location'),headers:r.headers,html,heading:html.match(/<h1 id="page-heading">([^<]+)/)?.[1]}
    }
    const post=(path,body={})=>request('/auth/'+path,{method:'POST',body:new URLSearchParams({...body,csrf})})
    return {request,post}
  }
  const otp=(email,type)=>messages.filter(m=>m.email===email&&m.type===type).at(-1)?.otp
  return {site,browser,events,messages,otp,ttl}
}
export async function register(f,b,username,pass,remember=false){
  const s=await b.request('/signup')
  assert.equal(s.heading,'创建叠影账户')
  const p=await b.post('identify',{email:username,flow:'signup'})
  assert.equal(p.heading,'设置登录密码')
  const m=await b.post('signup',{email:username,password:pass,remember:remember?'yes':''})
  assert.equal(m.status,303)
  assert.equal(m.location,'/verify')
  assert.equal((await b.request(m.location)).heading,'验证邮箱')
  assert.equal((await b.request('/api/session')).status,401)
  const code=f.otp(username,'email-verification')
  assert.equal(!!code,true)
  const v=await b.post('verify',{email:username,code,remember:remember?'yes':''})
  assert.equal(v.location,'/app')
  assert.equal((await b.request('/api/session')).status,200)
}
export async function login(b,username,password,remember=false){
  assert.equal((await b.request('/login')).heading,'登录叠影')
  assert.equal((await b.post('identify',{email:username,flow:'login'})).heading,'输入密码')
  const result=await b.post('login',{email:username,password,remember:remember?'yes':''})
  assert.equal(result.location,'/app')
  assert.equal((await b.request('/api/session')).status,200)
}
