'use strict';

const assert = require('node:assert/strict');
const https = require('node:https');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { chromium, webkit } = require('playwright');

const key = 'ultra-performance-v6-fresh-20261106';

async function exerciseLibrary(ctx, app, offline, locale) {
  const page = await ctx.newPage();
  const fi = locale === 'fi-FI';
  const save = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const tab = name => page.locator(`nav [data-tab="${name}"]`).click();
  const start = async kind => {
    await tab('train');
    const library = page.locator('[data-action="library-toggle"]');
    if (await library.getAttribute('aria-expanded') === 'false') await library.click();
    await page.locator(`[data-action="choose-kind"][data-kind="${kind}"]`).click();
    await page.locator('details[data-workout-panel="train-time"] summary').click();
    await page.locator('[data-action="minutes"][data-minutes="75"]').click();
    await page.locator('[data-action="start-selected"]').click();
    await page.locator('[data-action="finish-modal"]').waitFor();
  };
  const focus = async id => {
    const index = (await save()).active.session.exercises.findIndex(move => move.id === id);
    assert.ok(index >= 0);
    await page.locator(`[data-action="exercise-jump"][data-index="${index}"]`).click();
    await page.locator('[data-action="swap-toggle"]').click();
  };
  const displayed = () => page.locator('#swap-results [data-action="swap-exercise"]').evaluateAll(buttons => buttons.map(x => x.dataset.id));

  await page.goto(app);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  // Explicit extra mode is accessible in both views and can be abandoned without
  // changing saved data. Logging the same or another sport never completes a plan.
  const before = await save();
  assert.ok(before.plan.length, 'expected existing weekly plan');
  await page.locator('[data-action="extra-workout"]').click();
  await page.locator('[data-action="return-to-plan"]').click();
  assert.deepEqual(await save(), before);
  await page.locator('[data-action="extra-workout"]').click();
  await page.locator('[data-action="choose-kind"][data-kind="run-easy"]').click();
  await page.locator('[data-action="start-selected"]').click();
  await page.locator('[data-action="finish-modal"]').waitFor();
  const extra = await save();
  assert.equal(extra.active.planId, undefined);
  assert.deepEqual(extra.plan, before.plan);
  assert.equal(await page.locator('[data-action="extra-workout"]').count(), 0);
  await page.locator('[data-action="finish-modal"]').click();
  await page.locator('#finish-form [name="rpe"]').selectOption('4');
  await page.locator('#finish-form [name="duration"]').fill('22');
  await page.locator('#finish-form button[type="submit"]').click();
  await page.locator('[data-action="extra-workout"]').waitFor();
  const logged = await save();
  assert.equal(logged.active, null);
  assert.equal(logged.activities[0].planId, undefined);
  assert.equal(logged.activities[0].duration, 22);
  assert.deepEqual(logged.plan, before.plan);
  assert.deepEqual(logged.activities.slice(1), before.activities);
  await start('gym-full-b');
  const inclineBefore = await save();
  await focus('incline');
  assert.deepEqual(await displayed(), ['incline-neutral-db', 'incline-machine', 'incline-cable']);
  await page.locator('#swap-equipment').selectOption('cable');
  assert.deepEqual(await displayed(), ['incline-cable']);
  await page.locator('#swap-level').selectOption('intermediate');
  assert.ok((await displayed()).includes('incline-cable-bench'));
  await page.locator('#swap-equipment').selectOption('machine');
  await page.locator('#swap-results [data-id="incline-machine"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.session.exercises.some(move => move.id === 'incline-machine'), key);
  const original = await save();
  assert.deepEqual(original.activities, inclineBefore.activities);
  assert.deepEqual(original.active.sets.filter(set => set.exerciseId !== 'incline-machine'), inclineBefore.active.sets.filter(set => set.exerciseId !== 'incline'));
  assert.ok(original.active.sets.filter(set => set.exerciseId === 'incline-machine').every(set => set.plannedExerciseId === 'incline'));
  await focus('abs');
  assert.ok((await page.locator('#swap-heading').innerText()).startsWith(fi ? 'Korvaavat liikkeet · ' : 'Exercise alternatives · '));
  assert.deepEqual(await displayed(), ['machine-crunch', 'bw-crunch', 'bw-reverse-crunch']);
  await page.locator('#swap-equipment').selectOption('cable');
  await page.getByText(fi ? /Sopivaa korvaavaa liikettä ei löytynyt/ : /No suitable substitute/).waitFor();
  await page.locator('#swap-equipment').selectOption('');
  await page.locator('#swap-search').fill('hack');
  assert.deepEqual(await displayed(), []);
  await page.locator('#swap-browse').check();
  await page.locator('#swap-results').getByText(fi ? 'Hack-kyykky' : 'Hack squat', { exact: true }).waitFor();
  assert.deepEqual(await displayed(), ['hack']);
  await page.locator('#swap-browse').uncheck();
  await page.locator('#swap-search').fill('');
  await page.locator('#swap-venue').selectOption('home');
  assert.deepEqual(await displayed(), ['bw-crunch', 'bw-reverse-crunch']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await offline(ctx);
  await page.reload();
  await tab('train');
  await focus('abs');
  await page.locator('#swap-venue').selectOption('home');
  await page.locator('#swap-results [data-id="bw-crunch"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.session.exercises.some(move => move.id === 'bw-crunch'), key);
  const changed = await save();
  assert.equal(changed.active.id, original.active.id);
  assert.deepEqual(changed.activities, original.activities);
  assert.deepEqual(changed.active.sets.filter(set => set.exerciseId !== 'bw-crunch'), original.active.sets.filter(set => set.exerciseId !== 'abs'));
  assert.ok(changed.active.sets.filter(set => set.exerciseId === 'bw-crunch').every(set => set.plannedExerciseId === 'abs'));
  const close = page.waitForEvent('dialog').then(dialog => dialog.accept());
  await page.locator('[data-action="discard"]').click();
  await close;
  await page.locator('[data-action="start-selected"]').waitFor();
  await start('home-full');
  await focus('kb-core');
  assert.deepEqual(await displayed(), ['bw-oblique-crunch']);
  await page.locator('#swap-browse').check();
  await page.locator('#swap-level').selectOption('advanced');
  await page.locator('#swap-equipment').selectOption('kettlebell');
  await page.locator('#swap-search').fill(fi ? 'pysty' : 'press');
  const [replacement] = await displayed();
  assert.ok(replacement);
  await page.locator('#swap-results [data-id="' + replacement + '"]').click();
  await page.waitForFunction(([key, replacement]) => JSON.parse(localStorage.getItem(key)).active.session.exercises.some(move => move.id === replacement && move.plannedExerciseId === 'kb-core'), [key, replacement]);
  console.log(locale + ': extra workout, preserved plan/history, incline alternatives, gym/home core alternatives, search, filters, manual replacement, viewport and offline swap passed.');
}

(async () => {
  const root = path.join(__dirname, '..');
  const tlsDir = await mkdtemp(path.join(tmpdir(), 'stride-library-tls-'));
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
    try {
      const bytes = await readFile(file);
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
        'Content-Security-Policy': "connect-src 'self'" }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const app = `https://127.0.0.1:${server.address().port}/Gym/`;
  let browser;
  try {
    browser = process.env.STRIDE_WEBKIT_BIN
      ? await webkit.launch({ executablePath: process.env.STRIDE_WEBKIT_BIN })
      : await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined, args: ['--ignore-certificate-errors'] });
    const offline = async ctx => {
      // WPE cannot reload reliably under Playwright's offline override. Drop
      // HTTPS connections instead so navigation must use the service worker.
      if (process.env.STRIDE_WEBKIT_BIN) {
        disconnectServer = true;
        server.closeAllConnections();
      }
      else await ctx.setOffline(true);
      const [page] = ctx.pages();
      assert.equal(await page.evaluate(async () => {
        try { await fetch('./uncached-library-test'); return false; } catch { return true; }
      }), true);
    };
        for (const [locale, width] of [['fi-FI', 320], ['en-GB', 390]]) {
      disconnectServer = false;
      const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', ignoreHTTPSErrors: true,
        isMobile: true, hasTouch: true, viewport: { width, height: 844 } });
      try { await exerciseLibrary(ctx, app, offline, locale); }
      finally { await ctx.close(); }
    }
  } finally { await browser?.close(); server.close(); await rm(tlsDir, { recursive: true, force: true }); }
})().catch(err => { console.error(err); process.exitCode = 1; });
