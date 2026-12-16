// Shared by the public guide and the editor. Returns exactly one known
// section name, or '' for the literal in-document search. The input does
// not become a URL, a storage key, or a field in an API request.
// Keep this function self-contained: portal.mjs embeds it during build.
export function helpTopic(value){
  const input=String(value||'').slice(0,80).normalize('NFKC').toLowerCase()
  const q=input.replace(/[^\p{L}\p{N}]+/gu,'').replace(/帐号|账号/g,'账户').replace(/登陆/g,'登录')
  if(!q)return ''
  // A site that will not open is a support question, not a project file.
  if(/^(?:叠影(?:scrollink)?|scrollink)(?:官网|网页|网站|应用|工作台)?(?:怎么|为什么)?(?:打不开|点不开|无法打开|不能打开|打开不了|打开(?:时)?失败)$/.test(q)&&!input.includes('.scrollink'))return 'contact'
  if(/联系(?!人)|客服|求助|反馈|人工(?:支持|服务|帮助)|管理员|服务邮箱|技术(?:支持|人员)/.test(q))return 'contact'

  // Location words also occur in the sign-in control “退出其他设备”.
  // Prefer editing/migration only with an explicit task, never on that
  // button, a lost-account request or a verification code.
  if(!/退出|登出|注销|撤销|验证码|下线/.test(q)){
    if(/(?:手机|电脑|设备|平板|浏览器|笔记本).{0,8}(?:编辑|改图|继续改|接着改)|项目.{0,6}(?:移到|转到|带到|迁到|迁至|传到|传给).{0,6}(?:手机|电脑|设备|平板|笔记本)/.test(q))return 'projects'
    if(/(?:在|用|换).{0,5}(?:手机|电脑|设备|平板|浏览器).{0,4}登录/.test(q)&&!/项目|作品|记录|丢失|没有|没了|找不到|不见/.test(q))return 'login'
  }

  // "打不开" also describes downloads and the sign-in page. Bind it
  // to the adjacent project object; only a literal extension names a file.
  const localProject=q.replace(/(?:新建|创建)项目(?!文件)/g,' ')
  if(!/验证码|邮箱验证/.test(q)&&(
    /项目(?:文件)?(?:也|都|怎么|为何|为什么|总是|一直)?(?:打不开|点不开|无法打开|不能打开|打开不了|打开(?:时)?失败)|(?:打不开|点不开|无法打开|不能打开|打开不了)(?:我的)?项目(?!页面|列表)/.test(localProject)||
    /\.scrollink\s*(?:文件\s*)?(?:打不开|点不开|无法打开|不能打开|打开不了|打开(?:时)?失败)|(?:打不开|点不开|无法打开|不能打开|打开不了)\s*\.scrollink(?![a-z0-9_.-])/.test(input)
  ))return 'projects'

  // A missing project, local archive or forgotten project password must
  // never send the editor to the account password recovery flow.
  if(/(?:没有|没看到|看不到|找不到|不见|上次|原来|之前|旧).{0,9}(?:作品|项目)|(?:项目|作品)(?:列表)?.{0,5}(?:空的|为空|没了|不见|消失)/.test(q))return 'projects'
  if(/(?:登录|换账户).{0,10}(?:没有记录|没记录|没有存档)|(?:上次|之前|刚才|保存的|保存过的).{0,8}(?:做的图|的图吗|文件去哪|图不见|图没了)|(?:清除?|清掉).{0,5}浏览器(?:缓存|数据)|项目.{0,4}空了|我的作品/.test(q))return 'projects'
  if(q==='我的项目'||/工程|项目(?:的)?(?:文件|密码|口令)|同步|备份|旧站|原站|旧项目|迁移|自动保存/.test(q)||
     /(?:^|打开|恢复|导入|找不到|下载的)scrollink(?:$|文件|项目|怎么打开)|scrollink文件/.test(q)||
     /项目.*(?:找|丢|忘|不见|没了|没有|消失|恢复|解锁|还能打开)|(?:找不到|忘记|恢复|找回|下载|保存|迁移|导入|打开|原来|旧|上次).{0,9}项目/.test(q)||
     /换(?:了|个)?(?:台|手机|电脑|浏览器|设备)|新(?:手机|电脑|设备)|跨设备/.test(q))return 'projects'

  // Verification and recovery delivery are not login or password changes.
  // A missing invitation is not a delayed email verification code.
  if(/邀请|受邀/.test(q)&&!/验证码|验证邮箱/.test(q))return 'login'
  if(/验证码|收不到|没收到|没有收到|邮件没|收件箱|垃圾(?:邮件|箱)|重发|重新发|邮箱验证|验证邮[箱件]|收邮件|邮箱里(?:没有|找不到)|试用邮箱.*消息|6位码|6位数/.test(q))return 'code'
  if(/(?:注册|验证).*(?:中断|一半|退出|离开|继续)|工作台.*(?:锁|失效)/.test(q))return 'login'
  if(/注销|销户|删除.*账户|账户.*删除|账户资料|个人资料|账户服务.*信息|账户数据|个人信息|登录.*记录.*信息|账户密码.*存|改注册邮箱|(?:停用|取消)账户|撤销.*登录|退出|登出|下线|其[他它]设备/.test(q)||
     /换(?:个|一个)?(?:账户|用户|邮箱)|切换用户|邮箱.*(?:更换|修改|更改|能改|可以改|改成|换成)|(?:更改|修改|变更|改)邮箱|改登录密码|改密|修改.*密码|更改.*密码|换.*密码/.test(q))return 'profile'
  if(/注册|受邀|邀请|重设|重置|找回|忘.*密|密.*忘|登录|登不|断网|锁定|账户密码|会话.*失效|网页锁|密码不正确/.test(q))return 'login'

  if(/试拼|沿河散步|试一试|拼.{0,5}截图的练习|预览整组问答|编辑这组|编辑这段|遮住(?:3|三)处|先试|试用|体验|试试|案例|例子|示例|入门|第一次|怎么开始|如何制作|(?:先看|可以看|想看).{0,3}成片|不用自己的(?:截图|图片)|可以不(?:传|选)(?:图片|图|截图)|不(?:用|需|需要)(?:上传|传|选)(?:自己的)?(?:图片|图|截图)/.test(q))return 'start'
  // Respect the requested task, even when an earlier step is named:
  // “导入后怎么把头像换成代号” describes masking, not an import problem.
  if(/换格式|导出设置|分张比例|打码|换成代号|联系人的头像|只(?:保)?留.{0,5}(?:条|段|句)|截取部分|同一(?:个)?人.*(?:字母|代号)|截图.*(?:姓名|名字)|漏掉.*(?:个|处|人)|图片信息.*曝光|群聊.*识别|批量隐私|分享(?:聊天|群聊|对话)/.test(q))return 'export'
  if(/(?:成片|成品图|图片|导出(?:后|完|的图片?|的文件)?)(?:保存|都|了)?(?:存哪|放哪|在哪|存到哪|去哪找)/.test(q)&&!/上传|设置/.test(q))return 'download'
  if(/(?:下载|导出|生成|文件).*(?:失败|不了|不能|不动|打不开|不到|没反应|哪里|位置|卡住|空白)|(?:无法|不能|找不到|没有|未能|看不到).*(?:导出|下载|成片)|生成后|下载记录|导出后.*保存|(?:发给|分享给)(?:微信)?(?:好友|朋友)|(?:看到|带上|泄露)原图|导出没有图片|文件在哪|在哪下载|发给别人.{0,9}(?:文件|原图|格式)|分享.*(?:哪|什么)(?:个|种)?(?:文件|格式)/.test(q))return 'download'
  // Stitching a long image is an input question, not Export.
  if(/拼(?:不[上对好]|成|长图|起来|在一起|到一起|完)|怎么拼|合成一张|合并(?:图片|截图|成一)|(?:多张|几张)合并|(?:图|一屏|照片).{0,5}(?:接起来|接一起|怎么接|连成一)|几屏.*一张图/.test(q))return 'images'
  // Pasted import diagnostics often include an image number, actual device
  // budget, or punctuation. Match the operation instead of those values.
  if(/图片(?:损坏|数量|的尺寸|的方向)|可读取的图片|不超过.*像素|万像素|单张图片|一张截图|屏.*不完整|图不完整|选不了图|照片.*(?:支持|不能选)|不支持.{0,3}格式|原图.*传|不传原图|网站.*聊天/.test(q))return 'images'
  if(/导入|导不进|粘贴|拖入|拖放|上传|拼接|接缝|重叠|裁剪|拼图|漏字|选图|选择截图|看不清|一张最多|多少(?:mib|mb|兆|张)|最大尺寸|最大像素|张数限制/.test(q)||
     /图太小|图太大|图片太小|图片.*大|放大|全图|阅读完整|heic|webp|jpe?g|动图|图片格式|格式不支持|隐私|数据处理|截图.*(?:哪里|哪儿|安全|泄露|服务器|本机)|原图.*(?:上传|保存)/.test(q))return 'images'
  if(/下载|导出格式|长图(?:打不开|无法打开|打开失败|不能打开|打开不了)|图片太长|图太长|zip|pdf|打印|相册/.test(q))return 'download'
  if(/导出|长图|问答|摘录|代号|引用|名字漏|二维码|选段|分张|批量|漏遮|匿名|马赛克|隐藏|遮挡|遮住|打码|头像|昵称|图码/.test(q))return 'export'
  return ''
}
