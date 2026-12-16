/* A mark is always a consequence of the user's reading or search. The
 * native disclosure and the guide's semantics work without this layer.
 * Never rebuild authored paragraphs or put the search text in the page. */
;(()=>{
  const root=document.querySelector('.reference')
  if(!root)return
  const search=root.querySelector('.help-search input')
  const index=root.querySelector('.privacy-index')
  const task=(fn)=>{
    let frame=0
    return ()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;fn()})}
  }
  if(search){
    const rows=[...root.querySelectorAll('.answers details')]
    const results=root.querySelector('[data-results]')
    const empty=root.querySelector('.empty-answers')
    const contact=root.querySelector('.help-contact')
    const api=typeof CSS!=='undefined'&&typeof Highlight!=='undefined'&&CSS.highlights
    const hints=['登录密码','项目密码','项目文件','验证码','匿名','遮挡','登录','注册','邀请','下载','导出','分张','拼接','截图','本机','示例','试用','选段','头像','昵称','换设备','邮箱','重新检查']
    function paint(cards,query){
      if(!api)return
      api.delete('sl-guide-hit')
      if(!cards.length||!query)return
      // Literal substrings only. A semantic match gets a ruled heading; it
      // doesn't claim a word appears in an answer where it was never written.
      const phrases=[...new Set([...(query.match(/[\p{L}\p{N}]+/gu)||[]),...hints.filter(t=>query.includes(t))])].sort((a,b)=>b.length-a.length)
      if(!phrases.length)return
      const ranges=[]
      for(const card of cards){
        const nodes=card.querySelectorAll('summary,h2,.pub-prose p,.pub-prose li')
        for(const el of nodes){
          if(el.childNodes.length!==1||el.firstChild.nodeType!==3)continue
          const text=el.textContent.toLowerCase()
          for(const term of phrases){
            let offset=text.indexOf(term)
            if(offset<0)continue
            while(offset>=0&&ranges.length<12){
              const range=document.createRange()
              range.setStart(el.firstChild,offset)
              range.setEnd(el.firstChild,offset+term.length)
              ranges.push(range)
              offset=text.indexOf(term,offset+term.length)
            }
            break
          }
          if(ranges.length===12)break
        }
        if(ranges.length===12)break
      }
      if(ranges.length)api.set('sl-guide-hit',new Highlight(...ranges))
    }
    let typed=false
    const refresh=task(()=>{
      const q=search.value.slice(0,80).normalize('NFKC').toLowerCase().trim()
      const on=Boolean(q&&results.textContent)
      const matched=rows.filter(el=>on&&!el.hidden&&el.open)
      const contactOnly=on&&!rows.some(el=>!el.hidden)&&empty.hidden
      if(contactOnly)matched.push(contact)
      for(const row of [...rows,contact])row.toggleAttribute('data-guide-hit',matched.includes(row))
      paint(matched,q)
      // In two columns the search can remain pinned while an earlier answer
      // was already scrolled past. Reveal the new heading *only while typing*
      // when it is clipped. Never steal focus or fight a narrow keyboard.
      if(typed&&on&&document.activeElement===search){
        const target=matched[0]||(!empty.hidden&&empty)
        if(target){
          const rect=target.getBoundingClientRect()
          if(rect.top<0&&rect.left>=search.getBoundingClientRect().right){
            window.scrollBy({top:rect.top-16,behavior:'instant'})
          }
        }
      }
      typed=false
    })
    const input=e=>{if(!e.isComposing){typed=true;refresh()}}
    search.addEventListener('input',input)
    search.addEventListener('compositionend',input)
    search.addEventListener('keydown',e=>{if(!e.isComposing&&e.key==='Escape')refresh()})
    root.querySelector('.help-clear').addEventListener('click',refresh)
    for(const row of rows)row.addEventListener('toggle',refresh)
    window.addEventListener('hashchange',refresh)
    window.addEventListener('pageshow',refresh)
    if(typeof MutationObserver!=='undefined')new MutationObserver(refresh).observe(results,{childList:true})
    refresh()
  }
  if(index&&typeof MutationObserver!=='undefined'){
    const tabs=[...index.querySelectorAll('a')]
    const parts=[...root.querySelectorAll('.data-part')]
    const move=task(()=>{
      const active=tabs.find(a=>a.getAttribute('aria-current')==='location')
      if(!active)return
      const i=tabs.indexOf(active)
      parts.forEach((p,n)=>p.toggleAttribute('data-guide-reading',n===i))
      for(const [key,n] of Object.entries({x:active.offsetLeft,y:active.offsetTop,w:active.offsetWidth,h:active.offsetHeight})){
        index.style.setProperty('--guide-'+key,n+'px')
      }
      index.setAttribute('data-guide-index','')
    })
    new MutationObserver(move).observe(index,{subtree:true,attributes:true,attributeFilter:['aria-current']})
    if(typeof ResizeObserver!=='undefined'){
      const resize=new ResizeObserver(move)
      resize.observe(index)
      tabs.forEach(a=>resize.observe(a))
    }
    window.addEventListener('resize',move,{passive:true})
    window.addEventListener('pageshow',move)
    move()
  }
})()
