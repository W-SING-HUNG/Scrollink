// The demo is a closed, public fixture. No chooser, account, storage or network.
// The editor's three stitched frames are the sole pixel source all the way to disk.
import {clubSteps} from './club-kit.js'
import {paintScene} from './core.js'
import {createExcerptSnapshot} from './excerpt-plan.js'
import {publicationPages,groupPlan} from './export-series.js'
import {planningWidth,paintDesignedPage} from './design.js'
import {buildOutput} from './export-render.js'
import {paper,paperRatio} from './export-binary.js'

export const demoSteps=['stitch','redact','excerpt','export']
export const demoCuts=['器材','天气','合照']
export const demoSeparators=['dots','line','fold']
export const demoModes=['long','slices','pdf']

export function readDemo(initial=''){
  const obj=initial&&typeof initial==='object'?initial:null
  const entry=typeof initial==='string'?initial:''
  const i=entry.indexOf('#'),hash=i<0?'':entry.slice(i+1)
  const params=new URLSearchParams(i<0?entry:entry.slice(0,i))
  const get=key=>obj?obj[key]:params.get(key)
  const cut=/^(?:tour-[1-7]{1,3}-)?cut-([1-7][012])$/.exec(hash)?.[1]
  const code=Number(obj&&/^[1-7][012]$/.test(String(obj.code))?obj.code:cut||70)
  const step=demoSteps.includes(get('step'))?get('step'):demoSteps.includes(hash)?hash:cut?'excerpt':'stitch'
  return {step,code,bits:Math.trunc(code/10),separator:demoSeparators[code%10],
    mode:demoModes.includes(get('mode'))?get('mode'):'long',
    anonymous:![false,0,'0'].includes(get('anonymous'))}
}

// The two digits are enough to port all 21 cuts; navigation cannot overwrite edits.
export function editDemo(current,action,value){
  const state=readDemo(current)
  if(action==='step'&&demoSteps.includes(value))state.step=value
  if(action==='mode'&&demoModes.includes(value))state.mode=value
  if(action==='anonymous'&&typeof value==='boolean')state.anonymous=value
  if(action==='toggle'&&Number.isInteger(value)&&value>=0&&value<=2){
    const next=state.bits^(1<<value)
    if(next)state.bits=next
  }
  if(action==='separator'&&demoSeparators.includes(value))state.separator=value
  state.code=10*state.bits+demoSeparators.indexOf(state.separator)
  return state
}

// A high-contrast rule for this small, phone-sized example. This is baked into
// the same synthetic gap rows as the proof, NOT a DOM imitation of the export.
function ruled(snapshot){
  const {paint,excerptInfo:{gaps},layout:{width,height}}=snapshot
  if(!gaps.length||snapshot.excerpt.separator!=='line')return snapshot
  return {...snapshot,paint(ctx,r={x:0,y:0,w:width,h:height}){
    paint(ctx,r)
    for(const gap of gaps){
      if(gap.y+gap.h<=r.y||gap.y>=r.y+r.h)continue
      ctx.save()
      try{
        ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip()
        ctx.fillStyle='#444b57'
        ctx.fillRect(17,gap.y+Math.floor((gap.h-4)/2),width-34,4)
      }finally{ctx.restore()}
    }
  }}
}

// Never split a short answer between sheets. Reserve the synthetic mark
// for the outgoing page; no extra, missing or duplicate pixel rows.
function pdfPlan(width,height,spans){
  const cuts=[0]
  for(const s of spans)if(s.y&&s.y+s.h-cuts.at(-1)>Math.floor(width*paperRatio))cuts.push(s.y)
  return {cuts:[...cuts,height]}
}

export function composeDemo(source,input){
  const state=readDemo(input)
  const [redacted,,edition]=clubSteps(source)
  const selected=(_,i)=>Boolean(state.bits&(1<<i))
  const topics=demoCuts.filter(selected)
  const masks=state.anonymous?redacted.masks:[]
  const paint=(c,r)=>paintScene(c,source.layout,masks,r)
  const excerpt={...edition.excerpt,separator:state.separator,ranges:edition.excerpt.ranges.filter(selected)}
  const snap=ruled(createExcerptSnapshot({layout:source.layout,masks,paint,excerpt}))
  const {width,height}=snap.layout,{spans}=snap.excerptInfo
  const {mode}=state,format=mode==='pdf'?'a4':'portrait'
  const design=mode==='slices'?{...edition.design,
    subtitle:state.bits===7?edition.design.subtitle:topics.join('、')+(topics.length===2?' · 两个问答':' · 问答摘录')}:null
  const plan=mode==='slices'?groupPlan({width:planningWidth(width,format,design),sourceWidth:width,
    height,format,spans:spans.length>1?spans:null,masks:snap.masks}):mode==='pdf'?pdfPlan(width,height,spans):null
  const pages=publicationPages({width,height,mode,format,plan,design}).map(p=>({...p,sourceWidth:width}))
  const name='周末摄影社-'+topics.join('和')+(state.anonymous?'':'-未匿名')+(mode==='slices'?'-分张':'')
  return {state,topics,snap,paint,masks,pages,name,format,mode,width,height}
}

export function encodeDemo(doc,{signal,onProgress}={}){
  const {width,pages,mode,format,name,snap}=doc
  return buildOutput({width,pages,mode,format,name,paint:snap.paint,signal,onProgress})
}

// Match the PDF encoder's placement: image at the top of A4 with 24 pt
// margins, one common scale for the whole set. Never rasterise the proof.
export function demoPaper(doc,page){
  if(doc.mode!=='pdf')return {width:page.width,height:page.height,x:0,y:0}
  const m=paper.margin,scale=Math.min(...doc.pages.map(p=>
    Math.min((paper.width-2*m)/p.width,(paper.height-2*m)/p.height)))
  return {width:paper.width/scale,height:paper.height/scale,x:(paper.width/scale-page.width)/2,y:m/scale}
}
export function drawDemoPage(ctx,doc,index){
  paintDesignedPage(ctx,doc.pages[index],doc.snap.paint)
}
