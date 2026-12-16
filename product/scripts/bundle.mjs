/** Local ES-module subset shared by the studio and the small sample.
 * No third-party packer, dynamic module resolution, or runtime evaluation. */
import assert from 'node:assert/strict'
import {Script} from 'node:vm'

export function compile(read,entry){
  const done=new Map(),seen=new Set(),chunks=["'use strict';const __modules=Object.create(null);"]
  function load(name){
    if(done.has(name))return done.get(name)
    assert.ok(/^[\w-]+\.js$/.test(name),'Unknown local import: '+name)
    assert.ok(!seen.has(name),'Unsupported import cycle: '+name)
    seen.add(name)
    let body=read(name)
    const exports=[],bindings=[]
    body=body.replace(/^import\s*\{([\w\s,]+)\}\s*from\s*['"]\.\/([\w-]+\.js)['"];?[ \t]*$/gm,(_,ids,source)=>{
      const keys=load(source)
      const imported=ids.split(',').map(x=>x.trim()).filter(Boolean).map(pair=>{
        const [id,local=id]=pair.split(/\s+as\s+/)
        assert.ok(keys.includes(id),'Unresolved import: '+source+'#'+id)
        return id+':'+local
      })
      return 'const {'+imported.join(',')+'}=__modules['+JSON.stringify(source)+'];'
    })
    body=body.replace(/^export\s*\{([\w\s,]+)\};?[ \t]*$/gm,(_,ids)=>{
      for(const pair of ids.split(',').map(x=>x.trim()).filter(Boolean)){
        const [local,id=local]=pair.split(/\s+as\s+/)
        exports.push(id);bindings.push(id+':'+local)
      }
      return ''
    })
    body=body.replace(/^export ((?:async )?(?:function|const|let|class)\s+(\w+))/gm,(_,decl,id)=>{
      exports.push(id);bindings.push(id);return decl
    })
    body=body.replace("new URL('./assets/' + base + '.webp', import.meta.url).href","__images[base+'.webp']")
      .replace("new URL('./stitch-worker.js', import.meta.url)",'__workerURL()')
    assert.ok(!/^ *(?:export|import)(?=[\s{(])|\bimport\.meta|<\/script/im.test(body),'Unsupported script construct in '+name)
    chunks.push('__modules['+JSON.stringify(name)+']=(()=>{\n'+body+'\n;return {'+bindings.join(',')+'};})();')
    done.set(name,exports)
    return exports
  }
  load(entry)
  const code=chunks.join('\n')
  new Script(code)
  return code
}

