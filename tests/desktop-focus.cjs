const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const {promisify}=require('node:util')
function harness(registerResult=()=>true){
 const handlers={},events={},appEvents={},sent=[],scripts=[],copies=[],attempted=[],windows=[]
 let shortcut,ready,focus='100',nativeFocus='100',tray,quitCalls=0,unregistered=0
 class BrowserWindow {
  constructor(){
   this.events={};this.webEvents={};this.loads=[];this.shown=0;this.restored=0;this.focused=0;this.visible=false;this.minimized=false
   this.webContents={on:(k,f)=>this.webEvents[k]=f,setWindowOpenHandler(){},send:(...a)=>sent.push(a)}
   windows.push(this)
  }
  isFocused(){return false} isDestroyed(){return false} isMinimized(){return this.minimized}
  show(){this.shown++} focus(){this.focused++} restore(){this.restored++;this.minimized=false}
  on(k,f){this.events[k]=f} setPosition(){} setIgnoreMouseEvents(){}
  loadURL(url){this.loads.push(url);return Promise.resolve()} showInactive(){this.visible=true} hide(){this.visible=false}
 }
 class Tray{
  constructor(image){this.image=image;this.events={};this.destroyed=false;tray=this}
  setToolTip(t){this.tooltip=t} setContextMenu(menu){this.menu=menu} on(k,f){this.events[k]=f}
  isDestroyed(){return this.destroyed} destroy(){this.destroyed=true}
 }
 const electron={
  app:{setName(){},requestSingleInstanceLock:()=>true,on:(k,f)=>appEvents[k]=f,whenReady:()=>({then:f=>{ready=f()}}),quit(){quitCalls++}},
  BrowserWindow,globalShortcut:{register:(k,f)=>{attempted.push(k);const success=registerResult(k);if(success)shortcut=f;return success},unregisterAll(){unregistered++}},
  ipcMain:{on:(k,f)=>events[k]=f,handle:(k,f)=>handlers[k]=f},
  session:{defaultSession:{setPermissionRequestHandler(){},setPermissionCheckHandler(){}}},
  clipboard:{writeText:t=>copies.push(t)},protocol:{registerSchemesAsPrivileged(){},handle(){}},screen:{getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:100,height:100}})},
  Tray,Menu:{buildFromTemplate:items=>items},nativeImage:{createFromPath:()=>({isEmpty:()=>false,resize:size=>size})}
 }
 function execFile(_file,args,_opts,cb){
  const script=args.at(-1);scripts.push(script)
  let stdout=focus
  if(script.includes('BOLTZ_PASTE_REQUESTED'))stdout=script.includes('-ne '+nativeFocus+')')?'BOLTZ_PASTE_REQUESTED':'BOLTZ_FOCUS_CHANGED'
  queueMicrotask(()=>cb(null,stdout,''))
 }
 execFile[promisify.custom]=(...a)=>new Promise(resolve=>execFile(...a,(_e,stdout,stderr)=>resolve({stdout,stderr})))
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../desktop/main.cjs'),'utf8'),{
  require:k=>k==='electron'?electron:k==='node:child_process'?{execFile}:require(k),
  process:{platform:'win32',env:{SystemRoot:'C:\\Windows'}},__dirname:path.join(__dirname,'../desktop')
 })
 return {ready,events,handlers,appEvents,sent,scripts,copies,attempted,windows,get shortcut(){return shortcut},get tray(){return tray},
  setFocus(v){focus=v},setNativeFocus(v){nativeFocus=v},get quitCalls(){return quitCalls},get unregistered(){return unregistered}}
}
;(async()=>{
 // Registration errors and occupied accelerators must not abort launch.
 const tested=harness(k=>{
  if(k==='CommandOrControl+Shift+Space')throw Error('accelerator unavailable')
  if(k==='CommandOrControl+Alt+B')return false
  return true
 })
 await tested.ready
 const {events,handlers,sent,scripts,copies,attempted,windows,shortcut,tray,appEvents}=tested,[window,indicator]=windows
 const event={sender:window.webContents},mode=s=>events.mode(event,s)
 assert.deepEqual(attempted,['CommandOrControl+Shift+Space','CommandOrControl+Alt+B','CommandOrControl+Alt+Shift+B'])
 const label={};events.shortcut(label);assert.equal(label.returnValue,'Ctrl+Alt+Shift+B')
 assert.match(tray.tooltip,/Ctrl\+Alt\+Shift\+B/);assert.match(tray.menu[1].label,/Ctrl\+Alt\+Shift\+B/);assert.equal(tray.menu[1].enabled,false)
 window.minimized=true;mode('loading');shortcut()
 assert.equal(window.restored,1,'not-ready hotkey restores the editor')
 assert.equal(window.shown,1);assert.equal(window.focused,1);assert.equal(sent.length,0,'loading must not start dictation')
 mode('failed');shortcut();assert.equal(window.shown,2);assert.equal(sent.length,0,'failed state opens retry UI only')
 tray.menu[0].click();tray.events.click();appEvents['second-instance']()
 assert.equal(window.shown,5,'tray menu, tray click and second instance open editor')
 mode('ready');shortcut();const first=sent.at(-1)[1]
 shortcut();assert.equal(sent.length,1,'ignore second hotkey during microphone startup')
 mode('recording');assert.equal(indicator.visible,true);shortcut();assert.equal(sent.at(-1)[1],null)
 shortcut();assert.equal(sent.length,2,'ignore new hotkey while finishing')
 mode('ready');shortcut();const second=sent.at(-1)[1]
 assert.notEqual(first,second)
 assert.equal(await handlers.paste(event,'stale',first),'Transcript ready')
 assert.equal(copies.length,0,'stale session cannot overwrite clipboard')
 mode('recording');shortcut();mode('ready')
 tested.setNativeFocus('200')
 assert.match(await handlers.paste(event,'valid',second),/Paste manually/)
 assert.equal(copies.at(-1),'valid')
 assert.ok(scripts.at(-1).includes('GetForegroundWindow().ToInt64() -ne 100'),'native recheck uses captured window')
 tested.setFocus('100');tested.setNativeFocus('100');shortcut();const third=sent.at(-1)[1]
 mode('recording');shortcut();mode('ready')
 assert.match(await handlers.paste(event,'correct window',third),/Paste requested/)
 assert.equal(copies.at(-1),'correct window')
 // Crash while listening must remove indicator and invalidate the old target.
 shortcut();const fourth=sent.at(-1)[1];mode('recording');assert.equal(indicator.visible,true)
 window.webEvents['render-process-gone']();assert.equal(indicator.visible,false)
 assert.equal(await handlers.paste(event,'stale after crash',fourth),'Transcript ready')
 assert.equal(copies.length,2)
 const oldLoads=window.loads.length,oldSent=sent.length
 shortcut();assert.equal(window.loads.length,oldLoads+1,'first user action reloads the crashed editor')
 assert.equal(window.loads.at(-1),'boltz://app/dictate.html');assert.equal(sent.length,oldSent)
 shortcut();assert.equal(window.loads.length,oldLoads+1,'no automatic reload loop')
 // Reload while an old paste awaits focus lookup must cancel it before copying.
 mode('ready');shortcut();const fifth=sent.at(-1)[1];mode('recording');shortcut();mode('ready')
 const pending=handlers.paste(event,'stale during reload',fifth)
 window.webEvents['did-start-loading']()
 assert.match(await pending,/Copy manually/);assert.equal(copies.length,2);assert.equal(indicator.visible,false)
 mode('ready');shortcut();const sixth=sent.at(-1)[1];assert.notEqual(fifth,sixth)
 mode('recording');shortcut();mode('ready')
 assert.match(await handlers.paste(event,'after recovery',sixth),/Paste requested/)
 assert.equal(copies.at(-1),'after recovery')
 tray.menu[3].click();assert.equal(tested.quitCalls,1)
 appEvents['will-quit']();assert.equal(tested.unregistered,1);assert.equal(tray.destroyed,true)
 // Preferred accelerator stays preferred; if all are reserved, editor still opens via tray.
 const preferred=harness(()=>true);await preferred.ready
 assert.deepEqual(preferred.attempted,['CommandOrControl+Shift+Space'])
 const preferredLabel={};preferred.events.shortcut(preferredLabel);assert.equal(preferredLabel.returnValue,'Ctrl+Shift+Space')
 const unavailable=harness(()=>false);await unavailable.ready
 assert.equal(unavailable.shortcut,undefined);assert.equal(unavailable.attempted.length,3)
 const unavailableLabel={};unavailable.events.shortcut(unavailableLabel);assert.equal(unavailableLabel.returnValue,'Shortcut unavailable')
 assert.match(unavailable.tray.tooltip,/Shortcut unavailable/);assert.match(unavailable.tray.menu[1].label,/Open Boltz to dictate/)
 unavailable.tray.menu[0].click();assert.equal(unavailable.windows[0].shown,1)
 console.log('Desktop regression: fallback registration, native tray/open, model readiness, session races, renderer recovery, focus-safe paste passed.')
 if(process.argv.includes('--windows-powershell')){
  assert.equal(process.platform,'win32','native PowerShell test requires Windows')
  const {execFileSync}=require('node:child_process')
  const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const run=(script,env=process.env)=>execFileSync(ps,['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',env,windowsHide:true,timeout:30000}).trim()
  // Parse the exact generated scripts without running any keystroke/paste.
  for(const script of new Set(scripts)){
   const result=run("$tokens=$null; $errors=$null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:BOLTZ_TEST_SCRIPT,[ref]$tokens,[ref]$errors); if ($errors.Count -gt 0) { $errors | Write-Error; exit 1 }; 'PARSED'",{...process.env,BOLTZ_TEST_SCRIPT:script})
   assert.equal(result,'PARSED')
  }
  // Runner can have no visible foreground window; zero is a valid result.
  const focusScript=scripts.find(s=>!s.includes('BOLTZ_PASTE_REQUESTED'))
  assert.ok(focusScript)
  assert.match(run(focusScript),/^-?[0-9]+$/)
  console.log('Native Windows PowerShell AST and read-only foreground lookup passed.')
 }
})().catch(e=>{console.error(e);process.exitCode=1})
