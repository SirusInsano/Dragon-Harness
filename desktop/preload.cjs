const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('device',Object.freeze({
  read:()=>ipcRenderer.invoke('restore'),
  save:data=>ipcRenderer.invoke('save',data),
  list:()=>ipcRenderer.invoke('local-list'),
  preview:id=>ipcRenderer.invoke('local-preview',id),
  complete:args=>ipcRenderer.invoke('complete',args),
  platform:process.platform
}))