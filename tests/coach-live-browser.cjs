'use strict';
// Uses the release URLs, but every browser and provider request stays local.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const { webcrypto, randomBytes } = require('node:crypto');
const { chromium } = require('playwright');
const backend = path.resolve(process.argv[2] || '');
const { Miniflare } = createRequire(path.join(backend, 'package.json'))('miniflare');
const root = path.join(__dirname, '..');
const app = 'https://tilezzz.github.io';
const api = 'https://ultra-performance-api.matti-tilvis.workers.dev';
const key = 'ultra-performance-v6-fresh-20261106';
const admin = randomBytes(32).toString('hex');
const mime = { '.html': 'text/html', '.mjs': 'application/javascript', '.js': 'application/javascript',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

(async () => {
  const calls = [];
  const mf = new Miniflare({ modules: true, scriptPath: path.join(backend, 'src/index.mjs'), modulesRoot: backend,
    compatibilityDate: '2026-07-30', cf: false, kvNamespaces: ['PRIVATE_KV'],
    durableObjects: { COACH_COORDINATOR: { className: 'CoachCoordinator', useSQLite: true } },
    bindings: { COACH_ENABLED: 'true', COACH_PROVIDER: 'openai', COACH_OWNER_ID: 'test-owner',
      COACH_API_ORIGIN: api, COACH_ADMIN_TOKEN: admin, OPENAI_API_KEY: 'synthetic-not-an-api-key' },
    outboundService: async request => {
      assert.equal(request.url, 'https://api.openai.com/v1/responses');
      const body = await request.json();
      const input = JSON.parse(body.input[0].content);
      assert.equal(input.context, null); assert.equal(input.engineDecision, null);
      assert.deepEqual(input.history, []); assert.equal(input.allowedProposal, null);
      assert.equal(body.store, false);
      calls.push(input.message);
      return Response.json({ model: 'gpt-6.1-terra', status: 'completed', output: [{ type: 'message', role: 'assistant',
        content: [{ type: 'output_text', text: JSON.stringify({ answer: 'Stubbed real-mode answer',
          evidenceIds: [], proposedAction: null, needsClarification: false }) }] }] });
    } });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined });
    for (const [locale, width] of [['fi-FI', 320], ['en-GB', 390]]) {
      const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign','verify']);
      const pub = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
      const priv = await webcrypto.subtle.exportKey('jwk', pair.privateKey);
      const id = randomBytes(16).toString('hex');
      await (await mf.getKVNamespace('PRIVATE_KV')).put('up62:device:' + id,
        JSON.stringify({ publicKey: pub, createdAt: new Date().toISOString() }));
      const granted = await mf.dispatchFetch(api + '/coach/admin/grant', { method: 'POST',
        headers: { Origin: app, Authorization: 'Bearer ' + admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: id }) });
      assert.equal(granted.status, 200);
      const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', isMobile: true, hasTouch: true,
        viewport: { width, height: 844 }, serviceWorkers: 'block' });
      const errors = [], sent = [], unexpected = [];
      await ctx.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin === app && url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
        if (url.origin === app && url.pathname.startsWith('/Gym/')) {
          const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
          assert.ok(file.startsWith(root + path.sep));
          return route.fulfill({ path: file, contentType: mime[path.extname(file)] || 'application/octet-stream',
            headers: { 'Content-Security-Policy': "connect-src 'self' " + api } });
        }
        if (url.href === api + '/coach/chat') {
          if (req.method() === 'POST') sent.push(JSON.parse(req.postData()));
          const response = await mf.dispatchFetch(url.href, { method: req.method(), headers: await req.allHeaders(),
            body: req.postData() ?? undefined });
          return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
            body: Buffer.from(await response.arrayBuffer()) });
        }
        unexpected.push(url.origin + url.pathname);
        return route.abort();
      });
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(app + '/seed');
      const data = await page.evaluate(async ({ key, id, priv, api }) => {
        const privateKey = await crypto.subtle.importKey('jwk', priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
        await new Promise((resolve, reject) => {
          const req = indexedDB.open('ultra-performance-auth', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('keys');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const tx = req.result.transaction('keys', 'readwrite');
            tx.objectStore('keys').put({ id, privateKey }, 'device');
            tx.oncomplete = () => { req.result.close(); resolve(); };
            tx.onerror = () => reject(tx.error);
          };
        });
        localStorage.setItem('ultra-performance-worker-url', api);
        localStorage.setItem('up62-auto-sync', 'off');
        const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki' }).format(new Date());
        const store = JSON.stringify({ version: 6, active: null, recovery: [], activities: [],
          plan: [{ id: 'existing', title: 'Private fixture', date, sport: 'run', kind: 'run-easy', duration: 40,
            status: 'planned', locked: false, priority: 'key' }] });
        localStorage.setItem(key, store);
        return store;
      }, { key, id, priv, api });
      await page.goto(app + '/Gym/');
      await page.locator('#coach-chat-entry').click();
      const question = async () => {
        await page.locator('#coach-chat-input').fill('How should I warm up?');
        await page.locator('#coach-chat-send').click();
      };
      await question();
      await page.locator('#coach-chat-status[data-status="needs-consent"]').waitFor();
      assert.equal(sent.length, 0);
      assert.equal(await page.locator('#coach-consent-form input:checked').count(), 0);
      await page.locator('#coach-consent-form button[type=submit]').click();
      await question();
      await page.getByText('Stubbed real-mode answer', { exact: true }).waitFor();
      assert.equal(sent.length, 1);
      const { context, assessment, history, consent } = sent[0];
      assert.deepEqual({ context, assessment, history, provider: consent.provider },
        { context: null, assessment: null, history: [], provider: 'openai' });
      await page.locator('[data-action="coach-consent-revoke"]').click();
      await question();
      await page.locator('#coach-chat-status[data-status="needs-consent"]').waitFor();
      assert.equal(sent.length, 1);
      assert.equal(await page.getByText('Stubbed real-mode answer', { exact: true }).count(), 0);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), data);
      assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
      await ctx.close();
      console.log(locale + ': signed real-mode chat, explicit consent, revocation and unchanged v6 passed');
    }
    assert.equal(calls.length, 2);
  } finally { await browser?.close(); await mf.dispose(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
