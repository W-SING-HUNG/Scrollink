// Contract for user-facing wording, with no live mailbox or stored identity.
// The existing flow tests operate the real forms; this file checks what
// readers see on those forms, not merely the response code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { renderAccount, renderProblem } from './account.mjs'
import { titles } from './account-copy.mjs'
import { compose } from '../server/mail.mjs'
const text=html=>html.split('<body')[1].replace(/<svg\b[\s\S]*?<\/svg>/g,'').replace(/<[^>]*>/g,' ')
const read=(step,options)=>text(renderAccount({step,...options}))
const has=(s,...parts)=>{for(const part of parts)assert.ok(s.includes(part),'missing account wording: '+part)}
test('Account copy: public and local steps keep only the relevant delivery context',()=>{
  for(const step of Object.keys(titles)){
    const local=read(step,{trial:true}),normal=read(step,{trial:false})
    assert.doesNotMatch(normal,/测试账户|启动窗口|测试邮箱|@example\.invalid|本机测试/)
    assert.doesNotMatch(local,/受邀注册|邀请渠道|联系管理员|受邀邮箱|正式邮件/)
    for(const s of [normal,local]){
      has(s,'最长 7 天','最长 24 小时','60 分钟','手动保存','不随账户同步','项目密码无法找回')
      assert.doesNotMatch(s,/已验证身份|收到邀请了|正在开发/)
    }
  }
  has(read('login'),'处理自己的截图','受邀注册')
  has(read('login',{trial:true}),'注册测试账户','启动窗口')
  has(read('create',{trial:true}),'15 至 128 个字符','与常用密码区分')
  has(read('forgot'),'找回登录密码','项目密码独立设置')
  has(read('account'),'我的账户','退出登录','退出其他设备','下载加密项目文件')
  has(read('logout'),'当前浏览器','其他设备保持登录','未保存','取消','确认退出')
})
test('Account copy: neutral code receipts and service interruptions show the next action, not a false success',()=>{
  for(const trial of [false,true]){
    for(const step of ['verify','reset']){
      const form=read(step,{trial,resent:true,resendIn:59})
      has(form,'已收到重发请求','6 位验证码','10 分钟','重新发送验证码',trial?'启动窗口':'垃圾邮件')
      assert.doesNotMatch(form,/邮件已发|已发至|验证码已发送|邮件已送达|已收到邮件|投递成功/)
    }
    for(const status of [400,403,404,405,413,415,421,429,503]){
      const doc=renderProblem({status,trial})
      const note=text(doc)
      has(note,'返回官网','请')
      assert.doesNotMatch(note,/操作成功|已送达|已退出登录|密码已更新|登录成功|投递成功|测试管理员|不代表/)
      assert.doesNotMatch(doc,/<form\b|<input\b|data-lock-workspace/)
    }
  }
})
test('Account mail: purpose, expiry, privacy and a usable recovery path, without external delivery',()=>{
  const to='one@example.invalid',sender='sender@example.invalid',support='team@example.invalid'
  const sentAt='2026-12-11T07:16:13.000Z'
  const cases=[['email-verification','验证叠影账户邮箱'],['forget-password','重设叠影登录密码'],['password-reset','叠影登录密码已重设'],['password-changed','叠影登录密码已修改']]
  for(const [type,subject] of cases){
    const receipt=type.startsWith('password-')
    const details=receipt?{at:sentAt}:{otp:String(randomInt(1_000_000)).padStart(6,'0')}
    const msg=compose({email:to,type,...details},sender,support)
    assert.equal(msg.subject,subject)
    assert.ok(msg.to===to&&msg.from.address===sender)
    assert.ok(msg.disableFileAccess&&msg.disableUrlAccess)
    assert.doesNotMatch(msg.text,/本机测试|启动窗口|投递成功|已送达|对方已收到/)
    if(receipt){
      has(msg.text,'UTC',sentAt,'所有设备','项目密码没有改变','「登录」','「继续」','「忘记密码？」',support)
      assert.doesNotMatch(msg.text,/验证码：/)
    }else{
      assert.ok(msg.text.includes(details.otp)&&!msg.text.includes(support))
      has(msg.text,'10 分钟','仅可使用一次','请勿转发','如非本人')
    }
  }
})
