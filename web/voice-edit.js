// Command mode acts on explicit dictation or a selection in the Boltz editor.
// Never request the contents of an external editor.
function voiceEdit(spoken,source=''){
 const cmd=spoken.trim().replace(/[.?!।]+$/,'').replace(/^(?:boltz[,:]? )?command[,:]? +/i,'')
 const transform=cmd.match(/^(uppercase|upper case|all caps|lowercase|lower case|title case|bullet list|remove punctuation|delete last word)(?:[,:]? (.+))?$/i)
 if(transform){
  const [,action,rest]=transform
  const s=rest&&!/^(it|this|that|selection|the selection)$/i.test(rest)?rest:source
  if(!s)return null
  switch(action.toLowerCase().replaceAll(' ','')){
   case 'uppercase':case 'allcaps':return s.toLocaleUpperCase()
   case 'lowercase':return s.toLocaleLowerCase()
   case 'titlecase':return s.toLocaleLowerCase().replace(/(^|\s)\p{L}/gu,x=>x.toLocaleUpperCase())
   case 'bulletlist':return s.split(/\s+next item\s+|\n+|,\s*/i).filter(Boolean).map(x=>'• '+x.trim()).join('\n')
   case 'removepunctuation':return s.replace(/\p{P}/gu,'')
   case 'deletelastword':return s.trimEnd().replace(/\s*\S+$/,'')
  }
 }
 const replace=cmd.match(/^replace (.+?) with (.+)$/i)
 if(replace&&source){
  const pos=source.toLowerCase().indexOf(replace[1].toLowerCase())
  if(pos>=0)return source.slice(0,pos)+replace[2]+source.slice(pos+replace[1].length)
 }
 return null
}
async function improveText(text,language,signal){
 if(language!=='en'||!text||text.length>1000)throw Error('Invalid length')
 const response=await fetch('https://boltz.aadigarg.in/api/cleanup',{
  method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
  body:JSON.stringify({text,language}),signal
 })
 if(!response.ok)throw Error('Cleanup unavailable')
 const result=(await response.json()).text
 if(typeof result!=='string'||!result.trim()||result.length>text.length*2+40)throw Error('Invalid edit')
 return result.trim()
}
if(typeof module!=='undefined')module.exports={voiceEdit,improveText}
