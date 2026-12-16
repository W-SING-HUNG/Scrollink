/*
 * A geometry-only navigator. Never retain a source bitmap, filename,
 * annotation body, or any pixels removed by a crop. The editor and reader
 * supply different sets of rectangles in their respective coordinates.
 */
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const typeNames={arrow:'箭头',ring:'圈选',highlight:'荧光',step:'编号',text:'文字',pen:'画笔',stamp:'贴纸'};
const num=n=>Math.round(n).toLocaleString('en-US');
const percent=(y,h)=>clamp(Math.round(100*y/Math.max(1,h-1)),0,100)+'%';
const byLocation=(a,b)=>a.y-b.y||a.x-b.x||a.index-b.index;

export function navigationMap({layout,masks=[],marks=[],seams,sections,readOnly=false}) {
  const {width,height}=layout;
  if (!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)
    throw new Error('这幅画面暂时无法定位。');
  const source=sections||layout.segments||[];
  const frames=source.length?source:[{y:0,h:height}];
  const items=(list,type)=>list.map((r,index)=>{
    const y=clamp(Math.floor(r.y),0,height-1),x=clamp(Math.floor(r.x||0),0,width-1);
    const w=clamp(Math.ceil(r.w||width),1,width-x),h=clamp(Math.ceil(r.h||1),1,height-y);
    const item={type,index,x,y,w,h,row:y+Math.floor(h/2)};
    if (type==='frames') {
      item.label=readOnly?(frames.length===1?'正文':'第 '+(index+1)+' 段'):'第 '+(index+1)+' 张';
      item.detail=num(h)+' px';
    } else if (type==='seams') {
      item.label='接缝 '+(index+1);
      item.detail=r.warning?'待检查':'第 '+num(y)+' 行后';
      item.warning=!!r.warning;
      item.index=Number.isInteger(r.index)?r.index:index;
    } else {
      const label=type==='masks'?(r.kind==='name'?'昵称遮挡':r.role?'角色遮挡':'遮挡'):
        (Object.hasOwn(typeNames,r.kind)?typeNames[r.kind]:'标注');
      if (!readOnly&&(typeof r.id==='string'||typeof r.id==='number')) item.id=r.id;
      item.label=label+(type==='marks'&&r.kind==='step'&&Number.isInteger(r.n)?' '+r.n:'');
      item.detail=num(w)+' × '+num(h);
    }
    return item;
  }).filter(a=>Number.isFinite(a.row)).sort(byLocation);
  const groups=[
    {key:'frames',name:readOnly?'正文':'截图',rows:items(frames,'frames')},
    {key:'seams',name:'接缝',rows:items(seams??layout.seams??[],'seams')},
    {key:'masks',name:'遮挡',rows:items(masks,'masks')},
    {key:'marks',name:'标注',rows:items(marks,'marks')},
  ].filter(g=>g.rows.length);
  return {width,height,groups};
}
export function rowNumber(value,height) {
  const s=String(value??'').normalize('NFKC').trim();
  if (!/^(?:[0-9]{1,8}|[0-9]{1,3},[0-9]{3})$/.test(s)) return null;
  const n=Number(s.replace(',',''));
  return n>=1 && n<=height?n:null;
}

export function nearestEntry(rows,row) {
  let best=-1,score=Infinity;
  for (let i=0;i<rows.length;i++) {
    const r=rows[i];
    const d=row<r.y?r.y-row:row>r.y+r.h-1?row-r.y-r.h+1:0;
    if (d<score) {score=d;best=i;}
  }
  return best;
}
export function navigateKey(row,key,height,visible) {
  const delta=Math.max(1,Math.round(height/100));
  const page=Math.max(delta,Math.round(visible*.85));
  if (key==='Home') return 0;
  if (key==='End') return height-1;
  const keys={ArrowUp:-delta,ArrowDown:delta,ArrowLeft:-delta,ArrowRight:delta,PageUp:-page,PageDown:page};
  return Object.hasOwn(keys,key)?clamp(row+keys[key],0,height-1):null;
}

const el=(name,cls,text)=>{
  const n=document.createElement(name);n.className=cls;
  if (text!=null) n.textContent=text;
  return n;
};
const button=(cls,label,fn)=>{
  const b=el('button',cls,label);b.type='button';b.onclick=fn;return b;
};
function drawMap(canvas,map,selectedKey) {
  const c=canvas.getContext('2d');if (!c) return;
  const {width:w,height:h}=canvas;
  const ratio=h/map.height,hInset=Math.max(6,Math.round(w*.05));
  c.clearRect(0,0,w,h);
  for (const g of map.groups) {
    c.globalAlpha=g.key==='frames'||g.key===selectedKey?1:.66;
    for (const item of g.rows) {
      const y=Math.floor(item.y*ratio),height=Math.max(4,Math.round(item.h*ratio));
      const x=Math.round(item.x/map.width*(w-hInset*2))+hInset;
      const b=Math.max(8,Math.round(item.w/map.width*(w-hInset*2)));
      if (g.key==='frames') {
        c.fillStyle=item.index%2?'#e5e8ed':'#f4f5f6';
        c.fillRect(0,y,w,Math.max(1,height-2));
        c.fillStyle='#cfd3d8';c.fillRect(0,y,w,2);
      } else if (g.key==='seams') {
        c.fillStyle=item.warning?'#ba7419':'#69727f';
        for (let i=0;i<w;i+=12) c.fillRect(i,y,6,3);
      } else {
        c.fillStyle=g.key==='masks'?'#2a333c':'#ec5036';
        c.fillRect(x,y,b,height);
      }
    }
  }
  c.globalAlpha=1;
}
export function showAtlas({ui,map,view,onPick}) {
  const {body,footer,close}=ui.dialog({title:'长图导览',width:516,className:'sl-atlas-dialog'});
  const {height,groups}=map;
  const rail=el('div','sl-atlas-rail');
  rail.setAttribute('role','slider');rail.tabIndex=0;rail.setAttribute('aria-label','长图纵向位置');
  rail.setAttribute('aria-orientation','vertical');
  rail.setAttribute('aria-valuemin','1');rail.setAttribute('aria-valuemax',String(height));
  const canvas=el('canvas','sl-atlas-map');canvas.width=270;canvas.height=880;
  canvas.setAttribute('aria-hidden','true');
  const lens=el('div','sl-atlas-lens');
  const marker=el('i','sl-atlas-pin');
  rail.append(canvas,lens,marker);
  const tabs=el('div','sl-atlas-tabs');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','按内容定位');
  const main=el('div','sl-atlas-body');
  const longest=Math.max(...groups.map(g=>g.rows.length));
  if (longest<5) main.dataset.size=longest<=2?'compact':'medium';
  const list=el('div','sl-atlas-list');
  let row=clamp(Math.round(view.center),0,height-1),group=groups[0],active=-1,pointer=null;
  function commit(item) {
    const at=item?.row??row;
    close();onPick(at,item||null);
  }
  const state=el('strong','sl-atlas-position');
  const meter=el('div','sl-atlas-meter');
  const quick=el('div','sl-atlas-quick');
  quick.append(button('btn small','顶部',()=>commit({row:0,type:'anchor'})),
    button('btn small','底部',()=>commit({row:height-1,type:'anchor'})));
  const position=el('div','sl-atlas-address');
  const field=el('label','sl-atlas-field'),input=el('input','');
  input.type='text';input.inputMode='numeric';input.enterKeyHint='go';input.autocomplete='off';
  input.setAttribute('aria-label','定位到第几行');
  input.title='输入 1 到 '+num(height)+' 的整数，按 Enter 跳转';
  field.append(el('span','','第'),input,el('span','','行'));
  position.append(state,field);
  meter.append(position,quick);
  const selector=button('btn primary','定位到这里',()=>commit(null));
  const guidance='输入行号，或拖动概览';
  const hint=el('span','sl-atlas-hint',guidance);
  hint.setAttribute('role','status');
  function invalid(bad) {
    if (bad===selector.disabled) return;
    selector.disabled=bad;
    hint.textContent=bad?'请输入 1 至 '+num(height)+' 的整数':guidance;
    hint.classList.toggle('is-error',bad);
    if (bad) input.setAttribute('aria-invalid','true');
    else input.removeAttribute('aria-invalid');
  }
  const point=(next,typing=false)=>{
    invalid(false);
    row=clamp(Math.round(next),0,height-1);
    const progress=percent(row,height);
    const position=clamp(100*row/Math.max(1,height-1),0,100);
    const span=clamp(view.rows*100/height,2,100);
    const start=clamp(position-span/2,0,100-span);
    state.textContent=progress;
    if (!typing) input.value=String(row+1);
    lens.style.top=start+'%';lens.style.height=span+'%';
    marker.style.top=position+'%';
    rail.setAttribute('aria-valuenow',String(row+1));
    rail.setAttribute('aria-valuetext',progress+'，第 '+num(row+1)+' 行');
    const newActive=nearestEntry(group.rows,row);
    if (newActive!==active) {
      list.children[active]?.removeAttribute('aria-current');
      active=newActive;
      const current=list.children[active];
      if (current) {
        current.setAttribute('aria-current','location');
        const top=current.offsetTop,bottom=top+current.offsetHeight;
        if (top<list.scrollTop) list.scrollTop=top;
        else if (bottom>list.scrollTop+list.clientHeight) list.scrollTop=bottom-list.clientHeight;
      }
    }
  };
  const activate=g=>{
    group=g;active=-1;
    const entries=document.createDocumentFragment();
    for (const r of g.rows) {
      const b=button('sl-atlas-row',null,()=>commit(r));
      const name=el('span','sl-atlas-info');
      name.append(el('strong','',r.label),el('small','',r.detail));
      const dot=el('i','sl-atlas-point');
      dot.dataset.type=r.type;
      dot.toggleAttribute('data-check',!!r.warning);
      b.append(dot,name,el('span','sl-atlas-at',percent(r.row,height)));
      entries.append(b);
    }
    list.replaceChildren(entries);
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(g.key===tab.dataset.group));
    drawMap(canvas,map,group.key);
    point(row);
  };
  for (const g of groups) {
    const tab=button('sl-atlas-tab',g.name,()=>activate(g));
    tab.dataset.group=g.key;tab.append(el('span','',String(g.rows.length)));
    tab.setAttribute('aria-label',g.name+' '+g.rows.length);
    tabs.append(tab);
  }
  if (groups.length===1) tabs.hidden=true;
  input.addEventListener('focus',()=>input.select());
  input.addEventListener('input',()=>{
    const r=rowNumber(input.value,height);
    if (r==null) invalid(true);else point(r-1,true);
  });
  input.addEventListener('keydown',e=>{
    if (e.isComposing||e.altKey||e.ctrlKey||e.metaKey) return;
    if (e.key==='Enter') {
      e.preventDefault();
      const r=rowNumber(input.value,height);
      if (r==null) invalid(true);else {point(r-1);commit(null);}
    }
  });
  const seek=e=>{
    const rect=rail.getBoundingClientRect();
    if (rect.height>0) point((e.clientY-rect.top)/rect.height*(height-1));
  };
  rail.addEventListener('pointerdown',e=>{
    if (e.button!==0||pointer!==null) return;
    e.preventDefault();pointer=e.pointerId;rail.focus({preventScroll:true});
    rail.setPointerCapture(pointer);seek(e);
  });
  rail.addEventListener('pointermove',e=>{if (pointer===e.pointerId) seek(e);});
  rail.addEventListener('pointerup',e=>{if (pointer===e.pointerId) {seek(e);pointer=null;}});
  for (const key of ['pointercancel','lostpointercapture']) rail.addEventListener(key,e=>{if (pointer===e.pointerId) pointer=null;});
  rail.addEventListener('keydown',e=>{
    if (e.ctrlKey||e.metaKey||e.altKey||e.isComposing) return;
    if (e.key==='Enter'||e.key===' ') {e.preventDefault();point(row);commit(null);return;}
    const next=navigateKey(row,e.key,height,view.rows);
    if (next!==null) {e.preventDefault();point(next);}
  });
  main.append(rail,list);body.append(meter,tabs,main);
  footer.append(hint,selector);
  activate(group);rail.focus({preventScroll:true});
}
