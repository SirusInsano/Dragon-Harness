import {randomBytes,createCipheriv,createDecipheriv,scrypt} from 'node:crypto'
import {promisify} from 'node:util'
import {snapshot,validate,destinations,digest,applyProfile} from './model-profile.mjs'

const encode=b=>b.toString('base64')
const decode=s=>Buffer.from(s,'base64')
const bytes=n=>encode(randomBytes(n))
const derive=async(pass,salt)=>encode(await promisify(scrypt)(pass,decode(salt),32,{N:131072,r:8,p:1,maxmem:192*1024*1024}))
const aad=(uid,salt,rev)=>Buffer.from(JSON.stringify(['dragon-vault-v1',uid,salt,rev]))
function seal(uid,{salt,key},revision,profile){
 const nonce=bytes(12)
 const c=createCipheriv('aes-256-gcm',decode(key),decode(nonce))
 c.setAAD(aad(uid,salt,revision))
 const body=encode(Buffer.concat([c.update(JSON.stringify(profile),'utf8'),c.final()]))
 const payload=JSON.stringify({version:1,salt,nonce,body,tag:encode(c.getAuthTag())})
 if(payload.length>262144)throw Error('size')
 return payload
}
function parse(row){
 const env=JSON.parse(row.payload)
 if(env.version!==1||decode(env.salt).length!==16||decode(env.nonce).length!==12||decode(env.tag).length!==16||!Number.isSafeInteger(row.revision)||row.revision<1)throw Error('invalid')
 return env
}
function open(uid,secret,row){
 try{
  const {nonce,salt,tag,body}=parse(row)
  if(secret.salt!==salt)throw Error()
  const c=createDecipheriv('aes-256-gcm',decode(secret.key),decode(nonce),{authTagLength:16})
  c.setAAD(aad(uid,salt,row.revision))
  c.setAuthTag(decode(tag))
  return validate(JSON.parse(Buffer.concat([c.update(decode(body)),c.final()]).toString('utf8')))
 }catch{throw Error('unlock')}
}
const read=async cloud=>(await cloud('/rest/v1/dragon_model_vault?select=revision,payload&limit=1'))[0]
async function save(cloud,revision,payload){
 const result=await cloud('/rest/v1/rpc/dragon_vault_save',{p_base:revision,p_payload:payload})
 if(result!==(payload===null?0:revision+1))throw Error('conflict')
 return result
}
const trust=p=>digest(destinations(p))
const summary=p=>destinations(p).map(([name,,url])=>name+' · '+new URL(url).host).join('\n')+'\n'+Object.keys(p.refs).length+' chave(s) de API'
export async function link({home,uid,pass,cloud,check,confirm,mode}){
 if(typeof pass!=='string'||pass.length<16||pass.length>256)throw Error('phrase')
 const row=await read(cloud)
 check()
 if(mode==='create'&&row)throw Error('exists')
 if(mode!=='create'&&!row)throw Error('empty')
 const salt=row?parse(row).salt:bytes(16)
 const secret={salt,key:await derive(pass,salt)}
 check()
 const remote=row?open(uid,secret,row):null
 const profile=mode==='send'||!row?validate(snapshot(home)):remote
 if(!Object.keys(profile.providers).length)throw Error('profile')
 const before=digest(snapshot(home))
 if(!await confirm(summary(profile)))return null
 check()
 if(before!==digest(snapshot(home)))throw Error('conflict')
 if(mode==='delete'){await save(cloud,row.revision,null);return {deleted:true}}
 let revision
 if(row&&mode!=='send'){
  const latest=await read(cloud)
  check()
  if(latest?.payload!==row.payload)throw Error('conflict')
  applyProfile(home,profile)
  revision=row.revision
 }else revision=await save(cloud,row?.revision||0,seal(uid,secret,(row?.revision||0)+1,profile))
 check()
 return {...secret,revision,last:digest(snapshot(home)),approved:trust(profile),mode:row&&mode!=='send'?'receive':'send'}
}
export async function tick({home,uid,state,cloud,check}){
 const row=await read(cloud)
 check()
 if(!row||parse(row).salt!==state.salt)throw Error('empty')
 if(row.revision<state.revision)throw Error('conflict')
 const local=validate(snapshot(home))
 if(state.mode==='send'){
  if(row.revision!==state.revision)throw Error('conflict')
  if(digest(local)===state.last)return state
  if(trust(local)!==state.approved)throw Error('review')
  const revision=await save(cloud,state.revision,seal(uid,state,state.revision+1,local))
  return {...state,last:digest(local),revision}
 }
 if(row.revision===state.revision)return state
 if(digest(local)!==state.last)throw Error('conflict')
 const data=open(uid,state,row)
 if(trust(data)!==state.approved)throw Error('review')
 applyProfile(home,data)
 return {...state,last:digest(snapshot(home)),revision:row.revision}
}
