const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('boltz',{
 shortcut:ipcRenderer.sendSync('shortcut'),
 toggle:fn=>ipcRenderer.on('toggle',()=>fn()),
 listening:value=>ipcRenderer.send('listening',value),
 paste:text=>ipcRenderer.invoke('paste',text)
})
