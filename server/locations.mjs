import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))

// Use relative path components rather than string prefixes. On Windows a
// different local drive produces an absolute path, not a chain of "..".
export function externalPath(candidate,installation=root,style=path){
  if(typeof candidate!=='string'||!style.isAbsolute(candidate))return false
  if(style.sep==='\\'&&!/^[a-z]:[\\/]/i.test(candidate))return false
  const actual=style.resolve(candidate)
  const delta=style.relative(installation,actual)
  return delta.startsWith('..'+style.sep)||delta==='..'||style.isAbsolute(delta)
}
