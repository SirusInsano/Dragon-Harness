const {app,BrowserWindow,ipcMain,safeStorage,Menu,session}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
const {pathToFileURL}=require('node:url')
const local=require('./local.cjs')
const file=path.join(__dirname,'index.html'),url=pathToFileURL(file).href
app.setName('Dragon Harness')
const custom=app.commandLine.getSwitchValue('user-data-dir')
const root=custom||((process.platform==='win32'&&fs.existsSync('F:/DragonHarness/profile'))?'F:/DragonHarness/cloud-client':path.join(app.getPath('appData'),'DragonHarnessCloud'))
app.setPath('userData',root)
app.setPath('sessionData',root)
app.commandLine.appendSwitch('disable-background-networking')
let win
if(!app.requestSingleInstanceLock()){app.quit()}else{
app.on('second-instance',()=>{win?.restore();win?.show();win?.focus()})
app.whenReady().then(()=>{
 const data=path.join(app.getPath('userData'),'cloud.bin')
 const handle=(name,fn)=>ipcMain.handle(name,(event,arg)=>{
   if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==url)throw Error('invalid')
   return fn(arg)
 })
 handle('restore',()=>{
   try{return JSON.parse(safeStorage.decryptString(fs.readFileSync(data)))}catch{return null}
 })
 handle('save',arg=>{
   if(!arg){fs.rmSync(data,{force:true});return true}
   if(!safeStorage.isEncryptionAvailable())return false
   const text=JSON.stringify(arg)
   if(text.length>32768)throw Error('invalid')
   fs.writeFileSync(data+'.tmp',safeStorage.encryptString(text),{mode:0o600})
   fs.renameSync(data+'.tmp',data)
   return true
 })
 handle('local-list',local.list)
 handle('local-preview',local.preview)
 handle('complete',async({base,model,key,messages})=>{
   const endpoint=new URL(base.replace(/\/+$/,'')+'/chat/completions')
   if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!key||!model)return {error:'Confira o provedor, o modelo e a chave.'}
   try{
     const response=await fetch(endpoint,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},redirect:'error',
       body:JSON.stringify({model,messages,stream:false}),signal:AbortSignal.timeout(240000)})
     if(!response.ok)return {error:'O provedor retornou HTTP '+response.status+'. Confira a chave, a cota e o tamanho da conversa.'}
     const text=(await response.json()).choices?.[0]?.message?.content
     return typeof text==='string'&&text.trim()?{text}:{error:'O modelo não devolveu texto.'}
   }catch{return {error:'O provedor não respondeu. A pergunta permanece no histórico.'}}
 })
 session.defaultSession.setPermissionRequestHandler((_wc,_perm,reply)=>reply(false))
 session.defaultSession.setPermissionCheckHandler(()=>false)
 if(process.platform!=='darwin')Menu.setApplicationMenu(null)
 win=new BrowserWindow({show:!app.commandLine.hasSwitch('qa-hidden'),width:1160,height:790,minWidth:650,minHeight:500,backgroundColor:'#141618',title:'Dragon Harness',icon:path.join(__dirname,'dragon.ico'),
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false}})
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.on('closed',()=>{win=null})
 require('./remote.cjs').install({win,root,handle,safeStorage})
 win.loadFile(file)
})
app.on('window-all-closed',()=>app.quit())
}
