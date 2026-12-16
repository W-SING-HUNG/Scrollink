// The trial is a human-operated program. These checks never open a socket,
// send a message or create user data. On Windows the public launcher is
// checked through cmd.exe as well as Node's cross-platform preflight.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync,mkdtempSync,rmSync,mkdirSync,copyFileSync,cpSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
function trial(t,args,env={},project=root){
  const home=mkdtempSync(join(tmpdir(),'scrollink-trial-'))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const r=spawnSync(process.execPath,[join(project,'tests','trial.mjs'),...args],{
    cwd:home,timeout:20000,encoding:'utf8',
    env:{...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}),
      HOME:home,USERPROFILE:home,LOCALAPPDATA:home,...env}
  })
  assert.ifError(r.error)
  assert.equal(existsSync(join(home,'Scrollink')),false)
  assert.equal(existsSync(join(home,'.local','share','Scrollink')),false)
  return r
}

test('Trial check can load native modules without a TTY or a user data folder',t=>{
  const check=trial(t,['--check'])
  assert.equal(check.status,0)
  assert.match(check.stdout,/已载入本机依赖/)
})
test('Trial launch explains a missing terminal or production shell before startup',t=>{
  const closed=trial(t,[])
  assert.equal(closed.status,1)
  assert.match(closed.stderr,/交互式终端.*npm run verify/)
  const prod=trial(t,['--check'],{NODE_ENV:'production'})
  assert.equal(prod.status,1)
  assert.match(prod.stderr,/生产环境/)
  const invalid=trial(t,['--bad-option'])
  assert.equal(invalid.status,1)
  assert.match(invalid.stderr,/npm run trial/)
})
test('Windows checks the same native dependencies and asks before npm ci',()=>{
  const cmd=readFileSync(join(root,'Start-Trial.cmd'),'utf8').replace(/\r\n/g,'\n')
  assert.match(cmd,/node tests\\trial\.mjs --check\nif not errorlevel 0 goto :fail\nif errorlevel 3 goto :fail\nif errorlevel 2 goto :dependencies\nif errorlevel 1 goto :fail\nif defined check_only goto :end\ngoto :run/)
  assert.match(cmd,/:dependencies\nif defined check_only goto :missing/)
  assert.match(cmd,/:fail\nif defined check_only goto :failed/)
  assert.match(cmd,/:missing\npopd\nendlocal\nexit \/b 2/)
  assert.match(cmd,/choice \/C YN [^\n]*\nif errorlevel 2 goto :cancel\nif not errorlevel 1 goto :cancel\ncall npm ci --include=optional --ignore-scripts --no-fund --no-audit/)
  assert.match(cmd,/:run\nnode tests\\trial\.mjs --open \|\| goto :fail/)
})

if (process.platform==='win32') {
  test('Windows: cmd.exe checks the packaged launcher from another directory without prompting or writing data', t=>{
    const testDir=mkdtempSync(join(tmpdir(),'scrollink-windows-'))
    t.after(()=>rmSync(testDir,{recursive:true,force:true}))
    const project=join(testDir,'叠影 试用包')
    const home=join(testDir,'test-home')
    mkdirSync(home)
    const copy=file=>{
      const parts=file.split('/')
      mkdirSync(join(project,...parts.slice(0,-1)),{recursive:true})
      copyFileSync(join(root,...parts),join(project,...parts))
    }
    copy('Start-Trial.cmd')
    copy('tests/trial.mjs')
    const env={...process.env,HOME:home,USERPROFILE:home,LOCALAPPDATA:home}
    delete env.NODE_ENV
    const invoke=expected=>{
      const script=join(project,'Start-Trial.cmd')
      // /s removes the outer pair. The inner quoted path includes spaces and
      // non-ASCII characters; cmd and Node both run in the real runner.
      const r=spawnSync(process.env.ComSpec||'cmd.exe',
        ['/d','/s','/c','""'+script+'" --check"'],
        {windowsVerbatimArguments:true,cwd:home,env,encoding:'utf8',timeout:20000,windowsHide:true})
      assert.ifError(r.error)
      assert.equal(r.status,expected,r.stderr||r.stdout)
      const reason={0:/已载入本机依赖/,1:/项目文件不完整/,2:/依赖未安装/}[expected]
      assert.match(r.stdout+r.stderr,reason)
      assert.doesNotMatch(r.stdout+r.stderr,/安装依赖 \[Y\/N\]|Q 停止服务|Press any key/i)
      assert.equal(existsSync(join(home,'Scrollink')),false)
      assert.equal(existsSync(join(project,'dist')),false)
      assert.equal(existsSync(join(project,'node_modules')),expected===0)
    }
    // An incomplete source tree reports the package problem, even with no modules.
    invoke(1)
    for (const file of ['package.json','package-lock.json','tests/trial-box.mjs']) copy(file)
    for (const dir of ['views','server','product'])cpSync(join(root,dir),join(project,dir),{recursive:true})
    // A complete source tree asks for dependencies, but does not run npm ci.
    invoke(2)
    cpSync(join(root,'node_modules'),join(project,'node_modules'),{recursive:true})
    invoke(0)
  })
}

test('Trial launch: a busy port never opens the account store or rebuilds the site',async()=>{
  const {startTrial}=await import('./trial-box.mjs')
  let starts=0
  const busy=Object.assign(new Error('busy'),{code:'EADDRINUSE'})
  await assert.rejects(startTrial({
    port:4391,
    async bind(){throw busy},
    async prepare(){starts++}
  }),busy)
  assert.equal(starts,0)
})

test('Trial launch: failed initialization releases the reserved address',async()=>{
  const {startTrial}=await import('./trial-box.mjs')
  const actions=[]
  await assert.rejects(startTrial({
    port:4391,
    async bind({site}){
      actions.push('bound')
      return {origin:'http://127.0.0.1:4391',async stop(){actions.push('released');await site.close()}}
    },
    async prepare(){actions.push('prepare');throw Error('incomplete')}
  }),/incomplete/)
  assert.deepEqual(actions,['bound','prepare','released'])
})

test('Trial launch: one listener moves from temporary busy to ready and drains once',async()=>{
  const {startTrial}=await import('./trial-box.mjs')
  const actions=[]
  let app
  const {stop}=await startTrial({
    port:4391,
    async bind({site,port}){
      assert.equal(port,4391)
      actions.push('bound');app=site
      return {origin:'http://127.0.0.1:4391',async stop(){actions.push('released');await site.close()}}
    },
    async prepare(origin){
      assert.equal(origin,'http://127.0.0.1:4391')
      const early=await app.fetch()
      assert.equal(early.status,503)
      assert.equal(early.headers.get('cache-control'),'no-store')
      actions.push('prepared')
      return {
        fetch:request=>new Response('ready: '+request),
        close(){actions.push('closed')}
      }
    }
  })
  assert.equal(await (await app.fetch('home')).text(),'ready: home')
  await stop()
  assert.deepEqual(actions,['bound','prepared','released','closed'])
})

test('Incomplete checkout does not trigger a dependency reinstall in the Windows launcher',t=>{
  const project=mkdtempSync(join(tmpdir(),'scrollink-copy-'))
  t.after(()=>rmSync(project,{recursive:true,force:true}))
  const copy=(dir,file)=>{
    mkdirSync(join(project,dir),{recursive:true})
    copyFileSync(join(root,dir,file),join(project,dir,file))
  }
  copy('tests','trial.mjs')
  copy('server','dependencies.mjs')
  copy('','package.json')
  copy('','package-lock.json')
  // No user data, interactive shell or npm process is created in this test.
  const partial=trial(t,['--check'],{},project)
  assert.equal(partial.status,1)
  assert.match(partial.stderr,/项目文件不完整/)
  assert.doesNotMatch(partial.stderr,/npm ci/)
  copy('server','build.mjs')
  for(const file of ['account-ui.js','account.mjs','account-art.mjs','account-copy.mjs'])copy('views',file)
  for(const file of ['press.css','ink.css'])copy('product/web',file)
  copy('product/client/assets','mark.svg')
  const missingStyles=trial(t,['--check'],{},project)
  assert.equal(missingStyles.status,1)
  assert.match(missingStyles.stderr,/项目文件不完整/)
  assert.doesNotMatch(missingStyles.stderr,/npm ci/)
  copy('views','account.css')
  const bare=trial(t,['--check'],{},project)
  assert.equal(bare.status,2)
  assert.match(bare.stderr,/npm ci --include=optional/)
})

test('Trial launch: an OS-assigned loopback origin reaches both the app and its caller',async()=>{
  const {startTrial}=await import('./trial-box.mjs')
  const assigned='http://127.0.0.1:53175'
  let prepared
  const trial=await startTrial({
    port:0,
    async bind({site,port}){
      assert.equal(port,0)
      return {origin:assigned,stop:()=>site.close()}
    },
    async prepare(origin){
      prepared=origin
      return {close(){}}
    }
  })
  assert.equal(prepared,assigned)
  assert.equal(trial.origin,assigned)
  await trial.stop()
})

test('Only local automation may request an ephemeral address',async()=>{
  const {listen,listenLocal}=await import('../server/network.mjs')
  for(const port of [undefined,-1,23,0,65536,1.5,'1234']){
    await assert.rejects(listen({port}),/Invalid local port/)
    if(port!==0)await assert.rejects(listenLocal({port}),/Invalid local port/)
  }
})
