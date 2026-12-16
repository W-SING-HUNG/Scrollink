/**
 * Public help is never a support-ticket intake service. Static marketing
 * pages have no database IDs, invitation list, or operator configuration.
 * Only this separate explicitly published role address may be injected at
 * server start. No SMTP credentials or private support address are read.
 */
export const publicRoutes=Object.freeze(['/examples','/help','/privacy','/demo'])
export const publicPath=(path,member=false,trial=false)=>{
  if(!publicRoutes.includes(path))throw Error('Unsupported public page')
  return 'dist/'+(trial&&path!=='/demo'?'trial-':'')+(member?'member-':'')+path.slice(1)+'.html'
}
const outlet='<!--SCROLLINK_CONTACT-->'
export function publicMailbox(value){
  if(value==null||value==='')return ''
  // A plain work address, never an arbitrary URL, text fragment or mail header.
  if(typeof value!=='string'||value.length>254||value.includes('..')||
    !/^[A-Za-z0-9](?:[A-Za-z0-9._+-]{0,62}[A-Za-z0-9])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(value)||
    /(?:^|\.)(?:localhost|local|example|invalid|test)$/i.test(value)||value.trim()!==value)
    throw Error('SCROLLINK_PUBLIC_SUPPORT must be an approved public role mailbox or empty')
  return value
}
export function preparePublic(read,{trial=false,publicSupport}={}){
  const address=trial?'':publicMailbox(publicSupport)
  const contact=address?'<p class="support-address">公开支持邮箱：<a href="mailto:'+address+'">'+address+'</a></p>':''
  const pages=new Map()
  for(const path of publicRoutes){
    const variants=[]
    for(const member of [false,true]){
      const html=read(publicPath(path,member,trial))
      if(!trial&&path==='/help'&&html.split(outlet).length!==2)
        throw Error('Rebuild the public help pages before starting')
      variants.push(html.replace(outlet,()=>path==='/help'?contact:''))
    }
    pages.set(path,variants)
  }
  return (path,member)=>pages.get(path)?.[member?1:0]
}
