import test from 'node:test';
import assert from 'node:assert/strict';
import {letterCode, PALETTE} from '../product/client/aliases.js';
import {paintMask} from '../product/client/core.js';

// Dependency-free paint ports. See stage-pixels.mjs for native raster checks.
function paintPort(log=[]) {
  let depth=0;
  return {
    log, get depth(){return depth},
    save(){depth++},restore(){depth--},beginPath(){},rect(){},clip(){},
    translate(){},scale(){},moveTo(){},lineTo(){},
    stroke(){log.push(['stroke',this.strokeStyle])},
    fillRect(...geometry){log.push(['base',this.fillStyle,...geometry])},
    drawImage(canvas,x,y){log.push(['stamp',canvas,x,y])},
  };
}
function install(t,creator){
  const prev=Object.getOwnPropertyDescriptor(globalThis,'document');
  globalThis.document={createElement(tag){assert.equal(tag,'canvas');return creator()}};
  t.after(()=>{if(prev)Object.defineProperty(globalThis,'document',prev);else delete globalThis.document});
}
const cover=(alias,changes={})=>({x:120,y:96,w:88,h:88,color:PALETTE[0],alias,...changes});

test('aliases: rendering without a document keeps the solid base, draws a vector and restores context',()=>{
  const ctx=paintPort();
  paintMask(ctx,cover('AZ'));
  assert.deepEqual(ctx.log,[['base',PALETTE[0],120,96,88,88],['stroke','#fff']]);
  assert.equal(ctx.depth,0);
  for(const alias of ['a','A3','ABCDE','',undefined]){
    const invalid=paintPort();
    paintMask(invalid,cover(alias));
    assert.deepEqual(invalid.log,[['base',PALETTE[0],120,96,88,88]]);
  }
  const tiny=paintPort();
  paintMask(tiny,cover('A',{w:9}));
  assert.deepEqual(tiny.log,[['base',PALETTE[0],120,96,9,88]]);
});

test('aliases: moving a mask reuses a stamp; changing its glyph, size or text contrast uses new raster data',t=>{
  const created=[];
  install(t,()=>{
    const brush=paintPort();
    const tile={brush,getContext:()=>brush}; created.push(tile);return tile;
  });
  const ctx=paintPort();
  paintMask(ctx,cover('AB'));paintMask(ctx,cover('AB',{x:42,y:328}));
  assert.equal(created.length,1);
  assert.equal(created[0].brush.log.filter(c=>c[0]==='stroke').length,1);
  assert.equal(created[0].brush.depth,0);
  assert.deepEqual(ctx.log.map(c=>c[0]),['base','stamp','base','stamp']);
  assert.deepEqual(ctx.log[3],['stamp',created[0],42,328]);
  paintMask(ctx,cover('AC'));
  paintMask(ctx,cover('AC',{w:77}));
  paintMask(ctx,cover('AC',{w:77,color:'#ffffff'}));
  assert.equal(created.length,4);
  assert.equal(created.at(-1).brush.log.find(c=>c[0]==='stroke')[1],'#111315');
  assert.equal(ctx.depth,0);
});

test('aliases: temporary stamp failure falls back to vectors; even a failed stroke cannot reveal the image',t=>{
  install(t,()=>{throw new Error('No canvas memory')});
  const ctx=paintPort();
  paintMask(ctx,cover('DG'));
  assert.deepEqual(ctx.log.map(c=>c[0]),['base','stroke']);
  ctx.stroke=()=>{throw new Error('No stroke memory')};
  assert.doesNotThrow(()=>paintMask(ctx,cover('DK')));
  assert.deepEqual(ctx.log.at(-1),['base',PALETTE[0],120,96,88,88]);
  assert.equal(ctx.depth,0);
});

test('aliases: cached lettering is bounded even with a long run of large, different covers',t=>{
  const created=[];
  install(t,()=>{
    const brush=paintPort();
    const tile={getContext:()=>brush};created.push(tile);return tile;
  });
  const ctx=paintPort();
  for(let n=100;n<210;n++)paintMask(ctx,cover(letterCode(n),{w:4096,h:16384}));
  assert.equal(created.length,110);
  const live=created.filter(tile=>tile.width>1&&tile.height>1);
  assert.ok(live.length>0&&live.length<=24);
  assert.ok(live.every(tile=>tile.width<=512 && tile.height<=512));
  assert.ok(live.reduce((sum,tile)=>sum+tile.width*tile.height,0)<=1048576);
  assert.ok(ctx.log.every(c=>c[0]!=='stamp'||(Number.isInteger(c[2])&&Number.isInteger(c[3]))));
  assert.equal(ctx.depth,0);
});

test('a restored stamp canvas is blank, so never reuse it for later screens or pages',t=>{
  const made=[];
  install(t,()=>{
    const brush=paintPort();
    brush.isContextLost=()=>false;
    const tile=Object.assign(new EventTarget(),{brush,getContext:()=>brush});made.push(tile);return tile;
  });
  const ctx=paintPort();
  paintMask(ctx,cover('ZG'));
  const first=made[0];
  first.dispatchEvent(new Event('contextlost'));
  first.dispatchEvent(new Event('contextrestored'));
  paintMask(ctx,cover('ZG'));
  assert.equal(made.length,2);
  assert.notEqual(ctx.log.at(-1)[1],first);
  assert.deepEqual(made[1].brush.log,[['stroke','#fff']]);
  // A stale event from a discarded tile must not evict its replacement.
  first.dispatchEvent(new Event('contextlost'));
  paintMask(ctx,cover('ZG'));
  assert.equal(made.length,2);
  assert.equal(ctx.log.at(-1)[1],made[1]);
});
