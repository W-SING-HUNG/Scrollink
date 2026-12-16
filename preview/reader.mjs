// Browser functions are stringified by the offline packer and individually hashed.
export function singleNavigation(){
 'use strict'
 const $=selector=>document.querySelector(selector)
 const {pages,labels}=JSON.parse($('#pages').textContent)
 const holder=$('main'),more=$('#fullVersion')
 const saveBox=$('#saveBox'),saveLink=$('#saveExample')
 const accounts=new Set(['/app','/login','/signup','/account','/account/change','/forgot','/logout'])
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 const formats=new Map([['image/png',['png',[137,80,78,71,13,10,26,10]]],['application/pdf',['pdf',[37,80,68,70,45]]],['application/zip',['zip',[80,75,3,4]]]])
 let desk=null,live=null,book=null,last='',flight=null
 const send=(frame,data)=>frame?.contentWindow?.postMessage(data,'*')
 const current=()=>location.hash.startsWith('#/')?location.hash.slice(1):'/'
 const allowed=route=>typeof route==='string'&&route.length<70&&/^\/[a-z/]*(?:#[a-z0-9-]+)?$/.test(route)
 const local=(path,tag)=>path==='/demo'&&tag?/^(?:cut-[1-7][012]|stitch|redact|excerpt|export)$/.test(tag):true
 function show(route,direct=false){
   if(!allowed(route))return
   const [path,tag='']=route.split('#')
   if(accounts.has(path)){
     const here=Boolean(desk&&live===desk)
     $('#closeFull').textContent=here?'继续编辑示例':'返回'
     $('#trySample').hidden=here
     $('#trySample').textContent=desk?'继续编辑示例':'试用一段聊天'
     if(!more.open)more.showModal()
     return
   }
   if(!Object.hasOwn(pages,path)||!local(path,tag))return
   if(direct&&route!==current()){
     try{history.pushState(null,'','#'+route)}catch{
       try{location.hash='/'+route.slice(1)}catch{}
     }
   }
   if(saveBox.open)saveBox.close()
   if(more.open)more.close()
   const old=live
   if(desk){
     desk.inert=path!=='/demo'
     desk.classList.toggle('park',desk.inert)
     desk.setAttribute('aria-hidden',String(desk.inert))
   }
   const resume=path==='/demo'&&desk&&(!tag||(!direct&&desk.dataset.tag===tag))
   if(resume){
     live=desk
   }else if(path!=='/demo'&&book&&book.dataset.path===path){
     live=book
     send(live,{ink:'jump',anchor:tag})
   }else{
     const frame=document.createElement('iframe')
     frame.referrerPolicy='no-referrer'
     frame.title=labels[path]
     frame.name=''
     frame.dataset.path=path
     frame.dataset.tag=tag
     frame.setAttribute('sandbox','allow-scripts')
     if(path==='/demo'){
       desk?.remove()
       desk=frame
     }else{
       book?.remove()
       book=frame
     }
     frame.addEventListener('load',()=>{
       if(live!==frame)return
       if(path!=='/demo'&&tag)send(frame,{ink:'jump',anchor:tag})
       if(path==='/'&&desk)send(frame,{ink:'continue'})
       if(direct)frame.focus({preventScroll:true})
     },{once:true})
     const page=path==='/demo'?pages[path].replace('data-demo-entry=""','data-demo-entry="'+(tag?'#'+tag:'')+'"'):pages[path]
     frame.srcdoc=page
     holder.append(frame)
     live=frame
   }
   if(book&&live!==book){book.remove();book=null}
   flight?.cancel()
   function feed(target){
    if(old&&live===target&&live!==old&&!motion.matches&&live.animate){
     // A single public view comes in like the sheet on the demo table.
     // There is no outgoing screenshot, transition snapshot or live account.
     flight=live.animate([{opacity:.88},{opacity:1}],{duration:165,easing:'ease-out'})
    }
   }
   const target=live
   if(resume){feed(target);live.focus({preventScroll:true})}
   else if(live!==old)live.addEventListener('load',()=>feed(target),{once:true})
   last=route
   document.title=labels[path]+' · 叠影产品体验'
 }
 function noResult(){
   $('#saveText').textContent='文件未生成。请返回示例重新导出。'
   saveLink.hidden=true
   if(!saveBox.open)saveBox.showModal()
 }
 async function offer(msg,source){
   const blob=msg.binary
   if(source!==live||source!==desk||saveBox.open||!(blob instanceof Blob)||!formats.has(blob.type))return
   const [ext,magic]=formats.get(blob.type)
   if(blob.size<magic.length||blob.size>12*1024*1024)return noResult()
   const sample=new Uint8Array(await blob.slice(0,magic.length).arrayBuffer())
   if(source!==live||source!==desk||saveBox.open)return
   if(!magic.every((byte,i)=>sample[i]===byte))return noResult()
   const stem=String(msg.label||'').slice(0,100).replace(/\.[a-z0-9]{1,6}$/i,'').replace(/[^\p{L}\p{N} _-]/gu,'').trim()||'叠影示例'
   const filename=stem+'.'+ext
   saveLink.href=URL.createObjectURL(blob)
   saveLink.download=filename
   saveLink.textContent='保存 '+ext.toUpperCase()
   saveLink.hidden=false
   $('#saveText').textContent=filename+' · '+Math.ceil(blob.size/1024)+' KB'
   saveBox.showModal()
   saveLink.focus()
 }
 $('#cancelSave').addEventListener('click',()=>saveBox.close())
 $('#closeFull').addEventListener('click',()=>more.close())
 $('#trySample').addEventListener('click',()=>{more.close();show('/demo',true)})
 more.addEventListener('close',()=>{
   if(!live)return
   live.focus({preventScroll:true})
   send(live,{ink:'restore-focus'})
 })
 saveLink.addEventListener('click',()=>setTimeout(()=>saveBox.close(),0))
 saveBox.addEventListener('close',()=>{
   const url=saveLink.getAttribute('href')
   saveLink.removeAttribute('href')
   if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)
   if(live===desk){
     desk?.focus({preventScroll:true})
     send(desk,{ink:'restore-focus'})
   }
 })
 addEventListener('message',e=>{
   if(!live||e.source!==live.contentWindow||e.origin!=='null')return
   const m=e.data
   if(m?.ink==='route')show(m.to,true)
   else if(m?.ink==='save-example'&&live===desk)offer(m,desk).catch(noResult)
 })
 const sync=()=>{if(current()!==last)show(current())}
 addEventListener('hashchange',sync)
 addEventListener('popstate',sync)
 motion.addEventListener?.('change',e=>{if(e.matches)flight?.cancel()})
 const first=current(),[p,a]=first.split('#')
 show(allowed(first)&&Object.hasOwn(pages,p)&&local(p,a)?first:'/')
}

export function offlineLinks(){
 'use strict'
 let last=null
 function jump(tag){
   if(!tag){scrollTo(0,0);return}
   if(!/^[a-z0-9-]+$/.test(tag))return
   const node=document.getElementById(tag)
   if(!node)return
   if(node.tagName==='DETAILS')node.open=true
   if(location.hash!=='#'+tag)try{location.hash=tag}catch{}
   requestAnimationFrame(()=>{
     const control=node.matches('details')?node.querySelector('summary'):node
     control?.focus({preventScroll:true})
     node.scrollIntoView({block:'start',behavior:'instant'})
   })
 }
 addEventListener('message',e=>{
   if(e.source!==parent)return
   if(e.data?.ink==='continue'){
     const word=document.querySelector('.try-now[data-local-route="/demo"] span')
     if(word)word.textContent='继续编辑示例'
   }
   if(e.data?.ink==='jump')jump(e.data.anchor)
   if(e.data?.ink==='restore-focus'){
     if(last?.isConnected&&!last.hidden)last.focus({preventScroll:true})
     last=null
   }
 })
 document.addEventListener('click',event=>{
   if(event.defaultPrevented)return
   const a=event.target.closest?.('a')
   if(!a)return
   const route=a.dataset.localRoute||a.getAttribute('href')||''
   event.preventDefault()
   if(!event.isTrusted)return
   if(a.hasAttribute('download')){
     if(a.matches('.demo-save')&&!a.hidden&&a.sampleFile instanceof Blob&&/^(?:blob:)/.test(route)){
       last=a
       parent.postMessage({ink:'save-example',binary:a.sampleFile,label:a.download},'*')
     }
     return
   }
   if(/^\/[a-z/]*(#[a-z0-9-]+)?$/.test(route)){
     last=a
     parent.postMessage({ink:'route',to:route},'*')
   }else if(route.startsWith('#'))jump(route.slice(1))
 })
}
