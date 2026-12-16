/*
 * Scrollink | local output codecs
 * Input: rows of the FINAL composition only, never source files, filenames
 * or edit records. Read in short bands instead of allocating a giant bitmap.
 * One lossless RGB stream works for both PNG and PDF (PNG predictor 15).
 */
const utf8 = new TextEncoder();
const asBytes = s => utf8.encode(s);
const BE = x => Uint8Array.of(x >>> 24, x >>> 16, x >>> 8, x);
const MAX_ZIP = 0xffffffff;
const CRC = Uint32Array.from({length:256}, (_, i) => {
  for (let k=0; k<8; k++) i = (i>>>1) ^ ((i&1) ? 0xedb88320 : 0);
  return i >>> 0;
});

export function crc32(bytes, prev=0) {
  let crc = prev ^ 0xffffffff;
  for (let i=0; i<bytes.length; i++) crc = (crc>>>8) ^ CRC[(crc ^ bytes[i]) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
export function checkAbort(signal) {
  if (signal?.aborted) throw new DOMException('已取消导出', 'AbortError');
}
const valid = n => Number.isSafeInteger(n) && n>0 && n<=0x7fffffff;
function requireSize(w,h) {
  if (!valid(w) || !valid(h)) throw new RangeError('图像尺寸无效，请返回检查拼接区域。');
}

// RFC 1950 + RFC 1951 stored blocks. Older WebViews without CompressionStream
// still get a valid lossless PNG/PDF, at the cost of a larger file.
function storedZlib() {
  const parts=[Uint8Array.of(0x78,0x01)];
  let a=1, b=0;
  return {
    write(bytes) {
      for (let at=0; at<bytes.length; at+=65535) {
        const block=bytes.subarray(at,at+65535), n=block.length;
        parts.push(Uint8Array.of(0,n,n>>>8,~n,(~n)>>>8),block);
        for (let i=0; i<n; i++) { a+=block[i]; b+=a; }
        a%=65521; b%=65521;
      }
    },
    close() {
      parts.push(Uint8Array.of(1,0,0,255,255),BE((b<<16)|a));
      return parts;
    },
    abort() { parts.length=0; }
  };
}

function zlib(stored) {
  if (stored || typeof CompressionStream!=='function') return storedZlib();
  let stream;
  try { stream = new CompressionStream('deflate'); }
  catch { return storedZlib(); }
  const writer=stream.writable.getWriter(), reader=stream.readable.getReader();
  const parts=[];
  // Read and write concurrently to respect backpressure on mobile browsers.
  const finished=(async () => {
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if (done) break;
        if (value.length) parts.push(value);
      }
      return null;
    } catch (e) { return e; } finally { reader.releaseLock(); }
  })();
  return {
    write(bytes) { return writer.write(bytes); },
    async close() {
      await writer.close();
      const err=await finished;
      if (err) throw err;
      return parts;
    },
    async abort(err) {
      try { await writer.abort(err); } catch { /* already closed */ }
      await finished;
      parts.length=0;
    }
  };
}

// Flatten onto white before compression: even a fully transparent input pixel
// with hidden RGB cannot be recovered from a delivered file. Choose between
// Up and Sub for each row by sampling differences across the row.
function filterRows(data,width,rows,previous) {
  const stride=width*3;
  if (!data || data.length!==width*rows*4) {
    throw new Error('读取图像不完整，请关闭其他标签页后重试。');
  }
  const out=new Uint8Array((stride+1)*rows);
  let prev=previous, row=new Uint8Array(stride), at=0, to=0;
  for (let y=0; y<rows; y++) {
    for (let p=0; p<stride; p+=3,at+=4) {
      const alpha=data[at+3];
      if (alpha===255) {
        row[p]=data[at]; row[p+1]=data[at+1]; row[p+2]=data[at+2];
      } else {
        for (let c=0; c<3; c++) {
          row[p+c]=255-Math.round((255-data[at+c])*alpha/255);
        }
      }
    }
    let sub=row[0], up=Math.abs(row[0]-prev[0]);
    for (let p=3; p<stride; p+=21) {
      sub+=Math.abs(row[p]-row[p-3]);
      up+=Math.abs(row[p]-prev[p]);
    }
    if (up<=sub) {
      out[to++]=2;
      for (let p=0; p<stride; p++) out[to++]=row[p]-prev[p];
    } else {
      out[to++]=1;
      out[to++]=row[0]; out[to++]=row[1]; out[to++]=row[2];
      for (let p=3; p<stride; p++) out[to++]=row[p]-row[p-3];
    }
    const temp=prev; prev=row; row=temp;
  }
  return {out,prev};
}

/**
 * read(y, rows) -> RGBA Uint8Array / Uint8ClampedArray (or Promise).
 * Memory depends on strip height and compressed file, not raw frame height.
 */
export async function encodeRaster({width,height,read,signal,onProgress,stripRows,stored=false}) {
  requireSize(width,height);
  const band=stripRows ?? Math.max(1,Math.min(384,Math.floor(360000/width)));
  if (!valid(band)) throw new RangeError('导出分带高度无效。');
  checkAbort(signal);
  const sink=zlib(stored);
  let prev=new Uint8Array(3*width);
  try {
    for (let y=0; y<height; y+=band) {
      const rows=Math.min(band,height-y);
      checkAbort(signal);
      const data=await read(y,rows);
      checkAbort(signal);
      const filtered=filterRows(data,width,rows,prev);
      prev=filtered.prev;
      await sink.write(filtered.out);
      onProgress?.((y+rows)/height);
    }
    checkAbort(signal);
    const parts=await sink.close();
    checkAbort(signal);
    return {width,height,parts};
  } catch (err) {
    await sink.abort(err);
    throw err;
  }
}

function pngChunk(type,data) {
  const key=asBytes(type);
  return [BE(data.length),key,data,BE(crc32(data,crc32(key)))];
}
export function pngFile({width,height,parts}) {
  requireSize(width,height);
  // Only new image pixels and essential PNG chunks; no EXIF, text or previews.
  const signature=Uint8Array.of(137,80,78,71,13,10,26,10);
  const ihdr=Uint8Array.of(...BE(width),...BE(height),8,2,0,0,0);
  const chunks=[signature,...pngChunk('IHDR',ihdr)];
  for (const part of parts) chunks.push(...pngChunk('IDAT',part));
  chunks.push(...pngChunk('IEND',new Uint8Array()));
  return new Blob(chunks,{type:'image/png'});
}

export const paper=Object.freeze({width:595.276,height:841.89,margin:24});
export const paperRatio=(paper.height-2*paper.margin)/(paper.width-2*paper.margin);
export function pdfFile(pages) {
  if (!pages.length) throw new RangeError('没有可以保存的页面。');
  const {width:W,height:H,margin:M}=paper;
  const capacity=(pages.length*3)+3;
  const positions=new Array(capacity).fill(0);
  const parts=[];
  let size=0;
  function emit(chunk) {
    const bytes=typeof chunk==='string' ? asBytes(chunk) : chunk;
    size+=bytes.byteLength;
    parts.push(bytes);
  }
  function object(id,body) {
    positions[id]=size;
    emit(id+' 0 obj\n');
    if (typeof body==='function') body(); else emit(body);
    emit('\nendobj\n');
  }
  const num=n=>Number(n.toFixed(4));
  const mag=Math.min(...pages.map(p=>Math.min((W-2*M)/p.width,(H-2*M)/p.height)));
  emit('%PDF-1.5\n');
  emit(Uint8Array.of(37,226,227,207,211,10));
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  const links=pages.map((_,i)=>(3+i*3)+' 0 R').join(' ');
  object(2,'<< /Type /Pages /Count '+pages.length+' /Kids [ '+links+' ] >>');
  for (let i=0; i<pages.length; i++) {
    const {width,height,parts:data}=pages[i];
    requireSize(width,height);
    const id=3+3*i;
    const w=width*mag, h=height*mag;
    const draw='q\n'+num(w)+' 0 0 '+num(h)+' '+num((W-w)/2)+' '+num(H-M-h)+' cm\n/Shot Do\nQ\n';
    object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+']'+
      ' /Resources << /XObject << /Shot '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>');
    object(id+1,'<< /Length '+asBytes(draw).length+' >>\nstream\n'+draw+'endstream');
    object(id+2,()=>{
      const bytes=data.reduce((n,p)=>n+p.length,0);
      emit('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode'+
        ' /DecodeParms << /Predictor 15 /Columns '+width+' /Colors 3 /BitsPerComponent 8 >>'+
        ' /Length '+bytes+' >>\nstream\n');
      for (const block of data) emit(block);
      emit('\nendstream');
    });
  }
  const xref=size;
  emit('xref\n0 '+capacity+'\n0000000000 65535 f \n');
  for (let i=1; i<capacity; i++) emit(String(positions[i]).padStart(10,'0')+' 00000 n \n');
  emit('trailer\n<< /Size '+capacity+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}

function binary(size) {
  const bytes=new Uint8Array(size), dv=new DataView(bytes.buffer);
  return {
    bytes,
    half:(offset,n)=>dv.setUint16(offset,n,true),
    word:(offset,n)=>dv.setUint32(offset,n,true)
  };
}
// Renaming an archive changes directory bytes but never the PNGs' checksums.
// Blob instances are immutable. A weak key cannot retain a discarded image.
const zipChecksums=new WeakMap();
async function blobCRC(blob,signal) {
  checkAbort(signal);
  if (zipChecksums.has(blob)) return zipChecksums.get(blob);
  let crc=0;
  for (let i=0; i<blob.size; i+=1048576) {
    checkAbort(signal);
    const slice=await blob.slice(i,i+1048576).arrayBuffer();
    crc=crc32(new Uint8Array(slice),crc);
  }
  checkAbort(signal);
  zipChecksums.set(blob,crc);
  return crc;
}
// Stored entries: PNG pixel streams are already compressed. Do not duplicate
// names or dates from imported screenshots in the central directory.
export async function zipFile(files,{signal,onProgress,folders=false}={}) {
  if (!files.length || files.length>=65535) throw new RangeError('分张数量超出打包范围。');
  const local=[], central=[], names=new Set();
  let offset=0, directory=0;
  for (let i=0; i<files.length; i++) {
    checkAbort(signal);
    const {name:leaf,blob,folder}=files[i];
    // Directories are never interpreted from file names. The publishing
    // package allows one fixed, ASCII level; all other archives stay flat.
    if(typeof leaf!=='string'||!leaf||leaf==='.'||leaf==='..'||/[\/\\:\0]/.test(leaf)||
       (folders&&(typeof folder!=='string'||!/^(00-cover|01-long|02-3x4|03-1x1|04-9x16|05-A4)$/.test(folder)))){
      throw new Error('输出文件名无效或重复。');
    }
    const name=folders?folder+'/'+leaf:leaf;
    const key=asBytes(name);
    if(names.has(name)||key.length>65535)throw new Error('输出文件名无效或重复。');
    names.add(name);
    const n=blob.size;
    if (offset+n+key.length+30>=MAX_ZIP) throw new RangeError('文件过大，请降低导出尺寸。');
    const crc=await blobCRC(blob,signal);
    const head=binary(30);
    head.word(0,0x04034b50); head.half(4,20); head.half(6,0x0800);
    head.half(12,33); // neutral ZIP date: 1980-01-01
    head.word(14,crc); head.word(18,n); head.word(22,n); head.half(26,key.length);
    local.push(head.bytes,key,blob);
    const ref=binary(46);
    ref.word(0,0x02014b50); ref.half(4,20);
    ref.bytes.set(head.bytes.subarray(4,30),6);
    ref.word(42,offset);
    central.push(ref.bytes,key);
    offset+=30+key.length+n;
    directory+=46+key.length;
    onProgress?.((i+1)/files.length);
  }
  checkAbort(signal);
  if (offset+directory+22>=MAX_ZIP) throw new RangeError('文件过大，请降低导出尺寸。');
  const eocd=binary(22);
  eocd.word(0,0x06054b50);
  eocd.half(8,files.length); eocd.half(10,files.length);
  eocd.word(12,directory); eocd.word(16,offset);
  return new Blob([...local,...central,eocd.bytes],{type:'application/zip'});
}
