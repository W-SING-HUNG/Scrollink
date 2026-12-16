// These are geometry and bundle contract checks, not synthetic claims of
// real OS scrollbar behaviour.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {demoViewport} from '../product/client/demo-scene.js'
import {buildDemo} from '../product/scripts/demo-page.mjs'

function view(w,h,track,axis=false){
  return {offsetWidth:w,offsetHeight:h,clientWidth:w-track*2,clientHeight:h-(axis?track:0)}
}
test('适屏纸不因活动轨道改变大小 · 三问 780×1495 与 750px 临界读图',()=>{
  const old=view(763,480,17)
  const whole=demoViewport(old,780,1495,false)
  assert.equal(whole.width,434*780/1495)
  assert.equal(demoViewport(old,780,1495,true).width,570)
  // 750×680 yielded 418×502 in the preview. A horizontal track used to
  // change the nominal paper width and could toggle itself every frame.
  const narrow=view(418,502,17)
  const a=demoViewport(narrow,780,1495,true)
  const b=demoViewport(view(418,502,17,true),780,1495,true)
  assert.deepEqual(a,b)
  assert.ok(a.width+2*a.side<=narrow.clientWidth)
  assert.ok(a.width*1495/780+2*a.pad>502)
})

test('触屏、经典、折叠单边 · 不依赖横条改变后的 clientHeight；横向大图仍可平移',()=>{
  const W=780
  for(const width of [278,300,355,373,418,469,470,786,1080])
    for(const track of [0,6,10,17])
      for(const height of [137,144,165,225,289,290,476,478,479,480,481,482,493,494,495,502,606])
        for(const h of [330,341,685,715,736,1114,1495,1688,3564])
          for(const zoom of [false,true]){
            const frame=view(width,height,track)
            const size=demoViewport(frame,W,h,zoom)
            const noHeight={...frame,get clientHeight(){throw Error('feedback loop')}}
            assert.deepEqual(demoViewport(noHeight,W,h,zoom),size)
            if(!zoom){
              assert.ok(size.width+2*size.side<=frame.clientWidth+.001)
              assert.ok(size.width*h/W+2*size.pad<=height+.001)
            }
          }
  const v=view(300,165,17)
  const fit=demoViewport(v,780,341,false),read=demoViewport(v,780,341,true)
  assert.ok(fit.width>=258)
  assert.ok(read.width>v.clientWidth)
})
test('访客和会员共用局部约束 · 只收住动效层，不关闭真正滚动与手势',()=>{
  for(const member of [false,true]){
    const html=buildDemo({member})
    const css=html.match(/<style>([\s\S]*?)<\/style>/)[1]
    assert.match(css,/\.dm-view\{[^}]+overflow:auto;/)
    assert.match(css,/\.dm-view\{overflow-y:scroll\}/)
    assert.match(css,/\.dm-view\{overflow-y:auto;scrollbar-gutter:stable both-edges\}/)
    assert.doesNotMatch(css,/\.dm-view\.dm-read\{scrollbar-gutter/)
    assert.match(css,/\.dm-well\{overflow:hidden;overflow:clip\}/)
    assert.match(css,/\.dm-view\.dm-pages:not\(\.dm-read\)\{touch-action:pan-y pinch-zoom\}/)
    assert.match(html,/const \{pad,side,h,w,width\}=demoViewport\(view,W,H,isZoom\)/)
  }
})
test('横屏格式区独占一个槽；断点跟随无滚条的工作区外框',()=>{
  const css=buildDemo().match(/<style>([\s\S]*?)<\/style>/)[1]
  assert.match(css,/#demo-root\{container:demo\/size\}/)
  assert.match(css,/\.demo-desk\{scrollbar-gutter:stable both-edges\}/)
  assert.match(css,/\.dm-settings\{scrollbar-gutter:stable\}/)
  // Recover the old ten-pixel margin on each edge. Zero-gutter devices
  // retain it; 10px tracks do not narrow the drawing area a second time.
  for(const outer of [320,375,393,749])for(const gutter of [0,6,10,17]){
    const available=outer-2*gutter
    const pad=Math.max(0,Math.min(10,10+available*.5-outer*.5))
    const bench=available-pad*2
    assert.equal(bench,outer-2*Math.max(10,gutter))
    assert.ok(bench>=286)
  }
})
