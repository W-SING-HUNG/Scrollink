/** Local preflight for Windows trial relaunch, without invoking installer code. */
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
export function installed(){
  const root=fileURLToPath(new URL('../',import.meta.url))
  const read=file=>JSON.parse(readFileSync(resolve(root,file),'utf8'))
  try{
    const {dependencies}=read('package.json')
    const {packages}=read('package-lock.json')
    const current=read('node_modules/.package-lock.json').packages
    return Object.keys(dependencies).every(name=>{
      const path='node_modules/'+name,version=dependencies[name]
      return read(path+'/package.json').version===version&&packages[path].version===version&&
        current[path].integrity===packages[path].integrity
    })
  }catch{return false}
}
if(import.meta.main&&!installed())process.exitCode=1
