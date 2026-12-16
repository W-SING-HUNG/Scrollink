/* Only our one fictional document can be resumed this way. The URL of
 * the sign-in page and links to individual sample answers never change. */
;(()=>{
  const qualifies=value=>typeof value==='string'&&/^#resume-[1-7][012]-(?:stitch|redact|excerpt|export)-(?:long|slices|pdf)-[01]-[012]$/.test(value)
  function handoff(){
    const selected=qualifies(location.hash)?location.hash:history.state?.sampleLink
    if(!qualifies(selected))return
    // A signed-in visitor keeps the private studio as their primary action.
    // Show the secondary shortcut only for a returned draft.
    const member=document.documentElement?.dataset?.view==='member'
    // Another sample can return to this same document by fragment navigation.
    const link=member?document.querySelector('a.see-example'):
      document.querySelector('a.try-now[href="/demo"]')||document.querySelector('a.try-now[href^="/demo#resume-"]')
    if(link){
      link.setAttribute('href','/demo'+selected)
      if(member)link.hidden=false
      else link.querySelector('span').textContent='继续编辑示例'
    }
    if(qualifies(location.hash)){
      try{history.replaceState({sampleLink:selected},'',location.pathname+location.search)}catch{}
    }
  }
  handoff()
  addEventListener('hashchange',handoff)
})()
