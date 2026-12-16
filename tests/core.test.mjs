import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeLayout,normalizeRect,normalizeSeams,createHistory,documentState,rebuild,remapMasks,paintScene,paintMask,sourcePreviewKey,overlapsExisting} from '../product/client/core.js'

const frames=['a','b','c'].map(id=>({id,width:420,height:900,canvas:{id}}))
const pair={cutBefore:250,cutAfter:150,status:'auto',confidence:.96,match:{d:500,top:60,bottom:75,lo:60,hi:325}}
const seams=[pair,{...pair}]
const direct={cutBefore:0,cutAfter:0,status:'manual'}
const mask=(id,y,h=44)=>({id,x:22,y,w:43,h,color:'#1b1c1d',source:'manual'})
const start=(masks=[mask('x',621,60)])=>documentState({frames,seams,masks})
const shape=masks=>masks.map(m=>[m.y,m.h])

test('normalization gives integer outward coverage even for reversed or fractional drags',()=>{
  const bounds={width:120,height:140}
  assert.deepEqual(normalizeRect({x:31.25,y:15.1,w:-30.45,h:-33},bounds),{x:0,y:0,w:32,h:16})
  assert.equal(normalizeRect({x:NaN,y:8,w:2,h:3},bounds),null)
  assert.equal(normalizeRect({x:120,y:9,w:8,h:10},bounds),null)
})
test('a one-pixel uncovered strip never counts as complete',()=>{
  const r={x:20,y:30,w:100,h:60}
  assert.equal(overlapsExisting(r,[{...r,x:21}]),false)
  assert.equal(overlapsExisting(r,[{...r,h:59}]),false)
  assert.equal(overlapsExisting(r,[{x:18,y:27,w:120,h:64}]),true)
})
test('ambiguous and colliding seams retain every source frame',()=>{
  const bad=normalizeSeams(frames,[pair,{...pair,cutBefore:800}])
  assert.equal(bad[1].status,'review')
  assert.equal(bad[1].cutBefore,0)
  const l=makeLayout(frames,bad)
  assert.equal(l.height,2300);assert.equal(l.segments[1].h,750)
  assert.equal(l.seams[1].warning,true)
})
test('non-overlapping sources containing similar areas are never implicitly linked',()=>{
  const l=makeLayout(frames,[direct,direct])
  const result=remapMasks([mask('p',760)],l,makeLayout([...frames].reverse(),[direct,direct]))
  assert.deepEqual(shape(result.masks),[[2560,44]])
})
test('aligned seam slide keeps the same displayed rectangle even across both sources',()=>{
  const old=start()
  const shifted=[{...pair,status:'manual',cutBefore:340,cutAfter:60},pair]
  const {next,clipped}=rebuild(old,frames,shifted)
  assert.equal(clipped,0);assert.deepEqual(next.masks,old.masks)
  assert.equal(next.layout.height,old.layout.height)
})
test('exposing extra source rows applies the cover to BOTH copies, then reunites it',()=>{
  const old=start()
  const separate=rebuild(old,frames,[direct,pair])
  assert.deepEqual(shape(separate.next.masks),[[621,60],[1021,60]])
  assert.equal(separate.extra,1)
  assert.equal(separate.next.masks[0].id,'x')
  assert.notEqual(separate.next.masks[1].id,'x')
  const back=rebuild(separate.next,frames,seams)
  assert.deepEqual(back.next.masks,old.masks)
})
test('crop, partial trim, reset and reorder cannot erase covered areas',()=>{
  const orig=start([mask('a',200),mask('b',640),mask('c',1840)])
  const partial=rebuild(orig,frames,seams,{top:230,bottom:38}).next
  assert.deepEqual(shape(partial.masks),[[0,14],[410,44],[1610,22]])
  const hidden=rebuild(partial,frames,seams,{top:340,bottom:160}).next
  assert.deepEqual(shape(hidden.masks),[[300,44]])
  const reset=rebuild(hidden,frames,seams,{top:0,bottom:0}).next
  assert.equal(reset.masks.length,3)
  assert.deepEqual([...shape(reset.masks)].sort((a,b)=>a[0]-b[0]),shape(orig.masks))
  const swapped=rebuild(reset,[frames[1],frames[0],frames[2]],[direct,direct]).next
  assert.deepEqual(shape(swapped.masks).sort((a,b)=>a[0]-b[0]),[[140,44],[1100,44],[1540,44],[2640,44]])
})
test('explicit mask edit and deletion invalidate old anchors',()=>{
  const orig=start()
  const edited=rebuild(orig,frames,seams,{top:100,bottom:0}).next
  const moved={...edited,masks:edited.masks.map(m=>({...m,x:117,y:80}))}
  const reset=rebuild(moved,frames,seams,{top:0,bottom:0}).next
  assert.deepEqual(shape(reset.masks),[[180,60]])
  assert.equal(reset.masks[0].x,117)
  const cleared=rebuild({...edited,masks:[]},frames,seams,{top:0,bottom:0}).next
  assert.equal(cleared.masks.length,0)
})
test('deleted original frame can be covered by a known surviving duplicate',()=>{
  const orig=start([mask('x',586)])
  const next=rebuild(orig,frames.slice(1),[pair]).next
  assert.deepEqual(shape(next.masks),[[86,44]])
  assert.equal(next.coverage[0].anchors.some(a=>a.id==='a'),false)
})
test('crop only final-visible pixel is clamped for single / multiple source',()=>{
  const one=documentState({frames:frames.slice(0,1),seams:[],trim:{top:845,bottom:900}})
  assert.equal(one.layout.height,1)
  const multi=documentState({frames,seams,trim:{top:1600,bottom:1000}})
  assert.equal(multi.layout.segments[0].h,1)
  assert.equal(multi.layout.segments.at(-1).h,1)
})
test('renderer uses source rows only, always paints mask after pictures, no 1:1 resample',()=>{
  const doc=start(),calls=[]
  const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},getTransform(){return {a:1,b:0,c:0,d:1,e:0,f:-620}},
    drawImage(canvas,...p){calls.push([canvas.id,...p])},fillRect(...p){calls.push([this.fillStyle,...p])}}
  paintScene(ctx,doc.layout,doc.masks,{x:0,y:620,w:420,h:100})
  assert.equal(ctx.imageSmoothingEnabled,false)
  assert.deepEqual(calls,[
    ['#fff',0,620,420,100],
    ['a',0,620,420,30,0,620,420,30],['b',0,150,420,70,0,650,420,70],
    ['#1b1c1d',22,621,43,60]
  ])
  paintMask(ctx,{x:11.2,y:30.8,w:3,h:4,color:'rgba(0,0,0,0)'})
  assert.deepEqual(calls.at(-1),['#1b1c1d',11,30,4,5])
})
test('history reuses original sources, truncates redo branches, clears references',()=>{
  const initial=start(),history=createHistory(initial,3)
  const variants=[1,2,3,4].map(top=>rebuild(initial,frames,seams,{top,bottom:0}).next)
  for(const s of variants)history.push(s)
  for(let i=0;i<3;i++)history.undo()
  assert.equal(history.value,variants[0]);assert.equal(history.canUndo,false)
  assert.equal(history.redo(),variants[1])
  history.push(initial);assert.equal(history.canRedo,false)
  assert.equal(history.value.frames[0],variants[2].frames[0])
  history.reset(null);assert.equal(history.value,null);assert.equal(history.canUndo,false)
})
test('randomized masks stay source-anchored through arbitrary shifts and reorders',()=>{
  let seed=0x571fb
  const random=max=>{ seed=(1664525*seed + 1013904223)>>>0; return seed%max }
  for(let pass=0;pass<80;pass++){
    const orig=start(Array.from({length:12},(_,n)=>mask('M'+n,random(1800),8+random(75))))
    const shuffled=[frames[2],frames[0],frames[1]]
    const interim=rebuild(orig,shuffled,[direct,direct],{top:random(800),bottom:random(800)}).next
    const restored=rebuild(interim,frames,seams,{top:0,bottom:0}).next
    const order=masks=>[...masks].sort((a,b)=>a.id.localeCompare(b.id))
    assert.deepEqual(order(restored.masks),order(orig.masks))
  }
})

test('changing colour only retains the cropped-out source pixels on reset',()=>{
  const frame={id:'aa',width:376,height:1030}
  const old=documentState({frames:[frame],masks:[{...mask('p',100,110),x:48,w:230}]})
  const crop=rebuild(old,[frame],[],{top:150,bottom:0}).next
  const recolor={...crop,masks:crop.masks.map(m=>({...m,color:'#ffffff'}))}
  const reset=rebuild(recolor,[frame],[],{top:0,bottom:0}).next
  assert.deepEqual(reset.masks,[{...old.masks[0],color:'#ffffff'}])
})
test('recolouring one revealed duplicate preserves independent coverage and colour',()=>{
  const split=rebuild(start(),frames,[direct,pair]).next
  const modified={...split,masks:split.masks.map((m,i)=>i?{...m,color:'#ffffff'}:m)}
  const crop=rebuild(modified,frames,[direct,pair],{top:30,bottom:0}).next
  assert.deepEqual(shape(crop.masks),[[591,60],[991,60]])
  assert.deepEqual(crop.masks.map(m=>m.color),['#1b1c1d','#ffffff'])
  const restored=rebuild(crop,frames,[direct,pair],{top:0,bottom:0}).next
  assert.deepEqual(shape(restored.masks),shape(split.masks))
})

test('source cards invalidate on any visible layer or crop change, not on irrelevant gestures',()=>{
  const seg=makeLayout(frames,seams).segments[1]
  const a=mask('a',seg.y-8), b={...mask('b',seg.y+33),alias:'B'}
  const ref=sourcePreviewKey(seg,[a,b])
  assert.equal(sourcePreviewKey(seg,[a,b,mask('other',seg.y+seg.h)]),ref)
  assert.equal(sourcePreviewKey({...seg,y:seg.y-44},[a,b].map(m=>({...m,y:m.y-44}))),ref)
  for(const edits of [[b,a],[{...a,y:a.y+1},b],[{...a,x:47},b],[a,{...b,color:'#fff'}],[a,{...b,alias:'C'}],[b],[]])
    assert.notEqual(sourcePreviewKey(seg,edits),ref)
  for(const change of [{top:seg.top+1},{h:seg.h-1},{frame:frames[0]}])
    assert.notEqual(sourcePreviewKey({...seg,...change},[a,b]),ref)
})
