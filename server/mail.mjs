import nodemailer from 'nodemailer'
import {externalPath} from './locations.mjs'
import {address} from './identity.mjs'
import {publicMailbox} from './public.mjs'
const required=(env,key)=>{
  const value=env[key]
  if(!value||typeof value!=='string'||/[\x00\r\n]/.test(value))throw Error('Missing or invalid '+key)
  return value
}
function hostname(name){
  return /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(name)&&
    !/(^|\.)(localhost|local|example|invalid|test)$/i.test(name)
}
// The production command never imports a trial mailbox or a sample secret.
export function configuration(env){
  if(env.NODE_ENV!=='production')throw Error('Production mode must be explicit')
  const origin=required(env,'SCROLLINK_ORIGIN')
  const addressURL=new URL(origin)
  if(origin!==addressURL.origin||addressURL.protocol!=='https:'||!hostname(addressURL.hostname))throw Error('A canonical HTTPS origin is required')
  const secret=required(env,'SCROLLINK_SECRET')
  if(!/^[a-zA-Z0-9_-]{43,128}$/.test(secret)||new Set(secret).size<16)throw Error('A high entropy secret is required')
  const directory=required(env,'SCROLLINK_DATA')
  if(!externalPath(directory))throw Error('Keep the database outside the application directory')
  const allowed=required(env,'SCROLLINK_ALLOW').split(',').map(x=>address.parse(x))
  if(allowed.length>50 || allowed.some(email=>!hostname(email.split('@')[1])))throw Error('Permit a small explicit pilot only')
  const permit=email=>allowed.includes(email)
  const user=required(env,'SMTP_USER'),pass=required(env,'SMTP_PASSWORD')
  if(pass===secret)throw Error('Use separate SMTP and account credentials')
  const host=required(env,'SMTP_HOST'),port=Number(required(env,'SMTP_PORT'))
  if(!hostname(host)||![465,587].includes(port))throw Error('Use the authenticated submission endpoint')
  const sender=address.parse(required(env,'SMTP_FROM'))
  if(!hostname(sender.split('@')[1]))throw Error('A real verified sender is required')
  const apiPort=Number(env.PORT||3100)
  if(!Number.isInteger(apiPort)||apiPort<1024||apiPort>65535)throw Error('Invalid port')
  const policyFile=required(env,'SCROLLINK_BLOCKLIST')
  if(!externalPath(policyFile))throw Error('Use a protected policy location')
  const support=address.parse(required(env,'SCROLLINK_SUPPORT'))
  if(!hostname(support.split('@')[1]))throw Error('An active invitation support mailbox is required')
  // Never reuse the mailbox from private account notifications as a public address.
  const publicSupport=publicMailbox(env.SCROLLINK_PUBLIC_SUPPORT)
  return {origin,secret,directory,permit,port:apiPort,sender,policyFile,support,publicSupport,
    smtp:{host,port,secure:port===465,requireTLS:true,tls:{rejectUnauthorized:true,minVersion:'TLSv1.2',servername:host},
      auth:{user,pass},connectionTimeout:7000,greetingTimeout:7000,socketTimeout:12000,logger:false,debug:false,
      disableFileAccess:true,disableUrlAccess:true}}
}
const subjects={'email-verification':'验证叠影账户邮箱','forget-password':'重设叠影登录密码'}
const receipts={'password-changed':'叠影登录密码已修改','password-reset':'叠影登录密码已重设'}
export function compose({email,otp,type,at},sender,support){
  if(Object.hasOwn(receipts,type)&&otp===undefined&&Number.isFinite(Date.parse(at))){
    return {from:{name:'叠影 Scrollink',address:sender},to:address.parse(email),subject:receipts[type],
      text:[receipts[type]+'。','操作时间（UTC）：'+new Date(at).toISOString(),'','所有设备均已退出。请用新密码重新登录。','项目文件及项目密码没有改变。','','如非本人操作，请从叠影官网进入「登录」，填写邮箱并点击「继续」，再选择「忘记密码？」。请及时联系管理员：'+(support?address.parse(support):'请使用原邀请渠道。'),'请勿向他人提供密码或验证码。'].join('\n'),
      disableFileAccess:true,disableUrlAccess:true}
  }
  if(!Object.hasOwn(subjects,type)||!/^\d{6}$/.test(otp))throw Error('Unexpected mail type')
  const action=type==='email-verification'?'注册叠影账户':'重新设置叠影登录密码'
  return {from:{name:'叠影 Scrollink',address:sender},to:address.parse(email),subject:subjects[type],
    text:['您正在'+action+'。','','验证码：'+otp,'有效期 10 分钟，仅可使用一次。','请勿转发邮件或向他人提供验证码。','如非本人操作，请忽略此邮件。'].join('\n'),
    disableFileAccess:true,disableUrlAccess:true}
}
export async function smtpSender({smtp,sender,permit,support}){
  const transport=nodemailer.createTransport(smtp)
  // A missing transport or failed credential check prevents startup.
  await transport.verify()
  return async mail=>{
    if(!permit(mail.email))throw Error('Recipient not in pilot')
    const result=await transport.sendMail(compose(mail,sender,support))
    if(result.rejected.length||result.accepted.length!==1)throw Error('Mail not accepted')
  }
}
