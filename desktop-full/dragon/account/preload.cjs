const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('account',{pair:process.argv.includes('--pair-tab'),call:(op,data)=>ipcRenderer.invoke('dragon-account:action',op,data)})
