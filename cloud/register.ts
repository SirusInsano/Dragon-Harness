// No real email is accepted or confirmed here. The login name is an internal alias.
const headers={'Content-Type':'application/json','Cache-Control':'no-store',
 'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info',
 'Access-Control-Allow-Methods':'POST, OPTIONS'}
const reply=(status:number,code:string)=>new Response(JSON.stringify({code}),{status,headers})
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return reply(400,'invalid')
 const max=2048
 if(Number(req.headers.get('content-length'))>max)return reply(413,'invalid')
 try{
  let length=0,raw=''
  const decoder=new TextDecoder()
  for await(const part of req.body!){
   length+=part.length
   if(length>max)return reply(413,'invalid')
   raw+=decoder.decode(part,{stream:true})
  }
  const {name,password}=JSON.parse(raw+decoder.decode())
  if(typeof name!=='string'||!/^[a-z][a-z0-9_]{3,30}$/.test(name)||typeof password!=='string'||password.length<12||new TextEncoder().encode(password).length>72)return reply(400,'invalid')
  const base=Deno.env.get('SUPABASE_URL')!
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const post=(path:string,body:unknown)=>fetch(base+path,{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},body:JSON.stringify(body)})
  const addr=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown'
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key+'|'+addr))
  const slot=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
  const limit=await post('/rest/v1/rpc/dragon_allow_registration',{p_slot:slot})
  if(!limit.ok)return reply(503,'unavailable')
  if(await limit.json()!==true)return reply(429,'wait')
  const res=await post('/auth/v1/admin/users',{email:name+'@accounts.dragon.invalid',password,email_confirm:true})
  if(res.ok)return reply(201,'created')
  return res.status===422||res.status===400?reply(409,'unavailable_name'):reply(503,'unavailable')
 }catch{return reply(400,'invalid')}
})
