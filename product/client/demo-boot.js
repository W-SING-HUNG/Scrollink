/** Only the authored photography club fixture enters this document.
 * No file, project, account, sharing or clipboard adapter is mounted. */
import {loadExample} from './examples.js'
import {detectSeams} from './stitch.js'
import {documentState} from './core.js'
import {encodeResume,decodeResume,resumeState} from './demo-resume.js'
import {mountDemo} from './demo-desk.js'

const root=document.getElementById('demo-root')
const initial=root.dataset.demoEntry||decodeResume(location.hash)||location.search+location.hash
const home=document.querySelector?.('.demo-band .db-back')
let active, source
// The first party handover is only browser history for this one entry.
// A refresh/back gesture can restore selections, not source bytes or credentials.
// No new history entries are added while previewing or switching stages.
function remember(options){
  const draft=resumeState(options)
  // The link back to the product only carries fixed choices in a fragment.
  // The offline reader keeps this very document alive instead.
  if(home&&!home.hasAttribute('data-local-route'))home.setAttribute('href','/'+encodeResume(draft))
  try{history.replaceState({scrollinkSample:draft},'')}catch{}
}
for(const event of ['dragover','drop','paste']){
  document.addEventListener(event,e=>e.preventDefault(),{capture:true})
}
function openDesk(entry){
  active?.destroy()
  active=mountDemo({root,source,initial:entry,onChange:remember})
}
async function start(){
  root.setAttribute('aria-busy','true')
  try{
    const frames=await loadExample('club')
    const seams=await detectSeams(frames,{onProgress:n=>{
      const signal=root.querySelector('progress')
      if(signal)signal.value=n
    }})
    source=documentState({frames,seams,sample:'club'})
    if(source.layout.width!==780||source.layout.height!==3564)throw Error('Unequal fixture geometry')
    const entry=history.state?.scrollinkSample || initial
    openDesk(entry)
    if(decodeResume(location.hash)&&history.state?.scrollinkSample){
      try{history.replaceState({scrollinkSample:resumeState(entry)},'',location.pathname)}catch{}
    }
  }catch{
    root.replaceChildren(document.getElementById('demo-error').content.cloneNode(true))
    root.querySelector('button').onclick=()=>{
      root.textContent='正在重新读取示例…'
      start()
    }
    root.dispatchEvent(new Event('sample-failed',{bubbles:true}))
  }finally{
    root.removeAttribute('aria-busy')
  }
}
addEventListener('hashchange',()=>{
  const value=location.hash.slice(1)
  if(source&&/^(?:(?:tour-[1-7]{1,3}-)?cut-[1-7][012]|stitch|redact|excerpt|export)$/.test(value))
    openDesk(history.state?.scrollinkSample||location.search+location.hash)
})
start()
