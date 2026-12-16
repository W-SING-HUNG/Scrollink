/**
 * A clean checkout has no dist/. Keep local and CI entry points identical;
 * don't rely on npm pre-scripts (which --ignore-scripts may disable).
 * The offline preview uses only the source files and Node built-ins.
 */
import {spawnSync} from 'node:child_process'
import {readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const [mode = 'all', ...args] = process.argv.slice(2)
const [major, minor] = process.versions.node.split('.').map(Number)

function fail(message) {
  console.error(message)
  process.exit(1)
}

function run(label, ...argv) {
  console.log('\n→ ' + label)
  const child = spawnSync(process.execPath, argv, {cwd: root, stdio: 'inherit'})
  if (child.error) throw child.error
  if (child.status !== 0) fail(label + '未通过。请检查上方输出。')
}

if (!['all', 'test', 'smoke', 'preview'].includes(mode) ||
    (args.length && !['test', 'preview'].includes(mode))) {
  fail('用法：node scripts/verify.mjs [test|smoke|preview]')
}
if (major !== 24 || minor < 15) {
  fail('需要 Node.js 24.15 或更新的 24.x；当前为 ' + process.version)
}
if (mode !== 'preview') {
  // Same check as the interactive launcher: a populated lockfile is not
  // proof that optional native binaries for this platform actually load.
  run('检查本机依赖', 'tests/trial.mjs', '--check')
}

run('构建网站和工作台', 'server/build.mjs')
if (mode === 'test' || mode === 'all') {
  // Explicit paths also work on Windows without shell wildcard expansion.
  const suites = ['tests', 'views'].flatMap(dir => {
    const files = readdirSync(join(root, dir), {recursive: true})
      .filter(name => name.endsWith('.test.mjs')).sort()
    if (!files.length) fail('没有找到测试：' + dir)
    return files.map(name => join(dir, name))
  })
  run('自动化测试', '--test', '--test-concurrency=4', ...args, ...suites)
}
if (mode === 'smoke' || mode === 'all') {
  run('本机 HTTP 流程', 'tests/smoke.mjs')
}
if (mode === 'preview' || mode === 'all') {
  run('生成离线示例', 'preview/sampler.mjs', ...(mode === 'preview' ? args : []))
}
if (mode === 'all') {
  run('校验本机发行内容', 'scripts/release.mjs', '--check')
  console.log('\n本机检查通过。未部署或发布。')
}
