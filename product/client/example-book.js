import {examples} from './examples.js'
import {button,el,icon} from './ui.js'

// These hints depend only on the selected built-in exercise; no attempt to
// infer a person's name, image content or identity from a user's own files.
export function exportCheck(sample,frameCount,count){
 const prefix=count?'已遮挡 '+count+' 处 · ':'未设置遮挡 · '
 if(sample==='ticket'&&frameCount===1)return prefix+'检查姓名、票号和入场码'
 if(sample==='article'&&frameCount===4)return prefix+'检查接缝和个人信息'
 if(sample==='club'&&frameCount===1)return prefix+'检查头像和昵称'
 if((sample==='club'||sample==='chat')&&frameCount===3)return prefix+'检查引用和群名'
 return prefix+'检查姓名、号码和地址'
}

// Each thumbnail represents the first *original* in a fictional series.
// This opens a real unmarked project, not an auto-play of a prepared export.
export function showExampleBook(ui,select){
 const d=ui.dialog({title:'示例项目',description:'选择一组示例截图开始编辑。',width:496,className:'ink-sample-book'})
 const list=el('div','ink-roll')
 for(const entry of examples){
  const row=button('',{cls:'ink-sample',onClick:()=>{if(d.close())select(entry.id)}})
  const image=el('img')
  image.alt=''
  image.src=entry.thumbnail
  image.width=44;image.height=55
  const words=el('span','ink-sample-name')
  const note=({chat:'群聊 · 找出重复的猫咪头像',article:'长文 · 检查接缝和分页',ticket:'票 · 遮姓名、票号和两种入场码',club:'群聊 · 摘录问答，补遮引用'})[entry.id]
  words.append(el('strong',null,entry.title),el('span',null,note?entry.count+' 张'+note:entry.description))
  const go=el('i','ink-sample-go')
  go.innerHTML=icon('right',17)
  row.append(image,words,go)
  list.append(row)
 }
 d.body.append(list)
 list.firstElementChild?.focus({preventScroll:true})
}

