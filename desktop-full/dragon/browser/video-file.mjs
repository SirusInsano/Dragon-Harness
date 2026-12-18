import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile,unlink,link} from 'node:fs/promises'
import {join,resolve} from 'node:path'

const limit=64*1024*1024
function completeMP4(bytes){
  if(bytes.length<256||bytes.toString('ascii',4,8)!=='ftyp')return false
  let video=false,media=false
  for(let pos=0;pos<bytes.length;){
    if(pos+8>bytes.length)return false
    let n=bytes.readUInt32BE(pos)
    const box=bytes.toString('ascii',pos+4,pos+8)
    if(n===1&&pos+16<=bytes.length)n=Number(bytes.readBigUInt64BE(pos+8))
    if(n===0)n=bytes.length-pos
    if(n<8||n>bytes.length-pos)return false
    if(box==='mdat'&&n>8)media=true
    if(box==='moov'&&bytes.subarray(pos,pos+n).includes('vide'))video=true
    pos+=n
  }
  return media&&video
}

// Only accept ordered blocks of a single MP4. Neither URLs nor destination names come from the site.
export function videoReceiver(home){
  let pending
  function clear(){
    clearTimeout(pending?.timer)
    pending=undefined
  }
  async function receive(data,valid){
    const {token,offset,chunk,total}=data
    if(!valid()||typeof token!=='string'||!/^[\da-f-]{36}$/i.test(token)
      ||!Number.isSafeInteger(total)||total<256||total>limit
      ||typeof chunk!=='string'||!chunk.length||chunk.length>1048576)return false
    const buffer=Buffer.from(chunk,'base64')
    if(buffer.toString('base64')!==chunk)return false
    if(offset===0&&!pending){
      pending={token,total,parts:[],size:0,timer:setTimeout(clear,30000)}
      pending.timer.unref()
    }
    if(!pending||pending.token!==token||pending.total!==total||offset!==pending.size||offset+buffer.length>total)return false
    pending.parts.push(buffer)
    pending.size+=buffer.length
    pending.timer.refresh()
    if(pending.size<total)return true
    const bytes=Buffer.concat(pending.parts)
    clear()
    if(!completeMP4(bytes))return 'O arquivo recebido não é um vídeo MP4 completo.'
    if(!home||resolve(home)!==resolve(process.env.DSH_HOME))return false
    const directory=resolve(home,'../Videos/Flow')
    const hash=createHash('sha256').update(bytes).digest('hex')
    const file=join(directory,'flow-'+hash.slice(0,24)+'.mp4')
    const temp=join(directory,token+'.part')
    await mkdir(directory,{recursive:true})
    if(!valid())return false
    await writeFile(temp,bytes,{flag:'wx'})
    try{
      if(!valid())return false
      try{await link(temp,file)}
      catch(e){if(e.code!=='EEXIST'||!(await readFile(file)).equals(bytes))throw e}
    }finally{await unlink(temp)}
    return 'Vídeo MP4 salvo ('+total+' bytes). Arquivo local: '+file
  }
  return {receive,clear}
}
