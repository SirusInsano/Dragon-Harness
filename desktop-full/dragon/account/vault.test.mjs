import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {tick,link} from './model-vault.mjs'
import {snapshot} from './model-profile.mjs'
const root=mkdtempSync(join(tmpdir(),'dragon-vault-test-'))
let row
async function cloud(route,b){
 if(!b)return row?[row]:[]
 if(b.p_base!==(row?.revision||0))return -1
 row=b.p_payload?{revision:b.p_base+1,payload:b.p_payload}:null
 return row?.revision||0
}
const key=(home,value)=>writeFileSync(join(home,'.credentials.yaml'),JSON.stringify({version:1,refs:{TESTPROV_API_KEY:value,LOCAL_SECRET:'stay-local'},records:{}}))
function profile(name,source){
 const p=join(root,name),dir=join(p,'profiles/desktop')
 mkdirSync(dir,{recursive:true})
 const providers=source?{testprov:{api:'openai-completions',models:[{id:'s1',contextWindow:12345}],baseURL:'https://example.org/v1',apiKeyEnv:'TESTPROV_API_KEY'}}:{}
 writeFileSync(join(dir,'cordis.patch.yml'),JSON.stringify([{id:'llm-pi-ai',config:{providers}},{id:'ui-theme',config:{preference:source?'dark':'light'}},{id:'mcp-manager',config:{servers:{local:name}}}]))
 if(source)key(p,'test-key-01')
 return p
}
try{
 const a=profile('sender',true),b=profile('receiver',false)
 const opts={uid:'A',pass:'test-only-secret-phrase-98765',cloud,confirm:async()=>true,check(){}}
 let src=await link({...opts,home:a,mode:'create'})
 assert(!/test-key|example.org|LOCAL_SECRET|test-only-secret/.test(row.payload))
 await assert.rejects(link({...opts,home:b,mode:'receive',pass:'wrong password 12345'}),/unlock/)
 await assert.rejects(link({...opts,uid:'B',home:b,mode:'receive'}),/unlock/)
 const original=row.payload
 row.payload=original.replace(/"body":"./,s=>s.slice(0,-1)+(s.endsWith('A')?'B':'A'))
 await assert.rejects(link({...opts,home:b,mode:'receive'}),/unlock/)
 row.payload=original
 let dest=await link({...opts,home:b,mode:'receive'})
 assert.deepEqual(snapshot(b),snapshot(a))
 assert(!readFileSync(join(b,'.credentials.yaml'),'utf8').includes('stay-local'))
 assert(readFileSync(join(b,'profiles/desktop/cordis.patch.yml'),'utf8').includes('receiver'))
 key(a,'test-key-02')
 src=await tick({...opts,home:a,state:src})
 dest=await tick({...opts,home:b,state:dest})
 assert.equal(snapshot(b).refs.TESTPROV_API_KEY,'test-key-02')
 key(b,'local-change')
 key(a,'test-key-03')
 src=await tick({...opts,home:a,state:src})
 await assert.rejects(tick({...opts,home:b,state:dest}),/conflict/)
 assert.equal(snapshot(b).refs.TESTPROV_API_KEY,'local-change')
 await link({...opts,home:a,mode:'delete'})
 assert.equal(row,null)
 console.log('PASS vault, wrong password, isolation, tamper, private refs, rotation, conflict, delete')
}finally{rmSync(root,{recursive:true,force:true})}
