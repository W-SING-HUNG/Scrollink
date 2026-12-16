/**
 * A seam has two source coordinates, not just a fragment in the middle.
 * Reuse the viewport renderer so viewing more of the document never implies
 * rasterising an entire 64 MP composite or reading unclipped raw pixels.
 */
import {createSheet} from './excerpt-view.js';

const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));

export function visibleJoin(layout,index){
  const [a,b]=layout.segments.slice(index,index+2);
  if(!a||!b||layout.seams[index]?.y!==a.y+a.h||b.y!==a.y+a.h)throw Error('接缝位置不可用');
  return [
    {height:a.frame.height,top:a.top,bottom:a.bottom,row:a.frame.height-a.bottom},
    {height:b.frame.height,top:b.top,bottom:b.bottom,row:b.top},
    {height:layout.height,top:0,bottom:0,row:b.y}
  ];
}

/** Translate a screen drag into the rows removed at the relevant edge.
 * Positive pointer delta means DOWN on the paper, not "more crop".
 * This is intentionally opposite to dragging an image under a fixed rule. */
export function edgeDrag(initial,dy,scale,side,range){
  if(!(scale>0)||!Number.isFinite(dy))return initial;
  return clamp(initial+Math.round(dy/scale)*(side===0?-1:1),range.min,range.max);
}

export function joinBoardMarkup(){
  const tabs=[0,1,2].map(k=>'<button type="button" data-sheet="'+k+'"></button>').join('');
  const panes=[0,1,2].map(k=>
    '<section class="jn-pane" data-sheet="'+k+'">'+
      '<header><strong></strong><button type="button" class="jn-zoom"></button></header>'+
      '<div class="jn-view">'+
        '<div class="jn-scroll" role="region" tabindex="0">'+
          '<div class="jn-paper"><canvas aria-hidden="true"></canvas>'+
            (k===2?'<div class="jn-mark" aria-hidden="true"></div>':
              '<div class="jn-top" aria-hidden="true"></div><div class="jn-bottom" aria-hidden="true"></div>'+
              '<div class="jn-edge" tabindex="0" role="slider" aria-orientation="vertical"><span></span></div>')+
          '</div>'+
        '</div>'+
        '<button type="button" class="jn-back" hidden>回到接缝</button>'+
      '</div>'+
    '</section>').join('');
  return '<div class="jn-mobile"><div role="group" aria-label="查看原图或结果">'+tabs+
    '</div><button type="button" class="jn-zoom"></button></div>'+
    '<div class="jn-board">'+panes+'</div>';
}

/** The two source panes always receive anchored, flattened sheets. The
 * third pane is the real document in output coordinates, not an enlarged
 * crop. Moving or zooming a viewport must never modify either cut. */
export function createJoinBoard({body,signal,ui,onError,onDrag,onCommit,onNudge,onPane}){
  const $=q=>body.querySelector(q);
  const mobile=window.matchMedia('(max-width: 679px)');
  const tabs=[...body.querySelectorAll('.jn-mobile [data-sheet]')];
  const mobileZoom=$('.jn-mobile .jn-zoom');
  const board=$('.jn-board');
  let panes=[],pair=-1,active=2,large=-1,whole=false,drag=null,failure=false,latest=null;
  const sheets=[null,null,null];
  // A short landscape pane must not turn a 700 px phone capture into a
  // postage stamp. Start at reading width there; the same zoom button can
  // always show an entire source. Mobile and desktop share the same sheets.
  let compact=false,solo=false;
  const fitHere=new Set();
  function failed(){
    if(failure||signal.aborted)return;
    failure=true;
    board.classList.add('is-broken');
    onError();
  }
  function overview(k){return k<2?k!==large&&(!compact||fitHere.has(k)):whole}
  function recenter(k,row){
    const item=panes[k];
    item.sheet.resize();
    item.sheet.focus(row??item.row);
    item.refresh();
  }
  function configure(reset=false){
    if(!latest||signal.aborted||failure)return;
    const narrow=mobile.matches;
    const short=board.clientHeight>0&&board.clientHeight<351;
    if(!drag&&short!==compact){compact=short;fitHere.clear()}
    board.classList.toggle('is-open',!narrow&&large!==-1);
    board.classList.toggle('is-solo',!narrow&&solo);
    for(const [k,item] of panes.entries()){
      const hidden=narrow?k!==active:k!==2&&(solo||large!==-1&&k!==large);
      item.el.hidden=hidden;
      tabs[k].setAttribute('aria-pressed',String(k===active));
      const name=k===2?'拼接结果':'第 '+(pair+k+1)+' 张';
      item.name.textContent=tabs[k].textContent=name;
      item.scroll.setAttribute('aria-label',name+'，可上下浏览');
      const title=k===2?(solo?'返回对照':whole?'看接缝':'看全图'):
        overview(k)?'放大':!narrow&&large===k?'返回对照':'看全图';
      const icon=overview(k)?'zoom-in':'zoom-out';
      for(const button of k===active?[item.zoom,mobileZoom]:[item.zoom]){
        const label=title+' · '+name;
        if(button.getAttribute('aria-label')!==label){
          button.setAttribute('aria-label',label);
          button.title=title;
          button.innerHTML=ui.icon(icon,15)+'<span>'+title+'</span>';
        }
      }
      item.page.dataset.overview=String(overview(k));
      if(hidden)continue;
      item.sheet.update(sheets[k],overview(k));
      item.sheet.resize();
      if(reset)recenter(k);
      item.refresh();
    }
    onPane?.(narrow?active:solo?-2:large===-1?-1:-3);
  }
  function toggle(k,row,fromPage=false){
    if(drag||failure)return;
    const narrow=mobile.matches;
    if(k===2){
      if(solo){solo=false;row=undefined}
      else if(fromPage&&!narrow){solo=true;whole=false}
      else whole=!whole;
    }else if(large===k){
      large=-1;
      if(narrow&&compact)fitHere.add(k);
    }else if(!overview(k)&&(!fromPage||narrow)){
      fitHere.add(k);
    }else large=k;
    configure();
    recenter(k,overview(k)?undefined:row);
  }
  function exitZoom(){
    if(!solo&&large===-1)return false;
    const k=solo?2:large;
    toggle(k);
    panes[k].scroll.focus({preventScroll:true});
    return true;
  }
  function cancel(){
    if(!drag)return false;
    const held=drag;
    drag=null;
    held.edge.removeAttribute('data-moving');
    if(held.edge.hasPointerCapture?.(held.id))held.edge.releasePointerCapture(held.id);
    onCommit(held.index,held.side,true);
    return true;
  }
  function install(el,k){
    const by=q=>el.querySelector(q);
    const name=by('strong'),zoom=by('.jn-zoom'),scroll=by('.jn-scroll'),page=by('.jn-paper');
    const edge=by('.jn-edge'),back=by('.jn-back');
    const item={name,scroll,el,page,zoom,edge,row:0};
    const sheet=item.sheet=createSheet(scroll,signal,failed,{page,inset:9,pad:17,minWidth:1,pinRow:()=>item.row});
    const refresh=item.refresh=()=>{
      if(el.hidden||!scroll.clientHeight)return;
      const y=page.offsetTop+item.row*sheet.scale-scroll.scrollTop;
      back.hidden=overview(k)||!!drag||y>=0&&y<=scroll.clientHeight;
      if(!back.hidden)back.dataset.above=String(y<0);
    };
    zoom.onclick=()=>toggle(k);
    back.onclick=()=>{recenter(k);scroll.focus({preventScroll:true})};
    scroll.addEventListener('scroll',refresh,{passive:true,signal});
    scroll.addEventListener('keydown',e=>{
      if(e.target===scroll&&(e.key==='Enter'||e.key===' ')){
        e.preventDefault();toggle(k,undefined,true);
      }
    },{signal});
    // Scroll first. Click only on pointer-up without movement. In particular
    // touching the chat or using a wheel does NOT change a cut.
    let read=null;
    page.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary||drag||edge?.contains(e.target))return;
      read={id:e.pointerId,x:e.clientX,y:e.clientY,start:scroll.scrollTop};
      if(e.pointerType==='mouse')page.setPointerCapture(e.pointerId);
    };
    page.onpointermove=e=>{
      if(!read||read.id!==e.pointerId)return;
      const dy=e.clientY-read.y;
      if(Math.max(Math.abs(e.clientX-read.x),Math.abs(dy))>4)read.moved=true;
      if(read.moved&&e.pointerType==='mouse'){
        scroll.scrollTop=read.start-dy;
        page.classList.add('is-reading');
      }
    };
    page.onpointerup=e=>{
      if(!read||read.id!==e.pointerId)return;
      const start=read;
      read=null;page.classList.remove('is-reading');
      if(start.moved||Math.abs(scroll.scrollTop-start.start)>3)return;
      toggle(k,sheet.rowAt(e.clientY),true);
    };
    page.onpointercancel=page.onlostpointercapture=()=>{read=null;page.classList.remove('is-reading')};
    if(!edge)return item;
    edge.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary||drag||failure||item.disabled)return;
      const scale=page.getBoundingClientRect().height/item.height;
      if(!(scale>0))return;
      e.preventDefault();e.stopPropagation();
      edge.focus({preventScroll:true});
      edge.setPointerCapture(e.pointerId);
      drag={edge,id:e.pointerId,index:pair,side:k,y:e.clientY,scale,cut:item.cut,range:item.range};
      edge.dataset.moving='true';refresh();
    };
    edge.onpointermove=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const dy=e.clientY-drag.y;
      if(!drag.moved&&Math.abs(dy)<2)return;
      drag.moved=true;
      const next=edgeDrag(drag.cut,dy,drag.scale,k,drag.range);
      if(next!==item.cut)onDrag(pair,k,next);
    };
    edge.onpointerup=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      drag=null;
      edge.removeAttribute('data-moving');
      onCommit(pair,k,false);refresh();
    };
    edge.onpointercancel=edge.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel()};
    edge.onkeydown=e=>{
      if(item.disabled||drag||failure)return;
      const sign=k?1:-1;
      let v=item.cut;
      if(e.key==='Home')v=k?item.range.min:item.range.max;
      else if(e.key==='End')v=k?item.range.max:item.range.min;
      else if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
        v+=sign*(e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:1)*(e.shiftKey?10:1);
      }else return;
      e.preventDefault();e.stopPropagation();onNudge(pair,k,v);
      if(back.hidden===false)recenter(k);
    };
    return item;
  }
  panes=[...board.querySelectorAll('.jn-pane')].map(install);
  for(const [k,b] of tabs.entries())b.onclick=()=>{
    if(drag)return;
    active=k;configure();recenter(k);
  };
  mobileZoom.onclick=()=>toggle(active);
  const rearrange=()=>{cancel();large=-1;solo=false;active=2;fitHere.clear();configure(true)};
  mobile.addEventListener('change',rearrange,{signal});
  window.addEventListener('resize',()=>{cancel();configure()},{signal});
  if(typeof ResizeObserver==='function'){
    const obs=new ResizeObserver(()=>{
      if(!drag&&board.clientHeight&&compact!==(board.clientHeight<351))configure();
    });
    obs.observe(board);
    signal.addEventListener('abort',()=>obs.disconnect(),{once:true});
  }
  function update({index,view,sources,ranges,busy}){
    if(signal.aborted||failure)return;
    try{
      const changed=index!==pair;
      const geometry=visibleJoin(view.layout,index);
      const moved=changed||latest!==view;
      if(changed){pair=index;large=-1;whole=false;solo=false;active=2;fitHere.clear()}
      latest=view;
      for(const [k,g] of geometry.entries()){
        const item=panes[k],{page,edge}=item;
        const percent=y=>100*y/g.height+'%';
        item.row=g.row;item.height=g.height;
        sheets[k]=k===2?view:sources[k];
        if(!edge){
          page.querySelector('.jn-mark').style.top=percent(g.row);
          continue;
        }
        page.querySelector('.jn-top').style.height=percent(g.top);
        page.querySelector('.jn-bottom').style.height=percent(g.bottom);
        const label='第 '+(index+k+1)+' 张'+(k?'起点':'终点');
        item.cut=k?g.top:g.bottom;item.range=ranges[k];
        item.disabled=busy||item.range.min===item.range.max;
        edge.setAttribute('aria-disabled',String(item.disabled));
        edge.setAttribute('aria-label',label);
        edge.title='拖动'+label+'，或用方向键微调';
        edge.setAttribute('aria-valuemin',String(k?item.range.min:g.height-item.range.max));
        edge.setAttribute('aria-valuemax',String(k?item.range.max:g.height-item.range.min));
        edge.setAttribute('aria-valuenow',String(g.row));
        edge.setAttribute('aria-valuetext','第 '+g.row+' 行，'+(k?'顶部':'底部')+'裁去 '+item.cut+' 像素');
        edge.style.top=percent(g.row);
      }
      configure(changed);
      if(moved&&!changed)recenter(2);
    }catch(e){failed(e)}
  }
  return {update,cancel,exitZoom,get dragging(){return !!drag},
    get current(){return mobile.matches?active:-1},
    result(){if(mobile.matches)active=2;large=-1;whole=false;solo=false;fitHere.clear();configure(true)}
  };
}
