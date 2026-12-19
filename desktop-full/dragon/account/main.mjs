import {link,tick} from './model-vault.mjs'
import {readFileSync,writeFileSync,renameSync,existsSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes,createHash} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {chooseHistory} from './history-choice.mjs'
import {reconcile} from './sync.mjs'
import {renderSVG} from 'uqr'
import config from './service.mjs'

export function install({app,BrowserWindow,ipcMain,safeStorage,clipboard,dialog}){
 const dir=import.meta.dirname,file=join(dir,'index.html')
 const home=process.env.DSH_HOME
 const folder=join(home,'../mobile-private')
 const local=name=>join(folder,name+'.json')
 const path=join(app.getPath('userData'),'dragon-account.bin')
 const read=(path,fallback)=>{try{return JSON.parse(readFileSync(path,'utf8'))}catch{return fallback}}
 function write(file,data){writeFileSync(file+'.new',data,{mode:0o600});renameSync(file+'.new',file)}
 const load=()=>{try{return JSON.parse(safeStorage.decryptString(readFileSync(path)))}catch{return null}}
 let saved=load(),auth,task,win,timer,ticket,pairCode,version=0
 let message=saved?'Conectando…':'Entre para sincronizar.'
 const ledgerPath=join(app.getPath('userData'),'history-links.json')
 const ledger=read(ledgerPath,existsSync(ledgerPath)?null:{})
 const store=()=>write(ledgerPath,JSON.stringify(ledger))
 function persist(){
  if(!saved){rmSync(path,{force:true});return}
  if(!safeStorage.isEncryptionAvailable())throw Error('storage')
  write(path,safeStorage.encryptString(JSON.stringify(saved)))
 }
 async function host(op,params={}){
  const {secret,port}=read(local('history-endpoint'),{})
  if(!Number.isInteger(port)||!secret)throw Error('startup')
  const res=await fetch('http://127.0.0.1:'+port+'/history',{method:'POST',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify({op,...params}),redirect:'error',signal:AbortSignal.timeout(45000)})
  if(!res.ok)throw Error('startup')
  return res.json()
 }
 async function request(route,data,token){
  const res=await fetch(config.url+route,{method:data?'POST':'GET',headers:{apikey:config.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},redirect:'error',signal:AbortSignal.timeout(30000),body:data?JSON.stringify(data):undefined})
  const result=await res.json().catch(()=>null)
  if(!res.ok)throw Error(res.status===429?'wait':res.status===409?'name':res.status===401||res.status===400?'login':'network')
  return result
 }
 let vaultNote='',vaultTimer,vaultTask,refreshing
 function vaultError(e){
  return ({unlock:'Senha do cofre incorreta ou conteúdo alterado.',exists:'Já existe um cofre. Use Receber ou Atualizar da minha máquina.',empty:'Cofre ausente ou substituído. Reconecte este computador.',phrase:'Escolha uma senha de cofre de 16 a 256 caracteres.',review:'A lista de provedores mudou. Confirme novamente o envio.',conflict:'Há alterações nos dois lados. Revise e reconecte antes de substituir.',endpoint:'Um provedor local aponta para outro endereço ou já usa essa chave. Confira em Modelos.',profile:'Confira os provedores HTTPS e as chaves salvas no Dragon.',size:'As configurações excedem o tamanho permitido.',login:'Entre novamente no Dragon.'})[e.message]||'Cofre indisponível. Verifique a conexão.'
 }
 async function access(session){
  if(!session||saved!==session)throw Error('stopped')
  if(auth?.expires_at*1000>Date.now()+90000)return auth.access_token
  if(refreshing?.session===session)return refreshing.promise
  const promise=(async()=>{
   const a=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh})
   if(saved!==session||a.user.id!==session.uid)throw Error('login')
   auth=a;session.refresh=a.refresh_token;persist()
   return a.access_token
  })()
  refreshing={session,promise}
  try{return await promise}finally{if(refreshing?.promise===promise)refreshing=null}
 }
 function scheduleVault(ms=120000){
  clearTimeout(vaultTimer)
  if(saved?.vault)vaultTimer=setTimeout(()=>void runVault('auto'),ms)
 }
 async function runVault(mode,pass){
  if(!saved)return
  if(vaultTask){if(mode==='auto')return;await vaultTask}
  const session=saved,state=session?.vault
  if(!session||(!state&&mode==='auto'))return
  const check=()=>{if(saved!==session||saved.vault!==state)throw Error('stopped')}
  const cloud=async(p,b)=>{check();const token=await access(session);check();return request(p,b,token)}
  const confirm=async detail=>{
   const sending=mode==='create'||mode==='send'
   const message=mode==='delete'?'Apagar o cofre na nuvem?':sending?'Enviar e manter estes modelos na nuvem?':'Aplicar os modelos deste cofre?'
   const info=mode==='delete'?'As cópias locais ficarão nos computadores.':sending?'Inclui chaves de API salvas no Dragon, modelos e preferências. Mudanças serão enviadas deste computador.':'Substitui valores e chaves correspondentes neste perfil. As próximas atualizações virão do computador de origem.'
   return (await dialog.showMessageBox(win,{title:'Cofre de modelos',message,detail:detail+'\n\n'+info,buttons:['Confirmar','Cancelar'],defaultId:1,cancelId:1,type:'question'})).response===0
  }
  vaultTask=(async()=>{
   try{
    if(mode==='stop'){delete session.vault;persist();vaultNote='Sincronização dos modelos desativada aqui.';return}
    if(!safeStorage.isEncryptionAvailable())throw Error('storage')
    const opts={home,uid:session.uid,state,cloud,check,confirm,mode,pass}
    const next=mode==='auto'?await tick(opts):await link(opts)
    check()
    if(!next){vaultNote='Operação cancelada.';return}
    if(next===state){if(!vaultNote.includes('Reabra'))vaultNote='Atualizado · '+new Date().toLocaleTimeString('pt-BR');return}
    if(next.deleted)delete session.vault
    else session.vault=next
    persist()
    vaultNote=next.deleted?'Cofre removido da nuvem.':next.mode==='send'?'Modelos enviados.':'Configurações recebidas. Reabra o Dragon para aplicar.'
   }catch(e){if(saved===session)vaultNote=vaultError(e)}
  })().finally(()=>{vaultTask=null;scheduleVault()})
  await vaultTask
 }
 scheduleVault(14000)
 function schedule(delay=45000){
  clearTimeout(timer)
  if(saved?.sync)timer=setTimeout(sync,delay)
 }
 async function sync(){
  if(task||!saved?.sync)return task
  const key=version
  function check(){if(version!==key||!saved?.sync)throw Error('stopped')}
  task=(async()=>{
   try{
    message='Sincronizando…'
    if(!ledger)throw Error('storage')
    await access(saved);check()
    const result=await reconcile({uid:saved.uid,ledger,save:store,check,
     host:(...args)=>{check();return host(...args)},cloud:(p,b)=>{check();return request(p,b,auth.access_token)}})
    check()
    message=result.count+' conversas · '+new Date().toLocaleTimeString('pt-BR')+
     (result.delayed?' · aguardando tarefas':'')+(result.failed?' · '+result.failed+' pendentes':'')+(result.conflicts?' · versões diferentes preservadas':'')
   }catch(e){if(key===version)message=e.message==='startup'?'Aguardando o Dragon iniciar…':e.message==='login'?'Sessão expirada. Saia e entre de novo.':e.message==='storage'?'Erro no armazenamento local.':'Sem conexão. Tentarei novamente.'}
  })().finally(()=>{task=null;schedule(message.startsWith('Aguardando')?12000:45000)})
  return task
 }
 schedule(8000)
 function status(){
  const device=read(local('device'),{}),allow=read(local('workspace'),{})
  const bridge=read(local('status'),{})
  const lan=bridge.host&&Object.values(networkInterfaces()).flat().some(x=>x?.address===bridge.host)
  const online=bridge.panel===3&&Date.now()-bridge.heartbeat<30000&&(lan||bridge.wan)&&bridge.pid&&bridge.port===48781
  return {vaultMode:saved?.vault?.mode,vaultNote,name:saved?.name,sync:saved?.sync,message,online:!!online,remote:read(local('network'),{}).remote===true,lan:!!lan,wan:!!bridge.wan,problem:bridge.problem,discovery:!!bridge.discovery,paired:!!device.hash,full:!!device.hash&&device.hash===allow.hash,
   seconds:ticket&&read(local('ticket'),{}).secret===ticket.secret?Math.max(0,Math.ceil((ticket.expires-Date.now())/1000)):0}
 }
 function cancelPair(){
  if(ticket&&read(local('ticket'),{}).secret===ticket.secret)rmSync(local('ticket'),{force:true})
  ticket=pairCode=null
 }
 async function action(cmd,args){
  if(cmd==='vault'&&saved&&['auto','stop','create','receive','send','delete'].includes(args.mode)){await runVault(args.mode,args.pass);return status()}
  if(cmd==='signin'||cmd==='signup'){
   if(saved)throw Error('login')
   const name=args.name.trim().toLowerCase(),password=args.password
   if(!/^[a-z][a-z0-9_]{3,30}$/.test(name)||password.length<12||Buffer.byteLength(password)>72)throw Error('input')
   if(!safeStorage.isEncryptionAvailable())throw Error('storage')
   if(cmd==='signup')await request('/functions/v1/dragon-register',{name,password},config.anon)
   const a=await request('/auth/v1/token?grant_type=password',{email:name+'@accounts.dragon.invalid',password})
   auth=a;saved={name,refresh:a.refresh_token,uid:a.user.id,sync:false};version++
   try{persist()}catch{saved=auth=null;throw Error('storage')}
   message='Escolha como sincronizar este computador.'
  }
  if(cmd==='logout'){
   const old=auth
   saved=auth=null;version++;persist();schedule();scheduleVault();vaultNote=''
   message='Conta desconectada.'
   if(old)void request('/auth/v1/logout?scope=local',{},old.access_token).catch(()=>{})
  }
  if(cmd==='enable'&&saved&&!saved.sync){
   if(!ledger)throw Error('storage')
   const items=await host('list')
   const answer=await dialog.showMessageBox(win,{title:'Dragon Harness',type:'question',buttons:['Ativar','Cancelar'],defaultId:1,cancelId:1,
    message:'Sincronizar com @'+saved.name+'?',detail:(args.all?'Inclui o histórico de texto que já existe neste perfil e as novas conversas.':'Inclui as conversas novas e as vinculadas anteriormente.')+' Os textos podem conter dados privados. Os chats baixados ficam neste perfil local mesmo depois de sair. Use apenas em um PC de confiança.'})
   if(answer.response!==0)return status()
   chooseHistory(ledger,items,args.all===true,createHash('sha256').update(saved.uid).digest('hex'))
   store();version++;saved.sync=true;persist();void sync()
  }
  if(cmd==='pause'&&saved){version++;saved.sync=false;persist();schedule();message='Sincronização pausada.'}
  if(cmd==='sync')void sync()
  if(cmd==='remote'){
   const cfg=read(local('network'),{})
   if(!cfg.remote){
    const choice=await dialog.showMessageBox(win,{type:'question',buttons:['Ativar 4G/5G','Cancelar'],defaultId:1,cancelId:1,
      message:'Ativar o acesso externo pela Cloudflare?',
      detail:'O Dragon abrirá um túnel temporário enquanto o host estiver ligado. A Cloudflare verá os dados de conexão. O conteúdo segue criptografado até o PC. A partir do Android 1.5, o PC responde a consultas de reconexão pelo Supabase com o endereço criptografado. Você pode desligar o túnel aqui.'})
    if(choice.response!==0)return status()
   }
   cancelPair()
   write(local('network'),JSON.stringify({...cfg,remote:!cfg.remote}))
   return status()
  }
  if(cmd==='pair'){
   const route=status()
   if(!route.online||route.remote!==route.wan)throw Error('offline')
   const {pid,host,wan}=read(local('status'),{})
   process.kill(pid,0)
   const pin=createHash('sha256').update(readFileSync(join(folder,'cert.der'))).digest('hex')
   ticket={expires:Date.now()+300000,secret:randomBytes(32).toString('hex')}
   write(local('ticket'),JSON.stringify(ticket))
   pairCode='DH2|'+(host||'-')+','+(wan||'-')+'|'+pin+'|'+ticket.secret
   return {...status(),qr:'data:image/svg+xml;base64,'+Buffer.from(renderSVG(pairCode,{border:4})).toString('base64')}
  }
  if(cmd==='copy'&&status().seconds)clipboard.writeText(pairCode)
  if(cmd==='cancel')cancelPair()
  if(cmd==='grant'||cmd==='revoke'||cmd==='limit'){
   const device=read(local('device'),{})
   if(!device.hash)throw Error('pair')
   if(cmd!=='limit'){
    const answer=await dialog.showMessageBox(win,{type:'question',buttons:['Confirmar','Cancelar'],defaultId:1,cancelId:1,
     message:cmd==='grant'?'Dar acesso aos modelos, conversas, arquivos e ferramentas deste computador ao aparelho pareado?':'Revogar o acesso do aparelho?'})
    if(answer.response!==0)return status()
   }
   if(read(local('device'),{}).hash!==device.hash)throw Error('pair')
   if(cmd==='grant')write(local('workspace'),JSON.stringify(device))
   else rmSync(local('workspace'),{force:true})
   if(cmd==='revoke'){rmSync(local('device'),{force:true});cancelPair()}
  }
  return status()
 }
 let locked=false
 ipcMain.handle('dragon-account:action',async(event,cmd,args={})=>{
  if(!win||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==pathToFileURL(file).href)throw Error('invalid')
  if(cmd==='status')return status()
  if(locked)return status()
  locked=true
  try{return await action(cmd,args)}catch(e){return {...status(),error:({name:'Usuário indisponível.',storage:'Não foi possível proteger a sessão.',input:'Confira o usuário e a senha.',login:'Usuário ou senha incorretos.',wait:'Muitas tentativas. Aguarde 15 minutos.',startup:'Aguarde o Dragon iniciar.',offline:'Aguarde o servidor do Dragon e confira a rede do PC.'})[e.message]||'Não foi possível concluir. Verifique a conexão.'}}
  finally{locked=false}
 })
 function open(parent,tab){
  if(win){win.focus();return}
  win=new BrowserWindow({parent,modal:true,width:540,height:690,minWidth:435,minHeight:520,autoHideMenuBar:true,show:false,title:'Dragon Harness',backgroundColor:'#181a1c',icon:join(app.getAppPath(),'resources/dragon.ico'),
   webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:join(dir,'preload.cjs'),additionalArguments:tab==='pair'?['--pair-tab']:[]}})
  if(process.platform!=='darwin')win.removeMenu();win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault())
  win.once('ready-to-show',()=>win?.show());win.once('closed',()=>{cancelPair();win=null})
  void win.loadFile(file)
 }
 ipcMain.on('dragon-account:open',(e,tab)=>{
  if(e.senderFrame===e.sender.mainFrame&&e.senderFrame.url.startsWith('dsh-app://app/'))open(BrowserWindow.fromWebContents(e.sender),tab)
 })
 if(process.argv.includes('--dragon-account')){
  app.on('browser-window-created',function ready(_,parent){
   if(parent.getParentWindow())return
   const show=()=>{
    if(parent.isDestroyed()||!parent.isVisible()||!parent.webContents.getURL().startsWith('dsh-app://app/'))return
    app.off('browser-window-created',ready)
    parent.off('show',show)
    parent.webContents.off('did-finish-load',show)
    open(parent,'user')
   }
   parent.on('show',show)
   parent.webContents.on('did-finish-load',show)
  })
 }
 return open
}
