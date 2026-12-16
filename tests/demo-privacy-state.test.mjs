import test from 'node:test'
import assert from 'node:assert/strict'
import {readDemo,editDemo} from '../product/client/demo-core.js'
import {resumeState,encodeResume,decodeResume} from '../product/client/demo-resume.js'
import {compile} from '../product/scripts/bundle.mjs'
import {readFileSync} from 'node:fs'

// This exercises the demo's own navigation model, not browser storage,
// screenshot rendering or the authenticated project history. Only choices
// for the single fictional example are needed to recreate a page.
test('Demo forwards and returns preserve only public lesson choices across 504 variants',()=>{
 const steps=['stitch','redact','excerpt','export']
 const separators=['dots','line','fold']
 let count=0
 for(const step of steps)for(let mask=1;mask<=7;mask++)for(let i=0;i<3;i++){
  for(const mode of ['long','slices','pdf'])for(const anonymous of [true,false]){
   const code=mask*10+i
   const query='?step='+step+'&mode='+mode+'&anonymous='+Number(anonymous)+'#cut-'+code
   const expected={step,code,bits:mask,separator:separators[i],mode,anonymous}
   const before=readDemo(query)
   assert.deepEqual(before,expected)
   const record=structuredClone({step:before.step,code:before.code,mode:before.mode,anonymous:before.anonymous})
   const restored=readDemo(record)
   assert.deepEqual(restored,expected)
   // The reading step can change without turning off a mask or losing a cut.
   const onward=editDemo(restored,'step',steps[(steps.indexOf(step)+1)%steps.length])
   assert.deepEqual(editDemo(onward,'step',step),expected)
   count++
  }
 }
 assert.equal(count,504)
})

test('The previous edition’s saved excerpts still use the same 21 range and separator selections',()=>{
 for(let bits=1;bits<=7;bits++)for(let sep=0;sep<3;sep++){
  const code=bits*10+sep
  const cut=readDemo('#tour-451-cut-'+code)
  assert.deepEqual(cut,readDemo('#cut-'+code))
  assert.equal(cut.step,'excerpt')
  assert.equal(cut.code,code)
  assert.deepEqual(readDemo('?step=export#tour-451-cut-'+code),{...cut,step:'export'})
  assert.equal(cut.anonymous,true)
 }
})


// Run the real boot and choice-normalization modules. Replace just the
// renderer, image decoder and comparator with a three-screen fixture. The
// browser-like adapter records public navigation actions, never input data.
function demoBoot(){
 const adapters={'examples.js':'loadExample','stitch.js':'detectSeams','demo-desk.js':'mountDemo'}
 const source=compile(name=>adapters[name]?
  'export const '+adapters[name]+'=fixture.'+adapters[name]+'\n':
  readFileSync(new URL('../product/client/'+name,import.meta.url),'utf8').replace(/\r\n?/g,'\n'),'demo-boot.js')
 return Function('fixture','document','history','location','addEventListener',source)
}
test('The real demo entry saves public choices without adding a URL, and a return loads only the club again',async()=>{
 const run=demoBoot(),navigation=[],loads=[]
 async function enter(state,readOnly=false){
  const ready=Promise.withResolvers(),listeners=new Map()
  const root={dataset:{demoEntry:''},setAttribute(){},removeAttribute(){},querySelector(){return null}}
  const observe=(name,fn)=>listeners.set(name,fn)
  const back={href:'/',hasAttribute:k=>readOnly&&k==='data-local-route',setAttribute(k,v){assert.equal(k,'href');this.href=v}}
  const dom={getElementById:key=>key==='demo-root'?root:null,addEventListener:observe,
   querySelector:sel=>sel==='.demo-band .db-back'?back:null}
  const location={hash:'#cut-71',search:'?step=excerpt'}
  const history={state,replaceState(...args){
   if(readOnly)throw Error('Read-only navigation in offline reader')
   assert.equal(args.length,2,'do not add a URL')
   this.state=structuredClone(args[0])
   navigation.push(this.state)
  }}
  const fixture={
   loadExample:async key=>{loads.push(key);return [1,2,3].map(i=>({id:'club-'+i,width:780,height:1688}))},
   detectSeams:async frames=>{assert.equal(frames.length,3);return [382,368].map(n=>({cutBefore:n,cutAfter:n,status:'auto'}))},
   mountDemo:spec=>{ready.resolve(spec);return {destroy(){}}}
  }
  run(fixture,dom,history,location,observe)
  const spec=await ready.promise
  assert.equal(spec.source.sample,'club')
  for(const event of ['paste','dragover','drop']){
   let ignored=false
   listeners.get(event)({preventDefault(){ignored=true}})
   assert.equal(ignored,true)
  }
  return {...spec,back}
 }
 const first=await enter(null)
 assert.equal(readDemo(first.initial).code,71)
 const draft=resumeState({step:'export',code:52,mode:'slices',anonymous:true,page:1})
 first.onChange(draft)
 assert.equal(first.back.href,'/#resume-52-export-slices-1-1')
 assert.deepEqual(navigation,[{scrollinkSample:draft}])
 const second=await enter(navigation[0])
 assert.deepEqual(resumeState(second.initial),draft)
 assert.deepEqual(loads,['club','club'])
 const offline=await enter(null,true)
 assert.doesNotThrow(()=>offline.onChange(draft))
 assert.equal(offline.back.href,'/')
 assert.equal(navigation.length,1)
 assert.equal(readDemo(offline.initial).step,'excerpt')
})

test('Product return links encode public choices and a zero-based export page, not screen bytes or project data',()=>{
 const transitions = new Set()
 for(const step of ['stitch','redact','excerpt','export'])
 for(let answer=1;answer<=7;answer++)for(const style of [0,1,2])
 for(const mode of ['long','slices','pdf'])for(const anonymous of [false,true])for(const p of [0,1,2]){
  const code=10*answer+style
  const selection={step,mode,code,anonymous,page:p}
  const expected={...readDemo(selection),page:step==='export'?p:0}
  const link=encodeResume(selection)
  assert.equal(link,'#resume-'+[code,step,mode,Number(anonymous),expected.page].join('-'))
  assert.deepEqual(decodeResume(link),expected)
  assert.deepEqual(resumeState(expected),expected)
  transitions.add(link)
 }
 // 504 ordinary selections plus two additional page slots on each export.
 // The displayed page is limited separately to the document's actual length.
 assert.equal(transitions.size,756)
 for(const anchor of ['#examples','#cut-41','#export','#projects','#login'])assert.equal(decodeResume(anchor),null)
})

test('The homepage uses a resume link only on its demo CTA, leaves the account link and cases alone and tidies the URL',()=>{
 const run=Function('document','history','location','addEventListener',
  readFileSync(new URL('../product/web/continue.js',import.meta.url),'utf8'))
 const selection=resumeState({code:72,step:'export',mode:'slices',anonymous:false,page:2})
 const fragment=encodeResume(selection)
 const onLoad=(hash,state=null)=>{
  const recorded=[],label={textContent:'试用一段聊天'}
  const cta={href:'/demo',setAttribute(k,v){assert.equal(k,'href');this.href=v},querySelector:k=>k==='span'?label:null}
  const dom={querySelector:sel=>{
   assert.equal(sel,'a.try-now[href="/demo"]')
   return cta
  }}
  const history={state,replaceState(...args){recorded.push(args)}}
  run(dom,history,{hash,pathname:'/',search:''},()=>{})
  return {href:cta.href,title:label.textContent,recorded}
 }
 const stored={sampleLink:fragment}
 const first=onLoad(fragment)
 assert.deepEqual(first,{href:'/demo'+fragment,title:'继续编辑示例',recorded:[[stored,'','/']]})
 assert.deepEqual(decodeResume(first.href.slice(5)),selection)
 assert.deepEqual(onLoad('',stored),{...first,recorded:[]})
 for(const tag of ['','#examples','#privacy'])assert.deepEqual(onLoad(tag),{href:'/demo',title:'试用一段聊天',recorded:[]})
})
