/** Signed-in home. The project shelf stays active while an editor is open,
 * but no sample rasters are decoded until that exercise is requested. */
import {dialog} from './ui.js'
import {archiveSupport} from './archive.js'
import {projectFileEntry} from './projects.js'
import {renderRecent} from './recents.js'
import {renderTryout} from './tryout.js'
import {scopeId} from './account-scope.js'

// A standalone file must never send the user to the root of a local drive.
export function bindDeskBrand(link,runtime){
  if(runtime!=='site')return
  link.href='/'
  link.target='_top'
  link.rel='noreferrer'
  link.title='返回官网'
  link.setAttribute('aria-label','叠影 · 返回官网')
}

export function shelfState(count,canOpen){
  return {empty:count===0,open:count>=0&&canOpen,manage:count>=0&&canOpen}
}

export function mountWorkbench({root,onOpen,onEdit,onOriginal,blocked}){
  const get=selector=>root.querySelector(selector)
  bindDeskBrand(get('#desk-brand'),document.documentElement.dataset.runtime)
  const access=get('#desk-reopen')
  const empty=get('#desk-empty')
  const manage=get('[data-act=library]')
  const file=projectFileEntry({openDoc:(state,info)=>{
    if(!blocked()&&!root.hidden&&scopeId()!=='locked')onOpen(state,info)
  }})
  file.choose.className='desk-archive'
  access.append(file.choose,file.chooser)
  const recent=renderRecent({
    root:get('#recent-root'),onOpen,library:manage,
    onCount(count){
      const state=shelfState(count,archiveSupport())
      empty.hidden=!state.empty
      access.hidden=!state.open
      manage.hidden=!state.manage
      get('.desk-shelf').removeAttribute('aria-busy')
    }
  })
  // Keep the original motion observers bound to this one DOM node while
  // using the same modal ownership and Escape handling as the editor.
  const tray=get('#tryout-root')
  const trigger=get('[data-practice]')
  trigger.addEventListener('click',()=>{
    if(blocked()||root.hidden||scopeId()==='locked')return
    const sheet=dialog({title:'练习匿名',className:'desk-practice',width:980})
    sheet.body.append(tray)
    tray.hidden=false
    const leave=fn=>(...args)=>{
      if(sheet.close())return fn(...args)
    }
    const practice=renderTryout({root:tray,onEdit:leave(onEdit),onOriginal:leave(onOriginal)})
    sheet.signal.addEventListener('abort',()=>{
      practice.dispose()
      tray.hidden=true
      root.append(tray)
    },{once:true})
  })
  return recent
}
