'use strict';
// Exercise the production-shaped browser flow entirely with synthetic data.
const assert = require('node:assert/strict');
const { webcrypto, createHash, randomBytes } = require('node:crypto');
const path = require('node:path');
const { chromium } = require('playwright');

const app = 'https://tilezzz.github.io';
const api = 'https://ultra-performance-api.matti-tilvis.workers.dev';
const date = '2026-12-09';
const key = 'ultra-performance-v6-fresh-20261106';
const root = path.join(__dirname, '..');
const mime = { '.html': 'text/html', '.mjs': 'application/javascript', '.js': 'application/javascript',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

function modelStub(locale) {
  const fi = locale === 'fi-FI';
  return {
    sessions: [
      { slot: 0, title: fi ? 'Kevennetty kyykky ja soutu' : 'Reduced squat and rows', kind: 'strength', minutes: 25,
        rationale: fi ? 'Pidä kyykky mukana vähentämällä kuormaa ja sarjoja raskaan treenin jälkeen.' : 'Keep squat practice with fewer and lighter sets after heavy leg work.',
        exercises: [{ id: 'squat', sets: 2, reps: 6, restSeconds: 120, rir: 3, kg: 72.5 },
          { id: 'row', sets: 2, reps: 8, restSeconds: 90, rir: 3, kg: null }], segments: [] },
      { slot: 1, title: fi ? 'Kevyt peruskestävyys' : 'Easy aerobic run', kind: 'run-easy', minutes: 30,
        rationale: fi ? 'Pidä juoksun rytmi kevyellä lenkillä.' : 'Keep running consistency with an easy session.',
        exercises: [], segments: [{ title: fi ? 'Kevyt juoksu' : 'Easy run', effort: 'easy', minutes: 30 }] }
    ],
    omitted: ['planned-strength', 'planned-quality', 'planned-long', 'planned-upper'],
    nextWeek: fi ? 'Arvioi kyykky uudelleen palautumisen perusteella.' : 'Reassess squatting after recovery.',
    goalImpacts: fi ? ['Voimaärsyke säilyy.', 'Aerobinen harjoittelu jatkuu.'] : ['Keep strength stimulus.', 'Maintain aerobic continuity.']
  };
}

async function seed(page, id, privateKey) {
  await page.goto(app + '/seed');
  await page.evaluate(async ({ key, id, privateKey, api, date }) => {
    const privateCrypto = await crypto.subtle.importKey('jwk', privateKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('ultra-performance-auth', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('keys');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('keys', 'readwrite');
        tx.objectStore('keys').put({ id, privateKey: privateCrypto }, 'device');
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    localStorage.setItem('ultra-performance-worker-url', api);
    localStorage.setItem('up62-auto-sync', 'off');
    localStorage.setItem(key, JSON.stringify({
      version: 6, profile: {}, active: null, changes: [], proposals: [],
      recovery: [{ date, energy: 2, legs: 3, sleepHours: 4.7 }],
      activities: [{ id: 'prior-strength', title: 'Private training title', source: 'manual', date: '2026-12-08',
        startedAt: '2026-12-08T14:00:00Z', duration: 45, sport: 'strength', kind: 'gym-lower', sessionRpe: 9, legStress: 3,
        notes: 'Private activity notes', sets: [{ exerciseId: 'squat', done: true, weight: 80, reps: 6, rir: 2 }] }],
      plan: [{ id: 'planned-strength', title: 'Original lower body', date, sport: 'strength', kind: 'gym-lower',
        duration: 55, status: 'planned', locked: false, priority: 'key' },
      { id: 'planned-quality', title: 'Original intervals', date: '2026-12-10', sport: 'run', kind: 'run-quality',
        duration: 45, status: 'planned', locked: false, priority: 'key' },
      { id: 'planned-long', title: 'Original long run', date: '2026-12-11', sport: 'run', kind: 'run-long',
        duration: 60, status: 'planned', locked: false, priority: 'key' },
      { id: 'planned-upper', title: 'Original upper body', date: '2026-12-12', sport: 'strength', kind: 'gym-upper',
        duration: 45, status: 'planned', locked: false, priority: 'key' }]
    }));
  }, { key, id, privateKey, api, date });
  await page.goto(app + '/Gym/');
}

async function run(browser, locale, width) {
  const keys = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privateKey = await webcrypto.subtle.exportKey('jwk', keys.privateKey);
  const id = randomBytes(16).toString('hex');
  const sent = [], unexpected = [], errors = [];
  let denyRequest = true;
  let providerFailure = true;
  let outsideSlot = true;
  let requested = 0;
  const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', isMobile: true, hasTouch: true,
    viewport: { width, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === app && url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (url.origin === app && url.pathname.startsWith('/Gym/')) {
      const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
      assert.ok(file.startsWith(root + path.sep));
      return route.fulfill({ path: file, contentType: mime[path.extname(file)] || 'application/octet-stream' });
    }
    if (url.href === api + '/coach/plan') {
      const headers = { 'Access-Control-Allow-Origin': app, 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Request-ID',
        'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      requested++;
      const body = request.postData(), parsed = JSON.parse(body);
      const wireHeaders = await request.allHeaders();
      const [providedId, timestamp, nonce, signature] = wireHeaders.authorization.replace(/^CoachV2 /, '').split(':');
      assert.equal(providedId, id);
      assert.equal(wireHeaders['x-request-id'], parsed.requestId);
      const signed = ['STRIDE-COACH-V2', 'POST', '/coach/plan', api, id, timestamp, nonce, parsed.requestId,
        createHash('sha256').update(body).digest('hex')].join('\n');
      assert.equal(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.publicKey,
        Buffer.from(signature, 'base64url'), Buffer.from(signed)), true);
      assert.ok(!body.includes('Private activity notes') && !body.includes('Private training title'));
      if (denyRequest) {
        denyRequest = false;
        return route.fulfill({ status: 403, headers, body: '{"error":{"code":"scope_required"}}' });
      }
      if (providerFailure) {
        providerFailure = false;
        return route.fulfill({ status: 502, headers, body: '{"error":{"code":"provider_failed"}}' });
      }
      if (outsideSlot) {
        outsideSlot = false;
        assert.equal(Object.hasOwn(parsed.context,'sessionLimit'),false);
        const proposal = modelStub(locale);
        proposal.sessions = proposal.sessions.slice(0,1);
        proposal.goalImpacts = parsed.context.goals.map(()=> 'Maintain the training goal.');
        return route.fulfill({ headers, body: JSON.stringify(proposal) });
      }
      sent.push(parsed);
      return route.fulfill({ headers, body: JSON.stringify(modelStub(locale)) });
    }
    unexpected.push(url.href);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-12-09T08:00:00Z'));
  await seed(page, id, privateKey);
  const form = page.locator('#adaptive-coach-form');
  const submit = form.locator('button[type="submit"]');
  const adaptive = page.locator('[data-adaptive-workout]');
  const details = form.locator('#adaptive-details');
  assert.notEqual(await details.getAttribute('open'), null, 'missing preferences open the details');
  assert.ok((await form.locator('#adaptive-summary').innerText()).includes('55 min'), 'next planned workout used');
  assert.ok((await form.locator('[name="intent"]').inputValue()).length > 0);
  assert.equal(await form.locator('[name="experience"]').inputValue(), '');
  assert.equal(await form.locator('[name="equipment"]:checked').count(),0);
  assert.equal(await form.locator('[name="limitWeek"]').isChecked(),false);
  assert.equal(await form.locator('[name="limitWeek"]').isVisible(),true);
  await submit.click();
  assert.equal(requested,0, 'no default consent');
  await form.locator('[name="consent"]').check();
  await submit.click();
  await form.getByRole('status').filter({ hasText: locale === 'fi-FI' ? 'Valitse kokemustaso' : 'Select your training experience' }).waitFor();
  assert.equal(requested,0,'unconfirmed equipment and experience stay local');
  await form.locator('[name="experience"]').selectOption('advanced');
  await form.locator('[name="equipment"][value="gym"]').check();
  await form.locator('[name="equipment"][value="running"]').check();
  await form.locator('[name="consent"]').check();
  await submit.click();
  await form.getByRole('status').filter({ hasText: locale === 'fi-FI' ? 'laiteoikeutta' : 'device access' }).waitFor();
  assert.equal(denyRequest, false, 'one-click default request was sent');
  await form.locator('[name="consent"]').check();
  await submit.click();
  await form.getByRole('status').filter({ hasText: locale === 'fi-FI' ? 'AI-palvelu ei vastannut' : 'AI provider could not' }).waitFor();
  assert.equal(providerFailure, false);
  await form.locator('[name="consent"]').check();
  await submit.click();
  await form.getByRole('status').filter({ hasText: locale === 'fi-FI' ? 'muita treenipäiviä' : 'other training days' }).waitFor();
  assert.equal(await page.locator('#adaptive-proposal').count(),0,'off-slot omissions cannot produce an offer');
  assert.equal(outsideSlot,false);
  if (await details.getAttribute('open') === null) await details.locator('summary').click();
  const dateField = await form.locator('[name="day1"]').boundingBox();
  const minutesField = await form.locator('[name="minutes1"]').boundingBox();
  assert.ok(dateField.y + dateField.height <= minutesField.y, 'date and duration must stack on phones');
  const fields = { intent: locale === 'fi-FI' ? 'Ehdota kaksi treeniä raskaiden jalkojen viikkoon.' : 'Plan two sessions with heavy legs.',
    strength: 'Stronger squat', running: 'Sub 1:35 half marathon', day1: date, day2: '2026-12-10' };
  const publish = async () => {
    if (await details.getAttribute('open') === null) await details.locator('summary').click();
    for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(value);
    await form.locator('[name="limitWeek"]').check();
  };
  await form.locator('[name="intent"]').fill(fields.intent);
  await form.locator('[name="strength"]').fill('');
  await form.locator('[name="running"]').fill('');
  await form.locator('[name="consent"]').check();
  await submit.click();
  await form.getByRole('status').filter({ hasText: locale === 'fi-FI' ? 'Anna vähintään yksi tavoite' : 'Enter at least one goal' }).waitFor();
  assert.equal(sent.length, 0, 'missing goal must stay local');
  await publish();
  await submit.click();
  assert.equal(sent.length, 0, 'unchecked consent must not request coaching');
  assert.equal(await form.locator('[name="intent"]').inputValue(), fields.intent);
  await form.locator('[name="consent"]').check();
  await submit.click();
  await page.locator('#adaptive-proposal').waitFor();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].context.recovery.status, 'limited');
  assert.equal(sent[0].context.recovery.legLoad, 'high');
  assert.equal(sent[0].context.sessionLimit, 2);
  assert.equal(sent[0].context.planned.length, 4);
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const before = await read();
  await page.locator('[data-action="adaptive-approve"]').click();
  await adaptive.waitFor();
  assert.deepEqual(await read(), before, 'approval uses dedicated storage and does not rewrite v6');
  // Every new request, including after reload, requires an explicit weekly replacement choice and fresh consent.
  const assertFresh = async () => {
    await form.waitFor();
    assert.equal(await form.locator('[name="limitWeek"]').isChecked(),false);
    assert.equal(await form.locator('[name="consent"]').isChecked(),false);
    assert.equal(await form.locator('[name="day2"]').inputValue(),'');
    assert.equal(await form.locator('[name="experience"]').inputValue(),'advanced');
    assert.equal(await details.getAttribute('open'),null);
  };
  await assertFresh();
  await page.reload();
  await adaptive.waitFor();
  await assertFresh();
  const savedId = await adaptive.getAttribute('data-adaptive-workout');
  await page.locator('nav [data-tab="plan"]').click();
  await page.locator(`[data-adaptive-workout="${savedId}"]`).waitFor();
  assert.equal(await page.locator('[data-adaptive-workout]').count(), 2);
  assert.equal(await page.getByText('Original long run', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Original upper body', { exact: true }).count(), 0);
  await page.locator('nav [data-tab="train"]').click();
  await adaptive.locator('[data-action="preview-adaptive"]').click();
  await adaptive.getByText('RIR 3', { exact: false }).first().waitFor();
  await ctx.setOffline(true);
  await adaptive.locator('[data-action="start-adaptive"]').click();
  await page.locator('[data-action="finish-modal"]').waitFor();
  let active = (await read()).active;
  assert.equal(active.planId, savedId);
  assert.deepEqual(active.sets.slice(0, 3).map(set => [set.exerciseId, set.weight, set.rir]),
    [['squat', 72.5, 3], ['squat', 72.5, 3], ['row', 0, 3]]);
  await page.locator('[data-action="set-done"]').first().click();
  await page.locator('[data-action="finish-modal"]').click();
  await page.locator('#finish-form button[type=submit]').click();
  await page.locator('#adaptive-heading').waitFor();
  const after = await read();
  assert.equal(after.active, null);
  assert.equal(after.activities[0].planId, savedId);
  assert.deepEqual(after.plan, before.plan);
  assert.deepEqual(after.activities.slice(1), before.activities);
  await ctx.setOffline(false);
  assert.equal(await form.locator('[name="day1"]').inputValue(),'2026-12-10','the next planned AI workout is not the completed one');
  await publish();
  await form.locator('[name="consent"]').check();
  await submit.click();
  await page.locator('#adaptive-proposal').waitFor();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].context.memory.completed, 1);
  assert.ok(sent[1].context.history[0].sets.some(set => set.id === 'squat' && set.kg === 72.5));
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await ctx.close();
  console.log(locale + ': signed adaptive proposal, explicit approval, four views, offline start and feedback passed.');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined });
  try {
    await run(browser, 'fi-FI', 320);
    await run(browser, 'en-GB', 390);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
