/*
 * Quantise a small local sample drawn *after* the mask and annotation pass.
 * Prefer repeated, distinct hues over one-off pixels or near-grey UI chrome.
 * The returned colours are suggestions, never written without a user's pick.
 */
export function sampleColors(rgba) {
  const bins=new Map();
  for(let i=0;i+3<rgba.length;i+=4) {
    if(rgba[i+3]<240)continue;
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),range=hi-lo;
    if(range<28||hi+lo<92||hi+lo>441)continue;
    const turn=hi===r?(g-b)/range:hi===g?2+(b-r)/range:4+(r-g)/range;
    const hue=((turn*60)%360+360)%360;
    const k=(Math.round(hue/18)%20)*4+Math.floor((hi+lo)/128);
    const row=bins.get(k)||{n:0,r:0,g:0,b:0,score:0,hue};
    row.n++;row.r+=r;row.g+=g;row.b+=b;
    row.score+=range*range*(1-Math.abs(hi+lo-255)/440);
    bins.set(k,row);
  }
  const chosen=[];
  for(const item of [...bins.values()].sort((a,b)=>b.score-a.score)){
    if(item.n<8)continue;
    if(chosen.some(p=>Math.min(Math.abs(p.hue-item.hue),360-Math.abs(p.hue-item.hue))<34))continue;
    chosen.push(item);
    if(chosen.length===3)break;
  }
  return chosen.map(({n,r,g,b})=>'#'+[r,g,b].map(x=>Math.round(x/n).toString(16).padStart(2,'0')).join(''));
}
