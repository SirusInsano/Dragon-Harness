import {createServer} from 'node:https'
import {createHash,randomBytes,timingSafeEqual,randomUUID} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {join,resolve} from 'node:path'
import {existsSync,readFileSync,writeFileSync,unlinkSync,renameSync} from 'node:fs'
import {registerHistory} from '../account/history.mjs'
import {workspace} from './workspace.mjs'
export const inject=['webServer','connection','connection.authentication','sessionController','agents']
export const name='dragon-mobile'
import {certificate} from './certificate.mjs'
const home=resolve(process.env.DSH_HOME,'../mobile-private')
const sha=t=>createHash('sha256').update(t).digest()
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(sha(a),sha(b))
const load=(p,fallback)=>{try{return JSON.parse(readFileSync(p,'utf8'))}catch{return fallback}}
const save=(p,v)=>{const tmp=p+'.'+randomUUID();writeFileSync(tmp,JSON.stringify(v),{flag:'wx'});renameSync(tmp,p)}
const ip=()=>Object.entries(networkInterfaces()).filter(([n])=>/^(tailscale|utun[0-9]+)/i.test(n)).flatMap(([,items])=>items||[]).find(x=>x.family==='IPv4'&&/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(x.address))?.address
export function apply(ctx){
  registerHistory(ctx,home,resolve(home,'../Conversas'))
  let server,timer
  function connect(){
    const host=ip()
    if(!host){timer=setTimeout(connect,20000);timer.unref();return}
    server=start(ctx,host,48781,home,resolve(home,'../Mobile'))
  }
  connect()
  ctx.effect(()=>()=>{clearTimeout(timer);server?.close();server?.closeAllConnections()},'dragon mobile')
}
export function start(ctx,host,port,folder,cwd){
  const api=ctx.sessionController
  const at=file=>join(folder,file)
  const phone=at('device.json'),ticket=at('ticket.json'),store=at('sessions.json')
  const sessions=load(store,[])
  const budgets=new Map()
  const allowed=(addr,amount)=>{
    const old=budgets.get(addr)
    const state=old&&Date.now()-old.time<60000?old:{time:Date.now(),n:0}
    if(budgets.size>256)budgets.clear()
    budgets.set(addr,state)
    return (state.n+=amount)<=180
  }
  const server=createServer({...certificate(folder,host),
    minVersion:'TLSv1.2',requestTimeout:15000,headersTimeout:10000,maxHeaderSize:16384},async(req,res)=>{
    const respond=(status,value={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))}
    try{
      if(req.url!=='/v1')return desk.handle(req,res)
      const addr=req.socket.remoteAddress
      if(req.method!=='POST'||req.url!=='/v1'||req.headers.origin||req.headers['content-type']!=='application/json')return respond(404)
      if(!allowed(addr,1))return respond(429)
      let count=0,chunks=[]
      for await(const data of req){count+=data.length;if(count>49152)return respond(413);chunks.push(data)}
      let b
      try{b=JSON.parse(Buffer.concat(chunks).toString())}catch{return respond(400)}
      if(!b||typeof b.action!=='string')return respond(400)
      if(b.client==='desktop')return respond(403)
      const auth=phone
      if(b.action==='pair'){
        const token=load(ticket,null)
        if(!token||token.desktop||!Number.isSafeInteger(token.expires)||token.expires<Date.now()||!same(token.secret,b.secret))return respond(403)
        unlinkSync(ticket)
        const previous=load(auth,null)?.hash
        if(previous)desk.close(previous)
        const key=randomBytes(32).toString('hex')
        save(auth,{hash:sha(key).toString('hex'),since:Date.now()})
        return respond(200,{key})
      }
      const key=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
      if(!key||!same(load(auth,null)?.hash,sha(key).toString('hex')))return respond(401)
      if(b.action==='alerts')return respond(200,await desk.alerts(key,sessions.map(s=>s.id),Number(b.since)||Date.now()))
      if(b.action==='ping')return respond(200,{full:desk.access(key),instance:process.pid})
      if(b.action==='workspace')return respond(200,desk.open(key,b.port))
      if(b.action==='disconnect'){desk.close(sha(key).toString('hex'));unlinkSync(auth);return respond(200)}
      if(b.action==='list')return respond(200,{sessions:sessions.slice(0,60)})
      if(b.action==='new'){
        if(!allowed(addr,14))return respond(429)
        const {sessionId:id}=await api.create({cwd})
        const entry={id,title:'Nova conversa'}
        sessions.unshift(entry)
        save(store,sessions)
        return respond(200,entry)
      }
      const item=sessions.find(x=>x.id===b.id)
      if(!item)return respond(404)
      const sessionId=item.id,signal=AbortSignal.timeout(15000)
      if(b.action==='send'){
        if(typeof b.text!=='string'||!b.text.trim()||b.text.length>8000||!/^[a-f0-9-]{36}$/.test(b.requestId))return respond(400)
        if(!allowed(addr,4))return respond(429)
        await api.prompt({sessionId,requestId:b.requestId,mode:'queue',content:[{type:'text',text:b.text.trim()}]},signal)
        if(item.title==='Nova conversa')item.title=b.text.replace(/\s+/g,' ').trim().slice(0,58)
        sessions.splice(sessions.indexOf(item),1);sessions.unshift(item)
        save(store,sessions)
        return respond(200,{accepted:true})
      }
      if(b.action==='stop'){api.cancel({sessionId});return respond(200)}
      if(b.action!=='history')return respond(404)
      const {agent}=await api.resolveAgent(sessionId)
      if(!agent)return respond(404)
      const s=agent.session, cursor=s.seq
      const state=await api.state({sessionId},signal)
      const info={cursor,running:agent.status==='running',pending:state.pendingInput?.length>0,model:agent.model.current()?.model??''}
      if(b.cursor===cursor)return respond(200,info)
      const events=await s.readEvents(Math.max(0,cursor-360),cursor)
      const messages=[]
      let activity=''
      for(const e of events){
        const d=e.data
        if(e.type==='tool/call'){activity=d.name;continue}
        if(e.type==='turn/end'){
          activity=''
          if(d.reason.kind==='error')messages.push({role:'notice',text:'A tarefa falhou. Confira os detalhes no PC.'})
          if(d.reason.kind==='aborted')messages.push({role:'notice',text:'Tarefa interrompida.'})
        }
        const human=e.type==='user/message'&&d.source?.kind==='user'
        if(!human&&e.type!=='assistant/message')continue
        const message=human?d:d.message
        const value=message.content.filter(x=>x.type==='text').map(x=>x.text).join('\n').trim()
        if(value)messages.push({role:human?'user':'assistant',text:value.slice(0,20000)})
      }
      let size=0
      const tail=[]
      for(const m of messages.slice(-60).reverse()){
        if((size+=m.text.length)>80000)break
        tail.unshift(m)
      }
      respond(200,{...info,messages:tail,activity})
    }catch{if(!res.headersSent)respond(503)}
  })
  const desk=workspace(ctx,folder,server)
  server.maxConnections=24
  server.on('error',err=>ctx.logger.warn('Dragon Mobile indisponível '+err.code))
  server.listen(port,host,()=>save(at('status.json'),{workspace:true,panel:2,pid:process.pid,port:server.address().port,host}))
  return server
}
