/**
 * Narrow fixture oracle, not a general archive or document reader. Accept
 * only the actual "天气 + 合照 / 已匿名 / 分隔线" demo downloads. No extraction,
 * no network, no user projects. Run using Node 24.x as documented.
 */
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {inflateSync,crc32} from 'node:zlib'
import {createHash} from 'node:crypto'

function load(file){
  const s=statSync(file)
  assert(s.isFile()&&s.size>0&&s.size<=8*1024*1024,'expected a small sample file')
  return readFileSync(file)
}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
function rgb(bytes,w,h){
  const stride=3*w,extent=(stride+1)*h
  const src=inflateSync(bytes,{maxOutputLength:extent})
  assert.equal(src.length,extent)
  const data=Buffer.alloc(stride*h)
  for(let y=0;y<h;y++){
    const filter=src[y*(stride+1)]
    assert(filter===1||filter===2,'unexpected sample predictor')
    for(let i=0;i<stride;i++){
      const j=y*stride+i
      data[j]=src[j+y+1]+(filter===1?(i<3?0:data[j-3]):(y?data[j-stride]:0))
    }
  }
  return data
}
function png(input,w,h){
  assert.equal(input.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(input.readUInt32BE(16),w);assert.equal(input.readUInt32BE(20),h)
  assert.equal(input.subarray(24,29).toString('hex'),'0802000000')
  const body=[]
  let start=8,tag=''
  while(start<input.length){
    const len=input.readUInt32BE(start),stop=start+8+len
    tag=input.toString('ascii',start+4,start+8)
    assert(['IHDR','IDAT','IEND'].includes(tag))
    assert.equal(crc32(input.subarray(start+4,stop)),input.readUInt32BE(stop))
    if(tag==='IDAT')body.push(input.subarray(start+8,stop))
    start=stop+4
  }
  assert.equal(tag,'IEND')
  return rgb(Buffer.concat(body),w,h)
}
function album(bytes){
  let offset=0
  const parts=[]
  for(const i of [1,2]){
    assert.equal(bytes.readUInt32LE(offset),0x04034b50)
    assert.equal(bytes.readUInt16LE(offset+8),0)
    const n=bytes.readUInt32LE(offset+18)
    assert.equal(n,bytes.readUInt32LE(offset+22))
    const pos=offset+30+bytes.readUInt16LE(offset+26)
    assert.equal(bytes.readUInt16LE(offset+28),0)
    assert.equal(bytes.toString('utf8',offset+30,pos),'周末摄影社-天气和合照-分张-0'+i+'.png')
    const entry=bytes.subarray(pos,pos+n)
    assert.equal(entry.length,n)
    assert.equal(crc32(entry),bytes.readUInt32LE(offset+14))
    parts.push(entry)
    offset=pos+n
  }
  assert.equal(bytes.readUInt32LE(offset),0x02014b50)
  const end=bytes.length-22
  assert.equal(bytes.readUInt32LE(end),0x06054b50)
  assert.equal(bytes.readUInt16LE(end+10),2)
  assert.equal(bytes.readUInt32LE(end+16),offset)
  return parts
}
function pdf(bytes){
  const text=bytes.toString('latin1')
  assert(text.startsWith('%PDF-1.5'))
  assert.equal(text.match(/\/Subtype \/Image /g)?.length,1)
  assert.equal(text.match(/\/Type \/Page /g)?.length,1)
  const image=/\/Subtype \/Image \/Width 780 \/Height 685 [^\n]+?\/Length (\d+) >>\nstream\n/.exec(text)
  assert(image,'expected one native 780 by 685 image')
  const start=image.index+image[0].length
  return rgb(bytes.subarray(start,start+Number(image[1])),780,685)
}
function compare(){
  const files=process.argv.slice(2)
  assert(files.length===3||files.length===4,'pass long.png album.zip image.pdf [second.png]')
  const [a,z,p,single]=files.map(load)
  const long=png(a,780,685),sheets=album(z),embedded=pdf(p)
  assert(embedded.equals(long),'PDF and long PNG differ')
  if(single)assert(single.equals(sheets[1]),'current download differs from ZIP page two')
  let retained=0
  for(const [i,start,top,h] of [[0,0,444,341],[1,355,449,330]]){
    const card=png(sheets[i],870,1160)
    const control=png(load(new URL('../product/web/case-'+(i+2)+'.png',import.meta.url)),870,1160)
    for(let r=0;r<h;r++){
      const a=3*((top+r)*870+45),b=3*((start+r)*780)
      const row=card.subarray(a,a+3*780)
      assert(row.equals(control.subarray(a,a+3*780)),'case pixels differ')
      assert(row.equals(long.subarray(b,b+3*780)),'retained row differs')
      retained+=780
    }
  }
  let rule=0
  for(let y=346;y<350;y++)for(let x=17;x<763;x++){
    assert.equal(long.readUIntBE((y*780+x)*3,3),0x444b57)
    rule++
  }
  console.log(JSON.stringify({retained,rule,pdfPixels:780*685,zipPages:2,
    secondChecked:Boolean(single),sha256:[a,z,p,...sheets].map(sha)},null,2))
}
try{compare()}catch{
  console.error('未通过。请按顺序传入示例“天气、合照 / 已匿名 / 分隔线”的长图 PNG、分张 ZIP、图片 PDF，可附第二张 PNG。')
  process.exitCode=1
}
