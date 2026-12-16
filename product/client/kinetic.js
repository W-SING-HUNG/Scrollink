/* Direction and seat are presentation-only. Read a tiny set of public UI
   states, not application data. This module never captures a display frame. */
const kineticRoots=new WeakMap()
export function installKinetic(){
  const home=document.querySelector('#home')
  const bar=document.querySelector('#studio .workspace-tools')
  if(!home||!bar||kineticRoots.has(home)||typeof MutationObserver==='undefined'||!window.matchMedia)return
  let allowed
  try{allowed=window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)')}catch{return}
  if(!allowed)return
  const playing=new Map()
  const options=[...bar.querySelectorAll('button[data-tool]')]
  const selected=()=>options.findIndex(b=>b.getAttribute('aria-pressed')==='true')
  let prior=selected()
  function stop(node){
    const fx=playing.get(node)
    playing.delete(node)
    try{fx?.cancel()}catch{}
  }
  function clear(){for(const node of playing.keys())stop(node)}
  function seat(node,frames,duration,delay=0){
    if(!node?.animate||document.hidden||!allowed.matches)return
    stop(node)
    try{
      const fx=node.animate(frames,{duration,delay,easing:'cubic-bezier(.19,.82,.19,1)',fill:'backwards'})
      if(typeof fx?.cancel!=='function')return
      playing.set(node,fx)
      fx.onfinish=fx.oncancel=()=>{if(playing.get(node)===fx)playing.delete(node)}
    }catch{stop(node)}
  }
  function choose(){
    const next=selected(),last=prior
    if(last===next)return
    prior=next
    const old=options[last]?.querySelector('[data-icon]')
    stop(old)
    if(next<0||last<0||!allowed.matches||document.hidden)return
    const button=options[next]
    // A hotkey or a focused keyboard activator must never displace its mark.
    try{if(button.matches(':focus-visible')||!button.matches(':hover'))return}catch{return}
    const dir=next>last?1:-1
    seat(button.querySelector('[data-icon]'),[
      {transform:'translateX('+dir*-4+'px) scale(.87)'},
      {transform:'translateX(0) scale(1.08)',offset:.6},
      {transform:'translateX(0) scale(1)'}
    ],195)
  }
  const tools=new MutationObserver(choose)
  tools.observe(bar,{subtree:true,attributeFilter:['aria-pressed']})
  // The caption is a label for the existing button. Its chip can compress,
  // but its hit area, caption text and accessible name do not move.
  const counters=new MutationObserver(records=>{
    const chips=new Set()
    for(const {target,oldValue} of records){
      if(oldValue===null||oldValue===target.getAttribute('data-covered'))continue
      const chip=target.querySelector('.ink-chip')
      if(chip)chips.add(chip)
    }
    let at=0
    for(const node of chips){
      seat(node,[{transform:'scale(.72,1)'},{transform:'scale(1.07)',offset:.7},{transform:'scale(1)'}],218,at++*46)
    }
  })
  const tray=home.querySelector('#tryout-root')
  if(tray)counters.observe(tray,{subtree:true,attributeFilter:['data-covered'],attributeOldValue:true})
  const summary=document.querySelector('#studio .ink-status')
  const confirm=new MutationObserver(records=>{
    if(summary.hidden)return stop(summary)
    if(records.some(r=>r.oldValue!==null&&r.oldValue!==summary.getAttribute('aria-label'))){
      seat(summary,[{boxShadow:'inset 0 0 0 2px #f65830'},{boxShadow:'inset 0 0 0 0px #f6583000'}],240)
    }
  })
  if(summary)confirm.observe(summary,{attributeFilter:['aria-label'],attributeOldValue:true})
  // A seam navigation/undo button can disable itself during its click.
  // Chrome then drops keyboard focus on body. Return it to the stationary
  // counter, not to the inverse action: a repeated Enter must not undo an
  // undo or reverse a page turn. Never steal focus that already has a home.
  function retainSeamPosition(event){
    const key=event.target?.closest?.('button:is(.seam-prev,.seam-next,.seam-undo,.seam-redo)')
    if(!key||event.defaultPrevented)return
    // A button disabled in its own onclick may not dispatch a bubbling
    // click. Inspect only these four controls at the next paint.
    window.requestAnimationFrame(()=>{
      if(event.defaultPrevented||!key.disabled||document.hidden||!kineticRoots.has(home))return
      if(document.activeElement!==document.body&&document.activeElement!==key)return
      focusSeamPosition(key)
    })
  }
  function focusSeamPosition(key){
    const sheet=key.closest('dialog.seam-dialog[open]')
    if(!sheet)return
    const count=sheet.querySelector('.jn-index')
    const anchor=count||sheet.querySelector('.sl-dialog-title h2')
    if(!anchor)return
    if(count)count.setAttribute('role','group')
    anchor.tabIndex=-1
    anchor.focus({preventScroll:true})
  }
  document.addEventListener('click',retainSeamPosition,true)
  const hide=()=>{if(document.hidden)clear()}
  const exit=e=>{if(!e.persisted)dispose();else clear()}
  function dispose(){
    clear()
    tools.disconnect()
    counters.disconnect()
    confirm.disconnect()
    allowed.removeEventListener?.('change',clear)
    window.removeEventListener('pagehide',exit)
    document.removeEventListener('click',retainSeamPosition,true)
    document.removeEventListener('visibilitychange',hide)
    kineticRoots.delete(home)
  }
  kineticRoots.set(home,dispose)
  allowed.addEventListener?.('change',clear)
  window.addEventListener('pagehide',exit)
  document.addEventListener('visibilitychange',hide)
  return dispose
}
