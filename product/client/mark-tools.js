import {openBatch} from './annotation-presets.js';
import {MARK_TOOLS,MARK_LIMIT,STAMPS,paintMarkPreview,markLabel,fitNote,duplicateMark,nextStep,validNote} from './marks.js';

/* The image and all transient UI live in separate layers. A menu never
 * mutates the active mark in place, so undo and tile reuse stay independent. */
const artwork={
  arrow:'M5 18 18 5M7 5h11v11',
  ring:'M21.5 12a9.5 7.1-10 1 1-19 0 9.5 7.1-10 1 1 19 0',
  highlight:'m14 3 6 6-9 9-6-6 9-9ZM6.6 13.5 3 17l3.5 3.5L10 17M3 21h18',
  step:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM10 10l2.5-2v8M10 16h5',
  text:'M4 8V5h16v3M12 5v14M8 19h8',
  pen:'M4 17c1-5 3-11 6-12s3 2 1 6-5 7-7 7c-2 0-2-4 1-5 4-1 4 6 7 5 2 0 3-8 5-8 2 0-1 8 1 8l3-2',
  stamp:'M12 3a9 9 0 0 1 9 9v1.5L13.5 21H12a9 9 0 1 1 0-18ZM14 20v-4a2 2 0 0 1 2-2h4M7.5 12.5q1.8 3 5 1.5M9 9h.1M14 9h.1',
  layers:'m2 8 10-5 10 5-10 5L2 8ZM2.5 12l9.5 4.8 9.5-4.8M2.5 16l9.5 4.8 9.5-4.8',
  palette:'M12 4v16M4 12h16',
};
const glyph=key=>'<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+artwork[key]+'"/></svg>';
const swatches=[['珊瑚红','#da322c'],['柠檬黄','#ffce23'],['松石绿','#078565'],['钴蓝','#375dee'],['墨黑','#1b1c1d']];
const weights=['','细','中','粗'];
const toolbar=()=>
  '<div class="mk-bar"><div class="mk-kinds" role="group" aria-label="选择标注工具">'+
    Object.entries(MARK_TOOLS).map(([key,name])=>'<button type="button" data-mk-tool="'+key+'" title="'+name+'">'+glyph(key)+'<span>'+name+'</span></button>').join('')+
  '</div><div class="mk-format" role="group" aria-label="标注样式">'+
    '<div class="mk-palette">'+swatches.map(([name,color])=>'<button type="button" data-mk-color="'+color+'" title="'+name+'" aria-label="'+name+'"><i style="background:'+color+'"></i></button>').join('')+
    '<label class="mk-any" title="自定义标注颜色"><input type="color" aria-label="自定义标注颜色"><i>'+glyph('palette')+'</i></label></div>'+
    '<button type="button" class="mk-weight"><i></i><span>中</span></button>'+
    '<button type="button" class="mk-layers" title="标注图层">'+glyph('layers')+'<span class="mk-layer-label">图层</span><span></span></button>'+
  '</div></div>';
const node=(tag,cls,label)=>{
  const n=document.createElement(tag);
  n.className=cls;
  if (label!=null) n.textContent=label;
  return n;
};
const button=(label,cls,fn)=>{
  const b=node('button',cls,label); b.type='button';b.addEventListener('click',fn);return b;
};
function preview(canvas,m) {
  const c=canvas.getContext('2d');
  if (!c || c.isContextLost?.()) return;
  const scale=Math.min(canvas.width/m.w,canvas.height/m.h)*.92;
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);
  c.setTransform(scale,0,0,scale,(canvas.width-m.w*scale)/2,(canvas.height-m.h*scale)/2);
  paintMarkPreview(c,{...m,x:0,y:0});
}
function thumb(m,width=112,height=80) {
  const tile=node('canvas','mk-thumb');
  tile.width=width;tile.height=height;tile.setAttribute('aria-hidden','true');
  preview(tile,m);
  return tile;
}
const defaults=()=>({kind:'arrow',weight:2,color:swatches[0][1],style:'label',stamp:'heart'});
const accentFor=kind=>kind==='highlight'?swatches[1][1]:swatches[0][1];

function noteDialog(ui,m,editing,save) {
  const {body,footer,close}=ui.dialog({title:editing?'修改文字':'添加文字',width:442,className:'mk-dialog mk-note-dialog'});
  const field=node('textarea','mk-field');
  field.rows=3; field.maxLength=160;
  field.setAttribute('aria-label','标注文字');
  field.placeholder='写一句说明，例如「从这里开始」';
  field.value=editing?m.text:'';
  const status=node('div','mk-limit');
  status.setAttribute('aria-live','polite');
  const styles=node('div','mk-styles');
  styles.setAttribute('role','group');styles.setAttribute('aria-label','文字样式');
  let style=m.style;
  const display=node('canvas','mk-preview'); display.width=704; display.height=208;
  display.setAttribute('aria-label','文字效果预览');
  function submit() {
    if (!validNote(field.value)) return;
    close();save({text:field.value,style});
  }
  const yes=button(editing?'保存修改':'添加文字','btn primary',submit);
  function update() {
    const text=field.value, count=Array.from(text).length;
    const valid=validNote(text);
    yes.disabled=!valid;
    status.textContent=count>80?'最多输入 80 个字':text.split('\n').length>4?'最多输入 4 行':
      !valid && text.trim()?'请移除不可显示的控制字符':count+' / 80 字 · 最多 4 行';
    status.classList.toggle('mk-invalid',!!text && !valid);
    for (const b of styles.children) b.setAttribute('aria-pressed',String(b.dataset.style===style));
    preview(display,fitNote({...m,unit:10,text:valid?text:'从这里开始',style},{width:740,height:220}));
  }
  for (const [id,label] of [['label','标签'],['paper','便签'],['outline','描边字']]) {
    const b=button(label,'btn',()=>{style=id;update();}); b.dataset.style=id;styles.append(b);
  }
  field.addEventListener('input',update);
  field.addEventListener('keydown',e=>{
    if (e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {e.preventDefault();submit();}
  });
  body.append(display,styles,field,status);
  footer.append(button('取消','btn',()=>close()),yes);
  update();field.focus({preventScroll:true});
}
function stampDialog(ui,prefs,save) {
  const {body,close}=ui.dialog({title:'选择贴纸',width:408,className:'mk-dialog'});
  const grid=node('div','mk-stamps');
  for (const [key,label] of Object.entries(STAMPS)) {
    const b=button(null,'btn',()=>{close();save(key);});
    const m={...prefs,kind:'stamp',stamp:key,x:0,y:0,w:136,h:136};
    b.append(thumb(m,136,136),node('span','',label));grid.append(b);
    b.setAttribute('aria-pressed',String(key===prefs.stamp));
  }
  body.append(grid);
  grid.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
}
/** Coordinate inputs are coupled (left + width and top + height). Point at
 * the last field that actually needs adjustment, not two simultaneous errors.
 * Never rely on a native validation bubble overflowing a phone drawer. */
export function markPositionError(r,layout,last='') {
  const names={x:'左侧位置',y:'顶部位置',w:'宽度',h:'高度'};
  const issue=(field,reason)=>({field,message:names[field]+reason});
  for (const key of ['x','y','w','h']) {
    const min=key==='w'||key==='h'?1:0;
    if (!Number.isSafeInteger(r[key]) || r[key]<min) return issue(key,'请输入不小于 '+min+' 的整数。');
  }
  for (const [p,d,size] of [['x','w',layout.width],['y','h',layout.height]]) {
    if (r[p]+r[d]>size) {
      const key=r[p]<size && (last===d || r[d]>size)?d:p;
      const max=Math.max(0,size-r[key===d?p:d]);
      return issue(key,'最多可填 '+max+' 像素。');
    }
  }
  return null;
}
let noteSerial=0;
function fieldStatus() {
  const status=node('div','mk-limit');
  status.id='mk-field-status-'+(++noteSerial);status.setAttribute('aria-live','polite');
  return status;
}
function numberDialog(ui,m,save) {
  const {body,footer,close}=ui.dialog({title:'修改编号',width:350,className:'mk-dialog'});
  const input=node('input','mk-field');
  input.type='number';input.min='1';input.max='999';input.step='1';input.inputMode='numeric';
  input.value=String(m.n);input.required=true;input.setAttribute('aria-label','编号，1 至 999');
  const status=fieldStatus();
  input.setAttribute('aria-describedby',status.id);
  function apply() {
    if (sync()) {close();save(input.valueAsNumber);}
    else input.focus({preventScroll:true});
  }
  const submit=button('保存编号','btn primary',apply);
  function sync() {
    const n=input.valueAsNumber;
    const valid=Number.isInteger(n) && n>=1 && n<=999;
    status.textContent=valid?'可输入 1 到 999 的整数':'编号需为 1 到 999 之间的整数。';
    status.classList.toggle('mk-invalid',!valid);
    input.setAttribute('aria-invalid',String(!valid));submit.disabled=!valid;
    return valid;
  }
  input.addEventListener('input',sync);
  body.append(input,status);sync();
  footer.append(button('取消','btn',()=>close()),submit);
  input.addEventListener('keydown',e=>{ if (e.key==='Enter' && !e.isComposing) {e.preventDefault();apply();} });
  input.focus({preventScroll:true});input.select();
}

const sideThumbs=new WeakMap();
function layerPreview(m) {
  let c=sideThumbs.get(m);
  if (!c || c.getContext('2d')?.isContextLost?.()) {
    c=thumb(m);sideThumbs.set(m,c);
  }
  return c;
}
function layerRow(m,i,layout,top,active,pick,sidebar=false) {
  const b=button(null,'mk-item',pick);
  const summary=node('span','mk-summary');
  summary.append(node('span','mk-label',markLabel(m)),node('span','mk-sub',
    '第 '+(i+1)+' 层 · 纵向 '+Math.round(100*(m.y+m.h/2)/layout.height)+'%'));
  b.append(sidebar?layerPreview(m):thumb(m),summary);
  if (!sidebar) b.append(node('span','mk-z',top?'顶层':''));
  b.setAttribute('aria-pressed',String(active));
  b.title=markLabel(m)+' · '+m.w+' × '+m.h+' px';
  return b;
}
function renumber(list,selectedId,submit,label) {
  const numbers=list.filter(m=>m.kind==='step').sort((a,b)=>a.y-b.y||a.x-b.x);
  if (numbers.length<2) return null;
  const reindex=button(label,'btn',()=>{
    const updates=new Map(numbers.map((m,i)=>[m,i+1]));
    submit(list.map(m=>updates.has(m)?{...m,n:updates.get(m)}:m),selectedId);
  });
  reindex.title='从上到下重新编号';
  reindex.disabled=numbers.every((m,i)=>m.n===i+1);
  return reindex;
}
function layersDialog(ui,list,selectedId,focus,save,layout) {
  const {body,footer,close}=ui.dialog({title:'标注图层',width:424,className:'mk-dialog',
    description:'选择一项即可定位并编辑。标注不计入隐私遮挡。'});
  const group=node('div','mk-list');
  for (let i=list.length-1;i>=0;i--) {
    const m=list[i];
    group.append(layerRow(m,i,layout,i===list.length-1,m.id===selectedId,()=>{close();focus(m.id);}));
  }
  const reindex=renumber(list,selectedId,(next,id)=>{close();save(next,id);},'从上到下重新编号');
  if (reindex) {reindex.classList.add('small','ghost');body.append(reindex);}
  if (list.length>=2) {
    footer.append(button('批量整理','btn',()=>{
      close();
      openBatch({ui,list,selectedId,save,swatches});
    }));
  }
  body.append(group);
  footer.append(button('完成','btn primary',()=>close()));
  (group.querySelector('[aria-pressed=true]')||group.firstElementChild)?.focus();
}

/** Keep generation preferences ephemeral; only a committed mark enters doc.
 * All saves go through the existing history owner, never its undo stack. */
export function createMarkTools(host,api) {
  const {ui}=api;
  let armed=false;
  let prefs=defaults(),model=null,subject=null,tools,swatch,custom,weight,layers;
  const enabled=()=>model?.tool==='mark' && !!model?.layout && !model.busy;
  const warn=s=>ui?.toast(s);
  const full=()=>{
    if (model.marks.length<MARK_LIMIT) return false;
    warn('最多添加 '+MARK_LIMIT+' 个标注。请先删除不需要的内容。');
    return true;
  };
  const save=(list,id,focus=true)=>{
    if (!enabled()) return;
    api.save(list,id);
    if (id!=null) api.reveal?.(id);
    if (focus) api.focus();
  };
  function change(m) {
    if (enabled() && m && model.marks.some(a=>a.id===m.id)) save(model.marks.map(a=>a.id===m.id?m:a),m.id);
  }
  function format(patch) {
    if (!enabled()) return;
    Object.assign(prefs,patch);
    if (subject && Object.keys(patch).some(k=>subject[k]!==patch[k])) {
      let m={...subject,...patch};
      if (patch.weight && (m.kind==='step'||m.kind==='stamp')) {
        const k=[0,.78,1,1.28],ratio=k[patch.weight]/k[subject.weight];
        const d=model.layout,w=Math.min(d.width,Math.max(1,Math.round(m.w*ratio)));
        const h=Math.min(d.height,Math.max(1,Math.round(m.h*ratio)));
        m={...m,w,h,x:Math.max(0,Math.min(d.width-w,Math.round(m.x+(m.w-w)/2))),
          y:Math.max(0,Math.min(d.height-h,Math.round(m.y+(m.h-h)/2)))};
      }
      if (patch.weight && m.kind==='text') m=fitNote(m,model.layout);
      change(m);
    } else {refresh();api.focus();}
  }
  function choose(kind,stamp) {
    if (!enabled() || !Object.hasOwn(MARK_TOOLS,kind)) return;
    if (kind==='stamp' && !stamp && ui) {
      stampDialog(ui,prefs,s=>choose('stamp',s));return;
    }
    if (prefs.color===accentFor(prefs.kind)) prefs.color=accentFor(kind);
    prefs.kind=kind;
    if (stamp) prefs.stamp=stamp;
    if (subject) api.select(null);
    // A deliberate choice in the tool rail means "draw next", including
    // across an existing line. A subsequent tap can select it for editing.
    armed=true;
    refresh();api.focus();
  }
  function refresh() {
    if (!host || !model) return;
    host.hidden=!model.layout || model.tool!=='mark';
    if (host.hidden) return;
    for (const b of tools) b.setAttribute('aria-pressed',String(b.dataset.mkTool===prefs.kind));
    for (const b of swatch) b.setAttribute('aria-pressed',String(b.dataset.mkColor===prefs.color.toLowerCase()));
    custom.value=prefs.color;
    custom.parentElement.style.setProperty('--mk-active',prefs.color);
    weight.dataset.weight=String(prefs.weight);
    weight.lastElementChild.textContent=weights[prefs.weight];
    weight.title='切换粗细：'+weights[prefs.weight];
    weight.setAttribute('aria-label',weight.title);
    layers.disabled=!model.marks.length;
    layers.lastElementChild.textContent=String(model.marks.length);
    layers.setAttribute('aria-label','标注图层，共 '+model.marks.length+' 个');
    layers.title='标注图层 · '+model.marks.length;
  }
  function update(next,reset) {
    if (reset || model?.tool!==next.tool || next.selectedMarkId) armed=false;
    model=next;
    if (reset) prefs=defaults();
    const selected=enabled() && model.marks.find(m=>m.id===model.selectedMarkId);
    if (selected && selected!==subject) {
      prefs={...prefs,kind:selected.kind,color:selected.color,weight:selected.weight||2};
      if (selected.kind==='stamp') prefs.stamp=selected.stamp;
      if (selected.kind==='text') prefs.style=selected.style;
    }
    subject=selected||null;refresh();
  }
  function current() {
    return {...prefs,...(prefs.kind==='step'?{n:nextStep(model.marks)}:{})};
  }
  function insert(m,manualSize=false,keyboard=false) {
    if (!enabled() || full()) return;
    const project=model.documentId;
    const done=newMark=>{
      if (!enabled() || model.documentId!==project || full()) return;
      armed=false;
      // Do not cover a newly drawn freehand stroke with resize handles and
      // a toolbar. Tapping that stroke, the layer menu or [ can select it.
      save([...model.marks,newMark],m.kind==='pen' && !keyboard?null:newMark.id);
      api.announce('已添加'+markLabel(newMark)+'，共 '+model.marks.length+' 个标注');
    };
    if (m.kind==='text' && ui) {
      noteDialog(ui,m,false,patch=>{
        prefs.style=patch.style;
        const made={...m,...patch};
        done(manualSize?made:fitNote(made,model.layout));
      });
    } else done(m);
  }
  function run(op) {
    if (!enabled()) return;
    const m=subject,list=model.marks;
    if (op==='layers' && list.length && ui) {
      layersDialog(ui,list,m?.id,api.focusMark,save,model.layout);return;
    }
    if (!m) return;
    const rest=list.filter(x=>x.id!==m.id);
    if (op==='delete') {
      save(rest,null);api.announce('已删除'+markLabel(m));
    } else if (op==='copy') {
      if (!full()) {
        const copy=duplicateMark(m,model.layout,list);
        save([...list,copy],copy.id);
        api.announce('已复制'+markLabel(m));
      }
    } else if (op==='front') {
      if (list.at(-1)!==m) save([...rest,m],m.id);
    } else if (op==='edit') {
      if (m.kind==='arrow') change({...m,points:m.points.slice(2).concat(m.points.slice(0,2))});
      if (m.kind==='step' && ui) numberDialog(ui,m,n=>{if(n!==m.n) change({...m,n});});
      if (m.kind==='text' && ui) noteDialog(ui,m,true,patch=>{
        if (m.text===patch.text && m.style===patch.style) return;
        const edited={...m,...patch};
        change(m.text===patch.text?edited:fitNote(edited,model.layout));
      });
      if (m.kind==='stamp' && ui) stampDialog(ui,m,stamp=>{if(stamp!==m.stamp) change({...m,stamp});});
    }
  }
  function cycle(step) {
    if (!enabled() || !model.marks.length) return;
    const list=[...model.marks].sort((a,b)=>a.y-b.y || a.x-b.x);
    const index=list.indexOf(subject);
    const next=index<0?(step<0?list.length-1:0):(index+step+list.length)%list.length;
    api.focusMark(list[next].id);
    api.announce('第 '+(next+1)+' 个标注，'+markLabel(list[next]));
  }
  if (host) {
    host.hidden=true;
    host.innerHTML=toolbar();
    tools=host.querySelectorAll('[data-mk-tool]');swatch=host.querySelectorAll('[data-mk-color]');
    custom=host.querySelector('input');weight=host.querySelector('.mk-weight');layers=host.querySelector('.mk-layers');
    tools.forEach(b=>b.onclick=()=>choose(b.dataset.mkTool));
    swatch.forEach(b=>b.onclick=()=>format({color:b.dataset.mkColor}));
    custom.onchange=()=>format({color:custom.value});
    weight.onclick=()=>format({weight:prefs.weight%3+1});
    layers.onclick=()=>run('layers');
  }
  function destroy() { if (host) {host.replaceChildren();host.hidden=true;} model=subject=null; }
  return {update,current,insert,run,cycle,choose,destroy,armed:()=>armed};
}


/** Inspector values are source pixels, not CSS coordinates. Apply the four
 * numbers as one edit, never commit a half-typed field or a stale selection. */
function properties(selected,list,layout,onMarks,focusMark) {
  const m=selected, index=list.indexOf(m);
  const group=node('section','mk-properties');
  group.setAttribute('aria-label','所选标注属性');
  const name=node('div','mk-title');
  name.dataset.focusKey='mark-properties';name.tabIndex=-1;
  const color=node('i','');
  color.style.backgroundColor=m.color;
  name.append(color,node('strong','',MARK_TOOLS[m.kind]),node('span','mk-meta','原图像素'));
  const form=node('form','mk-positions');
  form.noValidate=true;
  const inputs={},status=fieldStatus();
  let edited='';
  for (const [key,label] of [['x','左'],['y','上'],['w','宽'],['h','高']]) {
    const field=node('label','mk-coordinate');
    const input=node('input','');
    input.type='number';input.inputMode='numeric';input.step='1';
    input.min=key==='x'||key==='y'?'0':'1';
    input.value=String(m[key]);input.required=true;
    input.setAttribute('aria-label','标注'+({x:'左侧位置',y:'顶部位置',w:'宽度',h:'高度'}[key])+'，像素');
    input.autocomplete='off';input.dataset.coord=key;
    input.setAttribute('aria-describedby',status.id);
    field.append(node('span','',label),input);
    inputs[key]=input;form.append(field);
  }
  const apply=node('button','btn primary small','应用位置与尺寸');apply.type='submit';
  const box=()=>Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.valueAsNumber]));
  function reset() {
    for (const [key,n] of Object.entries(inputs)) n.value=String(m[key]);
    sync();(inputs[edited]||inputs.x).focus({preventScroll:true});
  }
  const controls=node('div','mk-position-actions');
  const undo=button('还原','btn small ghost',reset);
  undo.title='还原未应用的修改 (Esc)';controls.append(undo,apply);
  function sync(e) {
    if (e?.target.dataset.coord) edited=e.target.dataset.coord;
    const r=box(),error=markPositionError(r,layout,edited);
    for (const [k,other] of [['x','w'],['w','x'],['y','h'],['h','y']]) {
      const bound=k==='x'||k==='w'?layout.width:layout.height;
      const min=k==='x'||k==='y'?1:0;
      inputs[k].max=String(error && error.field!==k?bound-min:Math.max(1-min,bound-Math.max(min,r[other]||min)));
      inputs[k].setAttribute('aria-invalid',String(error?.field===k));
    }
    status.textContent=error?.message||'';
    status.hidden=!error;status.classList.toggle('mk-invalid',!!error);
    controls.hidden=Object.keys(inputs).every(k=>r[k]===m[k]);
    apply.disabled=!!error;
    return !error && !controls.hidden;
  }
  form.addEventListener('input',sync);
  form.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !e.isComposing && !controls.hidden) {e.preventDefault();e.stopPropagation();reset();}
  });
  form.addEventListener('submit',e=>{
    e.preventDefault();
    if (!sync()) return;
    const rect=box();
    onMarks(list.map(a=>a===m?{...m,...rect}:a),m.id);
    focusMark(m.id);
  });
  form.append(status,controls);sync();
  const order=node('div','mk-order');
  for (const delta of [1,-1]) {
    const move=button(delta>0?'升一层':'降一层','btn small',()=>{
      const sorted=list.slice();
      sorted.splice(index,1);sorted.splice(index+delta,0,m);
      // The last valid move disables this button. Return focus to the name
      // instead of the document, a reverse move, or the adjacent Delete.
      if (!list[index+2*delta]) move.dataset.focusKey='mark-properties';
      onMarks(sorted,m.id);
    });
    move.dataset.focusKey='mark-move-'+delta;
    move.disabled=!list[index+delta];order.append(move);
  }
  const discard=button('删除','btn small danger-ink ghost',()=>onMarks(list.filter(a=>a!==m),null));
  discard.dataset.focusKey='mark-summary';order.append(discard);
  group.append(name,form,order);
  return group;
}
export function renderMarkInspector(root,{doc,selectedMarkId,focusMark,onMarks,ui}) {
  const {layout,marks=[]}=doc,selected=marks.find(m=>m.id===selectedMarkId);
  const panel=node('div','mk-inspector');
  if (selected) panel.append(properties(selected,marks,layout,onMarks,focusMark));
  else {
    const lead=node('div','inspect-summary');
    lead.dataset.focusKey='mark-summary';lead.tabIndex=-1;
    lead.append(node('strong','',marks.length?'选择标注继续编辑':'标出想说的重点'),
      node('p','',marks.length?'点选图层调整位置、尺寸和前后顺序。想在原处叠画，再点一次工具。':
        '选好工具，在画布上点按放置或拖动画出。按住空格可临时移动画布。'));
    panel.append(lead);
  }
  const list=node('div','mk-list');
  if (marks.length) {
    const heading=node('div','mk-heading');
    heading.dataset.focusKey='mark-stack';heading.tabIndex=-1;
    heading.append(node('strong','','标注图层 '+marks.length));
    const reindex=renumber(marks,selectedMarkId,onMarks,'重排编号');
    if (reindex) {
      reindex.classList.add('small','ghost');
      reindex.dataset.focusKey='mark-stack';heading.append(reindex);
    }
    panel.append(heading);
    if (marks.length>=2 && ui) {
      const arrange=button('批量整理','btn small mk-batch-launch',()=>{
        openBatch({ui,list:marks,selectedId:selectedMarkId,swatches,save:(next,id)=>{
          onMarks(next,id);if (id!=null) focusMark(id);
        }});
      });
      arrange.dataset.focusKey='batch-arrange';
      if (reindex) {
        const row=node('div','mk-quick-actions');
        row.append(reindex,arrange);panel.append(row);
      } else heading.append(arrange);
    }
    for (let i=marks.length-1;i>=0;i--) {
      const m=marks[i];
      const b=layerRow(m,i,layout,i===marks.length-1,m===selected,()=>focusMark(m.id),true);
      b.dataset.focusKey='mark-layer-'+m.id;list.append(b);
    }
    panel.append(list);
  }
  panel.append(node('p','mk-reminder','标注只用于说明。姓名、号码等敏感信息请用实色遮挡。'));
  root.append(panel);
}
