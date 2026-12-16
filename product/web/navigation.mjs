/** Build-time shell used by the four public reading surfaces.
 * The caller provides audited, local assets and trusted page fragments.
 * Links and roles are selected at build time, never hidden behind JS or CSS.
 * The example editor has its own compact bar, not a second copy of this menu.
 */
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const icon='data:image/svg+xml;base64,'+readFileSync(new URL('../client/assets/mark.svg',import.meta.url)).toString('base64')
const wordmark='<img src="'+icon+'" width="38" height="38" alt=""><b>叠影</b><span lang="en">Scrollink</span>'
const sections=[['/examples','案例'],['/help','帮助']]
const support=[['/help#contact','联系与反馈'],['/privacy','隐私说明']]
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))

function shell(path,member){
  const home=path==='/'
  const selected=href=>href===path?' aria-current="page"':''
  const link=([href,label])=>'<a href="'+href+'"'+selected(href)+'>'+label+'</a>'
  const [to,caption]=!member?['/login','登录']:home?['/account','我的账户']:['/app','工作台']
  const header=`
  <a href="#content" class="skip-to-main">跳至正文</a>
  <div class="site-mast portal-mast" id="top">
    <header class="site-head rail">
      <a class="signature" href="/"${selected('/')} aria-label="叠影 Scrollink 首页">${wordmark}</a>
      <nav class="sections portal-nav" aria-label="主导航">${sections.map(link).join('')}</nav>
      <div class="access">
        ${member?'<span class="access-status" aria-live="polite">已登录</span>':''}
        <a href="${to}" target="_top" class="enter compact account-entry">${caption}</a>
      </div>
    </header>
  </div>`
  const footer=`
  <footer class="site-foot portal-foot">
    <div class="rail foot-main">
      <span class="signature" aria-hidden="true">${wordmark}</span>
      <nav class="portal-bottom" aria-label="页脚">
        ${member&&!home?'<a href="/account" target="_top">我的账户</a>':''}
        ${support.map(link).join('')}
      </nav>
      <a class="up" href="#top">回到顶部</a>
    </div>
  </footer>`
  return {header,footer}
}

// On an ordinary first visit there is one launch action. A returning member
// may also resume their fictional example; no private data enters that link.
export function launch(member){
  if(!member)return '<a class="enter wide try-now" href="/demo"><span>试用一段聊天</span></a>'
  return '<a class="enter wide use-studio" href="/app" target="_top">进入工作台</a>'+
    '<a href="/demo" class="see-example" hidden>继续编辑示例</a>'
}

export function publicDocument({path,member=false,title,description,styles,main,script}){
  if(!['/','/examples','/help','/privacy'].includes(path))throw Error('Unknown document')
  const {header,footer}=shell(path,member)
  const sha=createHash('sha256').update(script).digest('base64')
  const body=path==='/'?'':' class="public-page page-'+path.slice(1)+'"'
  return `<!DOCTYPE html>
<html lang="zh-Hans" data-view="${member?'member':'visitor'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#f8f7f2">
  <meta name="color-scheme" content="light">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${sha}'; img-src data:; font-src data:; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'">
  <title>${esc(title)}</title>
  <link rel="icon" href="${icon}" type="image/svg+xml">
  <style>${styles}</style>
</head>
<body${body}>${header}
  <main id="content" tabindex="-1">${main}</main>${footer}
  <script>${script}</script>
</body>
</html>`
}

// One thin escape rail over the actual sample, not another site navigation.
// Both destinations are real document links; no identity read, storage or script.
export function renderDemoBar({member=false,trial=false}={}){
  const html='<header class="demo-band"><a class="db-back" href="/" aria-label="返回产品首页"><span aria-hidden="true">‹</span>官网</a><span><small>周末摄影社 · </small>虚构示例</span><a class="db-enter" target="_top" href="'+(member?'/app':'/login')+'">'+(member?'工作台':'登录')+'<span aria-hidden="true">↗</span></a></header>'
  const css=`.demo-band{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding-inline:clamp(10px,3vw,42px);box-sizing:border-box;min-height:44px;flex:none;background:#fffefa;color:#52544d;box-shadow:inset 0 -1px #deddd5;font:580 .875rem/1.28 var(--ik-ui,system-ui);letter-spacing:0}
.demo-band small{font:inherit}.demo-band>a{display:flex;gap:6px;justify-content:center;align-items:center;min-height:44px;min-width:44px;font:660 .94rem/1.3 var(--ik-ui,system-ui);text-decoration:none;color:#171a16;justify-self:start}.demo-band>a:last-child{justify-self:end;color:#173779}.demo-band .db-back span{font:440 1.6rem/.9 system-ui;line-height:1;margin-top:-.14em}.demo-band>a:hover{text-decoration:underline;text-underline-offset:.27em}.demo-band>a:focus-visible{outline:3px solid #244990;outline-offset:-2px}
@media(max-width:30em){.demo-band small{display:none}}@media(max-width:16em){.demo-band .db-enter span{display:none}.demo-band>a{gap:3px}}
@media(prefers-reduced-motion:no-preference) and (hover:hover) and (pointer:fine){.demo-band>a span{transition:transform .22s cubic-bezier(.16,.8,.24,1)}.demo-band>a:hover span{transform:translateX(-3px)}.demo-band .db-enter:hover span{transform:translate(2px,-2px)}}`
  return {html,css,js:''}
}
