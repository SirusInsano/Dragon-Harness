'use strict'
const tls=require('node:tls')
const net=require('node:net')
const https=require('node:https')
const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const isKey=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
function parse(code){
 const [v,host,pin,secret,...extra]=code.trim().split('|')
 if(v!=='DH1'||extra.length||!net.isIPv4(host)||!/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)||!isKey(pin)||!isKey(secret))throw Error('code')
 return {host,pin,secret}
}
// Pairing supplies the exact certificate fingerprint. No HTTP bytes leave until verified.
function connect(device,ready,fail){
 const socket=tls.connect({host:device.host,port:48781,minVersion:'TLSv1.2',rejectUnauthorized:false})
 socket.setTimeout(12000,()=>socket.destroy(Error('timeout')))
 socket.once('error',fail)
 socket.once('secureConnect',()=>{
  const cert=socket.getPeerCertificate()
  if(!cert.raw||crypto.createHash('sha256').update(cert.raw).digest('hex')!==device.pin||
    !(Date.parse(cert.valid_from)<=Date.now()&&Date.parse(cert.valid_to)>Date.now()))return socket.destroy(Error('certificate'))
  socket.setTimeout(0)
  ready(socket)
 })
 return socket
}
function rpc(device,payload){
 return new Promise((resolve,reject)=>{
  const agent=new https.Agent({keepAlive:false})
  agent.createConnection=(_opts,cb)=>{connect(device,s=>cb(null,s),cb)}
  const req=https.request({host:device.host,port:48781,agent,method:'POST',path:'/v1',headers:{'content-type':'application/json',...(device.key?{authorization:'Bearer '+device.key}:{})}},res=>{
   let text=''
   res.on('data',b=>{text+=b;if(text.length>8192)res.destroy()})
   res.on('error',reject)
   res.on('end',()=>{try{if(res.statusCode!==200)throw Error('access');resolve(JSON.parse(text))}catch(e){reject(e)}})
  })
  req.setTimeout(18000,()=>req.destroy(Error('timeout')))
  req.on('error',reject)
  req.end(JSON.stringify({client:'desktop',...payload}))
 })
}
async function tunnel(device){
 const active=new Set()
 const server=net.createServer(local=>{
  if(active.size>=24)return local.destroy()
  active.add(local)
  const remote=connect(device,s=>{if(local.destroyed)return s.destroy();local.pipe(s).pipe(local)},()=>local.destroy())
  local.on('error',()=>remote.destroy())
  local.on('close',()=>{active.delete(local);remote.destroy()})
  remote.on('close',()=>local.destroy())
 })
 const close=()=>{server.close();for(const sock of active)sock.destroy()}
 await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
 const port=server.address().port
 try{
  const {enabled,token}=await rpc(device,{action:'workspace',port})
  if(!enabled||!isKey(token))throw Error('pending')
  return {close,url:'http://127.0.0.1:'+port+'/',token}
 }catch(e){close();throw e}
}
function install({win,root,handle,safeStorage}){
 const {WebContentsView,session}=require('electron')
 const file=path.join(root,'paired.bin')
 let child,link,busy=false
 function exit(){
  if(child){win.contentView.removeChildView(child);child.webContents.close();child=null}
  link?.close();link=null
 }
 function resize(){
  const [width,height]=win.getContentSize()
  child?.setBounds({x:0,y:50,width,height:Math.max(height-50,0)})
 }
 win.on('resize',resize)
 win.on('close',exit)
 const saved=()=>JSON.parse(safeStorage.decryptString(fs.readFileSync(file)))
 handle('pc',async({cmd,code})=>{
  if(cmd==='status')return {paired:fs.existsSync(file)}
  if(cmd==='back'){exit();return {}}
  if(busy)return {error:'Aguarde a conexão.'}
  busy=true
  try{
   exit()
   if(cmd==='forget'){
    try{await rpc(saved(),{action:'disconnect'})}catch{}
    fs.rmSync(file,{force:true});return {paired:false}
   }
   if(cmd==='pair'){
    if(!safeStorage.isEncryptionAvailable())throw Error('storage')
    const {host,pin,secret}=parse(code)
    const {key}=await rpc({host,pin},{action:'pair',secret})
    if(!isKey(key))throw Error('access')
    fs.writeFileSync(file,safeStorage.encryptString(JSON.stringify({host,pin,key})),{mode:0o600})
    return {paired:true,notice:'Pareado. No PC, libere os modelos e ferramentas para Mac ou PC.'}
   }
   if(cmd!=='open')throw Error('invalid')
   link=await tunnel(saved())
   const ses=session.fromPartition('dragon-'+crypto.randomUUID())
   ses.setPermissionRequestHandler((_w,_p,reply)=>reply(false))
   ses.setPermissionCheckHandler(()=>false)
   await ses.cookies.set({url:link.url,name:'dragon',value:link.token,httpOnly:true,sameSite:'strict',path:'/'})
   child=new WebContentsView({webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}})
   child.webContents.setWindowOpenHandler(()=>({action:'deny'}))
   for(const event of ['will-navigate','will-redirect'])child.webContents.on(event,(e,url)=>{if(!url.startsWith(link.url))e.preventDefault()})
   child.webContents.setAudioMuted(true)
   await child.webContents.loadURL(link.url)
   win.contentView.addChildView(child);resize()
   return {active:true}
  }catch(e){
   exit()
   return {error:({pending:'No PC, libere os modelos e ferramentas e tente de novo.',code:'Código inválido. Selecione Mac ou PC ao gerar o código.',access:'Pareamento inválido ou expirado. Gere outro código.'})[e.message]||'Confira a conexão com o PC e o Tailscale.'}
  }finally{busy=false}
 })
}
module.exports={install,parse,tunnel,rpc}
