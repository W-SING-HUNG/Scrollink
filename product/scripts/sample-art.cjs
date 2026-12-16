/* Drawing source for the fictional dinner chat, riverside article and ticket.
 * Run: node product/scripts/sample-art.cjs <new-output-directory>
 * Produces original SVG drawings and reference geometry, without touching
 * the pre-rendered WebP files. Presentation is affected by installed fonts.
 */
const fs = require('node:fs');
const path = require('node:path');
const W = 390, H = 844, HEAD = 88, FOOT = 78, AREA = H-HEAD-FOOT;
const FONT='Noto Sans CJK SC', LATIN='DejaVu Sans';
const ink='#191b27';
function group(x,y,body,more='') { return '<g transform="translate('+x+' '+y+')" '+more+'>'+body+'</g>'; }
function rect(x,y,w,h,r,fill,a=''){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" '+a+'/>';}
function circle(x,y,r,fill,a=''){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" '+a+'/>';}
function shape(d,fill,stroke='none',weight=1){return '<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+weight+'" stroke-linecap="round" stroke-linejoin="round"/>';}
function line(d,stroke=ink,s=1.7){return shape(d,'none',stroke,s);}
function text(x,y,label,size=16,fill=ink,weight=400,anchor='start',font=FONT){return '<text font-family="'+font+'" font-weight="'+weight+'" x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" text-anchor="'+anchor+'">'+label+'</text>';}
function svg(w,h,s){return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+w*2+'" height="'+h*2+'" viewBox="0 0 '+w+' '+h+'">'+s+'</svg>');}
function clip(id,x,y,w,h,r,inside){return '<defs><clipPath id="'+id+'">'+rect(x,y,w,h,r,'white')+'</clipPath></defs><g clip-path="url(#'+id+')">'+inside+'</g>';}
const white='#ffffff';
function avatar(tag) {
  const brown='#362119';
  const eyes = (x,y,gap,c=brown) => circle(x-gap/2,y,1.45,c)+circle(x+gap/2,y,1.45,c);
  if (tag==='柚子') {
    return rect(0,0,40,40,11,'#ffbd4b') +
      shape('M5 23L6 7Q7 4 15 11Q20 9 25 11Q33 4 34 7L35 23C38 39 2 39 5 23Z','#fff9ef') +
      shape('M6 20L6 7Q7 4 15 11Q17 10 20 10Q17 17 6 20Z','#ff7144')+
      shape('M23 10L25 11Q32 5 34 7L34 16Q28 17 23 10Z','#2b3543')+
      shape('M8 14L8 9L12 12ZM29 12L32 9L32 14Z','#ffbcbe')+
      eyes(20,22,13)+line('M18 24L20 25L22 24M20 25Q19 29 16 26M20 25Q21 29 24 26',brown,1.15)+
      line('M5 25L10 25M30 25L35 25M6 28L10 27M30 27L34 28',brown,1);
  }
  if(tag==='栗团'){
    return rect(0,0,40,40,11,'#7abcc1')+
      circle(11,12,6,brown)+circle(29,12,6,brown)+
      shape('M6 24Q6 9 20 9Q34 9 34 24Q34 35 20 35Q6 35 6 24Z','#c57738')+
      shape('M11 25Q11 20 20 20Q29 20 29 25Q29 31 20 31Q11 31 11 25Z','#ffebc3')+
      eyes(20,19,12)+rect(16.5,21,7,4,2,brown)+line('M20 25L20 27M17 27Q20 29 23 27',brown,1.1)+
      circle(10,23,1.5,'#e89064')+circle(30,23,1.5,'#e89064');
  }
  return rect(0,0,40,40,11,'#6578e8')+
    shape('M10 18C2 1 13 0 18 14L21 14C22 -2 35 0 29 17C39 27 30 36 20 36C8 36 0 28 10 18Z',white)+
    line('M12 13Q11 11 11 9M26 13L27 8','#ff979e',2.5)+
    eyes(20,23,11)+circle(10,26,2,'#ffb1a7')+circle(30,26,2,'#ffb1a7')+
    line('M18.5 26L21.5 28.5M21.5 26L18.5 28.5',brown,1.2);
}
function status(time,c=ink){
  return text(31,29,time,15,c,700,'start',LATIN)+
    [4,6.5,9,11.5].map((h,i)=>rect(283+i*4.4,28-h,3.1,h,.9,c)).join('')+
    line('M305 19Q312.5 13 320 19M308 22.3Q312.5 18 317 22.3',c,2.25)+
    shape('M309.8 25.1Q312.5 22.5 315.2 25.1L312.5 28.5Z',c)+
    rect(326,16,24,12,3.5,'none','stroke="'+c+'" stroke-opacity=".48"')+
    rect(328,18,19,8,2,c)+rect(351.5,19.9,1.6,4.2,.8,c);
}
function chrome(time,total=H,title='成都干饭小队（3）'){
  const tail=total-FOOT;
  return rect(0,0,W,HEAD,0,'#f8f9fc') + status(time) +
    line('M24,55L15,64L24,73',ink,2.25)+text(195,70,title,17,ink,700,'middle')+
    circle(350,64,1.9,ink)+circle(357,64,1.9,ink)+circle(364,64,1.9,ink)+
    rect(0,HEAD-.5,W,.5,0,'#d3d6de')+
    group(0,tail,rect(0,0,W,FOOT,0,'#f8f9fc')+rect(0,0,W,.5,0,'#d3d6de')+
    rect(47,9,255,38,15,white,'stroke="#e8ebf1"')+
    circle(26,28,12,'none','stroke="'+ink+'" stroke-width="1.6"')+line('M23 26Q25 28 23 30M26 23Q30 28 26 33M29 20Q36 28 29 36',ink,1.45)+
    circle(325,28,12,'none','stroke="'+ink+'" stroke-width="1.6"')+circle(321,25,1.4,ink)+circle(329,25,1.4,ink)+line('M320 31Q325 37 330 31',ink,1.65)+
    circle(362,28,12,'none','stroke="'+ink+'" stroke-width="1.6"')+line('M356 28L368 28M362 22L362 34')+
    rect(129,65,132,4.5,2.25,ink));
}
function card(){
  const map = rect(0,0,228,112,0,'#e9f0e8')+
    shape('M0 30L40 31L52 5L86 5L97 47L63 71L50 88L0 80Z','#c6e4bb')+
    shape('M178 47L228 26L228 112L205 112L185 98L170 71Z','#c5e6c0')+
    shape('M9 112C56 87 55 75 95 80S125 86 148 65S173 21 218 0L228 0V14C185 25 187 50 163 76S126 108 94 98S59 107 43 112Z','#9ad4f6')+
    line('M5 0L34 112M25 0L39 49M90 0L103 63M223 32L165 55L181 112M198 40L223 106M110 26L147 21L160 49M126 90L141 112M0 56L96 36M34 98L76 49M66 58L85 67M107 80L120 108',white,3.5)+
    line('M0 27L49 19L112 6L136 112M55 -4L80 112M0 90L228 32M167 0L197 112','#fff',6.5)+
    line('M0 28L49 20L112 7L136 113M0 90L228 32','#ffd584',3.6)+
    text(9,68,'南巷公园',9,'#50886c')+text(178,99,'锦桥',9,'#578364')+
    circle(72,85,5,'#4f8dec','stroke="white" stroke-width="2"')+
    circle(72,85,11,'#4f8dec','opacity="0.2"')+
    shape('M126 60Q114 46 114 39A12 12 0 1 1 138 39Q138 46 126 60Z','#f0573e','white',1.5)+
    circle(126,39,4.5,white);
  return clip('venue',0,0,228,171,15,rect(0,0,228,171,15,'#fff')+
    group(0,59,map)+text(13,25,'巷口火锅 · 露台店',15,ink,700)+text(13,45,'南巷 12 号，三楼',12,'#6d7483'));
}
const recipe = [
  ['time','今天 12:06'],
  ['柚子','刚到成都，晚上吃什么呀？'],
  ['我','我投这家一票！'],
  ['我','photo'],
  ['栗团','我隔着屏幕都闻到香味了'],
  ['柚子','终于有人记得我不吃辣了！'],
  ['我','六点半，靠窗的位置订好啦'],
  ['柚子','发个定位，我坐地铁过来'],
  ['我','map'],
  ['我','从 B 口出来，过桥就是了'],
  ['栗团','早到的话，报谁的名字？'],
  ['我','报小满，订座号是 A0618'],
  ['栗团','A0618，记下了'],
  ['time','今天 18:06'],
  ['柚子','我到啦，你俩在哪儿？'],
  ['栗团','往桥下看！'],
  ['我','举着冰粉的那两个就是我们'],
  ['柚子','看见了！给我留一碗！'],
];
function chat(photoURI){
  let s='',y=8;
  const faces=[];
  for(const [who,what] of recipe){
    if(who==='time'){s+=text(195,y+21,what,12,'#777f92',400,'middle');y+=39;continue;}
    const me=who==='我';
    const x=me?336:14, bubbleY=y+(me?0:19);
    const labelW = [...what].reduce((n,c)=>n+(c.charCodeAt(0)>127?16:c===' '?3.75:9.4),0);
    const size = what==='map' ? [228,171] : what==='photo'?[234,156]:[Math.ceil(labelW)+26,42];
    const bx=me?326-size[0]:64;
    if (bx<52 || (!me && bx+size[0]>354)) throw new RangeError('Message too wide: '+what);
    s+=group(x,y,avatar(who));
    faces.push({name:who,x:x*2,y:2*(HEAD+y),w:80,h:80});
    if(!me) s+=text(bx+2,y+12,who,12,'#5d697c',400);
    const inside = what==='photo'?clip('dinner',0,0,...size,15,'<image x="0" y="0" width="234" height="156" xlink:href="'+photoURI+'" />'):
      what==='map'?card():
      rect(0,0,...size,15,me?'#bcecd5':white)+text(13,27,what);
    s+=group(bx,bubbleY,inside);
    y=bubbleY+size[1]+18;
  }
  return {body:s,height:y,faces};
}
function dinner(out){
 const art=fs.readFileSync(path.join(__dirname,'../../docs/hotpot.svg'));
 const result=chat('data:image/svg+xml;base64,'+art.toString('base64'));
 const total=result.height+HEAD+FOOT;
 const starts=[0,Math.floor((total-H)*.49),total-H];
 function scene(h,top,time,name){
   const content=clip('chat',0,HEAD,W,h-HEAD-FOOT,0,group(0,HEAD-top,result.body));
   const pix=svg(W,h,rect(0,0,W,h,0,'#eef1f5')+content+chrome(time,h));
   fs.writeFileSync(path.join(out,'demo-'+name+'.svg'),pix,{flag:'wx'});
 }
 for(let i=0;i<3;i++)scene(H,starts[i],'18:12',i+1);
 scene(total,0,'18:12','long');
 const data={width:2*W,height:2*H,top:2*HEAD,bottom:2*FOOT,targetHeight:2*total,offsets:starts.map(v=>2*v),faces:result.faces};
 fs.writeFileSync(path.join(out,'dinner-geometry.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
module.exports={W,H,HEAD,FOOT,FONT,LATIN,ink,white,group,rect,circle,shape,line,text,svg,clip,chrome,mockCode};
if(require.main===module){
 if(process.argv.length!==3)throw Error('Pass one new output directory (must not exist).');
 const out=path.resolve(process.argv[2]);
 fs.mkdirSync(out);
 dinner(out);
 additional(out);
 require('./sample-club.cjs').writeClub(out);
 console.log('Generated fictional sample vectors: '+out);
}

// Additional sources exercise body text on a dark canvas and a single ticket.
// All illustrations and map marks are drawn here. They are not real venues.
function riverArt(){
 const sky='<defs><linearGradient id="sky" x1=".5" x2=".5" y1="0" y2="1"><stop stop-color="#404590"/><stop offset=".53" stop-color="#e08794"/><stop offset=".8" stop-color="#ffc079"/></linearGradient><linearGradient id="river" x1=".5" x2=".5" y1="0" y2="1"><stop stop-color="#b67495"/><stop offset="1" stop-color="#39377e"/></linearGradient></defs>';
 const city = (x,base,w,h,n)=> {
   let s=rect(x,base-h,w,h,0,n%2?'#3c376b':'#4e437a');
   for(let i=0;i<w/5-1;i++)for(let j=0;j<h/6-1;j++)if((i*3+j+n)%5===0)s+=rect(x+3+i*5,base-h+3+j*5,2,2,.6,'#ffdb98');
   return s;
 };
 return sky+rect(0,0,352,185,0,'url(#sky)')+
   circle(243,77,29,'#ffdc97')+circle(243,77,39,'#ffdb8a','opacity=".14"')+
   [[45,39],[83,12],[122,24],[111,64],[171,40],[230,20],[274,38],[309,20],[193,21],[64,49],[27,11],[202,51]].map(([x,y],i)=>circle(x,y,i%3?.78:1.16,'#ffe39e')).join('')+
   line('M139 34Q144 34 147 39Q149 34 155 34M161 48Q165 48 167 51Q169 47 173 47','#262247',1.4)+
   shape('M0 92L45 76L64 85L113 70L139 85L160 74L199 90L222 78L255 91L289 71L313 80L352 61V130H0Z','#8d5881')+
   [42,56,42,75,57,50,33,29,37,26,18,14,10,23,30,16,25,43,55,48,60,79,41].map((h,i)=>city(i*16,123,17,h,i)).join('')+
   rect(0,122,352,63,0,'url(#river)')+
   [134,139,146,149,155,159,165,169,173,179,182].map((y,i)=>rect(229-i*2+(i%4)*4,y,18+3*i,2,1,'#ffa58c','opacity=".76"')).join('')+
   Array.from({length:68},(_,i)=>rect((77*i+9)%351,128+((i*17)%55),4+i%14,1.2,.5,i%3?'#5b5098':'#ce89a3')).join('')+
   shape('M-10 115C61 120 118 91 173 93C242 90 286 116 364 111L364 146L345 147C345 111 282 111 282 147L267 147C267 87 194 94 194 146L170 146C170 96 90 100 90 145L72 145C72 111 2 112 3 146L-10 146Z','#201e45')+
   line('M-10 113C61 118 118 89 173 91C242 88 286 114 364 109','#f7b580',2.4)+
   [[26,112],[72,107],[128,95],[173,90],[218,94],[269,103],[320,108]].map(([x,y])=>line('M'+x+' '+y+'v-16','#29233f',2)+circle(x,y-17,2.8,'#ffe4a5')+circle(x,y-17,6,'#ffe4a5','opacity=".15"')).join('')+
   shape('M0 167Q40 143 84 177L140 185H0ZM352 138Q305 147 280 177L222 185H352Z','#211e42')+
   shape('M0 33Q21 40 27 39Q50 39 60 53L39 48Q46 57 51 66L28 56L35 79L20 62Q25 84 10 91L0 89Z','#28244b');
}
function article(){
 const color='#f3f1ee',paper='#191b22',muted='#adb3c1',accent='#ffc681';
 const pieces=[
  ['17:10','从一间旧书店出发',[
   '离开地铁站，先别急着往河边走。拐进',
   '梧桐树下的小巷，旧书店门外摆着几只',
   '木箱。花十分钟翻翻旧杂志，选一张最',
   '喜欢的封面，拍下今天的第一种颜色。',
   '',
   '如果店门关着，就沿着墙上的树影走。',
   '天还很亮，时间也充裕。']],
  ['17:35','在桥下听一首歌',[
   '穿过巷口，顺着水声下台阶。沿河一直',
   '走到拱桥下面，找块石头坐一会儿。桥',
   '洞像一个大音箱，自行车铃和脚步声都',
   '带着回音，像是给整条河打拍子。',
   '',
   '带上耳机也行。放一首平常只在通勤时',
   '听的歌，看看它和傍晚合不合拍。']],
  ['18:00','等水面变成金色',[
   '桥东有一段低矮的平台。天气晴时，夕',
   '阳会顺着楼房之间的缝隙落到水里。把',
   '手机放低一点，让水面的光占画面大半。',
   '',
   '如果恰好是阴天，就试着找一盏先亮起',
   '来的灯。它的倒影在脚下晃来晃去，比',
   '天空更早告诉你，夜晚来了。']],
  ['18:30','从河的另一侧回来',[
   '过桥后走右边那条小路。回头看刚才坐',
   '过的地方，可能已经换了一对散步的人。',
   '这时不必再找景点，选家有窗户的小店，',
   '点一碗热汤，一边吃一边看天色慢慢暗。',
   '',
   '想多走一段，就顺着亮灯的方向，绕到',
   '下一座桥再回来。']],
  ['19:10','给这段路取个名字',[
   '回到出发的巷口，翻翻相册里的照片。',
   '今天是橘色的，还是深蓝色的？选三张',
   '排在一起，给这条小路起个自己的名字。',
   '',
   '下次再来，换个时间出门，同一条路就',
   '有了完全不同的走法。']],
 ];
 let y=405;
 let content=group(19,23,clip('skyview',0,0,352,185,14,riverArt()))+
   text(19,245,'城市漫步  /  黄昏篇',13,accent,700)+
   text(19,287,'沿河散步，把黄昏走完',26,color,700)+
   text(19,316,'一条路，五个可以慢下来的地方。',16,'#c2c7d2')+
   text(19,355,'图文  ·  小满',14,muted)+text(370,355,'约 2 小时',14,muted,400,'end')+
   rect(19,379,352,1,0,'#353843');
 for(const [clock,title,lines] of pieces){
   content+=rect(19,y,62,29,8,'#423527')+text(50,y+20,clock,14,accent,700,'middle',LATIN)+text(93,y+22,title,20,color,700);
   y+=61;
   for(const row of lines){
     if(row.length>20)throw new Error('Adjust line breaks: '+row);
     if(row)content+=text(19,y,row,17,'#dde0e7');
     y+=row?29:12;
   }
   y+=26;
 }
 content+=rect(19,y-6,352,1,0,'#353843')+text(195,y+29,'散步笔记  ·  原创示例',13,muted,400,'middle');
 y+=61;
 const head=rect(0,0,W,HEAD,0,'#21232b')+status('19:18',color)+
   line('M24,55L15,64L24,73',color,2.2)+text(195,70,'散步笔记',17,color,700,'middle')+
   line('M348 54H362V74L355 69L348 74Z',color,1.7)+rect(0,HEAD-.5,W,.5,0,'#474958');
 const foot=group(0,H-FOOT,rect(0,0,W,FOOT,0,'#21232b')+rect(0,0,W,.5,0,'#484c58')+
   rect(17,9,209,35,18,'#303440')+text(33,32,'写点想法…',14,muted)+
   line('M258 36L248 26C240 16 252 11 258 19C264 11 276 16 268 26Z',color,1.8)+
   line('M294 17H317V32H306L300 37V32H294Z',color,1.8)+
   line('M342 24V36H362V24M352 29V14M346 20L352 14L358 20',color,1.8)+
   rect(129,65,132,4.5,2.25,white));
 const offsets=[0,Math.floor((y-AREA)*.32),Math.ceil((y-AREA)*.68),y-AREA];
 const capture=top=>svg(W,H,rect(0,0,W,H,0,paper)+clip('page',0,HEAD,W,AREA,0,group(0,HEAD-top,content))+head+foot);
 return {capture,offsets,expected:{width:2*W,height:2*H,top:2*HEAD,bottom:2*FOOT,targetHeight:(y+HEAD+FOOT)*2,offsets:offsets.map(x=>2*x)}};
}
function mockCode(){
 // Layout only: no text, destination, version payload, valid timing or error correction.
 let cells=rect(-12,-12,140,140,8,white);
 for(let x=0;x<29;x++)for(let y=0;y<29;y++){
    if((x<8&&y<8)||(x>=21&&y<8)||(x<8&&y>=21))continue;
    if(((x*31+y*37+x*y+((x*y*17)%19))%11)<5)cells+=rect(x*4,y*4,4,4,0,'#10182d');
 }
 for(const [x,y] of [[0,0],[22,0],[0,22]])cells+=rect(x*4,y*4,28,28,0,'#10182d')+rect(x*4+4,y*4+4,20,20,0,white)+rect(x*4+8,y*4+8,12,12,0,'#10182d');
 return cells;
}
function ticket(){
 const blue='#20296a',yellow='#ffdf89',red='#ec5936',cream='#fff9ec',bg='#e9eaf0';
 const guide=(y,label,val)=>text(41,y,label,14,'#646976') + text(349,y,val,15,ink,700,'end');
 const icon=shape('M303 35L312 65L344 54L320 79L348 97L314 96L312 129L300 100L269 115L288 87L260 69L294 70Z',yellow);
 let top=rect(0,0,350,182,0,blue)+
    circle(332,112,110,red)+circle(343,126,77,yellow)+circle(363,142,56,blue)+
    circle(215,41,2,cream)+circle(194,69,1.6,cream)+circle(213,120,2.8,cream)+circle(68,145,2.3,cream)+
    group(-47,-2,icon)+shape('M215 28L219 39L231 42L219 45L215 57L212 45L199 42L212 39Z',cream)+
    text(21,35,'N I G H T   C I N E M A',12,yellow,700,'start',LATIN)+
    text(18,90,'河边放映夜',33,cream,700)+text(20,126,'露天电影  ·  单人入场票',15,cream)+
    Array.from({length:22},(_,i)=>rect(7+i*16,162,9,6,1.5,cream)).join('');
 const content=rect(0,0,W,H,0,bg)+status('18:18')+
    line('M24 55L15 64L24 73',ink,2.25)+text(195,70,'我的票夹',17,ink,700,'middle')+
    rect(20,101,350,662,20,cream)+group(20,101,clip('film',0,0,350,182,20,top)+rect(0,170,350,12,0,blue))+
    guide(320,'时间','周六  19:30 至 21:00')+guide(354,'地点','河岸草坪 · 西入口')+
    rect(41,374,308,1,0,'#e4dfd4')+guide(407,'观众','小满')+guide(442,'票号','YN-0618-2437')+
    shape('M38 478H352','none','#c3bbae',1).replace('/>',' stroke-dasharray="5 5"/>')+circle(20,478,12,bg)+circle(370,478,12,bg)+
    group(137,515,mockCode())+
    text(195,680,'入场码  7316  0942',17,ink,700,'middle')+
    rect(112,704,166,30,15,'#fff0d2')+text(195,724,'虚构样票 · 无法核销',13,'#864212',700,'middle')+
    rect(129,H-13,132,4.5,2.25,ink);
 return svg(W,H,content);
}
function additional(out){
 const walk=article();
 for(const [i,top] of walk.offsets.entries())
   fs.writeFileSync(path.join(out,'walk-'+(i+1)+'.svg'),walk.capture(top),{flag:'wx'});
 fs.writeFileSync(path.join(out,'ticket.svg'),ticket(),{flag:'wx'});
 const data={article:walk.expected,ticket:{width:2*W,height:2*H,qr:{x:274,y:1030,w:232,h:232}}};
 fs.writeFileSync(path.join(out,'article-ticket-geometry.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
