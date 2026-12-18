const {promises:fs}=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {zstdDecompress}=require('node:zlib')
const decompress=require('node:util').promisify(zstdDecompress)
const files=new Map()
const hash=value=>createHash('sha256').update(value).digest('hex')
function eventText(m){
  return (m?.content??[]).filter(p=>p.type==='text').map(p=>p.text).join('\n').trim()
}
async function parse(file){
  const bytes=await fs.readFile(file)
  const data=(await decompress(bytes,{maxOutputLength:96*1024*1024})).toString('utf8')
  let title='',parent=false
  const items=[]
  for(const line of data.trim().split('\n')){
    const {type,data:d,seq}=JSON.parse(line)
    if(type==='session/header'&&(d.origin==='subagent'||d.parentSession))parent=true
    if(type==='session/title')title=d.title
    const role=type==='assistant/message'?'assistant':type==='user/message'&&d.source?.kind==='user'?'user':''
    if(!role)continue
    const body=eventText(role==='user'?d:d.message)
    if(body)items.push({seq,role,body})
  }
  return {title:(title||'Conversa local').slice(0,130),items,parent}
}
async function list(){
  files.clear()
  if(process.platform!=='win32')return []
  const root='F:\\DragonHarness\\profile\\sessions'
  const names=await fs.readdir(root,{recursive:true}).catch(()=>[])
  const rows=[]
  for(const name of names.filter(n=>path.basename(n)==='session.v4.jsonl.zstd')){
    const file=path.join(root,name)
    try{
      if((await fs.realpath(file))!==file||(await fs.stat(file)).size>32*1024*1024)continue
      const {items,title,parent}=await parse(file)
      if(!items.length||parent)continue
      const id=hash(name)
      files.set(id,file)
      rows.push({title,count:items.length,id})
    }catch{}
  }
  return rows
}
async function preview(id){
  if(!files.has(id))throw Error('Conversa indisponível')
  const file=files.get(id)
  if(await fs.realpath(file)!==file)throw Error('Arquivo alterado')
  return parse(file)
}
module.exports={list,preview}
