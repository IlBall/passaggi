const C='scia-v11', F=['./','index.html','app.js','core.js','extras.js','plus.js','sky.js','sky-data.js','astronomy.min.js','satellite.min.js','manifest.webmanifest','logo.svg','icon-180.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==C).map(n=>caches.delete(n))))));
self.addEventListener('fetch',e=>{
  if(new URL(e.request.url).origin!==location.origin) return;
  // prima la rete (così gli aggiornamenti arrivano), poi la copia salvata
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{const k=r.clone(); caches.open(C).then(c=>c.put(e.request,k)); return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
