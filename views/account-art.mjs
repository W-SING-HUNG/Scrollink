/**
 * Account proof: two speech prints, a sliding privacy strip and a seal.
 * This renderer gets a finite step only. It never receives an identity,
 * answer, password, verification code or the contents of a screenshot.
 */
const ink='#191b18', paper='#fffefa'
const stampFaces=Object.freeze({
  message:'<rect x="-24" y="-17" width="48" height="34" rx="4"/><path d="m-23-14 21 16q2 1.5 4 0l21-16"/>',
  lock:'<rect x="-18" y="-4" width="36" height="25" rx="4"/><path d="M-11-4v-8a11 11 0 0 1 22 0v8M0 6v6"/>',
  checked:'<path d="m-20 0 13 13L20-14" stroke-width="8"/>',
  exit:'<path d="M-3-21h-16v42h16M-7 0h28m-10-11L22 0 11 11"/>',
  notice:'<path d="M0-19V3m0 14v.1" stroke-width="8"/>',
  profile:'<circle cy="-11" r="10"/><path d="M-20 19v-2c0-17 40-17 40 0v2Z"/>'
})
const die=(()=>{
  // Rounded scallops on the cut edge, not a spinning badge.
  const polar=(r,t)=>[Math.cos(t)*r,Math.sin(t)*r].map(v=>v.toFixed(1)).join(' ')
  const part=Math.PI/9
  let d='M'+polar(50,0)
  for(let i=0;i<18;i++)d+='Q'+polar(60,(i+.5)*part)+' '+polar(50,(i+1)*part)
  return d+'Z'
})()
function eyes(){
  return '<g class="look">'+[-26,26].map(x=>'<ellipse cx="'+x+'" rx="24" ry="30" fill="'+paper+'"/>').join('')+
    '<g class="gaze" fill="'+ink+'">'+[-20,32].map(x=>'<ellipse cx="'+x+'" rx="11.5" ry="15"/>').join('')+'</g></g>'+
    '<g class="blind"><rect x="-69" y="-35" width="138" height="70" rx="12" fill="'+ink+'"/>'+
    '<path d="M-37 0h22m30 0h22" fill="none" stroke="'+paper+'" stroke-width="5.5" stroke-linecap="round"/></g>'
}
function print(proof){
  const front=proof==='warm'
  // Mirrored cut corners echo the two interlocking bars in the wordmark.
  const d=front?'M0 71A71 71 0 0 1 71 0h227a15 15 0 0 1 15 15v56a71 71 0 0 1-71 71H59L9 177Q0 184 0 172Z':
     'M0 71A71 71 0 0 1 71 0h227a15 15 0 0 1 15 15v157q0 12-9 5l-50-35H15a15 15 0 0 1-15-15Z'
  return '<g transform="translate('+(front?'58 46':'129 203')+')"><g class="plate '+proof+'">'+
    '<path class="misprint" d="'+d+'" transform="translate(6 8)" fill="url(#ink-dots)"/>'+
    '<g class="proof-shape"><path d="'+d+'" fill="'+(front?'#ff512c':'#2c478f')+'"/>'+
    '<path d="'+(front?'M16 68Q25 15 76 15h75':'M297 110V15h-88')+'" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/>'+
    '<g transform="translate('+(front?'183 72':'133 71')+')">'+eyes()+'</g></g></g></g>'
}
export function proofArt(step){
  const face=({login:'message',signup:'message',verify:'message',forgot:'message',
    password:'lock',create:'lock',change:'lock',reset:'lock',changed:'checked',account:'profile',logout:'exit'})[step]||'notice'
  return '<div class="proof-art" aria-hidden="true">'+
    '<svg width="500" height="420" viewBox="0 0 500 420" fill="none" focusable="false">'+
    '<defs><pattern id="ink-dots" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="'+ink+'"/></pattern>'+
    '<pattern id="proof-paper" width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1" fill="#bbbcb3"/></pattern></defs>'+
    '<g class="proof-register" stroke="#8c8e86" stroke-width="1.35">'+
    '<path d="M37 33H11m13-13v26m452-26v26m13-13h-26M37 385H11m13-13v26m452 0v-26m13 13h-26"/>'+
    '<rect x="24" y="33" width="452" height="352" fill="url(#proof-paper)" stroke="none" opacity=".56"/></g>'+
    print('cool')+print('warm')+
    '<g transform="translate(384 173)"><g class="proof-seal">'+
    '<path d="'+die+'" transform="translate(2 5)" fill="'+ink+'"/>'+
    '<path d="'+die+'" fill="'+(face==='checked'?'#b9f6ce':paper)+'" stroke="'+ink+'" stroke-width="2.5"/>'+
    '<circle r="42" stroke="'+ink+'" stroke-width="1.5" stroke-dasharray="1 4.25" stroke-linecap="round"/>'+
    '<g stroke="'+ink+'" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round">'+stampFaces[face]+'</g>'+
    '</g></g></svg></div>'
}
