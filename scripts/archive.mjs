/**
 * A release contains an explicit list of source files, not an archive of
 * the developer's working folder. No Git, Python or platform ZIP tool is
 * required. All source paths are ASCII, rooted under Scrollink-Accounts/.
 */
import {readFileSync, lstatSync, readdirSync} from 'node:fs'
import {join, posix} from 'node:path'
import {createHash} from 'node:crypto'
import {crc32, deflateRawSync} from 'node:zlib'

export const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const roots = new Set([
  'README.md', 'README.en.md', 'CONTRIBUTING.md', 'SECURITY.md', 'LICENSE', 'NOTICE',
  '.env.example', '.gitattributes', '.gitignore', 'START-HERE.txt',
  'Start-Trial.cmd', 'package.json', 'package-lock.json', 'CHANGELOG.md'
])
const sources = {
  'server': /^[\w-]+\.mjs$/,
  'contracts': /^[\w-]+\.mjs$/,
  'views': /^[\w.-]+\.(m?js|css)$/,
  'tests': /^[\w.-]+\.mjs$/,
  'scripts': /^(?:[\w.-]+\.mjs|source-files\.txt)$/,
  'preview': /^[\w-]+\.mjs$/,
  'docs': /^(?:(?:README|api|architecture|credits|deploy|getting-started|navigation|portfolio|release-gates|releasing|third-party|verification)\.md|media-inventory\.json|(?:sequence|cover|hotpot)\.svg|(?:stitch-full|stitching-overview|ui-seam-editor|ui-example-export)\.png)$/,
  'product/client': /^(?:[\w-]+\.(?:js|css)|index\.html)$/,
  'product/client/assets': /^(?:(?:demo-\d|demo-long|club-\d|ticket|walk-\d|proof-\d)\.webp|mark\.svg)$/,
  'product/scripts': /^(?:[\w-]+\.mjs|(?:press-type|repository-cover|hotpot-card)\.py|sample-(?:art|club)\.cjs)$/,
  'product/web': /^(?:[\w-]+\.(?:html|m?js|css)|case-\d\.png|show-before\.webp|show-after\.png)$/,
  '.github': /^PULL_REQUEST_TEMPLATE\.md$/,
  '.github/workflows': /^[\w-]+\.yml$/,
  '.github/ISSUE_TEMPLATE': /^[\w-]+\.yml$/
}
const manifest = 'scripts/source-files.txt'
function regular(root, name, directory = false) {
  let path = root
  for (const segment of name.split('/')) {
    path = join(path, segment)
    const entry = lstatSync(path)
    if (entry.isSymbolicLink() || (path === join(root,name)
      ? (directory ? !entry.isDirectory() : !entry.isFile())
      : !entry.isDirectory())) throw Error('Expected regular source: ' + name)
  }
  return path
}

/** List only recognized source names. A new file also needs explicit review
 * in source-files.txt; it is never included simply because it is on disk. */
export function inventory(root) {
  const names = readdirSync(root).filter(name => roots.has(name))
  for (const [dir, accept] of Object.entries(sources)) {
    for (const name of readdirSync(regular(root,dir,true))) {
      if (accept.test(name)) names.push(dir + '/' + name)
    }
  }
  return names.sort()
}

export function approvedFiles(root) {
  const actual = inventory(root)
  const pinned = readFileSync(regular(root,manifest),'utf8').trim().split(/\r?\n/)
  if (JSON.stringify(actual) !== JSON.stringify(pinned)) {
    const added = actual.filter(n => !pinned.includes(n))
    const removed = pinned.filter(n => !actual.includes(n))
    throw Error('Check and sort scripts/source-files.txt; added: ' + added + '; removed: ' + removed)
  }
  if (new Set(actual.map(name => name.toLowerCase())).size !== actual.length)
    throw Error('Duplicate release path')
  const result = new Map()
  for (const name of actual) {
    let data = readFileSync(regular(root,name))
    if (!/\.(webp|png)$/.test(name)) {
      const value = data.toString('utf8')
      if (!Buffer.from(value).equals(data) || value.includes('\0'))
        throw Error('Expected UTF-8 text: ' + name)
      const eol = name === 'START-HERE.txt' || name.endsWith('.cmd') ? '\r\n' : '\n'
      data = Buffer.from(value.replace(/\r\n?/g,'\n').replace(/\n/g,eol))
    }
    result.set(name,data)
  }
  checkDocs(result)
  const pkg = JSON.parse(result.get('package.json'))
  const lock = JSON.parse(result.get('package-lock.json'))
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(pkg.version) ||
      pkg.version !== lock.version || pkg.version !== lock.packages[''].version)
    throw Error('Package version mismatch')
  const licensed = Boolean(pkg.license && pkg.license !== 'UNLICENSED')
  if (licensed !== result.has('LICENSE') || pkg.license !== lock.packages[''].license ||
      (licensed && !result.get('LICENSE').toString().trim())) throw Error('Review project license and metadata')
  if (licensed && pkg.license === 'MIT' &&
      !result.get('LICENSE').toString().includes('Permission is hereby granted'))
    throw Error('Package declares MIT without corresponding terms')
  const sums = [...result].map(([name, bytes]) => hash(bytes) + '  ' + name + '\n').join('')
  result.set('SHA256SUMS.txt',Buffer.from(sums))
  return {files:result, pkg, licensed}
}

/**
 * Check relative links in project-owned Markdown (including image links and
 * plain heading anchors). Keep headings linked by fragment plain ATX headings;
 * this helper is intentionally not a general Markdown or HTML parser.
 */
export function checkDocs(files) {
  const anchors = new Map()
  function headings(name) {
    if (anchors.has(name)) return anchors.get(name)
    const ids = new Set()
    for (const [, heading] of files.get(name).toString().matchAll(/^#{1,6} +(.+)$/gm)) {
      const base = heading.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu,'').replace(/ /g,'-')
      let key = base, n = 0
      while (ids.has(key)) key = base + '-' + (++n)
      ids.add(key)
    }
    anchors.set(name, ids)
    return ids
  }
  for (const [name,data] of files) {
    if (!name.endsWith('.md')) continue
    const md = data.toString('utf8').replace(/^```[^\n]*\n[\s\S]*?^``` *$/gm,'')
    const urls = [
      ...md.matchAll(/\]\(([^()\s]+)\)/g),
      ...md.matchAll(/<(?:img|a)\s[^>]*?\b(?:src|href)="([^"]+)"/gi)
    ]
    for (const [, url] of urls) {
      if (/^(?:https?:|mailto:)/.test(url)) continue
      const [link, id] = url.split('#')
      const dest = link ? posix.join(posix.dirname(name), decodeURIComponent(link)) : name
      if (!files.has(dest) || (id && dest.endsWith('.md') && !headings(dest).has(decodeURIComponent(id)))) {
        throw Error(name + ': unresolved ' + url)
      }
    }
  }
}

/** Compare accepted source bytes, not a list of imported module names.
 * An exact byte check also catches line-ending changes after extraction.
 * No paths from the supplied checksum list are ever opened. */
export function verifySource(root, files) {
  const path = join(root,'SHA256SUMS.txt')
  if (!lstatSync(path,{throwIfNoEntry:false}))
    throw Error('缺少 SHA256SUMS.txt。请使用配套源码 ZIP；从 Git 检出时改用 npm run verify。')
  const expected = readFileSync(regular(root,'SHA256SUMS.txt'))
  if (!expected.equals(files.get('SHA256SUMS.txt')))
    throw Error('源码内容或校验清单已变化。请解压原始 ZIP 后再核对。')
  for (const [name,data] of files) {
    if (!readFileSync(regular(root,name)).equals(data))
      throw Error('文件字节不一致，请检查解压方式和换行符：' + name)
  }
}

/** Do not mix a verified application with a newer, unverified source tree. */
export function unchanged(before, after) {
  if (!before.get('SHA256SUMS.txt').equals(after.get('SHA256SUMS.txt')))
    throw Error('验证期间源码发生变化。请完成修改再重新运行 npm run release。')
}

// Compare paths only, never the contents of an unlisted file. The hash
// manifest is generated for the ZIP and should not be tracked by Git.
export function checkTracked(files, paths) {
  const approved = new Set(files.keys())
  approved.delete('SHA256SUMS.txt')
  const actual = new Set(paths)
  const extra = paths.filter(name => !approved.has(name)).length
  const missing = [...approved].filter(name => !actual.has(name)).length
  if (extra || missing || actual.size !== paths.length)
    throw Error('Git index differs from scripts/source-files.txt; extra: ' + extra +
      '; missing: ' + missing + '. Review git ls-files locally.')
}

// ZIP32. Stable entry order, neutral timestamp, normal file permissions;
// no directories, comments, absolute paths, system usernames or extra fields.
export function sourceZip(files) {
  if (!files.size || files.size >= 65535) throw Error('ZIP32 entry count out of bounds')
  const parts = [], central = []
  let offset = 0
  for (const [name, data] of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.split('/').some(x => !x || x === '.' || x === '..'))
      throw Error('Invalid release name')
    const key = Buffer.from('Scrollink-Accounts/' + name)
    if (key.length > 255 || data.length > 0xffffffff) throw Error('ZIP32 entry too large')
    const packed = deflateRawSync(data, {level:9})
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(0x800,6)
    local.writeUInt16LE(8,8)
    local.writeUInt16LE(33,12) // 1980-01-01
    local.writeUInt32LE(crc32(data),14)
    local.writeUInt32LE(packed.length,18)
    local.writeUInt32LE(data.length,22)
    local.writeUInt16LE(key.length,26)
    const ref = Buffer.alloc(46)
    ref.writeUInt32LE(0x02014b50)
    ref.writeUInt16LE(0x0314,4)
    local.copy(ref,6,4)
    ref.writeUInt32LE(0o100644 * 65536,38)
    ref.writeUInt32LE(offset,42)
    parts.push(local, key, packed)
    central.push(ref,key)
    offset += local.length + key.length + packed.length
  }
  const directory = Buffer.concat(central)
  if (offset + directory.length + 22 > 0xffffffff) throw Error('ZIP32 archive too large')
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(directory.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...parts, directory, end])
}
