import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLayout } from '../product/client/core.js';
import { suggestNames } from '../product/client/nickname.js';

const symbols={
  X:['10001','10001','01010','00100','01010','10001','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'],
  I:['11111','00100','00100','00100','00100','00100','11111'],
};
function createChat(entries,{dark=false, onlyMessage=false, offset=3, line=19}={}) {
  const width=400,height=entries.length*121+52;
  const data=new Uint8ClampedArray(width*height*4);
  const paper=dark?22:236, bubble=dark?48:255, ink=dark?219:62;
  function paint(x,y,w,h,v) {
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.set([v,v,v,255],4*(j*width+i));
  }
  paint(0,0,width,height,paper);
  const items=[];
  function label(word,x,y) {
    for(const [i,ch] of [...word].entries()) {
      for(const [j,row] of symbols[ch].entries()) for(const [k,p] of [...row].entries()) {
        if(p==='1')paint(x+i*12+k*2,y+j*2,2,2,ink);
      }
    }
  }
  for (const [i,word] of entries.entries()) {
    const y=26+i*121;
    items.push({x:11,y:y-3,w:48,h:48,kind:'avatar',groupId:0});
    paint(14,y,42,42,77);
    paint(27,y+11,9,11,198);
    paint(67,y+(onlyMessage?0:line),199,49,bubble);
    label(word,69,y+offset);
    if(!onlyMessage)label('IXOXI',81,y+line+12);
  }
  return {layout:makeLayout([{width,height,data}]),items};
}
const positions=rows=>rows.map(m=>m.avatarIndex);

test('repeat labels: require both a repeated visual string and the same avatar group', async () => {
  for (const dark of [false,true]) {
    const {layout,items}=createChat(['XO','XI','XO','OX','OX','XO'],{dark});
    items[3].groupId=1;
    items[4].groupId=-1;
    const found=await suggestNames(layout,items);
    assert.deepEqual(positions(found),[0,2,5]);
    for(const item of found){
      const y=items[item.avatarIndex].y+3;
      assert.ok(item.x<=69&&item.y<=y+3&&item.x+item.w>=91&&item.y+item.h>=y+17);
      assert.ok(item.y+item.h<=y+19);
      assert.equal(item.kind,'name');
      assert.ok(item.score<0.85);
    }
    const pending=await suggestNames(layout,items,{exclude:found.slice(0,2)});
    assert.deepEqual(positions(pending),[5]);
  }
});

test('repeat labels: repeated single-line messages without a nickname are not suggestions', async () => {
  for(const dark of [false,true]) for(const offset of [3,7,10,13,16,20]) {
    const {layout,items}=createChat(['XIO','XIO','XIO'],{dark,onlyMessage:true,offset});
    assert.deepEqual(await suggestNames(layout,items),[],JSON.stringify({dark,offset}));
  }
});

test('repeat labels: no grouping by identity, right edge, a single occurrence, or an unknown icon', async () => {
  const {layout,items}=createChat(['XO','XI','XO','XO','XO']);
  items[2].x=341;
  items[3].kind='qr';
  delete items[4].groupId;
  assert.deepEqual(await suggestNames(layout,items),[]);
  const controller=new AbortController();
  await assert.rejects(suggestNames(layout,items,{signal:controller.signal,onProgress:x=>{
    if (x>0) controller.abort();
  }}),{name:'AbortError'});
});
