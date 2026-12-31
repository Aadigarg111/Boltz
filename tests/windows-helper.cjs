const {spawn,spawnSync}=require('node:child_process')
const assert=require('node:assert/strict')
const exe=require('node:path').resolve('BoltzInput.exe')
// No synthetic keyboard or paste events on a shared runner.
assert.equal(spawnSync(exe,['watch','999']).status,1)
assert.equal(spawnSync(exe,['paste','0:0'],{input:Buffer.from('test','utf16le')}).status,1)
const watcher=spawn(exe,['watch','0'],{timeout:5000})
let output=''
watcher.stdout.on('data',chunk=>{output+=chunk;if(output.includes('ready'))watcher.stdin.end()})
watcher.on('close',code=>{assert.match(output,/^ready/);assert.equal(code,0)})
