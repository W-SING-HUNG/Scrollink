import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import {detectSeams} from '../product/client/stitch.js'
import {createHistory,documentState,needsReview} from '../product/client/core.js'
import {encodeArchive,decodeArchive} from '../product/client/archive.js'
import {projectManifest,restoreState} from '../product/client/project-codec.js'
import {helpResults,publicGuideFor,openHelp} from '../product/client/help.js'
import {helpTopic} from '../product/client/help-topic.js'

const file=name=>readFileSync(new URL('../'+name,import.meta.url))
const app=file('product/client/app.js').toString()
const help=file('product/client/help.js').toString()
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const cut=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end))
const hash=x=>{let h=Math.imul(x^61,0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);return (h^(h>>>16))>>>0}
function frame(id,start,height=620){
 const width=300,data=new Uint8ClampedArray(width*height*4)
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const row=y+start,value=hash(19*row+7*Math.floor(x/22)),at=(y*width+x)*4
  const ink=row%23<9&&x>15&&x<280&&value%5!==0
  data.set(ink?[34+(value&31),100+(value>>>9&63),70+(value>>>10&63),255]:[236-(value&7),228+(value>>>10&7),210+(value>>>8&15),255],at)
 }
 return {id,name:id,width,height,data}
}
test('new project guidance matches the real seam engine for overlapping and disjoint input',async()=>{
 let shown,opened
 const fixtureUI={dialog(args){shown=args;return {body:{append(){}},signal:new AbortController().signal,close:()=>true}}}
 const element=()=>({append(){},focus(){},innerHTML:''})
 const ctx={ui:fixtureUI,guarded:()=>false,doc:null,creation:null,button:(label,opts)=>({label,...opts,focus(){}}),el:element,icon:()=>'',navigator:{platform:'fixture'},chooseFiles:mode=>opened=mode}
 runInNewContext(cut(app,'function createProject()','async function editPractice')+'\ncreateProject()',ctx)
 assert.match(shown.description,/重叠.*便于自动对齐.*没有重叠也可拼接/)
 assert.equal(opened,undefined,'new project dialog does not open a chooser without an explicit choice')
 for(const [delta,status,height] of [[310,'auto',930],[8119,'none',1240]]){
  const frames=[frame('lead',0),frame('follow',delta)],previous=frames.map(f=>digest(f.data))
  const seams=await detectSeams(frames),state=documentState({frames,seams})
  assert.equal(seams[0].status,status)
  assert.equal(state.layout.height,height)
  assert.deepEqual(frames.map(f=>digest(f.data)),previous)
  if(status==='none'){
   assert.equal(needsReview(seams[0]),true)
   assert.equal(seams[0].cutBefore+seams[0].cutAfter,0)
   assert.deepEqual(state.layout.segments.map(({top,h})=>[top,h]),[[0,620],[0,620]])
  }
 }
})
test('cancel then confirm clear only discards working edits; original bytes and encrypted plan remain readable',async()=>{
 const image=file('product/web/case-2.png'),frame={id:'original',name:'Fictional Proof.png',width:870,height:1160}
 const saved=documentState({frames:[frame],seams:[]})
 const password='one synthetic archive key'
 const seal=await encodeArchive(projectManifest(saved),saved.frames,password,{render:()=>new Blob([image],{type:'image/png'})})
 const originalDigest=digest(image),archiveDigest=digest(Buffer.from(await seal.arrayBuffer()))
 const shelf=new Map([['virtual-project',seal]])
 let clearAccepted=false,confirmations=[]
 const intent={...saved,design:{title:'Transient sample edit'}}
 const history=createHistory(saved);history.push(intent)
 const el=()=>({hidden:false,isConnected:true,value:'',focus(){},scrollIntoView(){},replaceChildren(){},matches:()=>false,closest:()=>null})
 const stages={studio:el(),home:el(),sources:el(),inspect:el(),files:el()}
 stages.files.value='temporary picker selection'
 const footer=el(),ctx={
  doc:intent,hist:history,stored:{id:'virtual-project'},lastSaved:saved,
  confirmAction:async request=>{confirmations.push(request);return clearAccepted},
  guarded:()=>false,hasUnsaved:()=>ctx.doc!==ctx.lastSaved,
  returnControl:footer,busy:null,closeAllDialogs(){},closeDrawer(){},proofs:{reset(){}},updateStage(){},
  dom:stages,selectedMarkId:null,selectedFrame:null,selectedId:null,selectedSeam:null,
  window:{scrollTo(){}},document:{body:{classList:{remove(){}}},activeElement:footer,title:''},
  $:q=>q==='#sl-toast'?null:el(),recent:{async refresh(){}},
  deleteProject(){throw Error('clearing current work must not delete saved projects')}
 }
 runInNewContext(cut(app,'async function leaveEditor(action)','async function readExample(id)'),ctx)
 await ctx.leaveEditor('clear')
 const request=confirmations.at(-1)
 assert.equal(request.title,'清空工作区？')
 assert.match(request.message,/未保存的编辑将丢失。已保存的项目和设备上的原图会保留。/)
 assert.equal(request.ok,'确认清空')
 assert.equal(request.danger,true)
 assert.equal(ctx.doc,intent)
 assert.equal(ctx.hist.value,intent)
 clearAccepted=true
 await ctx.leaveEditor('clear')
 assert.equal(ctx.doc,null)
 assert.equal(history.value,null)
 assert.equal(ctx.dom.files.value,'')
 assert.equal(stages.studio.hidden,true)
 assert.equal(stages.home.hidden,false)
 assert.equal(digest(image),originalDigest)
 assert.equal(digest(Buffer.from(await shelf.get('virtual-project').arrayBuffer())),archiveDigest)
 let frameChecked=0
 const reopened=await decodeArchive(shelf.get('virtual-project'),password,restoreState,(_,bytes)=>{
  assert.equal(digest(Buffer.from(bytes)),originalDigest); frameChecked++
 })
 assert.equal(frameChecked,1)
 assert.equal(reopened.frames[0].id,'original')
 assert.equal(reopened.design,null,'does not save discarded edits when clearing')
})
test('workbench search both reveals the original project guidance and deep-links to the official answer',()=>{
 const select=runInNewContext(
  "const normalize=value=>String(value||'').normalize('NFKC').toLowerCase();\n"+
  cut(help,'function projectOpenFailure(value)','export function helpResults')+
  cut(help,'function projectTopics(term)','const publicLabels')+'\nprojectTopics',
  {helpTopic}
 )
 const expected=helpResults('打开项目文件')
 assert.equal(expected.length,1)
 for(const query of ['项目打不开','项目打开失败','项目无法打开','项目怎么打不开','下载的 .scrollink 打不开','项目点不开','已保存的项目打开不了']){
  assert.deepEqual(helpResults(query),expected,query)
  assert.equal(publicGuideFor(query).href,'/help#projects',query)
  assert.deepEqual([...select(query)],[false,false,false,false,true],query)
 }
 assert.match(help,/项目打不开或找不到时.*账户和浏览器.*\.scrollink.*打开项目文件.*原项目密码|项目打不开或找不到时.*账户和浏览器.*\.scrollink.*打开项目文件.*保存时设置的项目密码/)
 for(const [query,target] of [['长图打不开','/help#download'],['网页登录失败','/help#login'],['项目打开时无法登录','/help#login']]){
  assert.equal(publicGuideFor(query).href,target,query)
 }
})

test('contact help wins over a false project match and Enter selects its existing official link',()=>{
 const render=inEditor=>{
  let focused,actions=0,samples=0,closed=0,rows,more
  const el=(extra={})=>({
   hidden:false,open:false,dataset:{},value:'',textContent:'',events:{},classes:new Set(),
   addEventListener(key,fn){this.events[key]=fn},
   focus(){focused=this},matches(key){return key===':focus'&&focused===this},
   ...extra
  })
  const anchor=href=>{
   const link=el({href})
   link.classList={toggle(name,active){active?link.classes.add(name):link.classes.delete(name)}}
   return link
  }
  const search=el(),feedback=el(),guide=anchor('/help'),contact=anchor('/help#contact')
  const nodes=[]
  const list={append(node){const i=nodes.indexOf(node);if(i>=0)nodes.splice(i,1);nodes.push(node)},
   querySelector(selector){
    assert.equal(selector,'details:not([hidden])')
    return nodes.find(row=>!row.hidden)||null
   }}
  const selectors={'input':search,'.help-items':list,'.help-feedback':feedback,'.help-query':el(),
   '.help-site a[href="/help"]':guide,'.help-site a[href="/help#contact"]':contact}
  const body={scrollTop:0,querySelector(selector){return selectors[selector]},
   querySelectorAll(selector){return selector==='[data-help-task]'?rows:[]},
   set innerHTML(value){
    const row=(title,open)=>{const summary=el({textContent:title});return el({open,summary,
     querySelector(selector){assert.equal(selector,'summary');return summary}})}
    rows=[...value.matchAll(/data-help-task="\d+"( open)?><summary>([^<]+)/g)].map(([,open,title])=>row(title,!!open))
    assert.equal(rows.length,7)
    more=value.includes('help-row help-examples')?row('用示例练习',false):null
    assert.ok(more)
    selectors['.help-examples']=more
    nodes.push(...rows,more)
    assert.match(value,/<a href="\/help#contact" target="_blank" rel="noopener noreferrer">联系与反馈<\/a>/)
   }}
  openHelp({ui:{dialog:()=>({body,close(){closed++}}),icon:()=>''},inEditor,frameCount:3,
   onExample(){samples++},run(){actions++}})
  return {search,feedback,contact,guide,rows,more,
   get focused(){return focused},get activated(){return [actions,samples,closed]}}
 }
 for(const inEditor of [false,true]){
  const h=render(inEditor)
  const query=value=>{
   h.search.focus();h.search.value=value;h.search.events.input({})
   let prevented=0
   h.search.events.keydown({key:'Enter',preventDefault(){prevented++}})
   assert.equal(prevented,1)
   assert.deepEqual(h.activated,[0,0,0],'a query or first Enter never runs a task or closes the dialog')
  }
  query('项目打不开')
  assert.match(h.focused.textContent,/登录、退出和保存项目/)
  for(const value of ['Scrollink 打不开','叠影网站打不开','如何联系管理员']){
   query(value)
   assert.ok(h.rows.every(row=>row.hidden&&!row.open)&&h.more.hidden&&!h.more.open,value)
   assert.equal(h.focused,h.contact,value)
   assert.equal(h.contact.href,'/help#contact')
   assert.deepEqual([...h.contact.classes],['help-recommended'])
   assert.equal(h.feedback.textContent,'可在官网查看「联系与反馈」，当前页面会保留。')
  }
  for(const value of ['项目打开失败','项目无法打开','下载的 .scrollink 打不开']){
   query(value)
   assert.match(h.focused.textContent,/登录、退出和保存项目/,value)
   assert.equal(h.guide.href,'/help#projects',value)
   assert.equal(h.contact.classes.size,0,value)
  }
  for(const [value,target] of [['网页登录失败','/help#login'],['长图打不开','/help#download']]){
   query(value)
   assert.equal(h.focused,h.guide,value)
   assert.equal(h.guide.href,target,value)
   assert.equal(h.contact.classes.size,0,value)
  }
  h.search.focus();h.search.value='Scrollink 打不开';h.search.events.input({})
  h.search.events.keydown({key:'Escape',preventDefault(){},stopPropagation(){}})
  assert.equal(h.search.value,'')
  assert.equal(h.feedback.hidden,true)
  assert.equal(h.rows[0].open,true)
  assert.equal(h.contact.classes.size,0)
 }
})

