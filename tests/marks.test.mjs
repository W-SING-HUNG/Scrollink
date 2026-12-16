import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MARK_LIMIT,MARK_TOOLS,STAMPS,makeMark,sanitizeMarks,addPoint,adjustArrow,
  arrowEnds,hitsMark,fitNote,markLabel,validNote,textLines,remapMarks,nextStep,duplicateMark,
  paintMarks,clearMarkCache} from '../product/client/marks.js';
import {markPositionError} from '../product/client/mark-tools.js';
import {makeLayout} from '../product/client/core.js';

const screen={width:780,height:3252}, center={x:300,y:280};
const mark=(kind,id=kind,opts={})=>makeMark(screen,{kind,id,...opts},center);
const kinds=Object.keys(MARK_TOOLS);

test('all tools, notes and stickers survive a real JSON save/reopen round trip',()=>{
  const all=kinds.map(kind=>mark(kind));
  for (const [stamp,label] of Object.entries(STAMPS)) {
    const m=mark('stamp',stamp,{stamp});all.push(m);
    assert.equal(markLabel(m),label+'贴纸');
  }
  for (const style of ['label','outline','paper']) {
    const m=mark('text',style,{style,text:'📎 先看这里。<文字>\n第二步，展开详情'});
    assert.equal(markLabel(m),'文字 · 📎 先看这里。<文字> 第二步，展开详情');
    all.push(m);
  }
  assert.equal(kinds.length,7);
  assert.deepEqual(sanitizeMarks(JSON.parse(JSON.stringify(all)),screen),all);
  assert.deepEqual(sanitizeMarks([],screen),[]);
});

test('project marks use known fields, safe integer geometry, unique ids, bounded counts and point arrays',()=>{
  const arrow=mark('arrow'), note=mark('text');
  const [copy]=sanitizeMarks([{...arrow,unused:'dropped'}],screen);
  assert.deepEqual(copy,arrow);
  assert.notEqual(copy.points,arrow.points);
  for (const raw of [null,{},[null],new Array(2),[arrow,arrow],
    Array.from({length:MARK_LIMIT+1},(_,i)=>mark('step','no'+i))]) {
    assert.throws(()=>sanitizeMarks(raw,screen),/标注/);
  }
  for (const overrides of [
    {id:''},{id:'x'.repeat(81)},{id:'aa bb'},{kind:'invalid'},{color:'#fff'},
    {color:'#fffffe00'},{color:'#ABCDef0'},{color:'red'},{w:0},{h:1.6},
    {x:-1},{x:screen.width-arrow.w+1},{y:Infinity},{y:screen.height-arrow.h+1},
    {weight:4},{weight:0},{unit:0},{unit:65},{points:[0,1,2,3,4]},
    {points:[1,1,3,1001]},{points:[-1,2,3,3]},{points:[1,1,NaN,8]},
    {kind:'pen',points:Array(1538).fill(0)},{kind:'pen',points:[4,4]},
    {kind:'step',n:0},{kind:'step',n:1000},{kind:'stamp',stamp:'unknown'},
    {...note,text:' '},{...note,text:'a\nb\nc\nd\ne'},{...note,text:'a\x07'},
    {...note,text:'x'.repeat(81)},{...note,style:'unavailable'},
  ]) assert.throws(()=>sanitizeMarks([{...arrow,...overrides}],screen),/标注/);
});

test('word wrapping, mixed-language text and explicit line breaks use at most four rows',()=>{
  for (const s of ['公开信息','A'.repeat(80),'这'.repeat(80),'📎'.repeat(80),
    '第1行\n第2行\n第3行\n第4行','A\nB\nC\n'+'甲'.repeat(70),'abc🍊a\n中文\n\n123456']) {
    assert.ok(validNote(s));
    const lines=textLines(s);
    assert.ok(lines.length<=4);
    assert.equal(lines.join(''),s.replaceAll('\n',''));
    const m=fitNote({...mark('text'),text:s},screen);
    assert.deepEqual(sanitizeMarks([m],screen),[m]);
  }
  for (const s of ['',null,2,[], ' \n ', 'a\tb','🍊'.repeat(81),'\ud800','x\u202ey']) assert.ok(!validNote(s));
});

test('arbitrary taps and drags in either direction, narrow trims and extreme zoom remain in source bounds',()=>{
  let seed=1109;
  const rng=()=>((seed=Math.imul(48271,seed)>>>0)/4294967296);
  let count=0;
  for (let i=0;i<280;i++) {
    const doc=[{width:1,height:1},{width:4096,height:1},{width:1,height:393216},
      {width:1+Math.floor(rng()*4095),height:1+Math.floor(rng()*16000)}][Math.min(3,i)];
    const point=()=>({x:(rng()*1.6-.3)*doc.width,y:(rng()*1.6-.3)*doc.height});
    for (const kind of kinds) for (const second of [null,point()]) {
      const m=makeMark(doc,{id:'m'+count++,kind,weight:1+(i%3)},point(),second);
      const copy=duplicateMark(m,doc,[m]);
      assert.deepEqual(sanitizeMarks([m,copy],doc),[m,copy]);
      assert.notEqual(m.id,copy.id);
    }
  }
  assert.equal(count,3920);
});

test('pen strokes are bounded while keeping their first and last control points',()=>{
  const path=[];
  for (let i=0;i<10000;i++) addPoint(path,{x:i/20,y:200+Math.sin(i/3)*120},2);
  assert.ok(path.length<=768 && path.length>300);
  assert.deepEqual(path[0],{x:0,y:200});
  assert.equal(path.at(-1).x,9999/20);
  const m=makeMark(screen,{kind:'pen',id:'pen'},path[0],path.at(-1),path);
  assert.ok(m.points.length<=1536);
  assert.deepEqual(sanitizeMarks([m],screen),[m]);
  assert.ok(hitsMark(m,path[0],1));
  assert.ok(hitsMark(m,path.at(-1),1));
});

test('arrow endpoints are independently adjustable; blank corners remain available for new drawings',()=>{
  const m=makeMark(screen,{kind:'arrow'},{x:500,y:250},{x:150,y:50});
  const [a,b]=arrowEnds(m);
  assert.ok(Math.abs(a.x-500)<1 && Math.abs(b.y-50)<1);
  assert.ok(hitsMark(m,{x:328,y:151},3));
  assert.ok(!hitsMark(m,{x:170,y:230},6));
  const edited=adjustArrow(m,1,{x:714,y:600},screen);
  const [tail,tip]=arrowEnds(edited);
  assert.ok(Math.abs(tail.x-a.x)<1 && Math.abs(tail.y-a.y)<1);
  assert.ok(Math.abs(tip.x-714)<1 && Math.abs(tip.y-600)<1);
  assert.deepEqual(sanitizeMarks([edited],screen),[edited]);
  const ring=mark('ring');
  assert.ok(!hitsMark(ring,center,0));
  assert.ok(hitsMark(ring,{x:center.x,y:ring.y+ring.unit},0));
});

test('automatic step labels increment, wrap after 999 and never silently renumber an existing mark',()=>{
  const list=[mark('step','s1',{n:1}),mark('step','s3',{n:3}),mark('text')];
  assert.equal(nextStep(list),4);
  list.push(mark('step','s999',{n:999}));
  assert.equal(nextStep(list),2);
  assert.equal(duplicateMark(list[0],screen,list).n,2);
  assert.equal(list[0].n,1);
});

test('reorder, trim and restore track the source rather than the old y or slot',()=>{
  const a={id:'first',width:780,height:1000},b={id:'second',width:780,height:1000};
  const current=makeLayout([a,b]);
  const ann=mark('text');
  const moved=remapMarks([ann],current,makeLayout([b,a]));
  assert.equal(moved[0].y,ann.y+1000);
  const cut=makeLayout([a,b],[],{top:160});
  assert.equal(remapMarks([ann],current,cut)[0].y,ann.y-160);
  assert.deepEqual(remapMarks([ann],current,makeLayout([a,b],[],{top:750})),[]);
  assert.deepEqual(remapMarks([ann],current,makeLayout([b])),[]);
  assert.deepEqual(remapMarks(moved,makeLayout([b,a]),current),[ann]);
});

test('nearest registered content can receive a mark, without duplicating step numbers on later cuts',()=>{
  const a={id:'first',width:780,height:1000},b={id:'second',width:780,height:1000};
  const seam={cutBefore:100,cutAfter:200,status:'auto',match:{d:700,top:0,bottom:0,lo:0,hi:300}};
  const current=makeLayout([a,b],[seam]);
  const ann=makeMark(screen,{kind:'step',id:'step'},{x:300,y:810});
  const shifted=makeLayout([a,b],[{...seam,cutBefore:270,cutAfter:30}]);
  assert.deepEqual(remapMarks([ann],current,shifted),[ann]);
  const single=remapMarks([ann],current,makeLayout([b]));
  assert.equal(single.length,1);
  assert.equal(single[0].y,ann.y-700);
  assert.equal(remapMarks([ann],current,makeLayout([a,b])).length,1);
  const outside=makeMark(screen,{kind:'step'},{x:300,y:100});
  assert.deepEqual(remapMarks([outside],current,makeLayout([b])),[]);
});

function fixture() {
  const made=[],used=[];
  const factory={createElement(tag){
    assert.equal(tag,'canvas');
    const c=new EventTarget();c.width=1;c.height=1;
    c.getContext=()=>new Proxy({}, {get:(o,k)=>o[k]||(()=>{})});
    made.push(c);
    return c;
  }};
  const ctx={canvas:{ownerDocument:factory},save(){},restore(){},beginPath(){},rect(){},clip(){},
    drawImage(c,x,y){used.push([c,x,y]);}};
  return {made,used,ctx};
}
test('mark tiles are reused across export bands, bounded in number and pixels, released on reset',()=>{
  const {made,used,ctx}=fixture();
  clearMarkCache();
  const large={...mark('ring'),w:2048,h:6000,x:0,y:0};
  const draw=y=>paintMarks(ctx,[large],{x:25,y,w:200,h:80});
  draw(10);draw(94);draw(160);
  assert.equal(made.length,1);assert.equal(used.length,3);
  draw(530);
  assert.equal(made.length,2);
  paintMarks(ctx,[large],null);
  assert.ok(made.filter(c=>c.width>1).reduce((n,c)=>n+c.width*c.height,0)<=4194304);
  for (let i=0;i<120;i++) paintMarks(ctx,[mark('step','s'+i)],null);
  assert.ok(made.filter(c=>c.width>1).length<=96);
  clearMarkCache();
  assert.ok(made.every(c=>c.width===1 && c.height===1));
});

test('losing and restoring a cached canvas cannot reuse a now-empty mark tile',()=>{
  clearMarkCache();
  const {made,ctx}=fixture(),m=mark('arrow');
  paintMarks(ctx,[m]);
  const prev=made[0];
  prev.dispatchEvent(new Event('contextlost'));
  prev.dispatchEvent(new Event('contextrestored'));
  paintMarks(ctx,[m]);
  assert.equal(made.length,2);
  clearMarkCache();
});

test('phone inspector gives a single actionable coordinate message and shares strict project bounds',()=>{
  const doc={width:780,height:1688};
  const a=makeMark(doc,{kind:'step',id:'step1'},{x:218,y:324});
  assert.equal(a.w,63);
  const problem=(rect,last)=>markPositionError({...a,...rect},doc,last);
  assert.equal(problem({y:1690},'y').field,'y');
  assert.match(problem({y:1690},'y').message,/1625/);
  assert.match(problem({y:1630},'y').message,/1625/);
  assert.match(problem({y:1630},'h').message,/58/);
  assert.equal(problem({x:717,y:1625},'y'),null);
  for (const field of ['x','y','w','h']) {
    for (const value of [-1,1.5,NaN,Infinity,0,1,63,779,780,1625,1688,24564]) {
      const candidate={...a,[field]:value};
      const bad=markPositionError(candidate,doc,field);
      if (bad) {
        assert.equal(bad.field,field);
        assert.throws(()=>sanitizeMarks([candidate],doc));
      } else assert.deepEqual(sanitizeMarks([candidate],doc),[candidate]);
    }
  }
});
