/** Public status text only. No user-provided value, code or account state
 * belongs in a branch of this table. */
export const titles = Object.freeze({
  login:'登录叠影', signup:'创建叠影账户', password:'输入密码', create:'设置登录密码',
  verify:'验证邮箱', forgot:'找回登录密码', reset:'重设登录密码', changed:'密码已更新',
  account:'我的账户', change:'修改登录密码', logout:'退出登录？'
})

export const sampleAddress='demo@example.invalid'

export function accountText(step,{trial=false,resent=false}={}) {
  const recovery=step==='reset'
  const codePage=recovery||step==='verify'
  const intro={
    login:trial?'':'使用注册邮箱登录，处理自己的截图。',
    signup:trial?'验证码在启动窗口查看。':'请输入受邀邮箱。',
    create:'',
    password:trial?'请输入测试账户的密码。':'',
    verify:'请在当前浏览器输入注册验证码。',
    forgot:trial?'请输入注册时使用的测试邮箱。':'输入注册邮箱，获取重设验证码。',
    reset:'输入重设验证码，设置新密码。',
    changed:'所有设备均已退出。请用新密码重新登录。',
    account:'',
    change:'请先保存项目。修改后，所有设备都需要重新登录。',
    logout:'退出当前浏览器后，其他设备保持登录。未保存的编辑请先回原标签页保存。'
  }
  let lead=intro[step]||''
  if(codePage) {
    if(trial)lead='在启动窗口输入 M 后按回车，查看「'+(recovery?'重设密码':'注册验证')+'」。'
    else if(resent)lead='请查收验证邮件。'
    if(resent)lead='已收到重发请求。'+lead
  }
  return {
    lead,
    emailNote:trial?'测试邮箱以 @example.invalid 结尾。':'',
    hint:'最新的 6 位验证码在 10 分钟内有效。',
    sameBrowser:'请在当前浏览器验证。',
    codeHelp:trial?[
      '请核对测试邮箱和验证码用途。重启程序后，收件箱会清空。',
      recovery?'请使用注册时的测试邮箱。':'上次未完成验证？使用原邮箱和密码登录即可继续。'
    ]:[
      recovery?'请核对注册邮箱，并查看垃圾邮件。':'请核对受邀邮箱，并查看垃圾邮件。',
      recovery?'邮件主题为「重设叠影登录密码」。':'已设置密码？返回登录，用原邮箱和密码继续验证。'
    ],
    codeCaution:'倒计时结束后可重新发送。',
    support:trial?'':'可通过原邀请渠道联系管理员。请勿提供密码或验证码。',
    passwordTip:recovery?'15 至 128 个字符。重设后所有设备需重新登录。':
      trial?'15 至 128 个字符，请与常用密码区分。':'15 至 128 个字符，请避开常见密码和重复字符。',
    swapPrompt:trial&&step==='login'?'首次使用？':'还没有账户？',
    signupLabel:trial?'注册测试账户':'受邀注册',
    keep:'在此浏览器保持登录，最长 7 天',
    sessionNote:'仅在个人设备上勾选。',
    projectNote:'本机项目仅保存在当前浏览器。换设备前请下载加密项目文件。',
    localHint:'登录密码与项目密码相互独立。项目密码无法找回。',
    privacy:trial?'请为测试账户单独设置密码。验证码在启动窗口查看。':'邮箱用于登录、验证身份和找回账户。',
    expiry:'保持登录最长 7 天；未勾选时仅限本次会话，最长 24 小时。连续 60 分钟没有操作时需重新登录。共用设备用完请退出。',
    local:'项目需手动保存，不随账户同步。退出登录会保留本机项目，清除站点数据前请先备份。'
  }
}

const problems = Object.freeze({
  400:['请检查填写内容','请从账户页面重新填写并提交。'],
  403:['操作未确认','请返回官网，确认登录状态后重试。'],
  404:['页面未找到','请返回首页，选择要访问的页面。'],
  405:['请从账户页面继续','请返回官网，重新进入账户页面。'],
  413:['提交内容过长','请检查填写的内容，删去多余文字后重试。'],
  415:['提交格式不支持','请在叠影账户页面填写并提交。'],
  421:['网址不正确','请核对叠影网址后重新登录。'],
  429:['操作过于频繁','请稍后重试。如已申请验证码，请查看最新邮件。'],
  503:['账户服务暂时不可用','请稍后重试。若已提交，请先核对账户状态。']
})
export function problemText(status,trial=false) {
  const key=Number.isInteger(status)&&Object.hasOwn(problems,status)?status:503
  const [title,description]=problems[key]
  const copy=trial&&key===429?'请稍后重试。如已申请验证码，请在启动窗口输入 M 后按回车。':description
  return {status:key,title,description:copy}
}
