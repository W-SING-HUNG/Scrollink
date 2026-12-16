/* Accounts workspace. Keep focus on the action, never silently activate
   a tool. Native Tab, button activation, shortcuts and edit keys still work. */
const activeBars=new WeakMap()
export function installFinish(){
  const row=document.querySelector('#studio .workspace-tools')
  if(!row||activeBars.has(row))return
  const move=event=>{
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
    const key=event.key
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(key))return
    const actions=[...row.querySelectorAll(':scope > button:not(:disabled)')].filter(button=>
      !button.hidden&&button.getAttribute('aria-disabled')!=='true'&&button.getClientRects().length>0)
    const n=actions.length, at=actions.indexOf(event.target)
    if(at<0||n<2)return
    const next=key==='Home'?0:key==='End'?n-1:(at+(key==='ArrowRight'?1:n-1))%n
    event.preventDefault()
    if(at!==next)actions[next].focus()
  }
  row.addEventListener('keydown',move)
  const leave=e=>{if(!e.persisted)dispose()}
  function dispose(){
    row.removeEventListener('keydown',move)
    window.removeEventListener('pagehide',leave)
    activeBars.delete(row)
  }
  window.addEventListener('pagehide',leave)
  activeBars.set(row,dispose)
  return dispose
}

