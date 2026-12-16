/* Drawing source for the fictional photography club screenshots.
 * Called by sample-art.cjs. Logical coordinates are at 1×.
 */
const fs=require('node:fs'),path=require('node:path')
const {W,H,HEAD,FOOT,FONT,LATIN,ink,white,group,rect,circle,shape,line,text,svg,clip,chrome,mockCode}=require('./sample-art.cjs')
const blue='#1c3451',moss='#345c47',bg='#eef1f4',paper='#fffdf6'
const x2=(x,y,w,h)=>({x:2*x,y:2*y,w:2*w,h:2*h})
function face(name){
  if(name==='阿橘')return rect(0,0,40,40,9,'#ffd295')+
    circle(20,23,13,'#ff793b')+shape('M18 12Q9 10 11 5Q19 4 21 12M21 12Q22 3 31 7Q28 14 21 12',moss)+
    circle(15,22,1.4,ink)+circle(25,22,1.4,ink)+line('M18 25Q20 28 22 25',ink,1.45)+circle(11.4,25,1.7,'#f6582b')+circle(28.6,25,1.7,'#f6582b')
  if(name==='小满')return rect(0,0,40,40,9,'#315c4f')+
    Array.from({length:7},(_,i)=>circle(20+9.5*Math.cos(i*.8976),19+9.5*Math.sin(i*.8976),5.7,paper)).join('')+
    circle(20,19,8.1,'#ffd166')+circle(17.3,18,1.1,ink)+circle(22.7,18,1.1,ink)+line('M18 21Q20 23 22 21',ink,1)
  if(name==='简宁')return rect(0,0,40,40,9,'#abccee')+
    shape('M6 27Q6 11 21 8Q32 7 33 18Q32 33 16 33Q9 32 6 27',blue)+
    circle(14,20,5.1,'#fff')+circle(24,18,5.3,'#fff')+circle(15.8,20,1.7,ink)+circle(25.6,18,1.7,ink)+
    shape('M17 23L25 21L22 27Z','#ffb648')+line('M9 12L8 6M13 9L14 5',blue,2)
  return rect(0,0,40,40,9,'#383353')+circle(30,9,3.6,'#ff886b')+
    rect(5,13,30,19,3.7,paper)+rect(12,9,11,6,2,paper)+rect(7.5,16.4,5,2,1,ink)+
    circle(23,22,7.7,blue)+circle(23,22,5,'#73ccd5')+circle(21,20,1.65,paper)
}
function view(){
  // One view through an archway, built from coloured paper shapes.
  const defs='<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#668dbc"/><stop offset=".55" stop-color="#ffb783"/><stop offset="1" stop-color="#fff0bd"/></linearGradient><linearGradient id="bay" x2="0" y2="1"><stop stop-color="#ffb695"/><stop offset="1" stop-color="#257a94"/></linearGradient></defs>'
  let img=defs+rect(0,0,237,150,0,'url(#sky)')+circle(146.5,65,20,'#fff3b9')+
    shape('M42 91L66 74L80 76L96 67L122 79L144 77L157 71L169 67L191 70L210 62L212 101L46 103Z','#967d91')+
    shape('M20 90L57 80L66 83L85 80L112 86L137 82L166 85L199 68L212 90L215 100L16 109Z','#485e82')+
    rect(0,89,237,61,0,'url(#bay)')+line('M119 91h60M138 95h26M107 100h44M136 107h20M124 114h36M137 120h12M116 130h39M132 134h27','#ffe7af',1.5)+
    line('M62 96h16M39 108h31M167 110h26M52 122h24M87 135h24M180 126h29M90 104h25','#fcd6af',1.1)+
    line('M106 46Q111 44 114 49Q115 44 121 43M90 54Q94 53 96 56Q98 52 101 52','#31324d',1.55)+
    shape('M79 111L106 111L103 116H84Z','#283052')+line('M93 86V112','#283052',1.2)+
    shape('M91 89V109L81 109Z','#fffae5')+shape('M95 94L104 109H95Z','#f27755')+
    shape('M0 0H237V150H202V83A81 81 0 0 0 40 83V150H0Z','#c98463')+
    shape('M0 0H237V150H217V83A91 91 0 0 0 35 83V150H0Z','#6b4c54')+
    shape('M0 0H87Q21 26 22 84V150H0ZM237 0H170Q226 19 226 82V150H237Z','#382f48')+
    shape('M0 150V121Q18 116 24 124Q31 114 43 123Q48 118 55 128Q63 124 71 139L100 150Z','#243846')+
    shape('M237 150V98Q218 98 211 112Q205 104 198 121Q186 114 181 131Q174 121 165 147L155 150Z','#20333e')+
    line('M50 138L38 113M41 121L32 120M42 129L46 115M188 132L195 109M190 125L184 118M193 116L201 110','#263745',3)
  for(let i=0;i<100;i++){
    const x=(i*25.847+5)%222,y=90+(i*i*18.535+1)%55
    if(x<64||x>172||x>79&&x<107&&y<119)continue
    img+=rect(x,y,1+i%5,.6,0,i%3===0?'#578194':'#fdd6ac','opacity=".65"')
  }
  return clip('club-photo',0,0,237,150,13,img)
}
function codeCard(){
  // Pure geometry, not encoded: no URL, data, timing or error correction.
  return rect(0,0,150,142,13,white)+group(31.5,14,'<g transform="scale(.75)">'+mockCode()+'</g>')+
    text(75,126,'示例图案 · 不可扫',12,'#596371',500,'middle')
}
const groups=[
  ['16:32',[
    ['阿橘',['周日扫街，手机也能参加吗？']],
    ['我',['当然！这次只练一件事：','用前景给画面加个框。'],'阿橘：手机也能参加吗？'],
    ['我','photo'],
    ['小满',['@阿橘 我也用手机，一起呀。']],
    ['阿橘',['懂了！找个拱门当画框。']]
  ]],
  ['16:39',[
    ['简宁',['集合点还是老地方吗？']],
    ['我',['改到白鹭巷 18 号西门。','下午四点见，别去北门啦。']],
    ['小满',['下雨也去吗？']],
    ['我',['小雨照常，暴雨会改期。','上午十点前我在群里通知。']]
  ]],
  ['16:46',[
    ['阿橘',['报名码是 P7F-26 吗？']],
    ['我',['是的，P7F-26。','到场后出示这张图就行。']],
    ['我','code'],
    ['简宁',['拍完能把大合照发出去吗？']],
    ['我',['先问过入镜的朋友。不同意的，','就换一张不露脸的。']],
    ['小满',['我来整理路线和练习清单。']],
    ['阿橘',['好，那我去充电啦！']]
  ]]
]
const width=s=>[...s].reduce((n,c)=>n+(c.charCodeAt(0)>127?16:c===' '?4:c==='@'?16:c==='-'?6:10),0)
function compose(){
  const expected={width:780,height:1688,top:HEAD*2,bottom:FOOT*2,faces:[],names:[],messages:[],extra:[],sections:[]}
  const {faces,names,messages,extra,sections}=expected
  let y=6,body=''
  const ref=(kind,x,y,w,h)=>extra.push({kind,...x2(x,y,w,h)})
  ref('group',104,49,182,29)
  for(const [when,batch] of groups){
    const start=(HEAD+y)*2
    body+=text(195,y+18,when,12,'#697483',400,'middle')
    y+=33
    for(const [who,lines,quote] of batch){
      const i=messages.length+1,me=who==='我',ax=me?336:14,by=y+(me?0:19)
      const isPhoto=lines==='photo',isCode=lines==='code'
      const w=isPhoto?237:isCode?150:Math.ceil(Math.max(...lines.map(width)))+26
      const h=isPhoto?150:isCode?142:lines.length>1?66:42
      const x=me?326-w:64
      if(x<52||x+w>352)throw new Error('Oversize message '+i)
      body+=group(ax,y,face(who))
      faces.push({i,name:who,...x2(ax,HEAD+y,40,40)})
      if(!me){
        body+=text(x+2,y+12,who,12,'#5b697c',400)
        names.push({i,name:who,...x2(x,HEAD+y-1,29,17)})
      }
      const inner=isPhoto?view():isCode?codeCard():rect(0,0,w,h,14,me?'#beefd6':white)+lines.map((s,j)=>text(13,27+24*j,s)).join('')
      body+=group(x,by,inner)
      const Y=by+HEAD
      if(quote){
        body+=group(326-185,by+h+5,rect(0,0,185,31,8,'#e1e6eb')+text(10,20,quote,13,'#566274'))
        ref('quoteName',149,Y+h+8,30,22)
      }
      if(i===4)ref('mention',x+11,Y+7,52,27)
      if(i===7)ref('location',x+44,Y+7,125,27)
      if(i===10||i===11)ref('ticketNumber',x+13+(i===10?68:48)-2,Y+7,55,27)
      if(isCode)ref('code',x+22.5,Y+5,105,105)
      const end=by+h+(quote?36:0)
      messages.push({i,who,y:(HEAD+y)*2,h:(end-y)*2,bubble:x2(x,Y,w,h)})
      y=end+19
    }
    sections.push({start,end:(HEAD+y-8)*2,when})
  }
  const total=y+HEAD+FOOT
  const offsets=[0,Math.round((total-H)*.493),total-H]
  expected.offsets=offsets.map(y=>y*2);expected.targetHeight=2*total
  const keep=(first,last)=>({start:messages[first-1].y-14,end:messages[last-1].y+messages[last-1].h+14})
  expected.questions=[keep(1,3),keep(8,9),keep(13,14)]
  return {expected,body,offsets,total}
}
function writeClub(out){
  const {expected,body,offsets,total}=compose();
  for(const [i,offset] of offsets.entries()){
    const area=clip('club-body',0,HEAD,W,H-HEAD-FOOT,0,group(0,HEAD-offset,body));
    const frame=svg(W,H,rect(0,0,W,H,0,bg)+area+chrome('16:51',H,'周末摄影社（4）'));
    fs.writeFileSync(path.join(out,'club-'+(i+1)+'.svg'),frame,{flag:'wx'});
  }
  fs.writeFileSync(path.join(out,'club-geometry.json'),JSON.stringify(expected,null,2)+'\n',{flag:'wx'});
}
module.exports={writeClub};
