import {createHash,randomUUID} from 'node:crypto'
const hash=t=>createHash('sha256').update(t).digest('hex')
function stable(text){
 const h=hash(text)
 return [h.slice(0,8),h.slice(8,12),'5'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-')
}
const plain=m=>({role:m.role,body:m.body.trim()})
const same=(a,b)=>a.role===b.role&&a.body.trim()===b.body.trim()
export function batches(rows){
 let size=0,b=[],groups=[]
 for(const r of rows){
  const bytes=Buffer.byteLength(JSON.stringify(r))
  if(bytes>550000||Buffer.byteLength(r.body)>524288)throw Error('large')
  if(size+bytes>1500000||b.length>=250){groups.push(b);b=[];size=0}
  b.push(r);size+=bytes
 }
 if(b.length)groups.push(b)
 return groups
}
export async function reconcile({uid,ledger,host,cloud,save,check}){
 const owner=hash(uid)
 const directory=await host('list')
 const remotes=await cloud('/rest/v1/dragon_chats?select=id,title,revision&order=updated_at.desc,id&limit=1000')
 const local=new Map(directory.map(x=>[x.id,x]))
 const linked=new Set()
 const targets=[]
 for(const [id,state] of Object.entries(ledger)){
  if(state.owner!==owner)continue
  if(state.remote)linked.add(state.remote)
  if(!local.has(id)||state.skip)continue
  const remote=remotes.find(x=>x.id===state.remote)
  if(!remote&&state.rev>0)continue
  targets.push({item:local.get(id),state,remote})
 }
 for(const item of directory){
  if(!Object.hasOwn(ledger,item.id)){
   const state=ledger[item.id]={owner,remote:randomUUID(),rev:0}
   targets.push({item,state})
  }
 }
 for(const remote of remotes)if(!linked.has(remote.id))targets.push({remote})
 check();save()
 let count=0,failed=0,conflicts=0,delayed=0
 for(let {item,state,remote} of targets){
  check()
  if(item?.busy){delayed++;continue}
  if(item&&state.updated===item.updated&&state.rev===(remote?.revision??0)){count+=!!state.rev;continue}
  if(item?.blank&&!remote)continue
  try{
   if(!item){
    item=await host('create',{title:remote.title})
    check()
    state=ledger[item.id]={owner,remote:remote.id,rev:0}
    save()
   }
   const data=await host('read',{id:item.id})
   const rows=data.messages
   let rev=state.rev,seq=data.seq
   if(rev>rows.length)throw Error('local')
   const delta=[]
   while(rev+delta.length<(remote?.revision||0)){
    const part=await cloud('/rest/v1/dragon_messages?select=role,body,seq&chat_id=eq.'+encodeURIComponent(remote.id)+'&seq=gt.'+(rev+delta.length)+'&seq=lte.'+remote.revision+'&order=seq.asc&limit=200')
    if(!part.length||part.some((x,i)=>x.seq!==rev+delta.length+i+1))throw Error('remote')
    delta.push(...part)
   }
   let matched=0
   while(matched<delta.length&&rows[rev]&&same(rows[rev],delta[matched])){matched++;rev++}
   if(matched<delta.length&&rows.length>rev){
    // A second device wrote a different continuation. Preserve both branches.
    state.remote=randomUUID();state.rev=rev=0;state.fork=true;save()
    conflicts++
   }else{
    for(const batch of batches(delta.slice(matched).map(plain))){
     check()
     const r=await host('append',{id:item.id,seq,rows:batch})
     seq=r.seq;rev+=batch.length;state.rev=rev;save()
    }
   }
   const outgoing=rows.slice(rev).map((row,i)=>({...plain(row),id:stable(state.remote+'-'+(rev+i)+'-'+row.id)}))
   for(const batch of batches(outgoing)){
    check()
    const result=await cloud('/rest/v1/rpc/dragon_append',{p_chat:state.remote,p_title:(state.fork?'Cópia · ':'')+data.title,p_revision:rev,p_items:batch})
    if(result!==rev+batch.length)throw Error('race')
    rev=result;state.rev=rev;save()
   }
   state.rev=rev;state.updated=item.updated;count+=!!rev
  }catch{failed++}
 }
 check();save()
 return {count,failed,conflicts,delayed}
}
