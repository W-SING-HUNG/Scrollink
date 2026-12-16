/*
 * Explicit, scope-local visual presets. No source images, headlines, crop
 * coordinates, project ids or filenames are ever included. The v1 key and
 * legacy array shape remain readable inside a deliberately migrated scope.
 */
import {normalizeDesign,normalizeCover} from './design.js';
import {scopedStorage,scopeId,scopeEpoch,subscribeScope} from './account-scope.js';
const KEY='scrollink:designs:v1';
const LIMIT=12;
const cleanName=name=>typeof name==='string'?Array.from(name.slice(0,120).replace(/[\u0000-\u001F\u007F\u2028-\u202E\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,20).join(''):'';
const formats=['long','portrait','square','story','a4'];
function limited(name,raw,preset) {
  const result=normalizeDesign(raw);
  const label=cleanName(name);
  if(!result||!label)return null;
  const {theme,accent,byline,margin,radius,align,shadow,numbering}=result;
  const row={name:label,style:{theme,accent,byline,margin,radius,align,shadow,numbering}};
  if(formats.includes(preset?.format)){
    row.format=preset.format;
    const c=normalizeCover(preset.coverPreset);
    if(c)row.coverPreset={kind:c.kind,format:c.format};
  }
  return row;
}

// A saved series defines typography and framing, not what the next person
// said. A text-only cover must never become a screenshot automatically.
export function templateDesign(item,current,currentFormat='long'){
  const row=limited(item?.name,item?.style,item);
  if(!row)throw Error('此模板不可用，请换一个。');
  const previous=normalizeDesign(current);
  const title=previous?.title||'',subtitle=previous?.subtitle||'';
  const {format,coverPreset,style}=row;
  const needsTitle=coverPreset?.kind==='quote'&&!title;
  let cover=previous?.cover;
  if(format)cover=coverPreset&&!needsTitle?{...coverPreset,kicker:previous?.cover?.kicker||''}:null;
  const design=normalizeDesign({...style,title,subtitle,cover,byline:style.byline||previous?.byline||''});
  return {design,format:format||currentFormat,needsTitle};
}
const stale=()=>new Error('模板或工作区已变化，请重新打开「我的模板」。');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function createDesignStore(resolve=scopedStorage) {
  let memory=[],epoch=scopeEpoch();
  const issued=new WeakMap();
  function read(){
    if(epoch!==scopeEpoch()){epoch=scopeEpoch();memory=[];}
    if(scopeId()==='locked')return {db:null,stored:[],locked:true};
    try {
      const db=resolve();
      if(!db)return {db:null,stored:[]};
      const value=db.getItem(KEY)||'[]';
      if(value.length>65536)return {db:null,stored:[]};
      const raw=JSON.parse(value);
      if(!Array.isArray(raw))return {db:null,stored:[]};
      const stored=[];
      for(const row of raw.slice(0,LIMIT)){
        const typed=limited(row?.name,row?.style,row);
        if(typed&&!stored.some(x=>x.name===typed.name))stored.push(typed);
      }
      return {db,stored};
    } catch{return {db:null,stored:[]};}
  }
  function list() {
    const {db,stored,locked=false}=read();
    const temp=memory.filter(item=>!stored.some(s=>s.name===item.name))
      .map(item=>({...limited(item.name,item.style,item),temporary:true}));
    const items=[...temp,...stored];
    for(const item of items)issued.set(item,epoch);
    return {persistent:!!db,locked,limit:LIMIT,items};
  }
  function add(name,style,options) {
    // Two-argument callers use the old explicit-byline contract. The editor
    // always passes a third argument and defaults to not storing a byline.
    const source=options&&style?{...style,byline:options.includeByline===true?style.byline:''}:style;
    const item=limited(name,source,{format:options?.format,coverPreset:source?.cover});
    if(!item)throw new Error('请先选择主题，并填写模板名。');
    const {db,stored,locked}=read();
    if(locked)throw stale();
    if([...memory,...stored].some(x=>x.name===item.name))throw new Error('模板名已存在，请换个名字。');
    if(memory.length+stored.length>=LIMIT)throw new Error('最多保留 12 个模板，请先删除不再使用的模板。');
    if(db) {
      try {db.setItem(KEY,JSON.stringify([item,...stored]));return {persistent:true};}
      catch {/* blocked by browser settings or quota */}
    }
    if(epoch!==scopeEpoch())throw stale();
    memory.unshift(item);
    return {persistent:false};
  }
  function remove(item) {
    const {db,stored,locked}=read();
    if(locked||issued.get(item)!==epoch)throw stale();
    const matches=x=>same(x,limited(item.name,item.style,item));
    if(item.temporary){
      if(!memory.some(matches))throw stale();
      memory=memory.filter(x=>!matches(x));
      return;
    }
    if(!db)throw new Error('暂时无法访问本机模板，请检查浏览器存储设置。');
    const next=stored.filter(x=>!matches(x));
    if(next.length===stored.length)throw stale();
    try {
      if(next.length)db.setItem(KEY,JSON.stringify(next));
      else db.removeItem(KEY);
    } catch {throw new Error('删除未成功，请检查浏览器存储设置。');}
  }
  return {list,add,remove};
}
export const designStore=createDesignStore();
/* Non-persistent format preference for this live composition. This keeps
 * Apply → Export aligned with Apply and export while preserving existing presets. */
const preferred=new WeakMap();
export function rememberDesignFormat(design,format) {
  if(design&&typeof design==='object'&&formats.includes(format))preferred.set(design,{epoch:scopeEpoch(),format});
}
export function recalledDesignFormat(design) {
  const last=preferred.get(design);
  return last?.epoch===scopeEpoch()?last.format:undefined;
}

/* A transient network failure locks the hosted window. Keep the unsaved
 * design in memory behind the host gate. Rebind only to the SAME verified
 * workspace, never re-enable a stale adapter or a previous template handle.
 * Sign-out and account change still destroy all dialogs via the host. */
export function bindDraftScope({signal,close,onResume}){
  const owner=scopeId();
  if(signal.aborted||owner==='locked')return ()=>false;
  let stopped=false;
  const off=subscribeScope(next=>{
    if(next==='locked'||stopped||signal.aborted)return;
    if(next!==owner){stopped=true;off();close(true);return;}
    onResume?.();
  });
  signal.addEventListener('abort',off,{once:true});
  return ()=>!stopped&&!signal.aborted&&scopeId()===owner;
}
