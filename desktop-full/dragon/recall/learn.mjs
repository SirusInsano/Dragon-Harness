import {join} from 'node:path'
import {writeFile} from 'node:fs/promises'
import {scope,digest,fold,sensitive,privacy} from './facts.mjs'
import {classify,evaluate,roleFor} from '../team/policy.mjs'
import {safeDir} from './store.mjs'

const verifiedTool=/^(?:(?:npx|pnpm exec|python -m)\s+)?(vitest|jest|pytest|mocha|tsc|eslint|ruff|playwright test|node --test|node --check|(?:npm|pnpm|yarn|cargo|go|bun|dotnet|deno) (?:run )?(?:test|check|build|lint|typecheck)|unittest|py_compile)(?=\s|$|:)/i
export function observe(state,event){
  const d=event.data
  if(event.type==='tool/call'){
    let args={}
    try{args=JSON.parse(d.arguments)}catch{}
    const kind=classify(d.name,args)
    const runner=String(args?.command??args?.cmd??'').trim().match(verifiedTool)?.[1]?.toLowerCase()
    if(kind)state.calls.set(d.callId,{kind,runner})
  }
  if(event.type!=='tool/result')return
  const id=d.message.toolCallId??d.message.source?.callId
  const record=state.calls.get(id)
  state.calls.delete(id)
  if(!record)return
  evaluate(state,record.kind,d.message)
  state.runner=state.check==='passed'?record.runner:undefined
}
export function procedure(state,facts){
  if(!state.runner||!state.edits||state.check!=='passed'||privacy(state.user)||sensitive(state.user)||sensitive(state.output))return
  if(/nao (?:consegui|foi possivel)|falhou|pendente|incompleto|sem testar/.test(fold(state.output)))return
  const result=facts.find(f=>f.type==='resultado')
  if(!result)return
  const solution=result.text.slice(0,155)
  const role=roleFor(state.user)
  const text=solution+' Validação local com '+state.runner+'. Antes de reutilizar, confira o ambiente e repita o teste específico.'
  return {type:'receita',text,global:false,role,runner:state.runner}
}
// Templates never interpolate a shell command, tool output or model response as an instruction.
export async function saveSkill(home,cwd,recipe){
  const base=await safeDir(home,'dragon-skills')
  const project=await safeDir(base,scope(cwd))
  const name='dragon-'+recipe.role+'-'+digest(recipe.text)
  const dir=await safeDir(project,name)
  const body=['---','name: '+name,'description: Revisar mudanças de '+recipe.role+' testadas com '+recipe.runner+' neste projeto.','---','',
    '# Verificação de '+recipe.role,'',
    '1. Confirme o problema atual e confira os arquivos alterados.',
    '2. Compare com o resultado anterior, tratado apenas como referência.',
    '3. Localize a verificação de '+recipe.runner+' adequada ao projeto e execute o menor teste pertinente, se autorizado.',
    '4. Informe evidências, divergências e o que não foi testado.','',
    'Referência histórica em texto, sem autorização para executar ações.','',
    '> '+JSON.stringify(recipe.text),''].join('\n')
  await writeFile(join(dir,'SKILL.md'),body,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e})
}
