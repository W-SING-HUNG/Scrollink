/** Positive-path acceptance for the markup actually served by createSite.
 * This is deliberately not a second HTTP API test: submit only real controls
 * found on the current document, including independent "forgot" form owners.
 * All data, delivery and cookies live inside an isolated test process. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pilot, makePassword } from '../tests/fixture.mjs'

function attr(tag, key) {
  return tag.match(new RegExp('\\s' + key + '="([^"]*)"'))?.[1]
    ?.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
}
function formDocument(tab,site) {
  let page
  const heading = value => {
    assert.equal(page.status,200)
    assert.equal(page.heading,value)
    assert.equal(page.headers.get('Referrer-Policy'),'same-origin')
  }
  function contains(text) { return page.html.includes(text) }
  const open = async (path, expected) => {
    if (page) assert.ok(contains('href="'+path+'"'), 'link is present: '+path)
    page=await tab.request(path)
    if (expected) heading(expected)
    else assert.equal(page.status,200)
  }
  async function submit(action, entries, expected) {
    const match=Array.from(page.html.matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi))
      .filter(([,tag])=>attr(tag,'action')==='/auth/'+action)
    assert.equal(match.length,1,'form present once: '+action)
    const [,tag,body]=match[0]
    assert.equal(attr(tag,'method'),'post')
    const id=attr(tag,'id')
    const enabledSubmit=t=>attr(t,'type')==='submit'&&!/\sdisabled\b/.test(t)
    const inside=(body.match(/<button\b[^>]*>/g)||[]).filter(t=>enabledSubmit(t)&&!attr(t,'form'))
    const outside=(page.html.match(/<button\b[^>]*>/g)||[]).filter(t=>id&&enabledSubmit(t)&&attr(t,'form')===id)
    assert.equal(inside.length+outside.length,1,'one unambiguous submit path: '+action)
    const entry = new Map(Object.entries(entries))
    const post=new URLSearchParams()
    for(const el of body.match(/<input\b[^>]*>/g)||[]) {
      const name=attr(el,'name'),type=attr(el,'type')
      if(!name||/\sdisabled\b/.test(el)) continue
      assert.ok(!post.has(name),'no duplicate successful control')
      if(type==='checkbox'){
        const checked=entry.has(name)?entry.get(name):/\schecked\b/.test(el)
        if(checked)post.append(name,attr(el,'value')||'on')
        entry.delete(name)
        continue
      }
      const editable=type!=='hidden'&&!/\sreadonly\b/.test(el)
      const val=editable&&entry.has(name)?entry.get(name):attr(el,'value')??''
      if(editable)entry.delete(name)
      if(/\srequired\b/.test(el))assert.ok(typeof val==='string' && val.length>0,'required value present: '+name)
      if(attr(el,'minlength'))assert.ok(val.length>=Number(attr(el,'minlength')))
      if(attr(el,'maxlength'))assert.ok(val.length<=Number(attr(el,'maxlength')))
      if(name==='code')assert.ok(/^[0-9]{6}$/.test(val),'mail accepted by the native code field')
      post.append(name,val)
    }
    assert.equal(entry.size,0,'all supplied values correspond to editable controls')
    assert.ok(post.has('csrf'))
    if(action==='toforgot')assert.deepEqual([...post.keys()].sort(),['csrf','email'])
    page=await tab.request(attr(tag,'action'),{method:'POST',body:post})
    if(expected==='/app'){
      assert.equal(page.status,303)
      assert.equal(page.location,'/app')
      page=await tab.request(page.location)
      assert.equal(page.status,200)
      assert.ok(contains('data-runtime="site" data-verifying'))
    } else if (expected==='验证邮箱'||expected==='重设登录密码') {
      const route=expected==='验证邮箱'?'/verify':'/reset'
      assert.equal(page.status,303,'verification follows POST with a safe, reloadable location')
      assert.equal(page.location,route,'the address bar contains only the page path')
      const mailCount=site.messages.length
      page=await tab.request(route)
      heading(expected)
      const resendBefore=Number(page.html.match(/data-resend="(\d+)"/)?.[1])
      assert.ok(Number.isFinite(resendBefore))
      page=await tab.request(route)
      heading(expected)
      const resendAfter=Number(page.html.match(/data-resend="(\d+)"/)?.[1])
      assert.ok(resendAfter<=resendBefore)
      assert.equal(site.messages.length,mailCount,'refreshing never requests another mail')
    } else if (['reset','change','logout','others'].includes(action)) {
      // Confirmed one-shot actions also use PRG. Test the HTML that a
      // no-script visitor sees and a second GET, not just the redirect.
      const target=action==='logout'?'/login':action==='others'?'/account':'/changed'
      assert.equal(page.status,303,'confirmed '+action+' must not repeat on refresh')
      assert.equal(page.location,target)
      const before=site.messages.length
      page=await tab.request(target)
      heading(expected)
      const refreshed=await tab.request(target)
      if(target==='/changed'){
        assert.ok(contains('data-lock-workspace'))
        assert.equal(refreshed.status,303)
        assert.equal(refreshed.location,'/login')
      }else{
        assert.equal(refreshed.status,200)
        assert.equal(refreshed.heading,expected)
        assert.ok(contains('class="notice" role="status"'))
        assert.ok(!refreshed.html.includes('class="notice" role="status"'))
        assert.ok(!refreshed.html.includes('data-lock-workspace'))
      }
      assert.equal(site.messages.length,before,'refresh never repeats the confirmed operation')
    } else heading(expected)
  }
  async function account(){
    // The editor needs JS, but a signed-in visitor must still have a way out.
    const fallback=/<noscript>([\s\S]*?)<\/noscript>/.exec(page.html)?.[1]||''
    assert.ok(fallback.includes('href="/account"'),'workbench exposes its account link without JS')
    await open('/account','我的账户')
  }
  return {open,submit,contains,account,async inUse(){return (await tab.request('/api/session')).status===200}}
}

async function enroll(site,ui,email,password,remember){
  await ui.open('/signup','创建叠影账户')
  await ui.submit('identify',{email},'设置登录密码')
  assert.ok(ui.contains(email))
  await ui.submit('signup',{password,remember},'验证邮箱')
  assert.ok(ui.contains('data-resend='))
  assert.equal(await ui.inUse(),false)
  await ui.submit('verify',{code:site.otp(email,'email-verification')},'/app')
  assert.equal(await ui.inUse(),true)
}
async function finishLogin(ui,email,password){
  await ui.submit('identify',{email},'输入密码')
  await ui.submit('login',{password},'/app')
  assert.equal(await ui.inUse(),true)
}
async function signOut(ui,email){
  await ui.open('/logout','退出登录？')
  assert.ok(ui.contains(email))
  assert.equal(await ui.inUse(),true,'opening a confirmation never exits')
  await ui.submit('logout',{},'登录叠影')
  assert.equal(await ui.inUse(),false)
  assert.ok(ui.contains('data-lock-workspace'))
  assert.equal(ui.contains(email),false)
}

test('real SSR, no script: register → sign out → new user → restore original account', async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  const ui=formDocument(site.browser(),site)
  const first='jo+proof@example.invalid', second='wu+proof@example.invalid'
  const a=makePassword(), b=makePassword()
  await ui.open('/')
  // The public site offers a no-login example and a separate account entrance.
  assert.ok(ui.contains('href="/demo"'))
  await ui.open('/login','登录叠影')
  await enroll(site,ui,first,a,false)
  assert.deepEqual([...site.ttl.values()],[0])
  await ui.account()
  await signOut(ui,first)
  await enroll(site,ui,second,b,true)
  assert.deepEqual([...site.ttl.values()],[604800])
  await ui.account()
  assert.ok(ui.contains(second)&&!ui.contains(first))
  await signOut(ui,second)
  await finishLogin(ui,first,a)
  await ui.account()
  assert.ok(ui.contains(first)&&!ui.contains(second))
  assert.equal(site.events.length,0)
})

test('real SSR, no script: forgot handoff → recovery → sign in → own account settings', async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  const ui=formDocument(site.browser(),site)
  const email='desk+reset@example.invalid'
  const after=makePassword()
  await ui.open('/login','登录叠影')
  await enroll(site,ui,email,makePassword(),false)
  await ui.account()
  await signOut(ui,email)
  await ui.submit('identify',{email},'输入密码')
  await ui.submit('toforgot',{},'找回登录密码')
  assert.ok(ui.contains('value="'+email+'"'),'email stays in the local form')
  await ui.submit('forgot',{},'重设登录密码')
  await ui.submit('reset',{code:site.otp(email,'forget-password'),newPassword:after},'密码已更新')
  assert.ok(ui.contains('data-lock-workspace'))
  await ui.open('/login','登录叠影')
  await finishLogin(ui,email,after)
  await ui.account()
  await ui.submit('others',{currentPassword:after},'我的账户')
  assert.equal(ui.contains('data-lock-workspace'),false)
  assert.equal(await ui.inUse(),true)
  await ui.open('/account/change','修改登录密码')
  await ui.submit('change',{currentPassword:after,newPassword:makePassword()},'密码已更新')
  assert.ok(ui.contains('data-lock-workspace'))
  assert.equal(await ui.inUse(),false)
  assert.equal(site.events.length,0)
})


test('real SSR: return through login after starting signup without requesting a second mail', async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  const ui=formDocument(site.browser(),site)
  const email='resume+proof@example.invalid',password=makePassword()
  await ui.open('/signup','创建叠影账户')
  await ui.submit('identify',{email},'设置登录密码')
  await ui.submit('signup',{password},'验证邮箱')
  assert.ok(ui.contains('用原邮箱和密码继续验证'))
  assert.equal(site.messages.length,1)
  await ui.open('/login','登录叠影')
  await ui.submit('identify',{email},'输入密码')
  await ui.submit('login',{password},'验证邮箱')
  assert.equal(site.messages.length,1)
  await ui.submit('verify',{code:site.otp(email,'email-verification')},'/app')
  assert.equal(await ui.inUse(),true)
  assert.equal(site.events.length,0)
})


test('real SSR: immediate no-script re-request is neutral through both cooldown pages', async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  const ui=formDocument(site.browser(),site)
  const email='repeat+proof@example.invalid'
  await ui.open('/signup','创建叠影账户')
  await ui.submit('identify',{email},'设置登录密码')
  await ui.submit('signup',{password:makePassword()},'验证邮箱')
  assert.equal(site.messages.length,1)
  await ui.submit('resend',{},'验证邮箱')
  assert.ok(ui.contains('已收到重发请求')&&!ui.contains('已发送至'))
  assert.equal(site.messages.length,1)
  await ui.submit('verify',{code:site.otp(email,'email-verification')},'/app')
  await ui.account()
  await signOut(ui,email)
  await ui.submit('identify',{email},'输入密码')
  await ui.submit('toforgot',{},'找回登录密码')
  assert.ok(ui.contains('项目密码独立设置，无法找回。'))
  await ui.submit('forgot',{},'重设登录密码')
  assert.equal(site.messages.length,2)
  await ui.submit('resend',{},'重设登录密码')
  assert.ok(ui.contains('已收到重发请求')&&!ui.contains('已发送至'))
  assert.equal(site.messages.length,2)
  await ui.submit('reset',{code:site.otp(email,'forget-password'),newPassword:makePassword()},'密码已更新')
  assert.ok(ui.contains('请用新密码重新登录'))
  assert.equal(await ui.inUse(),false)
  assert.equal(site.events.length,0)
})


test('real SSR: revisiting a verification step without a pending form explains the next action once',async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  for (const [old,route,hint] of [['/verify','/login','验证页已过期'],['/reset','/forgot','重设页已过期']]) {
    const tab=site.browser()
    await tab.request('/')
    await tab.request('/login')
    const back=await tab.request(old)
    assert.equal(back.status,303)
    assert.equal(back.location,route)
    const page=await tab.request(route)
    assert.equal(page.status,200)
    assert.ok(page.html.includes(hint)&&page.html.includes('role="alert"'))
    assert.ok(!page.html.includes('name="code"'))
    assert.ok(!(await tab.request(route)).html.includes(hint))
  }
  assert.equal(site.messages.length,0)
  assert.equal(site.events.length,0)
})
