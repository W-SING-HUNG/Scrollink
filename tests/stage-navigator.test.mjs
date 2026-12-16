import {test} from 'node:test';
import assert from 'node:assert/strict';
import {navigationMap,nearestEntry,navigateKey,rowNumber} from '../product/client/stage-atlas.js';
import {readingPage,autoDistance} from '../product/client/focus-view.js';
import {designPage} from '../product/client/design.js';
import {createExcerptSnapshot} from '../product/client/excerpt-plan.js';
import {arrangeMarks} from '../product/client/annotation-presets.js';
import {sanitizeMarks} from '../product/client/marks.js';

const layout={width:780,height:3252,segments:[{y:0,h:958,frame:{name:'PRIVATE-1',canvas:'PRIVATE-2'}},
  {y:958,h:1014},{y:1972,h:1280}],seams:[{y:958,index:0,warning:true},{y:1972,index:1}]};
const mask=(id,x,y,w=48,h=60)=>({id,x,y,w,h,color:'#1b1c1d',role:'PRIVATE-role'});
const marks=[{...mask('a',233,1705),kind:'text',text:'PRIVATE-caption',style:'paper',weight:3,unit:3},
  {...mask('b',75,47),kind:'step',n:4,unit:5,weight:2},
  {...mask('c',67,2750),kind:'arrow',points:[0,1000,200,560],unit:2,weight:2},
  {...mask('d',300,1435),kind:'pen',points:[900,70,27,96],unit:2,weight:2}].map(({role,...m})=>m);
const masks=[mask('m1',321,1970),mask('m2',86,11),mask('m3',55,2690)];
const excerpt={sourceWidth:780,sourceHeight:3252,ranges:[{start:10,end:537},{start:2460,end:3222}],mode:'keep',separator:'fold'};
const doc={layout,marks,markRects:marks,masks,excerpt,paint(){}};

test('atlas is geometry only: never keep the private frame, role, path or caption',()=>{
  const map=navigationMap({layout,marks,masks});
  assert.deepEqual(map.groups.map(g=>g.key),['frames','seams','masks','marks']);
  assert.deepEqual(map.groups[3].rows.map(m=>m.id),['b','d','a','c']);
  assert.equal(map.groups[3].rows[0].label,'编号 4');
  assert.equal(map.groups[1].rows[0].warning,true);
  assert.doesNotMatch(JSON.stringify(map),/PRIVATE|points|canvas|#1b1c1d/);
  assert.throws(()=>navigationMap({layout:{width:0,height:1}}));
  assert.equal(navigationMap({layout:{width:1,height:1}}).groups[0].rows[0].row,0);
});

test('atlas covers endpoints; nearest range honors touching half-open intervals and slider keys',()=>{
  const rows=navigationMap({layout}).groups[0].rows;
  for(let i=0;i<layout.height;i++)
    assert.equal(nearestEntry(rows,i),i<958?0:i<1972?1:2);
  assert.equal(nearestEntry([],0),-1);
  for(const [key,val] of Object.entries({Home:0,End:3251,ArrowUp:68,ArrowDown:134,ArrowLeft:68,ArrowRight:134,PageUp:0,PageDown:746}))
    assert.equal(navigateKey(101,key,3252,759),val);
  assert.equal(navigateKey(0,'End',1,1),0);
  assert.equal(navigateKey(0,'toString',1,1),null);
});

test('reader refuses incomplete excerpts and cancelled or stale snapshots without ever painting',()=>{
  let draws=0;
  for(const invalid of [null,{},doc,{...doc,excerptReset:true},{...doc,excerptInfo:{spans:[]}}])
    assert.throws(()=>readingPage(invalid && {...invalid,paint(){draws++}}));
  assert.equal(draws,0);
});

test('project → excerpt → design → reader map → edit row round-trip at every retained row',()=>{
  for(const theme of [null,'soda','press','night','aurora','bloom','paper']) {
    const design=theme?{theme,title:'Short title',subtitle:'Subtitle',cover:{kind:'focus'}}:null;
    const snapshot=createExcerptSnapshot({...doc,design});
    const page=designPage({...snapshot.layout,design});
    const scene=readingPage(snapshot);
    assert.deepEqual(scene.layout,{width:page.width,height:page.height});
    assert.deepEqual(scene.map.groups.map(g=>g.key),['frames','masks','marks']);
    assert.deepEqual(scene.map.groups.map(g=>g.rows.length),[2,2,2]);
    assert.equal(scene.map.groups[1].rows[0].x,86+page.x);
    assert.equal(scene.map.groups[2].rows[0].y,37+page.y);
    assert.doesNotMatch(JSON.stringify(scene.map),/PRIVATE|points|"id"|canvas/);
    assert.equal(scene.toSource(0),10);
    assert.equal(scene.toSource(page.height),3221);
    for(const r of excerpt.ranges)
      for(let i=r.start;i<r.end;i++) assert.equal(scene.toSource(scene.fromSource(i)),i);
    for(let y=0;y<page.height;y++) {
      const back=scene.toSource(y);
      assert.ok(excerpt.ranges.some(r=>r.start<=back&&r.end>back));
    }
  }
});

test('automatic reading applies speed to elapsed time without skipping background minutes',()=>{
  assert.equal(autoDistance(-10,1),0);
  assert.equal(autoDistance(50,2),4.8);
  assert.ok(autoDistance(500000,2)<=8.1);
  assert.ok(autoDistance(60,.65)<autoDistance(60,1));
});

test('batch preserves IDs, Z order, local path points, dimensions and unrelated layers',()=>{
  const ids=new Set(['a','c','d']);
  const before=JSON.stringify(marks);
  const result=arrangeMarks(marks,ids,{align:'left',space:'y',color:'#abcdef'});
  assert.equal(result.error,'');
  assert.equal(result.changed,3);
  assert.equal(result.marks[1],marks[1]);
  assert.deepEqual(result.marks.map(m=>m.id),['a','b','c','d']);
  assert.equal(result.marks[2].points,marks[2].points);
  assert.equal(result.marks[3].points,marks[3].points);
  const after=result.marks.filter(m=>ids.has(m.id)).sort((a,b)=>a.y-b.y);
  assert.ok(after.every(m=>m.color==='#abcdef'&&m.x===67));
  assert.equal(after[0].y,1435);
  assert.equal(after.at(-1).y,2750);
  assert.ok(Math.abs(after[1].y-after[0].y-after[2].y+after[1].y)<=1);
  assert.equal(JSON.stringify(marks),before);
  assert.deepEqual(sanitizeMarks(result.marks,layout),result.marks);
});

test('batch rejects undersized, invalid or conflicting requests and flags new overlap',()=>{
  const ids=new Set(['a','b','c','d']);
  for(const [keys,r] of [[['a'],{}],[['a','b'],{space:'x'}],[ids,{align:'top',space:'y'}],
    [ids,{align:'__proto__'}],[ids,{space:'other'}],[ids,{color:'url(red)'}]]) {
    const result=arrangeMarks(marks,new Set(keys),r);
    assert.ok(result.error);assert.equal(result.marks,marks);
  }
  assert.ok(arrangeMarks(marks,ids,{align:'middle'}).overlap);
  assert.equal(arrangeMarks(marks,ids,{}).marks,marks);
  const cramped=marks.map(m=>({...m,x:0}));
  assert.ok(arrangeMarks(cramped,ids,{space:'x'}).error);
});

test('batch stress: 256 mixed sizes over 1,000 arrangements, within bounds and integer gaps',()=>{
  let seed=195181;
  const random=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n;};
  const doc={width:4096,height:393216};
  for(let pass=0;pass<1000;pass++) {
    const n=pass===0?256:3+random(48);
    const input=Array.from({length:n},(_,i)=>({id:'id'+i,x:random(4055),y:random(392987),
      w:random(40)+1,h:random(223)+1,kind:'ring',color:'#1b1c1d'}));
    const ids=new Set(input.map(m=>m.id));
    const align=['left','center','right','top','middle','bottom'][random(6)];
    const space=['left','center','right'].includes(align)?'y':'x';
    const result=arrangeMarks(input,ids,{align,space});
    if (result.error) {assert.equal(input,result.marks);continue;}
    assert.equal(sanitizeMarks(result.marks,doc).length,n);
    const s=space==='x'?'w':'h';
    const sorted=result.marks.slice().sort((a,b)=>a[space]-b[space]);
    const gaps=sorted.slice(1).map((m,i)=>m[space]-sorted[i][space]-sorted[i][s]);
    assert.ok(Math.max(...gaps)-Math.min(...gaps)<=1);
    assert.ok(Math.min(...gaps)>=0);
    assert.equal(sorted[0][space],Math.min(...input.map(m=>m[space])));
    assert.equal(sorted.at(-1)[space]+sorted.at(-1)[s],Math.max(...input.map(m=>m[space]+m[s])));
  }
});

test('row input accepts one-based integers and full-width paste, not leftovers or ambiguous syntax',()=>{
  for(const [typed,expected] of [['1',1],['00009',9],['1,996',1996],[' ３，９３６ ',3936],['１９９５',1995]])
    assert.equal(rowNumber(typed,3936),expected);
  for (const typed of [null,'','0','-2','1e2','9.8','1,99','002 112','39,36','3937','Infinity','2px','0x10']) {
    assert.equal(rowNumber(typed,3936),null);
  }
  assert.equal(rowNumber('399,000',400000),399000);
});
