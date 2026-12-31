const {app, BrowserWindow,globalShortcut,ipcMain,session,clipboard,protocol,net,systemPreferences,Tray,Menu,screen,nativeImage}=require('electron')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util'),run=promisify(execFile)
const path=require('node:path'),{pathToFileURL}=require('node:url')
const win32=process.platform==='win32',mac=process.platform==='darwin'
const base='boltz://app/'
let tray,win,indicator,hotkey,target,serial=0,rendererState="idle"
app.setName('Boltz')
if(!app.requestSingleInstanceLock()){app.quit()}else{
app.on('second-instance',()=>{win?.show()})
protocol.registerSchemesAsPrivileged([{scheme:'boltz',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}])
const fs=require('node:fs'),gestures=require('./gesture.cjs')
const input=win32?require('./windows.cjs'):null
async function focusId(){
 try{
  let result
  if(win32)return input.focus()
  else if(mac)result=await run('/usr/bin/osascript',['-e','tell application "System Events" to get unix id of first application process whose frontmost is true'])
  else if(!process.env.WAYLAND_DISPLAY)result=await run('xdotool',['getactivewindow'])
  return result?.stdout.trim()
 }catch{return null}
}
app.whenReady().then(async()=>{
 protocol.handle('boltz',req=>{
  const u=new URL(req.url),p=u.pathname.slice(1)
  if(u.host!=='app'||! /^(models\/)?[\w.-]+$/.test(p)||p.includes('..'))return new Response('',{status:403})
  return net.fetch(pathToFileURL(path.join(__dirname,'web',p)).href)
 })
 session.defaultSession.setPermissionRequestHandler((wc,perm,cb,details)=>cb(wc===win?.webContents&&wc.getURL().startsWith(base)&&perm==='media'&&!details.mediaTypes?.includes('video')))
 session.defaultSession.setPermissionCheckHandler((wc,perm,origin)=>perm==='media'&&wc===win?.webContents&&(origin==='boltz://app'||origin.startsWith(base)))
 win=new BrowserWindow({width:760,height:780,minWidth:360,minHeight:510,backgroundColor:'#090a0d',icon:path.join(__dirname,'web/icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,autoplayPolicy:'no-user-gesture-required',backgroundThrottling:false}})
 win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 indicator=new BrowserWindow({show:false,width:212,height:50,frame:false,transparent:true,alwaysOnTop:true,focusable:false,skipTaskbar:true,resizable:false,hasShadow:false,webPreferences:{sandbox:true,preload:path.join(__dirname,'meter.cjs'),backgroundThrottling:false}})
 const prefsPath=path.join(app.getPath('userData'),'controls.json')
 let prefs={}
 try{prefs=JSON.parse(fs.readFileSync(prefsPath,'utf8'))||{}}catch{}
 function save(){try{fs.writeFileSync(prefsPath,JSON.stringify(prefs))}catch{}}
 const {workArea:r}=screen.getPrimaryDisplay()
 if(Number.isInteger(prefs.x)&&Number.isInteger(prefs.y)&&screen.getAllDisplays().some(({workArea:w})=>prefs.x>=w.x&&prefs.y>=w.y&&prefs.x+212<=w.x+w.width&&prefs.y+50<=w.y+w.height)){
  indicator.setPosition(prefs.x,prefs.y)
 }else indicator.setPosition(Math.round(r.x+r.width/2-106),r.y+r.height-90)
 indicator.on('moved',()=>{[prefs.x,prefs.y]=indicator.getPosition();save()})
 let watcher,barDown=null,notice='',noticeTimer,quitting=false,pasting=false
 let selected=win32&&Object.hasOwn(input.choices,prefs.shortcut)?prefs.shortcut:'Ctrl + Win'
 function paint(){
  if(!indicator||indicator.isDestroyed())return
  const busy=['starting','recording','finishing'].includes(rendererState)
  const label={starting:'Opening mic…',recording:'Listening',finishing:'Finishing…',ready:notice||'Hold or tap',failed:'Open Boltz'}[rendererState]||'Loading…'
  indicator.webContents.send('bar-state',rendererState,label)
  if(busy||notice||(win32&&prefs.bar!==false))indicator.showInactive()
  else indicator.hide()
 }
 function alertBar(text){
  notice=text;paint();clearTimeout(noticeTimer)
  noticeTimer=setTimeout(()=>{notice='';paint()},4000)
 }
 function begin(focus){
  if(rendererState!=='ready'||pasting||win.isDestroyed())return false
  rendererState='starting'
  notice=''
  target={id:++serial,focus:win.isFocused()?null:focus||focusId()}
  watcher?.active(true)
  win.webContents.send('toggle',target.id)
  paint()
  return true
 }
 function finish(){
  if(!['starting','recording'].includes(rendererState))return
  rendererState='finishing';win.webContents.send('action','finish');paint()
 }
 function cancel(){
  target=null;serial++;barDown=null
  win.webContents.send('action','cancel')
 }
 const gesture=gestures({begin,finish,cancel})
 function dispatch(type,id){
  if(type==='esc'){
   if(gesture.active())gesture.handle('esc')
   else if(['starting','recording','finishing'].includes(rendererState))cancel()
  }else if((type==='tap'||type==='down')&&!gesture.active()&&rendererState==='recording')finish()
  else gesture.handle(type,id)
 }
 function listen(){
  watcher?.close()
  watcher=input.watch(selected,(type,id)=>{
   if(type==='ready'){watcher?.active(['starting','recording','finishing'].includes(rendererState));win.webContents.send('shortcut-status',selected)}
   else if(type==='unavailable'){
    dispatch('esc');alertBar('Shortcut offline')
    win.webContents.send('shortcut-status','Shortcut unavailable. Use the bar or Ctrl + Shift + Space.')
   }else dispatch(type,id)
  })
 }
 hotkey=['CommandOrControl+Shift+Space','CommandOrControl+Alt+B'].find(key=>globalShortcut.register(key,()=>dispatch('tap')))
 ipcMain.on('shortcut',e=>{e.returnValue=hotkey?.replace('CommandOrControl',mac?'Cmd':'Ctrl')||'Shortcut unavailable'})
 ipcMain.on('controls',e=>{e.returnValue=win32&&e.sender===win.webContents?{selected,choices:Object.keys(input.choices)}:null})
 ipcMain.handle('choose',(e,label)=>{
  if(e.sender!==win.webContents||!win32||rendererState!=='ready'||!Object.hasOwn(input.choices,label))return false
  prefs.shortcut=selected=label;save();listen();return true
 })
 ipcMain.on('bar',(e,type)=>{
  if(e.sender!==indicator.webContents)return
  if(type==='open')return win.show()
  if(type==='esc')return dispatch('esc')
  if(type==='finish')return dispatch('tap')
  if(type==='press'&&rendererState==='ready'){
   barDown=Date.now();dispatch('down')
  }
  if(type==='release'&&barDown!==null){
   if(Date.now()-barDown<260)dispatch('lock')
   barDown=null;dispatch('up')
  }
 })
 ipcMain.on('level',(e,level)=>{
  if(e.sender===win.webContents&&rendererState==='recording'&&Number.isFinite(level)&&level>=0&&level<=1)indicator.webContents.send('level',level)
 })
 ipcMain.on('mode',(e,value)=>{
  if(e.sender!==win.webContents||!['idle','loading','failed','ready','starting','recording','finishing'].includes(value))return
  rendererState=value
  watcher?.active(['starting','recording','finishing'].includes(value))
  if(value==='recording')indicator.webContents.send('level',null)
  if(value==='ready'||value==='failed'){gesture.handle('reset');barDown=null}
  paint()
 })
 ipcMain.handle('paste',async(e,s,id)=>{
  if(e.sender!==win.webContents||typeof s!=='string'||!s.trim()||!target||id!==target.id||pasting)return 'Transcript ready'
  const captured=target;target=null;pasting=true
  try{
   const before=await captured.focus
   if(captured.id!==serial)return 'Transcript ready'
   if(!before||win.isFocused()){alertBar('Open to copy');return 'Transcript ready in Boltz'}
   if(win32){
    if(!await input.paste(before,s))throw Error('Paste unavailable')
    return 'Paste requested · Original clipboard preserved'
   }
   const current=await focusId()
   if(captured.id!==serial||before!==current||win.isFocused())throw Error('Focus changed')
   clipboard.writeText(s)
   if(mac)await run('/usr/bin/osascript',['-e','tell application "System Events" to keystroke "v" using command down'])
   else await run('xdotool',['key','--clearmodifiers','ctrl+v'])
   return 'Paste requested · Transcript copied'
  }catch{
   alertBar('Open to copy')
   return 'Could not paste safely. Copy the transcript from Boltz.'
  }finally{pasting=false}
 })
 if(win32){
  tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'web/icon.png')).resize({width:20,height:20}))
  tray.setToolTip('Boltz · Voice typing')
  tray.on('click',()=>win.show())
  tray.setContextMenu(Menu.buildFromTemplate([
   {label:'Open Boltz',click:()=>win.show()},
   {label:'Show floating bar',type:'checkbox',checked:prefs.bar!==false,click:item=>{prefs.bar=item.checked;save();paint()}},
   {label:'Cancel dictation',click:()=>dispatch('esc')},
   {type:'separator'},{label:'Quit Boltz',click:()=>app.quit()}
  ]))
  win.on('close',e=>{if(!quitting){e.preventDefault();dispatch('esc');win.hide()}})
  app.on('before-quit',()=>{quitting=true;watcher?.close();tray?.destroy()})
 }
 win.on('closed',()=>app.quit())
 if(mac&&systemPreferences.getMediaAccessStatus('microphone')==='not-determined')await systemPreferences.askForMediaAccess('microphone')
 await indicator.loadFile(path.join(__dirname,'bar.html'))
 await win.loadURL(base+'dictate.html')
 if(win32)listen()
 paint()
})
app.on('will-quit',()=>globalShortcut.unregisterAll())
}
