// Server output controls every destination. If an old copy of this page
// is resumed or a workspace requests sign-out, retire the previous caption.
// Do not send a status request, rewrite links, or assume sign-out succeeded.
;(()=>{
  if(document.documentElement.dataset.view!=='member')return
  const label=document.querySelector('.access-status')
  if(!label)return
  let channel
  function release(){
    if(!channel)return
    channel.onmessage=null
    try{channel.close()}catch{}
    channel=null
  }
  function retire(){
    label.textContent='进入时重新验证'
    release()
  }
  window.addEventListener('pagehide',release)
  window.addEventListener('pageshow',e=>{if(e.persisted)retire()})
  try{
    channel=new BroadcastChannel('scrollink:workspace-lock:v1')
    channel.onmessage=e=>{if(e.data==='lock')retire()}
  }catch{}
})()

// On the gallery and on a resumed sample the current *history entry*
// identifies the work. A document jump must not replace its case fragment
// or create a new entry without the sample. Keep the native link fallback.
;(()=>{
  for(const link of document.querySelectorAll('.skip-to-main, .site-foot .up')){
    link.addEventListener('click',event=>{
      if(event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
      if(!document.querySelector('.exhibit.mounted, .get-started a[href^="/demo#resume-"]'))return
      const jump=link.getAttribute('href')
      const target=document.querySelector(jump)
      const focus=jump==='#top'?target?.querySelector('.signature'):target
      if(!focus||!target.scrollIntoView)return
      event.preventDefault()
      focus.focus({preventScroll:true})
      target.scrollIntoView({block:'start'})
    })
  }
})()
