'use strict';
const query=document.getElementById('query'),available=document.getElementById('available');
const cards=[...document.querySelectorAll('#cards .card')],filters=[...document.querySelectorAll('[data-filter]')];
let category='all';
function apply(){
 const q=query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
 let count=0;
 for(const card of cards){
  const hay=(card.dataset.keywords+' '+card.querySelector('h3').textContent+' '+card.querySelector('.description').textContent).toLowerCase();
  const show=(category==='all'||card.dataset.category===category)&&(!available.checked||card.dataset.ready==='true')&&q.every(x=>hay.includes(x));
  card.hidden=!show;if(show)count++;
 }
 document.getElementById('count').textContent=count+' matching tool'+(count===1?'':'s');
 document.getElementById('empty').hidden=count!==0;
}
function setCategory(next){
 category=next;for(const button of filters)button.setAttribute('aria-pressed',String(button.dataset.filter===next));apply();
}
query.addEventListener('input',apply);available.addEventListener('change',apply);
for(const button of filters)button.addEventListener('click',()=>setCategory(button.dataset.filter));
document.getElementById('reset').addEventListener('click',()=>{query.value='';available.checked=false;setCategory('all');query.focus()});
const setUnavailable=(card,reason)=>{
 card.dataset.ready='false';
 card.querySelector('.readiness').textContent='NOT VERIFIED';
 const slot=card.querySelector('.availability');slot.textContent=reason;apply();
};
async function discover(card){
 const target=new URL(card.dataset.page,location.href);
 if(target.origin!==location.origin){setUnavailable(card,'Invalid tool path');return;}
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),7000);
 try{
  // Verify the exact same-origin page and its title, not merely an HTTP 200.
  // A hosting fallback page or a login redirect must never become an enabled tool.
  const reply=await fetch(target.href,{cache:'no-store',redirect:'error',signal:controller.signal});
  if(!reply.ok){setUnavailable(card,reply.status===404?'Not included in this build':'Could not verify tool');return;}
  if(new URL(reply.url).pathname!==target.pathname||!reply.headers.get('content-type')?.toLowerCase().includes('text/html')){setUnavailable(card,'Could not verify tool');return;}
  const source=await reply.text();
  const title=source.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1].trim();
  if(title!==card.dataset.title){setUnavailable(card,'Not included in this build');return;}
  card.dataset.ready='true';
  const badge=card.querySelector('.readiness');badge.textContent='AVAILABLE';badge.classList.add('ready');
  const link=document.createElement('a');link.href=target.pathname+target.search;link.className='open';
  link.textContent='Open '+card.querySelector('h3').textContent+' ↗';
  card.querySelector('.availability').replaceWith(link);apply();
 } catch {setUnavailable(card,'Could not verify tool');}
 finally{clearTimeout(timeout);}
}
apply();
for(const card of cards)if(card.dataset.page)discover(card);
