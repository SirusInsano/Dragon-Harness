import {app} from 'electron'
import {join,delimiter} from 'node:path'
import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {homedir} from 'node:os'
import yaml from 'yaml'
const root=import.meta.dirname
const user=app.commandLine.getSwitchValue('user-data-dir')
const base=user||join(app.getPath('appData'),'DragonHarness')
const profile=join(base,'profile')
const runtime=join(process.resourcesPath,'primary-runtime')
const env=process.env
Object.assign(env,{DSH_HOME:profile,DRAGON_HARNESS:'1',DSH_DESKTOP_USER_DATA_DIR:join(base,'desktop'),DSH_DESKTOP_PRIMARY_RUNTIME_DIR:runtime,DSH_DESKTOP_DSH_DIR:root,DSH_DESKTOP_PNPM_ENTRY:join(runtime,'dependencies/pnpm/bin/pnpm.mjs'),DSH_DESKTOP_OPEN_DEVTOOLS:'0',DRAGON_LINUX_KEEP_READY:'0'})
delete env.DSH_DESKTOP_HOST_INSPECT_PORT
delete env.DSH_DESKTOP_DEV_APP
env.PATH=[join(runtime,'dependencies/node/bin'),join(homedir(),'.local/bin'),join(homedir(),'.agy/bin'),...(process.platform==='darwin'?['/opt/homebrew/bin','/usr/local/bin']:[]),env.PATH].filter(Boolean).join(delimiter)
const profiles=join(profile,'profiles/desktop'),settings=join(profiles,'cordis.patch.yml')
for(const p of [profiles,env.DSH_DESKTOP_USER_DATA_DIR,...['mobile-private','Conversas','Antigravity','Mobile','DragonMind','Entregas','Skills'].map(x=>join(base,x))])mkdirSync(p,{recursive:true,mode:0o700})
app.setPath('userData',env.DSH_DESKTOP_USER_DATA_DIR)
app.setPath('sessionData',env.DSH_DESKTOP_USER_DATA_DIR)
process.chdir(base)
const provider=(apiKeyEnv,baseURL,model)=>({apiKeyEnv,api:'openai-completions',baseURL,models:[model]})
const defaults=[
 {id:'ui-theme',config:{preference:'dark'}},
 {id:'ui-settings-account',name:'@deepseek-ai/dsh-client-ui-settings-account',config:{version:1,step:'done',purpose:null,process:'standard',completion:'skipped',usage:'compact',developerTools:false}},
 {id:'ui-chat',name:'@deepseek-ai/dsh-client-ui-chat',config:{transcriptView:'standard',performanceUsage:'compact'}},
 {id:'ui-settings-general',name:'@deepseek-ai/dsh-client-ui-settings-general',config:{welcomeNoticeVersion:'2026-09-28.1'}},
 {id:'llm-pi-ai',config:{providers:{
  milion:provider('MILION_API_KEY','https://100milionseek.top/v1',{id:'deepseek-v4.1-flash-free',name:'deepseek-v4.1-flash-free',contextWindow:198000,maxTokens:65536}),
  subq:provider('SUBQ_API_KEY','https://api.subq.ai/v1',{id:'subq-savant-1.4',name:'SubQ Savant 1.4',contextWindow:4000000,maxTokens:128000,input:['text','image'],reasoningEfforts:{low:'low',high:'high',max:'max'},compat:{supportsReasoningEffort:true,thinkingFormat:'openai',supportsStore:false,supportsDeveloperRole:false,maxTokensField:'max_tokens'}})
 }}}
]
const plugins={'dragon-recall':'recall/plugin.mjs','dragon-browser-media':'browser/media.mjs','dragon-mobile':'mobile/mobile-v2.mjs','dragon-antigravity':'antigravity/host.mjs'}
const fresh=!existsSync(settings)
const rows=fresh?defaults:yaml.parse(readFileSync(settings,'utf8'))
let modified=fresh
for(const [id,f] of Object.entries(plugins)){
 const name=join(root,'dragon',f)
 const old=rows.flatMap(row=>row.insert||[]).find(p=>p.id===id)
 if(!old){rows.push({insert:[{id,name}]});modified=true}
 else if(old.name!==name){old.name=name;modified=true}
}
if(modified){
 const tmp=settings+'.'+process.pid
 writeFileSync(tmp,yaml.stringify(rows),{flag:'wx',mode:0o600})
 renameSync(tmp,settings)
}
try {await import('./lib/main.js')}
catch(e){
 if(!user)throw e
 writeFileSync(join(base,'launch-error.log'),String(e.stack),{mode:0o600})
 app.exit(1)
}
