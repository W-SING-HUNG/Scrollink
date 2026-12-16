import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {crc32,encodeRaster,pngFile,pdfFile,zipFile} from '../product/client/export-binary.js';
import {safeStem,retitleOutput} from '../product/client/export-render.js';

const bytesOf=async blob=>Buffer.from(await blob.arrayBuffer());
const unzipIdat=(png,w,h)=>{
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  let i=8,seen=[];
  const parts=[];
  while (i<png.length) {
    const n=png.readUInt32BE(i), name=png.subarray(i+4,i+8).toString();
    const bytes=png.subarray(i+8,i+8+n);
    assert.equal(png.readUInt32BE(i+8+n),crc32(png.subarray(i+4,i+8+n)));
    if (name==='IHDR') {
      assert.equal(bytes.readUInt32BE(0),w);
      assert.equal(bytes.readUInt32BE(4),h);
      assert.equal(bytes.subarray(8).toString('hex'),'0802000000');
    } else if (name==='IDAT') parts.push(bytes);
    else assert.equal(name,'IEND','only critical chunks');
    seen.push(name); i+=n+12;
  }
  assert.equal(i,png.length);
  assert.equal(seen[0],'IHDR');
  assert.equal(seen.at(-1),'IEND');
  return inflateSync(Buffer.concat(parts));
};
function decodeRGB(stream,w,h) {
  assert.equal(stream.length,(w*3+1)*h);
  const out=Buffer.alloc(w*h*3);
  let at=0, to=0;
  for(let y=0;y<h;y++) {
    const filter=stream[at++];
    assert.ok(filter===1||filter===2);
    for(let i=0;i<3*w;i++) {
      const prev=filter===1?(i<3?0:out[to-3]):(y===0?0:out[to-w*3]);
      out[to++]=stream[at++]+prev;
    }
  }
  return out;
}
function fixture(w,h) {
  const rgb=Buffer.alloc(w*h*3), rgba=Buffer.alloc(w*h*4);
  for(let i=0;i<w*h;i++) {
    const a=i%13===0?0:i%7===1?85:255;
    for(let c=0;c<3;c++) {
      const v=(Math.imul(2654435761,i+c*13)>>>13)&255;
      rgba[i*4+c]=v;
      rgb[i*3+c]=Math.round((v*a+255*(255-a))/255);
    }
    rgba[i*4+3]=a;
  }
  return {rgb,read:(y,rows)=>rgba.subarray(y*w*4,(y+rows)*w*4)};
}
test('CRC-32 checks the canonical vector even with split input',()=>{
  assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
  assert.equal(crc32(Buffer.from('6789'),crc32(Buffer.from('12345'))),0xcbf43926);
});
test('Windows-compatible direct and ZIP names preserve non-reserved Unicode labels',async()=>{
  for(const stem of ['NUL','prn','AUX','con','COM1','LPT9','COM¹','com²','Com³','LPT¹','lpt²','LPT³']){
    for(const ext of ['','.png','.pdf.zip','.笔记']){
      const value=safeStem(stem+ext);
      assert.equal(value,'_'+stem+(ext==='.笔记'?ext:''));
      assert.equal(safeStem(value),value);
    }
  }
  for(const name of ['出行记录²','COM10','LPT1 纪念','我的 COM¹'])assert.equal(safeStem(name),name);
  const picture={name:'before.png',blob:new Blob(['drawing'])};
  const direct=await retitleOutput({pictures:[picture],file:picture},'COM²');
  assert.equal(direct.file.name,'_COM².png');
  const album=await retitleOutput({pictures:[picture,picture]},'LPT³.笔记');
  assert.equal(album.file.name,'_LPT³.笔记.zip');
  assert.deepEqual(album.pictures.map(p=>p.name),['_LPT³.笔记-01.png','_LPT³.笔记-02.png']);
});
test('ZIP retitles do not re-read immutable PNG bytes or bypass cancellation',async()=>{
  let reads=0;
  class Counted extends Blob {
    slice(...args) { reads++;return super.slice(...args); }
  }
  const blob=new Counted([new Uint8Array(1048577).fill(47)]);
  await zipFile([{name:'one.png',blob}]);
  assert.equal(reads,2);
  await zipFile([{name:'two.png',blob}]);
  assert.equal(reads,2);
  const ctl=new AbortController();ctl.abort();
  await assert.rejects(zipFile([{name:'three.png',blob}],{signal:ctl.signal}),{name:'AbortError'});
});
for(const stored of [false,true]) {
  test('PNG preserves every composed RGB row, removes transparency and has no ancillary chunks ('+(stored?'fallback':'native')+')',async()=>{
    for(const [width,height,stripRows] of [[1,1,1],[29,17,3],[97,1117,317],[7,35921,63],[1277,229,43]]) {
      const {rgb,read}=fixture(width,height);
      const raster=await encodeRaster({width,height,stripRows,read,stored});
      const png=await bytesOf(pngFile(raster));
      const got=decodeRGB(unzipIdat(png,width,height),width,height);
      assert.deepEqual(got,rgb);
    }
  });
}
test('PDF cross-references, image lengths and per-page data stay exact',async()=>{
  const pages=[], wanted=[];
  for(const [width,height] of [[277,113],[277,331],[277,397]]) {
    const {rgb,read}=fixture(width,height);
    wanted.push(rgb);
    pages.push(await encodeRaster({width,height,read}));
  }
  const blob=pdfFile(pages), pdf=await bytesOf(blob);
  assert.equal(blob.type,'application/pdf');
  const text=pdf.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.5\n%'));
  assert.ok(!text.includes('/Metadata')&&!text.includes('/Info '));
  const xref=Number(text.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  const references=text.slice(xref).split('\n');
  assert.equal(references[0],'xref');
  assert.equal(references[1],'0 12');
  for(let id=1;id<12;id++) {
    const at=Number(references[id+2].slice(0,10));
    assert.ok(text.startsWith(id+' 0 obj\n',at));
    if (id>=5 && (id-5)%3===0) {
      const n=(id-5)/3, {width:w,height:h}=pages[n];
      const stream=text.indexOf('stream\n',at)+7;
      const len=Number(text.slice(at,stream).match(/\/Length (\d+)/)[1]);
      assert.ok(text.startsWith('\nendstream',stream+len));
      assert.deepEqual(decodeRGB(inflateSync(pdf.subarray(stream,stream+len)),w,h),wanted[n]);
    }
  }
});
test('ZIP has UTF-8 names, stored entries, neutral timestamps and valid central offsets',async()=>{
  const files=[{name:'01.png',blob:new Blob(['first'])},{name:'叠影-02.png',blob:new Blob([Buffer.alloc(1083126,215)])}];
  const archive=await bytesOf(await zipFile(files));
  const end=archive.length-22;
  assert.equal(archive.readUInt32LE(end),0x06054b50);
  assert.equal(archive.readUInt16LE(end+10),files.length);
  let pos=archive.readUInt32LE(end+16);
  for(const file of files) {
    assert.equal(archive.readUInt32LE(pos),0x02014b50);
    const k=archive.readUInt16LE(pos+28), at=archive.readUInt32LE(pos+42);
    assert.equal(archive.readUInt32LE(at),0x04034b50);
    assert.equal(archive.readUInt16LE(at+6),0x0800);
    assert.equal(archive.readUInt16LE(at+8),0);
    assert.equal(archive.readUInt16LE(at+12),33);
    assert.equal(archive.subarray(pos+46,pos+46+k).toString(),file.name);
    assert.equal(archive.subarray(at+30,at+30+k).toString(),file.name);
    const payload=archive.subarray(at+30+k,at+30+k+file.blob.size);
    assert.equal(archive.readUInt32LE(at+14),crc32(payload));
    assert.deepEqual(payload,await bytesOf(file.blob));
    pos+=46+k;
  }
  assert.equal(pos,end);
  await assert.rejects(zipFile([files[0],files[0]]),/重复/);
  await assert.rejects(zipFile([{...files[0],name:'../x'}]),/无效/);
});
test('interrupts without returning a partial file; rejects malformed rows',async()=>{
  const {read}=fixture(11,20);
  for(const stored of [false,true]) {
    const controller=new AbortController();
    let calls=0;
    await assert.rejects(encodeRaster({
      width:11,height:20,read,stripRows:4,stored,signal:controller.signal,
      onProgress(progress){calls++;if(progress>=0.5)controller.abort();}
    }),e=>e.name==='AbortError');
    assert.equal(calls,3);
    await assert.rejects(encodeRaster({width:3,height:1,read:()=>new Uint8Array(11),stored}),/不完整/);
  }
  await assert.rejects(encodeRaster({width:-1,height:1,read}),/尺寸无效/);
  assert.throws(()=>pdfFile([]),/页面/);
});
