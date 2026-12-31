const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {createRequire}=require('node:module')
const gestures=require('../desktop/gesture.cjs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function testGestures(){
 let now=0
 const actions=[]
 const g=gestures({now:()=>now,begin:()=>{actions.push('begin')},finish:()=>actions.push('finish'),cancel:()=>actions.push('cancel')})
 const press=(type,ms)=>{now+=ms;g.handle(type)}
 press('down',0);press('down',35);press('up',310)
 assert.deepEqual(actions.splice(0),['begin','finish'])
 press('down',0);press('lock',120);press('up',200)
 assert(g.locked());press('down',10);press('up',15)
 assert.deepEqual(actions.splice(0),['begin','finish'])
 press('down',0);press('up',60);press('down',90);press('up',50)
 assert(g.locked());press('esc',1)
 assert.deepEqual(actions.splice(0),['begin','cancel'])
 press('down',10);press('up',60)
 await wait(380)
 assert.deepEqual(actions,['begin','cancel'])
}
const events={},handlers={},messages=[],windows=[],pastes=[]
let task,hotkey,notify,focus='100:23',showing=false
class BrowserWindow{
 constructor(settings){
  this.options=settings;this.webContents={on(){},setWindowOpenHandler(){},send:(...args)=>messages.push(args)}
  windows.push(this)
 }
 showInactive(){showing=true}hide(){showing=false}show(){}on(){}setPosition(){}isDestroyed(){return false}
 isFocused(){return false}loadURL(){}loadFile(){}
}
const input={
 choices:{'Ctrl + Win':0,F8:119},
 watch(label,fn){notify=fn;return {close(){},active(){}}},
 async focus(){return focus},
 async paste(before,text){if(before!==focus)return false;pastes.push(text);return true}
}
const electron={
 BrowserWindow,Tray:class{setContextMenu(){}setToolTip(){}on(){}},Menu:{buildFromTemplate:v=>v},nativeImage:{createFromPath:()=>({resize(){}})},
 app:{setName(){},requestSingleInstanceLock:()=>true,on(){},getPath:()=>'.',whenReady:()=>({then:fn=>{task=fn()}})},
 globalShortcut:{register:(_,fn)=>{hotkey=fn;return true}},
 ipcMain:{on:(n,fn)=>events[n]=fn,handle:(n,fn)=>handlers[n]=fn},
 session:{defaultSession:{setPermissionRequestHandler(){},setPermissionCheckHandler(){}}},
 protocol:{registerSchemesAsPrivileged(){},handle(){}},screen:{getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1024,height:800}})}
}
const file=path.resolve(__dirname,'../desktop/main.cjs')
vm.runInNewContext(fs.readFileSync(file,'utf8'),{
 require:k=>k==='electron'?electron:k==='./windows.cjs'?input:k==='node:fs'?{readFileSync:()=>'{}',writeFileSync(){}}:createRequire(file)(k),
 process:{platform:'win32'},__dirname:path.dirname(file),setTimeout:()=>0,clearTimeout(){}
})
async function desktop(){
 await task
 const [win,bar]=windows
 const e={sender:win.webContents},mode=v=>events.mode(e,v)
 const sent=()=>messages.filter(x=>x[0]==='toggle'||x[0]==='action').at(-1)
 assert.equal(bar.options.focusable,false)
 mode('ready');assert(showing)
 notify('down',focus);const first=sent()[1]
 mode('starting');notify('esc')
 assert.deepEqual(sent(),['action','cancel'])
 mode('ready');assert.equal(await handlers.paste(e,'cancelled',first),'Transcript ready')
 hotkey();const second=sent()[1]
 mode('recording');events.level(e,0.5);events.level({},0.8);events.level(e,Infinity)
 assert.deepEqual(messages.filter(x=>x[0]==='level'),[['level',null],['level',0.5]])
 hotkey();assert.deepEqual(sent(),['action','finish'])
 mode('finishing');mode('ready');focus='100:25'
 assert.match(await handlers.paste(e,'wrong field',second),/Could not paste/)
 assert.deepEqual(pastes,[])
 events.bar({sender:bar.webContents},'press')
 const third=sent()[1];mode('recording')
 events.bar({sender:bar.webContents},'release')
 assert.deepEqual(sent(),['toggle',third])
 hotkey();mode('ready')
 assert.equal(await handlers.paste(e,'stale',first),'Transcript ready')
 assert.match(await handlers.paste(e,'hello',third),/preserved/)
 assert.deepEqual(pastes,['hello'])
 assert(!await handlers.choose(e,'arbitrary'))
 assert(await handlers.choose(e,'F8'))
}
Promise.all([testGestures(),desktop()]).then(()=>console.log('Windows shortcut, pill, cancellation and stale paste tests passed')).catch(e=>{console.error(e);process.exitCode=1})
