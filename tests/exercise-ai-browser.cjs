'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { chromium, webkit } = require('playwright');

const app = 'https://tilezzz.github.io';
const api = 'https://ultra-performance-api.matti-tilvis.workers.dev';
const date = '2026-12-10';
const clock = new Date(date + 'T09:00:00Z');
const endpoint = '/coach/exercise-substitution';
const key = 'ultra-performance-v6-fresh-20261106';
const root = path.join(__dirname, '..');
const mime = { '.html': 'text/html', '.mjs': 'application/javascript', '.js': 'application/javascript',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

async function seed(page, id, privateKey) {
  await page.clock.setFixedTime(clock);
  await page.goto(app + '/seed');
  await page.evaluate(async ({ key, id, privateKey, api, date }) => {
    const signingKey = await crypto.subtle.importKey('jwk', privateKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('ultra-performance-auth', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('keys');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('keys', 'readwrite');
        tx.objectStore('keys').put({ id, privateKey: signingKey }, 'device');
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    localStorage.setItem('ultra-performance-worker-url', api);
    localStorage.setItem('up62-auto-sync', 'off');
    localStorage.setItem(key, JSON.stringify({
      version: 6, profile: {}, active: null, changes: [], proposals: [],
      recovery: [{ date, energy: 4, legs: 1, pain: false }],
      activities: [{ id: 'private-test-id', title: 'Private training title', source: 'manual', date: '2026-12-09',
        startedAt: '2026-12-09T14:00:00Z', duration: 45, sport: 'strength', kind: 'gym-full-b', sessionRpe: 6, legStress: 1,
        notes: 'Private activity notes', sets: [
          { exerciseId: 'abs', done: true, weight: 67.5, reps: 12, rir: 3 },
          { exerciseId: 'machine-crunch', done: true, weight: 22.5, reps: 12, rir: 3 },
          { exerciseId: 'hack', done: true, weight: 90, reps: 10, rir: 3 }
        ] }],
      plan: [{ id: 'synthetic-plan', title: 'Synthetic train', date, sport: 'strength', kind: 'gym-full-b',
        duration: 75, status: 'planned', locked: false, priority: 'key' }]
    }));
  }, { key, id, privateKey, api, date });
  await page.goto(app + '/Gym/');
}

async function setup(ctx, worker, env, requests) {
  await ctx.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === app && url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (url.origin === app && url.pathname.startsWith('/Gym/')) {
      const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
      assert.ok(file.startsWith(root + path.sep));
      return route.fulfill({ path: file, contentType: mime[path.extname(file)] || 'application/octet-stream' });
    }
    if (url.href === api + endpoint) {
      const method = request.method(), body = request.postData();
      if (method === 'POST') requests.push(JSON.parse(body));
      const response = await worker.fetch(new Request(url, { method, headers: await request.allHeaders(), body: body || undefined }), env);
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() }).catch(error => {
        if (!/closed|cancelled|aborted|intercepted/i.test(error.message)) throw error;
      });
      return;
    }
    return route.abort();
  });
}

async function run(browser, backend, locale, scenario) {
  const fi = locale === 'fi-FI';
  const h = await backend.harness({ apiOrigin: api, initialTime: +clock });
  Object.assign(h.env, { COACH_PLANNING_ENABLED: 'true', COACH_PLANNING_DEVICE_ID: backend.ID, COACH_EXERCISE_SUBSTITUTION_ENABLED: 'true' });
  let release, providerEntered;
  const entered = new Promise(resolve => { providerEntered = resolve; });
  const requests = [], calls = [];
  const worker = backend.createWorker({ clock: h.clock, audit() {}, exerciseProviderCall: async input => {
    calls.push(input);
    if (scenario === 'stale') await new Promise(resolve => { release = resolve; providerEntered(); });
    if (scenario === 'approve' && calls.length === 1) {
      return { alternatives: [{ id: 'squat', reasons: ['same-purpose', 'fits-time'] }] };
    }
    return { alternatives: [{ id: 'machine-crunch', reasons: ['same-purpose', 'prior-practice'] }] };
  } });
  const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', isMobile: true, hasTouch: true,
    viewport: { width: fi ? 320 : 390, height: 844 }, serviceWorkers: 'block' });
  try {
    await setup(ctx, worker, h.env, requests);
    const page = await ctx.newPage();
    await seed(page, backend.ID, await crypto.subtle.exportKey('jwk', h.keys.privateKey));
    await page.locator('.workout-focus [data-action="start-plan"]').click();
    await page.locator('[data-action="finish-modal"]').waitFor();
    await page.locator('[data-field="weight"]').first().fill('10');
    await page.locator('[data-field="weight"]').first().press('Tab');
    await page.locator('[data-action="set-done"]').first().click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.sets.some(set => set.done), key);
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const original = await saved();
    const focus = original.active.session.exercises.findIndex(move => move.id === 'abs');
    assert.ok(focus > 0);
    await page.locator(`[data-action="exercise-jump"][data-index="${focus}"]`).click();
    await page.locator('[data-action="swap-toggle"]').click();
    const base = await saved();
    const form = page.locator('#exercise-ai-form');
    await form.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const submit = async consent => {
      await form.locator('[name="goal"]').selectOption('strength');
      await form.locator('[name="tool"][value="machine"]').check();
      if (consent) await form.locator('[name="consent"]').check();
      await form.locator('[type="submit"]').click();
    };
    await submit(false);
    assert.equal(requests.length, 0);
    await submit(true);
    if (scenario === 'approve') {
      await page.getByText(fi ? /AI-suositusta ei saatu/ : /AI recommendation is unavailable/).waitFor();
      assert.equal(await page.locator('[data-action="approve-exercise-substitution"]').count(), 0);
      assert.deepEqual(await saved(), base);
      await submit(true);
    }

    const approve = page.locator('[data-action="approve-exercise-substitution"]');
    if (scenario === 'stale') {
      await entered;
      const other = await ctx.newPage();
      await other.clock.setFixedTime(clock);
      await other.goto(app + '/Gym/');
      await other.locator('[data-action="local-coach-check-in"]').click();
      const checkIn = other.locator('#local-coach-check-in-form');
      await checkIn.locator('[name="symptoms"]').selectOption('urgent');
      await checkIn.locator('[name="energy"]').selectOption('4');
      await checkIn.locator('[type="submit"]').click();
      await checkIn.waitFor({ state: 'hidden' });
      await page.getByText(fi ? /AI-liikevaihto on estetty/ : /AI exercise substitution is paused/).waitFor();
      release();
      assert.equal(await approve.count(), 0);
      assert.equal(requests.length, 1);
      assert.deepEqual(await saved(), base);
      return;
    }
    await approve.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await approve.textContent(), fi ? 'Hyväksy tämä vaihto' : 'Approve this substitution');
    await page.getByText(fi ? /Olet kirjannut aiemmin tämän liikkeen sarjan/ : /You have logged a set for this exercise before/).waitFor();
    assert.deepEqual(await saved(), base, 'offers do not write any workout state');

    const body = requests.at(-1), summary = JSON.parse(calls.at(-1).user);
    assert.equal(body.locale, locale);
    assert.equal(summary.goal, 'strength');
    assert.ok(summary.remainingMinutes <= 75 && summary.availableMinutes > 0);
    assert.equal(summary.original.id, 'abs');
    assert.equal(summary.recovery, 'normal');
    assert.ok(summary.other.some(entry => entry.id === 'rdl'));
    assert.ok(summary.equipment.includes('machine'));
    assert.ok(summary.history.some(row => row.id === 'abs' && row.kg === 67.5));
    assert.ok(summary.history.some(row => row.id === 'machine-crunch' && row.kg === 22.5));
    for (const excluded of ['private-test-id', 'Private training title', 'Private activity notes', backend.ID])
      assert.ok(!JSON.stringify(requests).includes(excluded) && !calls.at(-1).user.includes(excluded));
    await approve.click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.sets.some(set => set.exerciseId === 'machine-crunch'), key);
    const changed = await saved();
    assert.deepEqual(changed.activities, base.activities);
    assert.deepEqual(changed.plan, base.plan);
    assert.equal(changed.active.id, base.active.id);
    assert.deepEqual(changed.active.sets.filter(set => set.exerciseId !== 'machine-crunch'),
      base.active.sets.filter(set => set.exerciseId !== 'abs'));
    assert.ok(changed.active.sets.filter(set => set.exerciseId === 'machine-crunch').every(set => set.weight === 22.5));
    await ctx.setOffline(true);
    await page.locator('[data-action="swap-toggle"]').click();
    await page.getByText(fi ? /AI-suositus tarvitsee verkkoyhteyden/ : /AI alternatives need internet/).waitFor();
    await page.locator('#swap-results [data-id="bw-reverse-crunch"]').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).active.sets.some(set => set.exerciseId === 'bw-reverse-crunch'), key);
    assert.equal(requests.length, 2);
    console.log(locale + ': signed stub, invalid reply, explicit approval, individual history, offline fallback and narrow viewport passed.');
  } finally { release?.(); await ctx.close(); h.s.db.close(); }
}

(async () => {
  const backend = path.resolve(process.argv[2] || '../stride-api');
  const modules = await Promise.all(['src/worker.mjs', 'tests/helpers.mjs', 'src/substitution-library.mjs']
    .map(file => import(pathToFileURL(path.join(backend, file)))));
  const { libraryVersion, exerciseRows } = modules[2];
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  const lib = vm.runInNewContext(html.slice(html.indexOf('const __catalog ='), html.indexOf('const __engine =')) + '\n__catalog');
  const frontRows = Array.from(lib.EXERCISES, exercise => {
    const move = lib.movementInfo[exercise.id];
    return [exercise.id, move.name, move.pattern, move.muscles[0], [...move.equipment], move.level,
      [...move.restrictions], exercise.rest, Boolean(exercise.perSide)];
  });
  assert.deepEqual(frontRows, exerciseRows);
  const { LIBRARY_VERSION } = await import('../src/coach/exercise-substitution.mjs');
  assert.equal(LIBRARY_VERSION, libraryVersion);

  const browser = process.env.STRIDE_WEBKIT_BIN
    ? await webkit.launch({ executablePath: process.env.STRIDE_WEBKIT_BIN })
    : await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined });
  try {
    for (const locale of ['fi-FI', 'en-GB']) await run(browser, Object.assign({}, ...modules), locale, 'approve');
    await run(browser, Object.assign({}, ...modules), 'en-GB', 'stale');
    console.log('An urgent symptom in another view invalidates the pending response and preserves the active workout.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
