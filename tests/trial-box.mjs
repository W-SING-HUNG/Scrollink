/** The trial replaces exactly one adapter: delivery. No HTTP route,
 * SMTP transport or disk log is attached to this in-memory mailbox. */
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, lstatSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createSite } from '../server/app.mjs'
import { listenLocal } from '../server/network.mjs'

export const permitsTrial=email=>/^[a-z0-9][a-z0-9._+-]{0,47}@example\.invalid$/.test(email)
export function trialBox({notify=()=>{},clock=Date.now}={}){
  const unread=new Map()
  function expire(){
    const now=clock()
    for(const [key,item] of unread)if(item.until<=now)unread.delete(key)
  }
  return {
    async deliver({email,type,otp}){
      const notice=['password-changed','password-reset'].includes(type)
      if(!permitsTrial(email)||(notice?otp!==undefined:!['email-verification','forget-password'].includes(type)||!/^[0-9]{6}$/.test(otp)))throw Error('Invalid trial message')
      expire()
      const key=type+' '+email
      unread.delete(key)
      unread.set(key,{email,type,otp,until:clock()+600000})
      while(unread.size>4)unread.delete(unread.keys().next().value)
      notify()
    },
    localOperatorRead(){expire();return Array.from(unread.values())},
    clear(){unread.clear()}
  }
}
export function dataPath(){
  const base=process.platform==='win32'?(process.env.LOCALAPPDATA||join(homedir(),'AppData','Local')):join(homedir(),'.local','share')
  return join(base,'Scrollink','Private-Trial')
}
export function trialKey(directory){
  mkdirSync(directory,{recursive:true,mode:0o700})
  if(!lstatSync(directory).isDirectory())throw Error('Unexpected trial directory')
  const keyFile=join(directory,'.trial-key')
  if(!existsSync(keyFile)){
    if(existsSync(join(directory,'accounts.sqlite')))throw Error('Trial key missing; preserve the existing test data')
    writeFileSync(keyFile,randomBytes(48).toString('base64url'),{mode:0o600,flag:'wx'})
  }
  if(!lstatSync(keyFile).isFile())throw Error('Invalid trial key')
  const key=readFileSync(keyFile,'utf8')
  if(!/^[a-zA-Z0-9_-]{64}$/.test(key))throw Error('Invalid trial key')
  return key
}

export async function trialSite({origin,mailbox,directory}){
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('The trial must run on this machine only.')
  const secret=directory===':memory:'?randomBytes(48).toString('base64url'):trialKey(directory)
  return createSite({origin,directory,secret,trial:true,permit:permitsTrial,deliver:mailbox.deliver})
}

// Bind once and keep the same address through startup. A probe followed by
// a second bind has a race; silently trying a different port would change
// the browser origin, hiding the user's saved local projects.
export async function startTrial({port,prepare,bind=listenLocal}){
  let ready
  const {stop,origin}=await bind({port,site:{
    fetch(request){
      return ready ? ready.fetch(request) : new Response('本机工作台正在启动，请稍后刷新。',{
        status:503,headers:{'Cache-Control':'no-store','Retry-After':'2'}
      })
    },
    close(){return ready?.close()}
  }})
  try{
    ready=await prepare(origin)
    return {stop,origin,site:ready}
  }catch(error){
    await stop()
    throw error
  }
}
