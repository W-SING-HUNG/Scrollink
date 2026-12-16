import {createServer} from 'node:http'
import {once} from 'node:events'

const MAX=8192
// The public URL is supplied by the operator, never inferred from forwarded
// headers. A trusted local TLS terminator must preserve that exact Host.
export function listener({site,origin}) {
  const canonical=new URL(origin)
  return async (incoming,outgoing)=>{
    const fail=(code,message)=>{
      if(outgoing.headersSent){outgoing.end();return}
      outgoing.writeHead(code,{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      outgoing.end(message)
    }
    try{
      const path=incoming.url
      if(incoming.headers.host!==canonical.host||!/^\/[^/\\]*/.test(path)||path.startsWith('//')||path.includes('\\')||path.length>2048)return fail(421,'请使用正确的网站地址。')
      if(!['GET','POST'].includes(incoming.method))return fail(405,'请求方式不支持。')
      if(incoming.headers['content-encoding'])return fail(415,'表单格式不支持。')
      if(Number(incoming.headers['content-length']||0)>MAX)return fail(413,'表单太长。')
      const bytes=[]
      let size=0
      for await(const part of incoming){
        size+=part.length
        if(size>MAX)return fail(413,'表单太长。')
        bytes.push(part)
      }
      if(incoming.method==='GET'&&size)return fail(400,'表单格式不正确。')
      const headers=new Headers()
      for(const key of ['host','origin','cookie','content-type','sec-fetch-site','x-scrollink-action']){
        const value=incoming.headers[key]
        if(typeof value==='string')headers.set(key,value)
      }
      const req=new Request(origin+path,{method:incoming.method,headers,body:size?Buffer.concat(bytes):undefined})
      const res=await site.fetch(req)
      for(const [k,v] of res.headers)if(k!=='set-cookie')outgoing.setHeader(k,v)
      const list=res.headers.getSetCookie()
      if(list.length)outgoing.setHeader('Set-Cookie',list)
      if(canonical.protocol==='https:')outgoing.setHeader('Strict-Transport-Security','max-age=86400')
      const buffer=Buffer.from(await res.arrayBuffer())
      outgoing.setHeader('Content-Length',buffer.length)
      outgoing.writeHead(res.status)
      outgoing.end(buffer)
    }catch{
      fail(503,'服务暂时不可用，请稍后重试。')
    }
  }
}
// Preserve the configured origin for a production deployment. Only a local
// trial or an in-memory test may ask the OS for an ephemeral loopback port.
function checkPort(port){
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port')
}
async function bind(port){
  const server=createServer({maxHeaderSize:16384,headersTimeout:15000,requestTimeout:20000})
  server.requestTimeout=20000
  server.maxHeadersCount=80
  server.keepAliveTimeout=5000
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  return server
}
function serve(server,handler,site){
  server.on('request',handler)
  let pending
  return ()=>pending??=(async()=>{
    const closed=once(server,'close')
    server.close()
    await closed
    await site.close()
  })()
}
export async function listen({site,origin,port}){
  checkPort(port)
  const handler=listener({site,origin})
  return serve(await bind(port),handler,site)
}
export async function listenLocal({site,port}){
  if(port!==0)checkPort(port)
  const server=await bind(port)
  const origin='http://127.0.0.1:'+server.address().port
  return {origin,stop:serve(server,listener({site,origin}),site)}
}
