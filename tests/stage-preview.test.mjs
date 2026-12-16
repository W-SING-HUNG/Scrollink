import test from 'node:test'
import assert from 'node:assert/strict'
import {stageMath} from '../product/client/stage.js'
import {overviewSize,paintOverview} from '../product/client/focus-view.js'

const long={width:780,height:3564}
const near=(a,b)=>assert.ok(Math.abs(a-b)<.01,a+' not near '+b)

test('long preview: full thumbnail and a readable column fit side by side, with first and last pixels reachable',()=>{
  for(const [w,h] of [[730,543],[820,619],[1204,930],[1280,759],[844,342]]){
    const rail=overviewSize(long,w,h)
    assert.ok(rail)
    assert.ok(rail.height<=h-86&&w-rail.reserve>430)
    near(rail.width/rail.height,long.width/long.height)
    const c=new stageMath.Camera()
    c.configure(long,w-rail.reserve,h-48,true);c.fit('reading')
    assert.ok(c.paper.w>=420&&c.paper.w<=c.w-28+.01)
    assert.ok(c.paper.x>=14)
    near(c.scroll,0)
    c.scrollTo(long.height,1)
    near(c.paper.y+c.paper.h,c.b)
    c.fit('all')
    near(c.maxScroll,0)
    near(c.paper.h,c.visibleHeight)
    assert.deepEqual(c.visible(),{x:0,y:0,w:780,h:3564})
  }
})

test('fit: ordinary pictures start whole, tiny screens and extremely long images do not reserve a blank rail',()=>{
  for(const layout of [{width:780,height:818},{width:800,height:642},{width:240,height:77},{width:120,height:162}]){
    for(const [w,h] of [[730,445],[1204,826],[390,682]]){
      const c=new stageMath.Camera();c.configure(layout,w,h,true)
      if(c.all*layout.width>=420||c.widthFit===c.all||layout.width<240) {
        near(c.maxScroll,0)
        near(c.scale,c.all)
        c.fit('reading');near(c.scale,c.all)
      }
    }
  }
  for(const [w,h] of [[320,500],[390,730],[650,199]])assert.equal(overviewSize(long,w,h),null)
  for(const layout of [{width:780,height:220},{width:216,height:310000},{width:128,height:90000}]){
    assert.equal(overviewSize(layout,1204,930),null)
  }
})

test('overview: skip former images, release the failed preview and do not retry with original pixels',()=>{
  const thumb={width:1,height:1,getContext(){return {setTransform(){}}}}
  let calls=0
  const scene={layout:long,paint(){calls++;throw new Error('unusable')}}
  assert.throws(()=>paintOverview(thumb,scene,{width:120,height:550},1.65),/unusable/)
  assert.equal(calls,1)
  assert.equal(thumb.width*thumb.height,1)
})
