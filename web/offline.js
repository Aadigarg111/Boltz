'use strict';
const $=id=>document.getElementById(id),save=$('save'),refresh=$('refresh'),status=$('status'),indicator=$('indicator'),detail=$('detail');
let registration=null,busy=false;
function set(message,state='wait'){status.textContent=message;indicator.dataset.state=state;}
function controls(){save.disabled=busy||!navigator.onLine||!registration?.active;refresh.disabled=busy;}
function ask(type,timeout=30000){
 return new Promise((resolve,reject)=>{
  const active=registration?.active;
  if(!active)return reject(Error('Offline support is not yet ready.'));
  const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('Offline setup timed out. Check connection and retry.'));},timeout);
  channel.port1.onmessage=({data})=>{clearTimeout(timer);channel.port1.close();if(data?.ok)resolve(data);else reject(Error(data?.error||'Offline setup failed.'))};
  active.postMessage({type},[channel.port2]);
 });
}
async function check(){
 if(busy)return;
 if(!('serviceWorker' in navigator)||!('caches' in window)){set('This browser does not support the offline shell.','error');return;}
 busy=true;controls();
 try{
  registration=registration||await navigator.serviceWorker.getRegistration()||await navigator.serviceWorker.register('./sw.js');
  if(!registration.active){
   if(!navigator.onLine)throw Error('Reconnect to install offline support.');
   registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('The shell is still installing. Reconnect or check again.')),30000))]);
  }
  const result=await ask('BOLTZ_OFFLINE_STATUS');
  if(result.saved){
   set((navigator.onLine?'Saved for offline use':'Offline · saved tools available')+' ('+result.cached+'/'+result.total+' tool files).','ready');
   save.textContent='Refresh saved tools';
   detail.textContent='Saved version '+result.revision.slice(0,12)+'. Voice language packs are separate. Browser storage may be evicted.';
  }else{
   set(navigator.onLine?'Tools are not saved yet. Save them while connected.':'Offline tools not fully saved. Reconnect to finish.','error');
   save.textContent='Save tools for offline use';
  }
 }catch(e){set(e.message||'Could not check offline access.','error');}
 finally{busy=false;controls();}
}
save.onclick=async()=>{
 if(busy||!navigator.onLine)return;
 busy=true;controls();set('Saving the tool shell. Keep this page open…');
 try{const result=await ask('BOLTZ_OFFLINE_SAVE',120000);if(!result.saved)throw Error('Offline files are incomplete. Retry while online.');}
 catch(e){set(e.message,'error');busy=false;controls();return;}
 busy=false;await check();
};
refresh.onclick=check;window.addEventListener('online',check);window.addEventListener('offline',check);
navigator.serviceWorker?.addEventListener('controllerchange',()=>{registration=null;if(!busy)check();});
check();
