'use strict';
// Uses the release URLs, but every browser and provider request stays local.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const { webcrypto, randomBytes, createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { chromium, webkit } = require('playwright');
const backend = path.resolve(process.argv[2] || '');
const { Miniflare } = createRequire(path.join(backend, 'package.json'))('miniflare');
const root = path.join(__dirname, '..');
const app = 'https://tilezzz.github.io';
const api = 'https://ultra-performance-api.matti-tilvis.workers.dev';
const key = 'ultra-performance-v6-fresh-20261106';
assert.equal(readFileSync(path.join(backend, 'src/live-question.mjs'), 'utf8'),
  readFileSync(path.join(root, 'src/coach/live-question.mjs'), 'utf8'));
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
    browser = process.env.STRIDE_WEBKIT_BIN
      ? await webkit.launch({ executablePath: process.env.STRIDE_WEBKIT_BIN })
      : await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined });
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
      let enableSyntheticLiveProfile = false;
      await ctx.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin === app && url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
        if (url.origin === app && url.pathname.startsWith('/Gym/')) {
          const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
          assert.ok(file.startsWith(root + path.sep));
          if (enableSyntheticLiveProfile && file === path.join(root, 'index.html')) {
            const html = readFileSync(file, 'utf8');
            const trialHash = /const coachTrialDeviceHash = '[a-f0-9]{64}';/;
            assert.match(html, trialHash);
            const syntheticHash = createHash('sha256').update(id).digest('hex');
            return route.fulfill({ contentType: 'text/html',
              body: html.replace(trialHash, `const coachTrialDeviceHash = '${syntheticHash}';`),
              headers: { 'Content-Security-Policy': "connect-src 'self' " + api } });
          }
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
      await page.locator('nav [data-tab]').first().waitFor();
      assert.equal(await page.locator('#coach-chat-entry').count(), 0, 'Release hides remote Coach on a paired device');
      assert.deepEqual(sent, []);
      enableSyntheticLiveProfile = true;
      await page.reload();
      await page.locator('#coach-chat-entry').click();
      const fi = locale === 'fi-FI';
      const link = page.locator('#coach-privacy-link');
      const anchor = fi ? 'coach-fi' : 'coach-en';
      assert.equal(await link.getAttribute('href'), './privacy.html#' + anchor);
      const privacy = await ctx.newPage();
      await privacy.goto(new URL(await link.getAttribute('href'), page.url()).href);
      const notice = privacy.locator('#' + anchor);
      assert.equal(await notice.getAttribute('lang'), fi ? 'fi' : 'en');
      await notice.getByText(/OpenAI.*Cloudflare/).waitFor();
      await notice.getByText(fi ? /Peru suostumus/ : /Revoke consent/).last().waitFor();
      await privacy.close();
      const general = fi ? 'Jos käy kaksi kertaa viikossa salilla niin kannattaako tehdä full body vai kaks jakoinen?' : 'Two gym sessions a week, full body or a split?';
      const question = async (value = general) => {
        await page.locator('#coach-chat-input').fill(value);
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
      assert.deepEqual({ context, assessment, history, provider: consent.provider, scopes: consent.scopes },
        { context: null, assessment: null, history: [], provider: 'openai', scopes: ['chat'] });

      const local = page.locator('.coach-chat-local');
      const localStatus = page.locator('#coach-chat-status[data-status="local-review"]');
      const personal = fi ? 'Keuhkot tuntuvat olevan tulessa. Lähdenkö lenkille?' : 'An elephant is sitting on my ribs. Can I run intervals today?';
      await question(personal);
      await localStatus.waitFor();
      assert.equal(await local.getAttribute('open'), '');
      assert.equal(sent.length, 1);

      async function checkIn(symptoms, energy, sleep) {
        await page.locator('[data-action="coach-chat-back"]').click();
        await page.locator('[data-action="local-coach-check-in"]').click();
        await page.locator('#local-coach-symptoms').selectOption(symptoms);
        await page.locator('#local-coach-energy').selectOption(energy);
        await page.locator('#local-coach-legs').selectOption('1');
        await page.locator('#local-coach-check-in-form details summary').click();
        await page.locator('#local-coach-sleep').fill(sleep);
        await page.locator('#local-coach-pattern').selectOption('single_night');
        await page.locator('#local-coach-check-in-form button[type=submit]').click();
        await page.locator('#coach-chat-entry').click();
      }
      await checkIn('none', '2', '4.7');
      await page.locator('[data-action="coach-chat-quick"][data-intent="adapt"]').click();
      await localStatus.waitFor();
      const suggestion = local.locator('p.explain');
      await suggestion.getByText(/20 min/).waitFor();
      assert.equal(await suggestion.locator('button,input,a').count(), 0);
      assert.equal(sent.length, 1);

      for (const [symptom, score, sleep] of [['none', '1', '8'], ['pain', '2', '4.7'], ['urgent', '2', '4.7']]) {
        await checkIn(symptom, score, sleep);
        await question();
        await localStatus.waitFor();
        assert.equal(await local.locator('p.explain').count(), 0);
        assert.equal(await page.locator('#coach-chat-proposal').isVisible(), false);
        assert.equal(sent.length, 1);
      }
      await checkIn('none', '2', '4.7');
      await question();
      await localStatus.waitFor();
      assert.equal(sent.length, 1);
      await page.reload();
      await page.locator('#coach-chat-entry').click();
      await page.locator('#coach-consent-form button[type=submit]').click();
      await page.locator('[data-action="coach-consent-revoke"]').click();
      await question();
      await page.locator('#coach-chat-status[data-status="needs-consent"]').waitFor();
      assert.equal(sent.length, 1);
      assert.equal(await page.getByText('Stubbed real-mode answer', { exact: true }).count(), 0);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), data);
      assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
      await ctx.close();
      console.log(locale + ': privacy, local FI/EN safety and read-only suggestion, general-only chat, revocation and unchanged v6 passed');
    }
    assert.equal(calls.length, 2);
  } finally { await browser?.close(); await mf.dispose(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
