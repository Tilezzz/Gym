'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
test('BR01: PWA technical identity remains unchanged',()=>{
 assert.equal(manifest.id,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');
 assert.match(html,/const KEY = 'ultra-performance-v6-fresh-20261106'/);
 assert.match(html,/localStorage\.getItem\('ultra-performance-worker-url'\)/);
 assert.match(html,/indexedDB\.open\('ultra-performance-auth',1\)/);
});
test('BR02: visible version is 7.0.0 and the iOS title remains Stride',()=>{
 assert.equal(manifest.name,'Stride');assert.equal(manifest.short_name,'Stride');
 assert.match(html,/<title>Stride 7\.0\.0/);
 assert.match(html,/apple-mobile-web-app-title" content="Stride"/);
 assert.match(html,/<strong>STRIDE<\/strong>/);
 assert.match(html,/HYBRID TRAINING SYSTEM · 7\.0\.0/);
 assert.match(html,/Stride<\/strong> · by Oivallus · 7\.0\.0/);
 assert.match(html,/<img src="symbol\.svg" alt="" width="39" height="39">/);
});
test('Production trial requires a verified pairing before showing the remote Coach',()=>{
 assert.match(html,/const coachTrialDeviceHash = '[a-f0-9]{64}';/);
 assert.match(html,/let coachTrialVerifiedDeviceId = null;/);
 assert.match(html,/coachLivePage && coachTrialVerifiedDeviceId !== null\s+&& deviceCredential\?\.id === coachTrialVerifiedDeviceId/);
});
test('BR03: Apple icon and PWA icons reference original supplied asset names',()=>{
 assert.match(html,/apple-touch-icon" href="icon-180\.png"/);
 assert.match(html,/rel="icon" href="icon-32\.png"/);
 assert.deepEqual(manifest.icons.map(x=>[x.src,x.sizes,x.purpose]),[['icon-192.png','192x192','any'],['icon-512.png','512x512','any']]);
 for(const [name,n] of [['icon-32.png',32],['icon-180.png',180],['icon-192.png',192],['icon-512.png',512]]){
  const b=fs.readFileSync(path.join(root,name));assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');
  assert.equal(b.readUInt32BE(16),n);assert.equal(b.readUInt32BE(20),n);
 }
 for(const name of ['symbol.svg','icon.svg'])assert.match(fs.readFileSync(path.join(root,name),'utf8'),/<svg/);
});
test('BR04: legacy migration and old saved labels stay compatible',()=>{
 assert.match(html,/Ultra Gym 5\.0 → Ultra Performance 6\.0/);
 assert.match(html,/version: 6/);
 assert.match(html,/ultra-performance-worker-session/);
});
test('BR05: SW pre-caches the new branding assets',()=>{
 for(const n of ['symbol.svg','icon.svg','icon-32.png','icon-180.png','icon-192.png','icon-512.png'])assert.ok(sw.includes("'./"+n+"'"),n);
 assert.match(sw,/CACHE_NAME='ultra-performance-v7\.0\.0-stride-exercise-substitution-checkin'/);
});
function mockSW({online=false,cacheContents={},coachUnavailable=false,chatUnavailable=false,origin='https://tilezzz.github.io'}={}){
 const handlers={};const deleted=[];const entries=new Map(Object.entries(cacheContents));
 const batches=[];
 const fakeCache={addAll:async assets=>{
  if(coachUnavailable&&assets.some(request=>request.url.includes('/src/coach/')))throw Error('Coach assets unavailable');
  if(chatUnavailable&&assets.some(request=>request.url.includes('/src/coach/chat-')))throw Error('Chat assets unavailable');
  batches.push(Array.from(assets));
 },put:async(k,v)=>entries.set(k,v),match:async k=>entries.get(k)};
 const caches={open:async()=>fakeCache,keys:async()=>['ultra-performance-v6.4.1','other-app-cache','ultra-performance-v6.5.0-stride','ultra-performance-v6.6.0-stride','ultra-performance-v6.6.0-stride-coach','ultra-performance-v6.6.0-stride-coach-safety','ultra-performance-v6.6.0-stride-coach-chat-shell','ultra-performance-v6.6.0-stride-coach-chat-contract','ultra-performance-v6.6.0-stride-coach-signed','ultra-performance-v6.6.0-stride-coach-pilot'],delete:async k=>{deleted.push(k);return true}};
 const self={location:{origin},registration:{scope:origin+'/Gym/'},addEventListener:(name,cb)=>handlers[name]=cb,skipWaiting:()=>{},clients:{claim:async()=>{}}};
 const Response={error:()=>({kind:'network-error'})};
 const fetch=async req=>{if(!online)throw Error('offline');return {ok:true,type:'basic',clone(){return this},kind:'online'}};
 vm.runInNewContext(sw,{self,caches,fetch,Request,Response,URL,Promise});
 return {handlers,deleted,batches};
}
test('BR09: SW installation bypasses the HTTP cache for each offline asset',async()=>{
 const {handlers,batches}=mockSW();let task;handlers.install({waitUntil:p=>task=p});await task;
 const [assets,coachAssets,adaptiveAssets]=batches;
 assert.equal(batches.length,3);
 assert.deepEqual(assets.map(request=>new URL(request.url).pathname),[
  '/Gym/','/Gym/index.html','/Gym/privacy.html','/Gym/manifest.webmanifest','/Gym/symbol.svg','/Gym/icon.svg',
  '/Gym/icon-32.png','/Gym/icon-180.png','/Gym/icon-192.png','/Gym/icon-512.png'
 ]);
 assert.deepEqual(coachAssets.map(request=>new URL(request.url).pathname),[
  '/Gym/src/coach/today.mjs','/Gym/src/coach/context.mjs','/Gym/src/coach/contracts.mjs','/Gym/src/coach/engine.mjs'
 ]);
 assert.deepEqual(adaptiveAssets.map(request=>new URL(request.url).pathname),[
  '/Gym/src/coach/adaptive-ui.mjs','/Gym/src/coach/adaptive-plan.mjs','/Gym/src/coach/request-wire.mjs','/Gym/src/coach/exercise-substitution.mjs'
 ]);
 assert.ok([...assets,...coachAssets,...adaptiveAssets].every(request=>request.cache==='reload'));
});
test('BR10: an unavailable Coach module does not prevent installing the core offline app',async()=>{
 const {handlers,batches}=mockSW({coachUnavailable:true});let task;handlers.install({waitUntil:p=>task=p});await task;
 assert.equal(batches.length,1);
 assert.ok(batches[0].some(request=>new URL(request.url).pathname==='/Gym/index.html'));
});
test('QA and loopback also cache the synthetic transport, independently of the local assessment',async()=>{
 for(const origin of ['https://pr-13.stride-66-qa.pages.dev','https://127.0.0.1']){
  const {handlers,batches}=mockSW({origin});let task;handlers.install({waitUntil:p=>task=p});await task;
  assert.equal(batches.length,4);
  assert.deepEqual(batches[3].map(request=>new URL(request.url).pathname),[
   '/Gym/src/coach/chat-session.mjs','/Gym/src/coach/chat-mock.mjs','/Gym/src/coach/chat-contract.mjs','/Gym/src/coach/live-question.mjs'
  ]);
 }
 const {handlers,batches}=mockSW({origin:'https://pr-13.stride-66-qa.pages.dev',chatUnavailable:true});
 let task;handlers.install({waitUntil:p=>task=p});await task;
 assert.equal(batches.length,3);
});
test('the mock QA origin pre-caches its signed adapter',async()=>{
 const origin='https://coach-b3.stride-66-qa.pages.dev';
 const {handlers,batches}=mockSW({origin});let task;handlers.install({waitUntil:p=>task=p});await task;
 assert.equal(batches.length,5);
 assert.deepEqual(batches[4].map(request=>new URL(request.url).pathname),['/Gym/src/coach/chat-wire.mjs']);
});
test('the pilot bundle is cached only on the exact pilot QA origin',async()=>{
 const {handlers,batches}=mockSW({origin:'https://coach-pilot.stride-66-qa.pages.dev'});
 let task;handlers.install({waitUntil:p=>task=p});await task;
 assert.deepEqual(batches[4].map(request=>new URL(request.url).pathname),[
  '/Gym/src/coach/chat-wire.mjs','/Gym/src/coach/pilot-view.mjs','/Gym/src/coach/pilot-device.mjs',
  '/Gym/src/coach/pilot-fixtures.mjs','/Gym/src/coach/pilot-transport.mjs'
 ]);
 const other=mockSW({origin:'https://another.stride-66-qa.pages.dev'});
 other.handlers.install({waitUntil:p=>task=p});await task;
 assert.equal(other.batches.length,4);
});
test('BR06: SW activation deletes only this app’s previous cache, not other apps',async()=>{
 const {handlers,deleted}=mockSW();let task;handlers.activate({waitUntil:p=>task=p});await task;
 assert.deepEqual(deleted,['ultra-performance-v6.4.1','ultra-performance-v6.5.0-stride','ultra-performance-v6.6.0-stride','ultra-performance-v6.6.0-stride-coach','ultra-performance-v6.6.0-stride-coach-safety','ultra-performance-v6.6.0-stride-coach-chat-shell','ultra-performance-v6.6.0-stride-coach-chat-contract','ultra-performance-v6.6.0-stride-coach-signed','ultra-performance-v6.6.0-stride-coach-pilot']);
});
test('BR07: offline navigation uses cached HTML, but missing icons do not',async()=>{
 const htmlUrl='https://tilezzz.github.io/Gym/index.html';
 const {handlers}=mockSW({cacheContents:{[htmlUrl]:{kind:'cached-html'}}});
 let task;handlers.fetch({request:{method:'GET',url:'https://tilezzz.github.io/Gym/page',mode:'navigate'},respondWith:p=>task=p});
 assert.equal((await task).kind,'cached-html');
 handlers.fetch({request:{method:'GET',url:'https://tilezzz.github.io/Gym/icon-180.png',mode:'no-cors'},respondWith:p=>task=p});
 assert.equal((await task).kind,'network-error');
});
test('BR08: SW ignores requests outside /Gym/ and non-GET requests',()=>{
 const {handlers}=mockSW();let handled=false;
 for(const req of [{method:'POST',url:'https://tilezzz.github.io/Gym/'},{method:'GET',url:'https://tilezzz.github.io/other/'},{method:'GET',url:'https://example.com/Gym/'}]){
  handlers.fetch({request:req,respondWith:()=>{handled=true}});
 }
 assert.equal(handled,false);
});
