/* SD Radar: works offline and shows notifications. */
const SHELL='sd-shell-2.1',FILES=['./','index.html','app.css','app.js','royce.css','royce.js','snr.css','snr.js','sop.css','sop.js','trade.js','coach.css','coach.js','open.js','config.js','manifest.webmanifest','icon-192.png','icon-512.png'];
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
const box=()=>caches.open('sd-events'),keep=async(n,o)=>(await box()).put(n,new Response(JSON.stringify(o))),peek=async n=>{const r=await (await box()).match(n);return r?r.json():null};
self.addEventListener('push',e=>e.waitUntil((async()=>{
  let m={title:'SD Radar',body:'Something new. Tap to open.'};
  try{m=e.data.json()}catch{}
  const n={id:(m.t||0)+'-'+Math.random().toString(36).slice(2,8),key:m.key,kind:m.kind,ev:m.ev,t:m.t||Date.now()/1000,title:m.title,body:m.body};
  try{
    if(m.ev)await keep('/events',[...(await peek('/events')||[]),{kind:m.kind,ev:m.ev,t:m.t}].slice(-30));
    await keep('/shown',[...(await peek('/shown')||[]),n].slice(-12));
  }catch{}
  for(const w of await clients.matchAll({type:'window',includeUncontrolled:true}))w.postMessage({event:1});
  self.navigator.setAppBadge?.(1)?.catch?.(()=>{});
  await self.registration.showNotification(m.title,{body:m.body,icon:'icon-192.png',badge:'icon-192.png',tag:/^[st]:/.test(m.key||'')?m.key+(m.kind==='result'?'-r':''):(m.kind||'sd')+(m.t||''),renotify:true,data:n});
})()));
// iPhone can open the app on its first page and forget the address: first write down what was tapped, the app reads it (open.js)
self.addEventListener('notificationclick',e=>{
  e.notification.close();const n=e.notification.data||{},k=n.key||'';
  e.waitUntil((async()=>{
    try{await keep('/open',{...n,at:Date.now()})}catch{}
    const L=await clients.matchAll({type:'window',includeUncontrolled:true});
    for(const w of L)w.postMessage({open:k||'home'});
    if(L[0])try{await L[0].focus();return}catch{}
    try{await clients.openWindow('./'+(k?'?open='+encodeURIComponent(k):''))}catch{}
  })());
});
