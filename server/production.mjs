import {acquireVolume,checkBuild} from './volume.mjs'
import {createSite} from './app.mjs'
import {configuration,smtpSender} from './mail.mjs'
import {readPolicy} from './policy.mjs'
import {listen} from './network.mjs'

process.umask(0o077)
let operation='configuration'
try{
  const options=configuration(process.env)
  operation='local policy'
  const policy=readPolicy(options.policyFile)
  operation='build and private data volume'
  checkBuild()
  const lease=acquireVolume(options.directory,process.env.SCROLLINK_DATA_ID)
  process.once('exit',lease.release)
  operation='SMTP setup'
  const deliver=await smtpSender(options)
  operation='account database'
  lease.verify()
  const site=await createSite({...options,deliver,blocked:policy.blocked,policyReady:policy.current,
    onAudit:({time,action,outcome})=>console.info(JSON.stringify({time,action,outcome})),onFailure:kind=>{
    // Deliberately no provider error, account, credentials, or request body.
    console.error('[Scrollink] '+(kind==='mail'?'message delivery':'account service')+' failed')
  }})
  operation='HTTP listener'
  const stop=await listen({...options,site})
  console.log('Scrollink private account pilot is ready behind the configured HTTPS proxy.')
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{stop().catch(()=>{process.exitCode=1})})
}catch{
  console.error('Scrollink startup stopped at '+operation+'. Verify the deployment guide. No trial fallback.')
  process.exitCode=1
}
