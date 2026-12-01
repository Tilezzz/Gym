'use strict';
// Local end-to-end harness. Browser requests are routed only to repo files and local workerd.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const { webcrypto, randomBytes } = require('node:crypto');
const { EventEmitter, once } = require('node:events');
const { chromium, webkit } = require('playwright');

const backend = path.resolve(process.argv[2] ?? '');
const backendHead = 'c55907b0a2d1c6797c05f41bc7c4186ecca87abc';
assert.equal(execFileSync('git', ['-C', backend, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), backendHead);
const { Miniflare } = createRequire(path.join(backend, 'package.json'))('miniflare');
const root = path.join(__dirname, '..');
const app = 'https://coach-b3.stride-66-qa.pages.dev';
const api = 'https://coach-b3-api.stride.invalid';
const mockURL = app + '/Gym/?coach-chat=wire-mock';
const adminToken = randomBytes(32).toString('hex');
const storeKey = 'ultra-performance-v6-fresh-20261106';
const isWebKit = Boolean(process.env.STRIDE_WEBKIT_BIN);
const engine = isWebKit ? webkit : chromium;
const mime = { '.html': 'text/html; charset=utf-8', '.mjs': 'application/javascript', '.js': 'application/javascript',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const status = (page, regex) => page.locator('#coach-chat-status').getByText(regex).waitFor();
const proposal = page => page.locator('#coach-chat-proposal');
const quick = (page, intent) => page.locator('[data-action="coach-chat-quick"][data-intent="' + intent + '"]');
const read = page => page.evaluate(key => localStorage.getItem(key), storeKey);

function dayAt(time, zone) { return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(time)); }
async function initialise(browser, runtime, { locale = 'en-GB', timezoneId = 'Europe/Helsinki', clock, width = 390 } = {}) {
  const keys = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const [publicKey, privateJwk] = await Promise.all(['publicKey','privateKey'].map(name => webcrypto.subtle.exportKey('jwk', keys[name])));
  const id = randomBytes(16).toString('hex');
  const kv = await runtime.getKVNamespace('MOCK_PRIVATE_KV');
  await kv.put('up62:device:' + id, JSON.stringify({ publicKey, createdAt: new Date(Date.now() - 1500).toISOString() }));
  const grant = await runtime.dispatchFetch(api + '/coach/admin/grant', { method: 'POST',
    headers: { Origin: app, Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: id }) });
  assert.equal(grant.status, 200);
  const context = await browser.newContext({ locale, timezoneId, viewport: { width, height: 844 }, isMobile: true,
    hasTouch: true, serviceWorkers: 'block' });
  const errors = [], sent = [], unexpected = [];
  const events = new EventEmitter();
  let delay;
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === app && (url.pathname === '/seed' || url.pathname.startsWith('/Gym/'))) {
      if (url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Synthetic fixture</title>' });
      const asset = url.pathname.slice('/Gym/'.length) || 'index.html';
      const target = path.resolve(root, asset);
      assert.ok(target.startsWith(root + path.sep));
      return route.fulfill({ path: target, contentType: mime[path.extname(target)] ?? 'application/octet-stream',
        headers: { 'Content-Security-Policy': "connect-src 'self' " + api } });
    }
    if (url.origin === api && url.pathname === '/coach/chat') {
      const headers = await req.allHeaders();
      if (req.method() === 'POST') {
        assert.equal(headers.origin, app);
        sent.push({ body: JSON.parse(req.postData()), headers });
      }
      const result = await runtime.dispatchFetch(url.href, { method: req.method(), headers, body: req.postData() ?? undefined });
      const body = Buffer.from(await result.arrayBuffer());
      if (req.method() === 'POST') {
        sent.at(-1).status = result.status;
        sent.at(-1).result = JSON.parse(body);
        events.emit('response');
        if (delay) await delay;
      }
      await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body }).catch(() => {});
      return;
    }
    unexpected.push(url.origin + url.pathname);
    await route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  if (clock) await page.clock.setFixedTime(new Date(clock));
  await page.goto(app + '/seed');
  const date = dayAt(clock ?? Date.now(), timezoneId);
  await page.evaluate(async ({ privateJwk, id, key, date }) => {
    const privateKey = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('ultra-performance-auth', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('keys');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, t = db.transaction('keys', 'readwrite');
        t.objectStore('keys').put({ id, privateKey }, 'device');
        t.oncomplete = () => { db.close(); resolve(); };
        t.onerror = () => reject(t.error);
      };
    });
    localStorage.setItem('up62-auto-sync', 'off');
    localStorage.setItem(key, JSON.stringify({
      version: 6, active: null, recovery: [], activities: [],
      plan: [{ id: 'synthetic-plan-private-id', title: 'Synthetic Plan', date,
        kind: 'run-easy', sport: 'run', duration: 40, status: 'planned', locked: false, priority: 'key' }]
    }));
  }, { privateJwk, id, key: storeKey, date });
  return { page, context, sent, errors, unexpected, async waitForPost(count) {
    while (sent.filter(call => call.status).length < count) await once(events, 'response', { signal: AbortSignal.timeout(6000) });
  }, hold() {
    let release;
    delay = new Promise(resolve => { release = resolve; });
    return () => { release(); delay = null; };
  } };
}

async function open(page) {
  await page.locator('#coach-chat-entry').click();
  await page.locator('#coach-chat-title').waitFor();
  await quick(page, 'today').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-action="coach-chat-quick"]').disabled);
}
async function allow(page, all = false) {
  if (all) for (const scope of ['plan', 'check_in', 'load_summary'])
    await page.locator('#coach-consent-form [value="' + scope + '"]').check();
  await page.locator('#coach-consent-form [type="submit"]').click();
}
async function ask(page, text) {
  await page.locator('#coach-chat-input').fill(text);
  await page.locator('#coach-chat-send').click();
}
async function checkIn(page) {
  await page.locator('[data-action="local-coach-check-in"]').click();
  await page.locator('#local-coach-symptoms').selectOption('none');
  await page.locator('#local-coach-energy').selectOption('2');
  await page.locator('#local-coach-legs').selectOption('1');
  await page.locator('#local-coach-check-in-form details summary').click();
  await page.locator('#local-coach-sleep').fill('4.7');
  await page.locator('#local-coach-pattern').selectOption('single_night');
  await page.locator('#local-coach-check-in-form [type="submit"]').click();
}
function verifyWire(call) {
  assert.equal(call.status, 200, JSON.stringify(call.result));
  assert.deepEqual(call.body.history, []);
  assert.equal(call.headers['x-request-id'], call.body.requestId);
  assert.match(call.headers.authorization, /^CoachV2 /);
  assert.doesNotMatch(JSON.stringify(call.body), /synthetic-plan-private-id|Synthetic Plan/);
}

(async () => {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'stride-b4-browser-'));
  let outbound = 0, browser, runtime;
  try {
    runtime = new Miniflare({ modules: true, scriptPath: path.join(backend, 'src/mock-staging.mjs'), modulesRoot: backend,
      compatibilityDate: '2026-07-30', cf: false,
      durableObjects: { MOCK_COORDINATOR: { className: 'CoachCoordinator', useSQLite: true } },
      durableObjectsPersist: path.join(dir,'do'), kvNamespaces: ['MOCK_PRIVATE_KV'], kvPersist: path.join(dir,'kv'),
      bindings: { MOCK_API_ORIGIN: api, MOCK_ADMIN_TOKEN: adminToken, COACH_MOCK_ENABLED: 'true' },
      outboundService: () => { outbound++; return new Response('Unexpected outbound request', { status: 500 }); } });
    browser = await engine.launch(isWebKit ? { executablePath: process.env.STRIDE_WEBKIT_BIN } :
      { executablePath: process.env.STRIDE_CHROMIUM_BIN ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
    const fi = await initialise(browser, runtime, { locale: 'fi-FI', width: 320 });
    const p = fi.page;
    await p.goto(app + '/Gym/');
    await open(p);
    assert.equal(await p.locator('#coach-consent').count(), 0);
    await p.goto(mockURL);
    await checkIn(p);
    await open(p);
    const before = await read(p);
    await ask(p, 'Mitä kevyt harjoittelu tarkoittaa?');
    await status(p, /Hyväksy suostumus/);
    assert.equal(fi.sent.length, 0);
    await allow(p);
    await quick(p, 'adapt').click();
    await status(p, /Suostumus ei kata/);
    assert.equal(fi.sent.length, 0);
    await p.locator('#coach-chat-local-result').getByText('Harkitse kevennystä').waitFor();
    await ask(p, 'Mitä PK tarkoittaa?');
    await p.locator('#coach-chat-thread').getByText('Synteettinen staging-vastaus.').waitFor();
    assert.equal(fi.sent.length, 1);
    verifyWire(fi.sent[0]);
    assert.equal(fi.sent[0].body.context, null);
    assert.equal(fi.sent[0].body.locale, 'fi-FI');
    const release = fi.hold();
    await ask(p, 'Toinen kysymys.');
    await p.locator('#coach-chat-status').getByText(/Muodostetaan/).waitFor();
    await fi.waitForPost(2);
    await p.locator('[data-action="coach-consent-revoke"]').click();
    release();
    assert.equal(await p.locator('#coach-chat-thread article').count(), 0);
    await ask(p, 'Onko yhteys yhä sallittu?');
    await status(p, /Hyväksy suostumus/);
    assert.equal(fi.sent.length, 2);
    await allow(p);
    await p.reload();
    await open(p);
    assert.equal(await p.locator('[data-action="coach-consent-revoke"]').count(), 0);
    assert.equal(await read(p), before);
    assert.deepEqual(fi.unexpected, []);
    assert.deepEqual(fi.errors, []);
    await fi.context.close();
    console.log('FI 320 px: default-off, missing consent, scope veto, signed general question, revoke.');

    const en = await initialise(browser, runtime);
    const q = en.page;
    await q.goto(mockURL);
    await checkIn(q);
    await open(q);
    const enBefore = await read(q);
    await allow(q, true);
    await quick(q, 'adapt').click();
    await proposal(q).waitFor();
    assert.match(await proposal(q).innerText(), /Suggested duration · 20 min/);
    assert.equal(await proposal(q).locator('button,input,a').count(), 0);
    verifyWire(en.sent[0]);
    assert.equal(en.sent[0].body.contextVersion, 'gym-04b2-1');
    assert.equal(en.sent[0].body.context.plans[0].ref, en.sent[0].body.assessment.decision.planRef);
    await ask(q, 'I have chest pain.');
    await status(q, /review your symptoms before exercising/);
    assert.equal(await proposal(q).isVisible(), false);
    assert.equal(en.sent[1].result.safetyGate, 'clarify');
    assert.deepEqual(en.sent[1].body.history, []);
    await en.context.setOffline(true);
    await status(q, /offline/);
    assert.equal(await q.locator('#coach-chat-send').isEnabled(), false);
    assert.equal(en.sent.length, 2);
    await en.context.setOffline(false);
    await q.waitForFunction(() => !document.querySelector('#coach-chat-send').disabled);

    const releaseTimeout = en.hold();
    await ask(q, 'A synthetic timeout.');
    await en.waitForPost(3);
    await status(q, /took too long/);
    releaseTimeout();
    await status(q, /took too long/);
    const releaseCancel = en.hold();
    await ask(q, 'A synthetic cancellation.');
    await en.waitForPost(4);
    await q.locator('#coach-chat-cancel').click();
    await status(q, /cancelled/);
    releaseCancel();
    assert.equal(await proposal(q).isVisible(), false);
    assert.equal(await read(q), enBefore);
    assert.deepEqual(en.unexpected, []);
    assert.deepEqual(en.errors, []);
    await en.context.close();
    console.log('EN 390 px: signed read-only adaptation, stricter symptom gate, offline, timeout and cancel.');

    const wall = Date.now() - 30_000;
    const shift = (15 - new Date(wall).getUTCHours() + 36) % 24 - 12;
    const zone = shift === 0 ? 'Etc/UTC' : 'Etc/GMT' + (shift > 0 ? '-' : '+') + Math.abs(shift);
    const edge = await initialise(browser, runtime, { timezoneId: zone, clock: wall - 12 * 3600000 + 500 });
    const e = edge.page;
    await e.goto(mockURL);
    await checkIn(e);
    await e.clock.setFixedTime(new Date(wall));
    await open(e);
    await allow(e, true);
    await quick(e, 'adapt').click();
    await status(e, /requires a new assessment/);
    assert.equal(await proposal(e).isVisible(), false);
    await e.locator('.coach-chat-local summary').click();
    assert.doesNotMatch(await e.locator('#coach-chat-local-result').innerText(), /Suggested duration|20 min/);
    verifyWire(edge.sent[0]);
    assert.equal(edge.sent[0].body.assessment.decision.action, 'ease');
    assert.equal(edge.sent[0].result.decision.action, 'ask');
    assert.deepEqual(edge.unexpected, []);
    assert.deepEqual(edge.errors, []);
    await edge.context.close();
    assert.equal(outbound, 0);
    console.log("The actual mock Worker's stricter day decision vetoed the read-only proposal after check-in expiry.");
  } finally {
    await browser?.close();
    await runtime?.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
