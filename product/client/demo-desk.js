import {readDemo,editDemo,composeDemo,encodeDemo,demoModes,demoSteps,demoSeparators,demoCuts} from './demo-core.js'
import {lightTable} from './demo-scene.js'
import {icon,el} from './ui.js'

const stepTitles=['拼接','匿名','选段','导出']
const symbols=['stack','mask','slice','download']
const types=['长图','分张','PDF']

// Repeated current controls should not reset zoom or replace finished files.
export function sameDemoAction(key,next,previous,raw){
  if(key==='raw')return Boolean(raw)===Boolean(next)
  if(key==='step'||key==='mode')return next[key]===previous[key]
  if(key==='mask')return next.anonymous===previous.anonymous
  if(key==='separator')return next.code===previous.code
  return false
}
const joiners=['省略号','分隔线','折痕']
const labels=['头像','昵称','其他']
const stepBtns=demoSteps.map((s,i)=>'<button type="button" data-do="step" data-val="'+s+'">'+icon(symbols[i],18)+stepTitles[i]+'</button>').join('')
const markup='<div class="dm-layout">'+
  '<div class="dm-head"><div class="dm-title"><i class="ik-mark" aria-hidden="true"></i>周末摄影社<span>示例</span></div>'+
  '<div class="dm-nav" role="group" aria-label="制作步骤"><i aria-hidden="true"></i>'+stepBtns+'</div></div>'+
  '<div class="dm-bench">'+
    '<div class="dm-view" tabindex="0" role="region" aria-label="预览，可滚动查看，按回车切换缩放"><div class="dm-well" role="img"></div></div>'+
    '<div class="dm-map" hidden role="slider" tabindex="0" aria-orientation="vertical" aria-label="在整幅长图中定位" aria-valuemin="0" aria-valuemax="100"></div>'+
    '<div class="dm-legend"><span class="dm-size"></span><div class="dm-pager">'+
    '<button type="button" data-do="prev" aria-label="上一张">'+icon('left',17)+'</button><strong></strong>'+
    '<button type="button" data-do="next" aria-label="下一张">'+icon('right',17)+'</button></div>'+
    '<button type="button" class="dm-zoom" data-do="zoom"></button></div>'+
  '</div>'+
  '<section class="dm-panel" aria-label="编辑示例">'+
    '<div class="dm-settings"></div>'+
    '<div class="dm-actions"></div>'+
  '</section><span class="dm-sr" role="status" aria-live="polite" aria-atomic="true"></span></div>'

// All strings rendered as HTML below are local constants or numbers derived
// from the fixture. Initial URLs never contribute markup or a filename.
function control(action,value,label,pressed=null,cls=''){
  return '<button type="button" class="'+cls+'" data-do="'+action+'" data-val="'+value+'"'+
    (pressed==null?'':' aria-pressed="'+pressed+'"')+'>'+label+'</button>'
}
const lead=(head,copy)=>'<h2>'+head+'</h2><p>'+copy+'</p>'
const group=(name,buttons,cls='')=>'<div role="group" aria-label="'+name+'" class="dm-options '+cls+'">'+buttons.join('')+'</div>'
const row=(name,detail='')=>'<div class="dm-row"><b>'+name+'</b><small>'+detail+'</small></div>'
const nextStep=(title,key)=>control('step',key,title+icon('right',19),null,'dm-primary')
const back=(title,key)=>control('step',key,icon('left',16)+title,null,'dm-back').replace('<button ','<button aria-label="'+(title==='改选'?title:'返回'+title)+'" ')
const shape=(anonymous)=>'<span class="dm-safe'+(anonymous?'':' dm-exposed')+'">'+icon(anonymous?'mask':'eye',15)+(anonymous?'已匿名':'未匿名')+'</span>'
const byKind=(m,i)=>i===0?m.kind==='avatar':i===1?m.kind==='name':m.kind!=='avatar'&&m.kind!=='name'

export function mountDemo({root,source,initial='',onChange,onDownload}){
  let state=readDemo(initial),doc=composeDemo(source,state),raw=false
  let page=state.step==='export'&&Number.isSafeInteger(initial?.page)?
    Math.max(0,Math.min(initial.page,doc.pages.length-1)):0
  let zoom=demoSteps.indexOf(state.step)<2,which=0,peek=-1
  let encoding=null,disposed=false,ready=false
  const controller=new AbortController(),{signal}=controller
  const links=new Set()
  const stage=el('div','demo-desk')
  stage.innerHTML=markup
  root.replaceChildren(stage)
  const $=s=>stage.querySelector(s)
  const bench=$('.dm-bench'),nav=$('.dm-nav'),panel=$('.dm-panel'),settings=$('.dm-settings'),actions=$('.dm-actions')
  const size=$('.dm-size'),pager=$('.dm-pager'),magnify=$('.dm-zoom'),message=$('.dm-sr'),well=$('.dm-view')
  const tabs=[...nav.querySelectorAll('button')]
  const table=lightTable({root:stage,source,signal,onZoom:changeZoom,onTurn:turn})
  const say=text=>{message.textContent=text}
  const setFocus=n=>n?.focus({preventScroll:true})
  const getHref=blob=>{const href=URL.createObjectURL(blob);links.add(href);return href}
  const maskSet=i=>doc.masks.filter(m=>byKind(m,i))
  function discard(){
    encoding?.abort();encoding=null;ready=false
    for(const href of links)URL.revokeObjectURL(href)
    links.clear()
    for(const item of actions.querySelectorAll('a')){
      item.removeAttribute('href');item.removeAttribute('download');item.sampleFile=null
    }
  }
  function model(){return {...state,page:state.step==='export'?page:0}}
  function notify(){onChange?.(model())}
  function controls(){
    const {step,anonymous,separator,bits,mode}=state
    const n=doc.topics.length,count=doc.pages.length,last=doc.topics.join('、')
    if(step==='stitch'){
      return [lead(raw?'三张原始截图':'拼接结果',raw?(zoom?'左右键切换截图，Esc 返回三张原图。':'选择一张截图放大。'):'3 张截图已拼接。选择接缝核对上下文。')+
        group('对照原图',[control('raw',1,icon('stack',17)+'三张原图',raw),control('raw',0,icon('match',17)+'拼接结果',!raw)])+
        row('接缝',source.layout.seams.length+' 处')+
        group('定位接缝',source.layout.seams.map((s,i)=>control('seam',i,'接缝 '+(i+1),which===i&&!raw&&zoom))),
        nextStep('查看匿名','redact')]
    }
    if(step==='redact'){
      return [lead(anonymous?'已应用匿名':'未匿名',anonymous?'示例已遮挡 '+doc.masks.length+' 处。选择类别查看位置。':'导出的图片将显示原头像、昵称等信息。')+
        group('匿名处理',[control('mask',0,icon('eye',17)+'取消匿名',!anonymous),control('mask',1,icon('mask',17)+'应用匿名',anonymous)])+
        (anonymous?row('检查遮挡',peek>=0?'第 '+(which+1)+' / '+maskSet(peek).length+' 处':'再次选择同一类别可查看下一处')+
          group('按类别查看遮挡',labels.map((s,i)=>control('inspect',i,s+' '+maskSet(i).length,peek===i))):''),
        back('拼接','stitch')+nextStep('开始选段','excerpt')]
    }
    if(step==='excerpt'){
      return [lead('选择保留的问答','成品按原顺序保留所选问答。')+
        row('已选 '+n+' 段',shape(anonymous))+
        group('选择保留的片段',demoCuts.map((s,i)=>{
          const checked=Boolean(bits&(1<<i))
          return control('toggle',i,'<span class="dm-dot">'+(checked?icon('check',15):'')+'</span>'+s,checked)
        }),'dm-cuts')+
        row('段间样式',n===1?'选两段或以上可设置':'用于长图与 PDF')+
        group('段间样式',demoSeparators.map((s,i)=>{
          const html=control('separator',s,'<i aria-hidden="true"></i>'+joiners[i],s===separator,'dm-j'+i)
          return n===1?html.replace('<button ','<button disabled '):html
        }),'dm-separators'),
        back('匿名','redact')+nextStep('预览导出','export')]
    }
    const multiple=mode==='slices'&&n>1
    return [lead(n+' 段问答 · '+(mode==='slices'?'一段一张':mode==='pdf'?'A4 文档':'一张长图'),last+'　'+shape(anonymous))+
      group('导出格式',demoModes.map((s,i)=>control('mode',s,icon(['image','stack','file'][i],18)+types[i],mode===s)),'dm-modes')+
      '<p class="dm-desc">'+(mode==='slices'?'每段单独成图。段间样式用于长图与 PDF。':
        mode==='pdf'?'按问答分页，保留原始像素。':n>1?'原宽输出 · 段间使用'+joiners[demoSeparators.indexOf(separator)]+'。':'原宽输出 · 单段问答。')+'</p>'+
      '<div class="dm-output"><span class="dm-type">'+(multiple?'ZIP':mode==='pdf'?'PDF':'PNG')+'</span><div><b>'+
        (mode==='pdf'?count+' 页 · A4':mode==='slices'?count+' 张 · 3:4':doc.width+' × '+doc.height+' px')+
        '</b><small class="dm-weight">正在生成…</small></div></div>',
      (multiple?'<a class="dm-single demo-save" hidden>下载本张</a>':'')+
      '<div class="dm-final">'+back('改选','excerpt')+
        '<a class="dm-primary demo-save dm-main" aria-disabled="true">'+icon('download',18)+'正在生成…</a></div>']
  }
  function syncPane(keep){
    const [body,footer]=controls()
    const old=settings.scrollTop
    settings.innerHTML=body;actions.innerHTML=footer
    settings.scrollTop=keep?old:0
  }
  function canvasOptions(){
    const {step,mode}=state
    const count=raw?source.frames.length:doc.pages.length,multi=raw?zoom:count>1&&step==='export'
    pager.hidden=!multi
    if(multi){
      pager.querySelector('strong').textContent=(page+1)+' / '+count
      for(const b of pager.querySelectorAll('button')){
        const first=b.dataset.do==='prev'
        b.setAttribute('aria-disabled',String(first?page===0:page===count-1))
        b.setAttribute('aria-label',(first?'上':'下')+'一'+(!raw&&mode==='pdf'?'页':'张'))
      }
    }
    magnify.innerHTML=icon(zoom?'zoom-out':'zoom-in',17)+(zoom?'全图':'放大')
    magnify.hidden=raw&&!zoom
    if(raw&&zoom)magnify.innerHTML=icon('stack',17)+'三张'
    size.textContent=raw?(zoom?'原图':'原图 · 每张 780 × 1688'):step==='export'&&mode==='pdf'?'A4':step==='export'&&mode==='slices'?
      doc.pages[page].width+' × '+doc.pages[page].height:step==='excerpt'||step==='export'?doc.width+' × '+doc.height:
        '780 × 3564'
    bench.classList.toggle('dm-multi',multi)
    stage.dataset.step=step
  }
  function render(reason,at,direction=1){
    canvasOptions()
    table.paint(doc,{raw,zoom,page,reason,at,direction,
      target:state.step==='redact'&&peek>=0?maskSet(peek)[which]:null})
  }
  function activate(key,second){
    const step=state.step,idx=demoSteps.indexOf(step)
    for(const [i,t] of tabs.entries()){
      if(i===idx)t.setAttribute('aria-current','step')
      else t.removeAttribute('aria-current')
    }
    nav.style.setProperty('--dm-index',idx)
    syncPane(key!=='step')
    let at=0
    if(step==='stitch')at=source.layout.seams[which]?.y??source.layout.seams[0].y
    if(step==='redact')at=peek<0?450:maskSet(peek)[which]?.y??450
    if((key==='entry'||key==='step')&&step==='excerpt'&&doc.height>doc.width*1.45&&well.clientHeight<290)zoom=true
    render(key,at)
    if(key==='step'||key==='entry'){
      table.rotate(settings.querySelector('h2'),[{opacity:.45,transform:'translateY(11px)'},{opacity:1,transform:'none'}],400)
      if(key==='step'){
        stage.scrollTop=0
        setFocus(tabs[idx])
      }
    }else if(key==='retry'){
      const pending=$('.dm-main')
      pending?.setAttribute('tabindex','-1')
      setFocus(pending)
    }else if(second){
      const el=panel.querySelector('[data-do="'+key+'"][data-val="'+second+'"]')
      if(el){
        setFocus(el)
        const dot=el.querySelector('.dm-dot,i')
        if(dot)table.rotate(dot,[{transform:'scale(.55)'},{transform:'scale(1.28)',offset:.53},{transform:'none'}],320)
      }
    }
    notify()
    if(step==='export')prepare()
  }
  function link(a,file){
    if(!a||!file)return
    if(a.href&&links.has(a.href)){URL.revokeObjectURL(a.href);links.delete(a.href)}
    a.href=getHref(file.blob);a.download=file.name;a.sampleFile=file.blob
    a.hidden=false;a.removeAttribute('aria-disabled');a.removeAttribute('tabindex')
  }
  let result=null
  function singleLink(){
    const a=$('.dm-single')
    if(!ready||!a)return
    link(a,result.pictures[page])
    a.innerHTML='下载本张<span> · '+(page+1)+' / '+result.pictures.length+'</span>'
    a.setAttribute('aria-label','下载本张 · '+(page+1)+' / '+result.pictures.length)
  }
  async function prepare(){
    const job=new AbortController()
    encoding=job
    const weight=$('.dm-weight'),main=$('.dm-main')
    if(!main)return
    try{
      const output=await encodeDemo(doc,{signal:job.signal,onProgress:p=>{
        if(job===encoding)weight.textContent='正在生成 '+Math.min(99,Math.round(p*100))+'%'
      }})
      if(job!==encoding||disposed)return
      const file=output.file
      result=output
      link(main,file)
      main.innerHTML=icon('download',18)+'下载 '+file.name.split('.').at(-1).toUpperCase()
      weight.textContent=Math.ceil(file.blob.size/1024)+' KB · 已生成'
      ready=true
      singleLink()
      table.rotate($('.dm-type'),[{transform:'scale(1.23) translateY(-6px)'},{transform:'scale(.94)',offset:.53},{transform:'none'}],370)
      say('文件已生成，可下载。'+file.name)
    }catch{
      if(job!==encoding||disposed)return
      discard();result=null
      weight.textContent='生成失败。'
      const retry=buttonRetry(),restore=document.activeElement===main
      main.replaceWith(retry)
      if(restore)setFocus(retry)
      say('生成失败。请选择重新生成。')
    }
  }
  function buttonRetry(){
    const btn=el('button','dm-primary','重新生成')
    btn.dataset.do='retry';btn.type='button'
    return btn
  }
  function changeZoom(at){
    if(raw){
      const index=page
      issue('raw','1')
      setFocus(well.querySelector('[data-do="frame"][data-val="'+index+'"]'))
      return
    }
    const y=at??table.center()
    zoom=!zoom
    render('zoom',y)
    if(zoom)say('已放大，可滚动查看。')
  }
  function turn(d){
    const next=page+d
    if((!raw&&state.step!=='export')||next<0||next>=(raw?source.frames.length:doc.pages.length))return
    page=next
    render('turn',0,d);singleLink()
    if(!raw)notify()
    say('第 '+(page+1)+' / '+(raw?source.frames.length:doc.pages.length)+' '+(!raw&&state.mode==='pdf'?'页':'张'))
  }
  function issue(key,value){
    if(disposed)return
    if(key==='frame'&&raw){
      zoom=true;page=Number(value);syncPane(true);render('frame',0);setFocus(well);say('第 '+(page+1)+' 张原图');return
    }
    if(key==='prev'||key==='next'){turn(key==='next'?1:-1);return}
    if(key==='zoom'){changeZoom();return}
    const old=state
    // An open raw frame still needs the same button to return to the strip.
    if(key==='raw'&&(!raw||!zoom)&&sameDemoAction(key,value==='1',state,raw))return
    if(key==='step'||key==='mode'||key==='separator')state=editDemo(state,key,value)
    if(key==='mask')state=editDemo(state,'anonymous',value==='1')
    if(key==='toggle'){
      state=editDemo(state,key,Number(value))
      if(state.code===old.code){
        const n=$('.dm-cuts')
        say('请先选择另一段，再取消这一段。')
        settings.querySelector('p').textContent='请先选择另一段，再取消这一段。'
        table.rotate(n,[{transform:'translateX(-3px)'},{transform:'translateX(4px)'},{transform:'none'}],230)
        return
      }
    }
    if(sameDemoAction(key,state,old,raw)&&key!=='raw')return
    if(!['step','mode','mask','separator','toggle','seam','raw','inspect','retry'].includes(key))return
    if(key==='step'||key==='mode'){
      which=0
      if(state.step!==old.step||state.mode!==old.mode)page=0
      peek=-1;raw=false;zoom=demoSteps.indexOf(state.step)<2
    }
    if(key==='raw'||key==='seam'){
      page=0
      raw=key==='raw'&&value==='1'
      zoom=!raw
      if(key==='seam')which=Number(value)
    }
    if(key==='inspect'){
      which=peek===Number(value)?(which+1)%maskSet(peek).length:0
      peek=Number(value);zoom=true
    }
    if(key==='mask'){peek=-1;which=0;zoom=true}
    if(key==='toggle'||key==='separator')zoom=false
    discard();result=null
    doc=composeDemo(source,state)
    activate(key,value)
    const line=raw?'三张原图':key==='seam'?'第 '+(which+1)+' 处接缝':
      key==='inspect'?labels[peek]+'，第 '+(which+1)+' 处':
      state.step==='excerpt'?(state.anonymous?'已按预设匿名，':'未匿名，')+'保留'+doc.topics.join('、')+(doc.topics.length>1?'，使用'+joiners[demoSeparators.indexOf(state.separator)]:''):
      state.step==='stitch'?'拼接完成':state.step==='redact'?(state.anonymous?'已匿名，遮挡 '+doc.masks.length+' 处':'未匿名，成品将显示原头像与昵称'):
      '预览导出，'+(state.anonymous?'已按示例预设匿名':'未匿名')
    say(line)
  }
  stage.addEventListener('keydown',e=>{
    if(raw&&zoom&&e.key==='Escape'){
      e.preventDefault()
      changeZoom()
    }
  },{signal})
  stage.addEventListener('click',e=>{
    const save=e.target.closest('a.demo-save')
    if(save){
      if(!ready||!save.sampleFile||!save.download)e.preventDefault()
      else if(onDownload?.({name:save.download,blob:save.sampleFile},e)===true)e.preventDefault()
      return
    }
    const button=e.target.closest('button[data-do]')
    if(button&&button.getAttribute('aria-disabled')!=='true')issue(button.dataset.do,button.dataset.val)
  },{signal})
  nav.addEventListener('keydown',e=>{
    const i=tabs.indexOf(e.target)
    if(i<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    const idx=e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowLeft'?3:1))%4
    issue('step',demoSteps[idx])
  },{signal})
  function destroy(){
    if(disposed)return
    disposed=true;discard();controller.abort();stage.remove();result=null
  }
  try{activate('entry')}catch(error){destroy();throw error}
  return {destroy,state:model}
}
