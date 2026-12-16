/** Release integrity, author attribution and public documentation paths. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {approvedFiles,checkDocs,hash,unchanged,verifySource} from '../scripts/archive.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))

test('Distribution: explicit candidate status, attribution and current paths agree',()=>{
  const {files,pkg,licensed}=approvedFiles(root)
  const text=path=>files.get(path).toString()
  const {name,url}=pkg.author
  assert.ok(name&&url)
  for(const doc of ['NOTICE','README.md','docs/credits.md']) {
    assert.ok(text(doc).includes(name),doc)
    assert.ok(text(doc).includes(url),doc)
  }
  for (const doc of ['README.md','README.en.md']) {
    assert.ok(text(doc).includes('src="docs/stitching-overview.png"'),doc)
    assert.ok(text(doc).includes('href="docs/stitch-full.png"'),doc)
    for(const image of ['ui-seam-editor.png','ui-example-export.png']) {
      assert.ok(text(doc).includes('src="docs/'+image+'"') && text(doc).includes('href="docs/'+image+'"'),doc)
      assert.ok(files.get('docs/'+image).subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),image)
    }
    for (const asset of ['Scrollink-'+pkg.version+'-Preview.html','Scrollink-Accounts-'+pkg.version+'.zip']) {
      assert.ok(text(doc).includes(pkg.author.url+'/Scrollink/releases/download/v'+pkg.version+'/'+asset),doc)
    }
    for (let i=1;i<=3;i++) assert.ok(text(doc).includes('src="product/web/case-'+i+'.png"'),doc)
  }
  assert.doesNotMatch(text('docs/cover.svg'), /<script|foreignObject|(?:xlink:)?href="(?!#)/i)
  assert.equal(pkg.private,true)
  if(!licensed){
    assert.equal(pkg.license,'UNLICENSED')
    assert.equal(files.has('LICENSE'),false)
    assert.match(text('README.md'),/尚未授予公众开源许可/)
  }else{
    assert.ok(text('README.md').includes('](LICENSE)'))
    assert.ok(!text('README.md').includes('尚未授予公众开源许可'))
  }
  assert.ok(text('docs/releasing.md').includes('Scrollink-Accounts-'+pkg.version+'.zip'))
  assert.ok(text('docs/releasing.md').includes('Scrollink-'+pkg.version+'-Preview.html'))
  assert.ok(text('docs/release-gates.md').includes(pkg.version))
  assert.ok(text('CHANGELOG.md').includes('## '+pkg.version+' '))
})

test('Distribution: package check works before installing modules, and never trusts names outside the approved set',t=>{
  const dir=mkdtempSync(join(tmpdir(),'scrollink-check-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const data=Buffer.from('line\n')
  const sums=Buffer.from(hash(data)+'  README.md\n')
  const files=new Map([['README.md',data],['SHA256SUMS.txt',sums]])
  assert.throws(()=>verifySource(dir,files),/缺少/)
  writeFileSync(join(dir,'SHA256SUMS.txt'),sums)
  writeFileSync(join(dir,'README.md'),data)
  assert.doesNotThrow(()=>verifySource(dir,files))
  writeFileSync(join(dir,'README.md'),'line\r\n')
  assert.throws(()=>verifySource(dir,files),/字节/)
  writeFileSync(join(dir,'SHA256SUMS.txt'),hash(data)+'  ../other.md\n')
  assert.throws(()=>verifySource(dir,files),/校验清单/)
})

test('Distribution: changes to source during verification stop a mixed-snapshot release',()=>{
  const before=new Map([['SHA256SUMS.txt',Buffer.from('A')]])
  const after=new Map([['SHA256SUMS.txt',Buffer.from('B')]])
  assert.doesNotThrow(()=>unchanged(before,new Map(before)))
  assert.throws(()=>unchanged(before,after),/验证期间/)
})

test('Distribution: heading references point to real sections; local images and relative paths are checked',()=>{
  const md = new Map([
    ['README.md','[安装](docs/guide.md#3-备份与恢复) ![样例](sample.png)'],
    ['docs/guide.md','## 3. 备份与恢复\n## Start\n## Start\n[返回](../README.md) [第二处](#start-1)'],
    ['sample.png',Buffer.alloc(1)]
  ])
  assert.doesNotThrow(()=>checkDocs(md))
  md.set('docs/guide.md','## 3. 更新')
  assert.throws(()=>checkDocs(md),/unresolved/)
  md.set('docs/guide.md','## 3. 备份与恢复')
  md.set('inline.md','<a href="README.md"><img src="sample.png"></a>')
  assert.doesNotThrow(()=>checkDocs(md))
  md.set('inline.md','<a href="gone.md"><img src="sample.png"></a>')
  assert.throws(()=>checkDocs(md),/gone.md/)
  md.set('inline.md','<img width="100%" src="gone.png">')
  assert.throws(()=>checkDocs(md),/gone.png/)
  md.delete('inline.md')
  md.delete('sample.png')
  assert.throws(()=>checkDocs(md),/sample.png/)
})
