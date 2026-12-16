/*
 * One conversation excerpt per social group. Pagination reuses
 * the ordinary whitespace/annotation planner. Only synthetic separator rows
 * disappear, and only between groups. Each page still refers to the same
 * post-redaction output coordinates as the proof and manual reviewer.
 */
import {planCuts,formats} from './export-plan.js';
import {designedPages} from './design.js';

export function groupableSpans(excerptInfo,height){
  const spans=excerptInfo?.spans;
  if(!Array.isArray(spans)||spans.length<2||spans.length>49||!Number.isSafeInteger(height))return null;
  let end=0;
  for(const [index,s] of spans.entries()){
    if(!Number.isSafeInteger(s?.y)||!Number.isSafeInteger(s?.h)||s.h<1||
       (index===0?s.y!==0:s.y<=end)||s.y+s.h>height)return null;
    end=s.y+s.h;
  }
  return end===height?spans.map(({y,h})=>({y,h})):null;
}
export function defaultGroups(excerpt,spans,width){
  // Avoid automatically padding many tiny high-resolution clippings into
  // a several-hundred-megapixel album. The explicit switch remains available.
  return Boolean(spans&&excerpt?.mode==='keep'&&width*width*spans.length*1.9<110000000);
}
export function groupPlan(options){
  const {width,sourceWidth=width,height,profile,profileWidth,masks=[],format='portrait',spans}=options;
  if(!spans||format==='a4')return planCuts(options);
  if(!groupableSpans({spans},height)||!formats[format])throw Error('分段位置不完整，请重新摘录。');
  const cuts=[0],groups=[],costs=[];
  const nominal=width*formats[format].h/formats[format].w;
  const singleLimit=sourceWidth*formats[format].h/formats[format].w*1.08;
  for(const [index,{y,h}] of spans.entries()){
    const end=y+h;
    const local=profile?.slice(Math.floor(profile.length*y/height),Math.ceil(profile.length*end/height));
    const covered=masks.filter(m=>m.y<end&&m.y+m.h>y).map(m=>({y:m.y-y,w:m.w,h:m.h}));
    // A complete short answer is preferable to cutting off its last
    // sentence just because the optional title has taken a few more lines.
    const part=h<=singleLimit?{cuts:[0,h],costsAt:()=>0}:
      planCuts({width,height:h,profile:local,profileWidth,format,masks:covered});
    const count=part.cuts.length-1;
    for(let j=1;j<=count;j++){
      cuts.push(j===count?spans[index+1]?.y??height:y+part.cuts[j]);
      groups.push({index,total:spans.length,part:j,parts:count,start:y,end});
    }
    costs.push({y,end,costsAt:part.costsAt});
    if(groups.length>512)throw new RangeError('按段分张超过 512 张，请减少摘录段数或改用连续分张。');
  }
  const costsAt=row=>{
    const p=costs.find(v=>row>v.y&&row<v.end);
    return p?p.costsAt(row-p.y):0;
  };
  return {cuts,groups,nominal,costsAt};
}
export function publicationPages({plan,...opts}){
  if(!plan?.groups||opts.mode!=='slices')return designedPages({...opts,cuts:plan?.cuts});
  const {groups,cuts}=plan;
  const joined=[0];
  const rows=groups.map((g,i)=>{
    const from=cuts[i],to=Math.min(g.end,cuts[i+1]);
    if(from<g.start||to<=from||to>g.end||g.part===1&&from!==g.start||g.part===g.parts&&to!==g.end){
      throw Error('分段边界有误，请恢复自动分页。');
    }
    joined.push(joined.at(-1)+to-from);
    return {from,to,group:g};
  });
  // Lay out the true selected heights first; then project those intervals
  // back onto the composed body. No extra canvas or copied source is used.
  const pages=designedPages({...opts,height:joined.at(-1),cuts:joined});
  return pages.map((page,i)=>({...page,...rows[i]}));
}
export function tunableCuts(plan){
  if(!plan)return [];
  const result=[];
  for(let i=1;i<plan.cuts.length-1;i++){
    if(!plan.groups||plan.groups[i].index===plan.groups[i-1].index)result.push(i);
  }
  return result;
}

// A change of ratio or mat can give an earlier excerpt more or fewer pages.
// Keep showing the first row the reader had on screen, not an unrelated
// answer which happens to have inherited the old page number.
export function excerptPageIndex(pages,previous,fallback){
  if(previous?.group && pages[0]?.group){
    const row=previous.from;
    const found=pages.findIndex(p=>p.group.index===previous.group.index && p.from<=row && row<p.to);
    if(found>=0)return found;
  }
  return fallback;
}
