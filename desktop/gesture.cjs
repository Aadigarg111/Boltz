// Only the configured shortcut reaches this state machine.
module.exports=function gestures({begin,finish,cancel,now=Date.now}){
 let mode='idle',pressedAt=0,lastTap=-Infinity,down=false
 function reset(){
  mode='idle';lastTap=-Infinity
 }
 function stop(discard){
  if(mode==='idle')return
  reset()
  if(discard)cancel()
  else finish()
 }
 function start(focus,kind){
  if(begin(focus)!==false)mode=kind
 }
 function handle(event,focus){
  const time=now()
  switch(event){
   case 'down':
    if(down)return
    down=true;pressedAt=time
    if(mode==='locked')return stop(false)
    if(mode==='hold'&&time-lastTap<=350){mode='locked';return}
    if(mode==='idle')start(focus,'hold')
    break
   case 'lock':
    if(mode==='hold')mode='locked'
    break
   case 'up':
    if(!down)return
    down=false
    if(mode!=='hold')return
    if(time-pressedAt<240){
     lastTap=time
     const tap=lastTap
     setTimeout(()=>{if(mode==='hold'&&!down&&lastTap===tap)stop(true)},355).unref?.()
    }else stop(false)
    break
   case 'tap':
    if(mode==='idle')start(focus,'locked')
    else stop(false)
    break
   case 'esc':stop(true);break
   case 'reset':reset();down=false;break
  }
 }
 return {handle,active:()=>mode!=='idle',locked:()=>mode==='locked'}
}
