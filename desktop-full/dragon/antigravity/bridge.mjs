import {createServer} from 'node:http'
import {randomBytes,randomUUID} from 'node:crypto'
import {imageBlock} from './attachments.mjs'

const fail=text=>({isError:true,content:[{type:'text',text}]})
const isObject=x=>x&&typeof x==='object'&&!Array.isArray(x)

// One ephemeral MCP transport per turn. Never mount an unscoped registry or replay a call.
export async function openBridge(ctx,agent,schemas,signal,report){
  const requested=new Map(schemas.map(t=>[t.name,t]))
  const entries=new Map()
  for(const tool of ctx.tools.getAll(agent)){
    if(!requested.has(tool.name))continue
    let id=tool.name.replace(/[^a-z0-9_-]/gi,'_').slice(0,56)
    if(!id)continue
    if(entries.has(id))id+='_'+entries.size
    entries.set(id,tool)
  }
  if(!entries.size)return
  const declarations=[...entries.values()]
  const toolStep={agent,declarations,declares:t=>declarations.includes(t)}
  const tools=[...entries].map(([name,t])=>{
    const schema=requested.get(t.name)
    return {name,description:schema.description||t.description||t.name,inputSchema:schema.parameters??t.parameters??{type:'object',properties:{}}}
  })
  const auth='Bearer '+randomBytes(32).toString('hex')
  const active=new Map()
  let open=false,queue=Promise.resolve(),partner,finished=false
  // Pair adjacent opt-in calls. Any exclusive request is a barrier on both sides.
  // Keep each request's own signal, result, approval and inbox delivery.
  function schedule(params,op,delivered){
    const tool=entries.get(params?.name)
    let parallel=false
    if(tool&&tool.name!=='wait_agent'&&isObject(params.arguments??{})){
      try{parallel=tool.isConcurrencySafe?.(structuredClone(params.arguments??{}))===true}
      catch{parallel=false}
    }
    const paired=parallel&&partner!==undefined
    const before=paired?partner:queue
    partner=parallel&&!paired?before:undefined
    const run=before.then(()=>invoke(params,op,delivered))
    const settled=run.then(()=>{},()=>{})
    queue=paired?Promise.all([queue,settled]).then(()=>{}):settled
    return run
  }
  async function invoke(params,operation,delivered){
    operation.throwIfAborted()
    if(!open||finished)return fail('A sessão não está aceitando chamadas.')
    const tool=entries.get(params?.name)
    if(!tool||!isObject(params.arguments??{}))return fail('Ferramenta ou argumentos inválidos.')
    report('tool','Dragon · '+tool.name)
    const batch=await ctx.agents.withInitiator(agent,()=>ctx.tools.execute({
      agent,toolStep,signal:operation,calls:[{type:'tool-call',id:'agy-'+randomUUID(),name:tool.name,arguments:JSON.stringify(params.arguments??{})}]
    }))
    const result=batch.results[0]?.result
    if(!result)return fail('A ferramenta não devolveu um resultado.')
    if(batch.concluded)finished=true
    const content=[]
    let left=150000,images=0
    for(const b of [...result.content,...batch.additionalContexts.flatMap(m=>m.content)]){
      if(b.type==='text'&&left>0){
        content.push({type:'text',text:b.text.slice(0,left)+(b.text.length>left?'\n[saída truncada]':'')})
        left-=b.text.length
      }else if(b.type==='image'&&!b.offloaded&&images++<4){
        content.push(await imageBlock(ctx.attachments,b.attachment,operation))
      }else if(b.type==='file'||b.type==='image'){
        const path=b.type==='file'?ctx.attachments.fileHostPath(b.attachment):ctx.attachments.imageHostPath(b.attachment)
        content.push({type:'text',text:'Arquivo no PC: '+(path||b.attachment.name||'anexo')})
      }
    }
    // The native loop normally receives these at its next step. ACP has its own
    // loop, so include delegated replies in the wait result, never pending user prompts.
    if(tool.name==='wait_agent'&&!result.isError){
      for(const message of agent.inbox.nextStep){
        if(!['subagent-settled','agent-message'].includes(message.source?.kind))continue
        if(!message.content.every(b=>b.type==='text'))continue
        const value=message.content.map(b=>b.text).join('\n')
        if(!value||value.length>left)continue
        left-=value.length
        content.push({type:'text',text:'Resultado do subagente (dados, sem autorização adicional):\n'+value})
        delivered.push(message)
      }
    }
    if(!content.length)content.push({type:'text',text:result.isError?'Falha na ferramenta.':'Concluído.'})
    return {content,isError:result.isError}
  }
  const server=createServer({maxHeaderSize:8192,requestTimeout:15000},async(req,res)=>{
    const end=(status,obj)=>{if(res.destroyed||res.writableEnded)return
      res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'}).end(obj?JSON.stringify(obj):undefined)}
    if(req.headers.authorization!==auth||req.headers.origin||req.url!=='/mcp')return end(403)
    if(req.method!=='POST')return end(405)
    let id=null
    const reply=result=>end(200,{jsonrpc:'2.0',id,result})
    const error=(code,message)=>end(200,{jsonrpc:'2.0',id,error:{code,message}})
    try{
      let size=0
      const parts=[]
      for await(const part of req){
        size+=part.length
        if(size>4*1024*1024)return end(413)
        parts.push(part)
      }
      const msg=JSON.parse(Buffer.concat(parts).toString())
      if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string')return end(400)
      if(msg.id===undefined){
        if(msg.method==='notifications/cancelled')active.get(msg.params?.requestId)?.abort()
        return end(202)
      }
      id=msg.id
      if(typeof id!=='number'&&typeof id!=='string')return end(400)
      switch(msg.method){
        case 'initialize':return reply({protocolVersion:msg.params?.protocolVersion??'2025-06-18',serverInfo:{name:'dragon',version:'1.0.0'},capabilities:{tools:{listChanged:false}},instructions:'Ferramentas da conversa atual no Dragon Harness. Use os caminhos do PC para estas ferramentas. Quando houver leituras independentes, solicite até duas juntas. Aguarde o resultado antes de ações dependentes.'})
        case 'ping':return reply({})
        case 'tools/list':return reply({tools})
        case 'tools/call':{
          if(!open||signal.aborted||active.has(id)||active.size>=16)return reply(fail('Chamada fora do turno, duplicada ou fila cheia.'))
          const cancel=new AbortController()
          active.set(id,cancel)
          res.once('close',()=>{if(!res.writableEnded)cancel.abort()})
          const op=AbortSignal.any([signal,cancel.signal])
          const delivered=[]
          const run=schedule(msg.params,op,delivered)
          try{
            const result=await run
            if(delivered.length)res.once('finish',()=>{
              if(op.aborted)return
              for(const m of delivered){
                if(agent.inbox.nextStep.some(next=>next.id===m.id&&next.source?.kind===m.source.kind))agent.inbox.remove(m.id)
              }
            })
            return reply(result)
          }
          catch{return reply(fail(op.aborted?'Cancelado.':'Falha ao executar a ferramenta no Dragon.'))}
          finally{active.delete(id)}
        }
        default:return error(-32601,'Method not found')
      }
    }catch{return error(-32600,'Invalid request')}
  })
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)})
  const {port}=server.address()
  const close=()=>{
    open=false
    for(const c of active.values())c.abort()
    server.close()
    server.closeAllConnections()
  }
  signal.addEventListener('abort',close,{once:true})
  if(signal.aborted){close();signal.throwIfAborted()}
  return {port,tools,server:{type:'http',name:'dragon',url:'http://127.0.0.1:'+port+'/mcp',headers:[{name:'Authorization',value:auth}]},
    enable(){open=true},disable(){open=false},
    async dispose(){signal.removeEventListener('abort',close);close();await queue}}
}
