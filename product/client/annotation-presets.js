/**
 * Batch annotation layout. All operations are computed from the unmodified
 * list, not from the previous preview. Switching axes or deselecting an item
 * therefore never drifts. Local pen / arrow points and Z order stay intact.
 */
import {paintMarkPreview,markLabel,MARK_TOOLS} from './marks.js';
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const axes={
  left:['x','w',0],center:['x','w',.5],right:['x','w',1],
  top:['y','h',0],middle:['y','h',.5],bottom:['y','h',1]
};
const alignment=[
  ['left','左对齐'],['center','水平居中'],['right','右对齐'],
  ['top','顶对齐'],['middle','垂直居中'],['bottom','底对齐']
];
const spacing=[['x','水平等距'],['y','垂直等距']];
const bounds=(list,p,s)=>[Math.min(...list.map(m=>m[p])),Math.max(...list.map(m=>m[p]+m[s]))];
const colors=/^#[a-f0-9]{6}$/i;

export function arrangeMarks(list,ids,{align='',space='',color=''}={}) {
  const marks=list.filter(m=>ids.has(m.id));
  const n=marks.length;
  const reject=error=>({marks:list,changed:0,selected:n,error,overlap:false});
  if (n<2) return reject('至少选择两个标注。');
  if (align&&!Object.hasOwn(axes,align)||space&&!['x','y'].includes(space)||color&&!colors.test(color))
    return reject('请重新选择样式。');
  const proposed=new Map(marks.map(m=>[m,{...m}]));
  if (align) {
    const [p,s,factor]=axes[align];
    if (p===space) return reject('同一个方向不能同时对齐和等距。');
    const [min,max]=bounds(marks,p,s);
    for (const m of marks) proposed.get(m)[p]=Math.round(min+(max-min-m[s])*factor);
  }
  if (space) {
    if (n<3) return reject('等距排列至少需要三个标注。');
    const p=space,s=p==='x'?'w':'h';
    const order=marks.slice().sort((a,b)=>a[p]-b[p]);
    const [min,max]=bounds(marks,p,s);
    const free=max-min-marks.reduce((v,m)=>v+m[s],0);
    if (free<0) return reject((p==='x'?'左右':'上下')+'空间不足。请先把最外侧的标注拉开。');
    // Round cumulative gaps only. Every gap differs by <=1 px and the last
    // edge lands on the original extent even with hundreds of annotations.
    let base=min;
    order.forEach((m,i)=>{
      proposed.get(m)[p]=base+Math.round(i*free/(n-1));base+=m[s];
    });
  }
  let changed=0;
  const next=list.map(m=>{
    const q=proposed.get(m);if (!q) return m;
    if (color) q.color=color;
    if (m.x===q.x && m.y===q.y && m.color===q.color) return m;
    changed++;
    return q;
  });
  // Warn about newly stacked items. Intentional overlaps of an arrow and
  // highlight are valid, so do not silently move or reject the user's work.
  const intersects=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
  const overlap=!!(align||space)&&next.some((a,i)=>a!==list[i]&&next.some((b,j)=>
    i!==j&&intersects(a,b)&&!intersects(list[i],list[j])));
  return {marks:changed?next:list,changed,selected:n,error:'',overlap};
}

function preview(canvas,before,after,ids) {
  const c=canvas.getContext('2d');
  if (!c||c.isContextLost?.()) return;
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);
  const draw=after.filter(m=>ids.has(m.id));
  if (!draw.length) return;
  const old=before.filter(m=>ids.has(m.id));
  const [x1,x2]=bounds(old,'x','w'),[y1,y2]=bounds(old,'y','h');
  const w=x2-x1,h=y2-y1;
  const s=Math.min((canvas.width-50)/w,(canvas.height-40)/h);
  c.setTransform(s,0,0,s,(canvas.width-w*s)/2-x1*s,(canvas.height-h*s)/2-y1*s);
  for (let i=0;i<old.length;i++) {
    const m=old[i],n=draw[i];
    if (m.x===n.x&&m.y===n.y) continue;
    c.lineWidth=1.7/s;c.strokeStyle='#7c8595';c.setLineDash([6/s,6/s]);
    c.strokeRect(m.x,m.y,Math.max(3/s,m.w),Math.max(3/s,m.h));
  }
  c.setLineDash([]);
  for (const m of draw) {
    if (s*Math.min(m.w,m.h)<4) {
      c.fillStyle=m.color;c.fillRect(m.x,m.y,Math.max(6/s,m.w),Math.max(6/s,m.h));
    } else paintMarkPreview(c,m);
  }
}
const node=(tag,cls,text)=>{
  const n=document.createElement(tag);n.className=cls;
  if (text!=null) n.textContent=text;
  return n;
};
const button=(label,cls,fn)=>{
  const b=node('button',cls,label);b.type='button';b.onclick=fn;return b;
};

export function openBatch({ui,list,selectedId,save,swatches}) {
  if (list.length<2) return;
  const {body,footer,close,signal}=ui.dialog({title:'批量整理',width:742,className:'mk-batch'});
  const grid=node('div','mk-batch-grid');
  const left=node('div','mk-batch-left'),right=node('div','mk-batch-right');
  const head=node('div','mk-batch-head');
  const selected=node('strong','mk-batch-count');
  const pick=node('select','mk-batch-pick');
  pick.setAttribute('aria-label','按标注类型选择');
  const rows=node('div','mk-batch-rows');
  rows.setAttribute('role','group');rows.setAttribute('aria-label','参与整理的图层');
  const ids=new Set(list.map(m=>m.id)),inputs=new Map(),choices=[];
  const config={align:'',space:'',color:''};
  let result;
  const previewBox=node('div','mk-batch-sample');
  const tile=node('canvas','mk-batch-canvas');tile.width=740;tile.height=288;
  tile.setAttribute('aria-label','选中标注的相对位置预览');
  previewBox.append(tile,node('small','','仅预览标注 · 虚线为原位置'));
  const status=node('p','mk-batch-status');
  status.setAttribute('role','status');
  const apply=button('应用','btn primary',()=>{
    if (result.error||!result.changed||signal.aborted) return;
    const next=result.marks;
    const target=ids.has(selectedId)?selectedId:next.find(m=>ids.has(m.id))?.id;
    close();save(next,target);
    ui.toast?.('已整理 '+result.changed+' 个标注，可撤销。','success');
  });
  const reset=button('重置样式','btn ghost',()=>{
    config.align=config.space=config.color='';refresh();
  });
  function refresh() {
    result=arrangeMarks(list,ids,config);
    selected.textContent='已选 '+result.selected+' / '+list.length;
    for (let i=0;i<list.length;i++) {
      const m=list[i],q=result.marks[i],item=inputs.get(m.id);
      item.box.checked=ids.has(m.id);
      item.detail.textContent='第 '+(i+1)+' 层 · 左 '+q.x+'，上 '+q.y;
      item.dot.style.background=q.color;
      item.row.classList.toggle('is-changed',m!==q);
    }
    for (const [b,k,v] of choices) {
      b.setAttribute('aria-pressed',String(config[k]===v));
      b.disabled=ids.size<(k==='space'?3:2) && config[k]!==v;
    }
    apply.disabled=!!result.error||!result.changed;
    apply.textContent='应用'+(result.changed?' '+result.changed+' 项':'');
    reset.disabled=!config.align&&!config.space&&!config.color;
    status.textContent=result.error||(result.overlap?'有标注会重叠，请先核对位置。':
      result.changed?'已预览，应用后可一次撤销。':reset.disabled?'勾选图层，统一位置或颜色。':'所选图层已是这个效果。');
    status.classList.toggle('is-alert',!!result.error||result.overlap);
    preview(tile,list,result.marks,ids);
  }
  for (let i=list.length-1;i>=0;i--) {
    const m=list[i],row=node('label','mk-batch-row');
    const box=node('input','');box.type='checkbox';
    const dot=node('i','mk-batch-dot');
    const words=node('span','mk-summary');
    words.append(node('span','mk-label',markLabel(m)));
    const detail=node('small','mk-batch-detail');
    words.append(detail);
    row.append(box,words,dot);
    inputs.set(m.id,{box,detail,row,dot});rows.append(row);
    box.onchange=()=>{
      if (box.checked)ids.add(m.id);else ids.delete(m.id);
      pick.value=ids.size===list.length?'all':ids.size?'custom':'none';refresh();
    };
  }
  const kinds=Object.entries(MARK_TOOLS).filter(([k])=>list.some(m=>m.kind===k));
  for (const [value,label] of [['all','选中全部'],['none','全部不选'],['custom','手动选择'],...kinds]) {
    const op=node('option','',Object.hasOwn(MARK_TOOLS,value)?'只选'+label:label);
    op.value=value;op.disabled=value==='custom';op.hidden=value==='custom';pick.append(op);
  }
  pick.onchange=()=>{
    ids.clear();
    for (const m of list) if (pick.value==='all'||pick.value===m.kind) ids.add(m.id);
    refresh();
  };
  head.append(selected,pick);
  left.append(head,rows);
  right.append(previewBox);
  function addChoices(field,options,title) {
    const group=node('div','mk-batch-options mk-batch-'+field);
    group.setAttribute('role','group');group.setAttribute('aria-label',title);
    for (const [value,label] of options) {
      const b=button(field==='color'?null:label,'btn small',()=>{
        config[field]=config[field]===value?'':value;
        if (config.space && config.align && axes[config.align][0]===config.space)
          config[field==='space'?'align':'space']='';
        refresh();
      });
      if (field==='space') b.title='选择至少三个标注，均分它们之间的空隙';
      if (field==='color') {
        b.title='统一为'+label;b.setAttribute('aria-label',b.title);
        const dot=node('i','');dot.style.backgroundColor=value;b.append(dot);
      }
      choices.push([b,field,value]);group.append(b);
    }
    right.append(group);
  }
  addChoices('align',alignment,'按所选范围对齐');
  if (list.length>=3) addChoices('space',spacing,'三个以上标注可均分间距');
  const palette=swatches.map(([name,value])=>[value,name]);
  const m=list.find(m=>m.id===selectedId);
  if (m&&!palette.some(([v])=>v===m.color)) palette.push([m.color,'当前颜色']);
  addChoices('color',palette,'统一颜色');
  grid.append(left,right);body.append(grid);footer.append(status,reset,apply);
  signal.addEventListener('abort',()=>{tile.width=tile.height=1;},{once:true});
  refresh();
  pick.focus({preventScroll:true});
}
