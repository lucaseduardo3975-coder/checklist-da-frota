// App shell only. Supabase requests and authenticated responses are never cached here.
const VERSION='frota-shell-v4';
const SHELL=['/','/?mobile=1','/manifest.webmanifest','/favicon.svg','/icon-192.png','/icon-512.png','/images/frota.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('frota-shell-')&&k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||req.headers.has('RSC')||url.searchParams.has('_rsc'))return;
if(req.mode==='navigate'){event.respondWith(fetch(req).then(r=>{if(r.ok&&r.headers.get('content-type')?.includes('text/html')){const copy=r.clone();caches.open(VERSION).then(c=>c.put('/',copy))}return r}).catch(()=>caches.match('/')));return;}
if(/\.(?:js|css|png|jpg|jpeg|webp|svg|woff2?)$/.test(url.pathname)||url.pathname.startsWith('/assets/'))event.respondWith(caches.match(req).then(cached=>cached||fetch(req).then(r=>{if(r.ok){const copy=r.clone();caches.open(VERSION).then(c=>c.put(req,copy))}return r})));
});
self.addEventListener('sync',event=>{if(event.tag==='frota-sync')event.waitUntil(self.clients.matchAll({type:'window'}).then(cs=>cs.forEach(c=>c.postMessage({type:'SYNC_REQUEST'}))))});
self.addEventListener('message',event=>{
 if(event.data?.type!=='CACHE_ASSETS'||!Array.isArray(event.data.urls))return;
 const urls=event.data.urls.filter(value=>{try{const url=new URL(value);return url.origin===self.location.origin&&!url.pathname.startsWith('/api/')&&/\.(?:js|css|woff2?)$/.test(url.pathname)}catch{return false}});
 event.waitUntil(caches.open(VERSION).then(cache=>Promise.allSettled(urls.map(url=>cache.add(url)))));
});

// Durable notification deduplication is separate from drafts and offline data.
function claimPush(id){return new Promise((resolve,reject)=>{
 const request=indexedDB.open('frota-push-receipts',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('shown');
 request.onerror=()=>reject(request.error);
 request.onsuccess=()=>{
  const db=request.result,tx=db.transaction('shown','readwrite'),store=tx.objectStore('shown');
  let claimed=false;
  const existing=store.get(id);
  existing.onsuccess=()=>{if(!existing.result){store.put(Date.now(),id);claimed=true;}};
  const cursor=store.openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(row){if(row.value<Date.now()-30*86400000)row.delete();row.continue();}};
  tx.oncomplete=()=>{db.close();resolve(claimed)};tx.onerror=()=>{db.close();reject(tx.error)};
 };
});}
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
  let data;try{data=event.data?.json()}catch{return}
  if(data?.kind!=='daily-checklist'||typeof data.id!=='string'||data.id.length>100||!/^\d{4}-\d{2}-\d{2}$/.test(data.day)||!data.id.endsWith(':'+data.day))return;
  if(!await claimPush(data.id))return;
  await self.registration.showNotification('Checklist da Frota',{
   body:'Lembre-se de fazer seu checklist de hoje.',icon:'/icon-192.png',badge:'/icon-192.png',
   tag:'frota-daily-'+data.id,renotify:false,data:{url:'/?mobile=1'},
  });
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const target=new URL('/?mobile=1',self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){if(new URL(client.url).origin===self.location.origin){await client.navigate(target);return client.focus();}}
  return self.clients.openWindow(target);
 })());
});
