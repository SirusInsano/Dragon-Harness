const $=id=>document.getElementById(id)
let create=false,busy=false,activePair=false,sessionName,epoch=0
function tab(pair){
 activePair=pair
 $('userView').hidden=pair
 $('pairView').hidden=!pair
 $('device').classList.toggle('selected',pair)
 $('user').classList.toggle('selected',!pair)
 $('error').textContent=''
}
$('device').onclick=()=>tab(true)
$('user').onclick=()=>tab(false)
tab(window.account.pair)
function show(s){
 if(sessionName!==s.name){
  sessionName=s.name
  $('form').reset();$('vaultForm').reset();setMode();$('vault').open=false
  $('all').checked=false
 }
 if(s.sync)$('all').checked=false
 $('form').hidden=!!s.name;$('signed').hidden=!s.name
 $('who').textContent='@'+(s.name||'')
 $('message').textContent=s.message
 $('vaultStatus').textContent=({send:'Origem',receive:'Recebendo'})[s.vaultMode]||'Opcional'
 $('vaultControls').hidden=!s.vaultMode
 $('vaultForm').hidden=!!s.vaultMode||!('vaultMode' in s)
 $('vaultNotice').textContent=s.vaultNote||('vaultMode' in s?'':'Saia pelo menu Aplicativo e reabra o Dragon para habilitar o cofre.')
 $('choice').hidden=$('enable').hidden=!!s.sync
 $('pause').hidden=$('sync').hidden=!s.sync
 $('remote').textContent=s.remote?'Desativar 4G/5G':'Ativar 4G/5G pela Cloudflare'
 $('remote').hidden=!!s.seconds
 $('network').textContent=s.remote&&!s.wan?(s.problem||'Conectando à Cloudflare…'):!s.remote&&s.wan?'Desligando o túnel…':!s.online?'Aguardando a rede do PC…':s.wan?(s.lan?'Wi-Fi e 4G/5G':'4G/5G')+(s.paired?(s.discovery?' · Reconexão automática disponível no Android 1.5.':' · Preparando a reconexão automática…'):' · Leia o QR uma vez no Android 1.5.'):'Só Wi-Fi de casa · '+(s.problem||'Leia o QR na mesma rede do PC.')
 $('badge').textContent=!s.online?'Servidor indisponível':s.full?'Acesso completo ativo':s.paired?'Aparelho pareado · modo leve':'Pronto para conectar'
 $('pair').hidden=!!s.seconds||!s.online||s.remote!==s.wan
 $('qr').hidden=$('copy').hidden=$('cancel').hidden=!s.seconds
 if(s.qr)$('qr').src=s.qr
 $('duration').textContent=s.seconds?'Expira em '+Math.floor(s.seconds/60)+':'+String(s.seconds%60).padStart(2,'0'):''
 $('grant').hidden=!s.paired||s.full||!!s.seconds
 $('limit').hidden=!s.full
 $('revoke').hidden=!s.paired
 if(s.error)$('error').textContent=s.error
}
async function call(cmd,args){
 if(busy)return
 const poll=cmd==='status',id=++epoch
 if(!poll)busy=true
 if(cmd!=='status')$('error').textContent=''
 try{
  const s=await window.account.call(cmd,args)
  if(id!==epoch)return
  show(s)
  if(cmd==='logout'&&create)toggle()
  if(cmd==='copy'&&!s.error)$('copy').textContent='Código copiado'
  if(cmd==='pair')$('copy').textContent='Copiar código'
 }catch{if(id===epoch)$('error').textContent='Não foi possível acessar a conta.'}
 finally{if(!poll)busy=false}
}
function toggle(){
 create=!create
 $('again').hidden=$('rules').hidden=!create
 $('title').textContent=create?'Crie sua conta':'Entre na sua conta'
 $('enter').textContent=create?'Criar conta':'Entrar'
 $('signup').textContent=create?'Já tenho uma conta':'Criar conta'
 $('pass').autocomplete=create?'new-password':'current-password'
 $('error').textContent=''
}
$('signup').onclick=toggle
$('form').onsubmit=e=>{
 e.preventDefault()
 if(create&&$('pass').value!==$('repeat').value){$('error').textContent='As senhas não coincidem.';return}
 call(create?'signup':'signin',{name:$('username').value,password:$('pass').value})
}
for(const id of ['remote','pause','enable','sync','logout','pair','copy','cancel','grant','limit','revoke'])$(id).onclick=()=>call(id,{all:$('all').checked})
call('status')
setInterval(()=>{if(!document.hidden&&(activePair||$('form').hidden))call('status')},1500)
function setMode(){
 const mode=$('vaultMode').value
 $('confirmPhrase').hidden=mode!=='create'
 $('againPhrase').required=mode==='create'
 $('vaultSubmit').textContent={create:'Criar cofre',receive:'Receber modelos',send:'Substituir cofre',delete:'Apagar cofre'}[mode]
}
$('vaultMode').onchange=setMode
$('vaultForm').onsubmit=async e=>{
 e.preventDefault()
 if(busy)return
 const mode=$('vaultMode').value,pass=$('phrase').value
 if(mode==='create'&&pass!==$('againPhrase').value){$('error').textContent='As senhas do cofre não coincidem.';return}
 $('phrase').value=$('againPhrase').value=''
 $('vaultSubmit').disabled=true
 $('vaultNotice').textContent='Acessando o cofre…'
 try{await call('vault',{mode,pass})}finally{$('vaultSubmit').disabled=false}
}
$('vaultNow').onclick=()=>call('vault',{mode:'auto'})
$('vaultStop').onclick=()=>call('vault',{mode:'stop'})
