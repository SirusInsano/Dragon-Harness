import {readFile,writeFile,mkdir,readdir,lstat,realpath,unlink,link} from 'node:fs/promises'
import {join,basename,dirname,resolve,relative} from 'node:path'
import {randomUUID} from 'node:crypto'
import {GENERAL,fileName,scope,fold,sensitive,titles,words} from './facts.mjs'
import {indexNotes,rank} from './concepts.mjs'
import {mirror} from './wiki.mjs'

const filePattern=/^[^/\\]+-([0-9a-f]{20})\.md$/
export async function safeDir(parent,leaf) {
  if(!/^[\p{L}0-9 -]+$/u.test(leaf)) throw Error('Diretório inválido')
  const dir=join(parent,leaf)
  await mkdir(dir).catch(err=>{if(err.code!=='EEXIST')throw err})
  const st=await lstat(dir)
  if(st.isSymbolicLink()||!st.isDirectory()||relative(await realpath(parent),await realpath(dir))!==leaf)
    throw Error('Pasta redirecionada')
  return dir
}
async function projectOf(cwd) {
  const fallback={workspace:'default',project:fold(basename(cwd)).replace(/[^a-z0-9_.-]+/g,'-')||'dragon-desktop'}
  for(let dir=resolve(cwd);;dir=dirname(dir)){
    const data=await readFile(join(dir,'.ai-memory.toml'),'utf8').catch(()=>'')
    const setting=k=>data.match(new RegExp('^'+k+'\\s*=\\s*["\\x27]([a-zA-Z0-9_.-]{1,100})["\\x27]','m'))?.[1]
    if(setting('workspace')&&setting('project')) return {workspace:setting('workspace'),project:setting('project')}
    const git=await readFile(join(dir,'.git/config'),'utf8').catch(()=>'')
    if(git){
      for(const name of ['upstream','origin']){
        const block=git.split('[remote "'+name+'"]')[1]?.split('[')[0]
        const remote=block?.match(/^\s*url\s*=\s*(\S+)/m)?.[1]
        const slug=remote?.replace(/^(?:\w+:\/\/|[^@/]+@)[^/:]+(?::\d+)?[/:]/,'').replace(/\.git$/,'').replaceAll('/','-')
        if(slug && /^[\w.-]{1,110}$/.test(slug)) return {workspace:'default',project:slug.toLowerCase()}
      }
      return {...fallback,project:basename(dir).replace(/[^\w.-]+/g,'-').toLowerCase()}
    }
    if(dirname(dir)===dir) return fallback
  }
}
async function readNote(dir,file){
  const id=filePattern.exec(file)?.[1]
  if(!id)return
  const path=join(dir,file)
  const st=await lstat(path)
  if(!st.isFile()||st.isSymbolicLink()||st.size>5000)return
  const raw=(await readFile(path,'utf8')).replaceAll('\r','')
  const type=raw.match(/^dragon_tipo: ([a-z]+)$/m)?.[1]
  if(!Object.hasOwn(titles,type))return
  const text=raw.match(/\n# [^\n]+\n+([^\n]+)/)?.[1]?.trim()
  if(!text||text.length>300||sensitive(text))return
  return {text,type,file,id,folder:basename(dir),time:st.mtimeMs,title:titles[type]+' do Dragon Harness'}
}
export class Store{
  constructor({vault,state,sync=mirror,log=()=>{}}){
    this.vault=vault
    this.state=state
    this.sync=sync
    this.log=log
    this.writes=Promise.resolve()
    this.pending=Promise.resolve()
    this.scheduled=new Set()
    this.indexes=new Map()
  }
  async root(){
    if(!(await lstat(join(this.vault,'.obsidian'))).isDirectory()) throw Error('Cofre indisponível')
    return safeDir(this.vault,'Dragon Harness')
  }
  queue(cwd,facts){
    this.writes=this.writes.then(async()=>{
      const root=await this.root()
      const batches=new Map()
      for(const f of facts){
        const folder=f.global?GENERAL:scope(cwd)
        const dir=await safeDir(root,folder)
        // Keep numbers, dashes, negation, and version punctuation intact.
        const canonical=t=>fold(t).replace(/[,;!?]+/g,' ').replace(/\.+$/,'').replace(/\s+/g,' ').trim()
        if(!batches.has(dir))batches.set(dir,new Set((await this.index(dir)).index.map(n=>n.type+'|'+canonical(n.text))))
        const known=batches.get(dir),signature=f.type+'|'+canonical(f.text)
        if(known.has(signature))continue
        known.add(signature)
        const file=fileName(f)
        const id=filePattern.exec(file)[1]
        const title=titles[f.type]+' do Dragon Harness'
        const body=['---','tags: [dragon-harness, memoria]','dragon_tipo: '+f.type,'criado: '+new Date().toISOString(),
          '---','','# '+title,'',f.text,'','Projeto · '+(f.global?'Todos os projetos':folder.slice(0,-11)),''].join('\n')
        const target=join(dir,file)
        const tmp=join(dir,'.'+randomUUID()+'.tmp')
        await writeFile(tmp,body,{flag:'wx'})
        try{
          await link(tmp,target)
          this.indexes.delete(dir)
        }catch(err){
          if(err.code==='EEXIST') continue
          throw err
        }finally{await unlink(tmp).catch(()=>{})}
        if(this.sync){
          await mkdir(this.state,{recursive:true})
          const key=id+'-'+folder+'.json'
          const record={file,folder,...await projectOf(cwd)}
          await writeFile(join(this.state,key),JSON.stringify(record),{flag:'wx'}).catch(err=>{if(err.code!=='EEXIST')throw err})
          this.schedule(key)
        }
      }
    }).catch(()=>this.log('Falha ao salvar uma nota do Dragon. Verifique o cofre e a fila de memória.'))
    return this.writes
  }
  schedule(key){
    if(!this.sync||this.scheduled.has(key)||!key.endsWith('.json'))return
    this.scheduled.add(key)
    this.pending=this.pending.then(async()=>{
      const marker=join(this.state,key)
      const record=JSON.parse(await readFile(marker,'utf8'))
      if(!/^[a-z0-9-]+$/.test(record.folder)||!filePattern.test(record.file)||basename(record.file)!==record.file)throw Error('Registro inválido')
      const dir=await safeDir(await this.root(),record.folder)
      const entry=await readNote(dir,record.file).catch(err=>{if(err.code!=='ENOENT')throw err})
      if(entry && fileName(entry)===record.file) await this.sync({...record,...entry})
      await unlink(marker)
    }).catch(()=>this.log('Sincronização com ai-memory pendente. Nova tentativa na próxima conversa.'))
      .finally(()=>this.scheduled.delete(key))
  }
  async retry(){
    if(!this.sync)return
    for(const key of (await readdir(this.state).catch(()=>[])).slice(0,12)) this.schedule(key)
  }
  async index(dir){
    const st=await lstat(dir).catch(()=>null)
    if(!st?.isDirectory()||st.isSymbolicLink())return indexNotes([])
    const previous=this.indexes.get(dir)
    if(previous&&previous.mtime===st.mtimeMs&&previous.until>Date.now())return previous.ready
    const ready=(async()=>{
      const files=(await readdir(dir)).filter(file=>filePattern.test(file))
      const rows=[]
      for(let i=0;i<files.length;i+=6){
        const batch=await Promise.all(files.slice(i,i+6).map(file=>readNote(dir,file).catch(()=>null)))
        for(const row of batch)if(row)rows.push(row)
      }
      return indexNotes(rows)
    })()
    if(this.indexes.size>=5)this.indexes.delete(this.indexes.keys().next().value)
    const entry={mtime:st.mtimeMs,until:Infinity,ready}
    this.indexes.set(dir,entry)
    try{return await ready}finally{entry.until=Date.now()+60000}
  }
  async recall(cwd,text,seen=new Set()){
    await this.writes
    const root=await this.root()
    const groups=await Promise.all([scope(cwd),GENERAL].map(folder=>this.index(join(root,folder))))
    const hits=rank(groups,text,seen)
    // Recheck only selected files, including privacy filters, in case of an edit in Obsidian.
    const safe=await Promise.all(hits.map(async note=>{
      const dir=join(root,note.folder)
      const fresh=await readNote(dir,note.file).catch(()=>null)
      if(!fresh||fresh.text!==note.text)this.indexes.delete(dir)
      return fresh
    }))
    return safe.filter(Boolean)
  }
}
