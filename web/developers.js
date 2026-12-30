"use strict";
const status=document.querySelector("#copy-status");
async function copyText(text){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return}catch{}}
 const field=document.createElement("textarea");field.value=text;field.setAttribute("readonly","");field.style.cssText="position:fixed;left:0;top:0;opacity:0;pointer-events:none";
 document.body.append(field);field.select();
 try{if(!document.execCommand("copy"))throw new Error("Clipboard blocked")}finally{field.remove()}
}
document.querySelectorAll(".copy").forEach(button=>{
 let timer;
 button.addEventListener("click",async()=>{
  clearTimeout(timer);
  const source=document.getElementById(button.dataset.copy);
  try{
   if(!source)throw new Error("Missing example");
   await copyText(source.textContent);
   button.textContent="Copied";button.dataset.copied="true";status.textContent="Commands copied to clipboard.";
  }catch{button.textContent="Select text";status.textContent="Clipboard unavailable. Select the example text and copy it manually."}
  button.focus({preventScroll:true});
  timer=setTimeout(()=>{button.textContent="Copy";delete button.dataset.copied},1800);
 });
});
