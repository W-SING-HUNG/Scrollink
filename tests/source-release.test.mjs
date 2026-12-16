import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {crc32,inflateRawSync} from 'node:zlib'
import {hash,sourceZip,approvedFiles,checkTracked} from '../scripts/archive.mjs'

const root = fileURLToPath(new URL('../',import.meta.url))

test('Source release: explicit scope, metadata, text normalization and hashes agree',()=>{
  const {pkg,files} = approvedFiles(root)
  const list = files.get('SHA256SUMS.txt').toString().trim().split('\n')
  assert.equal(list.length, files.size - 1)
  const keys = [...files.keys()].filter(name=>name!=='SHA256SUMS.txt')
  assert.deepEqual(keys,[...keys].sort())
  list.forEach((line,n)=>{
    const path=keys[n]
    assert.equal(line,hash(files.get(path))+'  '+path)
    assert.doesNotMatch(path,/(?:^|\/)(?:dist|node_modules|\.git|runtime|release)\/|\.(?:sqlite|scrollink|slbackup|zip|log|db)$/i)
  })
  assert.deepEqual(keys.filter(s=>s.startsWith('.env')),['.env.example'])
  for (const file of ['Start-Trial.cmd','START-HERE.txt']) {
    assert.match(files.get(file).toString(),/\r\n/)
    assert.doesNotMatch(files.get(file).toString(),/(?<!\r)\n/)
  }
  assert.equal(pkg.private,true)
  const readme=files.get('README.md').toString()
  assert.ok(readme.includes('Scrollink-'+pkg.version+'-Preview.html'))
  assert.ok(files.has('server/app.mjs') && files.has('product/client/index.html'))
  assert.ok(files.has('docs/README.md') && files.has('SECURITY.md'))
})

test('Source release: stable ZIP; every central record points to the same checked payload',()=>{
  const {files} = approvedFiles(root)
  const zip = sourceZip(files)
  assert.ok(zip.equals(sourceZip(files)))
  const end = zip.length - 22
  assert.equal(zip.readUInt32LE(end),0x06054b50)
  assert.equal(zip.readUInt16LE(end+10),files.size)
  let central = zip.readUInt32LE(end+16)
  const directory = central
  let local = 0
  for (const [name,bytes] of files) {
    assert.equal(zip.readUInt32LE(central),0x02014b50)
    const length = zip.readUInt16LE(central+28)
    const entry = 'Scrollink-Accounts/'+name
    assert.equal(zip.toString('utf8',central+46,central+46+length),entry)
    assert.equal(zip.readUInt32LE(central+42),local)
    assert.equal(zip.readUInt32LE(local),0x04034b50)
    assert.equal(zip.readUInt16LE(local+8),8)
    assert.equal(zip.readUInt16LE(local+12),33)
    assert.equal(zip.toString('utf8',local+30,local+30+length),entry)
    const size = zip.readUInt32LE(central+20)
    assert.equal(zip.readUInt32LE(local+18),size)
    assert.equal(zip.readUInt32LE(central+24),bytes.length)
    assert.equal(zip.readUInt32LE(central+16),crc32(bytes))
    const body = local+30+length
    assert.ok(inflateRawSync(zip.subarray(body,body+size)).equals(bytes),name)
    central += 46+length
    local = body+size
  }
  assert.equal(directory,local)
  assert.equal(central,end)
  assert.equal(zip.readUInt32LE(end+12),end-directory)
})


test('Source release: only the Git checkout gate depends on the index',()=>{
  const files = new Map([['package.json',1],['README.md',2],['SHA256SUMS.txt',3]])
  const tracked = ['README.md','package.json']
  assert.doesNotThrow(()=>checkTracked(files,tracked))
  assert.throws(()=>checkTracked(files,tracked.slice(1)),/missing: 1/)
  assert.throws(()=>checkTracked(files,[...tracked,'SHA256SUMS.txt']),/extra: 1/)
  assert.throws(()=>checkTracked(files,[...tracked,'unlisted']),/extra: 1/)
  assert.throws(()=>checkTracked(files,[...tracked,'README.md']),/Git index/)
})
