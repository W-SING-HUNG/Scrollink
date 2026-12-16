import {roleInfo} from './roles.js'
// Search facets use only values the user created. They never inspect source
// content, infer who is in the picture, or persist a list of participant names.
export const MASK_PAGE=32
const labels={avatar:'头像',name:'文字',qr:'图码',manual:'手动框选',match:'相似位置',other:'其他'}
function category(m){
  if(m.kind==='name'||m.source==='name')return 'name'
  if(m.kind==='avatar'||m.alias)return 'avatar'
  if(m.kind==='qr')return 'qr'
  if(m.source==='manual'||m.source==='match')return m.source
  return 'other'
}
export function maskIndex(masks,{key='all',page=0,anchor=null}={}){
  const sorted=[...masks].sort((a,b)=>a.y-b.y||a.x-b.x)
  const all=[],groups=new Map(),types=new Map()
  function add(table,key,name,row){
    if(!table.has(key))table.set(key,{name,rows:[]})
    table.get(key).rows.push(row)
  }
  for(const [i,m] of sorted.entries()){
    const type=category(m),role=roleInfo(m.role),alias=m.alias||role?.alias
    const row={m,i,type,label:labels[type]}
    all.push(row)
    add(types,type,labels[type],row)
    if(alias)add(groups,'group:'+alias,'代号 '+alias+(role?.label?' · '+role.label:''),row)
  }
  const options=new Map([['all',{name:'全部位置',rows:all}]])
  for(const [k,v] of [...types,...groups])if(v.rows.length<all.length)options.set(k,v)
  if(!options.has(key))key='all'
  if(anchor&&all.some(row=>row.m.id===anchor)){
    if(!options.get(key).rows.some(row=>row.m.id===anchor))key='all'
    page=Math.floor(options.get(key).rows.findIndex(row=>row.m.id===anchor)/MASK_PAGE)
  }
  const rows=options.get(key).rows,pages=Math.max(1,Math.ceil(rows.length/MASK_PAGE))
  page=Math.min(pages-1,Math.max(0,Math.floor(page)||0))
  return {options,key,page,pages,count:rows.length,rows:rows.slice(page*MASK_PAGE,(page+1)*MASK_PAGE)}
}
