/* SD Radar: works offline and shows notifications. */
const SHELL='sd-shell-2.0',FILES=['./','index.html','app.css','app.js','royce.css','royce.js','snr.css','snr.js','sop.css','sop.js','trade.js','coach.css','coach.js','config.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(SHELL).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('sd-shell')&&k!==SHELL)await caches.delete(k);await clients.claim()})()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  // newest version first, the saved copy when there is no internet
  e.respondWith((async()=>{
    const c=await caches.open(SHELL),key=u.origin+u.pathname;
    try{const r=await fetch(u.href,{cache:'no-cache',signal:AbortSignal.timeout(5000)});if(r.ok)c.put(key,r.clone());return r}
    catch{return await c.match(key)||await c.match('./')||Response.error()}
  })());
});
self.addEventListener('push',e=>e.waitUntil((async()=>{
  let m={title:'SD Radar',body:'Something new. Tap to open.'};
  try{m=e.data.json()}catch{}
  if(m.ev)try{
    const c=await caches.open('sd-events'),r=await c.match('/events'),l=r?await r.json():[];
    l.push({kind:m.kind,ev:m.ev,t:m.t});await c.put('/events',new Response(JSON.stringify(l.slice(-30))));
  }catch{}
  for(const w of await clients.matchAll({type:'window',includeUncontrolled:true}))w.postMessage({event:1});
  self.navigator.setAppBadge?.(1)?.catch?.(()=>{});
  await self.registration.showNotification(m.title,{body:m.body,icon:'icon-192.png',badge:'icon-192.png',tag:/^[st]:/.test(m.key||'')?m.key+(m.kind==='result'?'-r':''):(m.kind||'sd')+(m.t||''),renotify:true,data:{key:m.key}});
})()));
self.addEventListener('notificationclick',e=>{
  e.notification.close();const k=e.notification.data?.key||'';
  e.waitUntil((async()=>{
    const w=(await clients.matchAll({type:'window',includeUncontrolled:true}))[0];
    if(w){await w.focus();w.postMessage({open:k})}else await clients.openWindow('./'+(k?'?open='+encodeURIComponent(k):''));
  })());
});
