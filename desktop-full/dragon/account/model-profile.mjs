import {readFileSync,writeFileSync,renameSync,existsSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import YAML from 'yaml'

const fail=()=>{throw Error('profile')}
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype
const label=x=>typeof x==='string'&&x.length>0&&x.length<=192&&!/[\x00-\x1f$]/.test(x)
const id=x=>label(x)&&/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]*$/.test(x)&&!['constructor','prototype','__proto__'].includes(x)
const pref={
 'ui-theme':['preference'],
 'ui-chat':['transcriptView','performanceUsage'],
 'ui-sidebar-documentpreview':['newFilePreview'],
 'agent-default-model':['provider','model','reasoningEffort']
}
const packages={'ui-chat':'client-ui-chat','ui-sidebar-documentpreview':'client-ui-sidebar-documentpreview','agent-default-model':'agent-default-model'}
const pick=(x,keys,ok)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)&&ok(x[k])).map(k=>[k,x[k]]))
function model(x){
 if(!plain(x)||!id(x.id))fail()
 const m=pick(x,['id','name'],label)
 Object.assign(m,pick(x,['maxTokens','contextWindow'],n=>Number.isSafeInteger(n)&&n>0&&n<=100000000))
 if(Array.isArray(x.input))m.input=x.input.filter(v=>['text','image','audio','video'].includes(v))
 if(typeof x.reasoning==='boolean')m.reasoning=x.reasoning
 if(plain(x.compat))m.compat=pick(x.compat,['supportsReasoningEffort','thinkingFormat','supportsStore','supportsDeveloperRole','maxTokensField'],v=>typeof v==='boolean'||id(v))
 if(plain(x.reasoningEfforts))m.reasoningEfforts=pick(x.reasoningEfforts,['none','off','minimal','low','medium','high','xhigh','max'],id)
 return m
}
function provider(name,p){
 if(!id(name)||!plain(p)||!id(p.api)||!label(p.baseURL)||!Array.isArray(p.models)||p.models.length>256)return
 const ref=p.apiKeyEnv
 if(!/^[A-Z][A-Z0-9_]{0,78}_API_KEY$/.test(ref)||ref!==name.toUpperCase().replace(/[^A-Z0-9]/g,'_')+'_API_KEY')return
 let u
 try{u=new URL(p.baseURL)}catch{return}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.hostname==='localhost'||u.hostname.endsWith('.local'))return
 return {apiKeyEnv:ref,api:p.api,baseURL:p.baseURL,models:p.models.map(model),...pick(p,['reasoning'],v=>id(v)||typeof v==='boolean')}
}
function load(home){
 const patch=join(home,'profiles/desktop/cordis.patch.yml'),cred=join(home,'.credentials.yaml')
 const original=readFileSync(patch,'utf8'),raw=existsSync(cred)?readFileSync(cred,'utf8'):null
 const rows=YAML.parse(original),keys=raw===null?{version:1,records:{},refs:{}}:YAML.parse(raw)
 if(!Array.isArray(rows)||keys?.version!==1||!plain(keys.refs??{}))fail()
 keys.refs??={}
 const row=k=>rows.find(r=>r.id===k)
 return {patch,cred,original,raw,rows,keys,row}
}
export function snapshot(home){
 const {keys,row}=load(home)
 const providers={},prefs={},refs={}
 for(const [name,p] of Object.entries(row('llm-pi-ai')?.config?.providers||{})){
  const entry=provider(name,p)
  if(!entry)continue
  providers[name]=entry
  const ref=entry.apiKeyEnv
  if(Object.hasOwn(keys.refs,ref)&&typeof keys.refs[ref]==='string'&&keys.refs[ref])refs[ref]=keys.refs[ref]
 }
 for(const [name,fields] of Object.entries(pref)){
  const o=row(name)?.config
  if(plain(o))prefs[name]=pick(o,fields,v=>typeof v==='boolean'||id(v))
 }
 return {providers,prefs,refs}
}
export const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
export const destinations=data=>Object.entries(data.providers).map(([k,v])=>[k,v.apiKeyEnv,v.baseURL,v.api]).sort()
export function validate(data){
 if(!plain(data)||!plain(data.providers)||!plain(data.prefs)||!plain(data.refs))fail()
 const allowed=new Set()
 for(const [n,p] of Object.entries(data.providers)){
  const clean=provider(n,p)
  if(!clean||digest(clean)!==digest(p))fail()
  allowed.add(clean.apiKeyEnv)
 }
 for(const [key,v] of Object.entries(data.refs))if(!allowed.has(key)||typeof v!=='string'||!v||v.length>16384||/[\x00-\x1f]/.test(v))fail()
 for(const [n,v] of Object.entries(data.prefs)){
  if(!Object.hasOwn(pref,n)||!plain(v)||Object.entries(v).some(([k,x])=>!pref[n].includes(k)||!(typeof x==='boolean'||id(x))))fail()
 }
 return data
}
export function atomic(file,text){
 const tmp=file+'.'+randomUUID()
 try{
  writeFileSync(tmp,text,{mode:0o600,flag:'wx'})
  renameSync(tmp,file)
 }finally{if(existsSync(tmp))unlinkSync(tmp)}
}
export function applyProfile(home,data){
 validate(data)
 const {patch,cred,original,raw,rows,keys,row}=load(home)
 const ensure=n=>{
  let r=row(n)
  if(!r){r={id:n,config:{}};if(packages[n])r.name='@deepseek-ai/dsh-'+packages[n];rows.push(r)}
  return r.config??={}
 }
 const map=ensure('llm-pi-ai').providers??={}
 for(const [name,p] of Object.entries(data.providers)){
  const ref=p.apiKeyEnv
  if(Object.entries(map).some(([n,q])=>(name===n||q?.apiKeyEnv===ref)&&(name!==n||q.baseURL!==p.baseURL||q.apiKeyEnv!==ref)))throw Error('endpoint')
  if(!map[name]&&(keys.refs[ref]||process.env[ref]))throw Error('endpoint')
  map[name]={...map[name],...p}
  if(data.refs[ref])keys.refs[ref]=data.refs[ref]
 }
 for(const [name,p] of Object.entries(data.prefs))Object.assign(ensure(name),p)
 const next=YAML.stringify(rows,{lineWidth:0}),secret=YAML.stringify(keys,{lineWidth:0})
 if(readFileSync(patch,'utf8')!==original||(existsSync(cred)?readFileSync(cred,'utf8'):null)!==raw)throw Error('conflict')
 const replace=Object.keys(data.refs).length>0&&secret!==raw
 if(replace)atomic(cred,secret)
 try{if(next!==original)atomic(patch,next)}
 catch(e){if(replace&&readFileSync(cred,'utf8')===secret){if(raw===null)unlinkSync(cred);else atomic(cred,raw)}throw e}
}
