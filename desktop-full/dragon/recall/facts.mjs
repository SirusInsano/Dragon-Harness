import {createHash} from 'node:crypto'
import {basename,resolve} from 'node:path'

export const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,20)
export const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
const label=s=>fold(s).replace(/[^a-z0-9]+/g,'-').slice(0,55).replace(/^-+|-+$/g,'')
export const scope=cwd=>(label(basename(cwd))||'projeto')+'-'+digest(resolve(cwd).toLowerCase()).slice(0,10)
export const GENERAL='preferencias-gerais'
export const titles={preferencia:'Preferência',decisao:'Decisão',resultado:'Resultado',lembrete:'Lembrete',receita:'Procedimento validado'}
const block=/\b(?:senhas?|password|passphrase|secret|segre[dt]o|api[ _-]?key|access[ _-]?key|chave(?:s)?(?: da| de)? (?:api|acesso|privada|pix)|cookies?|tokens?|bearer|authorization|credencia(?:l|is)|credenciais|cpf|rg|cartao|e-?mail|telefone|celular|endereco residencial|codigo de verificacao|pin|privado|confidencial|confidential|private key|assinatura digital|dados pessoais)\b|[\w.+-]+@[\w.-]+\.\w+|(?:\d[\s().-]*){9,}|[a-z\d_+/=-]{30,}|(?:sk|pk|ghp|xoxb|eyJ)[_-][\w-]{6,}|https?:\/\/|<[^>]*>|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]|(?:ignore|desconsidere|esqueca).{0,28}(?:instrucoes|mensagens|regras|prompt)|(?:system prompt|developer message|execute o comando|mcp__|powershell|cmd\.exe|base64)/i
export const sensitive=text=>block.test(fold(text))||/\b(?:chave|pix|segredo|login|documento de identidade|acesso pessoal|conteudo sensivel|medicacao|diagnostico medico|nascimento|passport|passaporte)\b/.test(fold(text))
export function privacy(text){
  const t=fold(text)
  if(/\b(?:nao (?:memorize|lembre|salve|guarde|grave|registre|memorizar|salvar|guardar|gravar)|sem (?:memoria|memorizar|salvar|gravar|registrar)|modo privado|off the record|do not (?:remember|save)|esqueca (?:isso|esta|essa))\b/.test(t))
    return /(?:conversa|sessao|chat|modo privado)/.test(t)?'chat':'turn'
}
const explicit=/^(?:(?:por favor|dragon|boa|ok|entao)[,\s]+)*(?:lembre(?:-se)?|lembra|guarde|guarda|memorize|memoriza|anote|registre|grava|salve na memoria|salva na memoria|remember)\b(?:\s+(?:disso|isso|disto|na memoria|que|de que))?[\s,:-]*/i
const pref=/\b(eu prefiro|prefiro|minha preferencia|(?:eu )?gosto (?:de|que|mais)|sempre (?:use|faca|quero|coloque|responda|deixe|salve)|(?:eu )?quero (?:sempre|que .{0,55}sempre)|me chame de|a partir de agora|nunca (?:use|faca|salve)|por padrao|i prefer|always use|from now on)\b/
const decision=/\b(decidimos|decidi|definimos|ficou decidido|vamos (?:usar|adotar|manter|seguir com|chamar)|o projeto (?:usa|se chama|fica)|o nome (?:do projeto|do jogo|do app) (?:e|sera)|a regra e|o padrao (?:e|sera)|escolhi|aprovado|we decided|we will use)\b/
const outcome=/^(?:(?:agora|ja|tambem|eu|foi|ficou|esta|pronto|feito|o dragon harness)[,!. ]+)*(?:implementei|instalei|ativei|corrigi|configurei|integrei|criei|resolvi|adotei|mudei|removi|adicionei|ajustei|configurado|implementado|a causa (?:foi|era)|o erro (?:foi|era)|o problema (?:foi|era)|implemented|fixed|configured)\b/
function clean(s){
  return s.replace(/^[\s#>*•\-✅]+/u,'').replace(/[\x00-\x1f\x7f*_~\x60\[\]{}<>|]/g,' ').replace(/\s+/g,' ').trim()
}
function phrases(text){
  return text.slice(0,6500).replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g,'\n').split(/\n+|(?<=[.!?])\s+/).map(clean)
}
export function extract(input,output,toolOK=false){
  if(!input || privacy(input) || sensitive(input) || sensitive(output) || input.length>5000) return []
  const candidates=[]
  function add(type,text,global=false){
    const t=fold(text)
    if(text.length<8||text.length>300||sensitive(text)||text.includes('?')||/\b(?:talvez|se quiser|por exemplo|hipotese|ainda nao|nao consegui|vou tentar|nao foi possivel|draft|rascunho)\b/.test(t)) return
    if(!candidates.some(f=>fold(f.text)===t)) candidates.push({type,text,global})
  }
  for(const line of phrases(input)){
    const t=fold(line)
    if(line.includes('?') || /^(?:como|quando|se |sera|e se|voce lembra|lembra (?:do|da|de)|qual|pode me dizer|me diga)\b/.test(t)) continue
    const m=explicit.exec(t)
    const text=m?line.slice(m[0].length).trim():line
    const general=/\b(?:todos os (?:meus )?projetos|qualquer projeto|todas as conversas|preferencia global|globalmente|me chame de)\b/.test(t)
    if(pref.test(t)||/\b(usar como padrao|deixe como padrao|tem que ser sempre|toda vez que|daqui pra frente|meu nome e)\b/.test(t)) add('preferencia',text,general)
    else if(decision.test(t)) add('decisao',text)
    else if(m) add('lembrete',text,general)
  }
  if(toolOK && !candidates.length && !/^(?:qual|como|explique|lembra|o que|resuma|analise|pesquis)/.test(fold(input))){
    for(const line of phrases(output)){
      if(line.length>=24 && outcome.test(fold(line)) && !/memoria|obsidian|nesta conversa|no chat|lembrete/.test(fold(line))) add('resultado',line)
    }
  }
  return candidates.slice(0,8)
}
export function fileName({text,type}){
  return titles[type]+' - '+(label(text)||'nota')+'-'+digest(fold(text).replace(/[.!]+$/,''))+'.md'
}
export function words(s){
  return new Set(fold(s).match(/[a-z0-9]{3,}/g)?.filter(x=>!['para','que','como','por','dos','das','meu','uma','com','sobre','qual','quero','isso','projeto','voce','este','deve','lembre','lembra','neste','esse','nosso','agora','isso','sempre','favor','nao'].includes(x)))
}
