/* The document renderer always commits the final opaque result first.
 * Motion is confined to a ring outside each authored practice region.
 * No frame pixels, layout reads, account state or project data are needed. */
const scenes=new WeakMap()
export function installMotion(){
  const root=document.getElementById('tryout-root')
  if(!root||scenes.has(root)||typeof MutationObserver==='undefined'||!window.matchMedia)return
  let free
  try{free=window.matchMedia('(prefers-reduced-motion: no-preference)')}catch{return}
  if(!free)return
  const active=new Map()
  function retire(el){
    const mark=active.get(el)
    if(!mark)return
    active.delete(el)
    try{mark.fx.cancel()}catch{ /* Removing the imprint still restores the static state. */ }
    mark.node.remove()
  }
  function clear(){
    for(const el of active.keys())retire(el)
  }
  function commit(changes){
    if(document.hidden||!free.matches)return
    let order=0
    for(const {target,oldValue} of changes){
      const now=target.getAttribute('aria-pressed')
      // Scene initialisation and equal attribute writes are not interactions.
      if(oldValue===null||now===oldValue||!target.classList.contains('trial-hit'))continue
      const ring=target.nextElementSibling
      if(!ring?.classList.contains('trial-ring')||typeof ring.animate!=='function')continue
      retire(ring)
      if(now!=='true')continue
      // Older WebViews may throw on the unknown selector. In that case
      // keep the target and committed artwork completely still.
      try{if(target.matches(':focus-visible'))continue}catch{continue}
      const node=document.createElement('i')
      node.className='motion-imprint'
      node.setAttribute('aria-hidden','true')
      try{
        ring.append(node)
        const fx=node.animate([
          {transform:'scale(1)',opacity:.95},{transform:'scale(.95)',opacity:.8,offset:.22},
          {transform:'scale(1.24)',opacity:0}
        ],{duration:234,delay:order++*34,easing:'cubic-bezier(.21,.65,.28,1)',fill:'backwards'})
        if(typeof fx?.cancel!=='function'){node.remove();continue}
        active.set(ring,{fx,node})
        fx.oncancel=fx.onfinish=()=>{
          if(active.get(ring)?.fx===fx){active.delete(ring);node.remove()}
        }
      }catch{active.delete(ring);node.remove()}
    }
  }
  const listener=new MutationObserver(commit)
  listener.observe(root,{subtree:true,attributes:true,attributeFilter:['aria-pressed'],attributeOldValue:true})
  const hide=()=>{if(document.hidden)clear()}
  const close=e=>{clear();if(!e.persisted)dispose()}
  function dispose(){
    listener.disconnect()
    free.removeEventListener?.('change',clear)
    document.removeEventListener('visibilitychange',hide)
    window.removeEventListener('pagehide',close)
    clear()
    scenes.delete(root)
  }
  scenes.set(root,dispose)
  free.addEventListener?.('change',clear)
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',close)
  return dispose
}
