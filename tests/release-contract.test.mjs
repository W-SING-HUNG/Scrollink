/**
 * Release checks. Only normal synthetic journeys and in-process delivery;
 * never rely on an operator environment, external network or prior database.
 */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pilot,email,register,login,makePassword} from './fixture.mjs'
import {parseSession} from '../product/client/session-client.js'
import {renderAccount} from '../views/account.mjs'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const session=async b=>JSON.parse((await b.request('/api/session')).html)

// The worker receives only disposable credentials over IPC, never in argv,
// logs or env. No output from the child is relayed to the test reporter.
async function restartStep({directory,secret,passwords,phase,replacement}){
  const f=await pilot({directory,secret})
  const scopes=[]
  try{
    for(const [i,mail] of [email,'second@example.invalid'].entries()){
      const b=f.browser(),pass=passwords[i]
      if(phase===0)await register(f,b,mail,pass)
      else await login(b,mail,pass)
      scopes.push(parseSession(await session(b)).scope)
      if(phase===1&&i===0){
        await b.request('/account/change')
        const result=await b.post('change',{currentPassword:pass,newPassword:replacement})
        assert.equal(result.status,303)
        assert.equal(result.location,'/changed')
        const changed=await b.request(result.location)
        assert.equal(changed.status,200)
        assert.ok(changed.html.includes('data-lock-workspace'))
        const afterRefresh=await b.request('/changed')
        assert.equal(afterRefresh.status,303)
        assert.equal(afterRefresh.location,'/login')
        assert.equal((await b.request('/api/session')).status,401)
      }else{
        await b.request('/logout')
        const out=await b.post('logout')
        assert.equal(out.status,303)
        assert.equal(out.location,'/login')
        const landing=await b.request(out.location)
        assert.equal(landing.status,200)
        assert.ok(landing.html.includes('data-lock-workspace'))
        assert.ok(!(await b.request('/login')).html.includes('data-lock-workspace'))
      }
    }
    assert.equal(f.events.length,0)
    return scopes
  }finally{await f.site.close()}
}
function runChild(data){
  return new Promise((resolve,reject)=>{
    const env=process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}
    const job=fork(new URL(import.meta.url),['--fixture-restart'],{
      env,execArgv:[],stdio:['ignore','ignore','ignore','ipc'],timeout:30000
    })
    let scopes
    job.once('message',value=>{scopes=value})
    job.once('error',()=>reject(Error('Could not start isolated fixture')))
    job.once('close',code=>{
      if(code!==0||!Array.isArray(scopes)||scopes.length!==2)return reject(Error('Fixture restart step failed: '+data.phase))
      resolve(scopes)
    })
    job.send(data)
  })
}

if(process.argv[2]==='--fixture-restart'&&process.send){
  process.once('message',async data=>{
    try{process.send(await restartStep(data))}
    catch{process.exitCode=1}
    finally{process.disconnect()}
  })
}else{
  test('Release: package, license notices, deployment guide and empty settings template agree with their contracts',()=>{
    const pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'))
    const notice=read('docs/third-party.md'),gates=read('docs/release-gates.md')
    const names={'better-auth':'Better Auth','nodemailer':'Nodemailer','zod':'Zod'}
    assert.equal(pkg.name,lock.name)
    assert.ok(read('docs/api.md').startsWith('# 叠影独立站 '+pkg.version.split('.').slice(0,2).join('.')+' '))
    assert.equal(pkg.version,lock.version)
    assert.equal(pkg.version,lock.packages[''].version)
    assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies)
    for(const [name,version] of Object.entries(pkg.dependencies)){
      assert.equal(lock.packages['node_modules/'+name].version,version,name)
      assert.ok(gates.includes('| '+(names[name]??name)+' '+version+' |'),name+' release gate version')
    }
    const rows=Object.entries(lock.packages).filter(([path])=>path)
    for(const [path,item] of rows){
      const name=path.split('node_modules/').at(-1)
      assert.ok(notice.includes('| '+name+' | '+item.version+' | '+item.license+' |'),name)
      assert.match(item.integrity,/^sha512-/)
      assert.equal(new URL(item.resolved).origin,'https://registry.npmjs.org')
    }
    // Only inspect the empty template, not actual operator settings.
    const guide=read('docs/deploy.md'),sample=read('.env.example')
    const settings=[...read('server/mail.mjs').matchAll(/required\(env,'([A-Z_]+)'\)/g)].map(m=>m[1])
    assert.ok(settings.length>0)
    for(const name of [...settings.filter(n=>n!=='SMTP_PORT'),'SCROLLINK_BACKUP_KEY','SCROLLINK_PUBLIC_SUPPORT']){
      assert.ok(guide.includes(name),'deployment guide: '+name)
      const prefix=name==='SCROLLINK_BACKUP_KEY'?'^#\\s*':name==='SCROLLINK_PUBLIC_SUPPORT'?'^(?:#\\s*)?':'^'
      assert.ok(new RegExp(prefix+name+'=\\r?$','m').test(sample),'empty placeholder: '+name)
    }
    for(const [name,value] of Object.entries({NODE_ENV:'production',SMTP_PORT:465,PORT:3100})){
      assert.ok(guide.includes(name)&&new RegExp('^'+name+'='+value+'\\r?$','m').test(sample),
        'configuration default: '+name)
    }
    assert.equal((notice.match(/^\| [^|]+ \| \d[^|]+ \| [^|]+ \|/gm)||[]).length,rows.length)
  })


  // The public site is compiled to home + demo in two states, then 3 public
  // pages × 2 identity states × 2 modes. No credentials or real inboxes.
  const sections=['/','/examples','/help','/privacy','/demo']
  const pageName=(path,signed,trial)=>path==='/'?(signed?'member':'home'):
    (trial&&path!=='/demo'?'trial-':'')+(signed?'member-':'')+path.slice(1)
  function visiblePage(html){
    return html.replace(/<(style|script|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  }
  function metadata(html){
    const result=new Map()
    for(const [tag] of html.matchAll(/<meta\b[^>]*>/gi)){
      const key=tag.match(/\b(?:name|property)=["']([^"']+)["']/i)?.[1]
      if(!key)continue
      const value=tag.match(/\bcontent="([^"]*)"/i)?.[1]||''
      result.set(key,[...(result.get(key)||[]),value.trim()])
    }
    return result
  }
  function links(source){
    return [...visiblePage(source).matchAll(/<a\b[^>]*?\shref="([^"]*)"[^>]*>/gi)].map(m=>m[1])
  }
  test('Release: distinct metadata, meaningful link targets and no billing or cloud promises across 16 public assets',()=>{
    const seen=new Set()
    for(const trial of [false,true])for(const signed of [false,true]){
      const pages=new Map()
      for(const path of sections){
        const name=pageName(path,signed,trial)
        seen.add(name)
        const page=read('dist/'+name+'.html')
        const content=visiblePage(page)
        const titles=[...content.matchAll(/<title\b[^>]*>([^<]+)<\/title>/gi)].map(m=>m[1].trim())
        assert.equal(titles.length,1,name+' document title')
        const h1=[...content.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
        assert.equal(h1.length,1,name+' primary heading')
        assert.ok(h1[0][1].replace(/<[^>]*>/g,'').trim().length>1,name+' empty heading')
        const meta=metadata(page),descriptions=meta.get('description')||[]
        assert.equal(descriptions.length,1,name+' description')
        assert.ok(titles[0].length>=3&&descriptions[0].length>=8,name+' meaningful metadata')
        for(const field of ['og:title','og:description','twitter:title','twitter:description']){
          if(meta.has(field))assert.ok(meta.get(field).length===1&&meta.get(field)[0].length>0,name+' '+field)
        }
        // A domain and public share image were not supplied for this pilot.
        for(const field of ['og:url','og:image','twitter:image'])assert.ok(!meta.has(field),name+' unpublished share URL')
        const copy=content.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
        assert.doesNotMatch(copy,/永久免费|保证匿名|自动识别所有|已开启云同步|无需审核即可|全球用户|[¥￥]\s*[0-9]/,name+' unsupported claim')
        // Home routes authentication to the dedicated account screen, which
        // explains the site's eligibility before registration.
        if(path==='/'){
          assert.ok(links(page).includes(signed?'/app':'/login'),name+' correct account entry')
        }else if(path==='/help'){
          assert.ok(copy.includes(trial?'@example.invalid':'受邀'),name+' applicable registration instructions')
          assert.ok(/账户|登录|验证/.test(descriptions[0])&&/项目|迁移|换机/.test(descriptions[0]),name+' useful help summary')
          assert.equal(descriptions[0].includes('本机'),trial,name+' trial help metadata')
        }else if(path==='/privacy'){
          assert.ok(/不.*同步|没有启用云同步|暂未启用云同步/.test(copy),name+' no automatic project transfer')
          assert.ok(copy.includes('项目密码')&&copy.includes('文件名'),name+' protected content vs visible file names')
        }
        const ids=[...content.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
        assert.equal(ids.length,new Set(ids).size,name+' duplicate id')
        assert.ok(!/<input\b[^>]*\btype="(?:file|password)"|<form\b[^>]*\baction="\/auth\//i.test(content),name+' no importer or authentication form')
        pages.set(path,{title:titles[0],summary:descriptions[0],ids:new Set(ids),links:links(page)})
      }
      assert.equal(new Set([...pages.values()].map(p=>p.title)).size,sections.length,'route-specific titles')
      assert.equal(new Set([...pages.values()].map(p=>p.summary)).size,sections.length,'route-specific summaries')
      assert.ok(pages.get('/help').ids.has('contact')&&pages.get('/privacy').ids.has('account'),'named public destinations')
      const destinations=new Set([...sections,'/login','/signup','/forgot','/account','/account/change','/logout','/app'])
      for(const [path,page] of pages)for(const href of page.links){
        const [head,id]=href.split('#'),target=head||path
        assert.ok(href&&destinations.has(target),path+' unexpected destination')
        if(href.includes('#'))assert.ok(id&&(pages.get(target)?.ids.has(id)||(target==='/demo'&&/^(?:cut-[1-7][012]|stitch|redact|excerpt|export)$/.test(id))),path+' missing fragment '+id)
      }
    }
    assert.equal(seen.size,16)
  })

  test('Release: five public pages follow guest → member → guest without disclosing identity or storing responses',async t=>{
    const f=await pilot(),b=f.browser()
    t.after(()=>f.site.close())
    async function check(signed){
      for(const path of sections){
        const response=await b.request(path)
        assert.equal(response.status,200,path)
        assert.match(response.headers.get('content-type'),/^text\/html\b/)
        assert.match(response.headers.get('cache-control'),/\bno-store\b/i)
        assert.match(response.headers.get('vary'),/\bCookie\b/i)
        assert.match(response.headers.get('x-robots-tag'),/\bnoindex\b/i)
        assert.equal(response.headers.getSetCookie().length,0,path+' browsing public content should not establish an identity')
        assert.ok(!response.html.includes(email),path+' account data in public HTML')
        const hrefs=links(response.html)
        assert.ok(hrefs.includes(signed?'/app':'/login'),path+' entry point')
        assert.ok(!hrefs.includes(signed?'/login':'/app'),path+' mixed states')
      }
    }
    await check(false)
    await register(f,b,email,makePassword())
    await check(true)
    await b.request('/logout')
    assert.equal((await b.post('logout')).location,'/login')
    await b.request('/login')
    await check(false)
    assert.equal(f.events.length,0)
    assert.equal(f.messages.length,1)
  })

  test('Release: account POST controls and their field names match the API guide',()=>{
    const doc=read('docs/api.md')
    const declared=new Map()
    for(const row of doc.split('\n')){
      const route=row.match(/^\| .(\/auth\/[a-z-]+). \|/)
      if(!route)continue
      const names=Array.from(row.split('|')[3].matchAll(/\x60([a-zA-Z]+)(?:=[a-z]+)?\x60/g),m=>m[1])
      declared.set(route[1],new Set(['csrf',...names]))
    }
    const observed=new Map()
    for(const step of ['login','signup','create','verify','password','forgot','reset','change','logout','account','changed']){
      const markup=renderAccount({step,email,remember:true})
      for(const [,tag,body] of markup.matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi)){
        assert.match(tag,/method="post"/)
        const route=tag.match(/action="(\/auth\/[a-z-]+)"/)?.[1]
        assert.ok(route)
        const names=Array.from(body.matchAll(/<input\b[^>]*\bname="([^"]+)"/g),m=>m[1])
        assert.equal(new Set(names).size,names.length)
        assert.ok(names.includes('csrf'))
        observed.set(route,new Set([...(observed.get(route)||[]),...names]))
      }
    }
    assert.ok(declared.size>=11)
    assert.deepEqual(observed,declared)
  })

  test('Release: public and member GET routes, responses and the documented workbench session',async t=>{
    const api=read('docs/api.md'),ops=read('docs/deploy.md')
    let now=Date.now()
    const f=await pilot({clock:()=>now}),b=f.browser()
    t.after(()=>f.site.close())
    const routes=[
      ['/',200,200],['/signup',200,'/account'],['/login',200,'/account'],['/forgot',200,'/account'],
      ['/verify','/login','/account'],['/reset','/forgot','/account'],['/changed','/login','/account'],
      ['/examples',200,200],['/help',200,200],['/privacy',200,200],
      ['/demo',200,200],
      ['/app','/login',200],['/account','/login',200],['/account/change','/login',200],['/logout','/login',200],
      ['/account-ui.js',200,200,'text/javascript'],['/api/session',401,200,'application/json'],
      ['/healthz',200,200,'application/json'],['/readyz',200,200,'application/json']
    ]
    for(const index of [1,2]){
      if(index===2)await register(f,b,email,makePassword())
      for(const row of routes){
        const [path,,,type='text/html']=row
        assert.ok((path.endsWith('z')?ops:api).includes('\x60'+path+'\x60'),path)
        const result=await b.request(path),expected=row[index]
        if(typeof expected==='string'){
          assert.equal(result.status,303,path)
          assert.equal(result.location,expected,path)
        }else{
          assert.equal(result.status,expected,path)
          assert.equal(result.headers.get('content-type').split(';')[0],type,path)
        }
      }
    }
    const raw=await session(b)
    assert.equal(raw.sync,false)
    assert.ok(parseSession(raw).scope)
    assert.equal(raw.idleExpiresAt,raw.createdAt+3600000)
    now=raw.createdAt+90000
    assert.equal((await session(b)).idleExpiresAt,raw.idleExpiresAt,'reading the session is not user activity')
    const receipt=await b.request('/api/activity',{method:'POST',headers:{'X-Scrollink-Action':'activity'}})
    assert.equal(receipt.status,200)
    assert.deepEqual(JSON.parse(receipt.html),{ok:true})
    const refreshed=await session(b)
    assert.equal(refreshed.idleExpiresAt,now+3600000)
    assert.equal(refreshed.expiresAt,raw.expiresAt,'renewal cannot change the absolute deadline')
    for(const key of Object.keys(raw))assert.ok(api.includes('\x60'+key+'\x60'),'undocumented session field: '+key)
    const app=read('dist/workspace.html')
    const calls=Array.from(app.matchAll(/\bfetch\(['"](\/api\/[^'"]+)['"]/g),m=>m[1])
    assert.deepEqual(calls.sort(),['/api/activity','/api/logout','/api/session'])
    for(const path of calls)assert.ok(api.includes('\x60'+path+'\x60'),path)
    assert.equal(f.events.length,0)
  })

  test('Release: two synthetic accounts survive three separate Node processes, including one password change',async t=>{
    const directory=mkdtempSync(join(tmpdir(),'scrollink-release-'))
    t.after(()=>rmSync(directory,{recursive:true,force:true}))
    const f={directory,secret:randomBytes(48).toString('base64url'),passwords:[makePassword(),makePassword()]}
    const first=await runChild({...f,phase:0})
    assert.notEqual(first[0],first[1])
    const replacement=makePassword()
    const second=await runChild({...f,phase:1,replacement})
    assert.deepEqual(second,first)
    f.passwords[0]=replacement
    assert.deepEqual(await runChild({...f,phase:2}),first)
  })
}
