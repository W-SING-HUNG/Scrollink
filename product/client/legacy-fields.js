// Only validate and retain legacy project fields. No tools or output engines.
// Preserve unrecognized fields when editing or cropping a saved project.
import {themes} from './design.js'

export const REEL_LIMIT=6
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const label=(s,max)=>typeof s==='string'?Array.from(s.slice(0,200).replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,max).join(''):''
const color=s=>typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s)?s.toLowerCase():null
const tick=n=>Math.round(n*10000)/10000
export const INTRO_SECONDS=2
export function minMovieLength(stops,coverIntro=false){
  // Two stationary ends and at least two seconds of actual motion.
  return 4+(coverIntro?INTRO_SECONDS:0)+stops.reduce((sum,s)=>sum+s.sec,0)
}
export function normalizeReel(raw) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
  const theme=themes.find(t=>t.key===raw.theme)
  if(!theme&&raw.theme!=='none')return null
  const stops=[]
  if(Array.isArray(raw.stops))for(const item of raw.stops.slice(0,36)) {
    if(!item||!Number.isFinite(item.p))continue
    const p=tick(clamp(item.p,0,1))
    if(stops.some(s=>Math.abs(s.p-p)<.012))continue
    stops.push({p,sec:Number.isFinite(item.sec)?clamp(Math.round(item.sec),1,3):2,note:label(item.note,28)})
    // Only auto-composed stops carry a normalized visual centre. A manual
    // adjustment clears the anchor and locks the user's chosen position.
    if(Number.isFinite(item.anchor)&&item.anchor>0&&item.anchor<1)stops.at(-1).anchor=tick(clamp(item.anchor,.0001,.9999))
    if(Array.isArray(item.subject)&&item.subject.length===2&&item.subject.every(Number.isFinite)){
      const [a,b]=item.subject.map(x=>tick(clamp(x,0,1)))
      if(a<b)stops.at(-1).subject=[a,b]
    }
    if(stops.length===REEL_LIMIT)break
  }
  stops.sort((a,b)=>a.p-b.p)
  const omitIntro=['byline','subtitle','kicker'].filter(key=>Array.isArray(raw.omitIntro)&&raw.omitIntro.slice(0,9).includes(key))
  return {
    ...(omitIntro.length?{omitIntro}:{}),
    ratio:['portrait','square'].includes(raw.ratio)?raw.ratio:'story',
    coverIntro:raw.coverIntro===true,
    format:['mp4','webm'].includes(raw.format)?raw.format:'auto',
    width:raw.width===1080?1080:720,
    theme:theme?.key||'none',
    accent:color(raw.accent)||theme?.accent||'#fb573b',
    title:label(raw.title,20),
    motion:['linear','pages'].includes(raw.motion)?raw.motion:'smooth',
    duration:clamp(Number.isFinite(raw.duration)?Math.round(raw.duration):12,minMovieLength(stops,raw.coverIntro===true),60),
    progress:raw.progress!==false,spotlight:raw.spotlight===true,stops
  }
}
const invalid=()=>{throw new Error('旧项目的样式字段无效。')}
export function normalizeStyleCast(input){
  if(input==null)return null
  if(!Array.isArray(input)||input.length!==3)invalid()
  return input.map(a=>{
    if(!a||!Number.isInteger(a.index)||a.index<0||a.index>23||!Number.isInteger(a.tone)||a.tone<0||a.tone>8||
       !Number.isInteger(a.prop)||a.prop<0||a.prop>6||typeof a.caption!=='boolean')invalid()
    return {index:a.index,tone:a.tone,prop:a.prop,caption:a.caption}
  })
}
