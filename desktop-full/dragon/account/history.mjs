import {createServer} from 'node:http'
import {randomBytes,randomUUID} from 'node:crypto'
import {writeFileSync,renameSync,readFileSync,unlinkSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'

export function project(events){
 const messages=[]
 let title=''
 for(const e of events){
  const d=e.data
  if(e.type==='session/title')title=d.title
  const human=e.type==='user/message'&&d.source?.kind==='user'
  if(!human&&e.type!=='assistant/message')continue
  const m=human?d:d.message
  const body=m.content.filter(x=>x.type==='text').map(x=>x.text).join('\n').trim()
  if(body)messages.push({role:human?'user':'assistant',body,id:m.id})
 }
 return {messages,title:(title||messages[0]?.body.replace(/\s+/g,' ')||'Conversa').slice(0,120)}
}

// Replay plain history only. Never submit an inbox item, mount a remote directory or execute tools.
export async function replay(agent,seq,rows){
 if(!rows.length||rows.some(x=>!['user','assistant'].includes(x.role)||typeof x.body!=='string'||!x.body.trim()||Buffer.byteLength(x.body)>524288))throw Error('invalid')
 await agent.runMaintenance(async()=>{
  const s=agent.session,phase=agent.phase
  if(s.seq!==seq||phase?.kind!=='maintenance'||!Number.isSafeInteger(phase.lastTurn))throw Error('busy')
  let turn=0,step=0
  const end=()=>s.append('turn/end',{turn,reason:{kind:'completed'}})
  try{
   for(const row of rows){
    if(!turn||row.role==='user'){
     if(turn){end();turn=0}
     const next=phase.lastTurn+1
     s.append('turn/start',{turn:next})
     turn=phase.lastTurn=next;step=0
    }
    const message={id:randomUUID(),role:row.role,content:[{type:'text',text:row.body}],
      source:row.role==='user'?{kind:'user'}:{kind:'model',provider:'dragon',model:'history'}}
    if(row.role==='user')s.append('user/message',message,{surfaceOp:'append'})
    else s.append('assistant/message',{turn,step:++step,message,stream:[]},{surfaceOp:'append'})
   }
  }finally{if(turn)end()}
 })
}
export function registerHistory(ctx,folder,cwd){
 const api=ctx.sessionController
 const file=join(folder,'history-endpoint.json'),secret=randomBytes(32).toString('hex')
 const list=async()=> (await api.list({},AbortSignal.timeout(20000))).items.filter(x=>!x.parentSessionId&&x.origin!=='subagent'&&x.formatStatus!=='migration-required')
 const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
  try{
   if(req.url!=='/history'||req.method!=='POST'||req.headers.origin||req.headers.authorization!=='Bearer '+secret||req.headers['content-type']!=='application/json')return send(404,{})
   let size=0,chunks=[]
   for await(const chunk of req){if((size+=chunk.length)>4000000)return send(413,{});chunks.push(chunk)}
   const {op,id,rows,seq,title}=JSON.parse(Buffer.concat(chunks).toString())
   if(op==='list')return send(200,(await list()).map(x=>({id:x.sessionId,updated:x.updatedAt,busy:x.running,blank:x.blank})))
   if(op==='create'){
    mkdirSync(cwd,{recursive:true})
    const {sessionId}=await api.create({cwd})
    await api.rename({sessionId,title:String(title||'Conversa').replace(/[\u0000-\u001f]/g,' ').slice(0,70).trim()||'Conversa'}).catch(()=>{})
    return send(200,{id:sessionId})
   }
   if(typeof id!=='string'||!(await list()).some(x=>x.sessionId===id&&!x.running))return send(409,{})
   if(op==='read'){
    const address={kind:'session',sessionId:id}
    let cursor,beforeSeq,events=[]
    for(;;){
     const page=await api.events({address,throughSeq:cursor,beforeSeq,maxMessages:200},AbortSignal.timeout(30000))
     cursor??=page.cursor
     const part=page.records.map(r=>r.event)
     events=part.concat(events)
     if(!page.hasMore)break
     if(!part.length||part[0].seq===beforeSeq)throw Error('page')
     beforeSeq=part[0].seq
    }
    return send(200,{seq:cursor+1,...project(events)})
   }
   if(op==='append'){
    const {agent}=await api.resolveAgent(id)
    if(!agent||!Array.isArray(rows))throw Error('busy')
    await replay(agent,seq,rows)
    return send(200,{seq:agent.session.seq})
   }
   send(400,{})
  }catch{send(409,{})}
 })
 server.on('error',()=>ctx.logger.warn('Dragon • histórico local indisponível'))
 server.listen(0,'127.0.0.1',()=>{
  writeFileSync(file+'.'+secret,JSON.stringify({secret,port:server.address().port}),{flag:'wx',mode:0o600})
  renameSync(file+'.'+secret,file)
 })
 ctx.effect(()=>()=>{server.close();server.closeAllConnections();try{if(JSON.parse(readFileSync(file)).secret===secret)unlinkSync(file)}catch{}},'Dragon history')
}
