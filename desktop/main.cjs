const {app, BrowserWindow,globalShortcut,ipcMain,session,clipboard,protocol,net,systemPreferences,Tray,Menu,nativeImage}=require('electron')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util'),run=promisify(execFile)
const path=require('node:path'),{pathToFileURL}=require('node:url')
const win32=process.platform==='win32',mac=process.platform==='darwin'
const base='boltz://app/'
let win,indicator,hotkey,target,tray,serial=0,rendererState="idle",rendererNeedsReload=false
function resetWindowsRenderer(){
 rendererState="idle";target=null;serial++
 if(indicator&&!indicator.isDestroyed())indicator.hide()
}
function showEditor(){
 if(!win||win.isDestroyed())return
 if(win.isMinimized())win.restore()
 win.show();win.focus()
 if(win32&&rendererNeedsReload){
  rendererNeedsReload=false
  // Recover only on a user action (hotkey, tray or second launch); never reload-loop.
  win.loadURL(base+"dictate.html").catch(()=>{rendererNeedsReload=true;resetWindowsRenderer()})
 }
}
app.setName('Boltz')
if(!app.requestSingleInstanceLock()){app.quit()}else{
app.on('second-instance',()=>{if(win32)showEditor();else win?.show()})
protocol.registerSchemesAsPrivileged([{scheme:'boltz',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}])
const ps=(script)=>run(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:6000})
const foreground='Add-Type -Name Focus -Namespace BZ -MemberDefinition \'[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();\'; [BZ.Focus]::GetForegroundWindow().ToInt64()'
async function focusId(){
 try{
  let result
  if(win32)result=await ps(foreground)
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
 session.defaultSession.setPermissionCheckHandler((wc,perm,origin)=>perm==='media'&&origin.startsWith('boltz://app'))
 win=new BrowserWindow({width:760,height:780,minWidth:360,minHeight:510,backgroundColor:'#090a11',icon:path.join(__dirname,'web/icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
 win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 if(win32){
  // Any renderer restart invalidates captured paste targets and removes the old listening indicator.
  win.webContents.on('did-start-loading',()=>{rendererNeedsReload=false;resetWindowsRenderer()})
  win.webContents.on('render-process-gone',()=>{rendererNeedsReload=true;resetWindowsRenderer()})
 }
 indicator=new BrowserWindow({show:false,width:200,height:48,frame:false,alwaysOnTop:true,focusable:false,skipTaskbar:true,resizable:false,backgroundColor:'#1f1936',webPreferences:{sandbox:true}})
 indicator.setIgnoreMouseEvents(true)
 const {workArea:r}=require('electron').screen.getPrimaryDisplay()
 indicator.setPosition(Math.round(r.x+r.width/2-100),r.y+r.height-90)
 indicator.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<body style="margin:0;color:white;text-align:center;font:16px/48px system-ui;background:#1f1936"><span style="color:#b6a5ff">●</span> Boltz · Listening</body>'))
 const toggle=()=>{
  if(!win||win.isDestroyed())return
  if(rendererState==='ready'){
   rendererState='starting'
   target={id:++serial,focus:win.isFocused()?null:focusId()}
   win.webContents.send('toggle',target.id)
  }else if(rendererState==='recording'){
   rendererState='finishing'
   win.webContents.send('toggle',null)
  }else if(win32&&['idle','loading','failed'].includes(rendererState)){
   // A not-ready shortcut opens real setup/retry UI instead of silently doing nothing.
   // It never starts recording or captures a paste target during onboarding/recovery.
   showEditor()
  }
 }
 const candidates=['CommandOrControl+Shift+Space','CommandOrControl+Alt+B']
 if(win32)candidates.push('CommandOrControl+Alt+Shift+B')
 hotkey=candidates.find(key=>{
  if(!win32)return globalShortcut.register(key,toggle)
  try{return globalShortcut.register(key,toggle)}catch{return false}
 })
 const shortcutLabel=hotkey?.replace('CommandOrControl',mac?'Cmd':'Ctrl')||'Shortcut unavailable'
 ipcMain.on('shortcut',e=>{e.returnValue=shortcutLabel})
 if(win32){
  // A native tray entry gives users a reliable way to open the editor and find
  // the actual registered accelerator (including if Windows reserves all of them).
  // Closing the main window still quits Boltz; no silent background recording.
  try{
   const icon=nativeImage.createFromPath(path.join(__dirname,'web/icon.png'))
   if(!icon.isEmpty()){
    tray=new Tray(icon.resize({width:32,height:32}))
    tray.setToolTip(hotkey?'Boltz · '+shortcutLabel:'Boltz · Shortcut unavailable')
    tray.setContextMenu(Menu.buildFromTemplate([
     {label:'Open Boltz',click:showEditor},
     {label:hotkey?'Global shortcut: '+shortcutLabel:'No global shortcut available · Open Boltz to dictate',enabled:false},
     {type:'separator'},
     {label:'Quit Boltz',click:()=>app.quit()}
    ]))
    tray.on('click',showEditor)
   }
  }catch{try{tray?.destroy()}catch{}tray=null}
 }
 ipcMain.on('mode',(e,value)=>{
  if(e.sender!==win.webContents)return
  if(['idle','loading','failed','ready','starting','recording','finishing'].includes(value))rendererState=value
  if(value==='recording')indicator.showInactive();else indicator.hide()
 })
 ipcMain.handle('paste',async(e,s,id)=>{
  if(e.sender!==win.webContents||typeof s!=='string'||!s.trim()||!target||id!==target.id)return 'Transcript ready'
  const captured=target
  target=null
  const before=await captured.focus
  // A newer recording may begin while the old focus lookup is pending.
  if(captured.id!==serial)return 'Transcript ready · Copy manually'
  const current=before&&!win.isFocused()?await focusId():null
  if(captured.id!==serial)return 'Transcript ready · Copy manually'
  clipboard.writeText(s)
  if(!before||win.isFocused()||before!==current)return 'Copied. Paste manually in your intended app.'
  try{
   if(win32){
    // Recheck focus in the *same* native process that sends Ctrl+V. A
    // separate PowerShell startup could otherwise paste into another window.
    if(!/^[1-9][0-9]{0,19}$/.test(before))return 'Copied · Paste manually'
    const result=await ps(foreground.replace('; [BZ.Focus]::GetForegroundWindow().ToInt64()',';')+' Add-Type -AssemblyName System.Windows.Forms; if ([BZ.Focus]::GetForegroundWindow().ToInt64() -ne '+before+') { "BOLTZ_FOCUS_CHANGED" } else { [System.Windows.Forms.SendKeys]::SendWait("^v"); "BOLTZ_PASTE_REQUESTED" }')
    if(!result.stdout.includes('BOLTZ_PASTE_REQUESTED'))return 'Copied. Paste manually in your intended app.'
   }
   else if(mac)await run('/usr/bin/osascript',['-e','tell application "System Events" to keystroke "v" using command down'])
   else await run('xdotool',['key','--clearmodifiers','ctrl+v'])
   return 'Paste requested · Transcript copied'
  }catch{return 'Copied · Paste manually or check accessibility permission'}
 })
 win.on('closed',()=>app.quit())
 if(mac&&systemPreferences.getMediaAccessStatus('microphone')==='not-determined')await systemPreferences.askForMediaAccess('microphone')
 try{await win.loadURL(base+'dictate.html')}catch(error){if(!win32)throw error;rendererNeedsReload=true;resetWindowsRenderer()}
})
app.on('will-quit',()=>{globalShortcut.unregisterAll();if(win32&&tray&&!tray.isDestroyed())tray.destroy()})
}
