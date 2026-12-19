import {createServer,connect} from 'node:net'
import {networkInterfaces} from 'node:os'
import {join} from 'node:path'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {remote} from './remote.mjs'
import {discovery} from './discovery.mjs'

// Only advertise the explicitly selected home adapter and IPv4 subnet.
// The HTTPS origin stays on loopback. Both paths carry the same pinned TLS.
export function routes(server,folder,logger){
  const file=join(folder,'status.json')
  const config=()=>{try{return JSON.parse(readFileSync(join(folder,'network.json'),'utf8'))}catch{return {}}}
  let lan,wan='',timer,stopped=false,stopRemote,problem=''
  const sockets=new Set()
  let available=false
  const stopDiscovery=discovery(folder,()=>wan,ready=>{available=ready;publish()})
  function publish(){
    if(stopped||!server.listening)return
    const temp=file+'.'+randomUUID()
    const state={workspace:true,panel:3,pid:process.pid,port:server.address().port,host:lan?.address()?.address||'',wan,discovery:available,problem,heartbeat:Date.now()}
    try{writeFileSync(temp,JSON.stringify(state),{flag:'wx'});renameSync(temp,file)}
    catch(e){logger.warn('Dragon Mobile status '+e.code)}
  }
  function closeLAN(){
    lan?.close();lan=undefined
    for(const socket of sockets)socket.destroy()
  }
  function tick(){
    if(stopped||!server.listening)return
    const {adapter,subnet,remote:enabled}=config()
    if(enabled===true&&!stopRemote){
      problem='Conectando à Cloudflare…'
      stopRemote=remote(folder,server.address().port,(host,error='')=>{wan=host;problem=error;publish()})
    }else if(enabled!==true&&stopRemote){
      stopRemote();stopRemote=undefined;wan='';problem=''
    }
    const host=networkInterfaces()[adapter]?.find(x=>x.family==='IPv4'&&!x.internal&&x.netmask==='255.255.255.0'&&
      /^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(x.address)&&x.address.slice(0,x.address.lastIndexOf('.'))===subnet)?.address
    if(lan&&lan.address()?.address!==host)closeLAN()
    if(host&&!lan){
      const proxy=createServer(socket=>{
        if(!socket.remoteAddress?.startsWith(subnet+'.'))return socket.destroy()
        sockets.add(socket)
        const dest=connect(server.address().port,'127.0.0.1')
        const close=()=>{sockets.delete(socket);socket.destroy();dest.destroy()}
        for(const s of [dest,socket]){s.on('error',close);s.on('close',close)}
        socket.pipe(dest).pipe(socket)
      })
      lan=proxy
      proxy.maxConnections=20
      proxy.on('error',e=>{if(lan===proxy){closeLAN();publish()};logger.warn('Dragon Wi-Fi '+e.code)})
      proxy.listen(server.address().port,host,publish)
    }
    publish()
  }
  server.once('listening',()=>{
    if(stopped)return
    tick();timer=setInterval(tick,10000);timer.unref()

  })
  function stop(){
    if(stopped)return
    stopped=true;clearInterval(timer);stopDiscovery();stopRemote?.();closeLAN()
  }
  server.once('close',stop)
  return stop
}
