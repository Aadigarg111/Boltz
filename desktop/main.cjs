const {app, BrowserWindow,globalShortcut,ipcMain,session,clipboard,protocol,net,systemPreferences,Notification}=require('electron')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util'),run=promisify(execFile)
const path=require('node:path'),{pathToFileURL}=require('node:url')
const win32=process.platform==='win32',mac=process.platform==='darwin'
const base='boltz://app/'
let win,indicator,hotkey,target,started=false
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
 win=new BrowserWindow({width:760,height:780,minWidth:360,minHeight:510,backgroundColor:'#f7f6ff',icon:path.join(__dirname,'web/icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
 win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 indicator=new BrowserWindow({show:false,width:200,height:48,frame:false,alwaysOnTop:true,focusable:false,skipTaskbar:true,resizable:false,backgroundColor:'#1f1936',webPreferences:{sandbox:true}})
 indicator.setIgnoreMouseEvents(true)
 const {workArea:r}=require('electron').screen.getPrimaryDisplay()
 indicator.setPosition(Math.round(r.x+r.width/2-100),r.y+r.height-90)
 indicator.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<body style="margin:0;color:white;text-align:center;font:16px/48px system-ui;background:#1f1936"><span style="color:#b6a5ff">●</span> Boltz · Listening</body>'))
 const toggle=()=>{if(!started){target=win.isFocused()?null:focusId()}win.webContents.send('toggle')}
 hotkey=['CommandOrControl+Shift+Space','CommandOrControl+Alt+B'].find(key=>globalShortcut.register(key,toggle))
 ipcMain.on('shortcut',e=>{e.returnValue=hotkey?.replace('CommandOrControl',mac?'Cmd':'Ctrl')||'Shortcut unavailable'})
 ipcMain.on('listening',(e,value)=>{
  started=!!value
  if(started)indicator.showInactive();else indicator.hide()
 })
 ipcMain.handle('paste',async(e,s)=>{
  if(e.sender!==win.webContents||typeof s!=='string'||!s.trim()||!target)return 'Transcript ready'
  const before=await target;target=null
  clipboard.writeText(s)
  if(!before||win.isFocused()||before!==await focusId())return 'Copied. Paste manually in your intended app.'
  try{
   if(win32)await ps('Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("^v")')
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
