import {button,el,dialog,icon,confirmAction} from './ui.js'

/** One tab stop per horizontal toolbar. Different actions are visible on a
 * phone and in a multi-frame document. Resolve those from the rendered bar
 * rather than maintaining a second list of breakpoints in JavaScript. */
export function bindCanvasToolbar(bar){
  const controls=Array.from(bar.querySelectorAll('button'))
  const available=()=>controls.filter(c=>!c.disabled&&!c.hidden&&c.getClientRects().length)
  let current
  function set(target){
    current=target
    for(const button of controls){
      const next=button===target?0:-1
      if(button.tabIndex!==next)button.tabIndex=next
    }
  }
  function sync(){
    const visible=available()
    if(visible.length&&!visible.includes(current))set(visible[0])
  }
  bar.addEventListener('focusin',event=>{
    if(controls.includes(event.target))set(event.target)
  })
  bar.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||event.isComposing)return
    const {key}=event
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(key))return
    const list=available(),i=list.indexOf(event.target)
    if(i<0)return
    event.preventDefault()
    const move=key==='ArrowRight'?1:-1
    const next=key==='Home'?0:key==='End'?list.length-1:(i+move+list.length)%list.length
    list[next].focus()
  })
  bar.ownerDocument.defaultView.addEventListener('resize',sync)
  return sync
}

/** No recent searches, no network lookups, no text from images. Only static
 * command labels and in-memory counts are eligible for ranking. */
const menus=[
  ['open','新建项目','image-plus','导入 新建 选择截图 上传 相册 拼接 长图 图片 打开 import new png jpg webp'],
  ['demo','试用群聊示例','play','试一试 聊天 群聊 饭局 体验样例 demo'],
  ['demo-article','试用长文示例','file','文章 游记 体验 阅读'],
  ['demo-ticket','试用票据示例','image','门票 票码 电影 体验'],
  ['library','我的项目','folder','重命名 改名 制作副本 复制项目 打开 恢复 草稿 存档 密码 解密 本机 本地 项目文件 library open project'],
  ['import','添加截图','image-plus','追加 截图 素材 加图 上传 导入 照片 拼接 多张 import'],
  ['show-sources','查看与整理截图','stack','素材 挪动 顺序 重排 排序 删除图片 删图'],
  ['trim','裁去首尾','crop','裁剪 顶部 底部 去栏 裁边 crop'],
  ['show-seams','拼接与接缝','slice','重叠 拼图 拼接 对齐 相同行 修复 去重 调缝 图片 重复'],
  ['mask','遮挡','mask','隐私 涂黑 黑条 打码 打马赛克 矩形 号码 遮盖 mask','B'],
  ['match','找相似','match','遮住重复 框选相似 相同 打码 查找 头像 昵称 名字','F'],
  ['layers','标注图层','stack','管理标注 图层 调整顺序'],
  ['cast','批量匿名','cast','手动补漏 补头像 补文字 隐藏 打码 匿名 姓名 昵称 头像 代号 查找 二维码 图码 QR'],
  ['names','检查重复昵称','search','微信 名字 昵称 头像 遮挡'],
  ['show-masks','遮挡列表','stack','管理遮挡 复核 颜色'],
  ['mark','自由标注','edit','圈选 荧光 笔刷 贴纸 编号 画笔 箭头 重点 高亮 文字 添加文字 图层 手绘 标签','M'],
  ['excerpt','选段','snip','摘录 精简 删除部分 剪掉 剪裁 片段 合辑 选段 截选 去除内容 摘取 按代号 按角色'],
  ['design','排版','layout','设计 模板 套用风格 样式 配色 标题 署名 格式 页边距 品牌 水印 卡片'],
  ['cover','制作封面','image','排版 首图 系列 封面 做封面 头图 标题 设计 cover'],
  ['my-styles','我的模板','layout','保存的排版 设计 品牌 样式 模板'],
  ['read','预览成片','eye','预览 专注 阅读 浏览 全屏 检查 复核 仅看成片','R'],
  ['atlas','长图导览','stack','地图 导航 缩略图 浏览 大纲 定位','N'],
  ['history','编辑历史','restore','历史记录 恢复 撤销 重做 返回 之前版本 步骤 history','Alt H'],
  ['save','保存项目','save','加密 文件 本机 草稿 项目 继续编辑 另存为 项目密码 save','Ctrl S'],
  ['export','导出','download','下载 保存图片 文件 复制 分享 PNG 发布包 打包 多规格 图组 PDF 分页 分张 3:4 9:16 1:1 方图 ZIP 海报','Ctrl E'],
  ['export-pdf','导出 A4 文档','file','PDF 打印 下载 文档 分页 导出pdf'],
  ['export-split','导出 3:4 图组','stack','小红书 图集 切片 切割 社交 分张 zip'],
  ['review','逐屏检查','eye','导出前 检查 分享 复核 审阅 隐私 逐页 检查正文 走查'],
  ['account','账户与本机资料','person','账户 账号 管理账户 我的账户 邮箱 登录 退出 退出叠影 退出登录 修改密码 修改登录密码 工作区 会话 本机 登录状态 同步'],
  ['club-demo','摄影社答疑示例','play','活动 答疑 社群 问答 摄影社 示例'],
  ['privacy-info','隐私说明','shield','隐私 数据 上传 本机 安全'],
  ['help','使用帮助','help','教程 新手 指南 如何操作 快捷键 帮助','?']
].map(([key,title,glyph,aliases,shortcut])=>({key,title,glyph,aliases,shortcut}))
const simplify=s=>s.normalize('NFKC').toLowerCase().trim().replace(/[：]/g,':').replace(/[、，。！？\s]+/g,' ')
const forBoth=new Set(['account','library','privacy-info','help'])
const forHome=new Set(['club-demo','open','demo','demo-article','demo-ticket'])
const hint='用内置示例试用'
export function actionsFor(q='',inEditor=false,context={}){
  const query=simplify(q), tokens=query.split(' ').filter(Boolean)
  const hasText=!!tokens.length
  const ranked=[]
  for(const [i,a] of menus.entries()){
    if(forHome.has(a.key)&&inEditor)continue
    const sample=!inEditor&&!forHome.has(a.key)&&!forBoth.has(a.key)
    if(sample&&(!hasText&&!['cast','excerpt','review'].includes(a.key)||['save','history','my-styles','show-masks','import','show-sources','names','layers'].includes(a.key)))continue
    if(inEditor&&a.key==='show-seams'&&context.canStitch===false)continue
    if(inEditor&&a.key==='names'&&!context.canCheckNames)continue
    let score=0
    const caption=a.title
    const title=simplify(caption), aliases=simplify(a.aliases)
    if(hasText){
      if(!tokens.every(token=>title.includes(token)||aliases.includes(token)))continue
      score=(title===query?200:title.startsWith(query)?100:title.includes(query)?80:tokens.some(t=>title.includes(t))?35:0)
      if(aliases.split(' ').includes(query))score+=10
      if(a.key==='cast'&&tokens.includes('头像'))score+=60
      if(query==='pdf'&&a.key==='export-pdf'||query==='zip'&&a.key==='export-split')score+=40
    }else if(inEditor){
      const order=['design','mark','match','show-masks','trim','history','library','help','account']
      if(!order.includes(a.key))continue
      if(order.includes(a.key))score=100-order.indexOf(a.key)
    }else if(sample)score=-1
    ranked.push({...a,title:caption,score,i,sample,summary:sample?hint:''})
  }
  return ranked.sort((a,b)=>b.score-a.score||a.i-b.i)
}
export function searchActions({inEditor,canCheckNames,canStitch,run,mac}){
  const d=dialog({title:'更多工具',width:512,className:'quick-find'})
  const field=el('label','quick-input'),inp=el('input')
  field.innerHTML=icon('search',20)
  inp.type='search';inp.placeholder=inEditor?'搜索更多工具':'搜索工具，或用内置示例试一试'
  inp.setAttribute('aria-label','搜索工具')
  inp.autocomplete='off';inp.spellcheck=false;inp.maxLength=60
  inp.setAttribute('role','combobox');inp.setAttribute('aria-expanded','true');inp.setAttribute('aria-autocomplete','list')
  const x=d.header.querySelector('button')
  field.append(inp,x);d.header.append(field)
  const list=el('div','quick-list');list.setAttribute('role','listbox')
  list.setAttribute('aria-label','匹配的工具');list.id='command-list'
  inp.setAttribute('aria-controls',list.id)
  const stats=el('span','quick-stats');stats.setAttribute('role','status')
  d.body.append(list)
  d.footer.append(stats,el('span','key-help','方向键切换 · 回车打开 · Esc 关闭'))
  let rows=[],items=[],active=-1
  const activate=(i,scroll=true)=>{
    if(rows.length===0)return
    if(rows[active])rows[active].setAttribute('aria-selected','false')
    active=(i+rows.length)%rows.length
    rows[active].setAttribute('aria-selected','true')
    inp.setAttribute('aria-activedescendant',rows[active].id)
    if(scroll)rows[active].scrollIntoView({block:'nearest'})
  }
  function choose(n){
    if(!items[n]||d.signal.aborted)return
    const item=items[n]
    d.close()
    run(item)
  }
  function paint(){
    list.replaceChildren();d.body.scrollTop=0
    inp.removeAttribute('aria-activedescendant');active=-1
    items=actionsFor(inp.value,inEditor,{canCheckNames,canStitch,local:document.documentElement.dataset.runtime!=='site'})
    rows=items.map((a,i)=>{
      const row=button('',{cls:'quick-result',onClick:()=>choose(i)})
      row.setAttribute('role','option');row.setAttribute('aria-selected','false')
      row.id='cmd-'+a.key; row.tabIndex=-1
      const ico=el('i');ico.innerHTML=icon(a.glyph,18)
      row.append(ico,el('span',null,a.title))
      if(a.summary)row.append(el('small',null,a.summary))
      else if(a.shortcut)row.append(el('kbd',null,mac?a.shortcut.replace('Ctrl ','⌘ '):a.shortcut))
      row.onpointermove=e=>{if(e.pointerType==='mouse'&&i!==active)activate(i,false)}
      return row
    })
    if(rows.length){list.append(...rows);activate(0,false)}
    else list.append(el('p','quick-miss','没找到相关工具，换个短词试试。'))
    stats.textContent=inp.value.trim()?rows.length+' 个结果':inEditor?'更多工具':'打开示例'
  }
  inp.oninput=paint
  inp.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey)return
    if(e.key==='Enter'){e.preventDefault();choose(active)}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      e.preventDefault();activate(active+(e.key==='ArrowUp'?-1:1))
    }
    if(e.key==='Escape'&&inp.value){e.preventDefault();e.stopPropagation();inp.value='';paint()}
  }
  paint()
  inp.focus({preventScroll:true})
}

export function actionSummary(prev,next){
  if(!prev)return {title:next.sample?'打开示例':'打开截图',glyph:'image',detail:next.frames.length+' 张'}
  const result=(title,glyph,detail='')=>({title,glyph,detail})
  if(prev.frames.length!==next.frames.length){
    const n=next.frames.length-prev.frames.length
    return result(n>0?'添加截图':'移除截图',n>0?'image-plus':'trash',Math.abs(n)+' 张')
  }
  if(prev.frames.some((f,i)=>f.id!==next.frames[i].id))return result('调整截图顺序','stack')
  if(prev.trim.top!==next.trim.top||prev.trim.bottom!==next.trim.bottom)return result('裁去首尾','crop')
  if(next.seams.some((s,i)=>s.cutBefore!==prev.seams[i].cutBefore||s.cutAfter!==prev.seams[i].cutAfter||s.status!==prev.seams[i].status))return result('调整接缝','slice')
  if(prev.excerpt!==next.excerpt||prev.excerptReset!==next.excerptReset)return result(next.excerpt?'更新选段':'恢复完整内容','snip',next.excerpt?.ranges.length?next.excerpt.ranges.length+' 段':'')
  if(prev.design!==next.design&&JSON.stringify(next.design?.cover)!==JSON.stringify(prev.design?.cover)&&(prev.design?.cover||next.design?.cover))return result(next.design?.cover?'设置封面':'取消封面','image')
  if(prev.design!==next.design)return result(next.design?'修改排版':'还原排版','layout')
  const marks=next.marks.length-prev.marks.length
  if(marks)return result(marks>0?'添加标注':'移除标注','edit',Math.abs(marks)+' 个')
  if(prev.marks!==next.marks)return result('编辑标注','edit')
  const diff=next.masks.length-prev.masks.length
  if(diff>0&&next.masks.some(m=>m.role)){
    const oldIds=new Set(prev.masks.map(m=>m.id))
    if(next.masks.some(m=>m.role&&!oldIds.has(m.id)))return result('更换角色或添加遮挡','cast',diff+' 处')
  }
  if(diff!==0)return result(diff>0?'添加遮挡':'移除遮挡','mask',Math.abs(diff)+' 处')
  if(prev.masks!==next.masks)return result(next.masks.some((m,i)=>m.role!==prev.masks[i]?.role)?'编辑角色':'调整遮挡','mask')
  return result('编辑作品','edit')
}
/** A timeline represents the exact bounded in-memory undo stack. Never draw
 * a historical, possibly unredacted, bitmap behind the user's back. */
export function showHistory({hist,lastSaved,onJump}){
  const d=dialog({title:'编辑历史',width:486,className:'history-dialog'})
  const {states,index}=hist.timeline
  const list=el('div','history-list')
  let selected=index
  const foot=el('div','history-note','当前编辑最多保留 64 步。回到较早记录后继续编辑，将替换其后的步骤。')
  const jump=button('回到这一步',{cls:'btn primary',onClick:async()=>{
    if(selected===index)return
    const at=states[selected],current=states[index]
    if(needsWarning(current,at)){
      const yes=await confirmAction({title:'回到这一步？',message:'此步骤的素材、遮挡或选段不同，部分内容可能重新显示。',ok:'确认切换',cancel:'保留当前'})
      if(!yes||d.signal.aborted)return
    }
    d.close()
    onJump(selected)
  }})
  const summary=el('span','history-state')
  function select(i,focus=false){
    selected=i;jump.disabled=i===index
    for(const [n,b] of entries.entries())b.setAttribute('aria-pressed',String(i===n))
    const s=states[i];summary.textContent=s.masks.length+' 处遮挡 · '+s.marks.length+' 个标注'
    if(focus)entries[i].focus()
  }
  const entries=states.map((s,n)=>{
    const {title,glyph,detail}=actionSummary(states[n-1],s)
    const b=button('',{cls:'history-step',onClick:()=>select(n)})
    b.innerHTML=icon(glyph,17)
    b.append(el('strong',null,n===0&&hist.hasTrimmed?'较早的步骤':title))
    b.classList.toggle('history-ahead',n>index)
    if(s===lastSaved)b.append(el('small',null,'已存'))
    if(n===index)b.append(el('small','history-now','当前'))
    if(detail)b.append(el('span',null,detail))
    b.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
      e.preventDefault();select(e.key==='Home'?0:e.key==='End'?states.length-1:Math.min(states.length-1,Math.max(0,n+(e.key==='ArrowUp'?-1:1))),true)
    }
    return b
  })
  list.append(...entries);d.body.append(foot,list)
  d.footer.append(summary,button('关闭',{onClick:()=>d.close()}),jump)
  select(selected,true)
  entries[index].scrollIntoView({block:'nearest'})
}
export function needsWarning(current,next){
  return (current.masks.length||next.masks.length)&&current.masks!==next.masks||
    current.excerpt!==next.excerpt||!!next.excerptReset||current.layout!==next.layout
}
