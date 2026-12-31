const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('boltz',{
 shortcut:ipcRenderer.sendSync('shortcut'),
 toggle:fn=>ipcRenderer.on('toggle',(_event,id)=>fn(id)),
 level:value=>ipcRenderer.send('level',value),
 mode:value=>ipcRenderer.send('mode',value),
 paste:(text,id)=>ipcRenderer.invoke('paste',text,id)
})
