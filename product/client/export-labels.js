/* Output-only text decisions. The editor, templates and project retain
 * their source values. Only selected text reaches any rendering backend.
 */
import {normalizeDesign} from './design.js';
import {coverSizes,coverGeometry} from './design-cover.js';
import {safeStem} from './export-render.js';

const fields=[
  ['byline','署名'],['title','标题'],['subtitle','副标题'],['kicker','封面专栏']
];
export function excludedLabels(raw) {
  return Array.isArray(raw)?fields.map(([key])=>key).filter(k=>raw.includes(k)):[];
}
export function labelChoices(raw,filename) {
  const design=normalizeDesign(raw);
  const items=fields.map(([key,label])=>({key,label,text:key==='kicker'?design?.cover?.kicker:design?.[key]}))
    .filter(row=>row.text);
  const name=safeStem(filename);
  if(name!==safeStem(''))items.push({key:'name',label:'自定文件名',text:name});
  return items;
}
export function publicationLabelNote(raw,filename,excluded=[],skipCover=false) {
  const fields=labelChoices(raw,filename);
  if(!fields.length)return '';
  const hidden=fields.filter(f=>excluded.includes(f.key)||skipCover&&f.key==='kicker');
  const shown=fields.length-hidden.length;
  return hidden.length?(shown?'将保留 '+shown+' 项文字，':'')+'已隐藏 '+hidden.length+' 项。':
    fields.length===1?'含'+fields[0].label+'。':'含'+fields[0].label+'等 '+fields.length+' 项文字。';
}
export function preparePublication(raw,layout,excluded=[]) {
  const original=normalizeDesign(raw),design=normalizeDesign(original);
  const hidden=excludedLabels(excluded);
  const result={design,lockedFrame:null,skipCover:false};
  if(!design||!hidden.length)return result;
  let changed=false;
  for(const key of hidden){
    const target=key==='kicker'?design.cover:design;
    if(!target?.[key])continue;
    target[key]='';changed=true;
  }
  if(!design.cover||!changed)return result;
  // An existing text-only poster cannot silently become a picture poster.
  if(original.cover.kind==='quote'&&original.title&&!design.title){
    delete design.cover;
    result.skipCover=true;
    return result;
  }
  const size=coverSizes[original.cover.format];
  const {media}=coverGeometry({...size,layout,design:original});
  if(media)result.lockedFrame={width:layout.width,height:layout.height,
    from:media.crop,to:media.crop+media.count};
  return result;
}

export function openLabelCheck({ui,original,filename,excluded=[],onApply}){
  const entries=labelChoices(original,filename);
  if(!entries.length)return;
  const {body,footer,close,signal}=ui.dialog({title:'检查导出文字',width:478,className:'dlv-words'});
  const hidden=new Set(excludedLabels(excluded));
  const quote=original?.cover?.kind==='quote'&&!!original.title;
  body.innerHTML='<div class="word-top"><strong>勾选要保留的内容</strong><button type="button" class="dlv-link"></button></div>'+
    '<div class="word-list"></div><p class="word-hint" role="status"></p>'+
    '<p class="word-note">设置用于本次导出。检查截图内容请用「逐屏检查」。</p>';
  footer.innerHTML='<button type="button" class="btn">取消</button><button type="button" class="btn primary">应用设置</button>';
  const list=body.querySelector('.word-list'),swap=body.querySelector('.dlv-link');
  const hint=body.querySelector('.word-hint'),radios=new Map();
  for(const {key,label,text} of entries){
    const row=document.createElement('label');
    const input=document.createElement('input');
    input.type='checkbox';input.checked=!hidden.has(key);
    input.setAttribute('aria-label','保留'+label);
    const name=document.createElement('span');name.textContent=label;
    const value=document.createElement('strong');value.textContent=text;
    row.append(input,name,value);list.append(row);
    radios.set(key,input);
  }
  const skipped=()=>quote&&!radios.get('title')?.checked;
  function sync(){
    const skip=skipped();
    if(radios.has('kicker'))radios.get('kicker').disabled=skip;
    const any=Array.from(radios.values()).some(i=>i.checked&&!i.disabled);
    swap.textContent=any?'全部隐藏':'全部保留';
    const notes=[];
    if(skip)notes.push('引语标题已隐藏，已移除引语封面。');
    if(radios.has('name')&&!radios.get('name').checked)notes.push('文件名将重置为 Scrollink。');
    hint.textContent=notes.join(' ');
    hint.hidden=!notes.length;
  }
  list.addEventListener('change',sync,{signal});
  swap.addEventListener('click',()=>{
    const all=!Array.from(radios.values()).some(i=>i.checked&&!i.disabled);
    for(const i of radios.values())i.checked=all;
    sync();
  },{signal});
  footer.querySelector('button').addEventListener('click',()=>close(),{signal});
  footer.querySelector('.primary').addEventListener('click',()=>{
    for(const [key,input] of radios){
      if(!input.checked)hidden.add(key);else hidden.delete(key);
    }
    if(close()!==false)onApply({excluded:excludedLabels([...hidden]),name:safeStem(hidden.has('name')?'':filename)});
  },{signal});
  sync();
}
