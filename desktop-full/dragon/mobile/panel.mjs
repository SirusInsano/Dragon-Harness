import {join,resolve,basename,extname} from 'node:path'
import {readFileSync} from 'node:fs'
import {open,realpath,lstat,readdir,mkdir} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {randomUUID} from 'node:crypto'
import {hub} from '../team/meter.mjs'
const kinds={'.mp4':'video/mp4','.webm':'video/webm','.gif':'image/gif','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav','.pdf':'application/pdf','.zip':'application/zip','.txt':'text/plain','.md':'text/plain','.csv':'text/csv','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'}
const type=file=>kinds[extname(file).toLowerCase()]
export function panel(ctx,folder){
  const root=resolve(folder,'..')
  const dirs=['Videos/Flow','Imagens/Navegador','Imagens/Gemini','Entregas'].map(n=>join(root,n))
  const library=new Map(),notifications=[],observed=new Map()
  const list=()=>Array.from(library.values()).sort((a,b)=>b.time-a.time).slice(0,64).map(({path,...x})=>x)
  const add=async path=>{
    if(!type(path)||!dirs.includes(resolve(path,'..')))return
    const name=basename(path)
    if(name.startsWith('.')||name.includes(':')||name.length>160)return
    const st=await lstat(path)
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>512*1024*1024||await realpath(path)!==path)return
    const prev=library.get(path)
    if(!prev||prev.time!==st.mtimeMs||prev.bytes!==st.size)
      library.set(path,{id:randomUUID(),name,path,time:st.mtimeMs,bytes:st.size,type:type(path)})
  }
  let cached=0,scanning
  async function refresh(){
    if(scanning)return scanning
    if(Date.now()-cached<8000)return
    scanning=(async()=>{
      const keep=new Set()
      for(const dir of dirs){
        const paths=await readdir(dir).catch(()=>[])
        const files=paths.filter(type).slice(-512).map(name=>join(dir,name))
        for(let i=0;i<files.length;i+=6)await Promise.all(files.slice(i,i+6).map(async path=>{
          try{await add(path);keep.add(path)}catch{}
        }))
      }
      for(const path of library.keys())if(!keep.has(path))library.delete(path)
      cached=Date.now()
    })().finally(()=>{scanning=null})
    return scanning
  }
  void mkdir(dirs.at(-1),{recursive:true}).catch(()=>{})
  ctx.on('session/event',(session,event)=>{
    if(event.type!=='turn/end'||session.header?.origin==='subagent'||session.header?.delegationDepth>0)return
    const reason=event.data?.reason?.kind
    if(reason==='aborted')return
    notifications.unshift({at:Date.now(),id:session.id,failed:reason==='error'||reason==='max-tokens'})
    if(notifications.length>96)notifications.pop()
    cached=0
  },{global:true})
  async function alerts(full,ids,since){
    const allowed=id=>full||ids.includes(id)
    const pending=new Set()
    for(const {event,agentId} of ctx.get('typertGateway')?.getPendingRemoteEvents?.()??[]){
      if(allowed(String(agentId))&&['approval/request','user-questions/request'].includes(event))pending.add(String(agentId))
    }
    const now=Date.now()
    const events=notifications.filter(x=>allowed(x.id)&&x.at>since&&x.at>now-86400000)
    return {now,pending:pending.size,done:events.filter(e=>!e.failed).length,failed:events.filter(e=>e.failed).length}
  }
  async function stream(id,req,res,attachment){
    const x=[...library.values()].find(x=>x.id===id)
    if(!x||!x.bytes||await realpath(x.path)!==x.path)throw Error('missing')
    const fh=await open(x.path,'r')
    try{
      const st=await fh.stat()
      if(!st.isFile()||st.nlink!==1||st.size!==x.bytes||st.mtimeMs!==x.time||await realpath(x.path)!==x.path)throw Error('changed')
      const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
      const start=Number(range?.[1]||0),end=Math.min(Number(range?.[2]||st.size-1),st.size-1)
      if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+st.size});return res.end()}
      res.writeHead(range?206:200,{'Content-Type':x.type,'Content-Length':end-start+1,'Accept-Ranges':'bytes',
        'Content-Security-Policy':"default-src 'none'; sandbox",
        'Content-Disposition':(attachment?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(x.name),
        ...range?{'Content-Range':'bytes '+start+'-'+end+'/'+st.size}:{}})
      await pipeline(fh.createReadStream({start,end,autoClose:false}),res)
    }finally{await fh.close()}
  }
  let last=0
  async function serve(req,res){
    const url=new URL(req.url,'http://localhost')
    const p=url.pathname.slice('/dragon/'.length)
    const json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
    if(req.method!=='GET')throw Error('method')
    if(!p){
      res.setHeader('Content-Type','text/html; charset=utf-8')
      res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'; base-uri 'none'")
      return res.end(readFileSync(join(import.meta.dirname,'panel.html')))
    }
    if(p==='status'){
      const tabs=[]
      for(const [key,v] of [...hub.browsers].reverse()){
        if(!observed.has(key))observed.set(key,randomUUID())
        tabs.push({id:observed.get(key),child:v.child,at:v.at})
      }
      for(const k of observed.keys())if(!hub.browsers.has(k))observed.delete(k)
      return json({...hub.meter?.snapshot(),tabs})
    }
    if(p==='files'){await refresh();return json(list())}
    if(p==='preview'){
      const key=[...observed.entries()].find(([,id])=>id===url.searchParams.get('id'))?.[0]
      if(!key||Date.now()-last<2000)return json({})
      last=Date.now()
      return json(await hub.observe?.(key)??{})
    }
    const match=p.match(/^(file|save)\/([a-f0-9-]{36})$/)
    if(match)return stream(match[2],req,res,match[1]==='save')
    throw Error('route')
  }
  return {serve,alerts}
}
