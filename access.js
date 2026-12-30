'use strict';
const $=id=>document.getElementById(id);
const pass=$('password'),toggle=$('toggle'),enter=$('enter'),msg=$('status');
for(let n=0;n<34;n++){
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');
 path.setAttribute('d','M-80 '+(100+n*25)+' C 230 '+(80+n*19)+' 100 '+(460+n*19)+' 510 '+(432+n*16)+' S 870 '+(68+n*27)+' 1130 '+(40+n*24)+' S 1390 '+(130+n*28)+' 1580 '+(30+n*26));
 $('terrain').append(path);
}
toggle.onclick=()=>{
 const show=pass.type==='password';
 pass.type=show?'text':'password';
 toggle.textContent=show?'Hide':'Show';
 toggle.setAttribute('aria-label',toggle.textContent+' password');
 pass.focus();
};
const root=new URL('./',location.href);
const encoder=new TextEncoder();
let session=null;
const params=new URLSearchParams(location.hash.slice(1));
const demo=params.get('demo')||'';
const hint=$('hint'),hintText=$('hintText');
if(/^[A-Za-z0-9_-]{43}$/.test(demo)&&crypto.subtle)hint.hidden=false;
function closeHint(){
 hintText.textContent='';
 hintText.hidden=true;
 hint.setAttribute('aria-expanded','false');
 hint.setAttribute('aria-label','Show preview password');
 hint.title='Show preview password';
}
hint.onclick=async()=>{
 if(!hintText.hidden){closeHint();return}
 hint.disabled=true;
 try{
  const raw=Uint8Array.from(atob(demo.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const secret=new TextDecoder().decode(await decrypt(key,'preview-hint-v1',await bytes('hint.bin','no-cache')));
  if(session)return;
  const word=document.createElement('strong');
  word.textContent=secret;
  hintText.replaceChildren('Preview password: ',word);
  hintText.hidden=false;
  hint.setAttribute('aria-expanded','true');
  hint.setAttribute('aria-label','Hide preview password');
  hint.title='Hide preview password';
  pass.value=secret;msg.textContent='';
 }catch{msg.textContent='This preview link could not show the password. Check your link and try again.'}
 finally{hint.disabled=false}
};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeHint()});
const unavailable='Unable to load the preview. Check your connection and try again.';
async function bytes(file,cache='default'){
 for(let i=0;i<3;i++){
  try{
    const r=await fetch(new URL(file,root),{cache:i?'reload':cache,credentials:'omit',referrerPolicy:'no-referrer'});
    if(r.ok)return new Uint8Array(await r.arrayBuffer());
  }catch{}
  if(i<2)await new Promise(r=>setTimeout(r,450*(i+1)));
 }
 throw Error(unavailable);
}
function decrypt(key,name,data){
 return crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:encoder.encode(name)},key,data.slice(12));
}
async function unlock(){
 const data=await bytes('vault.bin?rev=1230','no-cache');
 if(data.length<64)throw Error(unavailable);
 const raw=await crypto.subtle.importKey('raw',encoder.encode(pass.value),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',iterations:650000,hash:'SHA-256',salt:data.slice(0,16)},raw,{name:'AES-GCM',length:256},false,['decrypt']);
 let contents;
 try{contents=await decrypt(key,'manifest-v1',data.slice(16))}
 catch{throw Error('Incorrect password. Please try again.')}
 const manifest=JSON.parse(new TextDecoder().decode(contents));
 return {id:crypto.randomUUID(),key,manifest};
}
async function load(session,path){
 const row=session.manifest.files[path];
 if(!Array.isArray(row))return {error:404};
 const [name,type,length]=row;
 const data=await bytes('data/'+name+'.bin','force-cache');
 const plain=await decrypt(session.key,path,data);
 if(plain.byteLength!==length)throw Error(unavailable);
 return {type,bytes:plain};
}
async function connect(id){
 await navigator.serviceWorker.register('./worker.js',{scope:'./',updateViaCache:'none'});
 const reg=await navigator.serviceWorker.ready;
 if(!navigator.serviceWorker.controller)await new Promise((res,rej)=>{
  const timer=setTimeout(()=>rej(Error('Reload this page and try again.')),8000);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);res()},{once:true});
 });
 await new Promise((res,rej)=>{
  const ch=new MessageChannel(),timer=setTimeout(()=>rej(Error(unavailable)),8000);
  ch.port1.onmessage=()=>{clearTimeout(timer);ch.port1.close();res()};
  reg.active.postMessage({open:id},[ch.port2]);
 });
}
if('serviceWorker' in navigator && crypto.subtle){
 navigator.serviceWorker.addEventListener('message',async e=>{
  const port=e.ports[0];
  if(!port)return;
  if(!session||e.data.id!==session.id)return port.postMessage(null);
  try{
    const answer=await load(session,e.data.path);
    port.postMessage(answer,answer.bytes?[answer.bytes]:[]);
  }catch{port.postMessage({error:503})}
 });
 enter.disabled=false;
}else msg.textContent='Open this link in a current version of Chrome, Safari, Edge or Firefox with site data enabled.';
$('access').onsubmit=async e=>{
 e.preventDefault();
 if(enter.disabled)return;
 enter.disabled=pass.readOnly=true;
 msg.textContent='';
 enter.firstChild.textContent='Opening…';
 try{
  session=await unlock();closeHint();
  pass.value='';
  await connect(session.id);
  const page=(location.hash==='#review'||params.get('review')==='1')?session.manifest.review:
    params.get('view')==='voices' && session.manifest.voices ? session.manifest.voices : session.manifest.home;
  const frame=document.createElement('iframe');
  frame.title='Website preview';
  frame.src=new URL('p/'+session.id+'/'+page,root);
  frame.style.visibility='hidden';
  frame.addEventListener('load',()=>{
    try{
      if(!frame.contentDocument?.querySelector('body')||frame.contentDocument.contentType!=='text/html')throw Error();
      $('gate').hidden=true;frame.style.visibility='visible';
      document.title=frame.contentDocument.title;
      frame.contentWindow.dispatchEvent(new Event('resize'));
    }catch{
      frame.remove();session=null;$('gate').hidden=false;enter.disabled=pass.readOnly=false;
      enter.firstChild.textContent='Open preview';msg.textContent=unavailable;
    }
  },{once:true});
  document.body.append(frame);
 }catch(error){
  session=null;msg.textContent=error.message.startsWith('Incorrect')?error.message:unavailable;
  enter.disabled=pass.readOnly=false;enter.firstChild.textContent='Open preview';pass.focus();pass.select();
 }
};
