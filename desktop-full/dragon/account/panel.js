const $=id=>document.getElementById(id)
let create=false,busy=false,activePair=false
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
 $('form').hidden=!!s.name;$('signed').hidden=!s.name
 $('who').textContent='@'+(s.name||'')
 $('message').textContent=s.message
 $('choice').hidden=$('enable').hidden=!!s.sync
 $('pause').hidden=$('sync').hidden=!s.sync
 $('badge').textContent=!s.online?'Tailscale ou servidor indisponível':s.full?'Acesso completo ativo':s.paired?'Aparelho pareado · modo leve':'Pronto para conectar'
 $('pair').hidden=!!s.seconds||!s.online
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
 busy=true
 if(cmd!=='status')$('error').textContent=''
 try{
  const s=await window.account.call(cmd,args)
  show(s)
  if(s.name||cmd==='logout'){$('form').reset();$('all').checked=false}
  if(cmd==='logout'&&create)toggle()
  if(cmd==='copy'&&!s.error)$('copy').textContent='Código copiado'
  if(cmd==='pair')$('copy').textContent='Copiar código'
 }catch{$('error').textContent='Não foi possível acessar a conta.'}
 finally{busy=false}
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
for(const id of ['pause','enable','sync','logout','pair','copy','cancel','grant','limit','revoke'])$(id).onclick=()=>call(id,{all:$('all').checked})
call('status')
setInterval(()=>{if(!document.hidden&&(activePair||$('form').hidden))call('status')},1500)
