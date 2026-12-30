'use strict';
const base=new URL('p/',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const owners=new Map();
self.addEventListener('message',e=>{
 if(e.data?.open && e.source?.url.startsWith(self.registration.scope)){
   owners.set(e.data.open,e.source.id);
   e.ports[0].postMessage(true);
 }
});
function ask(client,id,path){
 return new Promise(resolve=>{
   const ch=new MessageChannel();
   const timer=setTimeout(()=>{ch.port1.close();resolve(null)},60000);
   ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data)};
   client.postMessage({id,path},[ch.port2]);
 });
}
async function respond(request){
 const u=new URL(request.url);
 const [id,...pieces]=u.href.slice(base.length).split(/[?#]/)[0].split('/');
 const path=decodeURIComponent(pieces.join('/'));
 let client=owners.has(id)?await self.clients.get(owners.get(id)):null;
 let result=client?await ask(client,id,path):null;
 if(!result){
   owners.delete(id);
   const tabs=await self.clients.matchAll({type:'window'});
   for(const tab of tabs){
     if(tab.frameType!=='top-level'||!tab.url.startsWith(self.registration.scope)||tab.url.startsWith(base))continue;
     result=await ask(tab,id,path);
     if(result){owners.set(id,tab.id);break}
   }
 }
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'strict-origin','X-Content-Type-Options':'nosniff'};
 if(!result)return new Response('Open the preview and sign in again.',{status:403,headers});
 if(result.error)return new Response('Preview file unavailable. Reload to try again.',{status:result.error,headers});
 headers['Content-Type']=result.type;
 let body=result.bytes,status=200;
 // Native downloads can bypass a service worker. Decrypt on click before handing the file to the browser.
 if(result.type.startsWith('text/html')){
   const html=new TextDecoder().decode(body);
   if(html.includes('download=')){
    const helper=`<script>
    document.addEventListener('click',async event=>{
     const a=event.target.closest('a[download]');
     if(!a||a.protocol==='blob:')return;
     event.preventDefault();
     if(a.dataset.busy)return;
     a.dataset.busy='1';
     a.setAttribute('aria-busy','true');
     try{
       const response=await fetch(a.href);
       if(!response.ok)throw Error();
       const link=document.createElement('a');
       link.href=URL.createObjectURL(await response.blob());
       link.download=a.download;
       document.body.append(link);link.click();link.remove();
       setTimeout(()=>URL.revokeObjectURL(link.href),30000);
     }catch{alert('Download unavailable. Please try again.')}
     finally{delete a.dataset.busy;a.removeAttribute('aria-busy')}
    });
    </script>`;
    body=new TextEncoder().encode(html.replace('</head>',helper+'</head>')).buffer;
   }
 }
 const range=/^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range')||'');
 if(range){
   const from=Number(range[1]),total=body.byteLength,to=Math.min(Number(range[2]||total-1),total-1);
   if(from>to)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+total}});
   headers['Content-Range']='bytes '+from+'-'+to+'/'+total;
   body=body.slice(from,to+1);status=206;
 }
 headers['Content-Length']=String(body.byteLength);
 return new Response(request.method==='HEAD'?null:body,{status,headers});
}
self.addEventListener('fetch',e=>{
 if(e.request.url.startsWith(base))e.respondWith(respond(e.request));
});

