import {spawn,execFile} from 'node:child_process'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {StringDecoder} from 'node:string_decoder'
import {promisify} from 'node:util'

const run=promisify(execFile)
import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
export const exe=process.platform==='win32'?join(process.env.LOCALAPPDATA||homedir(),'agy','bin','agy.exe'):[join(homedir(),'.local/bin/agy'),join(homedir(),'.agy/bin/agy'),'/opt/homebrew/bin/agy','/usr/local/bin/agy'].find(existsSync)||'agy'
const environment=profile=>{
  const env={...process.env}
  // Use the CLI's own interactive account, never keys inherited from the Dragon host.
  for(const k of Object.keys(env))if(/TOKEN|KEY|SECRET|CREDENTIAL|PASSWORD|^DSH_|^DRAGON_|^ELECTRON_|^GOOGLE_GENAI|^GEMINI_API|^NODE_OPTIONS/i.test(k))delete env[k]
  if(profile){env.USERPROFILE=profile;env.HOME=profile}
  return env
}
export async function cli(args,cwd,signal,timeout=15000,profile){
  const result=await run(exe,args,{env:environment(profile),cwd,signal,timeout,windowsHide:true,maxBuffer:512*1024})
  return result.stdout+'\n'+result.stderr
}
const short=(str,max=200)=>typeof str==='string'?str.slice(0,max):''
const safe=id=>typeof id==='string'&&id.length>0&&id.length<=300&&!/[\x00-\x1f]/.test(id)
const pick=(value,name)=>({value,label:short(name,130)||value})
export function options(result){
  const models=(result.models?.availableModels??[]).filter(m=>safe(m?.modelId)).map(m=>pick(m.modelId,m.name))
  const controls=[]
  for(const row of result.configOptions??[]){
    if(!safe(row?.id)||row.type!=='select'||!Array.isArray(row.options))continue
    if(!/model|thought|reasoning|effort|orchestrat|executor|planner|^mode$/i.test(row.id+' '+row.category)&&row.id!=='mode')continue
    const values=row.options.flatMap(opt=>Array.isArray(opt.options)?opt.options:[opt]).filter(o=>safe(o.value)&&(row.id!=='mode'||['default','plan','orchestrator','orchestration'].includes(o.value))).map(o=>pick(o.value,o.name))
    if(values.length)controls.push({id:row.id,label:short(row.name),value:row.currentValue,values})
  }
  const primary=controls.find(r=>r.id==='model')
  // Some CLI versions only expose partner/orchestrator variants in the legacy model list.
  if(models.length&&(!primary||models.some(m=>/claude|sonnet|opus|orchestrat/i.test(m.label+' '+m.value)&&!primary.values.some(v=>m.value===v.value||(m.value.startsWith(v.value+'-')&&!/orchestrat/i.test(m.value.slice(v.value.length))))))){
    return [{id:'$model',label:'Modelo',value:result.models.currentModelId,values:models},...controls.filter(c=>c.id!=='model'&&c.id!=='thought_level')]
  }
  return controls
}
export class Acp {
  constructor(cwd,onEvent,onExit,launch=spawn,profile){
    this.id=0
    this.callbacks=new Map()
    this.approvals=new Map()
    this.signal=new AbortController()
    this.onEvent=onEvent
    this.onExit=onExit
    const child=this.child=launch(exe,['acp','--disable-telemetry'],{cwd,env:environment(profile),windowsHide:true,stdio:['pipe','pipe','ignore']})
    const decode=new StringDecoder('utf8')
    let buffer=''
    child.on('error',()=>this.close())
    child.on('exit',()=>this.close())
    child.stdin.on('error',()=>this.close())
    child.stdout.on('error',()=>this.close())
    child.stdout.on('data',bytes=>{
      buffer+=decode.write(bytes)
      for(let n;(n=buffer.indexOf('\n'))!==-1;){
        const line=buffer.slice(0,n)
        buffer=buffer.slice(n+1)
        if(line.length>24*1024*1024){this.close();return}
        if(!line.trim())continue
        try{this.receive(JSON.parse(line))}catch{this.close();return}
      }
      if(buffer.length>24*1024*1024)this.close()
    })
  }
  send(payload){
    if(this.closed)throw Error('offline')
    this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',...payload})+'\n')
  }
  call(method,params,ms=30000){
    if(this.closed)return Promise.reject(Error('offline'))
    const id=++this.id
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.callbacks.delete(id);reject(Error('timeout'));this.close()},ms)
      this.callbacks.set(id,{resolve,reject,timer})
      this.send({method,id,params})
    })
  }
  receive(msg){
    if(this.closed)return
    if(!msg.method){
      const pending=this.callbacks.get(msg.id)
      if(!pending)return
      this.callbacks.delete(msg.id)
      clearTimeout(pending.timer)
      if(msg.error){
        const code=msg.error.code
        const why=String(msg.error.message||'')+' '+JSON.stringify(msg.error.data??{}).slice(0,3000)
        const quota=/quota.{0,48}(?:exceeded|exhausted|depleted|ran out|reached|used up|limit hit)|(?:exhausted|exceeded|out of|reached|used up).{0,40}quota|(?:weekly|five.hour|5.hour|plan|model|usage) (?:usage )?limit.{0,20}(?:reached|exceeded|exhausted)|(?:reached|exceeded).{0,40}(?:weekly|5.hour|usage) limit/i.test(why)
        const limited=/rate.limit|too many requests|per.minute|per.second|retry in [0-9]+s\b/i.test(why)
        pending.reject(Error(limited?'slow':quota?'quota':code===-32000?'auth':/429|resource.exhausted/i.test(why)?'capacity':'request'))
      }else pending.resolve(msg.result)
      return
    }
    const p=msg.params??{}
    const matches=p.sessionId&&p.sessionId===this.session
    if(msg.method==='session/update'&&matches){this.onEvent(p.update);return}
    if(msg.id===undefined)return
    if(msg.method!=='session/request_permission'){
      this.send({id:msg.id,error:{code:-32601,message:'Unsupported client method'}})
      return
    }
    const choices=(p.options??[]).filter(o=>['allow_once','reject_once'].includes(o.kind)&&safe(o.optionId))
    if(!matches||!choices.length||this.approvals.size>=6){
      this.send({id:msg.id,result:{outcome:{outcome:'cancelled'}}})
      return
    }
    const key=randomUUID(),tool=p.toolCall??{}
    const timer=setTimeout(()=>this.answer(key,false),5*60*1000)
    const detail=short(tool.rawInput?.command??tool.rawInput?.path??tool.rawInput?.file_path,3000)
    this.approvals.set(key,{id:msg.id,timer,choices,view:{key,title:short(tool.title,400)||'Ação do Antigravity',detail,allow:choices.some(o=>o.kind==='allow_once')}})
    this.onEvent({sessionUpdate:'permission'})
  }
  answer(key,allow){
    const item=this.approvals.get(key)
    if(!item)return false
    const choice=item.choices.find(o=>o.kind===(allow?'allow_once':'reject_once'))
    clearTimeout(item.timer)
    this.approvals.delete(key)
    const outcome=choice?{outcome:'selected',optionId:choice.optionId}:{outcome:'cancelled'}
    this.send({id:item.id,result:{outcome}})
    this.onEvent({sessionUpdate:'permission'})
    return true
  }
  async initialize(){
    if(this.capabilities)return
    const init=await this.call('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'dragon-harness',version:'1.2.0'}})
    if(init?.protocolVersion!==1)throw Error('protocol')
    this.capabilities=init.agentCapabilities??{}
  }
  async start(cwd,session,mcpServers=[]){
    await this.initialize()
    if(mcpServers.length&&!this.capabilities.mcpCapabilities?.http)throw Error('bridge')
    this.session=session
    const result=await this.call(session?'session/load':'session/new',{cwd,mcpServers,...session?{sessionId:session}:{}})
    this.session=session||result.sessionId
    if(!safe(this.session))throw Error('protocol')
    this.catalog=result
    return options(result)
  }
  async set(configId,value){
    const choice=options(this.catalog).find(c=>c.id===configId)
    if(!choice?.values.some(o=>o.value===value))throw Error('option')
    if(configId==='$model'){
      await this.call('session/set_model',{sessionId:this.session,modelId:value})
      this.catalog.models.currentModelId=value
    }else{
      const result=await this.call('session/set_config_option',{sessionId:this.session,configId,value})
      if(result?.configOptions)this.catalog.configOptions=result.configOptions
    }
    return options(this.catalog)
  }
  prompt(text,blocks=[]){
    const caps=this.capabilities?.promptCapabilities
    if(blocks.some(b=>b.type!=='text'&&!caps?.[b.type==='resource'?'embeddedContext':b.type]))throw Error('attachment')
    return this.call('session/prompt',{sessionId:this.session,prompt:[{type:'text',text},...blocks]},3600000)
  }
  stop(){
    for(const key of this.approvals.keys())this.answer(key,false)
    this.send({method:'session/cancel',params:{sessionId:this.session}})
  }
  close(){
    if(this.closed)return
    this.closed=true
    for(const {timer} of this.approvals.values())clearTimeout(timer)
    this.approvals.clear()
    for(const pending of this.callbacks.values()){clearTimeout(pending.timer);pending.reject(Error('offline'))}
    this.callbacks.clear()
    this.child.stdin.end()
    const child=this.child
    const kill=setTimeout(()=>{if(child.exitCode===null)child.kill()},2000)
    kill.unref()
    this.onExit()
  }
}