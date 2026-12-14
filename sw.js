/* Stride 7.0.0 — network-first pages, offline fallback, update discovery. */
const CACHE_NAME='ultra-performance-v7.0.0-stride-exercise-substitution-checkin';
const ASSETS=['./','./index.html','./privacy.html','./manifest.webmanifest','./symbol.svg','./icon.svg','./icon-32.png','./icon-180.png','./icon-192.png','./icon-512.png'];
const COACH_ASSETS=['./src/coach/today.mjs','./src/coach/context.mjs','./src/coach/contracts.mjs','./src/coach/engine.mjs'];
const ADAPTIVE_ASSETS=['./src/coach/adaptive-ui.mjs','./src/coach/adaptive-plan.mjs','./src/coach/request-wire.mjs','./src/coach/exercise-substitution.mjs'];
const CHAT_ASSETS=['./src/coach/chat-session.mjs','./src/coach/chat-mock.mjs','./src/coach/chat-contract.mjs','./src/coach/live-question.mjs'];
self.addEventListener('install',event=>{
  // Populate the new offline cache from the release, bypassing the browser's HTTP cache.
  const requests=assets=>assets.map(asset=>new Request(new URL(asset,self.registration.scope),{cache:'reload'}));
  event.waitUntil(caches.open(CACHE_NAME).then(async cache=>{
    await cache.addAll(requests(ASSETS));
    // An unavailable Coach module must not prevent the training app from working offline.
    await cache.addAll(requests(COACH_ASSETS)).catch(()=>{});
    await cache.addAll(requests(ADAPTIVE_ASSETS)).catch(()=>{});
    const scope=new URL(self.registration.scope);
    if((scope.protocol==='https:'&&/^[a-z0-9-]+\.stride-66-qa\.pages\.dev$/.test(scope.hostname))
      ||['localhost','127.0.0.1','[::1]'].includes(scope.hostname))
      await cache.addAll(requests(CHAT_ASSETS)).catch(()=>{});
    if(scope.origin==='https://coach-b3.stride-66-qa.pages.dev')
      await cache.addAll(requests(['./src/coach/chat-wire.mjs'])).catch(()=>{});
    if(scope.origin==='https://coach-pilot.stride-66-qa.pages.dev')
      await cache.addAll(requests(['./src/coach/chat-wire.mjs','./src/coach/pilot-view.mjs','./src/coach/pilot-device.mjs',
        './src/coach/pilot-fixtures.mjs','./src/coach/pilot-transport.mjs'])).catch(()=>{});
  }));
  self.skipWaiting();
});
self.addEventListener('activate',event=>{
  event.waitUntil(Promise.all([
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE_NAME&&k.startsWith('ultra-performance-v')).map(k=>caches.delete(k)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  if(!url.pathname.startsWith(new URL(self.registration.scope).pathname))return;
  event.respondWith(fetch(req,{cache:'no-store'}).then(async response=>{
    if(response.ok && response.type==='basic'){
      const cache=await caches.open(CACHE_NAME);
      // Normalize cache by pathname; version query strings must not create infinite entries.
      const canonical=new URL(req.url);canonical.search='';canonical.hash='';
      await cache.put(canonical.href,response.clone());
    }
    return response;
  }).catch(async()=>{
    const cache=await caches.open(CACHE_NAME);
    const canonical=new URL(req.url);canonical.search='';canonical.hash='';
    const cached = await cache.match(canonical.href);
    if (cached) return cached;
    if (req.mode === 'navigate') return (await cache.match(new URL('./index.html',self.registration.scope).href)) || Response.error();
    return Response.error();
  }));
});
