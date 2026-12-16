/** Build only the brand page: no project loader, worker, remote images,
 * application modules, service calls, storage, analytics or identity store.
 * The authenticated/anonymous choice is made by the account service, not this code. */
import {readFileSync as file} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {launch,publicDocument} from '../web/navigation.mjs'
import {Script} from 'node:vm'
import assert from 'node:assert/strict'
const base=fileURLToPath(new URL('../web/',import.meta.url))
const text=name=>file(join(base,name),'utf8').replace(/\r\n?/g,'\n').trim()
const data=(name)=>{
  assert.ok(['show-before.webp','show-after.png'].includes(name),'Only the two named fictional examples may be inlined.')
  const kind=name.endsWith('.webp')?'webp':name.endsWith('.png')?'png':'svg+xml'
  return 'data:image/'+kind+';base64,'+file(join(base,name)).toString('base64')
}
export function buildHome({member=false}={}){
  const parts=['ink','home','hero-art','showcase','press','type','finish','motion','app-finish','binding','portal']
  const script=['home','showcase','motion','app-finish','continue'].map(p=>text(p+'.js')).join('\n;\n')+'\n'
  new Script(script)
  assert.ok(!/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB|eval|import|navigator|WebSocket|sendBeacon|document\.cookie)\b|<\/script/i.test(script))
  const css=parts.map(p=>text(p+'.css')).join('\n')
  assert.ok(!/url\((?!data:font\/woff;base64,[A-Za-z\d+/]+=*\)|#)/i.test(css))
  assert.ok(!/@import|<\/style|url\(\s*["']?(?!#|data:)/i.test(css))
  // Reuse the same three 120 × 160 index prints. No second gallery, remote
  // image, renderer, or visitor content participates in the landing animation.
  const index=[...text('proof.css').matchAll(/url\((data:image\/webp;base64,[a-zA-Z0-9+/=]+)\)/g)].map(x=>x[1])
  assert.equal(index.length,3)
  const hero=text('hero-art.html').replace(/@@PRINT([012])@@/g,(_,i)=>index[Number(i)])
  const fields={HERO:hero,SEAL:text('local-seal.html'),SHOWCASE:text('showcase.html'),LAUNCH:launch(member)}
  const main=text('home.html').replace(/@@([A-Z_]+)@@/g,(token,k)=>fields[k]??token)
    .replace(/src="((?:hero|show)-[\w-]+\.(?:webp|png|svg))"/g,(_,name)=>'src="'+data(name)+'"')
  const html=publicDocument({
    path:'/',member,title:'叠影 Scrollink · 聊天截图拼接与匿名分享',
    description:'叠影 Scrollink 将多张聊天截图拼接成长图，以代号替换头像，遮挡昵称。可导出长图，按问答分张，或保存为 PDF。',
    main,styles:css,script
  })
  for(const [,attr,val]of html.matchAll(/\s(src|href|xlink:href)="(.*?)"/g)){
    assert.ok(val.startsWith('#')||val.startsWith('data:image/')||(attr==='href'&&['/login','/account','/app','/','/demo','/examples#gear','/examples#rain','/examples#group','/help','/privacy','/examples','/help#contact'].includes(val)),'Unexpected address in marketing document: '+val.slice(0,40))
  }
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size,'Duplicate document ID')
  for(const [,anchor]of html.matchAll(/\shref="#([^"]+)"/g))assert.ok(ids.includes(anchor),'Missing anchor: '+anchor)
  assert.ok(html.startsWith('<!DOCTYPE html>')&&html.includes("connect-src 'none'")&&!html.includes('type="file"'))
  assert.equal((html.match(/<script\b/g)||[]).length,1)
  assert.doesNotMatch(html,/@@[A-Z_]+@@/,'Unresolved template slot')
  assert.ok(Buffer.byteLength(html)<400000,'Website payload regression: keep artwork lean and the app separate.')
  return html
}
