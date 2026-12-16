// Shared HTTP defaults. Public documents, account forms and workbench
// responses must not diverge on caching or on multi-cookie semantics.
const base={
  'Cache-Control':'private, no-store, max-age=0, must-revalidate',
  'Vary':'Cookie',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  'X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(),microphone=(),geolocation=(),payment=()',
  'Referrer-Policy':'same-origin',
  'X-Robots-Tag':'noindex,noarchive,nofollow'
}
export const markup="default-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; script-src 'self'; form-action 'self'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'"
export const response=(body,status,headers={},cookies=[])=>{
  const h=new Headers({...base,...headers})
  for(const cookie of cookies)h.append('Set-Cookie',cookie)
  return new Response(body,{status,headers:h})
}
export const page=(html,status=200,headers={},cookies=[])=>response(html,status,{'Content-Type':'text/html; charset=utf-8',...headers},cookies)
export const json=(data,status=200,cookies=[])=>response(JSON.stringify(data),status,{'Content-Type':'application/json;charset=utf-8'},cookies)
export const redirect=(path,cookies=[])=>response(null,303,{Location:path},cookies)
