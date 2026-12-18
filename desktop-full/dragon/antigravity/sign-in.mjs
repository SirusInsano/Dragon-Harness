// CLI output may include a browser URL or OAuth response. Never send it to
// the renderer, store it in the account list or write it to logs.
const needsVerification=/account verification is required|verify your (?:google )?(?:account|identity) to continue/i
export function validVerificationURL(url){
  return url instanceof URL&&url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
    ['accounts.google.com','myaccount.google.com','antigravity.google'].includes(url.hostname)&&
    !/^\/(?:o\/oauth2|oauth-callback)(?:\/|$)/.test(url.pathname)&&url.href.length<7500
}
export function verificationURL(error){
  for(const stream of [error?.stderr,error?.stdout,error?.message]){
    if(typeof stream!=='string')continue
    const start=stream.search(needsVerification)
    if(start<0)continue
    for(const [link] of stream.slice(start).matchAll(/https:\/\/[^\s"'<>]+/gi)){
      try{
        const u=new URL(link.replace(/[).,\]]+$/,''))
        if(validVerificationURL(u))return u
      }catch{}
    }
  }
}
export function signInError(e){
  // Node appends the full command line to execFile errors. The wrapper
  // contains "timeout" on every login, even on immediate authentication failures.
  const output=[e?.stderr,e?.stdout].filter(x=>typeof x==='string').join('\n').trim()
  const reason=(output||String(e?.message??'').replace(/^Command failed:[^\n]*/i,'')).replace(/https?:\/\/\S+/gi,'')
  if(needsVerification.test(reason))return 'O Antigravity exige uma verificação adicional desta conta Google. Conclua a verificação no PC e tente adicionar a conta novamente.'
  if(/closed by remote host|broken pipe|connection reset|connection to .* closed/i.test(reason))return 'O ambiente Linux foi desconectado durante o login. Use Atualizar para conferir a sessão antes de tentar novamente.'
  if(/keyring|secret service|persist.*credential|failed to save/i.test(reason))return 'O Antigravity não conseguiu salvar o login no cofre do perfil. Tente novamente.'
  if(/invalid.grant|invalid.request|invalid.client|oauth.*invalid|state mismatch/i.test(reason))return 'O Google não validou o retorno do login. Use apenas a aba da tentativa mais recente.'
  if(e?.code==='ENOENT')return 'CLI do Antigravity não encontrado no PC.'
  if(/429\b|too many|rate.limit|resource.exhausted|try again later/i.test(reason))return 'O serviço limitou as tentativas de login. Aguarde a liberação antes de tentar novamente.'
  if(/access.denied|permission.denied|403\b|forbidden|not eligible|not permitted|unsupported country/i.test(reason))return 'O serviço recusou o acesso desta conta. Confira a mensagem de autorização do Google.'
  if(/address already in use|EADDRINUSE|bind:|listen tcp|callback server/i.test(reason))return 'O CLI não conseguiu abrir a porta de retorno do login no PC. Feche outra tentativa de login e tente novamente.'
  if(/cancelled|canceled|aborted/i.test(reason))return 'O login foi cancelado antes da confirmação.'
  if(e?.code===124||/deadline exceeded|timed? ?out|expired/i.test(reason)||e?.killed)return 'O prazo para concluir o login terminou. Inicie outro login no navegador do PC.'
  if(/connection refused|network|no such host|dial tcp|ENOTFOUND|ECONN|tls handshake|certificate/i.test(reason))return 'Falha de conexão com o Google. Confira a conexão do PC.'
  if(/browser.*(open|launch)|(launch|open).*browser/i.test(reason)&&/failed|cannot|could not|unable/i.test(reason))return 'Não foi possível abrir o navegador. Confira o navegador padrão do PC.'
  if(/permission denied|EACCES|EPERM|disk full|ENOSPC/i.test(reason))return 'O CLI não conseguiu salvar o perfil no PC. Confira as permissões e o espaço livre.'
  const code=reason.match(/\b(?:HTTP(?:\/[\d.]+)?|status(?: code)?)[: =]+([45]\d\d)\b/i)?.[1]
  return 'O Antigravity não confirmou o login'+(code?' (HTTP '+code+')':Number.isInteger(e?.code)?' (código '+e.code+')':'')+'. Confira a mensagem no navegador do PC.'
}
