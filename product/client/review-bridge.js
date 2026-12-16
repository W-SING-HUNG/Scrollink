// One live composition only. The receipt is opaque and tied by share-lens
// to these painter + geometry references. It never goes into a project.
export function createReviewBridge(build) {
  let active
  function reset(){active=null}
  function snapshot(doc){
    if(!doc)throw new TypeError('尚未打开项目。')
    if(active?.doc!==doc){
      reset()
      const value=build(doc)
      active={doc,value,receipt:null}
    }
    const entry=active
    return {...entry.value,
      initialReviewState:entry.receipt,
      onReviewState:receipt=>{if(entry===active)entry.receipt=receipt}
    }
  }
  return {reset,snapshot}
}

