import test from 'node:test'
import assert from 'node:assert/strict'
import {readDemo,editDemo,composeDemo,encodeDemo,demoPaper,demoModes,demoCuts} from '../product/client/demo-core.js'
import {documentState} from '../product/client/core.js'

function fixture(){
  const frames=[0,1,2].map(i=>({width:780,height:1688,canvas:{i},id:'f'+i}))
  return documentState({frames,seams:[
    {cutBefore:400,cutAfter:364,status:'auto'},
    {cutBefore:368,cutAfter:368,status:'auto'}
  ],sample:'club'})
}
const spans=[[237,973],[1689,2030],[2737,3067]]
test('同一稿 · 老链接、复选、改选、各步骤和格式切换没有预设回填',()=>{
  const from=readDemo('?step=export&mode=pdf&anonymous=0#tour-451-cut-61')
  assert.deepEqual(from,{step:'export',mode:'pdf',anonymous:false,code:61,bits:6,separator:'line'})
  assert.equal(readDemo('#cut-20').step,'excerpt')
  assert.equal(readDemo('#redact').step,'redact')
  assert.equal(readDemo('#cut-62junk').code,70)
  let s=readDemo()
  for(const change of [['step','redact'],['anonymous',false],['step','excerpt'],['toggle',0],
    ['separator','line'],['step','export'],['mode','slices'],['step','stitch'],['step','export'],['mode','pdf']]){
    s=editDemo(s,...change)
    assert.deepEqual(readDemo(s),s)
  }
  assert.deepEqual(s,from)
  s=editDemo(s,'toggle',2)
  assert.equal(s.code,21)
  assert.deepEqual(editDemo(s,'toggle',1),s,'the last topic cannot be silently deleted')
  assert.equal(editDemo(s,'toggle',0).code,31)
  assert.equal(from.code,61)
})
test('同一稿 · 126 种组合：所选正文、合并间距、匿名、缝隙、页数、标题和真实尺寸',()=>{
  const source=fixture()
  const original=structuredClone(source)
  let seen=0
  for(let bits=1;bits<=7;bits++)for(let sep=0;sep<3;sep++)
    for(const mode of demoModes)for(const anonymous of [true,false]){
      const d=composeDemo(source,{mode,anonymous,code:bits*10+sep,step:'export'})
      const selected=(_,i)=>bits&(1<<i)
      const topic=demoCuts.filter(selected),retained=spans.filter(selected)
      const n=topic.length,rows=retained.reduce((s,[a,b])=>s+b-a,0)
      const height=rows+(n-1)*[44,14,29][sep]
      assert.deepEqual(d.topics,topic)
      assert.equal(d.width,780)
      assert.equal(d.height,height)
      assert.equal(d.masks.length,anonymous?32:0)
      assert.equal(d.snap.masks.length,anonymous?retained.reduce((s,[a,b])=>s+d.masks.filter(m=>m.y>=a&&m.y+m.h<=b).length,0):0)
      assert.deepEqual(d.snap.excerptInfo.spans.map(s=>[s.start,s.end]),retained)
      assert.equal(d.snap.excerptInfo.gaps.length,n-1)
      const allRows=d.pages.reduce((s,p)=>s+p.to-p.from,0)
      assert.equal(allRows,mode==='slices'?rows:height)
      assert.equal(d.pages.length,mode==='slices'?n:mode==='long'||height<=1131?1:2)
      for(const [i,p] of d.pages.entries()){
        if(mode==='slices'){
          assert.deepEqual([p.width,p.height,p.sourceWidth,p.index,p.count],[870,1160,780,i,n])
          const {y,h}=d.snap.excerptInfo.spans[i]
          assert.deepEqual([p.from,p.to],[y,y+h])
          for(const name of demoCuts)assert.equal(p.design.subtitle.includes(name),topic.includes(name))
        }else{
          assert.equal(p.from,i?d.pages[i-1].to:0)
          const r=demoPaper(d,p)
          assert.ok(r.y+p.height<=r.height&&r.x+p.width<=r.width)
          if(mode==='pdf'){
            assert.ok(Math.abs(r.width/r.height-.707)<.002)
            assert.ok(i===0||d.snap.excerptInfo.spans.some(s=>s.y===p.from))
          }
        }
      }
      assert.equal(d.name.includes('未匿名'),!anonymous)
      seen++
    }
  assert.deepEqual(source,original)
  assert.equal(seen,126)
})
test('连续成片 · 天气与合照只读取对应源行，4px 实线属于输出，裁掉的像素从不送入拼接画笔',()=>{
  const source=fixture()
  const d=composeDemo(source,{code:61,anonymous:false})
  const offsets=[0,924,1876],calls=[],rules=[]
  // Record exact read intervals, not just the page planner's declared cuts.
  const ctx={
    beginPath(){},rect(){},clip(){},save(){},restore(){},translate(){},
    drawImage(frame,x,y,w,h){calls.push([offsets[frame.i]+y,h])},
    fillRect(x,y,w,h){if(this.fillStyle==='#444b57')rules.push([x,y,w,h])}
  }
  d.snap.paint(ctx)
  assert.deepEqual(calls,[[1689,341],[2737,330]])
  assert.deepEqual(rules,[[17,346,746,4]])
  calls.length=0;rules.length=0
  d.snap.paint(ctx,{x:0,y:342,w:780,h:12})
  assert.deepEqual(calls,[])
  assert.deepEqual(rules,[[17,346,746,4]])
  const single=composeDemo(source,{code:21,anonymous:false})
  calls.length=0;rules.length=0;single.snap.paint(ctx)
  assert.deepEqual(calls,[[1689,341]])
  assert.deepEqual(rules,[])
})
test('导出取消与素材边界 · 停止编码不给旧文件，错误素材不使用预置遮挡',async()=>{
  const source=fixture(),c=new AbortController()
  c.abort()
  await assert.rejects(encodeDemo(composeDemo(source,{code:61}),{signal:c.signal}),{name:'AbortError'})
  assert.throws(()=>composeDemo({...source,sample:'other'},{}),/示例/)
  assert.throws(()=>composeDemo({...source,seams:[]},{}),/示例/)
})
