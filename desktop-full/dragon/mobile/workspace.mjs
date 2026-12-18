import {panel} from './panel.mjs'
import {readFileSync,statSync,createReadStream} from 'node:fs'
import {join,extname} from 'node:path'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {request} from 'node:http'
import {pipeline} from 'node:stream'
import {createGzip} from 'node:zlib'

const dist=join(import.meta.dirname,'../../node_modules/@deepseek-ai/dsh-web-frontend/dist')
const mime={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.png':'image/png','.wasm':'application/wasm','.webmanifest':'application/manifest+json','.json':'application/json','.ttf':'font/ttf','.html':'text/html'}
const random=()=>randomBytes(32).toString('hex')
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const keyHash=t=>createHash('sha256').update(t).digest('hex')
const read=p=>{try{return JSON.parse(readFileSync(p,'utf8'))}catch{return {}}}
export function workspace(ctx,folder,server){
  const file=join(folder,'device.json'),grant=join(folder,'workspace.json')
  const dashboard=panel(ctx,folder)
  const peers=new Map()
  const permitted=hash=>same(hash,read(file).hash)&&same(hash,read(grant).hash)
  function close(hash){
    if(hash===undefined){for(const key of peers.keys())close(key);return}
    const old=peers.get(hash)
    if(!old)return
    peers.delete(hash)
    for(const socket of old.sockets)socket.destroy()
    old.peer.dispose?.()
  }
  const timer=setInterval(()=>{
    for(const live of peers.values())if(!permitted(live.hash)||(!live.sockets.size&&Date.now()-live.last>120000))close(live.hash)
  },1500)
  timer.unref()
  ctx.effect(()=>()=>{clearInterval(timer);close()},'mobile workspace')
  ctx.connection.authentication.register({
    authenticate({headers}){
      const proof=headers instanceof Headers?headers.get('x-dragon-peer'):headers['x-dragon-peer']
      for(const live of peers.values())if(same(live.proof,proof)&&permitted(live.hash))return live.peer
    }
  })
  function open(key,port){
    const hash=keyHash(key)
    if(!permitted(hash))return {enabled:false}
    if(!Number.isInteger(port)||port<1024||port>65535)throw Error('port')
    close(hash)
    const peer=ctx.connection.createPeer({principal:{kind:'owner'}})
    const live={peer,hash,proof:random(),token:random(),addr:'127.0.0.1:'+port,sockets:new Set(),last:Date.now()}
    peers.set(hash,live)
    return {enabled:true,token:live.token}
  }
  function authorize(req,ws){
    const h=req.headers
    const s=[...peers.values()].find(p=>same(p.token,h.cookie?.match(/(?:^|; *)dragon=([a-f0-9]{64})(?:;|$)/)?.[1]))
    if(!s||h.host!==s.addr||!permitted(s.hash))return
    if((ws||h.origin!==undefined||req.method!=='GET'&&req.method!=='HEAD')&&h.origin!=='http://'+s.addr)return
    if(h['sec-fetch-site']&&!['none','same-origin'].includes(h['sec-fetch-site']))return
    if(!same(s.token,h.cookie?.match(/(?:^|; *)dragon=([a-f0-9]{64})(?:;|$)/)?.[1]))return
    if(!/^\/(?!\/)/.test(req.url)||/[\\#]/.test(req.url))return
    if(!s.sockets.has(req.socket)){
      const socket=req.socket
      s.sockets.add(socket)
      socket.once('close',()=>{s.sockets.delete(socket);s.last=Date.now()})
    }
    s.last=Date.now()
    return s
  }
  function proxy(req,s,ws){
    const port=ctx.webServer.port,host='127.0.0.1:'+port
    const headers={host,origin:'http://'+host,'sec-fetch-site':'same-origin','x-dragon-peer':s.proof}
    for(const k of ['accept','accept-encoding','content-type','content-length','if-none-match','range','if-range','accept-language','x-requested-with','x-dsh-request']){
      if(req.headers[k])headers[k]=req.headers[k]
    }
    if(ws){
      headers.upgrade='websocket'
      headers.connection='Upgrade'
      for(const k of ['sec-websocket-key','sec-websocket-version','sec-websocket-protocol','sec-websocket-extensions'])if(req.headers[k])headers[k]=req.headers[k]
    }
    return request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers})
  }
  server.on('upgrade',(req,socket,head)=>{
    socket.on('error',()=>socket.destroy())
    const s=authorize(req,true)
    if(!s||req.method!=='GET'||req.headers.upgrade?.toLowerCase()!=='websocket')return socket.destroy()
    const r=proxy(req,s,true)
    r.on('error',()=>socket.destroy())
    r.on('response',res=>{res.destroy();socket.destroy()})
    socket.on('close',()=>r.destroy())
    r.on('upgrade',(res,up,initial)=>{
      if(socket.destroyed||peers.get(s.hash)!==s){up.destroy();return}
      up.on('error',()=>socket.destroy())
      up.on('close',()=>socket.destroy())
      socket.on('close',()=>up.destroy())
      socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n')
      for(const k of ['sec-websocket-accept','sec-websocket-extensions','sec-websocket-protocol'])if(res.headers[k])socket.write(k+': '+res.headers[k]+'\r\n')
      socket.write('\r\n')
      if(initial.length)socket.write(initial)
      if(head.length)up.write(head)
      up.pipe(socket).pipe(up)
    })
    r.end()
  })
  function handle(req,res){
    res.setHeader('cache-control','no-store')
    res.setHeader('x-content-type-options','nosniff')
    res.setHeader('referrer-policy','no-referrer')
    const s=authorize(req,false)
    if(!s){res.writeHead(403);res.end();return}
    const p=req.url.split('?')[0]
    if(p.startsWith('/dragon/'))return dashboard.serve(req,res).catch(()=>{if(!res.headersSent)res.writeHead(404);res.end()})
    if(p==='/'||p==='/index.html'){
      res.setHeader('content-type','text/html; charset=utf-8')
      res.setHeader('content-security-policy',"frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'; connect-src 'self' ws://"+s.addr+" blob: data:")
      const html=readFileSync(join(dist,'index.html'),'utf8').replace('<head>','<head><script>globalThis.dragonMobile=true</script><style>html,body{overscroll-behavior:none;-webkit-text-size-adjust:100%;background:#151517}</style>')
      res.end(ctx.webServer.renderIndex(html,s.peer))
      return
    }
    if(/^\/(?:assets\/|preview\/)?[\w.-]+$/.test(p)&&Object.hasOwn(mime,extname(p))){
      const target=join(dist,p)
      if(statSync(target,{throwIfNoEntry:false})?.isFile()){
        res.setHeader('content-type',mime[extname(p)])
        if(p.startsWith('/assets/'))res.setHeader('cache-control','private, max-age=86400, immutable')
        const f=createReadStream(target)
        if(/\bgzip\b/.test(req.headers['accept-encoding'])&&/\.(js|css|svg)$/.test(p)){
          res.setHeader('content-encoding','gzip')
          pipeline(f,createGzip({level:2}),res,()=>{})
        }else pipeline(f,res,()=>{})
        return
      }
    }
    const r=proxy(req,s,false)
    r.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()})
    res.on('close',()=>r.destroy())
    r.on('response',resp=>{
      const headers={}
      for(const k of ['content-type','content-encoding','content-length','content-range','accept-ranges','etag','content-disposition','content-security-policy'])if(resp.headers[k])headers[k]=resp.headers[k]
      res.writeHead(resp.statusCode,headers)
      pipeline(resp,res,()=>{})
    })
    req.pipe(r)
  }
  return {open,handle,close,alerts:(key,ids,since)=>dashboard.alerts(permitted(keyHash(key)),ids,since),access:key=>permitted(keyHash(key))}
}
