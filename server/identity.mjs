import { betterAuth } from 'better-auth'
import { emailOTP } from 'better-auth/plugins'
import { getMigrations } from 'better-auth/db/migration'
import { hash,verify } from '@node-rs/argon2'
import { createHash } from 'node:crypto'
import { z } from 'zod'
export const address = z.string().trim().toLowerCase().max(254).pipe(z.email())
const argon={algorithm:2,memoryCost:65536,timeCost:3,parallelism:1,outputLen:32}
export async function passwordHash(password) {return hash(password.normalize('NFC'),argon)}
export function passable(s,email,blocked=()=>false){
  const size=Array.from(s).length
  if(size<15||size>128||blocked(s)||/[\u0000-\u001f\u007f]/.test(s))return false
  const lower=s.toLowerCase(), local=email.split('@')[0]
  return !(lower===email || (local.length>=8 && lower===local) ||
    /^(.{1,6})\1{2,}$/u.test(s)||/^(?:password|qwerty|scrollink|12345678|abcdefgh|letmein|iloveyou|admin)[0-9!@#$%^&*._-]*$/i.test(s)||
    ['correct horse battery staple','abcdefghijklmnopqrstuvwxyz','abcdefghijklmnop','qwertyuiopasdfghjkl'].includes(lower))
}
// Stable opaque ID, scoped to this *separate origin*. Never map, search, or
// attach an existing project partition by the user's email or the Sites ID.
export function publicSession({session,user}) {
  const [mail,domain]=user.email.split('@')
  const initial=Array.from(mail)[0]
  return {schema:1,provider:'scrollink',sync:false,mode:'browser',
    createdAt:+new Date(session.createdAt), expiresAt:+new Date(session.expiresAt),
    scope:'acct.'+createHash('sha256').update('scrollink:owned:v1:'+user.id).digest('hex').slice(0,48),
    name:initial.toUpperCase().slice(0,1),maskedMail:initial+'•••@'+domain}
}
export async function identityServices({origin,secret,store,send}) {
  const secure=origin.startsWith('https://')
  const options=duration=>({
    appName:'叠影 Scrollink',baseURL:origin,secret,trustedOrigins:[origin],
    database:store.db,secondaryStorage:store.secondaryStorage,
    verification:{storeInDatabase:false,storeIdentifier:'hashed'},
    session:{expiresIn:duration,disableSessionRefresh:true,storeSessionInDatabase:false,cookieCache:{enabled:false}},
    emailAndPassword:{
      enabled:true,requireEmailVerification:true,autoSignIn:false,
      revokeSessionsOnPasswordReset:true,minPasswordLength:15,maxPasswordLength:256,
      password:{hash:passwordHash,verify:({hash,password})=>verify(hash,password.normalize('NFC'))}
    },
    emailVerification:{sendOnSignUp:false,sendOnSignIn:false,autoSignInAfterVerification:true},
    advanced:{ipAddress:{disableIpTracking:true},cookiePrefix:'scrollink',
      useSecureCookies:secure,defaultCookieAttributes:{httpOnly:true,secure,sameSite:'lax',path:'/'}},
    telemetry:{enabled:false},logger:{disabled:true},
    plugins:[emailOTP({disableSignUp:true,otpLength:6,expiresIn:600,allowedAttempts:5,
      storeOTP:{hash:async value=>store.keyed('mail-code',value)},resendStrategy:'rotate',
      async sendVerificationOTP({email,otp,type}){
        if(!['email-verification','forget-password'].includes(type))throw Error('Unsupported operation')
        // Delivery is queued by the composition root, never a browser event.
        send({email,otp,type})
      }})]
  })
  const main=options(7*86400)
  const migration=await getMigrations(main)
  await migration.runMigrations()
  store.db.exec('PRAGMA user_version=1')
  const long=betterAuth(main),short=betterAuth(options(86400))
  await Promise.all([long.$context,short.$context])
  return {api:long.api,apiFor:remember=>remember?long.api:short.api}
}
