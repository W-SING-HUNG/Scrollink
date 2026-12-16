/** Validate top-level navigation, editable samples and real account routes. */
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {legacyRoutes} from '../product/web/legacy.mjs'
import {publicCopy} from '../product/web/copy.mjs'
import {examples} from '../product/client/examples.js'
import {publicPath,publicRoutes,preparePublic} from '../server/public.mjs'
import {pilot,register,makePassword,email} from './fixture.mjs'

const modes=[false,true].flatMap(trial=>[false,true].map(member=>({trial,member})))
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
const markup=s=>s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
const strip=s=>markup(s).replace(/<[^>]*>/g,'').replace(/\s+/g,'')
const anchors=html=>Array.from(markup(html).matchAll(/<a\b[^>]*\bhref="([^"]+)"/g),m=>m[1])
const includes=(text,labels,location)=>labels.forEach(label=>assert.ok(text.includes(label),location+' / '+label))
const page=(path,{member,trial})=>read(path==='/'?'dist/'+(member?'member':'home')+'.html':publicPath(path,member,trial))
const menu=['/examples','/help']
const destinations=['/',...publicRoutes]
const old={
  '/start':'/demo','/stitch':'/demo#stitch','/redact':'/demo#redact',
  '/excerpt':'/demo?step=excerpt','/export':'/demo?step=export',
  '/tickets':'/help#export','/projects':'/help#projects','/access':'/help#login'
}

test('one menu at all widths, no repeated identity links; privacy and contact stay easy to reach',()=>{
  assert.deepEqual([...destinations].sort(),['/','/demo','/examples','/help','/privacy'])
  for(const mode of modes)for(const path of destinations){
    const html=page(path,mode),links=anchors(html)
    for(const url of links)assert.ok(!Object.hasOwn(old,url.split(/[?#]/)[0]),path+' should not promote '+url)
    const routes=new Set(['',...destinations,'/login','/app','/account','/signup','/forgot'])
    for(const url of links)assert.ok(routes.has(url.split(/[?#]/)[0]),path+' has unknown destination '+url)
    if(path==='/demo'){
      includes(links,['/',mode.member?'/app':'/login','/examples'],path)
      continue
    }
    const nav=Array.from(html.matchAll(/<nav\b[^>]*aria-label="主导航"[^>]*>([\s\S]*?)<\/nav>/g),m=>m[1])
    assert.equal(nav.length,1,path)
    for(const bar of nav){
      assert.deepEqual(anchors(bar),menu)
      assert.equal(strip(bar),'案例帮助')
    }
    const footer=html.split('<footer')[1].split('</footer>')[0]

    const header=html.split('<header')[1].split('</header>')[0]
    const bottom=[...(mode.member&&path!=='/'?['/account']:[]),'/help#contact','/privacy','#top']
    assert.deepEqual(anchors(footer),bottom,path)
    assert.ok(anchors(footer).every(href=>!anchors(header).includes(href)),path)
    const data=page('/privacy',mode)
    assert.ok(data.includes('id="account"')&&anchors(data).includes('#account'),path)
    if(path==='/'){
      const launch=html.split('class="get-started"')[1].split('</div>')[0]
      const visible=launch.replace(/<a\b[^>]* hidden[^>]*>[\s\S]*?<\/a>/g,'')
      assert.deepEqual(anchors(visible),[mode.member?'/app':'/demo'])
      assert.equal(links.filter(href=>href===(mode.member?'/app':'/login')).length,1)
    }
    if(path==='/')includes(links,['/demo',mode.member?'/app':'/login'],path)
    if(path==='/help'){
      const entry=html.split('<details id="start"')[1].split('</details>')[0]
      assert.ok(entry.includes('href="/demo"')&&entry.includes('编辑自己的截图'))
      assert.ok(entry.indexOf('href="/demo"')<entry.indexOf('编辑自己的截图'),'a guest can try immediately')
    }
  }
})

test('the three finished examples have direct links to their own editable selections',()=>{
  for(const mode of modes){
    const stories=publicCopy(mode).examples.sections
    assert.deepEqual(stories.map(s=>s.id),['gear','rain','group'])
    const html=page('/examples',mode)
    for(const [i,s] of stories.entries()){
      const block=html.split('<article id="'+s.id+'"')[1].split('</article>')[0]
      assert.ok(block.includes(s.alt))
      const edits=anchors(block).filter(url=>url.startsWith('/demo'))
      assert.deepEqual(edits,['/demo#cut-'+(1<<i)+'0'],s.id+' should open only its own answer even without the gallery switcher')
    }
    const demo=page('/demo',mode)
    assert.match(markup(demo),/<noscript>[\s\S]+?href="\/examples"[\s\S]+?<\/noscript>/)
    assert.ok(strip(demo).includes('虚构示例'))
  }
})

test('the four real workspace samples are findable without making a user earn an account',()=>{
  for(const mode of modes){
    const {help,privacy}=publicCopy(mode)
    const topics=Object.fromEntries(help.sections.map(s=>[s.id,[...s.body,...(s.steps||[]),s.note].join(' ')]))
    const full=Object.values(topics).join(' ')
    for(const sample of examples)assert.ok(full.includes(sample.title),sample.title)
    includes(topics.start,['虚构','已标好遮挡位置','选段','下载','工作台','自己的截图'],'demo')
    includes(topics.images,['精细调整','点同一行','不裁剪','接缝'],'alignment')
    includes(topics.export,['分组','相同头像可能来自不同用户','同意','姓名','票号','二维码','数字入场码','时间','地点','座位','用示例练习'],'review')
    includes(topics.download,['一段下载为 PNG','多段打包为 ZIP','图片型 PDF','A4','文字不可搜索'],'download')
    includes(topics.projects,['项目密码无法找回','需手动保存','当前浏览器','打开项目文件','确认能打开后','未遮挡的原图'],'projects')
    includes(topics.login,['登录密码','原账户','重新检查','保留原页面'], 'account')
    includes(privacy.sections.find(s=>s.id==='screenshots').body.join(' '),['步骤','匿名开关','选段','分隔样式','格式和页码','不含图片或账户资料','下载成品以保留最终编辑结果'],'sample preset')
    for(const file of ['help.js','cast.js','seams.js','projects.js']){
      const ui=read('product/client/'+file)
      const words={'help.js':['用示例练习','批量匿名'],'cast.js':['核对位置','代号'],'seams.js':['点同一行','不裁剪'],'projects.js':['下载项目文件','打开项目文件']}[file]
      includes(full,words,'Help')
      includes(ui,words,file)
    }
  }
})

test('eight old GET links reach one of two public documents and do not start a user session',async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  const b=site.browser()
  assert.deepEqual(legacyRoutes,old)
  assert.ok(Object.isFrozen(legacyRoutes))
  for(const member of [false,true]){
    if(member)await register(site,b,email,makePassword())
    const before=site.messages.length
    for(const [path,expected] of Object.entries(old)){
      const first=await b.request(path)
      assert.equal(first.status,302,path)
      assert.equal(first.location,expected,path)
      assert.ok(!first.headers.has('Set-Cookie'),path)
      // A fragment is browser-local. For these two aliases it must not
      // be replaced by a destination fragment in the HTTP redirect.
      if(['/excerpt','/export'].includes(path))assert.ok(!first.location.includes('#'),path)
      const [next,fragment]=expected.split('#')
      const target=await b.request(next)
      assert.equal(target.status,200,path)
      const body=markup(target.html)
      if(next==='/help')assert.ok(body.includes('<details id="'+fragment+'"'),path+' missing '+fragment)
      if(next.startsWith('/demo'))assert.ok(body.includes('href="'+(member?'/app':'/login')+'"'),path)
      assert.ok(!body.includes(email))
    }
    assert.equal(site.messages.length,before)
    assert.equal((await b.request('/api/session')).status,member?200:401)
  }
})

test('guest discovery stays separate from sign-up, reset, project backup and real personal projects',async t=>{
  const site=await pilot()
  t.after(()=>site.site.close())
  const b=site.browser()
  for(const path of ['/','/examples','/demo','/help','/privacy']){
    const response=await b.request(path)
    assert.equal(response.status,200)
    assert.equal(response.headers.has('Set-Cookie'),false,path)
  }
  assert.equal((await b.request('/app')).location,'/login')
  const guide=await b.request('/help')
  for(const path of ['/signup','/forgot','/login']){
    assert.ok(anchors(guide.html).includes(path),path)
    const result=await b.request(path)
    assert.equal(result.status,200)
    assert.ok(result.html.includes('name="email"'))
    assert.ok(!result.html.includes(email))
  }
  assert.equal(site.messages.length,0)
  const privacy=await b.request('/privacy')
  for(const id of ['screenshots','files','local','account'])assert.ok(privacy.html.includes('id="'+id+'"'),id)
  includes(anchors(privacy.html),['/help#projects','/help#contact'],'privacy')
  assert.equal((await b.request('/api/session')).status,401)
})

test('all public variants preserve optional support, identity and account/project data boundaries',()=>{
  const office='helpdesk@example.org' // inert display fixture; no mail transport
  for(const trial of [false,true])for(const configured of [false,true]){
    const render=preparePublic(read,{trial,publicSupport:configured?office:''})
    for(const member of [false,true])for(const path of destinations){
      const html=path==='/'?page(path,{member,trial}):render(path,member)
      const text=strip(html)
      const exposed=path==='/help'&&configured&&!trial
      assert.equal(html.includes('mailto:'),exposed,path+' / contact link')
      assert.equal(html.includes(office),exposed,path+' / contact address')
      assert.doesNotMatch(markup(html),/<form\b|<input\b[^>]*type=["']?(?:email|password|file)\b/i,path)
      assert.doesNotMatch(text,/限时折扣|永久(?:免费|保留|安全)|保证送达|保证匿名|百分百匿名|一键注销|自助销户|立即付费|免费注册|开放注册|不限人数|客服在线|全天客服|已提交工单|退款保证/,path)
      if(path==='/help'){
        includes(text,['复制反馈模板','当前登录密码','项目密码无法找回','打开项目文件'],path)
        includes(text,trial?['测试账户','本机收件箱','输入M']:['仅限受邀邮箱注册','原邀请渠道','最新邮件','仍未收到'],path)
      }
      if(path==='/privacy'){
        includes(text,['浏览器','账户状态','密码摘要','未遮挡的原图','账户备份不包含浏览器项目','暂未启用云同步','不影响已下载的文件'],path)
        includes(text,trial?['停止程序会清空测试收件箱']:['不支持自助注销','频率限制记录','网站托管和邮件服务'],path)
      }
    }
  }
})
