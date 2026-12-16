/** Retain a selection, not a project, login or source. Pages are zero based. */
import {readDemo} from './demo-core.js'

const resumePattern=/^#resume-([1-7][012])-(stitch|redact|excerpt|export)-(long|slices|pdf)-([01])-([012])$/
export function resumeState(input){
  const model=readDemo(input)
  const n=input?.page
  // A three-answer sample can never hold more than three outgoing pages.
  // The desk also limits this value against the actual layout on mount.
  const page=model.step==='export'&&Number.isInteger(n)&&n>=0&&n<=2?n:0
  return {...model,page}
}
export function encodeResume(input){
  const {code,step,mode,anonymous,page}=resumeState(input)
  return '#resume-'+[code,step,mode,Number(anonymous),page].join('-')
}
export function decodeResume(fragment){
  const m=typeof fragment==='string'&&resumePattern.exec(fragment)
  if(!m)return null
  const [,code,step,mode,anonymous,page]=m
  return resumeState({code:Number(code),step,mode,anonymous:anonymous==='1',page:Number(page)})
}
