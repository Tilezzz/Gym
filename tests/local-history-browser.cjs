'use strict';
const assert = require('node:assert/strict');
const https = require('node:https');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { chromium, webkit } = require('playwright');
const key = 'ultra-performance-v6-fresh-20261106';
const draftId = 'synthetic-plan';
const locks = `[data-action="lock-plan"][data-id="${draftId}"]`;

(async () => {
  const root = path.join(__dirname, '..');
  const tlsDir = await mkdtemp(path.join(tmpdir(), 'stride-history-tls-'));
  const cert = path.join(tlsDir, 'cert.pem'), privateKey = path.join(tlsDir, 'key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', privateKey, '-out', cert], { stdio: 'ignore' });
  let disconnectServer = false;
  const server = https.createServer({ cert: await readFile(cert), key: await readFile(privateKey) }, async (req, res) => {
    if (disconnectServer) return req.destroy();
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/Gym/')) return res.writeHead(404).end();
    const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
    if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
    const mime = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
      '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
    try { res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' }).end(await readFile(file)); }
    catch { res.destroy(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const app = `https://127.0.0.1:${server.address().port}/Gym/`;
  let browser;
  try {
    browser = process.env.STRIDE_WEBKIT_BIN
    ? await webkit.launch({ executablePath: process.env.STRIDE_WEBKIT_BIN })
    : await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined, args: ['--ignore-certificate-errors'] });
    const ctx = await browser.newContext({ locale: 'fi-FI', timezoneId: 'Europe/Helsinki',
      ignoreHTTPSErrors: true, isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
    await ctx.route('**/*', route => route.request().url().startsWith(app) ? route.continue() : route.abort());
    const a = await ctx.newPage(), b = await ctx.newPage();
    await a.goto(app);
    await a.locator('nav').waitFor();
    await a.waitForFunction(key => localStorage.getItem(key), key);
    await a.evaluate(({ key, draftId }) => {
      const state = JSON.parse(localStorage.getItem(key));
      const date = new Intl.DateTimeFormat('sv-SE').format(new Date());
      state.plan = [{ id: draftId, date, kind: 'run-easy', sport: 'run', title: 'Synthetic run', duration: 40,
        status: 'planned', locked: false, priority: 'key' }];
      localStorage.setItem(key, JSON.stringify(state));
    }, { key, draftId });
    await a.reload();
    await b.goto(app);
    await b.locator(locks).waitFor();
    await a.locator('.workout-focus [data-action="start-plan"]').click();
    await a.locator('[data-action="finish-modal"]').click();
    await a.locator('#finish-form [name="duration"]').fill('38');
    await a.locator('#finish-form button[type="submit"]').click();
    await a.waitForFunction(key => JSON.parse(localStorage.getItem(key)).activities.some(a => a.duration === 38), key);
    const saved = page => page.evaluate(key => localStorage.getItem(key), key);
    const before = await saved(a);
    await b.locator(locks).click();
    if (process.env.STRIDE_REPRODUCE_BASELINE === '1') {
      const lost = await b.evaluate(key => JSON.parse(localStorage.getItem(key)).activities.length, key);
      assert.equal(lost, 0, 'baseline reproduces the lost run');
      console.log('Baseline: stale lock replaced a saved 38-minute run.');
      return;
    }
    await b.getByRole('alert').filter({ hasText: 'Toisessa näkymässä' }).waitFor();
    assert.equal(await saved(b), before);
    console.log('The newer 38-minute run survives the stale lock; the user sees the conflict.');

    const [download] = await Promise.all([b.waitForEvent('download'), b.getByRole('button', { name: 'Vie JSON-varmuuskopio' }).click()]);
    const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(backup.plan.find(p => p.id === draftId).locked, true, 'the rejected edit is available for export');
    b.once('dialog', dialog => dialog.accept());
    await b.getByRole('button', { name: 'Lataa tallennetut tiedot' }).click();
    await b.waitForURL(app);
    await b.getByText('38 min', { exact: false }).first().waitFor();
    await b.locator('nav [data-tab="plan"]').click();

    const activity = async page => {
      await page.locator('[data-action="activity"]').first().click();
      await page.locator('#activity-form [name="duration"]').fill('29');
    };
    await activity(a);
    await Promise.all([a.locator('#activity-form [type="submit"]').click(), b.locator(locks).first().click()]);
    await a.waitForFunction(([key, before]) => localStorage.getItem(key) !== before, [key, before]);
    const afterRace = JSON.parse(await saved(a));
    const added = afterRace.activities.some(a => a.duration === 29);
    const locked = afterRace.plan.find(p => p.id === draftId).locked;
    await (added ? b : a).locator('.save-warning').waitFor();
    assert.notEqual(added, locked, 'Only one simultaneous edit may commit');
    assert.ok(afterRace.activities.some(a => a.duration === 38));

    await a.reload();
    await a.locator('nav [data-tab="train"]').click();
    await a.locator('[data-action="start-selected"]').click();
    await a.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active?.sets?.length, key);
    await b.reload();
    await b.locator('nav [data-tab="settings"]').click();
    const reps = a.locator('[data-field="reps"]').first();
    await reps.fill('9');
    await reps.press('Tab');
    await a.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.sets[0].reps === 9, key);
    const withSet = await saved(a);
    const garmin = { name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([
      { activityId: 'proof', activityType: 'running', activityName: 'Synthetic Garmin', startTimeGMT: '2026-01-01T10:00:00Z', duration: 1800 }
    ])) };
    await b.locator('#garmin-file').setInputFiles(garmin);
    await b.getByRole('alert').filter({ hasText: 'Toisessa näkymässä' }).waitFor();
    assert.equal(await saved(a), withSet, 'stale import cannot replace the logged set');
    await b.reload();
    await b.locator('nav [data-tab="settings"]').click();
    await b.locator('#garmin-file').setInputFiles(garmin);
    await b.waitForFunction(key => JSON.parse(localStorage.getItem(key)).activities.some(a => a.externalId === 'garmin-proof'), key);
    assert.equal(JSON.parse(await saved(b)).active.sets[0].reps, 9, 'a retried import preserves the logged set');

    const priorQuota = await saved(b);
    await b.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, key);
    await b.locator('nav [data-tab="plan"]').click();
    await b.locator(locks).first().click();
    await b.getByRole('alert').filter({ hasText: 'Harjoitustietoja ei voitu tallentaa' }).waitFor();
    assert.equal(await saved(b), priorQuota);

    const unavailable = await ctx.newPage();
    await unavailable.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...args) {
        if (name.endsWith('-writer')) throw new DOMException('Synthetic lock unavailable', 'SecurityError');
        return open.call(this, name, ...args);
      };
    });
    await unavailable.goto(app);
    await unavailable.locator('nav [data-tab="plan"]').click();
    await unavailable.locator(locks).first().click();
    await unavailable.getByRole('alert').filter({ hasText: 'Harjoitustietoja ei voitu tallentaa' }).waitFor();
    assert.equal(await saved(unavailable), priorQuota, 'no unsynchronised fallback is used');
    await unavailable.close();

    await a.waitForFunction(() => navigator.serviceWorker.controller);
    // Drop HTTPS connections on WPE, where the offline override can abort reloads.
    if (process.env.STRIDE_WEBKIT_BIN) {
      disconnectServer = true;
      server.closeAllConnections();
    } else await ctx.setOffline(true);
    await a.reload();
    await a.locator('nav [data-tab="train"]').click();
    await a.locator('[data-field="reps"]').first().waitFor();
    assert.equal(await a.locator('[data-field="reps"]').first().inputValue(), '9');
    await a.locator('[data-field="reps"]').first().fill('10');
    await a.locator('[data-field="reps"]').first().press('Tab');
    await a.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.sets[0].reps === 10, key);
    console.log('Concurrent writes, stale/retried Garmin import, quota failure, unavailable lock and offline save passed.');
  } finally { await browser?.close(); server.close(); await rm(tlsDir, { recursive: true, force: true }); }
})().catch(err => { console.error(err); process.exitCode = 1; });
