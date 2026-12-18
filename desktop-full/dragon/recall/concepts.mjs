import {fold,words} from './facts.mjs'

// Local concept index. Extra associations come only from repeated co-occurrences in this scope.
const groups=[
 'desempenho performance rapidez velocidade fps fluidez otimizacao otimizar lento lentidao travando travamentos lag engasgo',
 'cor cores color paleta tonalidade tom coloracao','interface visual aparencia design layout ui tema estetica',
 'botao botoes button clique clicar','sombreamento luz iluminacao sombra sombras',
 'memoria lembranca lembrar recordacao memorizar recordar lembrar lembrete salvamento obsidian',
 'navegador browser chromium navegacao web site pagina aba abas','modelo llm provedor ia provider',
 'falha falhas erros erro bug bugs defeito problema corrigir consertar correcao ajuste',
 'teste testes testar validar validacao verificar verificacao qualidade qa',
 'codigo programar programacao implementar desenvolvimento script scripts software',
 'animacao movimento animar animacoes animation','audio musica som sons trilha volume silencioso mudo',
 'imagem imagens foto fotos ilustracao arte desenho picture','video videos filme clipe filmagem',
 'subagente subagentes agente agentes equipe time trabalhador equipe delegar delegacao',
 'arquivo arquivos pasta diretorio caminho localizacao folder path','salvar baixar download transferir guardar',
 'atalho atalhos teclas tecla teclado hotkey','inicio inicializar abrir abertura inicializacao carregar',
 'jogo game games jogos jogabilidade gameplay','custo custos preco gasto gastos consumo gastar economia',
 'autenticacao entrar acesso conta conectar conectado','idioma linguagem lingua portugues ptbr portugues',
 'banco dados base database sqlite persistencia','seguranca privacidade privado proteger protecao'
]
const mapping=new Map()
for(const [i,line] of groups.entries())for(const term of line.split(' '))mapping.set(term,'#'+i)
function keys(text){
  const terms=words(text)
  const concepts=new Set()
  for(const term of terms){
    const id=mapping.get(term)
    if(id)concepts.add(id)
    if(term.length>5)concepts.add('~'+term.replace(/(?:oes|ao|s|ar|ando|ado|ada)$/,''))
  }
  return {terms,concepts}
}
// Only explicit assignments replace older facts. Preserve the original notes as history.
function slot(f){
  const s=fold(f.text.toLowerCase().replace(/\sé\s/gu,' equivale ')).replace(/[.!]+$/,'')
  const key=s.match(/^(?:(?:agora|decidimos que|definimos que|memorize que) )?(?:o |a |meu |minha )?(.{2,62}?) (?:equivale|sera|passa a ser|fica em|deve ser|se chama) .+/)?.[1]
  if(key&&!key.includes(' e '))return key
  if(/^(?:me chame de|meu nome equivale|meu nome e) /.test(s))return 'nome pessoal'
}
export function indexNotes(rows){
  const latest=new Set(), index=[], related=new Map()
  for(const row of rows.sort((a,b)=>b.time-a.time)){
    const label=slot(row)
    if(label&&latest.has(label))continue
    if(label)latest.add(label)
    const item={...row,...keys(row.text)}
    index.push(item)
    const terms=[...item.terms].filter(x=>x.length>=4).slice(0,10)
    for(const a of terms){
      if(!related.has(a))related.set(a,new Map())
      const links=related.get(a)
      for(const b of terms)if(a!==b)links.set(b,(links.get(b)??0)+1)
    }
  }
  return {index,related}
}
export function rank(groups,text,seen){
  const q=keys(text.slice(0,3500))
  const broad=/\b(continua|continue|lembr[ae]|retome|anterior|decidimos|memoria|continuar|ontem|historico|paramos|ultimo|ultima)\b/.test(fold(text))
  const hits=[]
  for(const {index,related} of groups){
    const near=new Set()
    for(const term of q.terms)for(const [k,count] of related.get(term)??[])if(count>=2)near.add(k)
    for(const f of index){
      if(seen.has(f.id))continue
      let score=f.type==='preferencia'?2:0
      for(const t of f.terms)score+=q.terms.has(t)?6:near.has(t)?0.6:0
      for(const c of f.concepts)if(q.concepts.has(c))score+=c.startsWith('#')?3:1
      if(score>=1||broad)hits.push({f,score})
    }
  }
  let left=2200
  const selected=[],ids=new Set()
  for(const {f} of hits.sort((a,b)=>b.score-a.score||b.f.time-a.f.time)){
    if(ids.has(f.id)||f.text.length>left)continue
    ids.add(f.id)
    left-=f.text.length
    selected.push(f)
    if(selected.length>=12)break
  }
  return selected
}
