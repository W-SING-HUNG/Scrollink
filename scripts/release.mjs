/** Build and verify locally only. Never create a Git tag, upload or publish. */
import {spawnSync} from 'node:child_process'
import {readFileSync, writeFileSync, lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {approvedFiles, checkTracked, hash, inventory, sourceZip, unchanged, verifySource} from './archive.mjs'
import {makeOffline} from '../preview/sampler.mjs'

const root = fileURLToPath(new URL('../',import.meta.url))
const mode = process.argv.slice(2)
if (mode.length > 1 || (mode.length && !['--check','--inventory','--tracked','--integrity'].includes(mode[0])))
  throw Error('Usage: npm run release [-- --check|--inventory|--tracked|--integrity]')

if (mode[0] === '--inventory') {
  console.log(inventory(root).join('\n'))
} else if (mode[0] === '--integrity') {
  const {files,pkg} = approvedFiles(root)
  verifySource(root,files)
  console.log('Scrollink ' + pkg.version + '：' + (files.size - 1) +
    ' 份源码与包内清单逐字节相符。')
} else if (mode[0] === '--tracked') {
  const {files} = approvedFiles(root)
  const index = spawnSync('git',['ls-files','--cached','-z','--','.'],{cwd:root,encoding:'utf8'})
  if (index.status !== 0) throw Error('Use --tracked in a Git checkout with Git installed')
  checkTracked(files,index.stdout.split('\0').filter(Boolean))
  const diff = spawnSync('git',['diff','--quiet','--no-ext-diff','--','.'],{cwd:root})
  if (diff.status !== 0) throw Error('请核对项目中尚未暂存的修改，确保工作树与已审核的暂存版本相符。')
  console.log('Git 文件列表和发行清单一致，未检测到未暂存的修改。')
} else {
  const check = mode[0] === '--check'
  const start = check ? null : approvedFiles(root).files
  if (!check) {
    const child = spawnSync(process.execPath,['scripts/verify.mjs'],{cwd:root,stdio:'inherit'})
    if (child.error) throw child.error
    if (child.status !== 0) throw Error('Verification failed; no release produced')
  }
  const {files,pkg,licensed} = approvedFiles(root)
  if (start) unchanged(start,files)
  const preview = 'Scrollink-' + pkg.version + '-Preview.html'
  const zip = 'Scrollink-Accounts-' + pkg.version + '.zip'
  const html = Buffer.from(makeOffline())
  if (!html.equals(readFileSync(join(root,'preview',preview))))
    throw Error('Rebuild the matching HTML with npm run preview')
  const outputs = new Map([[zip,sourceZip(files)],[preview,html]])
  const checksums = [...outputs].map(([name,data]) => hash(data)+'  '+name+'\n').join('')
  console.log(files.size - 1, '份源文件；', licensed ? '许可：' + pkg.license : '尚未选定项目许可；仅作本机候选。')
  console.log(checksums.trim())
  if (!check) {
    const base = join(root,'release')
    mkdirSync(base,{recursive:true})
    if (lstatSync(base).isSymbolicLink()) throw Error('Use a local release directory')
    const dest = join(base,pkg.version)
    const stage = mkdtempSync(join(base,'.stage-'))
    try {
      for (const [name,data] of outputs) writeFileSync(join(stage,name),data,{flag:'wx'})
      writeFileSync(join(stage,'SHA256SUMS.txt'),checksums,{flag:'wx'})
      if (lstatSync(dest,{throwIfNoEntry:false})) throw Error('Existing release: move it aside before rebuilding')
      renameSync(stage,dest)
      console.log('已生成 release/' + pkg.version + '/，未上传或发布。')
    } finally { rmSync(stage,{recursive:true,force:true}) }
  }
}
