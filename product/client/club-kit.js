import {aliasColor} from './aliases.js'
/** The introductory set is authored against the bundled, fictional
 * photography club. Its coordinates NEVER run against a user's images. */
import {paintScene} from './core.js'
import {normalizeDesign,planningWidth,paintDesignedPage} from './design.js'
import {button,el} from './ui.js'
import {createExcerptSnapshot} from './excerpt-plan.js'
import {groupPlan,publicationPages} from './export-series.js'

const actors=[[254,'A'],[414,'B'],[656,'B'],[994,'C'],[1154,'A'],[1380,'D'],[1540,'B'],[1710,'C'],[1870,'B'],[2106,'A'],[2266,'B'],[2436,'B'],[2758,'D'],[2918,'B'],[3088,'C'],[3248,'A']]
export function clubSteps(state){
  if(state.sample!=='club'||state.frames.length!==3||state.seams.length!==2||state.frames.some(f=>f.width!==780||f.height!==1688)||state.layout.width!==780||state.layout.height!==3564||
    state.seams.some((s,i)=>s.status!=='auto'||1688-s.cutBefore-s.cutAfter!==[924,952][i]))
    throw Error('示例拼接需人工检查，未套用遮挡。')
  const masks=[]
  const block=(x,y,w,h,extra={})=>masks.push({id:'club-'+(masks.length+1),x,y,w,h,source:'manual',color:'#1b1c1d',...extra})
  for(const [y,alias] of actors){
    block(alias==='B'?668:24,y-4,88,88,{alias,color:aliasColor(alias),kind:'avatar',source:'cast'})
    if(alias!=='B')block(125,y-4,65,38,{source:'name',kind:'name'})
  }
  // Title, quoted sender, mention, meeting point, both ticket references,
  // pass image. Manually authored: these are NOT auto-detection claims.
  for(const [x,y,w,h] of [[208,98,364,58],[298,562,60,44],[150,1046,104,54],
    [304,1554,250,54],[286,2158,110,54],[366,2280,110,54]])block(x,y,w,h)
  block(389,2438,226,226,{kind:'qr'})
  const redacted={...state,masks}
  const excerpt={sourceWidth:780,sourceHeight:3564,mode:'keep',separator:'dots',
    ranges:[{start:237,end:973},{start:1689,end:2030},{start:2737,end:3067}]}
  const selected={...redacted,excerpt}
  const design=normalizeDesign({theme:'press',title:'周末扫街，去不去？',subtitle:'关于器材、天气和合照的三个问答',byline:'周末摄影社',margin:5,radius:1,accent:'#f45334',numbering:true})
  return [redacted,selected,{...selected,design}]
}

export function clubPreview(state){
  const steps=clubSteps(state),final=steps.at(-1)
  const snap=createExcerptSnapshot({...final,paint:(ctx,r)=>paintScene(ctx,final.layout,final.masks,r)})
  const {width,height}=snap.layout
  const format='portrait',mode='slices',design=final.design
  const plan=groupPlan({width:planningWidth(width,format,design),sourceWidth:width,height,format,spans:snap.excerptInfo.spans,masks:snap.masks})
  const pages=publicationPages({width,height,format,mode,design,plan})
  return {snap,pages,steps}
}

// References are deliberate: an imported project or an edited copy that
// still carries a sample label must never get a free pass on data loss.
export function exampleMemory(){
  const pristine=new WeakSet()
  return {
    remember(state){pristine.add(state)},
    changed(state,saved){
      return !!state&&state!==saved&&(!!saved||!pristine.has(state))
    }
  }
}

const clubText=[
  '周日扫街，手机也能参加吗？当然！这次只练一件事：用前景给画面加个框。配图是拱门外的帆船和日落。',
  '下雨也去吗？小雨照常，暴雨会改期。上午十点前我在群里通知。',
  '拍完能把大合照发出去吗？先问过入镜的朋友。不同意的，就换一张不露脸的。'
]

export function paintClubPage(canvas,page,snap){
  canvas.width=page.width;canvas.height=page.height
  const ctx=canvas.getContext('2d')
  if(!ctx||ctx.isContextLost?.())throw Error('无法显示成片，请关闭其他图片再试。')
  paintDesignedPage(ctx,page,snap.paint)
  if(ctx.isContextLost?.())throw Error('无法显示成片，请关闭其他图片再试。')
}

// A peek is not an editor session. There is no project/history mutation
// until the explicit hand-off, and Esc always leaves the user a way back.
export function showClubProof({state,ui,onEdit}){
  const {snap,pages,steps}=clubPreview(state)
  const cards=pages.map((page,i)=>{
    const control=button('',{cls:'club-paper'})
    const canvas=el('canvas')
    paintClubPage(canvas,page,snap)
    canvas.setAttribute('aria-hidden','true')
    control.append(canvas)
    control.setAttribute('aria-label','放大第 '+(i+1)+' 张。'+clubText[i])
    control.setAttribute('aria-pressed','false')
    return control
  })
  const {body,footer,signal,dialog,close}=ui.dialog({title:'成片预览',width:1460,className:'club-proof'})
  const stack=el('div','club-stack')
  stack.style.setProperty('--paper-width',pages[0].width+'px')
  const hint=el('span','club-proof-hint','共 3 张 · 点图放大')
  const back=button('返回三张',{cls:'btn ghost',glyph:'left',onClick:overview})
  const edit=button('编辑这组',{cls:'btn primary',onClick:()=>{
    handoff=true
    close()
    onEdit(steps)
  }})
  let selected=null,scroll=0,handoff=false
  back.hidden=true
  function overview(){
    if(!selected)return
    const previous=selected,i=cards.indexOf(previous)
    selected=null
    dialog.classList.remove('club-enlarged')
    for(const card of cards)card.hidden=false
    previous.setAttribute('aria-pressed','false')
    previous.setAttribute('aria-label','放大第 '+(i+1)+' 张。'+clubText[i])
    back.hidden=true;hint.hidden=false
    previous.focus({preventScroll:true})
    body.scrollLeft=0;body.scrollTop=scroll
    // A phone may have rotated during inspection. Don't restore a stale
    // desktop scroll position with keyboard focus off the visible sheet.
    const row=previous.getBoundingClientRect(),windowRect=body.getBoundingClientRect()
    if(row.bottom<=windowRect.top||row.top>=windowRect.bottom)
      body.scrollTop+=row.top-windowRect.top-12
  }
  for(const [i,card] of cards.entries()){
    card.addEventListener('click',event=>{
      if(selected){overview();return}
      const before=card.getBoundingClientRect()
      const x=event.detail?(event.clientX-before.left)/before.width:.5
      const y=event.detail?(event.clientY-before.top)/before.height:.5
      selected=card;scroll=body.scrollTop
      dialog.classList.add('club-enlarged')
      for(const entry of cards)entry.hidden=entry!==card
      card.setAttribute('aria-pressed','true')
      card.setAttribute('aria-label','缩小第 '+(i+1)+' 张。'+clubText[i])
      hint.hidden=true;back.hidden=false
      card.focus({preventScroll:true})
      const after=card.getBoundingClientRect(),viewport=body.getBoundingClientRect()
      body.scrollLeft+=after.left-viewport.left+after.width*x-body.clientWidth/2
      body.scrollTop+=after.top-viewport.top+after.height*y-body.clientHeight/2
    })
    stack.append(card)
  }
  body.append(stack);footer.append(hint,back,edit)
  dialog.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&selected){e.preventDefault();overview()}
  })
  signal.addEventListener('abort',()=>{
    for(const card of cards)card.firstChild.width=card.firstChild.height=1
    if(!handoff)for(const {canvas} of state.frames)canvas.width=canvas.height=1
  },{once:true})
}
