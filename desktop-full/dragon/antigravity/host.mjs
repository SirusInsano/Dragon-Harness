import {unlink,mkdir,readFile,writeFile,rename,realpath,stat} from 'node:fs/promises'
import {join,resolve,parse,isAbsolute} from 'node:path'
import {keepLinuxReady,warmLinux,openVerification,linuxCommand,randomProfile,initializeAgent,greetingWorkspace,mountWorkspace,launchAgent} from './linux.mjs'
import {signInError,verificationURL} from './sign-in.mjs'
import {Profiles,hash,emptyFor} from './profiles.mjs'
import {randomUUID} from 'node:crypto'
import * as workflow from './orchestration.mjs'
import {Acp,cli,options} from './acp.mjs'

import {installChat} from './chat.mjs'

export const name='dragon-antigravity'
export const inject=['connection','sessionController','llm','agents','approval','tools','attachments']
const clean=(s,n=200)=>typeof s==='string'?s.slice(0,n):''
const errors={
  attachment:'Não foi possível carregar o anexo. Confira o arquivo e o suporte do Antigravity.',
  bridge:'O Antigravity não conseguiu conectar as ferramentas do Dragon.',
  browser:'Não consegui ligar a página do Google ao ambiente Linux. Tente entrar novamente.',
  linux:'O ambiente Linux não respondeu. Confira o servidor no PC.',
  mount:'Não foi possível compartilhar a pasta selecionada com o Linux.',
  identity:'A conta do Antigravity mudou. Atualize as contas antes de continuar.',
  auth:'Entre com Google no navegador do PC e atualize a conta.',
  missing:'O CLI oficial agy não foi encontrado neste PC.',
  option:'O Antigravity não aceitou essa configuração. Atualize a lista de modelos.',
  storage:'Não foi possível abrir os perfis do Antigravity no PC.',
  slow:'Limite temporário de solicitações. Aguarde e tente de novo.',
  capacity:'Serviço ocupado. Não foi possível confirmar falta de cota.',
  quota:'Cota do modelo esgotada. Nenhuma outra conta disponível para esta tarefa. Confira as contas e a troca automática.',
  timeout:'O Antigravity demorou a responder. Verifique a tarefa antes de repetir.',
  offline:'Conexão encerrada. Reabra a conversa para continuar.',
  busy:'Há outra operação em andamento. Aguarde ou cancele a tarefa.',
  invalid:'A sessão mudou. Atualize o painel antes de tentar novamente.',
  workspace:'Selecione uma pasta disponível neste PC.',
  expired:'Esta solicitação já foi resolvida ou expirou.',
  request:'O Antigravity recusou a operação. Confira a conta, o modelo e as permissões no PC.',
}
export function createService(ctx,home,{chat,onCatalog,invoke=cli,Client=Acp,isolated,runLinux=linuxCommand,verifyOnPC=openVerification}={}){
  const folder=resolve(home,'../Antigravity')
  let feedback=''
  const profiles=new Profiles(home,(args,ms,root,id)=>id?runLinux(id,args,lifetime.signal,ms):invoke(args,folder,lifetime.signal,ms,root),isolated)
  const lifetime=new AbortController()
  let account='',alias='',checked=0,listing=[],workspaces=[],history=[],active,revision=0,serial=0,login=false,lock=false
  let timer,preparing,standby,closing=false
  const bump=()=>{revision++}
  function add(a,kind,text,merge=false){
    if(!text)return
    if(a.running)chat?.output(kind,text)
    const last=a.rows.at(-1)
    if(merge&&last?.kind===kind&&last.serial===serial&&last.text.length<60000)last.text+=text
    else a.rows.push({kind,text,serial})
    a.chars+=text.length
    while(a.rows.length>220||(a.chars>200000&&a.rows.length>1))a.chars-=a.rows.shift().text.length
    bump()
  }
  function drop(){
    const prev=active
    active=undefined
    clearTimeout(timer)
    prev?.client.close()
    bump()
  }
  function idle(a){
    clearTimeout(timer)
    timer=setTimeout(()=>{if(active===a&&!a.running){if(lock)idle(a);else drop()}},20*60*1000)
    timer.unref()
  }
  async function scan(){
    const paths=new Set([folder])
    if(chat){
      paths.clear()
      if(isAbsolute(chat.cwd))paths.add(resolve(chat.cwd))
    }else try{
      const {items}=await ctx.sessionController.list({},AbortSignal.timeout(6000))
      for(const item of items)if(!item.parentSessionId&&item.cwd&&isAbsolute(item.cwd)&&paths.size<32)paths.add(resolve(item.cwd))
    }catch{}
    workspaces=[]
    for(const path of paths){
      if(parse(path).root===path||path===home||path===resolve(home,'../mobile-private'))continue
      workspaces.push({key:hash(path),path})
    }
  }
  const historyPath=p=>chat?join(home,'dragon-acp-'+hash(p.owner+'|'+chat.sessionId)+'.json'):profiles.history(p)
  async function readHistory(p){
    try{
      const entries=JSON.parse(await readFile(historyPath(p),'utf8'))
      return entries.filter(x=>x.owner===p.owner&&typeof x.id==='string'&&typeof x.path==='string').slice(0,20)
    }catch{return []}
  }
  async function select(p=profiles.current,refreshing=false){
    await mkdir(folder,{recursive:true})
    await profiles.load()
    p=p??profiles.current
    const identity=await profiles.who(p)
    await profiles.detectShared(p,identity)
    if(p.linux&&identity.owner!==p.owner){
      delete p.limits
      p.expired=true
      feedback='A sessão Linux expirou. Reconecte essa conta no painel.'
      if(p===profiles.current){drop();account='';alias='';history=[];listing=[];checked=Date.now();onCatalog?.(p.id,[])}
      bump()
      if(!refreshing)throw Error('auth')
      return
    }
    if(p.owner&&p.owner!==identity.owner){
      if(!refreshing)throw Error('identity')
      const actual=profiles.rows.find(r=>r.owner&&r.owner===identity.owner)
      if(actual&&(await profiles.who(actual)).owner===identity.owner){
        p=actual
        feedback='O login do Windows mudou. A conta ativa foi atualizada.'
      }else{
        drop()
        account='';alias='';history=[];listing=[];checked=Date.now()
        onCatalog?.(p.id,[])
        feedback='O login salvo não está ativo no CLI. Entre novamente com Google.'
        bump()
        return
      }
    }
    if(!p.owner&&identity.owner){
      const existing=profiles.rows.find(r=>r.owner===identity.owner)
      if(existing&&existing!==p)throw Error('identity')
    }
    Object.assign(p,identity)
    p.expired=false
    if(!p.linux&&p.owner)profiles.windowsId=p.id
    if(profiles.current!==p||account!==p.owner)drop()
    profiles.current=p
    account=p.owner
    alias=p.alias
    checked=Date.now()
    history=[];listing=[]
    if(!chat)await profiles.save()
    if(account){
      history=await readHistory(p)
      await scan()
      listing=chat?[]:await profiles.catalog(p)
    }
    if(!chat)onCatalog?.(p.id,listing)
    bump()
  }
  async function refresh(){
    if(!chat&&profiles.ready&&!active)profiles.ready=false
    if(closing)throw Error('offline')
    await profiles.load()
    await select(profiles.current,true)
  }
  // Only the two random directory IDs are persisted. Credentials stay in the CLI.
  const pendingFile=join(home,'dragon-login-pending.json')
  const pendingValid=p=>p&&typeof p.id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(p.id)&&
    typeof p.linux==='string'&&/^[a-f0-9]{24}$/.test(p.linux)&&!profiles.rows.some(r=>r.id===p.id||r.linux===p.linux)
  async function pendingProfile(){
    try{
      const p=JSON.parse(await readFile(pendingFile,'utf8'))
      return pendingValid(p)?{id:p.id,linux:p.linux}:null
    }catch(e){if(e.code!=='ENOENT')throw Error('storage');return null}
  }
  async function startIsolated(){
    let p=await pendingProfile()
    if(!p){
      p={id:randomUUID(),linux:randomProfile()}
      const tmp=pendingFile+'.'+randomUUID()
      await writeFile(tmp,JSON.stringify(p),{flag:'wx'})
      await rename(tmp,pendingFile)
    }
    void loginTo(p,true)
  }
  let verification,verificationUntil=0
  function canVerify(){
    if(verificationUntil<=Date.now())verification=undefined
    return !!verification
  }
  async function loginTo(p,adding){
    verification=undefined
    login=true;feedback='';bump()
    let stage='status'
    try{
      let identity=await profiles.who(p)
      if(!identity.owner){
        stage='login'
        let failure
        try{await profiles.command(p,['login'],180000)}catch(e){failure=e}
        if(closing)return
        stage='status'
        identity=await profiles.who(p)
        if(!identity.owner&&p.linux&&!verificationURL(failure)){
          // The keyring can finish persisting the login after the process exits.
          for(const delay of [650,1650,3000]){
            if(closing)return
            await new Promise(ok=>setTimeout(ok,delay))
            identity=await profiles.who(p)
            if(identity.owner)break
          }
        }
        if(!identity.owner){
          verification=verificationURL(failure)
          verificationUntil=Date.now()+15*60*1000
          const reason=errors[failure?.message]??signInError(failure)
          // If authentication did not complete, retain the previously verified
          // account only when the native CLI still confirms that identity.
          if(account&&(await profiles.who(profiles.current)).owner!==account)await refresh()
          feedback=reason
          return
        }
      }
      const existing=profiles.rows.find(other=>other.owner===identity.owner)
      if(p.linux){
        if(existing&&existing!==p&&profiles.usable(existing)){
          await profiles.command(p,['logout']).catch(()=>{})
          await unlink(pendingFile).catch(()=>{})
          feedback='Essa conta já está conectada. Escolha outra no Google.'
          return
        }
        if(existing&&existing!==p){
          existing.linux=p.linux
          delete existing.limits
          p=existing
        }else if(!existing&&adding){
          if(p.owner&&identity.owner!==p.owner)throw Error('identity')
          profiles.rows.push(p)
        }else if(existing!==p||identity.owner!==p.owner){
          throw Error('identity')
        }
        Object.assign(p,identity)
        p.expired=false
        stage='catalog'
        await select(p)
        await unlink(pendingFile).catch(()=>{})
        feedback=existing?'Conta reconectada com sucesso.':'Conta adicionada. Você tem '+profiles.rows.length+' contas salvas.'
        return
      }
      await profiles.detectShared(p,identity)
      if(existing){
        if((await profiles.who(existing)).owner!==identity.owner)throw Error('identity')
        await select(existing)
        feedback='Você entrou em uma conta já cadastrada. Nenhum perfil foi duplicado.'
        return
      }
      if(p.owner&&p.owner!==identity.owner)throw Error('identity')
      Object.assign(p,identity)
      if(adding)profiles.rows.push(p)
      stage='catalog'
      await select(p)
      feedback='Conta conectada. A lista de modelos foi atualizada.'
    }catch(e){
      if(stage==='catalog'&&account===p.owner&&account){
        feedback='Login confirmado. Não foi possível carregar os modelos. Use Atualizar.'
      }else feedback=errors[e.message]??signInError(e)
    }finally{login=false;bump()}
  }
  async function manage(b){
    if(active?.running||login)throw Error('busy')
    await profiles.load()
    if(b.action==='verify'){
      if(!canVerify())throw Error('expired')
      await verifyOnPC(verification)
      feedback='Conclua a verificação na página do Google aberta no PC. Depois clique em Adicionar conta e escolha o mesmo e-mail.'
      bump()
      return snapshot()
    }
    feedback=''
    verification=undefined
    const p=profiles.rows.find(r=>r.id===b.profile)
    if(b.action==='bind'&&profiles.isolated&&b.confirm===true){
      if(b.profile&&(!p||profiles.usable(p)))throw Error('invalid')
      await startIsolated()
    }else if(b.action==='add'&&profiles.isolated){
      if(b.confirm!==true)throw Error('invalid')
      await startIsolated()
    }else if(b.action==='add'){
      if(b.confirm!==true||!account)throw Error('invalid')
      void loginTo({id:randomUUID()},true)
    }else if(b.action==='login'){
      if(!checked)await refresh()
      if(!account){
        if(profiles.isolated&&profiles.current.owner)await startIsolated()
        else if(profiles.current.owner)void loginTo({id:randomUUID()},true)
        else void loginTo(profiles.current,false)
      }
    }else if(b.action==='choose'&&p){
      await select(p)
    }else if(b.action==='auto'&&(!profiles.shared||profiles.isolated)&&typeof b.enabled==='boolean'){
      profiles.auto=b.enabled
      await profiles.save()
    }else if(b.action==='quota'&&p){
      const who=await profiles.who(p)
      if(!who.owner||who.owner!==p.owner)throw Error('auth')
      if(!(await profiles.quota(p)).length)feedback='O CLI não informou a cota desta conta.'
    }else if(b.action==='forget'&&p&&(p.id!=='local'||p.linux)&&b.confirm===true){
      if((profiles.shared||profiles.isolated)&&p===profiles.current)throw Error('invalid')
      if(p===profiles.current)await select(profiles.rows[0])
      if(profiles.isolated&&!p.linux)throw Error('invalid')
      if(!profiles.shared||p.linux){
        const actual=await profiles.who(p)
        if(actual.owner&&actual.owner!==p.owner)throw Error('identity')
        if(actual.owner)await profiles.command(p,['logout'])
      }
      profiles.rows=profiles.rows.filter(x=>x!==p)
      await profiles.save()
    }else if(b.action==='include'&&p&&p.owner&&typeof b.enabled==='boolean'){
      p.paused=!b.enabled
      await profiles.save()
    }else throw Error('invalid')
    bump()
    return snapshot()
  }
  async function remember(a){
    const historyFile=historyPath(profiles.current)
    const record={owner:account,id:a.client.session,path:a.path,at:Date.now(),...(a.scoped?{scoped:true}:{})}
    history=[record,...history.filter(x=>x.id!==record.id)].slice(0,20)
    const tmp=historyFile+'.'+randomUUID()
    try{await writeFile(tmp,JSON.stringify(history),{flag:'wx'});await rename(tmp,historyFile)}
    catch{add(a,'notice','Não foi possível salvar o atalho da sessão no PC.')}
  }
  function event(a,e){
    if(active!==a||!e)return
    if(['agent_message_chunk','tool_call','tool_call_update','permission'].includes(e.sessionUpdate))a.progress=true
    switch(e.sessionUpdate){
      case 'config_option_update':
        if(a.client.catalog&&Array.isArray(e.configOptions)){
          a.client.catalog.configOptions=e.configOptions
          a.controls=options(a.client.catalog)
        }
        break
      case 'user_message_chunk':
        if(a.loading&&e.content?.type==='text')add(a,'user',clean(e.content.text,64000),true)
        break
      case 'agent_message_chunk':
        if(e.content?.type==='text'&&e.content.text){a.planText=true;add(a,'agent',clean(e.content.text,64000),true)}
        break
      case 'tool_call':
        add(a,'tool',clean(e.title,500)||'Ferramenta do Antigravity')
        break
      case 'tool_call_update':
        if(e.status==='failed')add(a,'notice','Uma ferramenta falhou. Confira a resposta do agente.')
        break
      case 'permission':
        if(chat&&a.running)for(const r of a.client.approvals.values()){
          if(r.asked)continue
          r.asked=true
          void chat.approve(r.view).catch(()=>false).then(ok=>{if(active===a&&!closing)a.client.answer(r.view.key,ok)})
        }
        break
      default:return
    }
    bump()
  }
  async function start(b,prepared){
    if(active?.running)throw Error('busy')
    const old=b.resume&&history.find(x=>hash(x.id)===b.resume)
    if(b.resume&&!old)throw Error('invalid')
    const path=old?.path??workspaces.find(w=>w.key===b.key)?.path
    if(!path||!isAbsolute(path)||!workspaces.some(w=>w.path===path)||!(await stat(path)).isDirectory()||await realpath(path)!==path)throw Error('workspace')
    drop()
    try{
      if(prepared&&(old||prepared.path!==path||prepared.offline))throw Error('offline')
      active=prepared??await open(path,profiles.current,old?.id,{scoped:old?.scoped})
      preparing=undefined
      await remember(active)
      idle(active)
    }catch(e){drop();throw e}
  }
  function conversation(path){
    return {id:randomUUID(),path,loading:true,running:false,rows:[],chars:0,controls:[],requests:new Set()}
  }
  function attach(a,cwd,launch,profile){
    a.client=new Client(cwd,e=>event(a,e),()=>{a.offline=true;if(active===a){a.running=false;bump()}},launch,profile)
  }
  async function initialize(p){
    // No project path, tools, history or prompts before identity verification.
    const child=await initializeAgent(p.linux,lifetime.signal)
    const a=conversation(undefined)
    attach(a,undefined,()=>child,p.linux)
    standby=a
    if(closing){a.client.close();return}
    try{await a.client.initialize()}
    catch{a.client.close();standby=undefined}
  }
  async function open(path,p,session,{greeting=false,scoped=greeting}={}){
    const staged=standby&&!standby.offline?standby:undefined
    const a=staged??conversation(path)
    a.path=path
    let mount
    if(p.linux&&Client===Acp){
      a.scoped=scoped
      if(greeting)mount=await greetingWorkspace(path,chat.sessionId)
      else mount=await mountWorkspace(p.linux,path,(chat?.child||scoped)?chat.sessionId:undefined,staged?chat?.bridge?.port:undefined,lifetime.signal)
    }
    const cwd=mount?'/run/dragon-d'+p.linux+'/'+mount.key:path
    if(staged){
      standby=undefined
      if(a.offline){mount.cleanup();throw Error('offline')}
      a.client.child.once('close',mount.cleanup)
    }else attach(a,cwd,mount?launchAgent(p.linux,mount,chat?.bridge?.port):undefined,p.linux??profiles.root(p))
    if(closing){a.client.close();throw Error('offline')}
    if(greeting)preparing=a
    else if(session||chat)active=a
    try{
      a.controls=await a.client.start(cwd,session,chat?.bridge?[chat.bridge.server]:[])
      a.loading=false
      if(a.offline||!a.controls.some(r=>r.id==='model'||r.id==='$model'))throw Error('option')
      return a
    }catch(e){a.client.close();throw e}
  }
  async function candidate(a,p,wanted,model){
    const identity=await profiles.who(p)
    if(!identity.owner||identity.owner!==p.owner){p.expired=true;return}
    const list=await profiles.catalog(p)
    if(!list.some(x=>x.id===model||x.id.startsWith(model+'-')))return
    if(emptyFor(await profiles.quota(p),model)||a.cancelled||closing)return
    if(await realpath(a.path)!==a.path)return
    const next=await open(a.path,p)
    try{
      for(const c of wanted){
        const match=next.controls.find(t=>t.id===c.id)
        if(!match)throw Error('option')
        if(match.value!==c.value)await workflow.set(next,c.id,c.value)
      }
      if(wanted.some(c=>!next.controls.some(t=>t.id===c.id&&t.value===c.value)))throw Error('option')
      if(a.orchestrate)await workflow.set(next,'mode',workflow.dragonMode)
      const past=await readHistory(p)
      if(a.cancelled||active!==a||next.offline||closing)throw Error('invalid')
      profiles.current=p
      try{await profiles.save()}catch{profiles.current=profiles.rows.find(x=>x.owner===account);throw Error('storage')}
      if(a.cancelled||active!==a||closing){
        profiles.current=profiles.rows.find(x=>x.owner===account)
        await profiles.save()
        throw Error('invalid')
      }
      active=next
      a.client.close()
      account=p.owner;alias=p.alias;listing=list;history=past
      onCatalog?.(p.id,list)
      checked=Date.now()
      next.requests=a.requests
      next.running=true
      feedback='Cota esgotada. O Dragon mudou para '+alias+' e abriu uma conversa na mesma pasta.'
      add(next,'notice',feedback)
      await remember(next)
      return next
    }catch(e){next.client.close();throw e}
  }
  async function execute(first,text){
    let a=first
    const seen=new Set([account])
    const wanted=first.controls.map(c=>({id:c.id,value:c.value}))
    const model=wanted.find(c=>c.id==='model'||c.id==='$model')?.value
    try{
      while(active===a&&!a.cancelled&&!closing){
        a.progress=false
        add(a,'user',text)
        try{
          chat?.bridge?.enable()
          const r=await workflow.run(a,text,msg=>add(a,'notice',msg),chat?.blocks,chat?.strategy)
          if(r.stopReason==='cancelled')add(a,'notice','Tarefa interrompida.')
          else if(r.stopReason!=='end_turn')add(a,'notice','A tarefa terminou com uma limitação do agente.')
          return
        }catch(e){
          chat?.bridge?.disable()
          if(!['quota','capacity'].includes(e.message)||a.cancelled||closing||active!==a)throw e
          if(e.message==='capacity'&&!emptyFor(await profiles.quota(profiles.current),model))throw e
          if((profiles.shared&&!profiles.isolated)||!profiles.auto||profiles.current.paused||!model)throw Error('quota')
          const replay=!a.progress
          const choices=profiles.next().filter(p=>!seen.has(p.owner))
          if(!choices.length)throw Error('quota')
          add(a,'notice','Cota esgotada. Conferindo as outras contas para o mesmo modelo…')
          let next
          for(const p of choices){
            if(a.cancelled||active!==a||closing)return
            seen.add(p.owner)
            try{next=await candidate(a,p,wanted,model)}catch{}
            if(next)break
          }
          if(!next)throw Error('quota')
          a=next
          if(!replay){
            add(a,'notice','A tarefa anterior já tinha atividade. Confira o andamento na outra conta antes de continuar. Nenhuma ação foi repetida.')
            return
          }
          add(a,'notice','Reenviei apenas o pedido atual. O histórico anterior ficou na outra conta.')
        }
      }
    }catch(e){if(chat)throw e
      if(active===a)add(a,'notice',a.cancelled?'Tarefa interrompida.':errors[e.message]??errors.request)}
    finally{chat?.bridge?.disable();if(active===a){a.running=false;idle(a);bump()}}
  }
  function snapshot(rev){
    if(rev===revision)return {unchanged:true}
    const a=active
    return {...profiles.view(),verify:canVerify(),feedback,rev:revision,alias,login,listing,workspaces,history:history.map(x=>({key:hash(x.id),at:x.at,path:x.path})),
      active:a?{id:a.id,path:a.path,loading:a.loading,offline:!!a.offline,running:a.running,controls:workflow.controls(a),rows:a.rows,
        approvals:[...a.client.approvals.values()].map(r=>r.view)}:null}
  }
  async function handle(b){
    if(!b||typeof b.action!=='string'||closing)throw Error('invalid')
    if(b.action==='state'&&checked)return snapshot(b.rev)
    if(lock)throw Error('busy')
    lock=true
    try{
      if(login){if(b.action==='refresh')return snapshot();throw Error('busy')}
      if(b.action==='refresh'||(!checked&&b.action==='state')){
        if(!active?.running){if(!canVerify())feedback='';await refresh()}
        return snapshot()
      }
      if(['verify','bind','add','choose','auto','forget','quota','login','include'].includes(b.action))return await manage(b)
      if(!account)throw Error('auth')
      if(b.action==='new'){
        const before=account
        await refresh()
        if(account!==before)throw Error('identity')
        if(!account)throw Error('auth')
        await start(b);bump();return snapshot()
      }
      const a=active
      if(!a||a.id!==b.id)throw Error('invalid')
      if(b.action==='close'&&!a.running){drop();return snapshot()}
      if(a.offline)throw Error('offline')
      if(b.action==='answer'){
        if(!a.client.answer(b.key,b.allow===true))throw Error('expired')
      }else if(b.action==='cancel'){
        if(a.running){
          a.cancelled=true; a.client.stop()
          const attempt=serial
          const cancel=setTimeout(()=>{if(active===a&&a.running&&serial===attempt)a.client.close()},10000)
          cancel.unref()
        }
      }else if(b.action==='send'&&a.requests.has(b.requestId))return snapshot()
      else if(a.running)throw Error('busy')
      else if(b.action==='set'){
        await workflow.set(a,b.config,b.value)
        idle(a)
      }else if(b.action==='send'){
        if(typeof b.text!=='string'||!b.text.trim()||b.text.length>24000||!/^[a-f0-9-]{36}$/.test(b.requestId))throw Error('invalid')
        if((await profiles.who(profiles.current)).owner!==account)throw Error('identity')
        a.requests.add(b.requestId)
        if(a.requests.size>500)a.requests.delete(a.requests.values().next().value)
        clearTimeout(timer)
        serial++
        a.running=true;a.cancelled=false
        void execute(a,b.text.trim())
      }else throw Error('invalid')
      bump()
      return snapshot()
    }finally{lock=false}
  }
  async function sendChat(model,effort){
    const check=()=>{chat.signal?.throwIfAborted();if(closing)throw Error('offline')}
    await profiles.load()
    check()
    const p=profiles.current
    // Only start an empty session in parallel with login verification. No history,
    // prompt, project files or MCP endpoint can cross the identity check.
    let prepared
    if(chat.strategy==='social'&&chat.fresh&&!chat.bridge&&!chat.child&&!chat.blocks?.length&&
      Client===Acp&&p.linux&&p.owner&&profiles.isolated&&isAbsolute(chat.cwd)){
      const path=resolve(chat.cwd)
      const empty=async()=>{
        if((await readHistory(p)).length||closing)return
        return open(path,p,undefined,{greeting:true})
      }
      const [,blank]=await Promise.all([refresh(),empty().catch(()=>undefined)])
      if(blank&&account===p.owner&&profiles.current===p)prepared=blank
      else blank?.client.close()
    }else{
      const init=Client===Acp&&p.linux&&p.owner&&profiles.isolated?initialize(p).catch(()=>{}):undefined
      await Promise.all([refresh(),init,chat.pack?.()])
    }
    check()
    if(!account)throw Error('auth')
    const workspace=workspaces.find(w=>w.path===resolve(chat.cwd))
    if(!workspace)throw Error('workspace')
    const previous=history.find(h=>h.path===workspace.path)
    await start({key:workspace.key,resume:previous&&hash(previous.id)},prepared)
    check()
    const a=active
    const set=async(id,value)=>{
      const row=()=>a.controls.find(c=>c.id===id)
      if(!row()?.values.some(o=>o.value===value))throw Error('option')
      if(row().value!==value)await workflow.set(a,id,value)
      check()
      if(row()?.value!==value)throw Error('option')
    }
    const wire=model.variants[effort]??model.id
    if(a.controls.some(c=>c.id==='$model'))await set('$model',wire)
    else{
      const split=a.controls.find(c=>c.id==='model')?.values.some(o=>o.value===model.base)
      await set('model',split?model.base:wire)
      if(split&&effort){
        const control=a.controls.find(c=>/^(thought_level|reasoning_effort|effort)$/.test(c.id))
        if(!control)throw Error('option')
        await set(control.id,effort)
      }
    }
    if(model.orchestrate&&chat.strategy==='plan')await workflow.set(a,'mode',workflow.dragonMode)
    check()
    clearTimeout(timer)
    serial++
    a.running=true
    await execute(a,chat.input(!!previous))
  }
  return {handle,sendChat,dispose(){
    closing=true
    if(chat&&active?.running&&!active.offline)try{active.cancelled=true;active.client.stop()}catch{}
    lifetime.abort();standby?.client.close();preparing?.client.close();drop()
  }}
}
export function apply(ctx){
  const service=installChat(ctx,process.env.DSH_HOME,createService,errors)
  const local=new Profiles(process.env.DSH_HOME)
  if(local.isolated&&process.env.DRAGON_LINUX_KEEP_READY!=='0'){
    ctx.effect(()=>{
      const controller=new AbortController()
      const running=keepLinuxReady(controller.signal)
      return async()=>{controller.abort();await running}
    },'Dragon Linux')
  }
  let warmedAt=0
  async function warmSelected(){
    const profiles=new Profiles(process.env.DSH_HOME)
    await profiles.load()
    if(profiles.current.linux&&profiles.current.owner)await warmLinux()
  }
  ctx.effect(()=>()=>service.dispose(),'Antigravity ACP')
  ctx.connection.fetch.register({
    path:'/api/dragon/antigravity',methods:['POST'],requestBody:'buffered',
    async fetch(request){
      const json=data=>Response.json(data,{headers:{'cache-control':'no-store'}})
      try{
        if(request.headers.get('content-type')!=='application/json')throw Error('invalid')
        const body=await request.text()
        if(body.length>64000)throw Error('invalid')
        const command=JSON.parse(body)
        if(command?.action==='warm'){
          if(Date.now()-warmedAt>30000){
            warmedAt=Date.now()
            void warmSelected().catch(()=>{warmedAt=0})
          }
          return json({data:{}})
        }
        return json({data:await service.handle(command)})
      }catch(e){return json({error:errors[e.message]??errors.request})}
    }
  })
}