import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeExcerpt,createExcerptSnapshot} from '../product/client/excerpt.js';
import {excerptPlan,inverseIntervals,mergeIntervals,EXCERPT_LIMIT} from '../product/client/excerpt-plan.js';
import {paragraphAt,snapBoundary,analyzeRows,bestWhitespace,actorSelections,fixedRanges} from '../product/client/excerpt-analyze.js';
import {dragInterval,newParagraph,editHistory,subtractRanges,replaceInterval,addInterval} from '../product/client/excerpt-model.js';
import {sourceMaskMap} from '../product/client/seams.js';
import {makeLayout} from '../product/client/core.js';
import {random} from './stitch-fixtures.mjs';

const layout={width:400,height:1000,seams:[{index:0,y:149,warning:true},{index:1,y:201,warning:false},{index:2,y:327,warning:true}]};
const c=(ranges,mode='omit',separator='dots')=>({mode,separator,ranges,sourceWidth:400,sourceHeight:1000});
const r=(start,end)=>({start,end});
const paint=()=>{throw Error('A pure geometry operation cannot read source pixels')};
const initial={...c([]),selected:-1};
const profile={width:400,height:1000,gaps:[]};

test('Excerpt: saved malformed or stale source geometry cannot silently expose a complete image',()=>{
  const good=c([r(10,20)]);
  for(const change of [{sourceHeight:999},{sourceWidth:401},{mode:'new'},{separator:'raw'},
      {ranges:null},{ranges:[]},{ranges:[{}]},{ranges:[null]},{ranges:[r(-1,3)]},
      {ranges:[r(0,1001)]},{ranges:[r(9,9)]},{ranges:[r(10.5,60)]},{ranges:[r('2',5)]},
      {ranges:[r(NaN,99)]},{ranges:[r(0,Infinity)]},{ranges:[r(0,500),r(400,1000)]},
      {ranges:Array.from({length:EXCERPT_LIMIT+1},(_,i)=>r(i*3,i*3+1))}]){
    assert.throws(()=>createExcerptSnapshot({layout,paint,excerpt:{...good,...change}}),RangeError);
  }
  const snapshot={layout,paint};
  assert.equal(createExcerptSnapshot(snapshot),snapshot);
  assert.equal(normalizeExcerpt(undefined,layout),null);
  assert.equal(normalizeExcerpt(c([r(0,1000)],'keep'),layout),null);
  assert.throws(()=>createExcerptSnapshot({...snapshot,paint:null,excerpt:good}),RangeError);
  const once=createExcerptSnapshot({...snapshot,excerpt:good});
  assert.throws(()=>createExcerptSnapshot(once),RangeError);
});

test('Excerpt: canonicalizes ranges without editing inputs; omit and inverse keep produce identical spans',()=>{
  const first=Object.freeze(r(100,150)),last=Object.freeze({...r(180,220),text:'not persisted'});
  const values=Object.freeze([last,first,r(150,181),r(790,881)]);
  const e=normalizeExcerpt({...c(values),unknown:true},layout);
  assert.deepEqual(e,c([r(100,220),r(790,881)]));
  assert.equal(values.length,4);
  const plan=excerptPlan(e,layout);
  const kept=excerptPlan(c(inverseIntervals(e.ranges,1000),'keep'),layout);
  assert.deepEqual(plan.gaps,kept.gaps);
  assert.deepEqual(plan.spans,kept.spans);
  assert.equal(plan.height,1000-120-91+23*2);
  assert.equal(plan.seams.length,1);
  assert.deepEqual(plan.seams[0],{index:2,warning:true,y:230});
});

test('Excerpt: masks, roles, original ids and annotation bounds are clipped in output coordinates',()=>{
  const mask={id:'m',x:6,y:70,w:60,h:260,alias:'B',role:'B:3:0:1:',kind:'avatar',color:'#15685e'};
  const mark={x:20,y:190,w:32,h:90,id:'note'};
  const snap={layout,paint,masks:[mask,{...mask,id:'hidden',y:170,h:2}],
    markRects:[mark],excerpt:c([r(100,200),r(300,320)],'omit','line')};
  const out=createExcerptSnapshot(snap);
  assert.deepEqual(out.masks,[{...mask,y:70,h:30},{...mask,y:107,h:100},{...mask,y:214,h:10}]);
  assert.deepEqual(out.markRects,[{...mark,y:107,h:80}]);
  assert.equal(out.toSource(107),200);
  assert.equal(out.toOutput(303),206);
  assert.equal(out.toSource(101),99);
  assert.equal(out.toSource(106),200);
  assert.equal(snap.masks.length,2);
  assert.equal(mask.h,260);
});

test('Excerpt: no leading/trailing separator and no seam warning for an omitted join',()=>{
  const plan=excerptPlan(c([r(155,190)],'keep'),layout);
  assert.equal(plan.height,35);assert.equal(plan.gaps.length,0);
  assert.deepEqual(plan.seams,[]);
  assert.equal(plan.toSource(-1),155);
  assert.equal(plan.toSource(99),189);
  assert.equal(plan.toOutput(899),34);
  assert.equal(plan.toOutput(13),0);
});

test('Excerpt: random visibility oracle matches every source row and every projected rectangle',()=>{
  const rng=random(512408);
  for(let i=0;i<500;i++){
    const H=5+Math.floor(rng()*560),W=10+Math.floor(rng()*2100);
    const mode=rng()>.5?'keep':'omit';
    const ranges=Array.from({length:1+Math.floor(rng()*12)},()=>{
      const y=Math.floor(rng()*(H-1));
      return r(y,Math.min(H-1,y+1+Math.floor(rng()*H*.12)));
    });
    const e={mode,ranges,sourceHeight:H,sourceWidth:W,separator:['line','dots','fold'][i%3]};
    const plan=excerptPlan(e,{width:W,height:H});
    assert.ok(plan.height<=H&&plan.height>=1);
    const expected=[];
    for(let j=0;j<H;j++){
      const inside=ranges.some(q=>j>=q.start&&j<q.end);
      if(inside===(mode==='keep'))expected.push(j);
    }
    const actual=[],outRows=new Set();
    for(const s of plan.spans)for(let j=0;j<s.h;j++){
      const out=s.y+j;
      actual.push(s.start+j);outRows.add(out);
      assert.equal(plan.toSource(out),s.start+j);
      assert.equal(plan.toOutput(s.start+j),out);
    }
    assert.deepEqual(actual,expected);
    for(const g of plan.gaps){
      assert.ok(g.end>g.start&&g.h>0);
      for(let j=g.y;j<g.y+g.h;j++)assert.ok(!outRows.has(j));
    }
    assert.equal(expected.length+plan.gaps.reduce((n,g)=>n+g.h,0),plan.height);
    const clip={x:1,y:Math.floor(H*.1),h:Math.floor(.71*H),w:Math.min(W,7)};
    const pieces=plan.projectRects([clip]);
    const found=pieces.flatMap(m=>Array.from({length:m.h},(_,j)=>plan.toSource(m.y+j)));
    assert.deepEqual(found,expected.filter(y=>y>=clip.y&&y<clip.y+clip.h));
  }
});

test('Excerpt: keep-mode trim never reveals a previously omitted source pixel',()=>{
  const before={...c([r(70,230),r(530,810)],'keep'),selected:0};
  const after=subtractRanges(before,[r(0,130),r(500,602),r(620,651),r(800,999)]);
  assert.deepEqual(after.ranges,[r(130,230),r(602,620),r(651,800)]);
  assert.throws(()=>subtractRanges(before,[r(0,1000)]),RangeError);
  assert.deepEqual(mergeIntervals(after.ranges),after.ranges);
});

test('Excerpt: drag handles, snapping, moving and cancellation retain neighbouring selections',()=>{
  const before={...c([r(80,135),r(150,290),r(420,440)]),selected:1};
  const p={...profile,gaps:[{start:165,end:185,mid:175}]};
  const drag={index:1,before,start:150,edge:'start'};
  assert.deepEqual(dragInterval(drag,170,p,10).ranges[1],r(175,290));
  assert.deepEqual(dragInterval({...drag,alt:true},170,p,10).ranges[1],r(170,290));
  assert.deepEqual(dragInterval(drag,1,p,0).ranges[1],r(136,290));
  assert.deepEqual(dragInterval({...drag,edge:'end'},990,p,0).ranges[1],r(150,419));
  assert.deepEqual(dragInterval({...drag,edge:null},910,p,0).ranges[1],r(279,419));
  assert.deepEqual(dragInterval({...drag,edge:null},0,p,0).ranges[1],r(136,276));
  assert.deepEqual(dragInterval({...drag,index:-1,start:344},310,p,0).ranges[2],r(310,344));
  assert.deepEqual(before.ranges[1],r(150,290));
  assert.throws(()=>replaceInterval(before,1,r(150,490)),RangeError);
  assert.throws(()=>addInterval(before,r(0,1000)),RangeError);
});

test('Excerpt: smart add, 100-step local history, redo invalidation and style-only edits',()=>{
  const h=editHistory(initial);
  const a=h.apply(newParagraph(h.value,profile,260)),b=h.apply(newParagraph(a,profile,260));
  assert.equal(a.ranges.length,1);assert.equal(b.ranges.length,2);
  h.apply({...b,selected:0});
  assert.equal(h.undo(),a);
  assert.deepEqual(h.redo().ranges,b.ranges);
  const changed=h.apply({...h.value,separator:'fold'});
  assert.equal(h.undo().separator,'dots');assert.equal(h.redo(),changed);
  h.undo();h.apply({...h.value,mode:'keep'});assert.ok(!h.canRedo);
  for(let i=1;i<=125;i++)h.apply({...initial,ranges:[r(i,i+62)]});
  let n=0;while(h.canUndo){h.undo();n++}assert.equal(n,100);
});

test('Excerpt: find gaps in light and dark images, preserve narrow glyphs and avoid transparent rows',()=>{
  for(const color of [232,16]){
    const w=250,h=164,data=new Uint8ClampedArray(w*h*4).fill(color);
    for(let p=3;p<data.length;p+=4)data[p]=255;
    for(const y of [0,44,88,139])data[(y*w+1)*4]=255-color;
    data[(106*w+8)*4+3]=40;
    const info=analyzeRows(w,h,data);
    assert.ok(info.gaps.length>=4);
    for(const q of info.whitespace)for(const protectedY of [0,44,88,106,139]){
      assert.ok(!(q.start<=protectedY&&protectedY<q.end));
    }
    assert.equal(bestWhitespace(info,2).length,2);
    assert.equal(snapBoundary(info,22,8),22);
    assert.equal(snapBoundary(info,26,8),22);
    const box=paragraphAt(info,44);
    assert.ok(box.start<44&&box.end>44);
    assert.equal(snapBoundary(info,3,8),0);
  }
});

test('Seam editor: preserve cast role and nickname type on both copies of an overlapping row',()=>{
  const frames=[{id:'A',width:400,height:600},{id:'B',width:400,height:600}];
  const geometry=makeLayout(frames,[{status:'auto',cutBefore:96,cutAfter:108,match:{d:396,top:52,bottom:40,lo:55,hi:135}}]);
  const first={x:12,y:460,w:45,h:35,color:'#15685e',role:'C:3:0:1:',kind:'name'};
  const rows=sourceMaskMap([{...first,id:'m'}],geometry);
  assert.deepEqual(rows.get('A'),[first]);
  assert.deepEqual(rows.get('B'),[{...first,y:64}]);
});

test('Excerpt: an edge tap keeps the entire illustration; article blocks include title and repeated lines',()=>{
  const gaps=[[162,25],[199,46],[617,51],[688,34],[769,24],[837,50],[911,45],[961,50],[1061,35],
    [1124,25],[1182,25],[1240,25],[1310,49],[1380,25],[1479,106],[1607,35],[1670,25]]
    .map(([mid,len])=>({mid,start:mid-Math.floor(len/2),end:mid+Math.ceil(len/2)}));
  const article={width:780,height:3936,gaps};
  for(const y of [222,265,370,543,592])assert.deepEqual(paragraphAt(article,y),r(199,617));
  for(const y of [1000,1098,1228,1395])assert.deepEqual(paragraphAt(article,y),r(961,1479));
});

test('Excerpt: role collection joins adjacent rows but not another speaker or a name-only rectangle',()=>{
  const p={width:400,height:800,gaps:[88,192,319,445,567].map(mid=>({mid,start:mid-15,end:mid+15,clean:26}))};
  const mask=(alias,y,extras={})=>({id:alias+y,alias,x:12,y,w:50,h:50,kind:'avatar',...extras});
  const groups=actorSelections(p,[mask('A',100),mask('A',210),mask('B',340),mask('A',454),mask('C',216,{kind:'name'})]);
  assert.deepEqual(groups.map(g=>[g.id,g.count,g.skipped,g.ranges]),[
    ['A',3,0,[r(88,319),r(445,567)]],['B',1,0,[r(319,445)]]]);
  const conflict=actorSelections(p,[mask('B',100),mask('A',110)]);
  assert.ok(conflict.every(g=>g.skipped===1&&!g.ranges.length));
  const none=actorSelections({...p,gaps:[]},[mask('A',100),mask('B',344)]);
  assert.ok(none.every(g=>g.skipped===1&&!g.ranges.length));
});

test('Excerpt: wallpaper-assisted breaks cannot become automatic whitespace cuts',()=>{
  const w=180,h=360,src=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=4*(y*w+x);const value=140+(x+y)%87;
    src[k]=src[k+1]=src[k+2]=value;src[k+3]=255;
  }
  const p=analyzeRows(w,h,src);
  assert.equal(p.whitespace.length,0);assert.equal(p.gaps.length,0);
  assert.ok(p.quiet.length);
  const tags=[{alias:'A',y:40,h:19},{alias:'B',y:95,h:19}];
  const groups=actorSelections(p,tags);
  assert.equal(groups.length,2);assert.ok(groups[0].ranges[0].end<=tags[1].y);
  assert.equal(bestWhitespace(p,48).length,0);
});

test('Excerpt: cropping sticky bars again respects the visible layout and cannot add source rows',()=>{
  const layout={height:3000,segments:[{top:32},{bottom:48}],links:[{top:200,bottom:160}]};
  assert.deepEqual(fixedRanges(layout),[r(0,168),r(2888,3000)]);
  assert.deepEqual(fixedRanges({...layout,segments:[{top:240},{bottom:208}]}),[]);
  assert.deepEqual(fixedRanges({height:500,segments:[{top:0,bottom:0}]}),[]);
});

test('Excerpt: a drifting fixed-band estimate yields to actual whitespace and confirmed avatars',()=>{
  const l={width:400,height:1716,segments:[{top:0},{bottom:0}],links:[{top:155,bottom:80}]};
  const p={gaps:[{start:75,end:115,mid:95},{start:1636,end:1664,mid:1650}]};
  const mask={kind:'avatar',alias:'A',y:115,h:48};
  const bars=fixedRanges(l,p,[mask]);
  assert.ok(bars[0].end<=mask.y-5&&bars[0].end>=75);
  assert.equal(bars[1].start,1636);
  assert.deepEqual(fixedRanges(l,{gaps:[]},[mask]),[]);
  assert.equal(fixedRanges({...l,links:[{top:155,bottom:0}]},p)[0].end,95);
});

test('Excerpt: a sticker crossing the boundary between adjacent messages does not hide both actors',()=>{
  const p={width:780,height:800,gaps:[13,156,637,776].map(mid=>({mid,start:mid-10,end:mid+10,clean:18}))};
  const r0=(alias,y)=>({alias,kind:'avatar',y,h:88});
  const anchors=[r0('A',26),r0('B',184),r0('B',304),r0('C',652)];
  const b=actorSelections(p,anchors).find(g=>g.id==='B');
  assert.equal(b.count,2);assert.equal(b.skipped,0);assert.deepEqual(b.ranges,[r(156,637)]);
  const apart=actorSelections(p,[anchors[0],anchors[1],r0('D',304),anchors[3]]);
  assert.ok(apart.filter(g=>g.id==='B'||g.id==='D').every(g=>!g.ranges.length));
});
