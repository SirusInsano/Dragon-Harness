'use strict'
const $=id=>document.getElementById(id)
const {url,key,anon}=window.cloud
const nativeApp=window.device
let signup=false,auth,provider,refreshing,selected,items=[],index=[],busy=false,review,epoch=0
const chatPath='/rest/v1/dragon_chats?select=id,title,revision,updated_at&order=updated_at.desc,id&limit=1000'
const rpc='/rest/v1/rpc/dragon_append'
const uuid=()=>crypto.randomUUID()
function node(tag,text,cls){
 const el=document.createElement(tag)
 el.textContent=text
 if(cls)el.className=cls
 return el
}
function message(error){
 const reasons={invalid:'Confira seu usuário e a senha de pelo menos 12 caracteres.',unavailable_name:'Esse usuário não está disponível.',wait:'Muitas tentativas. Tente de novo em 15 minutos.',invalid_credentials:'Usuário ou senha incorretos.',reload_chat:'A conversa mudou em outro dispositivo. Atualize o histórico antes de enviar.',chat_limit:'Limite de conversas atingido.',message_limit:'A conversa atingiu o limite de mensagens.',invalid_request:'O texto excede o tamanho aceito.',unavailable:'Serviço temporariamente indisponível.',expired:'Sessão expirada. Entre de novo.',over_request_rate_limit:'Aguarde um momento antes de tentar novamente.'}
 return reasons[error?.message]||error?.safe||'Não foi possível conectar à nuvem. Verifique a conexão e tente novamente.'
}
function warn(s){const e=Error();e.safe=s;return e}
async function request(path,body,token){
 const headers={'Content-Type':'application/json',apikey:key}
 if(token)headers.Authorization='Bearer '+token
 const r=await fetch(url+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)})
 const result=await r.json().catch(()=>null)
 if(!r.ok)throw Error(result?.message==='reload_chat'?'reload_chat':result?.error_code||result?.code||result?.message||'unavailable')
 return result
}
function persist(){
 return nativeApp.save($('remember').checked&&auth?{refresh:auth.refresh_token,account:auth.user.id,provider}:null)
}
async function renew(token,user){
 const session=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:token})
 if(session.user.id!==user)throw Error('expired')
 return session
}
async function api(path,body){
 if(!auth)throw Error('expired')
 if(auth.expires_at*1000<Date.now()+90000){
  const current=auth
  refreshing??=renew(current.refresh_token,current.user.id).then(async session=>{
   if(auth!==current)throw Error('expired')
   auth=session;await persist()
  }).finally(()=>{refreshing=null})
  await refreshing
 }
 return request(path,body,auth.access_token)
}
function userLabel(){return auth.user.email.split('@')[0]}
function nav(open){document.querySelector('aside').classList.toggle('visible',open)}
function drawList(){
 $('chats').replaceChildren()
 if(!index.length)$('chats').append(node('p','Suas conversas vão aparecer aqui.'))
 for(const chat of index){
  const b=node('button',chat.title,selected?.id===chat.id?'active':'')
  b.title=chat.title
  b.onclick=()=>run(()=>openChat(chat))
  $('chats').append(b)
 }
}
function render(){
 $('title').textContent=selected?.title||'Nova conversa'
 $('model').textContent=provider?.model||'Configurar modelo'
 const root=$('messages')
 root.replaceChildren()
 if(!items.length){
  const welcome=node('div','');welcome.id='welcome'
  const img=node('img','');img.src='dragon.svg';img.alt=''
  welcome.append(img,node('h1','O que vamos criar?'),node('p','Suas conversas acompanham a sua conta.'))
  root.append(welcome)
 }
 for(const entry of items){
  const div=node('div','','bubble '+entry.role)
  if(entry.role==='assistant')div.append(node('b','Dragon Harness'))
  div.append(node('span',entry.body));root.append(div)
 }
 root.scrollTop=root.scrollHeight
 drawList()
}
function reset(){
 selected=null;items=[];$('prompt').value='';$('notice').textContent=''
 nav(false);render();$('prompt').focus()
}
async function run(action){
 if(busy)return
 busy=true;epoch++
 $('notice').textContent='';$('error').textContent=''
 $('state').textContent='Sincronizando…'
 for(const id of ['logout','new','send','import','settings','model','sync','upload','enter','switch'])$(id).disabled=true
 try{await action()}
 catch(e){$(auth?'notice':'error').textContent=message(e)}
 finally{
  busy=false
  for(const id of ['logout','new','send','import','settings','model','sync','upload','enter','switch'])$(id).disabled=false
  $('state').textContent='Nuvem'
 }
}
async function loadList(){
 const data=await api(chatPath)
 index=data;drawList()
}
async function openChat(chat,keepDraft=false){
 let rows=[]
 while(rows.length<chat.revision){
  const part=await api('/rest/v1/dragon_messages?select=role,body,seq&chat_id=eq.'+encodeURIComponent(chat.id)+'&seq=gt.'+rows.length+'&seq=lte.'+chat.revision+'&order=seq.asc&limit=200')
  if(!part.length)throw Error('reload_chat')
  rows.push(...part)
 }
 selected=chat;items=rows
 if(!keepDraft)$('prompt').value=''
 nav(false);render()
}
async function sync(){
 await loadList()
 const chat=index.find(x=>x.id===selected?.id)
 if(chat&&chat.revision!==selected.revision)await openChat(chat,true)
}
async function enter(session){
 auth=session
 if(!await persist())$('notice').textContent='A sessão ficará apenas na memória deste aparelho.'
 $('gate').hidden=true;$('home').hidden=false
 $('password').value=$('confirm').value=''
 $('account').textContent='@'+userLabel()
 reset();await loadList()
 if(index.length)await openChat(index[0])
}
$('switch').onclick=()=>{
 signup=!signup
 $('error').textContent=''
 $('repeat').hidden=!signup
 $('confirm').required=signup
 $('password').autocomplete=signup?'new-password':'current-password'
 $('gtitle').textContent=signup?'Crie sua conta':'Entre na sua conta'
 $('intro').textContent=signup?'Um login para seus chats no Windows e no Mac.':'Continue suas conversas mesmo com o PC principal desligado.'
 $('enter').textContent=signup?'Criar conta':'Entrar'
 $('switch').textContent=signup?'Já tenho uma conta':'Criar conta'
}
$('auth').onsubmit=e=>{
 e.preventDefault()
 run(async()=>{
  const name=$('name').value.trim().toLowerCase(),password=$('password').value
  if(!/^[a-z][a-z0-9_]{3,30}$/.test(name))throw Error('invalid')
  if(signup){
   if(password!==$('confirm').value)throw warn('As senhas não coincidem.')
   if(password.length<12||new TextEncoder().encode(password).length>72)throw Error('invalid')
   await request('/functions/v1/dragon-register',{name,password},anon)
  }
  await enter(await request('/auth/v1/token?grant_type=password',{email:name+'@accounts.dragon.invalid',password}))
 })
}
$('logout').onclick=()=>run(async()=>{
 const old=auth;auth=null;provider=null;review=null;index=[]
 $('preview').textContent='';$('choices').replaceChildren()
 $('prefs').reset();$('auth').reset();reset()
 $('account').textContent=''
 $('gate').hidden=false;$('home').hidden=true
 if(signup)$('switch').onclick()
 await nativeApp.save(null)
 await request('/auth/v1/logout?scope=local',{},old.access_token).catch(()=>{})
})
$('sync').onclick=()=>run(sync)
$('new').onclick=reset
document.querySelector('header').onclick=()=>nav(true)
$('thread').addEventListener('click',e=>{if(!e.target.closest('header'))nav(false)})
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close())
const presets=[['https://api.subq.ai/v1','subq-savant-1.4'],['https://api.deepseek.com/v1','deepseek-v4-flash'],['https://api.openai.com/v1','gpt-4.1-mini'],['','']]
$('pick').onchange=()=>{
 const [base,id]=presets[$('pick').selectedIndex]
 $('base').value=base;$('modelid').value=id;$('apikey').value=''
}
$('settings').onclick=$('model').onclick=()=>{
 nav(false)
 $('pick').selectedIndex=provider?.preset??0;$('pick').onchange()
 if(provider){$('base').value=provider.base;$('modelid').value=provider.model;$('apikey').value=provider.key}
 $('provider').showModal()
}
$('base').oninput=()=>{$('apikey').value=''}
$('prefs').onsubmit=e=>{
 e.preventDefault()
 const base=$('base').value.trim(),model=$('modelid').value.trim(),apiKey=$('apikey').value.trim()
 if(!base.startsWith('https://')||!model||!apiKey)return
 provider={preset:$('pick').selectedIndex,base,model,key:apiKey}
 $('provider').close();$('apikey').value='';$('model').textContent=model
 run(async()=>{if(!await persist())throw warn('Chave em uso só nesta sessão.')})
}

async function append(chat,rows){
 const rev=await api(rpc,{p_chat:chat.id,p_title:chat.title,p_revision:chat.revision,p_items:rows})
 if(rev!==chat.revision+rows.length)throw Error('reload_chat')
 chat.revision=rev
}
function updateChat(chat,row){
 selected=chat
 items.push(row)
 index=[chat,...index.filter(c=>c.id!==chat.id)]
 render()
}
$('prompt').onkeydown=e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}
}
$('composer').onsubmit=e=>{
 e.preventDefault()
 if(!provider){$('settings').onclick();return}
 const text=$('prompt').value.trim()
 if(!text||busy)return
 run(async()=>{
  const chat=selected||{id:uuid(),title:text.replace(/\s+/g,' ').slice(0,90),revision:0}
  const question={id:uuid(),role:'user',body:text}
  await append(chat,[question])
  $('prompt').value=''
  updateChat(chat,question)
  $('state').textContent='Respondendo…'
  const reply=await nativeApp.complete({...provider,messages:items.map(({role,body})=>({role,content:body}))})
  if(reply.error)throw warn(reply.error)
  const answer={id:uuid(),role:'assistant',body:reply.text}
  try{await append(chat,[answer]);updateChat(chat,answer)}
  catch{
   $('messages').append(node('div','Resposta não sincronizada. Copie antes de atualizar.\n'+reply.text,'bubble'))
   $('messages').scrollTop=$('messages').scrollHeight
   throw warn('Não foi possível salvar a resposta. Confira sua conexão e o histórico em outro dispositivo.')
  }
 })
}
$('import').hidden=nativeApp.platform!=='win32'
$('import').onclick=()=>run(async()=>{
 $('choices').replaceChildren(node('p','Lendo as conversas locais…'))
 $('local').showModal()
 const rows=await nativeApp.list()
 $('choices').replaceChildren()
 if(!rows.length)$('choices').append(node('p','Não encontrei conversas do Dragon neste PC. Importe no computador onde você já usa o aplicativo.'))
 for(const r of rows){
  const b=node('button',r.title+' · '+r.count)
  b.onclick=()=>run(async()=>{
   const data=await nativeApp.preview(r.id)
   review={...data,id:r.id}
   $('rtitle').textContent=data.title
   $('warning').textContent='O texto abaixo será salvo na nuvem de @'+userLabel()+'. Confira se há informações privadas, senhas ou chaves.'
   $('preview').textContent=data.items.map(m=>(m.role==='user'?'Você':'Dragon')+'\n'+m.body).join('\n\n')
   $('local').close();$('review').showModal()
  })
  $('choices').append(b)
 }
})
$('review').onclose=()=>{$('preview').textContent='';review=null}
async function stableId(s){
 const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
 const str=Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,'0')).join('')
 return [str.slice(0,8),str.slice(8,12),'5'+str.slice(13,16),'8'+str.slice(17,20),str.slice(20,32)].join('-')
}
$('upload').onclick=()=>run(async()=>{
 const data=review;$('review').close()
 const id=await stableId(auth.user.id+data.id)
 const chat={id,title:data.title,revision:0}
 const groups=[]
 let group=[],size=0
 for(const {seq,role,body} of data.items){
  const n=new TextEncoder().encode(JSON.stringify(body)).length
  if(n>524288)throw warn('Há uma mensagem grande demais para importar. Nenhuma mensagem foi enviada.')
  if(size+n>1500000||group.length===300){groups.push(group);group=[];size=0}
  group.push({role,body,id:await stableId(id+'-'+seq)});size+=n
 }
 if(group.length)groups.push(group)
 for(const batch of groups)await append(chat,batch)
 await loadList()
 await openChat(index.find(c=>c.id===id)??chat)
 $('notice').textContent='Conversa importada. As próximas mensagens ficarão nesta cópia na nuvem.'
})
let last=Date.now()
function refresh(){
 if(!auth||busy||document.hidden||document.querySelector('dialog[open]')||Date.now()-last<4000)return
 last=Date.now()
 const version=epoch
 api(chatPath).then(async data=>{
   if(busy||version!==epoch||!auth)return
   index=data;drawList()
   const next=data.find(c=>c.id===selected?.id)
   if(next&&selected.revision!==next.revision)await run(()=>openChat(next,true))
   $('state').textContent='Nuvem'
 }).catch(()=>{if(version===epoch)$('state').textContent='Sem conexão'})
}
window.addEventListener('focus',refresh)
setInterval(()=>{if(document.hasFocus())refresh()},30000)
run(async()=>{
 const saved=await nativeApp.read()
 if(!saved)return
 $('remember').checked=true
 const session=await renew(saved.refresh,saved.account)
 provider=saved.provider
 await enter(session)
})

if(nativeApp.pc){
 const dialog=$('pcPanel')
 function state(value){
  if(value.paired!==undefined)$('openPc').hidden=$('forgetPc').hidden=!value.paired
  $('pcStatus').textContent=value.error||value.notice||''
  if(value.active){dialog.close();$('pcBar').hidden=false}
 }
 async function open(){
  state(await nativeApp.pc('status'));$('code').value='';dialog.showModal()
 }
 for(const id of ['pcGate','pcHome']){$(id).hidden=false;$(id).onclick=open}
 $('pairPc').onclick=async()=>{const code=$('code').value;$('code').value='';state(await nativeApp.pc('pair',code))}
 $('openPc').onclick=async()=>{ $('pcStatus').textContent='Conectando…';state(await nativeApp.pc('open')) }
 $('forgetPc').onclick=async()=>state(await nativeApp.pc('forget'))
 $('backPc').onclick=async()=>{await nativeApp.pc('back');$('pcBar').hidden=true;refresh()}
}
