/**
 * Original procedural cast, independent of the subject's source pixels.
 * A role is one immutable scalar so history, off-crop anchors and previews
 * cannot disagree over mutable child fields. The name is never HTML.
 */
export const CAST_PACKS=['动物岛','夜宵档','像素城']
export const CAST_PROPS=['无配饰','墨镜','王冠','耳机','蝴蝶结','爱心','闪耀']
export const CAST_TONES=['原配色','珊瑚','杏黄','青柠','薄荷','晴空','香芋','莓粉','夜色']
const grounds=['','#ffac9d','#ffda80','#d8ea86','#96e2ce','#95ccff','#c7b4fb','#ffc0dc','#2a2b4e']
const members=[
  ['团团',4],['橘仔',5],['兔丁',6],['阿福',7],['小麦',2],['泡芙',1],['小青',3],['年糕',5],
  ['蛋宝',5],['饭团',2],['薯条',4],['芋圆',6],['吐司',7],['莓莓',5],['小笼',1],['西瓜',3],
  ['小电',8],['蘑菇',4],['阿啵',6],['章鱼',8],['星仔',5],['蝙蝠',7],['啾啾',8],['小鲸',2],
]
export const CAST_NAMES=members.map(([label])=>label)
const tag=/^[A-Z]{1,4}$/
const namePattern=/^[\p{L}\p{N}_·-]{0,4}$/u
export function validRoleName(value) {
  return typeof value==='string'&&value.length<=8&&namePattern.test(value)
}
export function createRole(alias,index,{tone=0,name='',caption=true,pin=false,prop=0}={}){
  if(typeof alias!=='string'||!tag.test(alias)||!Number.isInteger(index)||!members[index]||
     !Number.isInteger(tone)||grounds[tone]==null||!Number.isInteger(prop)||!CAST_PROPS[prop]||
     !validRoleName(name)||typeof caption!=='boolean'||typeof pin!=='boolean')return ''
  return [alias,index,tone,Number(caption)+2*Number(pin),name].join(':')+(prop?':'+prop:'')
}
export function sanitizeRole(raw){
  if(typeof raw!=='string'||!raw||raw.length>24)return ''
  const [alias,i,t,c,n,acc]=raw.split(':')
  return createRole(alias,Number(i),{tone:Number(t),caption:!!(Number(c)&1),pin:!!(Number(c)&2),prop:Number(acc||0),name:n})===raw?raw:''
}
export function roleInfo(raw){
  if(!sanitizeRole(raw))return null
  const [alias,i,t,c,name,acc]=raw.split(':')
  return {alias,index:Number(i),tone:Number(t),caption:!!(Number(c)&1),pin:!!(Number(c)&2),prop:Number(acc||0),name,label:name||members[i][0]}
}
export function roleLabel(mask){return roleInfo(mask?.role)?.label||''}

const ink='#292035',paper='#fff9ed',blush='#ff8e84',orange='#ff9049',sun='#ffda54',mint='#57c695'
function brushes(c){
  c.lineJoin='round';c.lineCap='round'
  const color=(path,fill,outline=ink,pen=3.2)=>{
    if(fill){c.fillStyle=fill;c.fill(path)}
    if(outline){c.strokeStyle=outline;c.lineWidth=pen;c.stroke(path)}
  }
  const p=(d,...style)=>color(new Path2D(d),...style)
  const line=(d,stroke=ink,width=3)=>p(d,null,stroke,width)
  function oval(x,y,w,h,fill,stroke=ink,pen,rot=0){
    const path=new Path2D();path.ellipse(x,y,w,h,rot,0,Math.PI*2);color(path,fill,stroke,pen)
  }
  const dot=(x,y,r,col=ink)=>oval(x,y,r,r,col,null)
  function cheeks(x,y,spread,col=blush){
    for (const sign of [-1,1])oval(x+sign*spread,y,5.4,3.6,col,null)
  }
  function eyes(x,y,spread,style=0,col=ink){
    for(const dir of [-1,1]){
      const px=x+dir*spread
      if(style===1&&dir===1||style===2){
        line('M'+(px-4)+' '+(y+1)+'q4 -7 8 0',col,3.6)
      }else if(style===3){
        line('M'+(px-3)+' '+y+'h6',col,3.8)
      }else{
        oval(px,y,3.5,5.2,col,null)
        dot(px-.6,y-2,1.15,'#fff')
      }
    }
  }
  return {p,line,oval,dot,cheeks,eyes}
}

// Hand-drawn silhouettes at 96 units. No system emoji or external fonts.
function animal(c,index){
  const {p,line,oval,dot,cheeks,eyes}=brushes(c)
  switch(index){
    case 0:{ // panda with bright leaf
      oval(22,26,13,14,ink);oval(74,26,13,14,ink)
      p('M12 48Q15 18 48 18T84 48Q94 83 48 84Q2 83 12 48Z',paper)
      for(const d of [-1,1]){
        oval(48+d*17,49,10,13,ink,null,0,-d*.55)
        dot(48+d*15,46,3,'white')
      }
      cheeks(48,65,24)
      oval(48,58,4,3,ink,null);line('M43 64Q48 70 53 64')
      p('M48 20Q42 6 29 8Q34 24 48 20Q51 5 67 6Q66 21 48 20Z',mint,ink,2.8)
      break
    }
    case 1:{ // striped cat
      p('M14 40L14 12Q16 5 24 10L38 21Q48 19 58 21L72 10Q80 5 82 12L82 40Q98 84 48 84Q-2 84 14 40Z',orange)
      p('M20 31L20 18L32 26ZM76 31L76 18L64 26Z','#ffcaad',null)
      p('M10 57Q18 66 33 58Q48 49 63 58Q78 66 86 57Q84 83 48 83Q12 83 10 57Z',paper,null)
      line('M37 25l3 8M48 24v9M59 25l-3 8M13 46l8 3M83 46l-8 3','#b35a32',4)
      eyes(48,48,15,1);cheeks(48,58,22,'#ff9883')
      p('M44 56L48 60L52 56Z',ink,ink,2)
      line('M48 60q-5 10-11 3M48 60q5 10 11 3M9 59L3 58M11 64L4 67M87 59L93 58M85 64L92 67',ink,2.6)
      break
    }
    case 2:{
      p('M23 39Q13 6 28 5Q41 4 43 33L55 33Q58 4 72 7Q86 10 73 40Q86 48 85 62Q84 85 48 85Q12 85 11 62Q10 49 23 39Z',paper)
      line('M29 16Q29 23 33 33M69 17Q69 24 65 33','#ffadab',6.5)
      cheeks(48,65,22,'#ffaeaa');eyes(48,55,14)
      line('M44 61L52 67M52 61L44 67')
      p('M75 33Q64 20 59 28Q55 36 71 39Q79 53 85 45Q91 36 75 33Z','#ee5365',ink,2.5)
      dot(73,36,3.2,ink)
      break
    }
    case 3:{ // puppy
      p('M19 41Q19 16 48 16T77 41Q94 83 48 84Q2 83 19 41Z','#ffe1a4')
      p('M30 19Q7 13 5 46Q6 60 18 57Q26 51 30 19ZM66 19Q89 13 91 46Q90 60 78 57Q70 51 66 19Z','#a6674b')
      oval(48,64,22,14,paper,null)
      eyes(48,45,14,2);cheeks(48,55,21)
      p('M42 65Q42 80 48 80Q54 80 54 65Z','#f36a74',ink,2.6)
      oval(48,56,6.5,4.3,ink,null)
      line('M48 59V62Q44 69 39 63M48 62Q52 69 57 63')
      dot(46,55,1.4,paper);break
    }
    case 4:{ // capybara with tangerine
      oval(19,42,8,9,'#bb764c');oval(76,42,8,9,'#bb764c')
      p('M15 58Q15 24 48 24T81 58Q90 84 48 84Q6 84 15 58Z','#c4865e')
      oval(48,67,19,13,'#88513a',null)
      eyes(48,49,15,3);line('M45 60L48 63L51 60M48 63V69L41 72M48 69L55 72')
      oval(48,20,13,11,'#ff8b26',ink,2.6)
      p('M47 9Q55-2 64 9Q58 15 47 9Z',mint,ink,2)
      dot(43,17,2,'#ffdfa1');break
    }
    case 5:{ // penguin
      p('M12 68Q9 13 48 13T84 68Q84 82 48 82T12 68Z','#333e62')
      p('M19 62Q19 27 34 27Q45 27 48 41Q51 27 62 27Q77 27 77 62Q77 77 48 77T19 62Z',paper,null)
      eyes(48,48,15);cheeks(48,58,20)
      p('M39 57Q48 49 57 57Q48 69 39 57Z',sun,ink,2.6)
      p('M14 66Q48 78 82 66Q88 68 84 78Q50 90 12 78Q8 68 14 66Z','#e75052')
      line('M23 72L21 77M36 76L35 81M49 77V82M62 76L63 81M75 72L77 77',paper,4)
      break
    }
    case 6:{ // frog
      p('M13 45Q4 13 29 13Q40 13 46 25H50Q56 13 67 13Q92 13 83 45Q95 80 48 82Q1 80 13 45Z','#67c991')
      oval(29,31,11.3,12,paper,null);oval(67,31,11.3,12,paper,null)
      eyes(48,31,18);cheeks(48,52,27,'#ffd385')
      p('M31 51Q48 55 65 51Q60 68 48 68Q36 68 31 51Z',ink)
      p('M38 61Q48 56 58 61Q48 72 38 61Z','#fa8b8b',null)
      line('M45 43h.2M51 43h.2',ink,3)
      break
    }
    case 7:{ // cow
      p('M21 28Q7 12 18 8Q22 18 34 19M75 28Q89 12 78 8Q74 18 62 19',sun)
      p('M29 26Q14 16 5 30Q9 44 25 40M67 26Q82 16 91 30Q87 44 71 40',ink)
      p('M15 54Q13 18 48 18Q83 18 81 54Q88 83 48 83Q8 83 15 54Z',paper)
      p('M53 20Q81 21 80 52Q61 62 57 45Q62 35 53 20Z',ink,null)
      oval(33,46,3.5,5,ink,null);oval(65,45,3.5,5,paper,null)
      oval(48,66,28,17,'#ffa8a8')
      oval(39,63,2,3.2,ink,null);oval(57,63,2,3.2,ink,null)
      line('M44 72q4 4 8 0',ink,2.8);break
    }
  }
}

function snacks(c,index){
  const {p,line,oval,dot,cheeks,eyes}=brushes(c)
  switch(index){
    case 8:{
      p('M36 15Q58 0 72 21Q95 27 86 48Q99 66 78 76Q66 94 47 82Q27 92 17 77Q-2 65 10 50Q-2 31 18 25Q23 10 36 15Z',paper)
      oval(48,49,26,26,'#ffc426',ink,3)
      line('M31 39Q33 32 42 31','#fff1af',5)
      eyes(48,47,10,1);cheeks(48,55,16);line('M44 55q4 6 8 0')
      break
    }
    case 9:{
      p('M10 58L33 20Q48 1 63 20L86 58Q97 84 70 84H26Q-1 84 10 58Z',paper)
      p('M32 83V67Q32 64 36 64H60Q64 64 64 67V83Z','#2b5042',ink,3)
      line('M40 70v7M47 70v5','#578462',3)
      line('M39 28l4-4M50 21l5 3M52 30l2 1','#e1c7ad',3.2)
      eyes(48,45,13);cheeks(48,55,20)
      p('M43 51h10q-5 13-10 0Z','#ed6879',ink,2.4)
      break
    }
    case 10:{
      p('M25 58L9 22L20 19L30 36L24 12L36 9L42 28L43 11L55 11L55 36L64 8L77 12L72 31L81 20L90 25L72 58Z',sun)
      line('M22 22L31 42M43 22L46 45M70 25L62 47M55 33V46',ink,3)
      p('M10 36Q48 46 86 36L77 81Q48 88 19 81Z','#fa584c')
      line('M17 45Q48 52 79 45','#ffaf77',2.5)
      eyes(48,59,13,2);cheeks(48,67,19,'#ffad93')
      p('M42 65h12q-6 15-12 0Z',paper,ink,2.5)
      break
    }
    case 11:{
      p('M45 37L61 4L70 8L53 40Z','#ffa6da')
      p('M18 28L24 76Q25 86 48 86Q71 86 72 76L78 28Z','#d59364')
      p('M22 36Q42 28 52 36T74 34L70 65H26Z','#ffddb1',null)
      p('M15 20Q48 14 81 20L82 30Q48 35 14 30Z',paper)
      line('M31 41L32 49M70 37L68 50','#fff3d3',3)
      eyes(48,48,11);cheeks(48,55,16)
      line('M44 56Q48 61 52 56')
      for(const [x,y] of [[31,70],[41,76],[50,67],[59,75],[66,68],[39,65]])dot(x,y,4,ink)
      break
    }
    case 12:{
      p('M17 44Q4 39 11 23Q17 11 35 13Q45 3 62 12Q83 9 87 25Q92 41 79 44V76Q79 83 70 83H26Q17 83 17 76Z','#cc8046')
      p('M24 38Q13 33 20 25Q24 18 37 21Q48 13 60 20Q76 17 78 27Q81 34 72 38V75H24Z','#ffe1a6',null)
      p('M41 22L57 25L54 36L38 33Z','#ffe355',ink,2.3)
      eyes(48,49,14,1);cheeks(48,58,18)
      line('M39 56q4 9 9 2q5 7 9-2');break
    }
    case 13:{
      p('M13 39Q19 16 48 23Q77 16 83 39Q85 60 58 81Q48 89 38 81Q11 60 13 39Z','#ef515b')
      p('M48 12Q67 2 64 16Q80 13 79 24L61 27Q68 45 48 31Q25 46 34 27L17 25Q21 14 33 16Q32 4 48 12Z',mint)
      eyes(48,48,14);cheeks(48,55,21,'#ffb3a3')
      line('M45 56Q49 61 53 56')
      line('M25 36l-2 3M66 37l2 3M35 64l2 3M60 64l-2 3M48 70v3','#ffdd8b',3.6);break
    }
    case 14:{
      p('M11 64Q1 41 35 23L34 17Q33 9 44 17Q48 4 53 16Q69 9 61 23Q95 41 85 64Q79 82 48 82Q17 82 11 64Z',paper)
      line('M34 23Q18 40 19 47M62 23Q78 37 77 46M42 24l-6 10M52 24l6 10','#d9ae82',3.1)
      eyes(48,49,15,2);cheeks(48,58,22)
      oval(48,59,6.3,6,'#854451',ink,2.4)
      line('M13 17q-6-3 0-10M78 17q6-3 0-10',paper,3.8)
      break
    }
    case 15:{
      p('M9 58L40 15Q48 6 56 15L87 58Q48 93 9 58Z','#fc706c')
      p('M9 53Q48 85 87 53L91 65Q48 105 5 65Z','#69d19d')
      line('M12 58Q48 88 84 58','#d6f4a5',4)
      eyes(48,43,11,1);line('M45 52q4 4 8-1')
      cheeks(48,50,18,'#ffaca8')
      line('M45 26l-1 3M52 32l1-2M23 53l2-2M70 54l2 2',ink,3.2)
      break
    }
  }
}

// 16×16 sprites: each shape, outline, eye and highlight is a solid cell.
const sprites=[
  ['#6ccef8','#496ccf','#ffc447',[
   '       kk','       yy','       kk','   kkkkkkkkkk','  kpppppppppsk',' kkpppppppppskk','kyskwwwwwwwwksyk','kyskwwkkwkkwksyk','kyskwwkkwkkwksyk',' kkpppppppppskk','  kppwppppwpsk','   kkyyyyyykk','     kkkkkk']],
  ['#ff6577','#c53966','#ffd490',[
   '     kkkkkk','   kkppppppkk','  kpppwwwwpppk',' kppppwwwwpppsk',' kpwwppwwppwwsk','kpwwwppppppwwwsk','kpppppppppppppsk','kpssssyyyysssssk',' kkkwwwwwwwwkkk','   kwkwwwwkwk','   kwkwwwwkwk','   kyyyyyyyyk','    kkkkkkkk']],
  ['#8be995','#44b78b','#ffe265',[
   '    k      k','    kk    kk','     kkkkkk','   kkppppppkk','  kppppppppppk',' kpppkkppkkpppk',' kpppkkppkkpppk',' kpyyppppppyyyk','kkppppkkkkppppkk','ksppppppppppppsk',' kssppppppppssk','   kskkkkkksk','  kkk      kkk']],
  ['#fb88c1','#af54a8','#ffd489',[
   '     kkkkkk','   kkppppppkk','  kppwwwpppppk',' kppwwpppppppsk',' kpppppppppppsk',' kpppkkppkkppsk',' kpppkkppkkppsk',' kpppyyyyyyppsk',' kppppkkkkpppsk','kkpppppppppppskk','kppkppkppkppkpsk','kskkpsksskpskksk',' k  kk kk kk  k']],
  ['#ffe45c','#efa32f','#fe747e',[
   '       kk','      kppk','     kpwppk','     kppppk',' kkkkppppppkkkk',' kpppppppppppsk','  kppkppppkpsk','   kpkppppkpk','   kyyppppyyk','   kpppkkpppk','  kpppppppppsk','  kppskkkkpssk','  kskk    kksk','  kk        kk']],
  ['#8666c9','#503494','#ffd962',[
   ' kkk        kkk','  kpk k  k kpk','  kppkkppkkppk','  kppppppppppk',' kpppkppppkpppk',' kpppwyppywpppk','kkpppwwppwwpppkk','kkssppppppppsskk','k  ksppwwppsk  k','    ksswwssk','     kkkkkk','    kk    kk']],
  ['#ffe45c','#ed932e','#ff8465',[
   '     kk  k','     kpppk','    kpppppkk','   kppppppppk','  kppppppppppk','  kppkppppkppk',' kpppkppppkpppk',' kpyypsssspyypk',' kpppppsspppppk','  ksppppppppsk','   kssppppssk','    kkkkkkkk','     ss  ss']],
  ['#5caef6','#445ac0','#ff9caa',[
   '      ww','     w  w','      ww','  kkkkkkkk    kk',' kppppppppkk kpk','kpppwwppppppkkpk','kpppppppppppppk','kppkpppppppppsk','kpyyppppppppsk',' kwwwwpppsssk','  kwwwwwwwsk','   kkkkkkkk']],
]
function pixel(c,index){
  const [p,s,y,rows]=sprites[index-16],colors={p,s,y,w:paper,k:'#211933'}
  const top=(96-rows.length*5)/2
  for(let row=0;row<rows.length;row++){
    for(let x=0;x<rows[row].length;x++){
      const color=colors[rows[row][x]]
      if(color){
        c.fillStyle=color;c.fillRect(8+x*5,Math.round(top)+row*5,5.1,5.1)
      }
    }
  }
}

const eyeLine=[48,48,55,45,49,48,31,46,47,45,59,48,49,48,49,43,47,55,43,44,42,46,50,52]
function propArt(c,index,prop){
  const {p,line,oval,dot}=brushes(c)
  c.save()
  try {
    if(prop===1){
      c.translate(0,eyeLine[index]-48)
      line('M9 42L20 45L31 45M40 45Q48 41 56 45M66 45L77 45L87 42',ink,4)
      for(const dx of [0,35]){
        c.save();c.translate(dx,0)
        p('M16 40Q29 37 44 40L43 47Q42 58 30 58Q17 58 16 47Z','#262942',ink,2.3)
        line('M22 50L30 42M29 53L39 43','#72c8fe',2.8)
        c.restore()
      }
    }else if(prop===2){
      p('M29 10L39 17L48 4L57 17L67 10L64 31Q48 35 32 31Z','#ffcb38',ink,2.7)
      line('M34 27Q48 30 62 27','#fff0a2',3)
      dot(29,10,3,ink);dot(48,5,3,ink);dot(67,10,3,ink)
      p('M43 19L48 13L53 19L48 24Z','#ff6479',ink,1.8)
    }else if(prop===3){
      const y=Math.max(39,eyeLine[index])
      const band='M9 '+y+'Q9 8 48 8Q87 8 87 '+y
      line(band,ink,8);line(band,'#8f88ff',3.6)
      for(const x of [11,85]){
        oval(x,y+2,6.8,14,'#7264dd',ink,2.9)
        line('M'+(x-1)+' '+(y-4)+'v8','#f5c4ff',2.5)
      }
    }else if(prop===4){
      p('M72 23Q65-1 56 9Q48 17 53 26Q59 31 72 23Q78 43 88 35Q93 28 90 20Q85 14 72 23Z','#fa5f86',ink,3)
      line('M60 17L68 21M77 25L84 29','#ffbfd1',2.6)
      oval(72,23,5.4,5.8,'#ffa2b9',ink,2.7)
    }else if(prop===5){
      const heart='M73 69Q64 56 56 65Q49 75 75 89Q98 65 86 60Q78 56 73 69Z'
      p(heart,'#fd4368',paper,6);p(heart,'#fd4368',ink,2.5)
      line('M59 71Q58 67 62 66',paper,3)
    }else if(prop===6){
      for(const [x,y,r] of [[75,23,1],[18,64,.82],[16,17,.48],[80,72,.5]]){
        c.save()
        c.translate(x,y);c.scale(r,r)
        p('M0 -17Q2 -2 15 0Q2 2 0 17Q-2 2-15 0Q-2-2 0-17Z','#ffe54c',ink,2.6)
        c.restore()
      }
    }
  }finally {c.restore()}
}

function paintTitle(c,text,x,y,w,h,col) {
  if(h<4||w<5)return
  c.fillStyle=col
  c.textAlign='center';c.textBaseline='alphabetic';c.direction='ltr'
  const font=' "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",Arial,sans-serif'
  c.font='bold 100px'+font
  const first=c.measureText(text)
  const px=Math.max(1,Math.floor(Math.min(h*.8,100*w*.91/Math.max(1,first.width))))
  c.font='bold '+px+'px'+font
  const m=c.measureText(text)
  const a=Number.isFinite(m.actualBoundingBoxAscent)?m.actualBoundingBoxAscent:px*.85
  const d=Number.isFinite(m.actualBoundingBoxDescent)?m.actualBoundingBoxDescent:px*.15
  c.fillText(text,Math.round(x+w/2),Math.round(y+(h+a-d)/2),w*.92)
}
function renderRole(c,w,h,role,nameOnly) {
  const tone=role.tone||members[role.index][1]
  const col=tone===8?paper:ink
  c.fillStyle=grounds[tone]
  c.fillRect(0,0,w,h)
  if(nameOnly){
    paintTitle(c,role.label,0,0,w,h,col)
    return
  }
  const cap=role.caption&&h>=22&&w>=18
  const captionHeight=cap?Math.round(Math.min(h*.25,w*.27)):0
  const fit=Math.min(w/(role.index<16?90:88),(h-captionHeight)/(role.index<16?91:86))
  c.save()
  try {
    c.translate(w/2-48*fit,(h-captionHeight)/2-47*fit)
    c.scale(fit,fit)
    if(role.index<8)animal(c,role.index)
    else if(role.index<16)snacks(c,role.index)
    else pixel(c,role.index)
    if(role.prop)propArt(c,role.index,role.prop)
  } finally {c.restore()}
  if(cap)paintTitle(c,role.label,0,h-captionHeight-1,w,captionHeight,col)
}

// A single raster is painted per decoration at integer source coordinates:
// antialiasing remains identical between a long PNG and its paginated slices.
// Only fixed library artwork is cacheable. No user-entered titles, source
// patches or group IDs can enter the cache. Total budget: 3 MiB RGBA.
const tiles=new Map(),budget=786432
let pixels=0
function drop(key){
  const tile=tiles.get(key)
  if(!tile)return
  tiles.delete(key);pixels-=tile.width*tile.height
  tile.width=tile.height=1
}
function raster(ctx,role,nameOnly,w,h){
  const owner=ctx.canvas?.ownerDocument||globalThis.document
  if(!owner)return
  const key=role.name?'':[role.index,role.tone,role.caption,role.prop,nameOnly,w,h].join(',')
  if(key&&tiles.has(key)){
    const tile=tiles.get(key)
    const c=tile.getContext('2d')
    if(c&&!c.isContextLost?.()){
      tiles.delete(key);tiles.set(key,tile);return tile
    }
    drop(key)
  }
  const tile=owner.createElement('canvas')
  tile.width=w;tile.height=h
  const c=tile.getContext('2d')
  if(!c||c.isContextLost?.())return
  renderRole(c,w,h,role,nameOnly)
  if(c.isContextLost?.())return
  if(key) {
    while(tiles.size&&(tiles.size>=48||pixels+w*h>budget))drop(tiles.keys().next().value)
    tiles.set(key,tile);pixels+=w*h
    tile.addEventListener?.('contextlost',()=>{if(tiles.get(key)===tile)drop(key)},{once:true})
  }
  return tile
}
/**
 * Draw on top of an already solid mask. Discard malformed decoration state,
 * never clear pixels and never make source content a rendering fallback.
 */
export function drawRole(ctx,mask){
  const role=roleInfo(mask?.role)
  if(!role)return
  const {x,y,w,h}=mask
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)return
  const nameOnly=mask.kind==='name'||!mask.alias&&mask.source==='name'
  ctx.save()
  try {
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
    ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
    const scale=Math.min(1,384/Math.max(w,h))
    const tw=Math.max(1,Math.round(w*scale)),th=Math.max(1,Math.round(h*scale))
    const tile=raster(ctx,role,nameOnly,tw,th)
    if(tile){
      try {ctx.drawImage(tile,x,y,w,h)}
      finally {if(role.name)tile.width=tile.height=1}
    }else{
      ctx.translate(x,y)
      renderRole(ctx,w,h,role,nameOnly)
    }
  } catch { /* Leave the opaque undercoat intact. */ }
  finally {ctx.restore()}
}
