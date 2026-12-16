import test from 'node:test'
import assert from 'node:assert/strict'
import {documentState,paintScene} from '../product/client/core.js'
import {paintDesignedPage} from '../product/client/design.js'
import {createExcerptSnapshot} from '../product/client/excerpt-plan.js'
import {groupPlan,publicationPages,excerptPageIndex} from '../product/client/export-series.js'
import {outputPage,pageBand} from '../product/client/export-render.js'

// Record the actual clip → paintScene → source reads. A missing content
// width used to produce blank thumbnails while the files exported correctly.
function trace(page,paint) {
  const rows=[],covers=[]
  const ctx={
    save(){},restore(){},translate(){},beginPath(){},clip(){},
    rect(...values){assert.ok(values.every(Number.isFinite),'finite crop')},
    fillRect(x,y,w,h){if(this.fillStyle==='#1b1c1d')covers.push([x,y,w,h])},
    drawImage(frame,x,y,w,h){rows.push([x,y,w,h])}
  }
  paintDesignedPage(ctx,page,paint)
  return {rows,covers}
}
function source(width,height,masks=[]){
  const {layout}=documentState({frames:[{width,height,id:'sample',canvas:{}}]})
  return {layout,masks,paint:(ctx,rect)=>paintScene(ctx,layout,masks,rect)}
}

test('plain whole-set proof reads the full content width, never the padded paper width',()=>{
  const width=781,height=2422
  const {paint}=source(width,height)
  for(const format of ['portrait','square','story','a4','long']){
    const mode=format==='long'?'long':format==='a4'?'pdf':'slices'
    const plan=mode==='long'?null:groupPlan({width,height,format})
    const pages=publicationPages({width,height,mode,format,plan})
    if(mode!=='long')assert.ok(pages.length>1)
    for(const p of pages){
      assert.equal(p.sourceWidth,width)
      assert.ok(p.width>=p.x+width)
      assert.deepEqual(trace(p,paint).rows,[[0,p.from,width,p.to-p.from]])
    }
  }
})

test('an unstyled excerpt atlas paints precisely the selected source rows and their redactions',()=>{
  const width=781,sourceHeight=3000
  const ranges=[{start:25,end:1055},{start:1200,end:1529},{start:2800,end:2902}]
  const masks=[{x:2,y:1208,w:91,h:41,color:'#1b1c1d'}]
  const shot=createExcerptSnapshot({...source(width,sourceHeight,masks),excerpt:{
    sourceWidth:width,sourceHeight,mode:'keep',separator:'line',ranges
  }})
  const options={width,height:shot.layout.height,format:'portrait'}
  const plan=groupPlan({...options,spans:shot.excerptInfo.spans})
  const pages=publicationPages({...options,mode:'slices',plan})
  assert.equal(pages.length,3)
  for(const [i,p] of pages.entries()){
    const {start,end}=ranges[i]
    const {rows,covers}=trace(p,shot.paint)
    assert.deepEqual(rows,[[0,start,width,end-start]])
    assert.deepEqual(covers,i===1?[[2,1208,91,41]]:[])
  }
})

test('format changes follow the same excerpt even when another excerpt gains or loses a page',()=>{
  const width=780,height=2511
  const spans=[{y:0,h:1300},{y:1330,h:570},{y:1920,h:591}]
  function pages(format){
    const plan=groupPlan({width,height,format,spans})
    return publicationPages({plan,width,height,format,mode:'slices'})
  }
  const tall=pages('story'),portrait=pages('portrait'),square=pages('square')
  assert.deepEqual(tall.map(p=>p.group.index),[0,1,2])
  for(const other of [portrait,square]){
    assert.deepEqual(other.map(p=>p.group.index),[0,0,1,2])
    for(const [a,b] of [[tall,other],[other,tall],[other,other]]){
      for(const [i,prev] of a.entries()){
        const next=b[excerptPageIndex(b,prev,i)]
        assert.equal(next.group.index,prev.group.index)
        assert.ok(next.from<=prev.from && prev.from<next.to)
      }
    }
  }
  assert.equal(excerptPageIndex(tall,undefined,2),2)
  assert.equal(excerptPageIndex([{from:0,to:height}],tall[2],0),0)
})

test('whole-set proof and encoder agree on source rows even at odd widths and 50% size',()=>{
  const width=79,height=299,paint=source(width,height).paint
  const plan=groupPlan({width,height,format:'portrait'})
  const pages=publicationPages({width,height,mode:'slices',format:'portrait',plan})
  for(const p of pages)for(const reduced of [false,true]){
    const page=outputPage(p,{mode:'slices',format:'portrait',reduced})
    const [[,from,,length]]=trace(p,paint).rows
    let at=from
    const read=(row,rows)=>{
      assert.equal(row,at)
      at+=rows
      assert.ok(at<=from+length)
      return new Uint8ClampedArray(rows*width*4).fill(255)
    }
    assert.equal(4*page.pixelWidth,3*page.pixelHeight)
    for(let y=0;y<page.pixelHeight;y+=7){
      const rows=Math.min(7,page.pixelHeight-y)
      const rgba=pageBand(page,y,rows,width,read)
      assert.equal(rgba.length,4*page.pixelWidth*rows)
    }
    assert.equal(at,from+length)
  }
})
