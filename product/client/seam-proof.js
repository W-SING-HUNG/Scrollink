// Strip is cut from the *current composite*, after solid masks and
// annotations. Never take adjacent raw frames or retain hidden bitmaps.
export function seamSlice(layout,index){
  const y=layout.seams[index]?.y
  const w=Math.min(layout.width,1000)
  if(!Number.isInteger(y)||y<=0||y>=layout.height||!w)return null
  const h=Math.min(layout.height,Math.max(2,Math.round(w*.24)))
  const left=Math.floor((layout.width-w)/2)
  const top=Math.max(0,Math.min(layout.height-h,y-Math.floor(h/2)))
  return {rect:{x:left,y:top,w,h},at:(y-top)/h}
}
export function seamProof(node,state,index,drawMini){
  const slice=seamSlice(state.layout,index)
  if(!slice)return false
  const wrap=node.ownerDocument.createElement('span')
  const mini=node.ownerDocument.createElement('canvas')
  try{
    drawMini(mini,state,slice.rect,480,117)
    if(!mini.getContext('2d')||mini.getContext('2d').isContextLost?.())return false
    wrap.className='ink-seam-slice'
    wrap.style.setProperty('--ik-y',(slice.at*100)+'%')
    wrap.setAttribute('aria-hidden','true')
    wrap.append(mini)
    node.append(wrap)
    return true
  }catch{
    mini.width=mini.height=1
    return false
  }
}
