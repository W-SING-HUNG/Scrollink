/**
 * Contracts for what a first-time visitor can learn and do. Keep the
 * documents in sync with real commands, not test-only product promises.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {publicCopy} from '../product/web/copy.mjs'
import {helpTopic} from '../product/client/help-topic.js'
import {helpResults,publicGuideFor} from '../product/client/help.js'
import {LIMITS} from '../product/client/imports.js'
import {renderAccount,renderProblem} from '../views/account.mjs'
import {titles} from '../views/account-copy.mjs'
import {publicPath} from '../server/public.mjs'
import {pilot,makePassword} from './fixture.mjs'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const flags=[false,true]
const modes=flags.flatMap(trial=>flags.map(member=>({trial,member})))
function section(page,id) {
  const found=page.sections.find(s=>s.id===id)
  assert.ok(found,page.title+': '+id)
  return found
}
const visible=s=>[s.title,...s.body,...(s.steps||[]),s.note||''].join(' ')
const has=(text,parts)=>parts.forEach(part=>assert.ok(text.includes(part),'Missing '+part))
const refs=html=>Array.from(html.matchAll(/<a class="resource" href="([^"]+)"([^>]*)>/g))

test('public copy: every audience has a complete, non-personal entry path',()=>{
  for(const mode of modes){
    const copy=publicCopy(mode)
    assert.deepEqual(Object.keys(copy).sort(),['examples','help','privacy'])
    assert.deepEqual(publicCopy({...mode,email:'ignore',name:'unused',project:'unused',search:'unused'}),copy)
    for(const page of Object.values(copy)){
      assert.ok(page.title.length<=12&&page.lead.length<=44)
      assert.equal(new Set(page.sections.map(s=>s.id)).size,page.sections.length)
      for(const s of page.sections){
        assert.ok(s.body.length&&s.title.length<=16)
        assert.match(s.id,/^[a-z][a-z-]*$/)
        if(!s.action)continue
        const [path,id]=s.action.href.slice(1).split('#')
        if(id)section(copy[path],id)
        else assert.ok(['account','app','demo','examples','login','signup'].includes(path))
      }
      assert.equal(page.next.href,page===copy.examples?'/demo':mode.member?'/app':'/login')
    }
    assert.equal(section(copy.help,'login').action.href,mode.member?'/account':'/signup')
    assert.equal(section(copy.help,'login').recovery?.href,mode.member?undefined:'/forgot')
    assert.equal(section(copy.help,'start').action.href,'/demo')
    assert.doesNotMatch(JSON.stringify(copy),/永久保留|保证送达|一键注销|自动识别所有|全天客服|已提交工单|已发送给客服/)
  }
})

test('examples: synthetic question and answer pairs have meaningful alternatives, not identity claims',()=>{
  const page=publicCopy().examples
  assert.ok(page.lead.includes('虚构'))
  assert.deepEqual(page.sections.map(s=>s.short),['器材','天气','合照'])
  const facts=[['A','手机','B','前景','引用'],['C','小雨照常','暴雨会改期','上午十点前'],['D','合照','先问过入镜的朋友','不露脸']]
  page.sections.forEach((s,i)=>{
    has(s.alt,facts[i])
    assert.ok(s.caption&&s.caption!==s.alt)
    assert.doesNotMatch(visible(s),/确认身份|识别出|知道是谁/)
  })
})

test('help: recovery, limits and output instructions match the on-screen actions',()=>{
  const {help}=publicCopy()
  const login=visible(section(help,'login'))
  has(login,['15 至 128','最长 7 天','最长 24 小时','60 分钟','原账户','重新检查','保留原页面'])
  const images=visible(section(help,'images'))
  has(images,['新建项目','选择截图','当前浏览器处理','PNG','JPG','WebP','HEIC','不裁剪',
    LIMITS.count+' 张',LIMITS.bytes/1048576+' MiB',(LIMITS.perImage/10000).toLocaleString('zh-CN')+' 万像素'])
  const exportCopy=visible(section(help,'export'))
  has(exportCopy,['相同头像可能来自不同用户','逐屏检查','封面','署名','按摘录分张','匿名','检查','应用选段'])
  has(visible(section(help,'start')),['预览整组问答','编辑这组'])
  has(visible(section(help,'download')),['50% 尺寸','下载 PNG','ZIP','下载记录','项目文件含未遮挡的原图','换格式'])
  has(visible(section(help,'profile')),['管理账户','退出叠影','修改或重设密码后，所有设备需要重新登录','结束当前浏览器的登录','切换账户'])
  const projects=section(help,'projects')
  has(projects.body[0],['项目密码无法找回','登录密码不能解锁项目'])
  const projectCopy=visible(projects)
  has(projectCopy,['需手动保存','当前浏览器','原网站','原项目密码','再次保存','无法找回','.scrollink'])
  assert.match(projectCopy,/下载项目文件.*生成加密文件.*下载项目文件.*打开项目文件/)
  for(const [id,file,labels] of [
    ['start','tryout.js',['遮住 3 处','编辑这段']],
    ['start','club-kit.js',['编辑这组']],
    ['start','index.html',['试拼 4 张截图','预览整组问答','新建项目']],
    ['profile','account.js',['管理账户','退出叠影']],
    ['download','export.js',['下载本张','下载全部 ZIP','50% 尺寸','图片型 PDF']],
    ['projects','projects.js',['生成加密文件','下载项目文件','打开项目文件']],
    ['images','seams.js',['精细调整','拼接结果','不裁剪']],
    ['login','account.js',['重新检查']],
    ['export','export.js',['按摘录分张','逐屏检查']],
    ['download','export.js',['换格式']]
  ]){
    has(visible(section(help,id)),labels)
    has(read('product/client/'+file),labels)
  }
})

test('copy never mixes local trial inbox, invitation-only access and operator support',()=>{
  for(const mode of modes){
    const {help,privacy}=publicCopy(mode)
    const account=visible(section(privacy,'account'))
    const contact=section(help,'contact')
    assert.equal(section(help,'images').action.href,'/privacy#screenshots')
    has(visible(section(help,'profile')),['切换账户','当前登录密码'])
    assert.match(visible(section(help,'profile')),/不支持自助更换邮箱或注销账户/)
    const handoff=visible(contact)
    assert.equal(contact.template,'所在页面：\n操作步骤：\n预期结果：\n实际结果或提示：')
    assert.match(contact.labels.copied,/已复制.*填写后发送/)
    assert.doesNotMatch(contact.labels.copied,/已发送|已提交/)
    assert.ok(contact.labels.fallback.includes('手动'))
    has(handoff,['密码','验证码','原图','项目文件','个人信息'])
    const login=visible(section(help,'login')),code=visible(section(help,'code'))
    if(mode.trial){
      has(login,['@example.invalid','填入示例'])
      has(code,['启动','输入 M','回车','本机收件箱'])
      has(account,['清空测试收件箱','已注册的测试账户和已保存的项目保留'])
      has(handoff,['复制','填写后发送给安装包提供方'])
      assert.doesNotMatch(account+code+login+handoff,/受邀|垃圾邮件|邀请渠道|测试管理员/)
    }else{
      has(login,['受邀邮箱'])
      has(code,['垃圾邮件','10 分钟','最新邮件','倒计时结束后可重新发送','仍未收到'])
      has(account,['Cookie','账户状态','密码摘要','登录会话','密码变更通知','日志','不支持自助注销'])
      has(handoff,['原邀请渠道','填写后发送给管理员'])
      assert.doesNotMatch(account+code+login+handoff,/@example|启动窗口|输入 M|mailto:/)
    }
  }
})

test('privacy distinguishes source, output, project password, local names and account backups',()=>{
  for(const mode of modes){
    const {privacy}=publicCopy(mode)
    has(visible(section(privacy,'screenshots')),['浏览器','截图不会上传','不识别真实身份'])
    has(visible(section(privacy,'files')),['未遮挡的原图','登录密码不能代替项目密码','当前编辑内容','下载的文件名','分享成品','系统分享'])
    has(visible(section(privacy,'local')),['退出登录后，已保存的项目保留','暂未启用云同步','账户备份不包含浏览器项目','加密项目文件'])
    assert.equal(section(privacy,'account').action.href,'/help#contact')
  }
})

test('all eleven account screens and nine problem types offer contextual help without replacing the form',()=>{
  const {help,privacy}=publicCopy()
  for(const trial of flags){
    const pages=Object.keys(titles).map(step=>[step,renderAccount({trial,step})])
    for(const status of [400,403,404,405,413,415,421,429,503])pages.push(['problem',renderProblem({trial,status})])
    for(const [step,html] of pages){
      const links=refs(html)
      const paths=links.map(m=>m[1])
      assert.ok(paths.includes('/privacy#account'),step)
      if(step==='verify'||step==='reset')has(paths,['/help#code','/help#contact'])
      else if(step==='problem')has(paths,['/help#contact'])
      else if(['account','change','logout'].includes(step))has(paths,['/help#profile'])
      else has(paths,['/help#login'])
      for(const [,path,tag] of links){
        has(tag,['target="_blank"','rel="noopener noreferrer"','在新标签页打开'])
        assert.doesNotMatch(path,/[?@=]/)
        const [root,id]=path.split('#')
        if(id)section(root==='/privacy'?privacy:help,id)
      }
    }
  }
})

test('real sign-in landing links resolve to actual support sections without colliding with the current flow',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const b=f.browser()
  const signup=await b.request('/signup')
  const pageCache=new Map()
  for(const [,href] of refs(signup.html)){
    const [path,id]=href.split('#')
    const res=await b.request(path)
    assert.equal(res.status,200)
    assert.ok(res.html.includes('id="'+id+'"'),href)
    pageCache.set(path,res.html)
  }
  assert.equal(pageCache.size,2)
  const next=await b.post('identify',{flow:'signup',email:'synthetic@example.invalid'})
  assert.equal(next.heading,'设置登录密码')
  assert.equal(f.messages.length,0)
})

test('read help and privacy between real account steps, then continue the original signup and reset',async t=>{
  const f=await pilot()
  t.after(()=>f.site.close())
  const b=f.browser(),email='workshop@example.invalid'
  const readAside=async(form,paths)=>{
    const before=f.messages.length
    assert.equal(form.status,200)
    const links=refs(form.html).map(m=>m[1])
    for(const target of paths){
      assert.ok(links.includes(target),target)
      const [path,id]=target.split('#')
      const res=await b.request(path)
      assert.equal(res.status,200)
      assert.ok(!res.headers.has('Set-Cookie'))
      assert.ok(res.html.includes('id="'+id+'"'))
      assert.ok(!res.html.includes(email))
    }
    assert.equal(f.messages.length,before)
  }
  await b.request('/signup')
  const create=await b.post('identify',{flow:'signup',email})
  await readAside(create,['/help#login','/privacy#account'])
  const signup=await b.post('signup',{email,password:makePassword()})
  assert.equal(signup.location,'/verify')
  const otpHelp=['/help#code','/help#contact','/privacy#account']
  await readAside(await b.request('/verify'),otpHelp)
  const entered=await b.post('verify',{email,code:f.otp(email,'email-verification')})
  assert.equal(entered.location,'/app')
  assert.equal((await b.request('/api/session')).status,200)
  await readAside(await b.request('/logout'),['/help#profile','/privacy#account'])
  assert.equal((await b.post('logout')).location,'/login')
  await b.request('/forgot')
  assert.equal((await b.post('forgot',{email})).location,'/reset')
  await readAside(await b.request('/reset'),otpHelp)
  const changed=await b.post('reset',{email,code:f.otp(email,'forget-password'),newPassword:makePassword()})
  assert.equal(changed.location,'/changed')
  assert.equal((await b.request('/changed')).heading,'密码已更新')
  assert.equal((await b.request('/api/session')).status,401)
})

test('compiled visitor/member and trial/site variants include every copy target and image description',()=>{
  for(const mode of modes){
    for(const [name,page] of Object.entries(publicCopy(mode))){
      const doc=read(publicPath('/'+name,mode.member,mode.trial))
      for(const item of page.sections){
        assert.ok(doc.includes('id="'+item.id+'"'),name+'#'+item.id)
        assert.ok(doc.includes(item.title),name+' title '+item.id)
        if(item.alt)assert.ok(doc.includes(item.alt),'alt for '+item.id)
        for(const link of [item.action,item.recovery].filter(Boolean)){
          assert.ok(doc.includes('href="'+link.href+'"'),link.href)
          assert.ok(doc.includes(link.label),link.label)
        }
      }
    }
  }
})

// Keep the wording used in the first illustration meaningful after a user
// enters Help from the public site or from the real editor. One target only;
// neither the search term nor a user-supplied URL may enter the link.
test('first visit: 88 phrases and controls map to an answer and a working editor hand-off',()=>{
  const checks={
    start:['我想先试试','能不用自己的截图吗','第一次用怎么办','我想先看三张成片','如何制作','想先看看成片','可以看成片吗','试拼 4 张截图','沿河散步指南','预览整组问答','编辑这组','编辑这段','遮住三处','遮住 3 处'],
    images:['几张截图怎么拼成一张？','拼成一张图','截图拼成长图','多张截图怎么拼','聊天截图拼起来','把几屏聊天合成一张图','合并截图','几张图怎么接起来','怎么把几张截图拼到一起','把截图拼成一张长图','图片接起来','图片拼完有重复','截图上传到哪里','一屏一屏怎么接','截图不上传吗','我不想上传截图','截图会不会泄露','聊天截图会发到服务器吗','截图只在本机吗','真的不上传图片吗？'],
    export:['代号','代号怎么换','如何用代号','同一代号','重复头像','长图只留几句','按问答分张','引用里还有名字','灰色引用','名字漏了','打码后怎么看','把名字遮住','分张导出','导出设置在哪里','引用里昵称怎么遮住','二维码','我想分享聊天记录','只分享对话','我想分享群聊里的几条消息'],
    download:['图片放哪里了','图片存哪了','图片保存在哪','导出的图在哪','成片在哪里','找不到下载','PDF 怎么生成','导出完在哪找','图片怎么保存到相册','怎么下载长图','发给别人时该用哪个文件？','分享什么文件','发给别人时有原图吗'],
    profile:['退出会删掉项目吗','退出后，项目还在吗？','怎么更换邮箱','账户服务使用哪些信息？','怎么改个人资料','账户数据保留在哪里'],
    projects:['登录后怎么没看到之前做的项目','本地项目不见了','能传到新电脑吗','项目密码找回','项目文件和成品有什么不同？','保存项目','浏览器里存的项目还能打开吗'],
    code:['注册验证码没收到','找不到邮箱验证码'],
    login:['没收到邀请能注册吗','需要注册吗','我想登录'],
    '':['看日落时间','冰箱里的苹果','有天气预报吗','相机推荐']
  }
  const terms=Object.values(checks).flat()
  assert.equal(terms.length,88)
  assert.equal(new Set(terms).size,terms.length)
  for(const mode of modes){
    const {help}=publicCopy(mode)
    for(const [id,queries] of Object.entries(checks)){
      if(id)section(help,id)
      for(const text of queries){
        assert.equal(helpTopic(text),id,text)
        assert.equal(publicGuideFor(text).href,id?'/help#'+id:'/help',text)
      }
    }
  }
})

test('first visit: the landing page names the input, output and masking method before the signup action',()=>{
  for(const member of flags){
    const html=read(member?'dist/member.html':'dist/home.html')
    const hero=html.split('<h1')[1].split('class="get-started"')[0]
    const lines=hero.match(/<p class="lede">([\s\S]+?)<\/p>/)
    assert.ok(lines,'A short intro must remain visible without the interactive illustration')
    const text=Array.from(lines[1].matchAll(/<span>([^<]+)<\/span>/g),m=>m[1])
    assert.equal(text.length,2)
    assert.ok(text.every(line=>line.length<=16))
    const headline=hero.split('</h1>')[0].replace(/<[^>]*>/g,'')
    has(headline+text.join(''),['聊天截图','拼接','长图','头像','昵称','匿名'])
    assert.match(hero,/代号|替换头像/,'Masthead describes how the avatar is anonymized')
    const content=html.split('<main')[1].split('</main>')[0].replace(/<[^>]*>/g,'')
    has(content,['本机','引用','逐屏检查','换格式','按摘录分张','项目密码','原图','同意'])
    assert.ok(html.includes('href="'+(member?'/app':'/login')+'"'))
    assert.doesNotMatch(content,/自动识别身份|全部自动遮挡|永久匿名|保证匿名/)
  }
})

test('first visit: each image demonstrates a different decision, and preselected positions are not detector results',()=>{
  for(const mode of modes){
    const {examples,help,privacy}=publicCopy(mode)
    has(examples.lead,['三屏','截图','虚构','问答'])
    const [gear,rain,group]=examples.sections
    has(gear.body.join('')+gear.caption,['B','配图','引用','昵称'])
    has(rain.body.join('')+rain.caption,['小雨照常','暴雨','通知','集合地址'])
    has(group.body.join('')+group.caption,['报名码','同意'])
    const first=section(help,'start')
    has(first.body[0],['免登录','虚构','已标好'])
    assert.equal(first.action.href,'/demo')
    assert.ok(first.body[0].includes('周末摄影社'))
    assert.equal(help.next.href,mode.member?'/app':'/login')
    has(visible(first)+first.action.label,['试用一段聊天','新建项目','选择截图','选段','导出','下载','试拼 4 张截图','接缝'])
    assert.equal(section(help,'profile').action.href,'/privacy#account')
    assert.ok(section(help,'images').body[0].includes('选择截图'))
    has(visible(section(help,'export')),['核对位置','代号','分组','遮挡','批量匿名','摘录','数字入场码'])
    assert.ok(section(privacy,'files').body[0].includes('图片或 PDF'))
    assert.ok(section(privacy,'screenshots').body[0].includes('截图不会上传'))
  }
  const kit=read('product/client/club-kit.js')
  for(const sample of publicCopy().examples.sections)assert.ok(kit.includes(sample.title))
  has(read('product/client/cast.js'),['核对位置','分组','代号'])
})

test('first visit: every FAQ and data question has an equivalent route from editor help',()=>{
  const home=read('dist/home.html')
  const faq=Array.from(home.matchAll(/<summary>([^<]+)<\/summary>/g),m=>m[1])
  assert.equal(faq.length,5)
  const answers=publicCopy().help.sections
  const known=new Set(answers.map(item=>item.id))
  for(const question of faq){
    const id=helpTopic(question)
    assert.ok(id&&known.has(id),question)
  }
  for(const trial of flags){
    const {help,privacy}=publicCopy({trial})
    for(const item of help.sections)assert.equal(helpTopic(item.title),item.id,item.title)
    const targets={screenshots:'images',files:'projects',local:'profile',account:'profile'}
    for(const item of privacy.sections)assert.equal(helpTopic(item.title),targets[item.id],item.title)
  }
})

test('first visit: pasted product messages and common follow-ups lead to a recovery step',()=>{
  const messages=[
    ['imports.js','images',[
      '暂不支持动图，请先保存静态截图。','只支持静态 PNG、JPG 和 WebP 图片。',
      '图片的尺寸无效。','请使用宽不超过 4,096、高不超过 16,384 像素的截图。',
      '单张图片不能超过 1,600 万像素。','没有找到可读取的图片。',
      '最多同时编辑 24 张截图。请减少图片数量。','单张图片不能超过 24 MiB。',
      '图片损坏，无法打开。','图片损坏或浏览器不支持此格式。',
      '可用内存不足，请减少图片数量。','画布空间不足，请减少图片数量。'
    ]],
    ['project-store.js','projects',['本机存储空间不足。请下载加密项目文件或释放空间。']],
    ['projects.js','projects',['请输入至少 8 位的项目密码。','还没有保存在这里的项目']],
    ['excerpt.js','export',['没有找到清晰的消息边界。请点按原图或手动选段。','无法自动选段，请拖选或点击「新增选段」。']],
    ['export.js','download',['此浏览器无法分享该文件，请先下载。','浏览器无法复制这张图片，请直接下载。']]
  ]
  const words={
    images:['第 3 张：图片损坏，无法打开。','这组图超出了当前设备的 3,600 万像素限制，请减少图片数量。','为什么选不了图片','把几张照片接一起','照片拼不上','怎么把几张图连成一张','多张截图合并成一张','一张截图也能做吗'],
    projects:['登录以后项目全空了','我用手机登录为什么没有记录','下载的.scrollink怎么打开','改密码之后找回项目吗','清浏览器缓存会丢吗','换个浏览器还在吗','找不到 .scrollink 文件','项目密码和账户密码一样吗'],
    export:['换格式','长图 · 换格式','导入后怎么把头像换成代号','怎么只保留一段','微信截图怎样匿名处理','联系人的头像怎么隐藏','同一个人怎么是两个字母'],
    download:['别人能看到原图吗','怎么分享给微信好友','会带上原图吗'],
    profile:['登录会记录什么信息','可以直接改注册邮箱吗'],
    code:['测试版在哪里收邮件','邮箱里没有'],
    login:['会话已失效','密码不正确']
  }
  for(const [file,id,items] of messages){
    has(read('product/client/'+file),items)
    words[id].push(...items)
  }
  const {help}=publicCopy()
  for(const [id,queries] of Object.entries(words))for(const query of queries){
    assert.equal(publicGuideFor(query).href,'/help#'+id,query)
  }
  has(visible(section(help,'images')),[LIMITS.width.toLocaleString('zh-CN'),LIMITS.height.toLocaleString('zh-CN'),'切到对应原图','精细调整','缩小或分批'])
  has(visible(section(help,'download')),['复制或分享失败','下载记录'])
  has(visible(section(help,'projects')),['至少 8 位','项目密码无法找回'])
})

test('first visit: the secondary sign-up and reset routes are guest-only, with explicit test or invitation wording',()=>{
  for(const mode of modes){
    const guide=read(publicPath('/help',mode.member,mode.trial))
    const answer=guide.split('<details id="login"')[1].split('</details>')[0]
    if(mode.member){
      assert.doesNotMatch(answer,/href="\/(?:forgot|signup)"/)
      assert.match(answer,/href="\/account"/)
    }else{
      assert.match(answer,/href="\/forgot"[^>]*>找回登录密码</)
      assert.match(answer,mode.trial?/href="\/signup"[^>]*>注册测试账户</:/href="\/signup"[^>]*>受邀注册</)
    }
    for(const path of ['/examples','/help','/privacy']){
      const header=read(publicPath(path,mode.member,mode.trial)).split('<header')[1].split('</header>')[0]
      assert.ok(header.includes('href="'+(mode.member?'/app':'/login')+'"'))
      if(mode.member)assert.ok(read(publicPath(path,mode.member,mode.trial)).split('<footer')[1].includes('href="/account"'))
      const signup=header.match(/<a\b[^>]*href="\/signup"[^>]*>([\s\S]*?)<\/a>/)
      if(signup){
        assert.ok(!mode.member)
        const copy=signup[1].replace(/<[^>]*>/g,'').trim()
        assert.equal(copy,mode.trial?'注册':'受邀注册',path)
      }
    }
  }
})

test('first visit: desktop and compact help name the current control and three sample entry points',()=>{
  const guide=read('product/client/help.js')
  has(guide,['试拼 4 张截图','预览整组问答','编辑这段','换格式','精细调整 → 不裁剪'])
  assert.ok(!guide.includes('在顶部点「设置」换格式'))
  for(const word of ['粘贴截图','拖入图片']){
    assert.equal(helpResults(word)[0],0,word)
    assert.equal(publicGuideFor(word).href,'/help#images')
    has(visible(section(publicCopy().help,'images')),['拖入图片','粘贴'])
  }
  for(const word of ['换格式','分张 · 换格式','长图 · 换格式','PDF · 换格式']){
    assert.equal(helpResults(word)[0],5,word)
    assert.equal(publicGuideFor(word).href,'/help#export')
    assert.match(publicGuideFor(word).label,/导出/)
  }
})


test('website language retains the same intent in the editor’s guide',()=>{
  const tasks={
    projects:['如何在其他设备上继续编辑？','在别的设备上继续编辑','如何在另一台电脑上继续改图','在原浏览器继续编辑','如何把项目移到平板','在另一台手机上编辑','用另一台笔记本打开项目','换设备登录，项目不见了'],
    download:['分享时应选择哪种文件？','分享时选择什么文件？','分享时选什么格式？'],
    login:['如何在其他设备上登录？','换设备登录','如何在新手机登录'],
    profile:['怎样退出其他设备？','退出其他设备后还能继续编辑吗？','如何修改个人资料']
  }
  for(const [id,list] of Object.entries(tasks)){
    for(const text of list){
      assert.equal(helpTopic(text),id,text)
      assert.equal(publicGuideFor(text).href,'/help#'+id,text)
    }
  }
})

test('help and privacy explain tasks with concise headings and actions',()=>{
  for(const mode of modes){
    const copy=publicCopy(mode)
    const start=section(copy.help,'start')
    assert.doesNotMatch(visible(start),/购买|续费|订阅|防止误解|不是|不代表|没有入口/)
    assert.doesNotMatch(copy.help.lead,/注册|登录|验证码|无需|不需要/)
    for(const page of [copy.help,copy.privacy]){
      const all=page.sections.map(visible).join(' ')
      assert.doesNotMatch(all,/不是演示|而不是|不代表|不等于|并非|别把|不用。点|试试看|试试接缝|本页不会替|还需要说明|真实邮箱登录/)
      for(const s of page.sections){
        assert.ok(s.title.length<=13,s.title)
        assert.ok(!/[?？]/.test(s.title),s.title)
        for(const t of s.body)assert.ok(t.length<=98,t)
      }
    }
    assert.match(visible(section(copy.help,'code')),/尚未验证邮箱/)
    const validity=visible(section(copy.privacy,'account'))
    if(!mode.trial)has(validity,['邮箱','Cookie','密码摘要','登录会话','时间','操作类型','结果','故障类别','邮件服务','账户资料','不支持自助注销'])
    else has(copy.privacy.lead+validity,['测试账户','仅投递至本机收件箱','必要的 Cookie','启动窗口','密码变更通知','测试账户和已保存的项目保留'])
  }
})
