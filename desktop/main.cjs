const {app, BrowserWindow,globalShortcut,ipcMain,session,clipboard,protocol,net,systemPreferences,Notification}=require('electron')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util'),run=promisify(execFile)
const path=require('node:path'),{pathToFileURL}=require('node:url')
const win32=process.platform==='win32',mac=process.platform==='darwin'
const base='boltz://app/'
let win,indicator,hotkey,target,serial=0,rendererState="idle"
app.setName('Boltz')
if(!app.requestSingleInstanceLock()){app.quit()}else{
app.on('second-instance',()=>{win?.show()})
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
 win=new BrowserWindow({width:760,height:780,minWidth:360,minHeight:510,backgroundColor:'#090a0d',icon:path.join(__dirname,'web/icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
 win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 indicator=new BrowserWindow({show:false,width:200,height:48,frame:false,alwaysOnTop:true,focusable:false,skipTaskbar:true,resizable:false,backgroundColor:'#19162f',webPreferences:{sandbox:true,preload:path.join(__dirname,'meter.cjs')}})
 indicator.setIgnoreMouseEvents(true)
 const {workArea:r}=require('electron').screen.getPrimaryDisplay()
 indicator.setPosition(Math.round(r.x+r.width/2-100),r.y+r.height-90)
 indicator.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(`
  <style>body{margin:0;display:flex;gap:12px;padding:0 14px;align-items:center;color:white;font:600 14px/48px system-ui;background:linear-gradient(120deg,#282453,#19162f)}
  #waveform{display:flex;align-items:center;gap:2px}i{width:2px;height:3px;border-radius:4px;transition:height 55ms linear}</style>
  <body><div id="waveform"></div>Listening</body>`))
 ipcMain.on('level',(e,level)=>{
  if(e.sender===win?.webContents&&rendererState==='recording'&&Number.isFinite(level)&&level>=0&&level<=1){
   indicator.webContents.send('level',level)
  }
 })
 const toggle=()=>{
  if(!win||win.isDestroyed())return
  if(rendererState==='ready'){
   rendererState='starting'
   target={id:++serial,focus:win.isFocused()?null:focusId()}
   win.webContents.send('toggle',target.id)
  }else if(rendererState==='recording'){
   rendererState='finishing'
   win.webContents.send('toggle',null)
  }
 }
 hotkey=['CommandOrControl+Shift+Space','CommandOrControl+Alt+B'].find(key=>globalShortcut.register(key,toggle))
 ipcMain.on('shortcut',e=>{e.returnValue=hotkey?.replace('CommandOrControl',mac?'Cmd':'Ctrl')||'Shortcut unavailable'})
 ipcMain.on('mode',(e,value)=>{
  if(e.sender!==win.webContents)return
  if(['idle','loading','failed','ready','starting','recording','finishing'].includes(value))rendererState=value
  if(value==='recording'){indicator.webContents.send('level',null);indicator.showInactive()}else indicator.hide()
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
 await win.loadURL(base+'dictate.html')
})
app.on('will-quit',()=>globalShortcut.unregisterAll())
}
