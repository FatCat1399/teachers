'use strict';
// يفتح البرنامج من النسخة المحفوظة على الجهاز، ولا ينتقل إلى إصدار جديد إلا عندما يختار المستخدم «تحديث الآن»
// (أو عند تفعيل «التحديث التلقائي» في البرنامج).
const cacheName='school-offline-3.8:'+self.registration.scope;
function pageUrl(input){
  const u=new URL(input);
  if(u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return null;
  u.search='';u.hash='';return u.href;
}
async function store(url){
  const response=await fetch(url,{cache:'reload'});
  if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw Error();
  const html=await response.clone().text();
  if(!/const APPVER='[0-9.]+';/.test(html)||!html.includes('prepare-school-offline'))throw Error();
  await (await caches.open(cacheName)).put(url,response);
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  const kind=event.data;if((kind!=='prepare-school-offline'&&kind!=='refresh-school-offline')||!event.source?.url)return;
  event.waitUntil((async()=>{
    const url=pageUrl(event.source.url),port=event.ports[0];if(!url||!port)return;
    const cache=await caches.open(cacheName);
    try{
      // التهيئة: تحفظ الصفحة أول مرة فقط. التحديث: يجلب أحدث إصدار ويستبدل المحفوظ.
      if(kind==='refresh-school-offline'||!await cache.match(url))await store(url);
      port.postMessage(true);
    }catch(e){port.postMessage(!!await cache.match(url))}
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
  const url=pageUrl(event.request.url);if(!url)return;
  event.respondWith((async()=>{
    const cached=await (await caches.open(cacheName)).match(url);
    if(cached)return cached;
    return fetch(event.request);
  })());
});
