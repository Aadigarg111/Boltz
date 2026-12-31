const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('boltz',{
 shortcut:ipcRenderer.sendSync('shortcut'),
 controls:ipcRenderer.sendSync("controls"),
 choose:label=>ipcRenderer.invoke("choose",label),
 action:fn=>ipcRenderer.on("action",(_,type)=>fn(type)),
 shortcutStatus:fn=>ipcRenderer.on("shortcut-status",(_,label)=>fn(label)),
 toggle:fn=>ipcRenderer.on('toggle',(_event,id)=>fn(id)),
 level:value=>ipcRenderer.send('level',value),
 mode:value=>ipcRenderer.send('mode',value),
 paste:(text,id)=>ipcRenderer.invoke('paste',text,id)
})
