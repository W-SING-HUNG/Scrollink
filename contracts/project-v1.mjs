/**
 * Offline contract for a possible future, opt-in sync adapter. Not a route,
 * database migration, assertion that a blob is encrypted, or permission to
 * transmit anything. There is no importing production code. Tests exercise
 * the exact local project identifiers without sending the project or name.
 */
import {z} from 'zod'
const id=z.string().regex(/^[0-9a-f]{32}$/)
const digest=z.string().regex(/^[0-9a-f]{64}$/)
const shared={version:z.literal(1),projectId:id,revision:id}
const base=z.discriminatedUnion('operation',[
  z.strictObject({...shared,operation:z.literal('put'),baseRevision:id.nullable(),archive:z.literal('SCROLL02'),
    bytes:z.number().int().positive().max(300*1024*1024),sha256:digest}),
  z.strictObject({...shared,operation:z.literal('remove'),baseRevision:id})
])
export const mutation=base.refine(x=>x.baseRevision!==x.revision,'A new revision is required')
/**
 * authenticatedOwner must be obtained only on the server from the verified
 * session. Never deserialize it or a project owner from the request body.
 * lookup is a trusted owner-scoped query result, not arbitrary form data.
 * A real adapter must recheck the base revision in the same DB transaction.
 */
export function evaluateChange(authenticatedOwner,proposal,lookup){
  if(typeof authenticatedOwner!=='string'||authenticatedOwner.length===0)return {outcome:'require-identity'}
  const checked=mutation.safeParse(proposal)
  if(!checked.success)return {outcome:'invalid'}
  const item=checked.data
  if(lookup&&(lookup.ownerId!==authenticatedOwner||lookup.projectId!==item.projectId))return {outcome:'unavailable'}
  if(lookup?.revision===item.revision){
    const {ownerId,...prior}=lookup
    const same=Object.keys(item).every(k=>item[k]===prior[k])
    return {outcome:same?'unchanged':'conflict'}
  }
  if(item.baseRevision!==(lookup?.revision??null)||lookup?.operation==='remove')return {outcome:'conflict'}
  const record=Object.freeze({ownerId:authenticatedOwner,...item})
  return {outcome:'eligible',record}
}
