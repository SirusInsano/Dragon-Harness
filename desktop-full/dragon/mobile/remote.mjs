import {createServer} from 'node:http'
import {connect} from 'node:net'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createHash,timingSafeEqual} from 'node:crypto'
import {WebSocketServer,createWebSocketStream} from 'ws'

const sha=s=>createHash('sha256').update(s).digest('hex')
export function relay(folder,port){
  const read=name=>{try{return JSON.parse(readFileSync(join(folder,name+'.json'),'utf8'))}catch{return {}}}
  function valid(value){
    if(!/^[a-f0-9]{64}$/.test(value||''))return false
    const ticket=read('ticket'),keys=[read('device').hash]
    if(!ticket.desktop&&ticket.expires>Date.now()&&ticket.secret)keys.push(sha(ticket.secret))
    return keys.some(hash=>hash&&timingSafeEqual(Buffer.from(value),Buffer.from(sha('dragon-ws:'+hash))))
  }
  // Only the WebSocket transport is reachable from outside. No HTTP proxy.
  const server=createServer({headersTimeout:8000,requestTimeout:10000,maxHeaderSize:8192},(_,res)=>{res.writeHead(404);res.end()})
  const wss=new WebSocketServer({noServer:true,maxPayload:65536,perMessageDeflate:false})
  server.maxConnections=30
  server.on('upgrade',(req,socket,head)=>{
    socket.on('error',()=>socket.destroy())
    if(req.url!=='/dragon'||req.headers.origin||wss.clients.size>=16||!valid(req.headers['x-dragon-route'])){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return
    }
    wss.handleUpgrade(req,socket,head,ws=>{
      const stream=createWebSocketStream(ws)
      const tls=connect(port,'127.0.0.1')
      tls.setNoDelay(true)
      const close=()=>{tls.destroy();ws.terminate()}
      for(const s of [tls,stream,ws]){s.on('error',close);s.on('close',close)}
      stream.pipe(tls).pipe(stream)
    })
  })
  return {server,stop(){for(const client of wss.clients)client.terminate();wss.close();server.close();server.closeAllConnections()}}
}

export function remote(folder,port,update){
  const transport=relay(folder,port)
  let stopped=false,child,timer
  function run(){
    if(stopped)return
    const url='http://127.0.0.1:'+transport.server.address().port
    const worker=spawn(process.env.DRAGON_CLOUDFLARED||'cloudflared',
      ['tunnel','--no-autoupdate','--protocol','http2','--url',url],
      {windowsHide:true,stdio:['ignore','ignore','pipe']})
    child=worker
    let buffer='',domain='',ready=false
    worker.stderr.setEncoding('utf8').on('data',data=>{
      if(stopped||worker!==child)return
      buffer=(buffer+data).slice(-16384)
      domain ||= buffer.match(/https:\/\/([a-z0-9-]+\.trycloudflare\.com)\b/)?.[1]
      if(domain&&!ready&&buffer.includes('Registered tunnel connection')){ready=true;update(domain)}
    })
    worker.on('error',()=>{})
    worker.once('close',()=>{
      if(stopped||worker!==child)return
      update('','Túnel indisponível')
      timer=setTimeout(run,60000);timer.unref()
    })
  }
  transport.server.on('error',()=>update('','Falha no túnel'))
  transport.server.listen(0,'127.0.0.1',run)
  return ()=>{stopped=true;clearTimeout(timer);child?.kill();transport.stop()}
}
