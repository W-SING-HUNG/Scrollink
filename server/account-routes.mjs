// HTML account flow only. Unmatched URLs return 404 before touching a form,
// issuing a cookie, or creating an account. No generic auth endpoint exists.
import { randomBytes,timingSafeEqual } from 'node:crypto'
import {renderAccount} from '../views/account.mjs'
import {address,passable,passwordHash} from './identity.mjs'
import {page,redirect,markup} from './responses.mjs'

const publicSteps=new Map([['/login','login'],['/signup','signup'],['/forgot','forgot']])
const protectedSteps=new Map([['/account','account'],['/account/change','change'],['/logout','logout']])
const posts=new Set(['identify','signup','login','toforgot','forgot','verify','reset','resend','others','change','logout'])
const authRequired=new Set(['others','change','logout'])
const asPassword=s=>(s??'').normalize('NFC')
const equal=(a,b)=>typeof a==='string' && /^[a-f0-9]{64}$/.test(a) && timingSafeEqual(Buffer.from(a),Buffer.from(b))
const cookieList=reply=>reply.headers.getSetCookie()
const asHeaders=cookies=>new Headers({cookie:cookies.map(s=>s.split(';')[0]).join('; ')})
const genericCode='验证码无效或已过期。请核对最新验证码，或重新申请。'
const weak='请换用 15 至 128 个字符的密码，避开邮箱名、重复字符、常见或已知泄露的密码。'
const trouble=e=>typeof e?.statusCode==='number'&&e.statusCode>=400&&e.statusCode<500
const message=(e)=>e?.body?.code

function csrfCookie(headers,name){
  const items=(headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='))
  const candidate=items.length===1?items[0].slice(name.length+1):''
  return /^[a-f0-9]{64}$/.test(candidate)?candidate:''
}

const stagePaths=new Set(['/verify','/reset','/changed'])
export function formAction(path){
  const op=path.startsWith('/auth/')?path.slice(6):''
  return posts.has(op)?op:null
}

export function accountRoutes({secure,trial,api,apiFor,store,sessions,permit,blocked,problem,audit,notify}){
  const {check,activity,leave,signOut}=sessions
  const field=secure?'__Host-sl.form':'sl.form'
  async function requestOtp(email,type,eligible){
    const wait=store.allow('mail:'+type,email,1,60)
    if(wait)return wait
    const cooldown=store.allow('mail-hour',email,8,3600)
    if(cooldown)return cooldown
    const global=store.allow('delivery','pilot',80,3600)
    if(global)return global
    if(!eligible)return 60
    if(type==='reset')await api.requestPasswordResetEmailOTP({body:{email}})
    else await api.sendVerificationOTP({body:{email,type:'email-verification'}})
    return 60
  }

  return async function accountRequest(req,path){
    const {method,headers}=req
    const op=formAction(path)
    const isPage=publicSteps.has(path)||protectedSteps.has(path)||stagePaths.has(path)
    if(method==='GET'?!isPage:method!=='POST'||!op)return problem(404)
    const active=await check(headers)
    const known=csrfCookie(headers,field)
    const seed=known||randomBytes(32).toString('hex')
    const token=(value,id)=>store.keyed('form',value+'\x00'+(id||'guest'))
    const csrf=token(seed,active?.session?.id)
    const writeFormCookie=key=>field+'='+key+'; Path=/; HttpOnly; SameSite=Lax'+(secure?'; Secure':'')
    function view(state,status=200,extras=[],logout=false,retry=0){
      const cookies=extras.slice()
      let submitted=csrf
      if(logout||!known){
        const fresh=logout?randomBytes(32).toString('hex'):seed
        cookies.push(writeFormCookie(fresh))
        submitted=token(fresh,logout?'':active?.session?.id)
      }
      return page(renderAccount({...state,trial,csrf:submitted}),status,
        {'Content-Security-Policy':markup,...(retry?{'Retry-After':String(retry)}:{})},cookies)
    }
    // POST → redirect → GET. Only presentation data in the encrypted
    // temporary store. The join and OTP are still checked independently.
    const flowKey=step=>'owner.page:'+step+':'+seed
    async function nextPage(step,email,remember,wait,resent=false){
      const state={email,remember,resent,until:Date.now()+1000*wait}
      await store.secondaryStorage.set(flowKey(step),JSON.stringify(state),600)
      return redirect('/'+step)
    }
    const flashKey=(name,key=seed)=>'owner.return:'+name+':'+key
    // No password-changing or sign-out form should become the browser's
    // refresh target. Keep only an enum for the notice, not a name or code.
    async function receipt(destination,kind,extras=[],signedOut=false){
      const key=signedOut?randomBytes(32).toString('hex'):seed
      const cookies=signedOut?[...extras,writeFormCookie(key)]:extras
      try{await store.secondaryStorage.set(flashKey(destination,key),kind,90)}
      catch{
        // The underlying operation already succeeded. Deliver the truthful
        // receipt and, most importantly, the clearing cookies even when the
        // optional redirect receipt could not be written.
        audit('receipt','unavailable')
        return view(notice(kind),200,extras,signedOut)
      }
      return redirect(destination,cookies)
    }
    const notice=kind=>kind==='changed'?{step:'changed'}:
      kind==='logout'?{step:'login',message:'当前浏览器已退出登录。',lockWorkspace:true}:
      account({message:'其他设备已退出，当前浏览器保持登录。'})
    const account=(extras={})=>({step:'account',email:active.user.email,...extras})
    if(method==='GET'){
      if(protectedSteps.has(path)){
        if(!active)return redirect('/login')
        if(path==='/account'&&known&&await store.secondaryStorage.getAndDelete(flashKey(path))==='others')return view(notice('others'))
        return view(account({step:protectedSteps.get(path)}))
      }
      if(active)return redirect('/account')
      if(path==='/verify'||path==='/reset'){
        const step=path.slice(1)
        const stored=known&&await store.secondaryStorage.get(flowKey(step))
        if(!stored){
          const to=step==='verify'?'/login':'/forgot'
          if(known)await store.secondaryStorage.set(flashKey(to),'expired',60)
          return redirect(to)
        }
        const {email,remember,resent,until}=JSON.parse(stored)
        return view({step,email,remember,resent,resendIn:Math.max(0,Math.ceil((until-Date.now())/1000))})
      }
      const flash=known&&await store.secondaryStorage.getAndDelete(flashKey(path))
      if(path==='/changed')return flash==='changed'?view(notice('changed')):redirect('/login')
      if(path==='/login'&&flash==='logout')return view(notice('logout'))
      return view({step:publicSteps.get(path),...(flash==='expired'?{error:path==='/login'?
        '验证页已过期。请用原邮箱和密码登录，继续验证。':'重设页已过期。请重新获取验证码。'}:{})})
    }
    if(!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(headers.get('content-type')||''))return problem(415)
    const raw=await req.text()
    if(raw.length>8192)return problem(413)
    const params=new URLSearchParams(raw)
    if(new Set(params.keys()).size!==params.size)return problem(400)
    const f=Object.fromEntries(params)
    if(!known||!equal(f.csrf,csrf)){
      return view(active?account({error:'登录状态已变更。请确认当前账户后重试。'}):{
        step:'login',error:'登录页面已失效。请允许本站使用 Cookie 后重新登录。'},403)
    }
    if(authRequired.has(op)&&!active)return redirect('/login')
    if(!authRequired.has(op)&&active)return redirect('/account')
    const addressResult=address.safeParse(f.email)
    const email=active?.user.email||addressResult.data||''
    const remember=f.remember==='yes'
    const bad=(step,error,errorField,status=400,extra={})=>{
      const resendIn=['reset','verify'].includes(step)?store.remaining('mail:'+step,email):0
      return view({step,email,remember,error,errorField,resendIn,...extra},status)
    }
    if(!email)return bad(op==='forgot'||op==='toforgot'?'forgot':f.flow==='signup'?'signup':'login','请输入正确的邮箱地址。','email')
    if(trial&&!permit(email))return bad(['forgot','toforgot'].includes(op)?'forgot':f.flow==='signup'||op==='signup'?'signup':'login','请按页面提示填写测试邮箱。','email')
    if(op==='identify'&&['login','signup'].includes(f.flow))return view({step:f.flow==='login'?'password':'create',email})
    if(op==='toforgot')return view({step:'forgot',email})
    const delay=op==='logout'?0:store.allow('form','pilot',150,60)||store.allow('form-source',seed,40,60)||
      store.allow('action:'+op,email,['login','others','change'].includes(op)?8:12,600)
    if(delay){
      const state=active?account():{step:'login'}
      return view({...state,error:'操作过于频繁。请在 '+delay+' 秒后再试。'},429,[],false,delay)
    }
    if(op==='logout'){
      const cookies=await signOut(headers,active)
      return receipt('/login','logout',cookies,true)
    }
    if(op==='others'){
      try {
        const ok=await api.verifyPassword({headers,body:{password:asPassword(f.currentPassword)}})
        if(!ok.status)throw Error('Could not verify')
        await api.revokeOtherSessions({headers})
        await activity(active)
        return receipt('/account','others')
      }catch(e){
        if(!trouble(e))throw e
        return bad('account','请核对当前密码后重试。','currentPassword',400)
      }
    }
    const newPassword=asPassword(f.newPassword)
    if(op==='change'){
      const currentPassword=asPassword(f.currentPassword)
      if(!passable(newPassword,email,blocked)||currentPassword===newPassword)return bad('change',currentPassword===newPassword?'请使用与当前密码不同的新密码。':weak,'newPassword')
      try{
        // The library revokes other sessions and rotates the current one.
        // Retire that replacement as well: this screen promises all devices.
        const changed=await api.changePassword({headers,body:{currentPassword,newPassword,revokeOtherSessions:true},returnHeaders:true})
        const rotated=cookieList(changed)
        if(!rotated.length)throw Error('Missing rotated cookie')
        const cleared=await leave(asHeaders(rotated))
        if(await check(headers))throw Error('Original session still present')
        notify(email,'password-changed')
        return receipt('/changed','changed',cleared,true)
      }catch(e){
        if(!trouble(e))throw e
        return bad('change','密码修改未完成。请核对当前密码后重试。','currentPassword')
      }
    }
    // All public signup and recovery branches are intentionally neutral.
    // A verification code is not a sign-in method.
    const eligible=permit(email)
    const password=asPassword(f.password)
    if(op==='signup'){
      if(!passable(password,email,blocked))return bad('create',weak,'password')
      let created=false
      if(eligible){
        const signup=await api.signUpEmail({body:{email,password,name:'叠影用户',rememberMe:false}})
        const saved=store.user(email)
        created=!!saved&&!saved.emailVerified&&saved.id===signup.user.id
        if(created)store.beginJoin(seed,email,saved.id,remember)
      }else await passwordHash(password)
      const wait=await requestOtp(email,'verify',created)
      return nextPage('verify',email,remember,wait)
    }
    if(op==='login'){
      const invalid=()=>bad('password','登录未成功。请核对邮箱和密码，或点击「忘记密码？」。','password',401)
      if(!password||Array.from(password).length>128)return invalid()
      if(!eligible||store.recoveryRequired(email)){await passwordHash(password);return invalid()}
      try{
        const result=await apiFor(remember).signInEmail({body:{email,password,rememberMe:remember},headers,returnHeaders:true})
        if(!result.response.user?.emailVerified)return invalid()
        return redirect('/app',[...cookieList(result),writeFormCookie(randomBytes(32).toString('hex'))])
      }catch(e){
        if(message(e)==='EMAIL_NOT_VERIFIED'){
          const saved=store.user(email)
          if(!saved||saved.emailVerified)return invalid()
          store.beginJoin(seed,email,saved.id,remember)
          const wait=await requestOtp(email,'verify',true)
          return nextPage('verify',email,remember,wait)
        }
        if(!trouble(e))throw e
        return invalid()
      }
    }
    if(op==='forgot'||(op==='resend'&&f.flow==='reset')){
      const wait=await requestOtp(email,'reset',eligible)
      return nextPage('reset',email,false,wait,op==='resend')
    }
    const pending=eligible&&store.pending(seed,email)
    if(op==='resend'&&f.flow==='verify'){
      const wait=await requestOtp(email,'verify',!!pending)
      if(pending)store.beginJoin(seed,email,pending.user_id,!!pending.keep)
      return nextPage('verify',email,remember,wait,true)
    }
    const code=(f.code||'').normalize('NFKC').replace(/[\s-]/g,'')
    if(op==='verify'){
      if(!pending || !/^\d{6}$/.test(code))return bad('verify',genericCode,'code')
      const keep=!!pending.keep
      try{
        // Never forward a cookie from another flow into account creation.
        const verified=await apiFor(keep).verifyEmailOTP({body:{email,otp:code},returnHeaders:true})
        if(!verified.response.user.emailVerified||pending.user_id!==verified.response.user.id)throw Error('Pending user changed')
        store.finishJoin(pending.user_id)
        await store.secondaryStorage.delete(flowKey('verify'))
        // Verification creates a normal signed cookie. For an unchecked
        // device, restrict persistence to the browser session and use the
        // short (24h) server lifetime. The signed value is untouched.
        const cookies=cookieList(verified).map(c=>keep?c:c.replace(/;\s*(?:Max-Age|Expires)=[^;]*/ig,''))
        return redirect('/app',[...cookies,writeFormCookie(randomBytes(32).toString('hex'))])
      }catch(e){
        if(!trouble(e))throw e
        return bad('verify',genericCode,'code')
      }
    }
    if(op==='reset'){
      if(!passable(newPassword,email,blocked))return bad('reset',weak,'newPassword')
      if(!eligible||!/^\d{6}$/.test(code))return bad('reset',genericCode,'code')
      try{
        await api.resetPasswordEmailOTP({body:{email,otp:code,password:newPassword}})
        const id=store.user(email).id
        store.finishJoin(id)
        store.finishRecovery(id)
        await store.secondaryStorage.delete(flowKey('reset'))
        notify(email,'password-reset')
        return receipt('/changed','changed',[],true)
      }catch(e){
        if(!trouble(e))throw e
        return bad('reset',genericCode,'code')
      }
    }
    return problem(400)
  }
}
