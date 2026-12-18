import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {GENERAL} from './facts.mjs'

export async function withWiki(fn) {
  const require=createRequire(import.meta.url)
  const sdk=path=>require('@modelcontextprotocol/sdk/client/'+path+'.js')
  const {Client}=sdk('index')
  const {StreamableHTTPClientTransport}=sdk('streamableHttp')
  const client=new Client({name:'dragon-recall',version:'1.0.0'})
  const token=(await readFile(join(process.env.LOCALAPPDATA,'ai-memory/auth-tokens/default'),'utf8')).trim()
  const transport=new StreamableHTTPClientTransport(new URL('http://127.0.0.1:48474/mcp'),{
    requestInit:{headers:{Authorization:'Bearer '+token}},
    fetch:(url,opts)=>fetch(url,{...opts,redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(7500),...(opts?.signal?[opts.signal]:[])])})
  })
  try {
    await client.connect(transport,{timeout:7000})
    return await fn((name,args)=>client.callTool({name,arguments:args},undefined,{timeout:7000}))
  } finally {
    await transport.terminateSession().catch(()=>{})
    await client.close().catch(()=>{})
  }
}
export function location(info){
  const target=info.folder===GENERAL?{scope:'profile'}:{workspace:info.workspace,project:info.project}
  return {...target,path:'dragon-harness/'+info.folder+'/'+info.id+'.md'}
}
export function readLocation(info){
  const dest=location(info)
  return dest.scope==='profile'?{scope:'global',path:'profile/'+dest.path}:dest
}
export async function mirror(info){
  return withWiki(async call=>{
    const path=location(info)
    const body='# '+info.title+'\n\n'+info.text+'\n'
    async function verify(){
      const page=await call('memory_read_page',{...readLocation(info),max_chars:3000})
      if(page.isError)return false
      return page.content.some(p=>{
        if(p.type!=='text')return false
        try{return JSON.parse(p.text).body?.includes(info.text)}catch{return p.text.includes(info.text)}
      })
    }
    // A previous attempt may have reached the service before the connection dropped.
    if(await verify().catch(()=>false))return
    const write=await call('memory_write_page',{...path,body,kind:info.type==='decisao'?'decision':'fact',
      tier:'semantic',tags:['dragon-harness'],create_only:true})
    if(!await verify())throw Error(write.isError?'conflict':'unverified')
  })
}
