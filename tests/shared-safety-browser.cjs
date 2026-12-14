'use strict';

const assert = require('node:assert/strict');
const https = require('node:https');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { chromium, webkit } = require('playwright');

const key = 'ultra-performance-v6-fresh-20261106';
const dayOne = new Date('2026-12-08T21:59:58Z');
const dayTwo = new Date('2026-12-08T22:00:02Z');
const todayStart = page => page.locator('.workout-focus [data-action="start-plan"]');
const checkIn = page => page.locator('#local-coach-check-in-form');
const chooseTab = (page, tab) => page.locator(`nav [data-tab="${tab}"]`).click();
const raw = page => page.evaluate(key => localStorage.getItem(key), key);
const approval = page => checkIn(page).locator('[name="clearSafety"]');

async function load(page, app, day = dayOne) {
  await page.clock.setFixedTime(day);
  await page.goto(app);
  await page.locator('nav').waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}
async function seed(page, app, adjusted = false) {
  await load(page, app);
  await page.waitForFunction(key => localStorage.getItem(key), key);
  await page.evaluate(({ key, adjusted }) => {
    const state = JSON.parse(localStorage.getItem(key));
    state.plan = ['2026-12-08', '2026-12-09'].map((date, index) => ({
      id: 'synthetic-plan-' + index, date, kind: adjusted && index === 0 ? 'run-quality' : 'run-easy', sport: 'run', title: 'Synthetic run',
      duration: 40, status: 'planned', locked: false, priority: 'key'
    }));
    state.activities = [{ id: 'synthetic-history', date: '2026-12-07', startedAt: '2026-12-07T10:00:00Z',
      source: 'manual', title: 'Synthetic history', sport: 'run', kind: 'run-easy', duration: 38,
      distanceKm: 0, sessionRpe: 4, legStress: 1, sets: [] }];
    state.recovery = [{ date: '2026-12-08', energy: adjusted ? 3 : 4, legs: adjusted ? 3 : 1, pain: false }];
    state.active = null;
    localStorage.setItem(key, JSON.stringify(state));
  }, { key, adjusted });
  await page.reload();
  await todayStart(page).waitFor();
  await page.waitForFunction(() => !document.querySelector('.workout-focus [data-action="start-plan"]')?.disabled);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
}
async function fillCheckIn(page, symptom, easing = false) {
  await page.locator('[data-action="local-coach-check-in"]').click();
  await checkIn(page).locator('[name="symptoms"]').selectOption(symptom);
  await checkIn(page).locator('[name="energy"]').selectOption(easing ? '2' : '4');
  if (easing) {
    await checkIn(page).locator('[name="legs"]').selectOption('1');
    await checkIn(page).locator('summary').click();
    await checkIn(page).locator('[name="sleep"]').fill('4.7');
    await checkIn(page).locator('[name="pattern"]').selectOption('single_night');
  }
}
async function submit(page, openAfter = false) {
  await checkIn(page).locator('[type="submit"]').click();
  if (!openAfter) await checkIn(page).waitFor({ state: 'hidden' });
}
function nextAlert(page) {
  return page.waitForEvent('dialog').then(async dialog => {
    const message = dialog.message();
    await dialog.accept();
    return message;
  });
}
async function block(page, button, message) {
  await button.waitFor();
  const id = await button.getAttribute('aria-describedby');
  assert.ok(id);
  assert.equal(await button.isDisabled(), true);
  assert.match(await page.locator(`[id="${id}"]`).innerText(), message);
}
async function withContext(browser, locale, scenario) {
  const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', ignoreHTTPSErrors: true,
    isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  try {
    await scenario(ctx);
  } finally { await ctx.close(); }
}

async function workoutDecision(ctx, app, language, route) {
  const page = await ctx.newPage();
  const adjusted = route === 'quality';
  await seed(page, app, adjusted);
  await fillCheckIn(page, 'none', !adjusted);
  await submit(page);
  if (!adjusted) await page.locator('#local-coach-result .explain').filter({ hasText: '20 min' }).waitFor();
  const expectedKey = await todayStart(page).getAttribute('data-workout');
  const before = JSON.parse(await raw(page));
  const minutes = 40;
  const label = language === 'fi' ? 'Aloita harjoitus' : 'Start workout';

  if (route === 'preview') {
    await page.locator('.workout-focus [data-action="preview-plan"]').click();
  } else if (route === 'plan' || adjusted) {
    await chooseTab(page, 'plan');
    const start = page.locator('[data-action="start-plan"]');
    if (adjusted) assert.match(await start.locator('xpath=..').innerText(), /Easy Base Run.*40 min/s);
  } else if (route === 'train') {
    await chooseTab(page, 'train');
  }
  const button = page.getByRole('button', { name: `${label} · ${minutes} min`, exact: true });
  assert.equal(await button.getAttribute('data-workout'), expectedKey);
  await button.click();
  await page.locator('[data-action="finish-modal"]').waitFor();

  const saved = JSON.parse(await raw(page));
  assert.deepEqual(saved.active.session, JSON.parse(expectedKey).at(-2));
  assert.equal(saved.active.planId, 'synthetic-plan-0');
  assert.equal(saved.active.session.kind, 'run-easy');
  assert.equal(saved.active.session.segments.reduce((sum, segment) => sum + segment.minutes, 0), minutes);
  assert.deepEqual(saved.plan, before.plan);
  assert.deepEqual(saved.activities, before.activities);
  if (adjusted) {
    assert.equal(before.plan[0].kind, 'run-quality');
    assert.equal(saved.active.session.reduced, true);
  }
  console.log(`${language.toUpperCase()} ${route}: visible 40 min matches saved session, plan and history preserved.`);
}

async function reviewShorterRun(page) {
  const panel = page.locator('[data-workout-panel="shorter-workout"]');
  if (!(await panel.evaluate(element => element.open))) await panel.locator('summary').click();
  return page.locator('[data-action="approve-workout"]');
}

async function approveShorterRun(page) {
  const button = await reviewShorterRun(page);
  await button.click();
  await todayStart(page).filter({ hasText: '20 min' }).waitFor();
}

async function acceptedWorkout(ctx, app, offline, language) {
  const page = await ctx.newPage();
  await ctx.route('https://calendar.google.com/**', route => route.fulfill({ body: 'Synthetic calendar' }));
  await seed(page, app);
  const original = JSON.parse(await raw(page));
  await fillCheckIn(page, 'none', true);
  await submit(page);
  await (await reviewShorterRun(page)).waitFor();
  await page.locator('[data-action="keep-workout"]').click();
  assert.match(await todayStart(page).innerText(), /40 min/);

  await approveShorterRun(page);
  assert.deepEqual(JSON.parse(await raw(page)), original);
  await page.reload();
  await todayStart(page).filter({ hasText: '20 min' }).waitFor();
  await todayStart(page).locator('xpath=../..').locator('[data-action="undo-workout-approval"]').click();
  await todayStart(page).filter({ hasText: '40 min' }).waitFor();
  assert.deepEqual(JSON.parse(await raw(page)), original);
  await fillCheckIn(page, 'none', true);
  await submit(page);
  await approveShorterRun(page);

  await chooseTab(page, 'plan');
  await page.locator('[data-action="start-plan"]').filter({ hasText: '20 min' }).waitFor();
  await page.locator('[data-action="preview-plan"][data-id="synthetic-plan-0"]').first().click();
  await page.locator('[data-action="start-plan"]').filter({ hasText: '20 min' }).waitFor();
  await page.locator('#calendar-time').fill('17:30');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), page.locator('#calendar-export-form button').click()]);
  await popup.waitForURL('https://calendar.google.com/**');
  const calendar = new URL(popup.url());
  assert.deepEqual(Object.fromEntries(calendar.searchParams), {
    action: 'TEMPLATE', text: 'Stride: Easy Base Run', dates: '20261208T153000Z/20261208T155000Z',
    stz: 'Europe/Helsinki', etz: 'Europe/Helsinki',
  });
  assert.equal(await popup.evaluate(() => window.opener), null);
  await popup.close();
  await chooseTab(page, 'train');
  const start = page.locator('[data-action="start-selected"]').filter({ hasText: '20 min' });
  await start.waitFor();
  await chooseTab(page, 'today');

  await offline(ctx);
  await page.reload();
  const choice = todayStart(page).filter({ hasText: '20 min' });
  const selected = JSON.parse(await choice.getAttribute('data-workout')).at(-2);
  await choice.click();
  await page.locator('[data-action="finish-modal"]').waitFor();
  const active = JSON.parse(await raw(page)).active;
  assert.deepEqual(active.session, selected);
  assert.equal(active.plannedMinutes, 40);
  assert.equal(active.availableMinutes, 20);
  assert.deepEqual(JSON.parse(await raw(page)).plan, original.plan);
  await page.reload();
  await page.locator('.workout-focus [data-action="tab"][data-tab="train"]').click();
  await page.locator('[data-action="finish-modal"]').click();
  await page.locator('#finish-form [name="duration"]').fill('18');
  await page.locator('#finish-form button[type="submit"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).activities[0]?.duration === 18, key);
  const saved = JSON.parse(await raw(page));
  assert.equal(saved.active, null);
  assert.equal(saved.activities[0].plannedMinutes, 40);
  assert.equal(saved.activities[0].availableMinutes, 20);
  assert.deepEqual(saved.activities.slice(1), original.activities);
  assert.equal(saved.plan[0].duration, 40);
  console.log(`${language}: accepted 20 min in all views, undo, calendar, offline reload and a separate 18 min result passed.`);
}

async function staleApproval(ctx, app) {
  const a = await ctx.newPage(), b = await ctx.newPage();
  await seed(a, app);
  const original = await raw(a);
  await fillCheckIn(a, 'none', true);
  await submit(a);
  await approveShorterRun(a);
  await load(b, app);
  const bStart = todayStart(b).filter({ hasText: '20 min' });
  await bStart.waitFor();
  const staleKey = await bStart.getAttribute('data-workout');
  await a.bringToFront();
  await a.locator('[data-action="undo-workout-approval"]').click();
  const fresh = todayStart(b).filter({ hasText: '40 min' });
  await fresh.waitFor();
  await fresh.evaluate((button, expected) => { button.dataset.workout = expected; button.click(); }, staleKey);
  await b.locator('#toast').filter({ hasText: /confirm/i }).waitFor();
  assert.equal(await raw(b), original);

  await approveShorterRun(a);
  await bStart.waitFor();
  await b.clock.setFixedTime(dayTwo);
  await bStart.evaluate(button => button.click());
  await todayStart(b).and(b.locator('[data-id="synthetic-plan-1"]')).waitFor();
  assert.equal(await raw(b), original);
  await b.clock.setFixedTime(dayOne);
  await b.reload();
  await todayStart(a).filter({ hasText: '40 min' }).waitFor();
  await fillCheckIn(a, 'none', true);
  await submit(a);
  await approveShorterRun(a);
  await bStart.waitFor();

  await fillCheckIn(a, 'urgent');
  await submit(a);
  await block(b, todayStart(b), /flagged an urgent symptom/);
  assert.equal(await raw(a), original);
  console.log('EN: stale acceptance cannot start after undo, midnight or a new shared symptom.');
}

async function restoreInvalidatesApproval(ctx, app) {
  const page = await ctx.newPage();
  await seed(page, app);
  const original = await raw(page);
  await fillCheckIn(page, 'none', true);
  await submit(page);
  await approveShorterRun(page);
  await chooseTab(page, 'settings');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#backup-file').setInputFiles({
    name: 'synthetic-v6.json', mimeType: 'application/json', buffer: Buffer.from(original)
  });
  await page.locator('#toast').filter({ hasText: 'varmuuskopio palautettu' }).waitFor();
  await chooseTab(page, 'today');
  await todayStart(page).filter({ hasText: '40 min' }).waitFor();
  await page.reload();
  await todayStart(page).filter({ hasText: '40 min' }).waitFor();
  assert.deepEqual(JSON.parse(await raw(page)), JSON.parse(original));
  console.log('EN: byte-identical v6 restore invalidates the approval without changing plan or history.');
}

async function raceApprovedStart(ctx, app) {
  const a = await ctx.newPage(), b = await ctx.newPage();
  await seed(a, app);
  const original = JSON.parse(await raw(a));
  await fillCheckIn(a, 'none', true);
  await submit(a);
  await approveShorterRun(a);
  await load(b, app);
  const selected = page => todayStart(page).filter({ hasText: '20 min' });
  await selected(b).waitFor();
  // Both views submit before either sees the other’s storage notifications.
  await Promise.all([a, b].map(page => selected(page).evaluate(button => { button.click(); button.click(); })));
  await a.waitForFunction(key => Boolean(JSON.parse(localStorage.getItem(key)).active), key);
  const active = JSON.parse(await raw(a));
  await b.reload();
  await b.getByRole('button', { name: 'Continue workout' }).first().waitFor();
  assert.deepEqual(JSON.parse(await raw(b)), active);
  assert.equal(active.active.session.estimatedMinutes, 20);
  assert.deepEqual(active.plan, original.plan);
  assert.deepEqual(active.activities, original.activities);
  console.log('EN: concurrent starts and double taps produce one active draft.');
}

async function approvalStorageFault(ctx, app) {
  const page = await ctx.newPage();
  await seed(page, app);
  const before = await raw(page);
  await fillCheckIn(page, 'none', true);
  await submit(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'workout-approval') throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  const button = await reviewShorterRun(page);
  const failed = nextAlert(page);
  await button.click();
  assert.match(await failed, /could not be saved/);
  await todayStart(page).filter({ hasText: '40 min' }).waitFor();
  assert.equal(await raw(page), before);
  console.log('EN: failed approval write leaves the original start and v6 data intact.');
}

async function sharedHold(ctx, app, offline) {
  const a = await ctx.newPage(), b = await ctx.newPage();
  // Simulate a suspended view that missed storage, broadcast and foreground events.
  await b.addInitScript(() => {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      const wake = (this === window && ['storage', 'focus'].includes(type)) ||
        (this === document && type === 'visibilitychange') ||
        (typeof BroadcastChannel !== 'undefined' && this instanceof BroadcastChannel && type === 'message');
      return add.call(this, type, wake && typeof listener === 'function' ? function (event) {
        if (!window.suppressSafetyTestEvents) listener.call(this, event);
      } : listener, options);
    };
  });
  await seed(a, app);
  const original = await raw(a);
  await load(b, app);
  await fillCheckIn(b, 'none', true);
  await submit(b);
  await b.locator('#local-coach-result .explain').filter({ hasText: '20 min' }).waitFor();
  assert.equal(await todayStart(b).isEnabled(), true);
  await b.evaluate(() => { window.suppressSafetyTestEvents = true; });
  await fillCheckIn(a, 'urgent');
  await submit(a);
  const urgent = /Today’s Coach check-in flagged an urgent symptom/;
  await block(a, todayStart(a), urgent);
  assert.equal(await todayStart(b).isEnabled(), true, 'the second view still shows the enabled, stale button');
  const staleStart = nextAlert(b);
  await todayStart(b).click();
  assert.match(await staleStart, urgent);
  await block(b, todayStart(b), urgent);
  assert.equal(await b.locator('#local-coach-result .explain').count(), 0);

  await b.evaluate(() => { window.suppressSafetyTestEvents = false; });
  await chooseTab(b, 'plan');
  await block(b, b.locator('[data-action="start-plan"]'), urgent);
  await b.locator('[data-action="preview-plan"][data-id="synthetic-plan-0"]').first().click();
  await block(b, b.locator('[data-action="start-plan"]'), urgent);
  await b.locator('[data-action="close-preview"]').click();
  await chooseTab(b, 'train');
  await block(b, b.locator('[data-action="start-selected"]'), urgent);
  await b.locator('[data-action="library-toggle"]').click();
  await b.locator('[data-action="choose-kind"][data-kind="gym-full-a"]').click();
  await block(b, b.locator('[data-action="start-selected"]'), urgent);
  await chooseTab(b, 'today');
  await fillCheckIn(b, 'none');
  assert.match(await approval(b).locator('xpath=..').textContent(), /cleared by a healthcare professional/);
  assert.equal(await approval(b).isChecked(), false);
  await submit(b);
  await block(b, todayStart(b), urgent);
  assert.equal(await raw(b), original, 'blocked attempts and check-ins leave v6 bytes unchanged');

  await offline(ctx);
  await a.clock.setFixedTime(dayTwo);
  await b.clock.setFixedTime(dayTwo);
  await a.reload();
  await b.reload();
  const previous = /previously recorded urgent symptom/;
  await block(b, todayStart(b), previous);
  await fillCheckIn(b, 'none');
  await submit(b);
  await block(b, todayStart(b), previous);
  await fillCheckIn(b, 'none');
  await approval(b).check();
  await fillCheckIn(a, 'pain');
  await submit(a);
  const staleApproval = nextAlert(b);
  await submit(b, true);
  assert.match(await staleApproval, /safety status changed in another view/);
  await checkIn(b).locator('xpath=..').locator('[data-action="close"]').click();
  await block(b, todayStart(b), urgent);
  assert.equal(await raw(a), original);

  await a.clock.setFixedTime(new Date('2026-12-09T22:00:02Z'));
  await b.clock.setFixedTime(new Date('2026-12-09T22:00:02Z'));
  await a.reload();
  await b.reload();
  await fillCheckIn(b, 'none');
  assert.match(await approval(b).locator('xpath=..').textContent(), /cleared by a healthcare professional/);
  await approval(b).check();
  await submit(b);
  await a.waitForFunction(() => !document.querySelector('#local-coach-result')?.textContent.includes('urgent symptom'));
  await chooseTab(b, 'train');
  await b.locator('[data-action="start-selected"]').click();
  await b.locator('[data-action="finish-modal"]').waitFor();
  const withActive = await raw(b);
  assert.deepEqual(JSON.parse(withActive).activities, JSON.parse(original).activities);
  assert.deepEqual(JSON.parse(withActive).plan, JSON.parse(original).plan);
  await a.reload();
  await a.getByRole('button', { name: 'Continue workout' }).first().waitFor();
  await fillCheckIn(a, 'illness');
  await submit(a);
  assert.equal(await raw(a), withActive);
  await b.reload();
  await b.getByRole('button', { name: 'Continue workout' }).first().click();
  await b.locator('[data-action="finish-modal"]').waitFor();
  assert.equal(await raw(b), withActive);
  console.log('EN: stale start, all start routes, proposal invalidation, shared approval, midnight, offline reopening and active/history preservation passed.');
}

async function sameDayCorrection(ctx, app, locale) {
  const a = await ctx.newPage(), b = await ctx.newPage();
  for (const page of [a, b]) await page.clock.setFixedTime(dayOne);
  await seed(a, app);
  await load(b, app);
  const original = await raw(a);
  await fillCheckIn(a, 'pain');
  await submit(a);
  await b.reload();
  await todayStart(b).waitFor();
  assert.ok(await todayStart(b).isDisabled());
  await b.locator('[data-action="local-coach-refresh"]').click();
  await checkIn(b).waitFor();
  assert.match(await approval(b).locator('xpath=..').textContent(),
    locale === 'fi-FI' ? /oiremerkintä oli virheellinen tai oireet ovat poistuneet/ : /earlier symptom entry was incorrect or the symptoms have resolved/);
  assert.equal(await approval(b).isChecked(), false);
  await checkIn(b).locator('[name="symptoms"]').selectOption('none');
  await checkIn(b).locator('[name="energy"]').selectOption('4');
  await submit(b);
  assert.ok(await todayStart(b).isDisabled(), 'a symptom-free answer alone cannot clear a hold');
  await fillCheckIn(b, 'none');
  await approval(b).check();
  await submit(b);
  await b.waitForFunction(() => !document.querySelector('.workout-focus [data-action="start-plan"]')?.disabled);
  await a.reload();
  await todayStart(a).waitFor();
  assert.equal(await todayStart(a).isEnabled(), true);
  assert.equal(await raw(a), original, 'correction preserves the original v6 data');
  await fillCheckIn(a, 'urgent');
  await submit(a);
  await fillCheckIn(a, 'none');
  assert.match(await approval(a).locator('xpath=..').textContent(),
    locale === 'fi-FI' ? /terveydenhuollon ammattilainen/ : /cleared by a healthcare professional/);
  await submit(a);
  assert.ok(await todayStart(a).isDisabled(), 'urgent hold persists without explicit clearance');
  console.log(locale + ': same-day review, explicit correction and urgent hold passed.');
}

async function storageFault(ctx, app, offline) {
  const a = await ctx.newPage(), b = await ctx.newPage();
  await seed(a, app);
  await load(b, app);
  const original = await raw(a);
  await a.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'coach-safety' && !window.allowSafetyTestWrite) throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await fillCheckIn(a, 'pain');
  const failed = nextAlert(a);
  await submit(a, true);
  const unavailable = /Yhteistä turvallisuustilaa ei voitu varmistaa/;
  assert.match(await failed, unavailable);
  await b.locator('#workout-start-warning').filter({ hasText: unavailable }).waitFor();
  await block(b, todayStart(b), unavailable);
  await offline(ctx);
  await b.reload();
  await b.locator('#workout-start-warning').filter({ hasText: unavailable }).waitFor();
  await block(b, todayStart(b), unavailable);
  assert.equal(await raw(b), original);
  await a.evaluate(() => { window.allowSafetyTestWrite = true; });
  await checkIn(a).locator('[name="symptoms"]').selectOption('pain');
  await checkIn(a).locator('[name="energy"]').selectOption('4');
  await submit(a);
  const recorded = /Tämän päivän Coach-check-inissä ilmoitettiin oireesta/;
  await b.locator('#workout-start-warning').filter({ hasText: recorded }).waitFor();
  await block(b, todayStart(b), recorded);
  assert.equal(await raw(b), original);

  await b.evaluate(key => new Promise((resolve, reject) => {
    const open = indexedDB.open(key + '-writer', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('lock', 'readwrite');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
      tx.objectStore('lock').put({ version: 99 }, 'coach-safety');
    };
  }), key);
  await b.reload();
  await block(b, todayStart(b), unavailable);
  assert.equal(await raw(b), original);
  console.log('FI: failed durable write blocks both views after offline reload, retry restores the hold, unsupported versions fail closed.');
}

async function unavailableStorage(ctx, app) {
  const a = await ctx.newPage(), b = await ctx.newPage();
  await seed(a, app);
  await load(b, app);
  const original = await raw(a);
  await a.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    const setItem = Storage.prototype.setItem;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'coach-safety') throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      return put.call(this, value, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'stride-coach-safety-signal') throw new DOMException('Synthetic storage failure', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await fillCheckIn(a, 'urgent');
  const failed = nextAlert(a);
  await submit(a, true);
  const unavailable = /Shared safety status could not be verified/;
  assert.match(await failed, unavailable);
  await b.locator('#workout-start-warning').filter({ hasText: unavailable }).waitFor();
  await b.evaluate(() => window.dispatchEvent(new Event('focus')));
  await chooseTab(b, 'train');
  await block(b, b.locator('[data-action="start-selected"]'), unavailable);
  assert.equal(await raw(b), original);
  console.log('EN: both storage writes failed, so connected views stay blocked in memory and v6 stays unchanged.');
}

(async () => {
  const root = path.join(__dirname, '..');
  const tlsDir = await mkdtemp(path.join(tmpdir(), 'stride-safety-tls-'));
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
        try { await fetch('./uncached-safety-test'); return false; } catch { return true; }
      }), true);
    };
    for (const [locale, language] of [['fi-FI', 'fi'], ['en-GB', 'en']]) {
      for (const route of ['today', 'train', 'plan', 'preview', 'quality']) {
        await withContext(browser, locale, ctx => workoutDecision(ctx, app, language, route));
      }
    }
    for (const locale of ['fi-FI', 'en-GB']) {
      await withContext(browser, locale, ctx => acceptedWorkout(ctx, app, offline, locale));
      disconnectServer = false;
    }
    await withContext(browser, 'en-GB', ctx => staleApproval(ctx, app));
    await withContext(browser, 'en-GB', ctx => approvalStorageFault(ctx, app));
    await withContext(browser, 'en-GB', ctx => restoreInvalidatesApproval(ctx, app));
    await withContext(browser, 'en-GB', ctx => raceApprovedStart(ctx, app));
    await withContext(browser, 'en-GB', ctx => sharedHold(ctx, app, offline));
    disconnectServer = false;
    for (const locale of ['fi-FI', 'en-GB']) {
      await withContext(browser, locale, ctx => sameDayCorrection(ctx, app, locale));
    }
    await withContext(browser, 'fi-FI', ctx => storageFault(ctx, app, offline));
    disconnectServer = false;
    await withContext(browser, 'en-GB', ctx => unavailableStorage(ctx, app));
  } finally { await browser?.close(); server.close(); await rm(tlsDir, { recursive: true, force: true }); }
})().catch(err => { console.error(err); process.exitCode = 1; });
