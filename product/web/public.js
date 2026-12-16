/* Progressively enhance local documents. Losing script never hides the answers. */
;(()=>{
  const $=sel=>document.querySelector(sel), all=sel=>Array.from(document.querySelectorAll(sel))
  const cards=all('.proof')
  if(cards.length){
    const selectors=all('[data-proof]'),radios=$('.proof-choices'),dialog=$('.proof-zoom'),scroller=$('.zoom-scroll'),scale=$('[data-scale]')
    function choose(index,announce=true){
      if(index<0||index>=cards.length)return
      cards.forEach((c,i)=>{
        c.hidden=i!==index
        selectors[i].setAttribute('aria-pressed',String(i===index))
      })
      // An editable sample of this exact answer, never a second tour.
      for(const edit of all('.proof-actions .enter,.proof-choices .mini-edit')){
        edit.setAttribute(edit.hasAttribute('data-local-route')?'data-local-route':'href','/demo#cut-'+(1<<index)+'0')
      }
      if(!announce)return
      $('[data-announcement]').textContent=(index+1)+' / '+cards.length+'，'+cards[index].querySelector('h2').textContent
      // Opening, sharing or reloading this public link should show the
      // selected answer, not the one originally visited. Neither the
      // offline document nor the browser's Back stack is a tab history.
      const anchor='#'+cards[index].id
      if(location.pathname==='/examples'&&location.hash!==anchor){
        try{history.replaceState(history.state,'',anchor)}catch{}
      }
    }
    selectors.forEach((b,i)=>{
      b.addEventListener('click',()=>choose(i))
      b.addEventListener('keydown',e=>{
        if(e.altKey||e.ctrlKey||e.metaKey)return
        const n=selectors.length
        const to=({ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1})[e.key]
        if(!Number.isInteger(to))return
        e.preventDefault()
        selectors[to].focus()
        choose(to)
      })
    })
    const fromLink=(first=false)=>{
      const index=cards.findIndex(c=>'#'+c.id===location.hash)
      // A skip link or "back to top" is not a request to switch cases.
      if(first||index>=0||!location.hash)choose(Math.max(0,index),false)
    }
    window.addEventListener('hashchange',()=>fromLink())
    fromLink(true)
    $('.exhibit').classList.add('mounted')
    radios.hidden=false
    if(typeof dialog.showModal==='function'){
      let opener
      const close=$('[data-close]'),reading=$('[data-reading]'),text=$('#proof-text')
      // Show the authored exchange at the reader's text size. Leave the
      // original sheet and its native zoom position intact when switching.
      const miniature=$('.proof-miniature')
      function read(show){
        if(!reading||!text)return
        reading.textContent=show?'看成片':'读文字'
        reading.setAttribute('aria-expanded',String(show))
        scroller.hidden=scale.hidden=show
        text.hidden=!show
        if(show)text.scrollTop=0
      }
      reading?.addEventListener('click',()=>read(text.hidden))
      function size(original){
        scroller.classList.toggle('native-size',original)
        scale.textContent=original?'适合窗口':'原尺寸'
        scroller.setAttribute('aria-label',original?'原始尺寸，滚动查看':'适合窗口的成片')
        scroller.tabIndex=original?0:-1
        // At 1:1 keep the start of each question in view, instead of cutting both ends.
        scroller.scrollLeft=0
        scroller.scrollTop=Math.max(0,(scroller.scrollHeight-scroller.clientHeight)/2)
      }
      for(const b of all('.zoom-print')){
        b.hidden=false
        b.addEventListener('click',()=>{
          const article=b.closest('.proof')
          const figure=article.querySelector('.proof-print img')
          // Establish the actual opener *before* showModal so native Escape
          // handling can put it back synchronously, even on a pointer tap.
          opener=document.activeElement===figure?figure:b
          opener.focus({preventScroll:true})
          $('#proof-zoom-title').textContent=article.querySelector('h2').textContent
          for(const lines of all('[data-lines]'))lines.hidden=lines.dataset.lines!==article.id
          read(false)
          scroller.replaceChildren(figure.cloneNode(true))
          miniature?.replaceChildren(figure.cloneNode(true))
          dialog.showModal()
          close.focus()
          size(false)
        })
      }
      scale.addEventListener('click',()=>size(!scroller.classList.contains('native-size')))
      close.addEventListener('click',()=>dialog.close())
      dialog.addEventListener('close',()=>{
        if(dialog.open)return
        // A queued close event may arrive AFTER Tab or a second opener.
        // Never restore an old focus when the reader has moved on.
        const current=document.activeElement
        if((!current||current===document.body||dialog.contains(current))&&opener&&!opener.closest('[hidden]'))opener.focus({preventScroll:true})
        opener=null
        scroller.replaceChildren()
        miniature?.replaceChildren()
      })
    }
  }
  // Pin only a complete reading index. Large text, a wrapped search result
  // or a short window must never make lower links unreachable.
  const sidebar=$('.reference .index-column')
  if(sidebar&&typeof ResizeObserver==='function'){
    const pin=()=>{
      const leading=parseFloat(getComputedStyle(sidebar).fontSize)*2.6
      const mode=sidebar.getBoundingClientRect().height+leading<=innerHeight?'pinned':'still'
      if(sidebar.dataset.stays!==mode)sidebar.dataset.stays=mode
    }
    const watch=new ResizeObserver(pin)
    watch.observe(sidebar)
    window.addEventListener('resize',pin,{passive:true})
    pin()
  }
  const index=all('.privacy-index a')
  if(index.length){
    const sections=all('.data-part')
    // Mark the section being read. No URL changes or reading history.
    let scheduled=false,prior=-1
    function mark(){
      scheduled=false
      const threshold=Math.min(182,innerHeight*.3)
      let selected=0
      for(let i=1;i<sections.length;i++)if(sections[i].getBoundingClientRect().top<=threshold)selected=i
      const last=sections.at(-1).getBoundingClientRect()
      if(last.bottom<=innerHeight+1&&last.top>0&&last.top<innerHeight)selected=sections.length-1
      if(selected===prior)return
      index[prior]?.removeAttribute('aria-current')
      index[selected]?.setAttribute('aria-current','location')
      prior=selected
    }
    const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(mark)}}
    mark()
    window.addEventListener('scroll',schedule,{passive:true})
    window.addEventListener('resize',schedule)
    window.addEventListener('pageshow',schedule)
  }
  const filter=$('.help-filter')
  if(filter){
    const search=filter.querySelector('input'),clear=$('.help-clear'),results=$('[data-results]')
    const contact=$('#contact'),questions=all('.answers details'),empty=$('.empty-answers')
    // Match a few high-confidence task families first. Do not mistake an
    // editor project passphrase for a sign-in password or email verification.
    // All processing stays in this document. No URL, storage or network writes.
    const normalize=value=>String(value).normalize('NFKC').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    const contents=new Map([...questions,contact].map(s=>[s,normalize(s.dataset.tags+' '+s.textContent)]))
    // Route website-only intents before fuzzy matching. "Can I try this
    // without signing in?" is not a sign-in problem; a failed download
    // inside the demo still deserves the actual download instructions.
    const billingNotice='当前版本未开通付费或订阅服务。'
    const billingQuery=/订阅|续费|扣款|扣费|支付|付费|收费|收钱|价格|价钱|费用|免费|多少钱|购买|退费|退款|退订|付钱|要钱|会员费|年费|月费|充值|套餐|价位|定价|怎么卖|vip|自动扣/
    function publicTopic(term,raw){
      const q=term.replace(/\s/g,'')
      const general=helpTopic(raw)
      if(general==='contact'||general==='code')return general
      if(billingQuery.test(q))return 'start'
      if(/清[空除理掉].{0,8}(?:缓存|网站数据|浏览器数据|项目)|清缓存|(?:删|移除).{0,8}项目|项目.{0,8}(?:删除|移除|清理)/.test(q)
         && !/注销|退出|登出|删除(?:账户|账号|帐号)/.test(q))return 'projects'
      if(/换(?:了|台)?(?:手机|电脑|设备).{0,5}登[录陆]/.test(q)&&!/项目|作品|密码|丢|没[有了]/.test(q))return 'login'
      if(/绑定邮箱|换绑/.test(q))return 'profile'
      if(general==='projects'||general==='profile')return general
      if(/换机|带走项目|项目.{0,5}(?:在哪|还在|能接着)|清理旧设备|(?:之前|昨天|前天|上次).{0,5}(?:图|作品).{0,3}(?:去哪|没了|不见)|(?:设备|手机|电脑|导出后|下载后).{0,6}继续(?:编辑|改|吗)/.test(q))return 'projects'
      const sample=/示例|样稿|样例|案例|试玩|试做|试用|体验|演示|周末摄影社|编辑这张/.test(q)
      const account=/登[录陆]|注册|账[户号]/.test(q)
      const output=/下载|导出|生成|分张|保存图片|保存成品|zip|pdf|png/.test(q)
      if(output&&/找不到|未找到|没(?:有)?找到|无法|不能|失败|不了|卡住|打不开|没反应|哪里|在哪|下载记录/.test(q))return 'download'
      if(/(?:进|打开|去|返回|进入|怎么找)(?:叠影)?工作台|工作台入口/.test(q))return 'login'
      if(/电影票|票据|票券|票码|入场码|票号|放映票|成都干饭小队|查漏|漏遮/.test(q))return 'export'
      if(/(?:在哪|哪里|哪儿).{0,3}开始|免注册|没(?:有)?账[户号].{0,5}(?:试|下载|导出)/.test(q))return 'start'
      if(account&&/(?:不(?:用|想|需要)?|没(?:有)?|免)登[录陆]|不(?:用|需要)?注册|需不需要|能否|必须|要不要|要先|需要|能不|要登[录陆]/.test(q)
        &&(sample||output||/做什么|试试/.test(q)))return 'start'
      if((sample&&output)||/只(?:出|有|导出).{0,4}一张|发(?:到|给)?(?:微信|同学|朋友|同事|好友)|分享成品/.test(q))return 'download'
      if(/手动对齐|换一批图/.test(q))return 'images'
      if(/(?:换成|使用|处理|改成|替换成|用|放入)(?:我|自己|我自己)的.{0,3}(?:图|照片|聊天)|(?:自己的|我的)(?:图|截图|聊天).{0,6}(?:试用|怎么做|怎么弄|哪里做)/.test(q))return 'start'
      if(sample&&(!general||/编辑这张|周末摄影社|样稿/.test(q)))return 'start'
      return general
    }
    let before=null
    function apply(){
      const term=normalize(search.value)
      clear.hidden=!search.value
      if(!term){
        results.textContent=''
        empty.hidden=true
        questions.forEach((q,i)=>{q.hidden=false;if(before)q.open=before[i]})
        before=null
        return
      }
      if(!before)before=questions.map(q=>q.open)
      const words=term.split(/\s+/),preferred=publicTopic(term,search.value)
      const task=preferred&&(preferred==='contact'||questions.some(q=>q.id===preferred))
      const matches=s=>task?s.id===preferred:words.every(w=>contents.get(s).includes(w))
      let count=0
      for(const q of questions){
        const found=matches(q)
        q.hidden=!found
        q.open=found
        if(found)count++
      }
      empty.hidden=!!count||matches(contact)
      const pricing=preferred==='start'&&billingQuery.test(term.replace(/\s/g,''))
      results.textContent=pricing?billingNotice:count?'找到 '+count+' 条解答':matches(contact)?'可查看下方的联系方式':'没有匹配的解答'
    }
    const reset=()=>{search.value='';apply()}
    clear.addEventListener('click',()=>{reset();search.focus()})
    search.addEventListener('input',e=>{if(!e.isComposing)apply()})
    search.addEventListener('compositionend',apply)
    search.addEventListener('keydown',e=>{
      if(e.isComposing)return
      if(e.key==='Escape'&&search.value){e.preventDefault();reset()}
      if(e.key==='Enter'){
        e.preventDefault()
        // Keep an inline billing answer in view, including on mobile where
        // Enter would otherwise scroll it above the visible area.
        if(results.textContent===billingNotice){
          results.scrollIntoView?.({block:'nearest'})
          return
        }
        const first=questions.find(q=>!q.hidden)
        if(!first&&!empty.hidden)return
        if(first)first.open=true
        const target=first?.querySelector('summary')||contact
        target.focus({preventScroll:true})
        target.scrollIntoView({block:'start'})
      }
    })
    function anchor(initial){
      const current=questions.find(q=>'#'+q.id===location.hash)
      if(initial)questions.forEach((q,i)=>{q.open=!!current?q===current:i===0})
      if(current||location.hash==='#contact'){
        if(current){reset();current.open=true}
        const target=current||contact
        target.scrollIntoView({block:'start'})
      }else if(initial)apply()
    }
    // A second press of the very same deep link does not fire hashchange.
    // Clear the local filter and restore its answer before scrolling to it.
    for(const link of all('.help-topics a')){
      link.addEventListener('click',e=>{
        if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.button>0)return
        if(link.hash===location.hash)anchor(false)
      })
    }
    window.addEventListener('hashchange',()=>anchor(false))
    filter.hidden=false
    anchor(true)
    questions.forEach(q=>{
      q.querySelector('summary').addEventListener('click',()=>{
        requestAnimationFrame(()=>{
          if(!q.open)return
          const r=q.getBoundingClientRect()
          if(r.bottom>innerHeight-12&&r.top>8){
            scrollBy({top:Math.min(r.top-8,r.bottom-innerHeight+12),behavior:'instant'})
          }
        })
      })
    })
    const button=$('.copy-help'),source=contact.querySelector('textarea'),notice=contact.querySelector('[role="status"]')
    button.hidden=false
    button.addEventListener('click',async()=>{
      notice.textContent=''
      try{
        await navigator.clipboard.writeText(source.value)
        notice.textContent=button.dataset.ok
      }catch{
        source.focus()
        source.select()
        notice.textContent=button.dataset.fail
      }
    })
  }
})()
