// Rehearse a trusted account backup in private scratch storage, never over
// a live database. No delivery service, operator web host or user input.
import {verifyBackup,operatorKey} from './snapshot.mjs'

process.umask(0o077)
try{
  const args=process.argv.slice(2)
  if(args.length!==3)throw Error('Expected file, digest, and private rehearsal directory')
  const [archive,digest,workingDirectory]=args
  const result=verifyBackup(archive,digest,operatorKey(process.env),workingDirectory)
  console.log(JSON.stringify({verified:true,...result}))
}catch{
  console.error('Backup check failed. Expected: npm run verify-backup -- ARCHIVE SHA256 PRIVATE_DIRECTORY. Check trusted digest, key, paths, space and archive. See docs/deploy.md.')
  process.exitCode=1
}
