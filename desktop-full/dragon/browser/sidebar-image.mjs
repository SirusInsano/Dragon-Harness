import {createHash} from 'node:crypto'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'

const formats={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}
export function renderGemini(_args,value){
  if(typeof value==='string')return [{type:'text',text:value}]
  return [{type:'text',text:value.text},...(value.image?[{type:'image',attachment:value.image}]:[])]
}

export async function projectGemini(ctx,exec,result,active,mode='gemini'){
  if(typeof result==='string')return result
  const {text,source,image}=result
  if(!active())return 'Acesso ao navegador interrompido.'
  const match=typeof image==='string'&&image.length<=16*1024*1024&&/^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(image)
  if(!match)return text+'\nFormato de imagem indisponível ou arquivo acima de 12 MB.'
  const mediaType=match[1]
  const encoded=image.slice(match[0].length)
  const data=Buffer.from(encoded,'base64')
  if(!data.length||data.toString('base64')!==encoded)return text+'\nDados de imagem inválidos.'
  const home=resolve(process.env.DSH_HOME||'.')
  if(!home||resolve(home)!==resolve(process.env.DSH_HOME))return text+'\nPerfil de destino inválido.'
  const folder=resolve(home,'../Imagens',mode==='web'?'Navegador':'Gemini')
  const digest=createHash('sha256').update(data).digest('hex')
  const name=mode+'-'+digest.slice(0,24)+'.'+formats[mediaType]
  const path=join(folder,name)
  let imageRef
  try{
    const store=ctx.get('attachments')
    imageRef=await store.saveImage({data,mediaType,name})
  }catch{
    return text+'\nO Dragon não conseguiu validar a imagem. Tente novamente com a imagem carregada.'
  }
  if(!active())return 'Acesso ao navegador interrompido.'
  try{
    await mkdir(folder,{recursive:true})
    if(!active())return 'Acesso ao navegador interrompido.'
    try{await writeFile(path,data,{flag:'wx',signal:exec.signal})}
    catch(e){
      if(e.code!=='EEXIST'||!(await readFile(path)).equals(data))throw e
    }
  }catch{return text+'\nFalha ao salvar o arquivo em '+folder+'.'}
  const label=mode==='web'?'Captura da página':source==='crop'?'Recorte da imagem exibida (prévia)':source==='canvas'?'Imagem renderizada':'Arquivo da imagem exibida'
  const size=imageRef.originalDimensions??imageRef
  const report=text+'\n'+label+' · '+size.width+' × '+size.height+' px. Arquivo local: '+path
  if(!exec.agent)return report.trim()
  if(!active())return 'Acesso ao navegador interrompido.'
  try{
    const config=exec.agent.session.requestHeader()?.config
    const {provider,model}=exec.agent.options
    const route=await ctx.get('llm').resolveModelInfo(config?.provider??provider,config?.model??model,exec.signal)
    if(!active())return 'Acesso ao navegador interrompido.'
    if(route.inputModalities?.includes('image'))return {text:report,image:imageRef}
  }catch{}
  return report+'\nNão foi possível confirmar suporte a visão neste modelo. A imagem foi salva para uso local.'
}
