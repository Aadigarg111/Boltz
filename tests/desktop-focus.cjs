const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const {promisify}=require('node:util')
const handlers={},events={},sent=[],scripts=[],copies=[]
let shortcut,ready,focus='100',nativeFocus='100',window
class BrowserWindow {
 constructor(){this.webContents={on(){},setWindowOpenHandler(){},send:(...a)=>sent.push(a)};window??=this}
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
 mode('recording');shortcut();assert.equal(sent.at(-1)[1],null)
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
})().catch(e=>{console.error(e);process.exitCode=1})
