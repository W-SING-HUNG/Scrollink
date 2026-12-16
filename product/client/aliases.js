/** Optional display labels for visually similar icons. Not identity decisions.
 * Stroke geometry is deliberately platform-independent: no font files,
 * external requests or gaps cut through the underlying opaque redaction. */
export const PALETTE=['#334dae','#955024','#15685e','#744796','#973d59','#326485','#485825','#614538']
export function letterCode(n){
  if(!Number.isSafeInteger(n)||n<0)return ''
  let result=''
  for(let i=n+1;i>0;i=Math.floor((i-1)/26))result=String.fromCharCode(65+(i-1)%26)+result
  return result
}
export function inkFor(hex) {
  const rgb=hex.match(/[0-9a-fA-F]{2}/g)?.map(n=>parseInt(n,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
  if(!rgb||rgb.length!==3)return '#fff'
  const y=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722
  return y>.179?'#111315':'#fff'
}
export function aliasColor(label){
  let i=0
  for(const c of label)i=i*26+c.charCodeAt(0)-64
  return PALETTE[Math.max(0,i-1)%PALETTE.length]
}
export function assignAliases(existing,found,classes,reserved=[]){
  // Include visible prior covers as reference swatches so a second scan can
  // inherit an existing label. Never reuse one letter for two new groups.
  const palette=new Map(reserved.concat(existing).filter(m=>m.alias).map(m=>[m.alias,m.color]))
  const byGroup=new Map(),conflicts=new Set()
  existing.forEach((m,i)=>{
    const group=classes[i]
    if(!(group>=0)||!m.alias)return
    const label=byGroup.get(group)
    if(label&&label!==m.alias)conflicts.add(group)
    else byGroup.set(group,m.alias)
  })
  let next=0
  return found.map((m,i)=>{
    const group=classes[i+existing.length]
    if(!Number.isInteger(group)||group<0||conflicts.has(group)||m.kind!=='avatar')return m
    let alias=byGroup.get(group)
    if(!alias){
      while(palette.has(letterCode(next)))next++
      alias=letterCode(next)
      palette.set(alias,PALETTE[next%PALETTE.length])
      byGroup.set(group,alias)
      next++
    }
    return {...m,suggestedAlias:alias,suggestedColor:palette.get(alias)}
  })
}
const marks={
  A:'1,14 5,2 9,14|2.5,10 7.5,10',
  B:'1.5,14 1.5,2 6.2,2 8.2,3.4 8.2,6.2 6,8 1.5,8|6,8 8.6,9.4 8.6,12.4 6.4,14 1.5,14',
  C:'8.5,4 6.5,2 3.5,2 1.5,4 1.5,12 3.5,14 6.5,14 8.5,12',
  D:'1.5,14 1.5,2 5.5,2 8.5,4.8 8.5,11.2 5.5,14 1.5,14',
  E:'8.5,2 1.5,2 1.5,14 8.5,14|1.5,8 7.5,8',
  F:'8.5,2 1.5,2 1.5,14|1.5,8 7,8',
  G:'8.5,4 6.5,2 3.5,2 1.5,4 1.5,12 3.5,14 6.5,14 8.5,12 8.5,8.5 5.5,8.5',
  H:'1.5,2 1.5,14|8.5,2 8.5,14|1.5,8 8.5,8',
  I:'2,2 8,2|5,2 5,14|2,14 8,14',
  J:'3,2 8.5,2 8.5,11.5 6.5,14 3.5,14 1.5,12',
  K:'1.5,2 1.5,14|8.5,2 1.5,9|4.4,6.1 9,14',
  L:'1.5,2 1.5,14 8.5,14',
  M:'1,14 1,2 5,9 9,2 9,14',
  N:'1.5,14 1.5,2 8.5,14 8.5,2',
  O:'1.5,4 3.5,2 6.5,2 8.5,4 8.5,12 6.5,14 3.5,14 1.5,12 1.5,4',
  P:'1.5,14 1.5,2 6,2 8.5,3.8 8.5,7.3 6,9 1.5,9',
  Q:'1.5,4 3.5,2 6.5,2 8.5,4 8.5,11.5 6,14 3.5,14 1.5,12 1.5,4|5.5,10.5 9,14',
  R:'1.5,14 1.5,2 6,2 8.5,3.8 8.5,6.8 6,8.5 1.5,8.5|5.2,8.5 9,14',
  S:'8.5,3.8 6.3,2 3.5,2 1.5,4 1.5,6.2 8.5,9.4 8.5,12 6.5,14 3.5,14 1.5,12.2',
  T:'1,2 9,2|5,2 5,14',
  U:'1.5,2 1.5,11.8 3.5,14 6.5,14 8.5,11.8 8.5,2',
  V:'1,2 5,14 9,2',
  W:'0.5,2 2.8,14 5,7 7.2,14 9.5,2',
  X:'1.5,2 8.5,14|8.5,2 1.5,14',
  Y:'1,2 5,8 9,2|5,8 5,14',
  Z:'1,2 9,2 1,14 9,14'
}
const glyphs=Object.fromEntries(Object.entries(marks).map(([letter,strokes])=>[
  letter,strokes.split('|').map(line=>line.split(' ').map(pair=>pair.split(',').map(Number)))
]))

function traceAlias(ctx,alias,ink,x,y,w,h){
  const total=13*alias.length-3
  const scale=Math.min(h/25,w/(total+8))
  ctx.save()
  try {
    ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
    ctx.translate(x+(w-total*scale)/2,y+(h-16*scale)/2)
    ctx.scale(scale,scale)
    ctx.strokeStyle=ink
    ctx.lineWidth=2.15;ctx.lineCap='round';ctx.lineJoin='round'
    ctx.beginPath()
    for(let i=0;i<alias.length;i++){
      for(const line of glyphs[alias[i]]){
        for(let j=0;j<line.length;j++){
          const [px,py]=line[j]
          if(j===0)ctx.moveTo(px+i*13,py)
          else ctx.lineTo(px+i*13,py)
        }
      }
    }
    ctx.stroke()
  } finally {ctx.restore()}
}

// Drawing the same vector through two different page/strip clips can subtly
// change its antialiasing. Rasterize the whole letter once, then sample it at
// integer positions. Tiles contain only the synthetic strokes on transparent
// pixels: no source image, names, coordinates, or mask IDs are retained.
const stamps=new Map()
const maxStamps=24, maxPixels=1048576, maxEdge=384
let stampPixels=0
function discard(key){
  const tile=stamps.get(key)
  stamps.delete(key)
  stampPixels-=tile.width*tile.height
  tile.width=tile.height=1
}
function glyphTile(alias,ink,w,h){
  const key=alias+':'+ink+':'+w+'x'+h
  const cached=stamps.get(key)
  if(cached){
    const brush=cached.getContext('2d')
    if(brush&&!brush.isContextLost?.()){
      stamps.delete(key)
      stamps.set(key,cached)
      return cached
    }
    discard(key)
  }
  const size=w*h
  while(stamps.size&&(stamps.size>=maxStamps||stampPixels+size>maxPixels)){
    discard(stamps.keys().next().value)
  }
  const tile=document.createElement('canvas')
  tile.width=w;tile.height=h
  const brush=tile.getContext('2d')
  if(!brush||brush.isContextLost?.())return null
  traceAlias(brush,alias,ink,0,0,w,h)
  if(brush.isContextLost?.())return null
  // A restored canvas is blank even if isContextLost() is false by then.
  // Older evicted tiles can deliver a late event after a key is reused.
  tile.addEventListener?.('contextlost',()=>{
    if(stamps.get(key)===tile)discard(key)
  },{once:true})
  stamps.set(key,tile)
  stampPixels+=size
  return tile
}
export function paintAlias(ctx,mask){
  const {alias,w,h,x,y}=mask
  if(typeof alias!=='string'||!/^[A-Z]{1,4}$/.test(alias)||
    ![w,h,x,y].every(Number.isFinite)||Math.min(w,h)<10)return
  const ink=inkFor(typeof mask.color==='string'?mask.color:'#1b1c1d')
  if(typeof document!=='undefined'&&typeof ctx.drawImage==='function'){
    const tw=Math.min(maxEdge,Math.floor(w)),th=Math.min(maxEdge,Math.floor(h))
    try {
      const tile=glyphTile(alias,ink,tw,th)
      if(tile){
        ctx.drawImage(tile,Math.floor(x+(w-tw)/2),Math.floor(y+(h-th)/2))
        return
      }
    } catch {
      // A memory-constrained device can still draw the vector directly.
    }
  }
  try {traceAlias(ctx,alias,ink,x,y,w,h)}
  catch { /* A missing decoration must not undo the solid mask beneath it. */ }
}

