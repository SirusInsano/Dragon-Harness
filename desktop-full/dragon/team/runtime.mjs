import {readFileSync} from 'node:fs'
import {hub,meter} from './meter.mjs'
import {readdir,mkdir,writeFile,readFile,rename,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {createUserMessage} from '@deepseek-ai/dsh-llm'
import {digest,fold,privacy,sensitive} from '../recall/facts.mjs'
import {roles,roleFor,coordinator,sample,capacity,catalog,choose,same,classify,evaluate} from './policy.mjs'

const child=s=>s.header.origin==='subagent'||s.header.delegationDepth>0
const plain=m=>(m.content??[]).filter(p=>p.type==='text').map(p=>p.text).join('\n').slice(0,8000)
const note=text=>createUserMessage({content:[{type:'text',text}],source:{kind:'dragon-team',form:'snapshot',sections:[{name:'dragon-team',text}]}})
const resumeText='Retome a última tarefa interrompida desta conversa. Releia o histórico e confira o estado dos arquivos e dos testes. Não repita envios, gastos nem ações externas. Se o resultado de uma ação for incerto, peça confirmação.'
const transient=f=>/ECONNRESET|ETIMEDOUT|EAI_AGAIN|network|overloaded|timeout|temporar|rate.limit|\b(?:429|502|503|504)\b/i.test([f.code,f.status,f.statusCode,f.message].join(' '))
const success={ok:true,value:true}
const denied={ok:false}
const defaults=()=>({mode:'auto',routing:false,verify:true,share:false})

// No user text, filenames, web addresses, tool arguments or credentials in the journal.
export class Journal{
  pending=Promise.resolve()
  constructor(home){this.dir=join(home,'dragon-checkpoints')}
  path(id){return join(this.dir,digest(id)+'.json')}
  save(id,value){
    const path=this.path(id)
    const body=value&&JSON.stringify({time:Date.now(),session:id,recover:!!value.recover,turn:value.turn,steps:value.steps,edits:value.edits,check:value.check,phase:value.phase})
    this.pending=this.pending.then(async()=>{
      if(!body)return unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e})
      await mkdir(this.dir,{recursive:true})
      const tmp=path+'.'+randomUUID()
      await writeFile(tmp,body,{flag:'wx'})
      await rename(tmp,path)
    }).catch(()=>{this.failed=true})
    return this.pending
  }
  async read(id){
    await this.pending
    try{
      const j=JSON.parse(await readFile(this.path(id),'utf8'))
      if(Number.isSafeInteger(j.time)&&Number.isSafeInteger(j.turn)&&Date.now()-j.time<30*86400000)return j
    }catch{}
  }
}

export function installTeam(ctx,home,controls){
  const rows=new Map(),settings=new Map(),turns=new Map(),resuming=new Set(),recent=[],blocked=new Map()
  const journal=new Journal(home),routes=catalog(home),lifetime=new AbortController()
  const usage=meter(home)
  hub.meter=usage
  const preferences=join(home,'dragon-team-options.json')
  let saveOptions=Promise.resolve()
  function persist(){
    const data=JSON.stringify([...settings].slice(-256).map(([id,{mode,routing,verify}])=>[id,{mode,routing,verify}]))
    saveOptions=saveOptions.then(async()=>{
      const tmp=preferences+'.'+randomUUID()
      await writeFile(tmp,data,{flag:'wx'});await rename(tmp,preferences)
    }).catch(()=>{journal.failed=true})
  }
  // Load the bounded per-chat options before the first selection event. Only
  // recovery work should wait for the startup timer.
  {
    let entries=[]
    try{entries=JSON.parse(readFileSync(preferences,'utf8'))}catch{}
    if(Array.isArray(entries))for(const item of entries.slice(-256)){
      if(!Array.isArray(item))continue
      const [id,opt]=item
      if(typeof id==='string'&&['auto','eco','turbo'].includes(opt?.mode)&&!settings.has(id))
        settings.set(id,{...defaults(),mode:opt.mode,routing:opt.routing===true,verify:opt.verify!==false})
    }
  }
  async function boot(){
    const files=await readdir(journal.dir).catch(()=>[])
    let budget=2
    for(const file of files.filter(f=>/^[a-f0-9]{20}\.json$/.test(f)).slice(-64)){
      if(lifetime.signal.aborted||!budget)break
      try{
        const j=JSON.parse(await readFile(join(journal.dir,file),'utf8'))
        const id=j.session
        if(!id||typeof id!=='string'||journal.path(id)!==join(journal.dir,file)||!j.recover||j.phase!=='running'||Date.now()-j.time>1800000||turns.has(id)||resuming.has(id))continue
        const api=ctx.get('sessionController')
        const {agent}=await api.resolveAgent(id)
        if(!agent||agent.status!=='idle'||child(agent.session)||turns.has(id)||lifetime.signal.aborted)continue
        const current=await journal.read(id)
        if(!current?.recover||current.time!==j.time)continue
        const s=agent.session,end=s.seq
        const events=await s.readEvents(Math.max(0,end-80),end)
        const lastTurn=events.filter(e=>e.data?.turn!=null).at(-1)?.data.turn
        if(lastTurn!==j.turn||events.some(e=>e.data?.turn===j.turn&&['turn/end','tool/call'].includes(e.type)))continue
        if((await api.state({sessionId:id},AbortSignal.timeout(3000))).pendingInput?.length)continue
        if(turns.has(id)||agent.status!=='idle'||s.seq!==end)continue
        await journal.save(id,{...j,recover:false})
        if(!journal.failed&&!lifetime.signal.aborted&&agent.status==='idle'&&s.seq===end&&!turns.has(id)){
          budget--;agent.followup(note(resumeText))
        }
      }catch{}
    }
  }
  const bootTimer=setTimeout(()=>void boot().catch(()=>{}),2500)
  bootTimer.unref()
  const waiters=new Set()
  const original=new Map()
  const visual=new WeakSet()
  const routingWrites=new Set()
  function selectRoute(agent,selection){
    // AgentModel.select publishes model/selection synchronously when it changes.
    const id=agent.session.id
    routingWrites.add(id)
    try{agent.model.select(selection)}finally{routingWrites.delete(id)}
  }
  function restore(agent){
    if(!agent)return
    const entry=original.get(agent.session.id)
    if(!entry)return
    original.delete(agent.session.id)
    if(same(entry.selected,agent.model.current())){
      try{selectRoute(agent,entry.before)}catch{ctx.logger.warn('Não foi possível restaurar o modelo anterior.')}
    }
  }
  const wake=()=>{for(const fn of [...waiters])fn()}
  const config=id=>settings.get(id)??defaults()
  function create(id,parent){
    const row={id,parent,run:randomUUID(),state:'waiting',role:'pesquisa',step:0,tool:'',model:'',paused:false,shared:config(parent).share,started:Date.now()}
    rows.set(id,row)
    return row
  }
  const running=()=>[...rows.values()].filter(x=>x.state==='running').length
  function available(row){
    const active=[...rows.values()].filter(x=>x.state==='running')
    return active.length<capacity(sample(),config(row.parent).mode)&&
      ![...rows.values()].some(x=>x!==row&&!x.paused&&x.state==='waiting'&&x.started<row.started&&active.length<capacity(sample(),config(x.parent).mode))
  }
  async function gate(row,signal){
    while(!signal.aborted&&rows.get(row.id)===row&&!lifetime.signal.aborted){
      if(!row.paused&&(row.state==='running'||available(row))){
        row.state='running'
        return true
      }
      row.state=row.paused?'paused':'waiting'
      await new Promise(resolve=>{
        const timer=setTimeout(done,2300)
        function done(){
          clearTimeout(timer)
          waiters.delete(done)
          signal.removeEventListener('abort',done)
          resolve()
        }
        signal.addEventListener('abort',done,{once:true})
        waiters.add(done)
      })
    }
    return false
  }
  ctx.on('subagent/start',info=>{
    if(!info.local)return
    const row=rows.get(info.id)??create(info.id,info.parentSessionId)
    row.activation=info.runId
  })
  ctx.on('subagent/end',info=>{
    const row=rows.get(info.id)
    if(!row||row.activation&&info.runId!==row.activation)return
    rows.delete(info.id)
    recent.unshift({...row,state:info.stopReason,shared:false,paused:false,tool:'',ended:Date.now()})
    recent.length=Math.min(32,recent.length)
    wake()
  })
  ctx.on('agent/inbox/claimed',({agent,message,turn})=>{
    const s=agent.session,id=s.id,parent=child(s)?s.header.parentSession:id
    if(message.content?.some(p=>p.type==='image'))visual.add(s)
    if(!config(parent).routing||!routes.length||(!child(s)&&message.source?.kind!=='user'))return
    const t=plain(message)
    if((!t&&!visual.has(s))||privacy(t)||sensitive(t)||(child(s)&&(turn!==1||s.header.isSeeded)))return
    const current=agent.model.current()
    if(!current||!routes.some(r=>same(r,current)))return
    const vision=visual.has(s)||roleFor(t)==='midia'
    const offline=new Set([...blocked].filter(([,until])=>until>Date.now()).map(([p])=>p))
    const route=choose(routes,current,t,vision,offline)
    if(!same(route,current)){
      try{
        selectRoute(agent,route)
        if(!child(s))original.set(id,{selected:route,before:current})
      }catch{ctx.logger.warn('Rota automática indisponível. Mantido o modelo atual.')}
    }
  })
  ctx.on('agent/pre-step',async({agent,turn,step,signal,messages,modelSelection},next)=>{
    const s=agent.session,id=s.id
    let row
    if(child(s)){
      row=rows.get(id)??create(id,s.header.parentSession)
      if(!row.step)row.role=roleFor(messages.map(plain).join(' '))
      row.model=modelSelection?.model??''
      if(!await gate(row,signal))return {kind:'reject'}
      row.step=step
      row.tool=''
    }
    const decision=await next()
    if(decision.kind==='reject'||signal.aborted)return decision
    if(step!==1){
      const state=turns.get(id)
      if(state&&state.turn===turn)state.steps=step
      return decision
    }
    let text
    if(row){
      text='Especialidade '+row.role+'. '+roles[row.role]+' Limite-se à sua parte. Não delegue a outros. Informe o que verificou e o que ficou pendente.'
    }else{
      const input=messages.filter(m=>m.source?.kind==='user').map(plain).join('\n')
      const recovery=messages.some(m=>m.source?.kind==='dragon-team')
      if(!input&&!recovery)return decision
      const cfg=config(id)
      const state={turn,recover:!recovery,steps:1,edits:0,check:'none',attempt:0,calls:new Map(),phase:'running',retry:0,
        verify:cfg.verify&&!/\b(?:sem (?:testes|testar)|nao (?:teste|rode testes|execute testes)|skip tests)\b/.test(fold(input))}
      turns.set(id,state)
      void journal.save(id,state)
      text=coordinator+' Capacidade atual de '+capacity(sample(),cfg.mode)+' subagentes ativos. Os excedentes aguardam vaga.'
      if(/celular|android|entrega.*arquivo|baixar.*arquivo/.test(fold(input)))text+=' Se solicitado entregar no celular, salve uma cópia somente do resultado solicitado em '+join(home,'../Entregas')+'. Não inclua segredos nem outros arquivos do PC.'
      if(cfg.share)text+=' A sessão de sites deste espaço foi autorizada para esta equipe.'
    }
    return {...decision,messages:[...decision.messages,note(text)]}
  },{prepend:true})
  ctx.on('tools/pre-execute',async(exec,next)=>{
    const state=turns.get(exec.agent?.session.id)
    if(state?.recover){state.recover=false;await journal.save(exec.agent.session.id,state)}
    const row=rows.get(exec.agent?.session.id)
    if(row){
      if(!await gate(row,exec.signal))return {kind:'deny',reason:'Subagente interrompido.'}
      row.tool=exec.name
    }
    return next()
  },{prepend:true})
  ctx.on('session/event',(s,e)=>{
    const id=s.id,d=e.data,state=turns.get(id)
    if(e.type==='model/selection'&&!routingWrites.has(id)&&!child(s)){
      // A manual model or effort change supersedes any temporary team choice.
      original.delete(id)
      const cfg=settings.get(id)
      if(cfg?.routing){
        cfg.routing=false
        persist()
      }
    }
    if(e.type==='assistant/message')usage.add(id,d.usage,ctx.agents.get(id)?.model?.current?.(),child(s))
    if(e.type==='tool/result'&&d?.message?.content?.some(p=>p.type==='image'))visual.add(s)
    if(e.type==='turn/end'&&original.has(id))queueMicrotask(()=>restore(ctx.agents.get(id)))
    if(!state||d?.turn!==state.turn)return
    if(e.type==='tool/call'){
      if(state.recover){state.recover=false;void journal.save(id,state)}
      let args={}
      try{args=JSON.parse(d.arguments)}catch{}
      const kind=classify(d.name,args)
      if(kind)state.calls.set(d.callId,kind)
    }
    if(e.type==='tool/result'){
      const key=d.message.toolCallId??d.message.source?.callId
      const kind=state.calls.get(key)
      state.calls.delete(key)
      evaluate(state,kind,d.message)
      if(kind&&(!state.saved||Date.now()-state.saved>=2000)){
        state.saved=Date.now()
        void journal.save(id,state)
      }
    }
    if(e.type==='turn/end'){
      turns.delete(id)
      state.phase=d.reason.kind
      void journal.save(id,['error','max-tokens'].includes(state.phase)?state:null)
    }
  })
  ctx.on('agent/turn-stopping',async({agent,turn,signal})=>{
    const row=rows.get(agent.session.id)
    if(row&&row.paused)await gate(row,signal)
    const state=turns.get(agent.session.id)
    if(!state||state.turn!==turn||!state.verify||!state.edits||signal.aborted||state.check==='passed')return
    if(state.attempt>=1&&(state.check!=='failed'||state.attempt>=2))return
    state.attempt++
    agent.steer(note('Revisão automática '+state.attempt+'/2. '+(state.check==='failed'?'A última verificação falhou. Investigue e corrija se for seguro. ':'Ainda não há confirmação de teste após a última edição. ')+
      'Rode uma verificação local mínima pertinente à alteração. Não faça instalações, ações externas nem testes custosos. Se bloqueado, explique a limitação. Não alegue êxito sem evidência.'))
  })
  ctx.on('agent/request-error',async(payload,next)=>{
    const result=await next()
    if(result||payload.signal.aborted||!transient(payload.failure))return result
    const state=turns.get(payload.agent.session.id)
    blocked.set(payload.provider,Date.now()+90000)
    if(!state||state.retry++>=1)return result
    await delay(1600,undefined,{signal:payload.signal})
    return {kind:'retry'}
  })
  ctx.effect(()=>async()=>{clearTimeout(bootTimer);lifetime.abort();wake();await Promise.all([journal.pending,saveOptions])},'dragon team cleanup')
  async function command(data){
    const {root,action,run,value}=data
    if(typeof root!=='string'||!root||root.length>150)return denied
    const cfg=config(root)
    if(action==='status'){
      const metrics=sample()
      const list=[...rows.values(),...recent].filter(r=>r.parent===root).slice(0,16).map(r=>({
        ...r,usage:usage.get(r.id),browser:r.ended?undefined:controls.browser(r.id)
      }))
      const state=turns.get(root)
      const checkpoint=state?null:await journal.read(root)
      return {ok:true,value:{list,metrics,usage:usage.get(root),limit:capacity(metrics,cfg.mode),active:running(),config:cfg,
        routes:routes.map(r=>r.provider+'/'+r.model),check:state?.check,checkpoint,journalError:!!journal.failed}}
    }
    if(action==='resume'||action==='dismiss'){
      if(turns.has(root)||resuming.has(root))return denied
      resuming.add(root)
      try{
        if(!await journal.read(root))return denied
        if(action==='dismiss'){await journal.save(root,null);return success}
        const agent=ctx.agents.get(root)??(await ctx.get('sessionController')?.resolveAgent(root))?.agent
        if(!agent||child(agent.session)||agent.status!=='idle'||turns.has(root))return denied
        agent.followup(note(resumeText))
        return success
      }finally{resuming.delete(root)}
    }
    if(action==='mode'&&['auto','eco','turbo'].includes(value))cfg.mode=value
    else if(['verify','routing','share'].includes(action)&&typeof value==='boolean'){
      if(action==='routing'&&!value)restore(ctx.agents.get(root))
      cfg[action]=value
      if(action==='share'&&!value)for(const row of rows.values())if(row.parent===root&&row.shared){
        row.shared=false
        controls.release(row.id)
      }
    }else{
      const row=[...rows.values()].find(r=>r.run===run&&r.parent===root)
      if(!row||typeof value!=='boolean')return denied
      if(action==='pause')row.paused=value
      else if(action==='session'){
        if(row.shared!==value){row.shared=value;controls.release(row.id)}
      }else return denied
    }
    settings.set(root,cfg)
    if(['mode','routing','verify'].includes(action))persist()
    wake()
    return success
  }
  return {command,shared:id=>rows.get(id)?.shared?rows.get(id).parent:undefined}
}
