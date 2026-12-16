// Interactive, terminal-only trial. The production entry does not import
// this file. All prompts use the same loopback origin and in-memory inbox.
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const port=4391
const root=fileURLToPath(new URL('../',import.meta.url))
const install='npm ci --include=optional --ignore-scripts --no-fund --no-audit'
function stopWith(message,status=1){
  console.error('叠影 · '+message)
  process.exitCode=status
}

async function main(){
  const flags=process.argv.slice(2)
  const check=flags[0]==='--check'
  if(flags.length>1||(flags.length&&!check&&flags[0]!=='--open')){
    return stopWith('在项目目录运行 npm run trial；仅检查依赖请用 npm run trial -- --check。')
  }
  const [major,minor]=process.versions.node.split('.').map(Number)
  if(major!==24||minor<15)return stopWith('当前为 Node.js '+process.version+'。请安装 24.x（至少 24.15），重新打开终端。')
  if(process.env.NODE_ENV==='production')return stopWith('当前为生产环境。请在独立的本机开发环境中试用。')
  if(!check&&(!process.stdin.isTTY||!process.stdout.isTTY)){
    return stopWith('请在交互式终端运行 npm run trial，以便查看测试验证码。自动化检查请用 npm run verify。')
  }
  process.umask(0o077)

  // Exit 2 tells the Windows launcher to offer a clean npm install. Never
  // replace node_modules for an incomplete checkout or a source load error.
  const incomplete='项目文件不完整或无法载入。请将完整源码解压到新目录，保留原来的项目和账户数据。'
  let installed
  try{
    const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
    if(!JSON.parse(read('package.json')).dependencies||
      !JSON.parse(read('package-lock.json')).packages||
      !read('views/account-ui.js')||!read('server/build.mjs'))return stopWith(incomplete)
    // Check the dependency-free renderer (including styles and wordmark)
    // before suggesting an installation. npm cannot restore missing artwork.
    await import('../views/account.mjs')
    installed=(await import('../server/dependencies.mjs')).installed
  }catch{return stopWith(incomplete)}

  const needsInstall=()=>stopWith('依赖未安装、版本不匹配或当前平台的原生组件不可用。请保留锁文件，运行：\n'+
    install+'\n然后重试原命令。若仍失败，请参见 docs/getting-started.md。',2)
  if(!installed())return needsInstall()
  try{
    // Load the native binding, not just the optional package metadata.
    await Promise.all([import('@node-rs/argon2'),import('better-auth'),import('nodemailer'),import('zod')])
  }catch{return needsInstall()}
  let adapter
  try{adapter=await import('./trial-box.mjs')}catch{return stopWith(incomplete)}
  if(check){console.log('叠影 · 已载入本机依赖。未构建页面、打开账户库或启动服务。');return}

  const {trialBox,trialSite,startTrial,dataPath}=adapter
  let prompt,hideTimer,closing=false
  const mailbox=trialBox({notify(){
    if(!closing)console.log('\n测试收件箱有新消息。输入 M 并回车查看。')
  }})
  let stop,origin,stage='listen'
  try{
    const started=await startTrial({port,async prepare(localOrigin){
      // Rebuild every launch, but only after reserving our own loopback port.
      stage='build'
      console.log('叠影 · 正在构建本机工作台…')
      const build=spawnSync(process.execPath,['server/build.mjs'],{cwd:root,stdio:'ignore'})
      if(build.status!==0)throw Error('Build failed')
      stage='accounts'
      return trialSite({origin:localOrigin,mailbox,directory:dataPath()})
    }})
    stop=started.stop
    origin=started.origin
  }catch(e){
    if(stage==='build')return stopWith('页面构建未完成。请在同一目录运行 npm run build 查看具体原因。')
    if(stage==='accounts')return stopWith('本机账户库未能打开。请确认数据目录可写，并保留原数据库和密钥。详见 docs/getting-started.md。')
    return stopWith(e?.code==='EADDRINUSE'
      ?'4391 端口已被占用。本次未构建页面或打开账户库。如果已启动叠影，请回原窗口继续使用，或输入 Q 并回车停止后再试。'
      :'无法启动本机服务。请确认当前环境允许监听 127.0.0.1:4391。')
  }

  function welcome(){
    console.clear()
    console.log('叠影 Scrollink  ·  本机工作台\n'+origin+'/\n')
    console.log('首次使用：登录 → 注册测试账户 → 填入示例。')
    console.log('示例邮箱：demo@example.invalid。请另设 15–128 字符的测试密码。')
    console.log('注册或找回密码时，在此输入 M 并回车；回到原浏览器填写 6 位验证码。')
    console.log('已有账户可直接登录。离开前，请将项目保存到浏览器或下载项目文件。\n')
    console.log('M 查看收件箱　 C 清屏　 Q 停止服务　（输入后按回车）')
  }
  async function finish(){
    if(closing)return
    closing=true;clearTimeout(hideTimer);prompt.close()
    try{await stop()}
    catch{stopWith('服务未正常关闭，请检查本机程序状态。');return}
    finally{mailbox.clear()}
    console.clear()
    console.log('本机服务已停止。测试账户已保留。')
  }
  welcome()
  prompt=createInterface({input:process.stdin,output:process.stdout,terminal:true,historySize:0})
  prompt.on('line',line=>{
    if(closing)return
    const choice=line.trim().toLowerCase()
    if(choice==='q'){void finish();return}
    clearTimeout(hideTimer);welcome()
    if(choice!=='m')return
    const items=mailbox.localOperatorRead()
    if(!items.length){console.log('\n暂无测试邮件。请核对测试邮箱，再到浏览器请求验证码。');return}
    console.log('\n本机收件箱 · 新邮件在前，请使用对应操作的最新验证码')
    for(const item of items.reverse())console.log(item.email,'·',({'email-verification':'注册验证','forget-password':'重设密码','password-reset':'密码已重设','password-changed':'密码已修改'})[item.type],item.otp||'· 仅通知，无需验证码')
    hideTimer=setTimeout(welcome,45000)
  })
  prompt.on('SIGINT',finish)
  prompt.on('close',finish)
  process.once('SIGTERM',finish)
  if(process.platform==='win32'&&flags[0]==='--open'){
    const opener=spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin],{stdio:'ignore',windowsHide:true})
    opener.on('error',()=>console.log('请手动打开上方地址。'))
    opener.unref()
  }
}
main().catch(()=>stopWith('未能继续本机试用。请查看 docs/getting-started.md。'))
