import {el,button,dialog,icon,toast} from './ui.js'
import {inkFor,letterCode,PALETTE} from './aliases.js'
import {clamp,normalizeRect,getTrimLimits,paintScene,overlapsExisting,paintMask,formatPixels,coverageRecords,hiddenMasks} from './core.js'

export function localInfo() {
  const {body,footer,close}=dialog({title:'图片与隐私',width:558,className:'local-info'})
  const items=[
    ['lock','图片处理','拼接、查找和导出在当前浏览器完成，原图不上传。'],
    ['restore','项目保存','在此浏览器保存项目，或下载加密项目文件以便换设备继续编辑。项目含未遮挡的原图，项目名、时间和大小可见。排版模板保存样式及所填署名。'],
    ['mask','成品检查','使用「逐屏检查」核对头像、昵称和号码。导出时，遮挡会合并到成品图像，原图的定位等元数据会移除。']
  ]
  for(const [glyph,name,desc] of items){
    const row=el('div','local-item'),img=el('div','local-item-ico'),text=el('div')
    img.innerHTML=icon(glyph,21)
    text.append(el('h3',null,name),el('p',null,desc));row.append(img,text);body.append(row)
  }
  footer.append(button('关闭',{cls:'btn primary',onClick:()=>close()}))
}
export function drawMini(canvas,doc,{x=0,y=0,w=doc.layout.width,h=doc.layout.height}={},maxW=230,maxH=180) {
  const scale=Math.min(maxW/w,maxH/h)
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  ctx.scale(canvas.width/w,canvas.height/h);ctx.translate(-x,-y)
  const layers=doc.masks.filter(m=>m.y<y+h&&m.y+m.h>y&&m.x<x+w&&m.x+m.w>x)
  paintScene(ctx,doc.layout,layers,{x,y,w,h},doc.marks)
}
export function candidateThumbnail(canvas,doc,target) {
  // Preserve contextual text around each candidate, but honour existing masks.
  const {width,height}=doc.layout
  const maxH=Math.min(height,Math.max(48,Math.round(target.h*2.2),Math.round(target.w/1.85)))
  const maxW=Math.min(width,Math.max(Math.floor(maxH*2.25),Math.round(target.w*1.3)))
  const x=clamp(Math.round(target.x+target.w/2-maxW/2),0,width-maxW)
  const y=clamp(Math.round(target.y+target.h/2-maxH/2),0,height-maxH)
  drawMini(canvas,doc,{x,y,w:maxW,h:maxH},420,190)
  const context=canvas.getContext('2d')
  if(!context)return
  context.setTransform(1,0,0,1,0,0)
  const dx=(target.x-x)*canvas.width/maxW
  const dy=(target.y-y)*canvas.height/maxH
  const dw=target.w*canvas.width/maxW,dh=target.h*canvas.height/maxH
  context.lineJoin='round'
  context.strokeStyle='#ffffff';context.lineWidth=6;context.strokeRect(dx-2,dy-2,dw+4,dh+4)
  context.strokeStyle='#db4227';context.lineWidth=3;context.strokeRect(dx-2,dy-2,dw+4,dh+4)
}
export function openCandidates({doc,found,match=false,names=false,onApply}){
  const items=found.map(value=>{
    const r=normalizeRect(value,doc.layout)
    return r && !overlapsExisting(r,doc.masks) ? {...r,toneChanged:!!value.toneChanged,kind:value.kind||'match',score:Number(value.score)||0,suggestedAlias:value.suggestedAlias,suggestedColor:value.suggestedColor} : null
  }).filter(Boolean).sort((a,b)=>a.y-b.y||a.x-b.x)
  if(!items.length){
    toast(names?'未找到其他重复昵称。可框选补遮。':match?'未找到相似位置。可手动扩大选区后再查。':doc.masks.length?'未找到其他候选位置。':'未找到头像或二维码。可框选遮挡。')
    return
  }
  const title=names?'确认重复昵称':match?'确认其他相似位置':'确认头像与二维码'
  const description=names?'核对左侧相似头像旁的短文字，勾选昵称相同的橙框。':
    match?(items.some(m=>m.toneChanged)?'原选区已遮住。颜色不同的图案请核对后手动勾选。':'原选区已遮住。勾选其他需要遮挡的橙框。'):
    '以下位置按长图顺序排列。取消勾选要保留的头像或二维码。'
  const {body,footer,close,signal}=dialog({title,width:785,description,className:'candidates-dialog'})
  const followup=el('label','cand-next'),namesOpt=el('input')
  namesOpt.type='checkbox'
  followup.append(namesOpt,el('span',null,'下一步检查重复昵称'))
  const left=mask=>(mask.kind==='avatar'||mask.alias)&&mask.x+mask.w<=doc.layout.width*.265
  const priorLeft=doc.masks.filter(left).length
  const mayReview=!match&&!names&&items.some(left)&&priorLeft+items.filter(left).length>=2
  const tools=el('div','cand-tools'),count=el('strong','cand-count')
  const group=el('div','cand-tool-group')
  const choices=new Set(),inputs=[],selectors=[]
  const aliasColors=new Map(hiddenMasks(doc).concat(doc.masks).filter(m=>m.alias).map(m=>[m.alias,m.color]))
  for(const item of items)if(item.suggestedAlias)aliasColors.set(item.suggestedAlias,item.suggestedColor)
  const assignments=items.map(item=>item.suggestedAlias||'')
  const canGroup=assignments.some(Boolean)
  let grouped=false
  const groups=el('div','cand-groups')
  const groupTip=el('p','cand-note')
  const modes=el('div','cand-modes')
  const groupActions=el('div','cand-groups-row')
  const plainMode=button('纯色遮挡',{cls:'cand-mode',onClick:()=>setMode(false)})
  const aliasMode=button('按图案分组',{cls:'cand-mode',onClick:()=>setMode(true)})
  function setMode(value){
    grouped=value
    plainMode.setAttribute('aria-pressed',String(!value));aliasMode.setAttribute('aria-pressed',String(value))
    groupTip.textContent=value?'相似头像共用代号。修改代号会选中该项，昵称请单独遮挡。':'用同一代号标记相似头像，方便阅读对话。'
    groups.classList.toggle('is-grouped',value)
    groupActions.hidden=!value
    for(const control of selectors)control.row.hidden=!value
    updateGroupButtons()
  }
  function updateGroupButtons(){
    if(!grouped)return
    const focused=groupActions.contains(document.activeElement)?document.activeElement.dataset.code:null
    const sums=new Map()
    assignments.forEach((label,i)=>{
      if(!label)return
      const bucket=sums.get(label)??{total:0,n:0}
      bucket.total++;if(choices.has(i))bucket.n++
      sums.set(label,bucket)
    })
    const nodes=[]
    const codes=[...sums].sort(([a],[b])=>a.length-b.length||a.localeCompare(b))
    for(const [label,{total,n}] of codes){
      const text=(n===total?'取消勾选':'勾选')+'代号 '+label+' 的全部 '+total+' 处'
      const b=button('',{cls:'cand-group-chip',title:text,onClick:()=>{
        assignments.forEach((value,i)=>{
          if(value!==label)return
          inputs[i].checked=n!==total
          if(n!==total)choices.add(i)
          else choices.delete(i)
        })
        update()
      }})
      const badge=el('span','cand-letter',label)
      badge.style.backgroundColor=aliasColors.get(label);badge.style.color=inkFor(aliasColors.get(label))
      b.dataset.code=label
      b.setAttribute('aria-label',text);b.setAttribute('aria-pressed',String(n===total))
      b.append(badge,el('span',null,n+' / '+total));nodes.push(b)
    }
    groupActions.replaceChildren(...nodes)
    if(focused)nodes.find(n=>n.dataset.code===focused)?.focus({preventScroll:true})
  }
  function refreshSelectors(force){
    // Long transcripts can have hundreds of distinct icons. Don't build
    // an N² option list for controls below the fold or in plain-colour mode.
    const sparse=selectors.length*aliasColors.size>1800
    for(const {selector,i,tag} of selectors){
      if(force!=null&&i!==force)continue
      const label=assignments[i]
      const list=sparse&&force!==i?(label?[label]:[]):[...aliasColors.keys()]
      const choices=[new Option('纯色',''),...list.map(code=>new Option('代号 '+code,code)),new Option('新代号','+')]
      selector.replaceChildren(...choices);selector.value=label
      tag.textContent=label
      tag.hidden=!label
      if(label){tag.style.backgroundColor=aliasColors.get(label);tag.style.color=inkFor(aliasColors.get(label))}
    }
  }
  function addSelector(i,tile){
    const row=el('div','cand-style')
    const selector=el('select')
    const tag=el('span','cand-letter')
    selector.setAttribute('aria-label','头像 '+(i+1)+' 的代号')
    const expand=()=>{if(selector.options.length!==aliasColors.size+2)refreshSelectors(i)}
    selector.addEventListener('focus',expand)
    selector.addEventListener('pointerdown',expand)
    selector.onchange=()=>{
      if(selector.value==='+'){
        let n=0
        while(aliasColors.has(letterCode(n)))n++
        assignments[i]=letterCode(n)
        aliasColors.set(assignments[i],PALETTE[n%PALETTE.length])
      }else assignments[i]=selector.value
      // Changing this item intentionally opts the cover in. An unchecked
      // dropdown must never silently imply it will be applied at export.
      inputs[i].checked=true;choices.add(i)
      if(selectors.length*aliasColors.size<=1800)refreshSelectors()
      else refreshSelectors(i)
      update()
    }
    const chevron=el('span','cand-chevron');chevron.innerHTML=icon('chevron-down',16)
    row.append(tag,selector,chevron);tile.append(row);selectors.push({row,selector,i,tag})
  }
  const add=button('应用遮挡',{cls:'btn primary',glyph:'mask',onClick:()=>{
    const selected=items.flatMap((item,i)=>{
      if(!choices.has(i))return []
      const alias=grouped?assignments[i]:''
      return [alias?{...item,alias,color:aliasColors.get(alias)}:item]
    })
    if(!selected.length)return
    close()
    onApply(selected,{checkNames:mayReview&&namesOpt.checked&&!namesOpt.disabled})
  }})
  function update(){
    if(mayReview){
      namesOpt.disabled=priorLeft+items.filter((m,i)=>choices.has(i)&&left(m)).length<2
      if(namesOpt.disabled)namesOpt.checked=false
      followup.lastChild.textContent=namesOpt.disabled?'检查重复昵称需先勾选两个左侧头像':'下一步检查重复昵称'
      followup.classList.toggle('is-disabled',namesOpt.disabled)
      followup.title=namesOpt.disabled?'先勾选至少两个相似的左侧头像':'检查相似头像右边重复出现的昵称，不会自动勾选'
    }
    count.textContent='已选 '+choices.size+' / '+items.length+' 处'
    add.disabled=choices.size===0
    add.lastChild.textContent=choices.size?'遮挡 '+choices.size+' 处':'选择要遮挡的位置'
    updateGroupButtons()
  }
  function choose(fn){
    choices.clear()
    inputs.forEach((node,i)=>{
      const on=fn(items[i],i);node.checked=on
      if(on)choices.add(i)
    })
    update()
  }
  for(const [label,filter] of [['全选',()=>true],['高相似',item=>item.score>=.85],['清除选择',()=>false]]){
    if(names&&label==='高相似')continue
    group.append(button(label,{cls:'btn small ghost',onClick:()=>choose(filter)}))
  }
  tools.append(count,group)
  const grid=el('div','cand-grid')
  const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
    if(signal.aborted)return
    for(const entry of entries){
      const canvas=entry.target
      if(entry.isIntersecting)candidateThumbnail(canvas,doc,items[Number(canvas.dataset.candidate)])
      else canvas.width=canvas.height=1
    }
  },{root:body,rootMargin:'260px'})
  signal.addEventListener('abort',()=>{
    observer?.disconnect()
    for(const canvas of grid.querySelectorAll('canvas'))canvas.width=canvas.height=1
  },{once:true})
  items.forEach((item,i)=>{
    const tile=el('div','cand-tile'),box=el('label','cand-pick')
    const imgBox=el('span','cand-preview')
    const area=el('canvas')
    area.setAttribute('aria-hidden','true')
    area.width=area.height=1
    area.dataset.candidate=String(i)
    if(observer)observer.observe(area)
    else candidateThumbnail(area,doc,item)
    imgBox.append(area)
    const label=el('span','cand-label')
    const input=el('input')
    input.type='checkbox'
    inputs.push(input)
    const type=item.kind==='name'?'昵称':item.kind==='avatar'?'头像':item.kind==='qr'?'二维码':'相似位置'
    input.setAttribute('aria-label',type+' '+(i+1))
    input.addEventListener('change',()=>{if(input.checked)choices.add(i);else choices.delete(i);update()})
    const status=el('span',null,type+' '+(i+1))
    const at=el('span','cand-at',item.toneChanged?'颜色有别':item.score<.85?'待核对':'图中 '+Math.round(100*(item.y+item.h/2)/doc.layout.height)+'%')
    label.append(input,status,at);box.append(imgBox,label);tile.append(box)
    if(canGroup&&item.kind==='avatar')addSelector(i,tile)
    grid.append(tile)
  })
  if(canGroup){
    modes.setAttribute('role','group');modes.setAttribute('aria-label','头像遮挡样式')
    modes.append(plainMode,aliasMode);groups.append(modes,groupTip,groupActions)
    body.append(groups);refreshSelectors();setMode(false)
  }
  if(mayReview)body.append(followup)
  body.append(tools,grid)
  const warning=el('p','cand-warning',(found.length>=180?'已列出当前候选。应用后可继续查找其他位置。':'')+(names?'请另查未重复出现的昵称、引用和正文。':'请另查昵称、号码和地址。'))
  body.append(warning)
  footer.append(button('取消',{cls:'btn',onClick:()=>close()}),add)
  choose(item=>!names&&item.score>=.85)
}
export function openTrim({doc,onApply}) {
  const {frames,seams,trim,layout,masks}=doc
  const limits=getTrimLimits(frames,seams)
  const records=coverageRecords(masks,layout,doc.coverage)
  const values={...trim}
  const {body,footer,signal,close}=dialog({title:'裁去首尾',description:'点按或拖动橙线，灰色部分将不再出现在长图中。',width:694,className:'edge-dialog'})
  const panels=el('div','edge-panels')
  const controls=[]
  const summary=el('div','edge-summary')
  const apply=button('应用裁边',{cls:'btn primary',onClick:()=>{
    close()
    if(values.top!==trim.top||values.bottom!==trim.bottom)onApply({...values})
  }})
  function update(){
    const h=layout.height+trim.top+trim.bottom-values.top-values.bottom
    summary.textContent=formatPixels(layout.width)+' × '+formatPixels(h)+' px'
    for(const state of controls)state.refresh()
  }
  for(const key of ['top','bottom']){
    const first=key==='top',other=first?'bottom':'top'
    const name=first?'顶部':'底部',seg=first?layout.segments[0]:layout.segments.at(-1)
    const full=seg.h+(first?seg.top:seg.bottom)+(frames.length===1?trim[other]:0)
    const maximum=()=>Math.max(0,limits[key]-(frames.length===1?values[other]:0))
    const panel=el('section','edge-panel')
    const heading=el('div','edge-heading')
    const numeric=el('input','edge-value');numeric.type='number';numeric.min='0';numeric.step='1'
    numeric.inputMode='numeric';numeric.setAttribute('aria-label',name+'裁去的像素数')
    const valLabel=el('label','edge-label');valLabel.append(numeric,el('span',null,'px'))
    heading.append(el('strong',null,'裁去'+name),valLabel)
    const preview=el('div','edge-preview')
    const canvas=el('canvas')
    const edge=el('span','edge-marker'),shade=el('span','edge-shade')
    preview.append(canvas,shade,edge)
    const slider=el('input','edge-slider')
    slider.type='range';slider.min='0';slider.step='1';slider.setAttribute('aria-label',name+'裁边')
    const actions=el('div','edge-actions')
    function set(n){values[key]=clamp(Math.round(Number(n)||0),0,maximum());update()}
    actions.append(button('减少 1 像素',{cls:'btn icon-btn small',glyph:'minus',iconOnly:true,onClick:()=>set(values[key]-1)}),slider,button('增加 1 像素',{cls:'btn icon-btn small',glyph:'plus',iconOnly:true,onClick:()=>set(values[key]+1)}))
    slider.oninput=()=>set(slider.value)
    numeric.oninput=()=>{if(numeric.value!=='')set(numeric.value)}
    numeric.onchange=()=>set(numeric.value)
    numeric.onblur=()=>{numeric.value=String(values[key])}
    let viewing=0, start=0, drag=null
    function refresh(){
      numeric.max=slider.max=String(maximum())
      if(String(values[key])!==numeric.value && (document.activeElement!==numeric || numeric.value!==''))numeric.value=String(values[key])
      slider.value=String(values[key])
      const coord=first?values[key]:full-values[key]
      if(!drag){
        viewing=Math.max(1,Math.min(full,Math.round(layout.width*.8)))
        start=clamp(Math.round(coord-viewing*(first?.35:.65)),0,full-viewing)
      }
      const origin=first?0:seg.frame.height-full
      const factor=Math.min(660/layout.width,540/viewing)
      canvas.width=Math.max(1,Math.round(layout.width*factor));canvas.height=Math.max(1,Math.round(viewing*factor))
      const ctx=canvas.getContext('2d')
      if(ctx){
        ctx.scale(canvas.width/layout.width,canvas.height/viewing)
        ctx.drawImage(seg.frame.canvas,0,start+origin,layout.width,viewing,0,0,layout.width,viewing)
        ctx.translate(0,-start-origin)
        for(const record of records)for(const part of record.anchors){
          if(part.id===seg.frame.id)paintMask(ctx,{...record.mask,y:part.y,h:part.h})
        }
      }
      const y=clamp(100*(coord-start)/viewing,0,100)
      edge.style.top=y+'%'
      shade.style.top=(first?0:y)+'%'
      shade.style.height=(first?y:100-y)+'%'
    }
    function point(e){
      if(drag!==e.pointerId)return
      const r=preview.getBoundingClientRect()
      const coord=start+clamp((e.clientY-r.top)/r.height,0,1)*viewing
      set(first?coord:full-coord)
    }
    preview.onpointerdown=e=>{
      if(e.button!==0||drag!==null)return
      drag=e.pointerId;preview.setPointerCapture(drag);point(e)
    }
    preview.onpointermove=point
    preview.onpointerup=preview.onpointercancel=preview.onlostpointercapture=e=>{
      if(e.pointerId===drag){drag=null;refresh()}
    }
    controls.push({refresh})
    panel.append(heading,preview,actions);panels.append(panel)
  }
  body.append(panels,el('p','edge-warning','原图保留。调整裁边后请检查新显示的区域。'))
  footer.append(summary,button('重置',{cls:'btn ghost',glyph:'reset',onClick:()=>{values.top=values.bottom=0;update()}}),apply)
  update()
  signal.addEventListener('abort',()=>{for(const c of panels.querySelectorAll('canvas'))c.width=c.height=1})
}

