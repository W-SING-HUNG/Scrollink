import test from 'node:test';
import assert from 'node:assert/strict';
import {sameBandPatch} from '../product/client/fixed-band.js';
import {blank,rectangle,random} from './stitch-fixtures.mjs';

const box={x:8,y:8,w:156,h:32};
function band(text='2345',height=124,bottom=false,tint=[23,36,48]) {
  const image=blank(184,height,[248,249,253]),y0=bottom?height-40:8;
  const strokes=['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abcdfg'];
  const bars=[[0,0,12,3],[10,1,2,12],[10,13,2,11],[0,22,12,2],[0,12,2,12],[0,0,2,12],[0,11,12,2]];
  for (const [i,digit] of [...text].entries()){
    for (const s of strokes[Number(digit)]) {
      const [x,y,w,h]=bars[s.charCodeAt(0)-97];
      rectangle(image,11+i*18+x,y0+3+y,w,h,tint);
    }
  }
  return image;
}
test('Static mask bands: same texture and gentle noise accepted, one changed digit or colour rejected',()=>{
  const a=band(),b=band(),r=random(123);
  for(let p=0;p<b.data.length;p+=4){
    const jitter=8*(r()-.5);
    b.data[p]+=jitter;b.data[p+1]+=jitter;b.data[p+2]+=jitter;
  }
  assert.equal(sameBandPatch(a,b,box),true);
  for (const name of ['2346','2315','5345','2348','2349']){
    assert.equal(sameBandPatch(a,band(name),box),false,name);
  }
  assert.equal(sameBandPatch(a,band('2345',124,false,[109,18,22]),box),false);
  assert.equal(sameBandPatch(a,band('2345',167,true),box),false);
});
test('Static mask bands: bottom follows frame height; empty and invalid regions never link',()=>{
  const a=band('123',124,true),b=band('123',156,true);
  assert.equal(sameBandPatch(a,b,{...box,y:84},true),true);
  assert.equal(sameBandPatch(a,b,{...box,y:84}),false);
  for (const bad of [{...box,x:-1},{...box,y:80.5},{...box,h:3},{...box,w:184},{...box,w:2000,h:2000}]){
    assert.equal(sameBandPatch(a,b,bad),false);
  }
  assert.equal(sameBandPatch(blank(184,124),blank(184,124),box),false);
  assert.equal(sameBandPatch(a,{...a,canvas:{getContext(){throw Error('no canvas')}}},box),false);
  assert.equal(sameBandPatch(a,{...a,canvas:{getContext(){return {isContextLost:()=>true}}}},box),false);
});
test('Static mask bands: read only the selected area; repeat compares use no additional readbacks',()=>{
  let reads=0;
  const make=()=>({
    width:2360,height:4576,
    canvas:{getContext(){return {getImageData(...rect){
      assert.deepEqual(rect,[8,8,156,32]);
      reads++;
      const b=blank(156,32);rectangle(b,3,3,70,20,[0,0,0]);return b;
    }}}}
  });
  const a=make(),b=make();
  for(let i=0;i<100;i++)assert.equal(sameBandPatch(a,b,box),true);
  assert.equal(reads,2);
});
