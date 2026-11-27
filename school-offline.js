'use strict';
const cacheName='school-offline-2.9:'+self.registration.scope;
function pageUrl(input){
  const u=new URL(input);
  if(u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return null;
  u.search='';u.hash='';return u.href;
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Only the application page actually opened by this user is cached.
self.addEventListener('message',event=>{
  if(event.data!=='prepare-school-offline'||!event.source?.url)return;
  event.waitUntil((async()=>{
    const url=pageUrl(event.source.url),port=event.ports[0];if(!url||!port)return;
    try{
      const response=await fetch(url,{cache:'reload'});
      if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw Error();
      const html=await response.clone().text();
      if(!html.includes("const APPVER='2.9';")||!html.includes('prepare-school-offline'))throw Error();
      await (await caches.open(cacheName)).put(url,response);port.postMessage(true);
    }catch(e){port.postMessage(!!await (await caches.open(cacheName)).match(url))}
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
  const url=pageUrl(event.request.url);if(!url)return;
  event.respondWith((async()=>{
    try{return await fetch(event.request)}catch(error){
      const cached=await (await caches.open(cacheName)).match(url);
      if(cached)return cached;
      throw error;
    }
  })());
});