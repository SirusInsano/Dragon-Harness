import {cpus,freemem,totalmem,availableParallelism} from 'node:os'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {fold} from '../recall/facts.mjs'

export const roles={
  pesquisa:'Pesquise em paralelo, cruze fontes e devolva evidências. Não altere arquivos.',
  codigo:'Implemente apenas no escopo delegado. Preserve alterações existentes e informe arquivos e testes.',
  design:'Revise hierarquia, estados, contraste, acessibilidade e adaptação de tela. Edite só a área delegada.',
  revisao:'Faça revisão independente e somente leitura. Priorize regressões concretas e indique arquivo e trecho.',
  testes:'Reproduza o problema e rode verificações locais focadas. Informe falhas, cobertura e limites.',
  desempenho:'Meça antes e depois. Isole o gargalo de CPU, memória, rede ou renderização e quantifique o ganho.',
  midia:'Analise imagem, vídeo ou som com as ferramentas do Dragon. Não gaste créditos sem autorização.',
  arquitetura:'Mapeie contratos, dependências e riscos de integração. Devolva um plano curto sem editar arquivos.'
}
export const coordinator='Para trabalhos complexos com partes independentes, delegue via subagent. Comece o prompt com [pesquisa], [codigo], [design], [revisao], [testes], [desempenho], [midia] ou [arquitetura]. Dê a cada um uma entrega e arquivos exclusivos. Prefira contexto curto. Não delegue trabalho trivial ou dependente. Integre os resultados, confira conflitos e teste antes de concluir. Respeite o limite indicado e as escolhas do usuário.'
export function roleFor(text){
  const t=fold(text)
  const label=t.match(/\[([a-z]+)\]/)?.[1]
  if(Object.hasOwn(roles,label))return label
  for(const [key,re] of Object.entries({
    desempenho:/desempenho|performance|otimiz|memoria ram|fps|benchmark/,
    testes:/\b(?:teste[rs]?|testar|test|qa|validar|validacao)\b/,
    revisao:/revis|review|auditor/,design:/\b(?:design|ui|layout|interface|ux)\b/,
    midia:/video|imagem|audio|foto|animacao/,arquitetura:/arquitet|planej|estrutura/,
    codigo:/implemen|codigo|codar|progra|corrig|bug|script|refator|cri[ae] (?:um|o) (?:jogo|app|site)/,
  }))if(re.test(t))return key
  return 'pesquisa'
}
const GiB=1024**3
let last, sampled
export function sample(){
  const now=Date.now()
  if(sampled&&now-sampled.at<1500)return sampled
  const next=cpus().reduce((a,c)=>[a[0]+c.times.idle,a[1]+Object.values(c.times).reduce((x,y)=>x+y,0)],[0,0])
  const cpu=last&&next[1]>last[1]?Math.round(100*(1-(next[0]-last[0])/(next[1]-last[1]))):null
  last=next
  return sampled={free:Math.round(freemem()/GiB*10)/10,total:Math.round(totalmem()/GiB),cores:availableParallelism(),cpu,at:now}
}
export function capacity({free,cores,cpu},mode){
  const ceiling=mode==='turbo'?8:mode==='eco'?2:4
  const ram=free<2?1:free<3.5?2:free<5?3:free<6?4:8
  const load=cpu>=90?1:cpu>=78?2:cpu>=65?4:8
  return Math.max(1,Math.min(ceiling,ram,load,cores-1))
}
export function catalog(home){
  try{
    const yaml=createRequire(import.meta.url)('../../node_modules/.pnpm/node_modules/yaml')
    const rows=yaml.parse(readFileSync(join(home,'profiles/desktop/cordis.patch.yml'),'utf8'))
    const providers=rows.find(r=>r.id==='llm-pi-ai'&&!r.disabled)?.config?.providers
    return Object.entries(providers??{}).flatMap(([provider,p])=>(p.models??[]).map(m=>({
      provider,model:m.id,vision:m.input?.includes('image')===true,window:m.contextWindow??0,
      ...(provider==='subq'&&m.reasoningEfforts?.max?{reasoningEffort:'max'}:{})
    })))
  }catch{return []}
}
export const same=(a,b)=>a?.provider===b?.provider&&a?.model===b?.model
export function choose(routes,current,text,vision,blocked=new Set()){
  const valid=routes.filter(r=>!blocked.has(r.provider))
  const heavy=vision||text.length>2800||roleFor(text)!=='pesquisa'||/complex|raciocin|analise profunda|repositorio|projeto completo|matematica/.test(fold(text))
  const prefer=heavy?'subq':'milion'
  const candidates=valid.filter(r=>!vision||r.vision)
  const best=candidates.find(r=>r.provider===prefer)??candidates.find(r=>same(r,current))??candidates[0]
  if(!best)return current
  const {provider,model,reasoningEffort}=best
  return {provider,model,...reasoningEffort?{reasoningEffort}:{}}
}
export function classify(name,args={}){
  if(/^(?:edit|write|edit_file|write_file|apply_patch|replace|multi_edit|patch|create_file)$/.test(name))return 'edit'
  if(!/^(?:shell|bash|exec_command|pwsh|powershell|run_command)$/.test(name))return ''
  const cmd=String(args?.command??args?.cmd??'').trim()
  if(/\b(?:set-content|out-file|writefile|write_text|write_bytes|apply_patch|add-content|new-item|sed -i)\b/i.test(cmd))return 'edit'
  if(/^(?:(?:npx|pnpm exec|python -m)\s+)?(?:vitest|jest|pytest|mocha|tsc|eslint|ruff|playwright test|node --test|(?:npm|pnpm|yarn|cargo|go|bun|dotnet|deno) (?:run )?(?:test|check|build|lint|typecheck)|(?:unittest|pytest|py_compile)|node --check)(?:\s|$|:)/i.test(cmd))return 'check'
  return ''
}
export function evaluate(state,kind,message){
  if(!kind)return
  const text=(message.content??[]).filter(x=>x.type==='text').map(x=>x.text).join('\n').slice(-4000)
  const ok=!message.isError&&!/(?:exit (?:code|status)[:= ]+[1-9]|\b(?:fail(?:ed|ure)?|error|erro)s?\b(?!\s*[:=]?\s*0\b)|command not found)/i.test(text.replace(/\b0 (?:failed|errors?|failures?)\b/gi,''))
  if(kind==='edit'&&ok){state.edits++;state.check='pending'}
  if(kind==='check'&&state.edits){
    state.check=!ok?'failed':/\b(?:pass(?:ed)?|success(?:ful)?|ok|exit code[:= ]+0|pass [1-9]\d*|0 failed|0 errors)\b/i.test(text)?'passed':'inconclusive'
  }
}
