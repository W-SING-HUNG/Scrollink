/** Standalone, pre-built public documents. No editor or private account data. */
import {readFileSync} from 'node:fs'
import {publicDocument} from './navigation.mjs'
import {helpTopic} from '../client/help-topic.js'
import {publicCopy} from './copy.mjs'

const read=name=>readFileSync(new URL(name,import.meta.url))
const file=name=>read(name).toString('utf8').replace(/\r\n?/g,'\n').trim()
const uri=(name,type)=>'data:image/'+type+';base64,'+read(name).toString('base64')
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
// Bundle the same in-memory topic selector used by the editor. No network requests.
const topicSource=helpTopic.toString().replace(/\r\n?/g,'\n')
const script=[file('home.js'),topicSource,file('public.js')].join('\n;\n')
const baseStyles=['ink','home','press','type','public','binding','reading','portal'].map(f=>file(f+'.css')).join('\n')
const photos=[1,2,3].map(i=>uri('case-'+i+'.png','png'))
const action=(a,css='pub-link')=>{
  if(!a)return ''
  if(!['/app','/login','/signup','/account','/forgot','/demo','/demo#cut-10','/demo#cut-20','/demo#cut-40','/examples','/examples#gear','/examples#rain','/examples#group','/help#contact','/help#projects','/privacy#account','/privacy#screenshots'].includes(a.href))throw Error('Unexpected help link')
  return '<a class="'+css+'" href="'+a.href+'"'+(/^\/(app|login|signup|account|forgot)$/.test(a.href)?' target="_top"':'')+'>'+esc(a.label)+'</a>'
}
const paragraphs=lines=>lines.map(line=>'<p>'+esc(line)+'</p>').join('')
const badge=icon=>'<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" aria-hidden="true"><path d="'+icon+'"/></svg>'
const icons={
  screenshots:'M4 11V5h6m12 0h6v6m0 10v6h-6M10 27H4v-6M8 15h16v4H8z',
  files:'M14 4h8l5 5v15h-4m-1-20v6h5M5 10h14v18H5zM9 15h6M9 20h4',
  local:'M6 5h20q2 0 2 2v14H4V7q0-2 2-2m-4 21h28M13 12l3 3 5-5',
  account:'M24 27H5v-3q0-6 9-6t10 6zM20 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0M23 14l2 2 5-6'
}
// Three compact illustrations drawn in this page's native coordinate system.
// White openings stay legible if animations, fonts or scripts are disabled.
function emblem(kind){
 const art=kind==='help'
 ? `<path d="M12 38h82v54H22Q12 92 12 81Z" fill="#223e88"/>
   <path d="M94 38h82v43q0 11-10 11H94Z" fill="#182960"/>
   <path d="M17 32h49q19 0 28 11 10-11 29-11h48v53h-52q-15 0-25 7-10-7-25-7H17Z" fill="#fffdfa" stroke="#191b18" stroke-width="2"/>
   <path d="M94 42v47" stroke="#bcbfba" stroke-width="1.6"/>
   <path d="M28 49h37m-37 9h48m-48 9h31m48-11h22m-22 10h45" stroke="#92958d" stroke-width="4"/>
   <path d="M36 33h16v43l-8-6-8 6Z" fill="#ff512c"/>
   <g class="reader-pulse"><path d="M109 4h43q12 0 12 12v15q0 12-12 12h-16l-14 10V43h-13q-12 0-12-12V16q0-12 12-12Z" fill="#ff512c"/>
   <g class="reader-dots" fill="#211c18"><circle cx="116" cy="24" r="4"/><circle cx="130" cy="24" r="4"/><circle cx="144" cy="24" r="4"/></g>
   <path class="reader-feedback reader-positive" d="m116 24 9 8 17-17" fill="none" stroke="#1c211f" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
   <path class="reader-feedback reader-retry" d="M122 18c1-10 19-9 17 0-1 4-9 5-9 10m0 6v1" stroke="#1c211f" stroke-width="5" stroke-linecap="round"/></g>`
 : `<path d="M17 25q0-10 11-10h43l15 12h63q10 0 10 10v44H17Z" fill="#2c478f"/>
   <g class="reader-insert"><rect x="31" y="6" width="111" height="75" rx="6" fill="#fffefa" stroke="#272722" stroke-width="2"/>
   <path d="M43 19h22m-22 8h65" stroke="#858b7f" stroke-width="4"/><path d="M73 19h22" stroke="#191b18" stroke-width="6"/></g>
   <path d="M9 37h141q7 0 7 9v45H24Q15 91 14 80Z" fill="#ff512c"/>
   <path d="M25 53h29m-21 9h33" stroke="#fffefa" stroke-width="5"/>
   <g class="reader-pulse"><path d="M125 65V49q0-21 17-21t17 21v16" fill="none" stroke="#181b18" stroke-width="7"/>
   <rect x="110" y="54" width="64" height="40" rx="7" fill="#1e211f"/>
   <path d="M143 70v8" stroke="#fffefa" stroke-width="8" stroke-linecap="round"/></g>`
 return '<svg class="reader-emblem" width="190" height="100" viewBox="0 0 190 100" fill="none" aria-hidden="true" focusable="false">'+art+'</svg>'
}
const subjectIcons=[
 'M5 9h5l3-4h6l3 4h4q3 0 3 3v12q0 3-3 3H5q-3 0-3-3V12q0-3 3-3ZM21 18a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM6 13h2',
 'M9 21H7a5 5 0 1 1 0-10 9 9 0 0 1 17 1 4.5 4.5 0 1 1 1 9h-2m-12 2-2 5m8-5-2 5m8-5-2 5',
 'M15 11a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm12 1a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 26q0-7 8-7t8 7H2Zm18-6q10-2 10 6h-8'
]
function heading(p,compact=''){
  return '<div class="pub-intro"><h1>'+esc(p.title).replace('，','，<wbr><span>')+(p.title.includes('，')?'</span>':'')+'</h1>'+(compact?'<small aria-hidden="true">'+esc(compact)+'</small>':'')+'<p>'+esc(p.lead)+'</p></div>'
}
function cases(p){
  return `<div class="exhibit rail">
    ${heading(p,'虚构示例')}
    <div class="proof-choices" role="group" aria-label="选择问答" hidden>
      ${p.sections.map((s,i)=>`<button type="button" aria-controls="${s.id}" aria-pressed="${i===0}" data-proof="${i}">${badge(subjectIcons[i])}${esc(s.short)}</button>`).join('')}
      ${action(p.next,'mini-edit')}
    </div>
    <div class="pub-live" role="status" data-announcement></div>
    ${p.sections.map((s,i)=>`<article id="${s.id}" class="proof" aria-labelledby="title-${s.id}">
      <div class="proof-copy">
        <div class="proof-index"><span>0${i+1} / 03</span>PNG</div>
        <h2 id="title-${s.id}">${esc(s.title)}</h2>
        ${paragraphs(s.body)}
        <p class="proof-tip">${esc(s.caption)}</p>
        <a class="pub-link static-edit" href="/demo#cut-${1<<i}0">编辑${esc(s.short)}问答</a>
      </div>
      <figure class="proof-board case-set">
        <div class="proof-print">
          <img width="870" height="1160" src="${photos[i]}" alt="${esc(s.alt)}">
        </div>
        <nav class="case-strip" aria-label="同组成片">
          ${p.sections.map((other,n)=>`<a href="#${other.id}" data-print="${n}"${i===n?' aria-current="true"':''} aria-label="第 ${n+1} 张：${esc(other.title)}"><span aria-hidden="true">0${n+1}</span></a>`).join('')}
        </nav>
        <figcaption class="case-key">
          <span class="case-size">870 × 1160</span>
          <button class="zoom-print" type="button" hidden aria-haspopup="dialog" aria-label="放大查看：${esc(s.title)}"><span>${badge('M22 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M20 20l8 8M13 9v8M9 13h8')}放大查看</span></button>
        </figcaption>
      </figure>
    </article>`).join('')}
    <div class="proof-actions">${action(p.next,'enter wide')}<a class="pub-link" href="/help#start">如何制作</a></div>
    <dialog class="proof-zoom" aria-labelledby="proof-zoom-title">
      <header><h2 id="proof-zoom-title"></h2><button type="button" data-scale>原尺寸</button><button type="button" data-reading aria-controls="proof-text" aria-expanded="false">读文字</button><button type="button" autofocus data-close>关闭</button></header>
      <div class="zoom-scroll" tabindex="-1" role="region" aria-label="适合窗口的成片"></div>
      <div id="proof-text" hidden tabindex="0" role="region" aria-label="问答文字">
        <div class="proof-miniature" aria-hidden="true"></div>
        ${p.sections.map((s,i)=>`<div class="proof-lines" data-lines="${s.id}" hidden>
          <div class="proof-folio"><span>0${i+1} / 03</span>${esc(s.short)} · 周末摄影社</div>
          <p><b>${esc(s.asker)}</b><span>${esc(s.question)}</span></p>
          <p><b>B</b><span>${esc(s.answer)}</span></p>
          ${s.detail?'<small>'+esc(s.detail)+'</small>':''}
        </div>`).join('')}
      </div>
    </dialog>
  </div>`
}
function textSection(s){
  const lead=s.id==='start'&&s.action?.href==='/demo'?1:s.id==='login'&&s.recovery?2:0
  const links=action(s.action)+(s.recovery?'<div class="help-recovery">'+action(s.recovery)+'</div>':'')
  const body=lead?paragraphs(s.body.slice(0,lead))+links+paragraphs(s.body.slice(lead)):paragraphs(s.body)
  return body+(s.steps?'<ol>'+s.steps.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ol>':'')+
    (s.note?'<p class="pub-note">'+esc(s.note)+'</p>':'')+(lead?'':links)
}
function assistance(p,inlineOnly){
  const s=p.sections.find(s=>s.id==='contact')
  return `<div class="reference rail">
      <div class="index-column">
        ${emblem('help')}
        ${heading(p)}
        <div class="help-filter" hidden>
          <label class="help-search">${badge('M22 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0M20 20l8 8')}<input type="search" autocomplete="off" spellcheck="false" aria-label="搜索使用帮助" maxlength="80" placeholder="搜索帮助"></label>
          <button type="button" class="help-clear" aria-label="清空搜索" hidden>清空</button>
          <div data-results role="status"></div>
        </div>
        <nav class="help-topics" aria-label="常用问题">
          <a href="#code">验证码</a><a href="#export">遮挡与导出</a><a href="#projects">项目文件</a>
        </nav>
        <a class="pub-link" href="#contact">${esc(s.title)}</a>
      </div>
      <div class="reference-body">
        <section class="answers" aria-label="常见问题">
          ${p.sections.filter(s=>s.id!=='contact').map(item=>`<details id="${item.id}" data-tags="${esc(item.keywords.join(' '))}" open><summary>${esc(item.title)}</summary><div class="pub-prose">${textSection(item)}</div></details>`).join('')}
          <p class="empty-answers" hidden>试试「拼接」「项目密码」或「下载」，也可以使用下方的反馈模板。</p>
        </section>
        <section id="contact" class="help-contact pub-prose" tabindex="-1" data-tags="${esc(s.keywords.join(' '))}">
          <h2>${esc(s.title)}</h2>
          ${paragraphs(s.body)}
          ${inlineOnly?'':'<!--SCROLLINK_CONTACT-->'}
          <p class="pub-note">${esc(s.note)}</p>
          <textarea readonly aria-label="问题反馈模板" rows="4">${esc(s.template)}</textarea>
          <div class="template-row"><button type="button" class="copy-help" data-ok="${esc(s.labels.copied)}" data-fail="${esc(s.labels.fallback)}" hidden>${esc(s.labels.copy)}</button><p role="status"></p></div>
        </section>
      </div>
    </div>`
}
function privacy(p){
  const names=['截图处理','文件与分享','本机保存','账户与数据']
  return `<div class="reference rail">
    <div class="index-column">
      ${emblem('privacy')}
      ${heading(p)}
      <nav aria-label="本页目录" class="privacy-index">${p.sections.map((s,i)=>`<a href="#${s.id}">${esc(names[i])}</a>`).join('')}</nav>
    </div>
    <div class="reference-body">${p.sections.map(s=>`
      <section class="pub-prose data-part" id="${s.id}" tabindex="-1" aria-labelledby="${s.id}-heading">
        ${badge(icons[s.id])}<h2 id="${s.id}-heading">${esc(s.title)}</h2>
        ${textSection(s)}
      </section>`).join('')}</div>
    </div>`
}
export function renderPortal({path,member=false,trial=false,offline=false}){
  if(!['/examples','/help','/privacy'].includes(path))throw Error('Unknown public page')
  const key=path.slice(1)
  const p=publicCopy({member,trial,offline})[key]
  let styles=baseStyles,js=script
  // Keep case-specific assets out of the guide, privacy and landing pages.
  // The complete paper remains a real, unmodified, native-resolution PNG.
  if(path==='/examples'){
    styles+='\n'+file('proof.css')
    js+='\n;\n'+file('proof.js')
  }
  if(path==='/help'||path==='/privacy'){
    styles+='\n'+file('guide-feedback.css')
    js+='\n;\n'+file('guide-feedback.js')
  }
  styles+='\n'+file('kinetic.css')
  if(path==='/examples')js+='\n;\n'+file('kinetic.js')
  const description=key==='help'
    ?(trial?'了解截图拼接、匿名处理、导出、项目迁移和本机账户设置。':'查找截图拼接、匿名处理、文件导出、项目迁移和账户管理的操作说明。')
    :p.lead
  const main=key==='examples'?cases(p):key==='help'?assistance(p,trial||offline):privacy(p)
  return publicDocument({path,member,title:p.title+' · 叠影 Scrollink',description,styles,main,script:js})
}
