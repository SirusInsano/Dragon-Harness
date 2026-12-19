import {createCipheriv,createHmac,randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {WebSocket} from 'ws'
import config from '../account/service.mjs'

const derive=(hash,label)=>createHmac('sha256',Buffer.from(hash,'hex')).update('dragon/mobile/v1/'+label).digest()
export const topicFor=hash=>'realtime:dragon-'+derive(hash,'channel').toString('hex')
export function envelope(hash,challenge,address){
  if(!/^[a-f0-9]{64}$/.test(hash)||!/^[a-f0-9]{32}$/.test(challenge)||
     !/^[a-z0-9-]{1,63}\.trycloudflare\.com$/.test(address))throw Error('Invalid discovery data')
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',derive(hash,'reply'),iv)
  cipher.setAAD(Buffer.from(challenge))
  return Buffer.concat([iv,cipher.update(address),cipher.final(),cipher.getAuthTag()]).toString('base64')
}

// Realtime is a rendezvous only. No routing proof, reusable key, or cleartext
// hostname is sent. A fresh Android challenge authenticates each reply.
export function discovery(folder,address,report){
  const current=()=>{
    try{
      const hash=JSON.parse(readFileSync(join(folder,'device.json'),'utf8')).hash
      if(/^[a-f0-9]{64}$/.test(hash)&&JSON.parse(readFileSync(join(folder,'network.json'),'utf8')).remote===true)return hash
    }catch{}
  }
  let ws,identity,joined=false,next=0,delay=2000,lastReply=0,lastBeat=0,seq=1,served=0,closed=false
  function drop(){
    const old=ws
    ws=undefined
    old?.terminate()
    if(joined){joined=false;report(false)}
  }
  function tick(){
    if(closed)return
    const hash=address()&&current()
    if(hash!==identity){drop();identity=hash;next=0;delay=2000}
    if(!hash)return
    const now=Date.now()
    if(ws){
      if(now-lastReply>(joined?55000:16000)){drop();return}
      if(joined&&now-lastBeat>=20000&&ws.readyState===WebSocket.OPEN){
        lastBeat=now
        ws.send(JSON.stringify({topic:'phoenix',event:'heartbeat',ref:String(++seq),payload:{}}))
      }
      return
    }
    if(now<next)return
    const topic=topicFor(hash)
    const url=config.url.replace(/^https:/,'wss:')+'/realtime/v1/websocket?vsn=1.0.0&apikey='+encodeURIComponent(config.key)
    const socket=ws=new WebSocket(url,{handshakeTimeout:10000,maxPayload:8192,perMessageDeflate:false})
    lastReply=lastBeat=now
    socket.on('error',()=>socket.terminate())
    socket.once('close',()=>{
      if(ws!==socket)return
      drop();next=Date.now()+delay;delay=Math.min(30000,delay*2)
    })
    socket.once('open',()=>{
      if(ws===socket)socket.send(JSON.stringify({topic,event:'phx_join',ref:'1',payload:{config:{
        broadcast:{self:false,ack:false},presence:{enabled:false},private:false,postgres_changes:[]
      }}}))
    })
    socket.on('message',bytes=>{
      if(ws!==socket||socket.readyState!==WebSocket.OPEN)return
      let msg
      try{msg=JSON.parse(bytes)}catch{return}
      if(msg?.event==='phx_reply'&&msg.payload?.status==='ok'){
        lastReply=Date.now()
        if(msg.topic===topic&&msg.ref==='1'){joined=true;delay=2000;report(true)}
        return
      }
      if(msg?.event==='phx_error'||msg?.event==='phx_close'){socket.terminate();return}
      if(!joined||msg?.topic!==topic||msg.event!=='broadcast'||msg.payload?.event!=='locate')return
      const challenge=msg.payload.payload?.challenge
      if(typeof challenge!=='string'||!/^[a-f0-9]{32}$/.test(challenge)||Date.now()-served<250)return
      const domain=address()
      if(!domain||current()!==hash)return
      served=Date.now()
      const box=envelope(hash,challenge,domain)
      socket.send(JSON.stringify({topic,event:'broadcast',ref:String(++seq),payload:{type:'broadcast',event:'route',payload:{box}}}))
    })
  }
  const timer=setInterval(tick,2000)
  timer.unref()
  return ()=>{closed=true;clearInterval(timer);drop()}
}
