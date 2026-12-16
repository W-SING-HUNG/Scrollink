/**
 * Format 2: magic + fresh salt; authenticated manifest followed by exactly
 * one independently nonced encrypted PNG per frame. Header and record index
 * are bound as AAD. The authenticator is checked before any PNG is decoded.
 * A key is derived for this operation only, never exported or persisted.
 */
const MAGIC = [83,67,82,79,76,76,48,50]
const META_LIMIT=4*1024*1024, IMAGE_LIMIT=70*1024*1024, MAX_FILE=300*1024*1024
const fail=message=>{throw new Error(message)}
function check(signal) {
  if(signal?.aborted)throw new DOMException('已取消','AbortError')
}
export function archiveSupport(){
  return !!(globalThis.crypto?.subtle && globalThis.crypto?.getRandomValues)
}
async function keyFor(password,salt,mode) {
  if(!archiveSupport())fail('当前浏览器不支持本地加密。请使用较新的 Chrome、Edge 或 Safari。')
  if(typeof password!=='string'||[...password].length<8||password.length>128||!password.trim())fail('请填写 8 至 128 位的项目密码。')
  const data=new TextEncoder().encode(password)
  try{
    const base=await crypto.subtle.importKey('raw',data,'PBKDF2',false,['deriveKey'])
    return await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
      {name:'AES-GCM',length:256},false,[mode])
  }finally{data.fill(0)}
}
function params(header,pos,iv){
  const aad=new Uint8Array(25);aad.set(header);aad[24]=pos
  return {name:'AES-GCM',iv,additionalData:aad,tagLength:128}
}
function asPNG(canvas,frame) {
  // Never replace a good project with an archive whose raster no longer
  // matches the frame dimensions (for example, a released 1×1 surface).
  const intact=()=>{
    if(!canvas||canvas.width!==frame.width||canvas.height!==frame.height)return false
    const ctx=canvas.getContext('2d')
    return !!ctx&&!ctx.isContextLost?.()
  }
  if(!intact())fail('画布不可读取，请重试。')
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(!blob||!blob.size||!intact())reject(new Error('截图打包失败。请先导出成品，关闭其他应用后重试。'))
    else resolve(blob)
  },'image/png'))
}
export async function encodeArchive(manifest,frames,password,{signal,onProgress=()=>{},render=asPNG}={}) {
  if(!Array.isArray(frames)||!frames.length||frames.length>24||manifest?.frames?.length!==frames.length)fail('没有可保存的图片。')
  check(signal)
  const data=new TextEncoder().encode(JSON.stringify(manifest))
  if(data.length>META_LIMIT)fail('项目记录太多，请精简后重试。')
  if(!archiveSupport())fail('需要支持本地加密的浏览器。')
  const header=crypto.getRandomValues(new Uint8Array(24));header.set(MAGIC)
  const chunks=[header],key=await keyFor(password,header.slice(8),'encrypt')
  let size=header.length
  async function add(index,bytes){
    check(signal)
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const cipher=await crypto.subtle.encrypt(params(header,index,iv),key,bytes)
    const prefix=new Uint8Array(16)
    new DataView(prefix.buffer).setUint32(0,cipher.byteLength,true)
    prefix.set(iv,4)
    size+=16+cipher.byteLength
    if(size>MAX_FILE)fail('项目过大，暂不能保存。请先导出一份成品。')
    chunks.push(prefix,cipher)
    onProgress((index+1)/(1+frames.length))
    check(signal)
  }
  try{await add(0,data)}finally{data.fill(0)}
  for(const [i,frame] of frames.entries()) {
    check(signal)
    const blob=await render(frame.canvas,frame)
    if(!blob?.size||blob.size>IMAGE_LIMIT)fail('单张图片无法打包。')
    const bytes=new Uint8Array(await blob.arrayBuffer())
    try{await add(i+1,bytes)}finally{bytes.fill(0)}
  }
  return new Blob(chunks,{type:'application/octet-stream'})
}
export async function decodeArchive(file,password,validate,consume,{signal,onProgress=()=>{}}={}) {
  const bad=()=>fail('项目不完整或格式不受支持，请使用原始 .scrollink 文件。')
  if(!file||file.size>MAX_FILE||file.size<57)bad()
  check(signal)
  const header=new Uint8Array(await file.slice(0,24).arrayBuffer())
  if(!MAGIC.every((b,i)=>header[i]===b))bad()
  const key=await keyFor(password,header.slice(8),'decrypt')
  let offset=24
  async function record(index,limit) {
    check(signal)
    if(offset+16>file.size)bad()
    const prefix=await file.slice(offset,offset+16).arrayBuffer()
    const length=new DataView(prefix).getUint32(0,true)
    offset+=16
    if(length<=16||length>limit+16||offset+length>file.size)bad()
    const ciphertext=await file.slice(offset,offset+length).arrayBuffer()
    offset+=length
    const param=params(header,index,new Uint8Array(prefix,4))
    try{return new Uint8Array(await crypto.subtle.decrypt(param,key,ciphertext))}
    catch{fail(index?'项目内容不完整或已改动，请尝试其他副本。':'密码不正确，或项目文件已损坏。')}
  }
  const data=await record(0,META_LIMIT)
  let manifest
  try{manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))}
  catch{bad()}finally{data.fill(0)}
  check(signal)
  if(!Array.isArray(manifest?.frames)||!manifest.frames.length||manifest.frames.length>24)bad()
  const state=validate(manifest)
  onProgress(1/(manifest.frames.length+1))
  for(const i of manifest.frames.keys()){
    const bytes=await record(i+1,IMAGE_LIMIT)
    try{
      check(signal)
      await consume(state,bytes,i)
    }finally{bytes.fill(0)}
    onProgress((i+2)/(manifest.frames.length+1))
  }
  if(offset!==file.size)bad()
  check(signal)
  return state
}
