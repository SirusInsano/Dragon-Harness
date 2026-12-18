import {existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {mkdir,readFile,writeFile,rename,realpath} from 'node:fs/promises'
import {randomUUID,createHash} from 'node:crypto'

export const hash=s=>createHash('sha256').update(s).digest('hex')
const primary='local'
const valid=id=>typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
export function usage(raw){
  const groups=JSON.parse(raw).command?.data?.groups??[]
  return groups.flatMap(g=>(g.buckets??[]).filter(b=>Number.isFinite(b.remaining_fraction)).map(b=>({
    group:String(g.name).slice(0,80),window:String(b.window).slice(0,24),
    fraction:Math.min(1,Math.max(0,b.remaining_fraction)),reset:Date.parse(b.reset_time)||0,
    models:String(g.description??'').slice(0,1400)
  }))).slice(0,32)
}
export function emptyFor(list,model){
  if(!model)return false
  const key=model.toLowerCase().replace(/[-_.]/g,' ').replace(/ (xhigh|low|medium|high)$/,'')
  return list.some(row=>row.fraction===0&&row.models.toLowerCase().includes(key)&&(!row.reset||row.reset>Date.now()))
}
export class Profiles{
  constructor(home,run,isolated=false){
    this.isolated=isolated
    this.windowsId=null
    this.home=home
    this.dir=resolve(home,'../antigravity-accounts')
    this.file=join(home,'dragon-accounts.json')
    this.run=run
    this.rows=[{id:primary}]
    this.current=this.rows[0]
    this.auto=true
    this.shared=false
  }
  async load(){
    if(this.ready)return
    let data
    try{data=JSON.parse(await readFile(this.file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw Error('storage')}
    if(data){
      if(!Array.isArray(data.rows)||!data.rows.some(r=>r.id===primary))throw Error('storage')
      this.rows=data.rows.filter(r=>r.id===primary||valid(r.id)).map(r=>({
        id:r.id,owner:r.owner||'',alias:r.alias||'',paused:!!r.paused,linux:/^[a-f0-9]{24}$/.test(r.linux)?r.linux:undefined
      }))
      this.current=this.rows.find(r=>r.id===data.selected)??this.rows[0]
      this.auto=data.auto!==false
      this.shared=data.shared===true
      this.windowsId=data.windowsId??(!this.current.linux?this.current.id:null)
    }
    this.ready=true
  }
  async save(){
    const temp=this.file+'.'+randomUUID()
    const rows=this.rows.map(({id,owner,alias,paused,linux})=>({id,owner,alias,paused,linux}))
    await writeFile(temp,JSON.stringify({rows,selected:this.current.id,auto:this.auto,shared:this.shared,windowsId:this.windowsId}),{flag:'wx'})
    await rename(temp,this.file)
  }
  root(p){
    if(p.id===primary)return undefined
    if(!valid(p.id))throw Error('invalid')
    return join(this.dir,p.id)
  }
  history(p){
    return join(this.root(p)??this.home,p.linux?'dragon-linux-'+p.linux+'.json':'dragon-antigravity.json')
  }
  async command(p,args,ms){
    const root=this.root(p)
    if(root){
      await mkdir(root,{recursive:true,mode:0o700})
      if(await realpath(root)!==root)throw Error('storage')
    }
    return this.run(args,ms,root,p.linux)
  }
  async who(p){
    let s=''
    try{s=await this.command(p,['login','--status'],8000)}
    catch(e){if(e.code==='ENOENT')throw Error('missing');if(e.code!==1)throw Error('offline')}
    const email=s.match(/[\w.%+-]+@[\w.-]+/)?.[0]
    if(!email||!/Google OAuth/i.test(s))return {owner:'',alias:''}
    const [user,domain]=email.split('@')
    return {owner:hash(email.toLowerCase()),alias:user[0]+'•••'+(user.length>3?user.slice(-1):'')+'@'+domain}
  }
  // Different USERPROFILE directories can still share the system keyring.
  // A saved address is never proof that the account is signed in.
  async detectShared(p,identity){
    if(p.linux||this.shared||!identity.owner)return
    const other=this.rows.find(r=>!r.linux&&r!==p&&r.owner&&r.owner!==identity.owner)
    if(other){
      const check=await this.who(other).catch(()=>null)
      if(check?.owner===identity.owner)this.shared=true
    }
  }
  async catalog(p){
    const data=await this.command(p,['models'])
    return data.split(/\r?\n/).map(x=>x.split('\t')).filter(([id,label])=>/^[a-z0-9_.:-]+$/i.test(id)&&label).map(([id,label])=>({id,name:label.slice(0,200)})).slice(0,100)
  }
  async quota(p){
    try{p.limits=usage(await this.command(p,['usage','--json'],9000))}
    catch{p.limits=[]}
    return p.limits
  }
  usable(p){
    if(!p.owner||p.expired)return false
    if(p.linux)return this.isolated
    return !this.shared||p.id===this.windowsId
  }
  view(){
    return {selected:this.current.id,shared:this.shared&&!this.isolated,isolated:this.isolated,auto:this.auto&&(!this.shared||this.isolated),profiles:this.rows.map((r,i)=>({
      id:r.id,usable:this.usable(r),linux:!!r.linux,title:r.id===primary&&!r.linux?'Conta do PC':'Conta '+(i+1),alias:r.alias,paused:r.paused,
      limits:r.limits?.map(({group,window,fraction,reset})=>({group,window,fraction,reset}))
    }))}
  }
  next(){
    if(this.shared&&!this.isolated)return []
    const index=this.rows.indexOf(this.current)
    return [...this.rows.slice(index+1),...this.rows.slice(0,index)].filter(p=>this.usable(p)&&!p.paused&&p.owner!==this.current.owner)
  }
}
