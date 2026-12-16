/* Add affordances, never a second account path or a second slider. */
;(()=>{
  'use strict';
  const find=s=>document.querySelector(s);
  const plate=find('.brand-art .fold-art'), key=find('.brand-art .press-switch');
  if(plate&&key){
    // Equivalent direct hit for the same operation. A production form,
    // account link or pixel in an actual project can never be targeted.
    plate.parentElement.dataset.printable='true';
    const dock=find('.brand-art .st-dock')
    const toggles=dock?[...dock.querySelectorAll('button[data-switch]')]:[]
    for(const [i,toggle] of toggles.entries()){
      // Mirror the gallery controls. Do not hijack browser shortcuts or
      // put the separate replay button in the three-position sequence.
      toggle.addEventListener('keydown',event=>{
        if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return
        const count=toggles.length
        const to=({ArrowLeft:(i+count-1)%count,ArrowRight:(i+1)%count,Home:0,End:count-1})[event.key]
        if(!Number.isInteger(to))return
        event.preventDefault()
        toggles[to].focus({preventScroll:true})
        if(plate.dataset.proof!==toggles[to].dataset.switch)toggles[to].click()
      })
    }
    plate.addEventListener('click',e=>{
      if(e.defaultPrevented||e.button!==0)return;
      const target=plate.dataset.proof==='original'?'print':'original';
      (find('.brand-art [data-switch="'+target+'"]')||key).click();
    });
  }
  const photo=find('#examples .show-photo'), choices=find('#examples .show-choices');
  if(photo&&choices){
    const direct=()=>{delete photo.dataset.sweep};
    choices.addEventListener('click',event=>{
      if(event.target.closest('[data-show-position]'))photo.dataset.sweep='true';
    },true);
    for(const type of ['pointerdown','keydown','input','change'])photo.addEventListener(type,direct,true);
  }
  // Native disclosure remains the source of truth. When the answer
  // starts below the fold, reveal it without skipping past its question.
  const questions=find('#faq');
  if(questions)for(const item of questions.querySelectorAll('details')){
    const heading=item.querySelector('summary'), answer=item.querySelector('p');
    if(!heading||!answer)continue;
    item.addEventListener('toggle',()=>{
      if(!item.open)return;
      requestAnimationFrame(()=>{
        if(!item.open||document.hidden||window.visualViewport?.scale>1)return;
        const title=heading.getBoundingClientRect(), body=answer.getBoundingClientRect();
        const edge=window.innerHeight;
        if(title.bottom<0||title.top>=edge||title.top<16||body.bottom<=edge)return;
        const amount=Math.min(title.top-16,body.bottom-edge+8);
        if(amount>0)window.scrollBy({top:amount,behavior:
          window.matchMedia?.('(prefers-reduced-motion: no-preference)')?.matches?'smooth':'instant'});
      });
    });
  }
  const seal=find('#privacy');
  if(seal&&typeof IntersectionObserver==='function'){
    const once=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){once.disconnect();seal.dataset.placed='true'}
    });
    once.observe(seal);
  }
})();

