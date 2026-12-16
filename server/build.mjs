/** Assemble all public variants and the single protected browser workspace.
 * Publishing or reconfiguring the server is not part of this build.
 * No database, public contacts, mail credentials or host names are read.
 */
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {writeFileSync,readFileSync,mkdirSync,mkdtempSync,renameSync,rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Script} from 'node:vm'
import {buildHome} from '../product/scripts/site-home.mjs'
import {renderPortal} from '../product/web/portal.mjs'
import {publicPath,publicRoutes} from './public.mjs'
import {buildDemo} from '../product/scripts/demo-page.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const sha=(s,enc='hex')=>createHash('sha256').update(s).digest(enc)
const common=['/','/signup','/login','/forgot','/account','/account/change','/app','/logout',...publicRoutes]
const marker='<!--SCROLLINK_CONTACT-->'
function checkLinks(html,page){
  for(const [,url]of html.matchAll(/\s(?:href|src|xlink:href|action|formaction)="([^"]*)"/g)){
    assert.ok(url.startsWith('#')||url.startsWith('data:image/')||
      (common.includes(url.split('#')[0])&&!url.includes('?')),'unexpected link in '+page+': '+url.slice(0,62))
  }
}
function inspect(html,path,member,trial){
  assert.ok(/^<!doctype html>/i.test(html)&&html.includes("connect-src 'none'"))
  assert.doesNotMatch(html,/@@[A-Z_]+@@|<form\b|type="file"|mailto:/i)
  assert.ok(html.includes('href="'+(member?(path==='/demo'?'/app':'/account'):'/login')+'"'),path+' has an account entry')
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1])
  assert.equal(scripts.length,1,'only one inline public script: '+path)
  for(const script of scripts){
    new Script(script)
    assert.ok(html.includes("'sha256-"+sha(script,'base64')+"'"),'public script digest mismatch: '+path)
    assert.doesNotMatch(script,/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB|WebSocket|sendBeacon|document\.cookie)\b/)
  }
  assert.equal((html.match(/<script\b/gi)||[]).length,scripts.length)
  checkLinks(html,path)
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size,'repeated element ID: '+path)
  for(const [,anchor]of html.matchAll(/\shref="#([^"]+)"/g))assert.ok(ids.includes(anchor),'missing anchor '+path+'#'+anchor)
  if(path==='/help'){assert.ok(ids.includes('contact'));if(!trial)assert.equal(html.split(marker).length,2)}
  if(path==='/privacy')assert.ok(ids.includes('account'))
  if(path!=='/help')assert.ok(!html.includes(marker))
  const sizeLimit=path==='/'?440000:path==='/examples'?580000:path==='/demo'?1050000:215000
  assert.ok(Buffer.byteLength(html)<sizeLimit,path+' above public budget of '+sizeLimit+' B')
}
// Opt in only the public fictional studio and the landing/case examples.
// Search text, any page with account data, and real projects stay out.
const transfer=readFileSync(root+'product/web/press-transfer.css','utf8').replace(/\r\n?/g,'\n')
const withTransfer=html=>html.replace('</head>',()=>'<style>'+transfer+'</style></head>')
const pages=new Map()
for(const member of [false,true]){
  const home=withTransfer(buildHome({member}))
  inspect(home,'/',member,false)
  pages.set(member?'member.html':'home.html',home)
  for(const trial of [false,true]){
    const documents=new Map([['/',home]])
    for(const path of publicRoutes){
      const document=path==='/demo'?buildDemo({member}):renderPortal({path,member,trial}).replace(/\r\n?/g,'\n')
      const html=(path==='/demo'||path==='/examples')?withTransfer(document):document
      inspect(html,path,member,trial)
      documents.set(path,html)
      pages.set(publicPath(path,member,trial).slice(5),html)
    }
    for(const [source,html]of documents){
      for(const [,target,anchor]of html.matchAll(/\shref="(\/[a-z-]*)#([^"]+)"/g)){
        if(target==='/demo'&&/^(?:cut-[1-7][012]|stitch|redact|excerpt|export)$/.test(anchor))continue
        assert.ok(documents.get(target)?.includes('id="'+anchor+'"'),'missing cross-page anchor '+source+' → '+target+'#'+anchor)
      }
    }
  }
}
const stage=mkdtempSync(root+'.build-')
try{
  // Write only completed files to dist. The compiler's intermediate
  // workspace (before inserting the script-free exit) never replaces it.
  const result=spawnSync(process.execPath,['product/scripts/standalone.mjs',stage+'/workspace.html','--hosted'],{cwd:root,stdio:'inherit'})
  if(result.status!==0)throw Error('Workspace build failed')
  const limited='<noscript><style>[data-verifying] body>#desk-boot{visibility:visible!important;pointer-events:auto!important;animation:none!important}#desk-boot>strong,#desk-boot>p{display:none}#desk-boot a{display:block;margin-top:1.2em;line-height:48px;text-decoration:underline;color:#1a59b3}</style>请启用 JavaScript，以便在浏览器中处理图片。<a href="/account">管理账户或退出登录</a></noscript>'
  const workspace=readFileSync(stage+'/workspace.html','utf8').replace(/<noscript>[^<]*<\/noscript>/,limited)
  assert.ok(workspace.includes(limited))
  assert.ok(workspace.includes('data-runtime="site" data-verifying'))
  const markup=workspace.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  checkLinks(markup,'/app')
  const routes=Array.from(workspace.matchAll(/fetch\(['"]([^'"]+)['"]/g),m=>m[1])
  assert.deepEqual(routes.sort(),['/api/activity','/api/logout','/api/session'])
  pages.set('workspace.html',workspace)
  assert.equal(pages.size,17)
  for(const [name,html]of pages)writeFileSync(stage+'/'+name,html)
  mkdirSync(root+'dist',{recursive:true})
  for(const [name,html]of pages){
    renameSync(stage+'/'+name,root+'dist/'+name)
    console.log(name,Buffer.byteLength(html),sha(html))
  }
}finally{rmSync(stage,{recursive:true,force:true})}
