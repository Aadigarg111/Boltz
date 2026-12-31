const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const {promisify}=require('node:util')
const levels=[],handlers={},events={},sent=[],scripts=[],copies=[]
let shortcut,ready,focus='100',nativeFocus='100',window
class BrowserWindow {
 constructor(){this.webContents={on(){},setWindowOpenHandler(){},send:(...a)=>(a[0]==="level"?levels:sent).push(a)};window??=this}
 isFocused(){return false} isDestroyed(){return false} on(){} setPosition(){} setIgnoreMouseEvents(){} loadURL(){} showInactive(){} hide(){}
}
const electron={
 app:{setName(){},requestSingleInstanceLock:()=>true,on(){},whenReady:()=>({then:f=>{ready=f()}})},
 BrowserWindow,globalShortcut:{register:(_k,f)=>{shortcut=f;return true}},ipcMain:{on:(k,f)=>events[k]=f,handle:(k,f)=>handlers[k]=f},
 session:{defaultSession:{setPermissionRequestHandler(){},setPermissionCheckHandler(){}}},
 clipboard:{writeText:t=>copies.push(t)},protocol:{registerSchemesAsPrivileged(){},handle(){}},screen:{getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:100,height:100}})}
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
;(async()=>{
 await ready
 const event={sender:window.webContents},mode=s=>events.mode(event,s)
 mode('ready');shortcut();const first=sent.at(-1)[1]
 shortcut();assert.equal(sent.length,1,'ignore second hotkey during microphone startup')
 mode('recording')
 events.level(event,0.5);events.level(event,NaN);events.level({},0.8)
 assert.deepEqual(levels,[['level',null],['level',0.5]])
 shortcut();assert.equal(sent.at(-1)[1],null)
 shortcut();assert.equal(sent.length,2,'ignore new hotkey while finishing')
 mode('ready');shortcut();const second=sent.at(-1)[1]
 assert.notEqual(first,second)
 assert.equal(await handlers.paste(event,'stale',first),'Transcript ready')
 assert.equal(copies.length,0,'stale session cannot overwrite clipboard')
 mode('recording');shortcut();mode('ready')
 nativeFocus='200'
 assert.match(await handlers.paste(event,'valid',second),/Paste manually/)
 assert.equal(copies.at(-1),'valid')
 assert.ok(scripts.at(-1).includes('GetForegroundWindow().ToInt64() -ne 100'),'native recheck uses captured window')
 focus=nativeFocus='100';shortcut();const third=sent.at(-1)[1]
 mode('recording');shortcut();mode('ready')
 assert.match(await handlers.paste(event,'correct window',third),/Paste requested/)
 assert.equal(copies.at(-1),'correct window')
 console.log('Desktop focus regression: starts, finishing, stale session, native focus change and valid paste passed.')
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
