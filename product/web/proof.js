/* Native fragment links also work on the three-sheet, scriptless contact sheet. */
;(()=>{
  const group=document.querySelector('.exhibit.mounted')
  if(!group)return
  const sheets=Array.from(group.querySelectorAll('.proof'))
  const choices=Array.from(group.querySelectorAll('[data-proof]'))
  // public.js owns the dialog. Focusing the paper here first ensures both
  // the browser and the fallback remember which surface opened the lens.
  sheets.forEach((article,i)=>{
    const picture=article.querySelector('.proof-print img'),open=article.querySelector('.zoom-print')
    if(picture&&open&&!open.hidden){
      picture.classList.add('can-expand')
      picture.tabIndex=-1
      picture.addEventListener('click',()=>{
        picture.focus({preventScroll:true})
        open.click()
      })
    }
    const links=article.querySelectorAll('[data-print]')
    function select(index){
      if(i===index||!choices[index])return
      choices[index].click()
      const focus=sheets[index].querySelector('[aria-current="true"]')
      if(focus)focus.focus({preventScroll:true})
      // If the thumbnail strip was reached from below, reveal only the
      // missing top of the new sheet. Never hide the selected control.
      if(window.innerWidth<=680){
        const panel=sheets[index].querySelector('.case-set').getBoundingClientRect()
        if(panel.top<0 && panel.height+12<=window.innerHeight){
          window.scrollBy({top:Math.floor(panel.top)-6,behavior:'instant'})
        }
      }
    }
    links.forEach((a,n)=>{
      a.addEventListener('click',e=>{
        if(e.metaKey||e.altKey||e.shiftKey||e.ctrlKey||e.button!==0)return
        e.preventDefault()
        select(n)
      })
      a.addEventListener('keydown',e=>{
        if(e.metaKey||e.altKey||e.shiftKey||e.ctrlKey)return
        const k=links.length
        const go={ArrowLeft:(n+k-1)%k,ArrowUp:(n+k-1)%k,ArrowRight:(n+1)%k,ArrowDown:(n+1)%k,Home:0,End:k-1}[e.key]
        if(Number.isInteger(go)){
          e.preventDefault()
          if(go===i)links[go].focus({preventScroll:true})
          else select(go)
        }
      })
    })
  })
})()
