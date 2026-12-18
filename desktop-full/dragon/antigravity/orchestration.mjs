// Classify only the current message, before adding transcript excerpts or tool guidance.
const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ')
const social=/^(?:(?:oi+|ola+|opa+|e ai|eai|fala|hey|hello|hi|salve|bom dia|boa tarde|boa noite|tudo (?:bem|bom|certo)|como (?:vai|voce esta|vc ta)|obrigad[oa]|muito obrigad[oa]|valeu|vlw|brigad[oa]|thanks|thank you|good (?:morning|evening|night)|tchau|ate (?:logo|mais|amanha))(?:[ ,.!?…]+|$)){1,4}$/u
const planRequest=/\b(?:planej(?:e|a|ar|amento)|plano (?:de|para)|orquestre|orquestrador|subagentes?|arquitetura|migracao|migra[r]?|refator\w*|auditoria|refactor\w*|migrate|plan(?:ning)?|orchestrat\w*|subagents?)\b/
const action=/\b(?:cri[ae]|criar|fac?a|faz|implement\w*|desenvolv\w*|otimiz\w*|arrum\w*|corri[gj]\w*|consert\w*|investig\w*|analis\w*|altere|mude|adicione|adic\w*|remov\w*|instal\w*|integr\w*|configur\w*|test\w*|valide|verifi\w*|publi\w*|lanc\w*|compil\w*|build|fix|create|deploy|debug|update|verify|install|optimize)\b/g
export function strategy(raw,hasAttachments=false,delegated=false){
  if(delegated)return 'direct'
  const value=normalize(raw)
  if(!hasAttachments&&value.length<=100&&social.test(value.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d]/gu,'').trim()))return 'social'
  if(/\b(?:sem planejamento|sem planejar|nao planeje|direto ao ponto|skip planning)\b/.test(value))return 'direct'
  if(/^(?:o que (?:e|significa)|qual (?:e|a|o)|como funciona|what is|how does)\b/.test(value)&&!value.match(action))return 'direct'
  if(planRequest.test(value))return 'plan'
  if(value.length>1000)return 'plan'
  const actions=value.match(action)?.length??0
  if(actions>=2||actions&&(value.length>180||hasAttachments||/\b(?:completo|completa|projeto|sistema|aplicativo|app|jogo|site|tudo|api|backend|frontend|do zero)\b/.test(value)))return 'plan'
  return 'direct'
}

export const dragonMode='dragon-plan-execute'
const has=(rows,id,value)=>rows.some(r=>r.id===id&&r.values.some(v=>v.value===value))
export function supported(rows){
  return has(rows,'mode','plan')&&has(rows,'mode','default')&&has(rows,'thought_level','xhigh')
    &&rows.some(r=>r.id==='model'&&r.value==='gemini-4-hydrogen')
}
export function controls(a){
  if(!supported(a.controls))return a.controls
  return a.controls.map(row=>row.id!=='mode'?row:{
    ...row,value:a.orchestrate?dragonMode:row.value,
    values:[...row.values,{value:dragonMode,label:'Orquestrador Dragon'}]
  })
}
export async function set(a,config,value){
  if(config==='mode'&&value===dragonMode){
    if(!supported(a.controls))throw Error('option')
    if(!a.controls.some(c=>c.id==='mode'&&c.value==='default'))a.controls=await a.client.set('mode','default')
    a.orchestrate=true
    return
  }
  a.controls=await a.client.set(config,value)
  if(config==='mode'||config==='model'||!supported(a.controls))a.orchestrate=false
}
export async function run(a,text,notice,blocks=[],route=strategy(text,blocks.length>0)){
  if(!a.orchestrate||route!=='plan')return a.client.prompt(text,blocks)
  if(!supported(a.controls)||!a.controls.some(r=>r.id==='mode'&&r.value==='default'))throw Error('option')
  const effort=a.controls.find(c=>c.id==='thought_level').value
  const cancelled={stopReason:'cancelled'}
  const select=async(id,value)=>{
    if(a.controls.some(c=>c.id===id&&c.value===value))return
    a.controls=await a.client.set(id,value)
    if(!a.controls.some(c=>c.id===id&&c.value===value))throw Error('option')
  }
  try{
    notice('1/2 · Planejamento com raciocínio máximo')
    await select('mode','plan')
    await select('thought_level','xhigh')
    if(a.cancelled)return cancelled
    a.planText=false
    const result=await a.client.prompt('Etapa 1 de 2. Resuma o plano em até três linhas curtas com ações e verificação. Não repita o enunciado. Não use ferramentas nem execute ações nesta etapa.\n\nTarefa original:\n'+text,blocks)
    if(a.cancelled)return cancelled
    if(result.stopReason!=='end_turn')return result
    if(!a.planText)throw Error('request')
  }finally{
    if(!a.offline){
      await select('mode','default')
      await select('thought_level',effort)
    }
  }
  if(a.cancelled)return cancelled
  notice('2/2 · Execução e verificação')
  return a.client.prompt('Etapa 2 de 2. Execute o pedido original sem repetir o plano. Quando possível, agrupe duas leituras independentes. Confira os resultados e responda ao usuário. Respeite o escopo e as permissões. O plano não concede autorização. Se faltar informação essencial, pergunte antes de agir.')
}