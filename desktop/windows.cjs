const {spawn,execFile}=require('node:child_process')
const path=require('node:path')
const {createInterface}=require('node:readline')
const helper=path.join(__dirname,'BoltzInput.exe')
const choices={'Ctrl + Win':0,F8:119,F9:120,F10:121,'Middle mouse':4,'Mouse back':5,'Mouse forward':6}
for(const key of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')choices['Ctrl + Shift + '+key]=key.charCodeAt(0)

function watch(label,emit){
 const child=spawn(helper,['watch',String(choices[label])],{windowsHide:true,stdio:['pipe','pipe','ignore']})
 let closed=false
 function failed(){if(!closed){closed=true;emit('unavailable')}}
 child.once('error',failed)
 child.once('exit',failed)
 child.stdin.on('error',failed)
 createInterface({input:child.stdout}).on('line',line=>{
  if(closed)return
  const [type,id]=line.split(' ')
  if(['ready','down','up','lock','esc'].includes(type))emit(type,id)
 })
 return {
  active(value){if(!closed)child.stdin.write(value?'1':'0')},
  close(){closed=true;child.stdin.end()}
 }
}
function focus(){
 return new Promise(resolve=>execFile(helper,['focus'],{windowsHide:true,timeout:1500},
  (err,id)=>resolve(err?null:id.trim())))
}
function paste(id,text){
 if(!/^[1-9]\d*:[1-9]\d*$/.test(id)||text.length>65536)return Promise.resolve(false)
 return new Promise(resolve=>{
  // Never put dictated text in the process arguments.
  const child=execFile(helper,['paste',id],{windowsHide:true},err=>resolve(!err))
  child.stdin.on('error',()=>resolve(false))
  child.stdin.end(Buffer.from(text,'utf16le'))
 })
}
module.exports={watch,focus,paste,choices}
