import {uid} from './core.js'

export const LIMITS=Object.freeze({count:24,bytes:24*1024*1024,perImage:16_000_000,width:4096,height:16384,pixels:64_000_000,compactPixels:36_000_000})
export function pixelBudget(){
  const memory=globalThis.navigator?.deviceMemory
  return (memory && memory<=4) || globalThis.matchMedia?.('(max-width: 800px)')?.matches ?LIMITS.compactPixels:LIMITS.pixels
}
function fail(message){throw new Error(message)}
const typeError='只支持静态 PNG、JPG 和 WebP 图片。'
const maybeAbort=signal=>{if(signal?.aborted)throw new DOMException('已取消','AbortError')}
export function inspectImage(bytes) {
  // Read only container headers, before allocating a raster surface.
  const b=bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const view=new DataView(b.buffer,b.byteOffset,b.byteLength)
  const ascii=(p,n)=>String.fromCharCode(...b.subarray(p,p+n))
  const be=p=>view.getUint32(p), le=p=>view.getUint32(p,true), u16=p=>view.getUint16(p), u16le=p=>view.getUint16(p,true)
  if(b.length>=24&&b[0]===137&&ascii(1,7)==='PNG\r\n\x1a\n'&&ascii(12,4)==='IHDR'){
    for(let p=8;p+8<=b.length;){
      const t=ascii(p+4,4)
      if(t==='acTL')fail('暂不支持动图，请先保存静态截图。')
      if(t==='IDAT'||t==='IEND')break
      p+=be(p)+12
    }
    return {format:'PNG',width:be(16),height:be(20)}
  }
  if(b.length>=30&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'){
    const code=ascii(12,4)
    if(code==='VP8X'){
      if(b[20]&2)fail('暂不支持动图，请先保存静态截图。')
      const u24=i=>b[i]+(b[i+1]<<8)+(b[i+2]<<16)
      return {format:'WebP',width:u24(24)+1,height:u24(27)+1}
    }
    if(code==='VP8 '&&b[23]===0x9d&&b[24]===1&&b[25]===42)return {format:'WebP',width:u16le(26)&0x3fff,height:u16le(28)&0x3fff}
    if(code==='VP8L'&&b[20]===47){
      const n=le(21)
      return {format:'WebP',width:(n&0x3fff)+1,height:((n>>>14)&0x3fff)+1}
    }
  }
  if(b.length>=12&&b[0]===0xff&&b[1]===0xd8){
    let rotated=false
    for(let i=2;i+4<=b.length;){
      if(b[i++]!==0xff)break
      while(b[i]===0xff)i++
      const type=b[i++]
      if(type===0xda||type===0xd9||i+2>b.length)break
      if(type===1 || (type>=0xd0&&type<=0xd8))continue
      const size=u16(i)
      if(size<2||i+size>b.length)break
      if(type===0xe1&&size>=16&&ascii(i+2,6)==='Exif\x00\x00'){
        const base=i+8,little=ascii(base,2)==='II'
        const tag=p=>view.getUint16(p,little)
        const dir=base+view.getUint32(base+4,little)
        if(dir+2<=i+size){
          for(let j=0,n=tag(dir);j<n;j++){
            const p=dir+2+12*j
            if(p+12>i+size)break
            if(tag(p)===274&&tag(p+2)===3){
              const orientation=tag(p+8)
              rotated=orientation>=5 && orientation<=8
              break
            }
          }
        }
      }
      if(type>=0xc0&&type<=0xcf&&![0xc4,0xc8,0xcc].includes(type)&&size>=8){
        const h=u16(i+3),w=u16(i+5)
        return {format:'JPG',width:rotated?h:w,height:rotated?w:h}
      }
      i+=size
    }
    fail('无法读取这张 JPG 的尺寸，请重新保存后再试。')
  }
  fail(typeError)
}
function ensureSize({width,height}) {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)fail('图片的尺寸无效。')
  if(width>LIMITS.width||height>LIMITS.height) fail('请使用宽不超过 4,096、高不超过 16,384 像素的截图。')
  if(width*height>LIMITS.perImage)fail('单张图片不能超过 1,600 万像素。')
}
export function planImport(inputs,existing=[],budget=pixelBudget()) {
  if(!inputs.length)fail('没有找到可读取的图片。')
  if(inputs.length+existing.length>LIMITS.count)fail('最多同时编辑 24 张截图。请减少图片数量。')
  inputs.forEach(ensureSize)
  const width=existing[0]?.width||Math.min(...inputs.map(meta=>meta.width))
  const items=inputs.map(item=>{
    const height=Math.max(1,Math.round(item.height*width/item.width))
    ensureSize({width,height})
    return {...item,outputHeight:height}
  })
  const pixels=existing.reduce((n,f)=>n+f.width*f.height,0)+items.reduce((n,i)=>n+i.outputHeight*width,0)
  if(pixels>budget)fail('这组图超出了当前设备的 '+(budget/10000).toLocaleString('zh-CN')+' 万像素限制，请减少图片数量。')
  return {width,items,pixels,resize:items.some(it=>it.width!==width)}
}
export async function inspectFiles(files,existing=[],{signal,onProgress=()=>{}}={}) {
  if(!files.length||files.length+existing.length>LIMITS.count) return planImport(files,existing)
  const records=[]
  for(const [n,file] of files.entries()){
    maybeAbort(signal)
    try{
      if(!file.size)fail('文件为空。')
      if(file.size>LIMITS.bytes)fail('单张图片不能超过 24 MiB。')
      const data=await file.arrayBuffer()
      const meta=inspectImage(data)
      ensureSize(meta)
      records.push({...meta,file,name:file.name||'粘贴的截图 '+(n+1)})
    }catch(error){
      throw new Error('第 '+(n+1)+' 张：'+(error.message||'图片损坏，无法打开。'))
    }
    onProgress((n+1)/files.length)
  }
  return planImport(records,existing)
}
async function decode(file) {
  if(typeof createImageBitmap==='function'){
    try{
      const b=await createImageBitmap(file)
      return {img:b,w:b.width,h:b.height,release:()=>b.close()}
    }catch{/* Native HTMLImageElement fallback for WebKit. */}
  }
  const img=new Image(),href=URL.createObjectURL(file)
  try{
    await new Promise((resolve,reject)=>{
      img.onload=resolve
      img.onerror=()=>reject(new Error('图片损坏或浏览器不支持此格式。'))
      img.src=href
    })
    return {img,w:img.naturalWidth,h:img.naturalHeight,release:()=>{img.removeAttribute('src')}}
  }finally{URL.revokeObjectURL(href)}
}
export async function decodePlan(plan,{signal,onProgress=()=>{}}={}) {
  const {width,items}=plan,frames=[]
  try{
    for(const [i,item] of items.entries()){
      maybeAbort(signal)
      const {img,w,h,release}=await decode(item.file)
      try{
        maybeAbort(signal)
        if(w!==item.width||h!==item.height)fail('第 '+(i+1)+' 张图片的方向或尺寸异常，请重新截图或另存为 PNG。')
        const height=item.outputHeight
        const canvas=document.createElement('canvas')
        canvas.width=width;canvas.height=height
        const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
        if(!ctx||ctx.isContextLost?.())fail('可用内存不足，请减少图片数量。')
        ctx.fillStyle='#ffffff'
        ctx.fillRect(0,0,width,height)
        ctx.imageSmoothingEnabled=w!==width||h!==height
        ctx.imageSmoothingQuality=ctx.imageSmoothingEnabled?'high':'low'
        ctx.drawImage(img,0,0,width,height)
        if(ctx.isContextLost?.())fail('画布空间不足，请减少图片数量。')
        frames.push({id:uid('src'),name:item.name,width,height,canvas})
      }finally{release()}
      onProgress((i+1)/items.length)
    }
    return frames
  }catch(err){for(const f of frames){f.canvas.width=f.canvas.height=1}throw err}
}
