// Image interpolation must see only the final, already opaque pixels.
// Composite at native resolution before reducing. Clip tiles on device-row
// boundaries, with guard rows so the interpolation kernel can cross a join.
export function paintScaled(ctx,rect,paint) {
  const t=ctx.getTransform()
  const {x,y,w,h}=rect
  const start=Math.max(0,Math.floor(y*t.d+t.f))
  const end=Math.min(ctx.canvas.height,Math.ceil((y+h)*t.d+t.f))
  if(start>=end)return
  const factory=ctx.canvas.ownerDocument||globalThis.document
  const scratch=factory?.createElement('canvas')||new OffscreenCanvas(1,1)
  const capacity=Math.max(1,Math.floor(1048576/w))
  const guard=Math.max(0,Math.min(Math.ceil(3/t.d),Math.floor((capacity-Math.ceil(1/t.d)-2)/2)))
  const step=Math.max(1,Math.floor((capacity-2*guard-2)*t.d))
  scratch.width=w
  try {
    for (let row=start; row<end; row+=step) {
      const stop=Math.min(end,row+step)
      const first=Math.max(y,Math.floor((row-t.f)/t.d)-guard)
      const last=Math.min(y+h,Math.ceil((stop-t.f)/t.d)+guard)
      // In an exceptionally tiny viewport a single output pixel could
      // span more than our whole budget. Sample its centre rather than
      // allocating a canvas as tall as the original. Never used by encoders.
      const rows=Math.min(capacity,last-first)
      const top=first+Math.floor((last-first-rows)/2)
      if(rows<=0)continue
      if(scratch.height!==rows)scratch.height=rows
      const src=scratch.getContext('2d',{alpha:false})
      if(!src||src.isContextLost?.())throw new Error('预览内存不足，请减少图片后重试。')
      src.setTransform(1,0,0,1,-x,-top)
      paint(src,{x,y:top,w,h:rows})
      ctx.save()
      try {
        ctx.setTransform(1,0,0,1,0,0)
        ctx.beginPath()
        ctx.rect(0,row,ctx.canvas.width,stop-row)
        ctx.clip()
        ctx.setTransform(t.a,0,0,t.d,t.e,t.f)
        ctx.imageSmoothingEnabled=true
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(scratch,x,top)
      } finally {ctx.restore()}
    }
  } finally {scratch.width=scratch.height=1}
}
