import {extname,basename,join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const exec=promisify(execFile)
const MiB=1024*1024
const mime=new Map(Object.entries({
  '.pdf':'application/pdf','.txt':'text/plain','.md':'text/markdown','.csv':'text/csv','.json':'application/json',
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.flac':'audio/flac','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.opus':'audio/ogg',
  '.mp4':'video/mp4','.m4v':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.mkv':'video/x-matroska','.avi':'video/x-msvideo',
  '.zip':'application/zip','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}))
export function imageTarget(ref){
  const scale=Math.min(1,2048/Math.max(ref.width,ref.height))
  return {width:Math.max(1,Math.round(ref.width*scale)),height:Math.max(1,Math.round(ref.height*scale)),maxImageBytes:2*MiB,imageTargetBytes:MiB}
}
export async function imageBlock(store,ref,signal){
  const target=imageTarget(ref)
  const img=ref.bytes>target.imageTargetBytes||ref.width>target.width||ref.height>target.height
    ?await store.readImageRequest(ref,target,signal):await store.readImage(ref,signal)
  return {type:'image',mimeType:img.mediaType??ref.mediaType,data:Buffer.from(img.data).toString('base64')}
}
async function readBytes(store,ref,signal){
  let length=0
  const parts=[]
  for await(const part of store.readFileStream(ref,signal)){
    signal?.throwIfAborted()
    length+=part.byteLength
    if(length>ref.bytes)throw Error('attachment')
    parts.push(part)
  }
  if(length!==ref.bytes)throw Error('attachment')
  return Buffer.concat(parts,length)
}
const text=value=>({type:'text',text:value})
async function compact(path,video,budget,signal){
  // Local media only. Disable playlists, network protocols and external tracks.
  const exe=process.platform==='win32'&&process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'Microsoft','WinGet','Links','ffmpeg.exe'):'ffmpeg'
  const args=['-nostdin','-v','error','-threads','2','-filter_threads','1','-protocol_whitelist','file',
    '-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,wav,mp3,flac,ogg,aac','-i',path,
    '-map_metadata','-1','-sn','-dn','-ac','1','-ar','16000','-b:a','40k']
  if(video)args.push('-vf','fps=2,scale=640:360:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-threads','2','-preset','veryfast','-crf','30','-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4')
  else args.push('-vn','-c:a','libmp3lame','-f','mp3')
  const {stdout}=await exec(exe,[...args,'pipe:1'],{windowsHide:true,timeout:30000,signal,encoding:'buffer',maxBuffer:budget})
  if(!stdout.length)throw Error('attachment')
  return stdout
}
export async function pack(store,blocks,signal){
  const parts=[]
  let remaining=12*MiB,index=0
  for(const block of blocks){
    signal?.throwIfAborted()
    if(block.type==='text')continue
    if(!['image','file'].includes(block.type))throw Error('attachment')
    const ref=block.attachment
    const name=basename(ref.name||'imagem').replace(/[\x00-\x1f]/g,'_').slice(-180)
    const uri='file:///dragon-attachments/'+(++index)+'/'+encodeURIComponent(name)
    if(block.type==='image'&&!block.offloaded&&remaining>=2*MiB){
      const img=await imageBlock(store,ref,signal)
      remaining-=Buffer.byteLength(img.data,'base64')
      parts.push(text('Imagem '+index+': '+name),img)
      continue
    }
    const path=block.type==='file'?store.fileHostPath?.(ref):store.imageHostPath?.(ref)
    let mimeType=mime.get(extname(name).toLowerCase())
    let bytes
    if(block.type==='file'&&ref.bytes<=remaining)bytes=await readBytes(store,ref,signal)
    else if(path&&remaining>=MiB&&/^(video|audio)\//.test(mimeType)){
      const video=mimeType.startsWith('video/')
      try{
        bytes=await compact(path,video,remaining,signal)
        mimeType=video?'video/mp4':'audio/mpeg'
        parts.push(text(video?'Vídeo compactado a 2 quadros por segundo, com áudio quando presente.':'Áudio compactado para análise.'))
      }catch{signal?.throwIfAborted()}
    }
    if(!bytes){
      if(!path)throw Error('attachment')
      parts.push(text('Anexo disponível apenas pelas ferramentas do Dragon no PC: '+JSON.stringify({name,path,bytes:ref.bytes})+'. Use o caminho exato no Dragon. Para vídeo, use mcp__dragon_video__watch_video. Não afirme ter lido o anexo sem abri-lo.'))
      continue
    }
    remaining-=bytes.length
    if(!mimeType||mimeType.startsWith('text/')||mimeType==='application/json'){
      let value
      if(!bytes.includes(0)&&bytes.length<=512*1024)try{value=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{}
      if(value!==undefined){
        parts.push({type:'resource',resource:{uri,mimeType:mimeType??'text/plain',text:value}})
        continue
      }
    }
    mimeType??='application/octet-stream'
    const data=bytes.toString('base64')
    if(mimeType.startsWith('audio/'))parts.push(text('Áudio: '+name),{type:'audio',mimeType,data})
    else if(mimeType.startsWith('image/'))parts.push(text('Imagem: '+name),{type:'image',mimeType,data})
    else parts.push({type:'resource',resource:{uri,mimeType,blob:data}})
  }
  return parts
}
