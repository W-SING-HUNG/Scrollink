/* Snap a cover's two image edges jointly. Prefer quiet gutters and avoid
 * annotation bounds. Preserve most of the chosen region and its centre so a
 * recognisable manual selection cannot unexpectedly jump to another story.
 * No OCR or source file is needed, only the final composited row profile. */
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
export function suggestFraming({layout,media,profile,profileWidth,masks=[]}){
  const {width,height}=layout;
  if(!media||!profile?.length||!profileWidth||media.count>=height)return null;
  const count=media.count,crop=media.crop,n=profile.length;
  const mid=crop+count/2,k=n/height;
  const near=Math.max(1,Math.round(.006*profileWidth)),far=Math.max(near+1,Math.round(.018*profileWidth));
  const from=Math.max(0,crop-Math.ceil(count*.39)),to=Math.min(height,crop+Math.ceil(count*1.39));
  const covered=new Uint8Array(to-from+1);
  for(const m of masks){
    if(!m?.w||!m?.h||m.y>to||m.y+m.h<from)continue;
    covered.fill(1,Math.max(0,Math.floor(m.y)-from+1),Math.min(covered.length,Math.ceil(m.y+m.h)-from));
  }
  const penalty=y=>{
    if(!y||y>=height)return 0;
    let peak=0,sum=0;
    const i=Math.round(y*k);
    for(let j=Math.max(0,i-far);j<Math.min(n,i+far);j++){
      const value=profile[j];sum+=value;
      if(j>=i-near&&j<i+near)peak=Math.max(peak,value);
    }
    return Math.max(covered[y-from] ? .86 : 0,peak*.75+sum/(2*far)*.25);
  };
  // Retain one good boundary per small interval, plus the exact target
  // and document edges. Cost remains bounded for huge, dense screenshots.
  function candidates(target,lo,hi){
    const list=new Map(),step=Math.max(1,Math.floor(1/k)),bin=Math.ceil((hi-lo+1)/86);
    const keep=y=>{
      const cost=penalty(y),loss=cost+.55*((target-y)/count)**2;
      const key=Math.floor((y-lo)/bin);
      if(!list.has(key)||list.get(key).loss>loss)list.set(key,{y,cost,loss});
    };
    for(let y=lo;y<=hi;y+=step)keep(y);
    keep(hi);list.set(-1,{y:target,cost:penalty(target)});
    return Array.from(list.values());
  }
  const starts=candidates(crop,from,Math.min(height,crop+Math.floor(count*.42)));
  const ends=candidates(crop+count,Math.max(0,crop+Math.ceil(count*.58)),to);
  const loss=(a,b)=>a.cost+b.cost+.82*Math.max(a.cost,b.cost)+
    1.6*((b.y-a.y-count)/count)**2+1.25*(((a.y+b.y)/2-mid)/count)**2;
  let best={y0:crop,y1:crop+count,loss:loss(starts.at(-1),ends.at(-1)),
    risk:Math.max(penalty(crop),penalty(crop+count))};
  for(const a of starts)for(const b of ends){
    const h=b.y-a.y;
    if(h<.68*count||h>count||a.y>=mid||b.y<=mid)continue;
    const score=loss(a,b);
    if(score+.0001<best.loss)best={y0:a.y,y1:b.y,loss:score,risk:Math.max(a.cost,b.cost)};
  }
  const frame={width,height,from:best.y0,to:best.y1};
  const changed=best.y0!==crop||best.y1!==crop+count;
  return {frame,changed,risk:best.risk,anchor:Math.round(100*clamp((best.y0+best.y1-count)/2/(height-count),0,1))};
}
