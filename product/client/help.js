import {helpTopic} from './help-topic.js'
import {examples} from './examples.js'

// The guide only uses local, authored strings and command names. A query
// is compared in memory and is never inserted into the document as markup.
const tasks = [
  {
    key:'read',group:'拼接',title:'导入截图，查看完整长图',active:'图太小，怎么看清整张图？',
    keywords:'导入 哪些截图能拼在一起 聊天截图会上传 截图上传 新建项目 新项目 选择截图 看不全 看不完整 看全图 图看不全 图片小 图这么小 图很小 图片太小 文字太小 图小 字小 太小了 看不清 看不到全图 图不全 图太小 字太小 这么小 怎么放大 字看不清 放大图片 看完整 放大长图 图片放大 打开图片 放大 缩放 全屏 阅读 预览 手机 粘贴 粘贴截图 粘贴图片 拖放 拖入图片 拖入截图 截图怎么粘贴 jpg jpeg png webp heic 格式 上传 图片限制 快捷键',
    copy:[
      '在工作台选择「新建项目」→「选择截图」。按阅读顺序选择静态 PNG、JPG 或 WebP，最多 24 张。相邻截图有重叠时便于自动对齐，没有重叠也可拼接。',
      '「全图」查看首尾，「适宽」滚动阅读。打开预览后，可双击放大或恢复。',
      '每张不超过 24 MiB、1,600 万像素。动图和 HEIC 请先转为静态 PNG。电脑上可拖放，或按 Ctrl / ⌘ + V 粘贴。',
      '按 Tab 进入画布工具栏，左右方向键切换，Home / End 跳到首尾，按 Enter 使用。Ctrl / ⌘ + K 查找工具，Ctrl / ⌘ + V 粘贴截图，Ctrl / ⌘ + S 保存项目。'
    ],
    action:'打开预览'
  },
  {
    key:'show-seams',group:'拼接',title:'接缝有重复或漏字，怎么调？',
    keywords:'拼长图 拼图 截图合并 顺序 错位 手动拼接 重叠 接不上 没拼好 丢字 缺行 拼接 拼接失败 失败 不连续',
    copy:[
      '先确认截图顺序，再点「接缝」。切到要调整的原图，拖动橙线，灰色部分会被裁掉。滚动「拼接结果」检查有无重复或漏字，点「看全图」看首尾。',
      '手机上点顶部的「第 1 张」「第 2 张」等标签切换原图。两图有重叠时，点「精细调整 → 点同一行」，在两张图中分别点同一行正文。没有重叠，就选「精细调整 → 不裁剪」。'
    ],
    action:'查看接缝'
  },
  {
    key:'cast',group:'隐私',title:'批量匿名，遮住头像和昵称',
    keywords:'打码 批量匿名能遮住哪些信息 截图打码 头像打码 微信打码 码掉 涂黑 马赛克 微信 群聊 匿名 遮挡 隐藏 隐私 二维码 代号 重复昵称 补群名或号码 核对昵称 核对图码 名字 漏掉 @ 地址 票号',
    copy:[
      '选「代号」区分发言人，或选「实色」。相同头像不一定是同一人。点「核对位置」检查分组和漏选，再勾选要遮住的重复昵称、图码。',
      '引用里的名字、@、群名或号码容易漏掉。点「手动补漏」，用「补文字」框选一处。点「查找相似位置」，核对后再勾选。也可在原图上直接用「遮挡」。'
    ],
    action:'批量匿名'
  },
  {
    key:'excerpt',group:'创作',title:'只留几段问答，保留上下文',
    keywords:'摘录 裁剪 剪掉 删除 中间一段 删减 剪裁 选段 活动答疑 提问 回复 引用 聊天记录 只保留 只要一段',
    copy:[
      '在「选段」中选择「只留选段」。点击原图选中一段，或拖动边界调整。可用时，选择「带上前一条」或「带上后一条」补全问答。',
      '确认成品中的引用、附图和上下文。用「应用选段」更新成品；发现遗漏可选「应用并补遮」，返回画布调整。'
    ],
    action:'开始选段'
  },
  {
    key:'review',group:'隐私',title:'分享前，逐屏检查有没有漏遮',
    keywords:'逐屏 复查 复核 发布 核对 检查遗漏 漏了 漏码 敏感信息 看过 预览 遮挡',
    copy:[
      '在「逐屏检查」中放大成品正文，检查引用、号码、地址和附图。选择「补充遮挡」返回原图调整。',
      '使用「看过，下一屏」记录进度，最后选择「本屏看过了」。封面单独预览；署名、标题和文件名可通过「检查导出文字」查看。'
    ],
    action:'逐屏检查'
  },
  {
    key:'export',group:'保存',title:'下载长图、分张图片或 PDF',
    keywords:'导出 把几组问答分别发出去 发给别人时该用哪个文件 导出图片 下载图片 保存图片 成品 分页 分图 导出设置 换格式 长图·换格式 PDF·换格式 分张·换格式 下载失败 模糊 拼成长图 打包 压缩包 zip 分张比例 文件名 排版 大小 尺寸 3:4 A4',
    copy:[
      '点「导出」，点图放大，拖动看细节。小屏先点顶部的「换格式」，大屏可直接选。长图适合连续阅读，分张适合手机，PDF 适合打印。多段摘录可选「按摘录分张」，太长的段落会续页。',
      '逐张检查分页，再下载成品。若未找到文件，请查看浏览器的下载记录。加密项目文件用于继续编辑。'
    ],
    action:'打开导出'
  },
  {
    key:'library',group:'保存',title:'登录、退出和保存项目',
    keywords:'官网 去官网 网站首页 返回首页 怎么返回官网 返回官网 退出登录 回官网 回到官网 退出工作台 登录入口 没有登录入口 登录页面 登录系统 登录按钮 注册 注册叠影 退出叠影 邮箱 邮箱登录 登录邮箱 账户密码 账号密码 邮箱验证码 验证码 注册账户 忘记登录密码 忘记密码 修改密码 修改登录密码 重置登录密码 重置密码 重设密码 重设登录密码 找回密码 找回登录密码 登录密码忘了 验证码登录 邮箱注册 项目密码忘了 项目密码找回 忘记项目密码 密码无法找回 找回项目密码 旧站 旧项目 导入旧项目 旧项目怎么导入 旧项目导入 旧版导入 旧版 离线版导入 旧版资料 管理账户 我的账户 保持登录 更换账户 切换账号 登录不了 无法登录 自动登录 要登录 为什么已登录 已经登录 进工作台 进入工作台 回到工作台 返回工作台 登录后没有项目 登录后项目不见了 登录后找不到项目 我的项目 之前的项目 上次的项目 找不到原来的项目 我的项目保存在 我的项目存在 继续编辑 退出帐号 退出账号 退出账户 登陆 登出 登入 切换账户 换账号 登录密码 项目密码怎么找回 项目打不开 项目打开失败 项目无法打开 无法打开项目 打不开项目 忘了密码 密码找回 备份 打开项目文件 工作区 离线版 本机版 云端 未开启云同步 会不会自动同步 云同步 没同步 没有同步 换机 换设备 换手机 换电脑 换台设备还能继续编辑 换了手机 换了电脑 换了设备 怎么恢复项目 恢复项目 项目丢了 我的项目没了 项目找不到了 项目为什么不见了 登录后我的项目不见了 没有备份 项目文件 备份文件 丢了 找不到项目 项目不见了 没有项目 迁移 恢复 忘记密码 密码忘了 口令 下载项目 工程 文件 .scrollink',
    copy:[
      '登录时输入邮箱，点「继续」后输入登录密码。注册和找回登录密码时要验证邮箱。若忘了登录密码，在输入密码时点「忘记密码？」',
      '在工作台点右上角「账户」→「管理账户」可修改登录密码。点「退出叠影」退出当前浏览器。连续 60 分钟未操作需重新登录。左上角的叠影标志可返回官网。',
      '点击「保存项目」把作品保存在当前账户和浏览器。项目需手动保存，不跨设备同步。请另设至少 8 位项目密码并妥善保管，遗失后无法找回。重设登录密码不会改变项目密码。项目名未加密，项目含未遮挡原图。',
      '换设备或从旧站转入时，在原站点和浏览器登录原账户，下载加密项目文件。在新设备选择「我的项目」→「打开项目文件」，输入原项目密码，再保存到当前浏览器。建议在清除浏览器数据前下载加密备份。',
      '项目打不开或找不到时，先核对保存时用的账户和浏览器。若已有 .scrollink 文件，从「我的项目 → 打开项目文件」导入，并输入保存时设置的项目密码。'
    ],
    action:'我的项目'
  }
]

const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[「」《》“”]/g,'')
const index=tasks.map(topic=>[
  [topic.title,topic.active].join(' '),topic.keywords,
  topic.copy.join(' ')
].map(normalize))
function projectOpenFailure(value){
  const q=normalize(value)
  return helpTopic(value)==='projects'&&/打不开|点不开|无法打开|不能打开|打开不了|打开(?:时)?失败/.test(q)
}
const movingDevice=q=>/迁移|换(?:了|台|到|到新|新)?(?:设备|手机|电脑|机)|新(?:设备|手机|电脑)|备份/.test(q)
const keyboardQuery=q=>/键盘|快捷键?|工具栏|方向键|\b(?:tab|home|end)\b|(?:ctrl|⌘)\s*\+?\s*[ks]\b/.test(q)
export function helpResults(raw,category='全部'){
  const q=normalize(String(raw||'').slice(0,60))
  if((category==='全部'||category==='保存')&&(projectOpenFailure(q)||(movingDevice(q)&&helpTopic(q)==='projects')))
    return [tasks.findIndex(t=>t.key==='library')]
  if((category==='全部'||category==='拼接')&&keyboardQuery(q))
    return [tasks.findIndex(t=>t.key==='read')]
  const words=q.split(/[\s，,。？！?!、]+/).filter(Boolean)
  const rows=[]
  for(const [i,topic] of tasks.entries()){
    if(category!=='全部'&&category!==topic.group)continue
    const [title,tags,body]=index[i]
    let score=0
    for(const word of words){
      const plain=word.replace(/^(为什么我?|我?怎么|怎样|如何|哪里|在哪|我?想要|我想|想看|我(?=换|要))/,'').replace(/(怎么办|怎么做|怎么弄|在哪里|在哪儿|在哪|吗|呢|了)$/,'')||word
      const hit=title.includes(plain)?9:tags.includes(plain)?5:body.includes(plain)?2:0
      if(!hit){score=-1;break}
      score+=hit
    }
    if(score>=0)rows.push({i,score})
  }
  return rows.sort((a,b)=>b.score-a.score||a.i-b.i).map(row=>row.i)
}

// Only show the part of the first answer that fits the user's question.
// In particular, searching for zoom should not bring import advice back.
export function readTopics(term,inEditor){
  const q=normalize(term)
  if(keyboardQuery(q))return [3]
  const files=/能拼|选|导入|导图|上传|格式|限制|拖|粘|jpg|jpeg|png|webp|heic|mib|24|转换|静态|电脑|ctrl|⌘/.test(q)
  const view=/阅读|预览|全图|适宽|放大|缩放|双击|太小|字小|图小|这么小|很小|图片小|看|完整|全屏|滑动|手机/.test(q)
  return files?view?[0,1,2]:[0,2]:[view||inEditor?1:0]
}

// A login question should not bury the answer in project migration steps.
// Directly opening this topic still gives the complete device guidance.
export function projectTopics(term){
  const query=normalize(term)
  const transfer=movingDevice(query)||/旧|离线版/.test(query)
  if(projectOpenFailure(term))return [false,false,false,false,true]
  const missing=/之前的项目|上次的项目|丢|找不到|不见|没有项目|没了|恢复|打开项目文件/.test(query)
  if(transfer||missing)return [false,false,false,transfer,missing]
  const route=/注册|登|官网|网站|首页|退出|账号|帐号|账户|工作台|工作区|邮箱|验证码/.test(query)
  const save=/项目|文件|工程|口令|备份|加密|保存|同步|scrollink/.test(query)
  const password=/密码/.test(query)
  if(!route&&!save&&!password)return [true,true,true,true,false]
  return [route||password&&!save,route||password&&!save,save||password&&!route,false,false]
}

const publicLabels=Object.freeze({
  start:'开始练习',login:'登录与注册',code:'查收验证码',profile:'账户管理',
  images:'图片与接缝',export:'匿名、摘录与导出',download:'生成和下载',projects:'项目与迁移'
})
// Keep the editor and pasted search text in this tab, even if no local task
// matched. Only a chosen, predefined public topic can open in another tab.
export function publicGuideFor(raw){
  const section=helpTopic(raw)
  if(section==='contact')return {href:'/help#contact',label:'联系与反馈'}
  if(section&&Object.hasOwn(publicLabels,section))return {href:'/help#'+section,label:publicLabels[section]}
  return {href:'/help',label:'帮助中心'}
}

let instance=0
const action=(key,label)=>'<button type="button" class="btn small" data-help-run="'+key+'">'+label+'</button>'
export function openHelp({ui,onExample,run,inEditor=false,frameCount}){
  const {body,close,signal}=ui.dialog({title:'使用帮助',width:602,className:'help-dialog'})
  const name='sl-help-'+(++instance)
  const arrow=ui.icon('chevron-down',18)
  const enabled=new Set()
  const buttons=(key,label)=>{
    if(typeof run!=='function')return ''
    enabled.add(key)
    return action(key,label)
  }
  const panels=tasks.map((task,i)=>{
    const first=!i,editor=inEditor&&first
    const account=task.key==='library'
    const title=editor?task.active:task.title
    const copy=account?task.copy.map((text,n)=>n===1&&inEditor?
      '保存修改后，点左上角的返回箭头回到工作台。'+text:text):task.copy
    const paragraphs=copy.map((text,n)=>{
      const params=first?' data-help-note="'+n+'"'+(n===(editor?1:0)?'':' hidden'):
        account?' data-help-project="'+n+'"'+(n===4?' hidden':''):''
      return '<p'+params+'>'+text+'</p>'
    }).join('')
    let links=''
    if(account)links=buttons('library',task.action)+buttons('account','账户与本机资料')
    else if(first&&!inEditor)links=buttons('import','新建项目')
    else if(inEditor&&!(task.key==='show-seams'&&frameCount===1))links=buttons(task.key,task.action)
    return '<details name="'+name+'" class="help-row" data-help-task="'+i+'"'+(first?' open':'')+'>'+
      '<summary>'+title+arrow+'</summary>'+
      '<div class="help-answer">'+paragraphs+
      (links?'<div class="help-actions">'+links+'</div>':'')+'</div></details>'
  })
  // No gallery, preview downloads or automatic replacement. Only an explicit
  // selection calls the same example loader as the start page.
  const canOpen=typeof onExample==='function'
  const samples=canOpen?'<details name="'+name+'" class="help-row help-examples">'+
    '<summary>用示例练习'+arrow+'</summary><div class="help-answer">'+
    '<p>'+(inEditor?'打开示例会替换当前作品，请先保存。':'在工作台点「试拼 4 张截图」练接缝。「编辑这段」会保留你点选的遮挡。要看分张效果，点「预览整组问答」再点「编辑这组」。以下示例均为虚构。')+'</p>'+
    examples.map(item=>'<button type="button" data-help-open="'+item.id+'"><span>'+item.title+
      '</span><span>'+item.count+' 张'+ui.icon('right',16)+'</span></button>').join('')+'</div></details>':''
  body.innerHTML='<div class="help-query"><label>'+ui.icon('search',18)+
    '<input type="search" aria-label="搜索帮助" placeholder="搜索帮助，如「放大」「匿名」" autocomplete="off" maxlength="60"></label></div>'+
    '<p role="status" class="help-feedback" hidden></p><div class="help-items">'+panels.join('')+samples+'</div>'+
    '<nav class="help-site" aria-label="官网帮助，链接均在新标签页打开">'+
    '<a href="/help" target="_blank" rel="noopener noreferrer">帮助中心</a>'+
    '<a href="/privacy#account" target="_blank" rel="noopener noreferrer">账户与数据</a>'+
    '<a href="/help#contact" target="_blank" rel="noopener noreferrer">联系与反馈</a>'+
    '<small>以上链接在新标签页打开</small></nav>'
  const search=body.querySelector('input')
  const rows=[...body.querySelectorAll('[data-help-task]')]
  const list=body.querySelector('.help-items'),feedback=body.querySelector('.help-feedback')
  const more=body.querySelector('.help-examples')
  const readTitle=body.querySelector('[data-help-task="0"] summary')?.firstChild
  const readActions=body.querySelector('[data-help-task="0"] .help-actions')
  const accountTitle=body.querySelector('[data-help-task="6"] summary')?.firstChild
  const guideLink=body.querySelector('.help-site a[href="/help"]')
  const contactLink=body.querySelector('.help-site a[href="/help#contact"]')
  let suggested=guideLink
  const extraWords=normalize('示例 试用示例 示例图 示例原图 样例 案例 练习 '+(inEditor?'':'试拼 4 张截图 试拼4张截图 试拼四张截图 预览成片 预览整组问答 编辑这组 编辑这段 练习 ')+examples.map(item=>item.title).join(' '))
  function filter(){
    const term=search.value.trim()
    const hint=publicGuideFor(term)
    const contact=hint.href==='/help#contact'
    // A direct support match takes priority over fuzzy local answers.
    const matches=contact?[]:helpResults(term)
    const visible=readTopics(term,inEditor)
    const keys=visible.includes(3)
    if(readTitle)readTitle.nodeValue=keys?'画布工具栏与快捷键':inEditor?tasks[0].active:tasks[0].title
    if(readActions)readActions.hidden=keys
    for(const note of body.querySelectorAll('[data-help-note]'))note.hidden=!visible.includes(Number(note.dataset.helpNote))
    const project=projectTopics(term)
    if(accountTitle)accountTitle.nodeValue=project[3]&&!project[0]?'备份项目与更换设备':tasks[6].title
    for(const note of body.querySelectorAll('[data-help-project]'))note.hidden=!project[Number(note.dataset.helpProject)]
    const includeExtra=!contact&&more&&extraWords.includes(normalize(term))
    const count=matches.length+Number(!!includeExtra)
    // Clear prior expansion before reordering the matching answers. The
    // native details group also allows users to close the current answer.
    for(const row of rows){row.open=false;row.hidden=true}
    if(more){more.open=false;more.hidden=!includeExtra}
    for(const id of matches){list.append(rows[id]);rows[id].hidden=false}
    if(more)list.append(more)
    const top=rows[matches[0]]||(includeExtra?more:null)
    if(top)top.open=true
    feedback.hidden=!term
    suggested=contact?contactLink:guideLink
    guideLink.href=contact?'/help':hint.href
    guideLink.textContent=contact?'帮助中心':hint.label
    for(const link of [guideLink,contactLink])link.classList.toggle('help-recommended',link===suggested&&!count&&!!term)
    feedback.textContent=count?'找到 '+count+' 个问题':hint.href==='/help'?'未找到相关内容。请更换关键词，或查看帮助中心。':'可在官网查看「'+hint.label+'」，当前页面会保留。'
    body.scrollTop=0
  }
  // Expanding a row near the fold collapses the previous answer. Bring the
  // newly visible text and its action into view, not the page behind the dialog.
  const queryBox=body.querySelector('.help-query')
  const allRows=more?[...rows,more]:rows
  for(const row of allRows){
    row.addEventListener('toggle',()=>{
      if(!row.open||row.hidden||search.matches(':focus'))return
      const bounds=row.getBoundingClientRect(),box=body.getBoundingClientRect()
      const start=Math.max(box.top,queryBox.getBoundingClientRect().bottom)
      const shift=Math.min(bounds.top-start,Math.max(0,bounds.bottom-box.bottom+4))
      if(Math.abs(shift)>1)body.scrollTop+=shift
    },{signal})
  }
  search.addEventListener('input',e=>{if(!e.isComposing)filter()},{signal})
  search.addEventListener('compositionend',filter,{signal})
  search.addEventListener('keydown',event=>{
    if(event.isComposing)return
    if(event.key==='Escape'&&search.value){
      event.preventDefault();event.stopPropagation()
      search.value='';filter()
    }else if(event.key==='Enter'){
      event.preventDefault()
      const first=list.querySelector('details:not([hidden])')
      if(first){first.open=true;first.querySelector('summary').focus()}
      else if(search.value.trim())suggested.focus()
    }
  },{signal})
  for(const button of body.querySelectorAll('[data-help-run]')){
    button.addEventListener('click',()=>{
      const key=button.dataset.helpRun
      if(enabled.has(key)&&close()!==false)run(key)
    },{signal})
  }
  for(const button of body.querySelectorAll('[data-help-open]')){
    button.addEventListener('click',()=>{
      const id=button.dataset.helpOpen
      if(canOpen&&examples.some(item=>item.id===id)&&close()!==false)onExample(id)
    },{signal})
  }
}
