import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {clubSteps,clubPreview,exampleMemory} from '../product/client/club-kit.js'
import {createHistory,documentState,resetCoverFrame} from '../product/client/core.js'
import {createExcerptSnapshot} from '../product/client/excerpt-plan.js'
import {planningWidth} from '../product/client/design.js'
import {groupableSpans,groupPlan,publicationPages} from '../product/client/export-series.js'
import {projectManifest,restoreState} from '../product/client/project-codec.js'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const source=read('product/client/app.js')
const legacy='关于器材、天气和合照的三个问答'
const neutral='周末扫街的群聊记录'
const construct=()=>documentState({
 sample:'club',frames:[1,2,3].map(i=>({id:'qa-frame-'+i,name:'虚构示例 '+i,width:780,height:1688})),
 seams:[924,952].map(d=>({cutBefore:0,cutAfter:1688-d,status:'auto'}))
})
const piece=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b))
/** Execute the actual two workbench actions with a small UI boundary,
 * while keeping history, document and project codec unmocked. Browser
 * selections and actual downloads are checked in addition to this test. */
function workbench(state=construct()){
 const hist=createHistory(state),sampleStates=exampleMemory()
 const env={hist,sampleStates,doc:state,proofs:{reset(){}},refresh(){},guarded:()=>false,
  stage:{},ui:{},plainSnapshot:doc=>doc,closeDrawer(){},toast(){},resetCoverFrame,
  equalData:(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null),
  commit:state=>{env.doc=hist.push(state)},
  openExcerpt:({onApply})=>onApply(env.chosen)
 }
 runInNewContext(piece('function applyClub(steps)','async function reviewClub()')+'\n'+piece('function doExcerpt(initialMode)','const proofs=createReviewBridge'),env)
 return {
  hist,sampleStates,get doc(){return env.doc},
  set doc(value){env.doc=value},
  edit:steps=>env.applyClub(steps),
  select:chosen=>{env.chosen=chosen;env.doExcerpt()}
 }
}
function pagesFor(base){
 const snap=createExcerptSnapshot({...base,paint(){}})
 const {width,height}=snap.layout,{design}=base,format='portrait'
 return publicationPages({width,height,format,mode:'slices',design,
  plan:groupPlan({width:planningWidth(width,format,design),sourceWidth:width,height,format,
   spans:groupableSpans(snap.excerptInfo,height),masks:snap.masks})})
}
test('only the fresh editable example gets the count-neutral default, while the static three-proof remains unchanged',()=>{
 const state=construct(),f=workbench(state)
 const preview=clubPreview(state),original=preview.steps.at(-1)
 assert.equal(original.design.subtitle,legacy)
 assert.equal(preview.pages.length,3)
 f.edit(preview.steps)
 assert.equal(f.doc.design.subtitle,neutral)
 assert.equal(original.design.subtitle,legacy,'does not mutate the original display design')
 assert.deepEqual({...f.doc.design,subtitle:legacy},original.design)
 for(const key of ['frames','seams','masks','excerpt','layout'])assert.equal(f.doc[key],original[key],key)
 assert.equal(f.sampleStates.changed(f.doc,null),false)
 assert.equal(f.hist.timeline.index,3)
 assert.equal(f.hist.undo().design,null)
 assert.equal(f.hist.redo(),f.doc)
})
test('the actual select action leaves the subtitle correct when changing to 1, 2, 3 or no excerpts',()=>{
 const state=construct(),f=workbench(state),steps=clubSteps(state)
 f.edit(steps)
 const all=f.doc.excerpt
 for(const positions of [[1,2],[1],[0,1,2]]){
  f.select({...all,separator:'line',ranges:positions.map(i=>all.ranges[i])})
  assert.equal(f.doc.design.subtitle,neutral)
  assert.deepEqual(f.doc.excerpt.ranges,positions.map(i=>all.ranges[i]))
  assert.equal(pagesFor(f.doc).length,positions.length)
 }
 f.select(null)
 assert.equal(f.doc.excerpt,null)
 assert.equal(f.doc.design.subtitle,neutral)
})
test('existing or user-authored subtitles (including deliberately blank or identical to the historical text) are preserved through reopen and further selection',()=>{
 const state=construct(),sample=clubSteps(state).at(-1)
 for(const subtitle of ['晚霞之后再出发',legacy,'']){
  const old={...sample,design:{...sample.design,subtitle}}
  const reopened=restoreState(projectManifest(old))
  assert.equal(reopened.design.subtitle,subtitle)
  assert.equal(reopened.sample,null,'opening a project does not reapply sample defaults')
  const f=workbench(reopened),all=reopened.excerpt
  f.select({...all,ranges:all.ranges.slice(1)})
  assert.equal(f.doc.design.subtitle,subtitle)
  assert.equal(f.hist.undo().design.subtitle,subtitle)
  assert.equal(f.hist.redo().design.subtitle,subtitle)
  assert.equal(restoreState(projectManifest(f.doc)).design.subtitle,subtitle)
 }
})
