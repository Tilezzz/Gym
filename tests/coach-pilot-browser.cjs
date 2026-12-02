'use strict';
// All API and provider traffic is intercepted in this process.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');

const root = path.join(__dirname, '..');
const backend = path.resolve(process.argv[2] ?? '');
const { Miniflare } = createRequire(path.join(backend, 'package.json'))('miniflare');
const storeKey = 'ultra-performance-v6-fresh-20261106';
const adminToken = 'stub-test-admin-pilot-'.repeat(3);
const mime = { '.html': 'text/html; charset=utf-8', '.mjs': 'application/javascript', '.js': 'application/javascript',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

(async () => {
  const localFixturePath = path.join(root, 'src/coach/pilot-fixtures.mjs');
  const remoteFixturePath = path.join(backend, 'src/pilot-fixtures.mjs');
  assert.equal(await fs.readFile(localFixturePath, 'utf8'),
    (await fs.readFile(remoteFixturePath, 'utf8')).replaceAll('./vendor/coach/', './'));
  const { PILOT_API: api, PILOT_APP: app, PILOT_MODEL: model, pilotFixture } = await import(pathToFileURL(localFixturePath).href);
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'stride-model-pilot-ui-'));
  let browser, worker;
  const providerCalls = [];
  try {
    worker = new Miniflare({ modules: true, scriptPath: path.join(backend, 'src/pilot.mjs'), modulesRoot: backend,
      compatibilityDate: '2026-07-30', cf: false, durableObjectsPersist: dir,
      durableObjects: { PILOT_COORDINATOR: { className: 'CoachPilot', useSQLite: true } },
      bindings: { PILOT_ENABLED: 'true', PILOT_OPENAI_API_KEY: 'stub-key-none', PILOT_ADMIN_TOKEN: adminToken,
        PILOT_INFRA_DAILY_MICRO_USD: '0', PILOT_INFRA_TOTAL_MICRO_USD: '0' },
      outboundService: async request => {
        assert.equal(request.url, 'https://api.openai.com/v1/responses');
        const body = await request.json();
        const input = JSON.parse(body.input[0].content);
        providerCalls.push(input);
        assert.equal(body.model, model);
        assert.equal(body.text.format.strict, true);
        return Response.json({ model, status: 'completed', service_tier: 'default',
          usage: { input_tokens: 1100, output_tokens: 35 }, output: [{ type: 'message', role: 'assistant',
            content: [{ type: 'output_text', text: JSON.stringify({ answer: body.instructions.endsWith('Finnish.')
              ? '<b>Synteettinen vastaus</b>' : '<b>Synthetic response</b>', evidenceIds: [],
              proposedAction: input.allowedProposal, needsClarification: false }) }] }] });
      } });
    const admin = (action, data = {}) => worker.dispatchFetch(api + '/coach/admin/' + action, { method: 'POST',
      headers: { Origin: app, 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminToken },
      body: JSON.stringify(data) });
    assert.equal((await admin('open')).status, 200);
    const wk = process.env.STRIDE_WEBKIT_BIN;
    const bin = process.env.STRIDE_CHROMIUM_BIN ?? '/usr/bin/chromium';
    browser = await (wk ? webkit.launch({ executablePath: wk }) : chromium.launch({ executablePath: bin, args: ['--no-sandbox'] }));
    for (const [locale, width] of [['fi-FI', 320], ['en-GB', 390]]) {
      const isFi = locale === 'fi-FI';
      const calls = [];
      const errors = [];
      let fault;
      const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', viewport: { width, height: 844 },
        isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      await ctx.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === app && url.pathname === '/seed') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
        if (url.origin === app && url.pathname.startsWith('/Gym/')) {
          const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
          assert.ok(file.startsWith(root + path.sep));
          return route.fulfill({ path: file, contentType: mime[path.extname(file)] ?? 'application/octet-stream',
            headers: { 'Content-Security-Policy': "connect-src 'self' " + api } });
        }
        if (url.href === api + '/coach/chat') {
          const headers = await request.allHeaders();
          const raw = request.postData();
          if (request.method() === 'POST') calls.push(JSON.parse(raw));
          if (request.method() === 'POST' && fault) return fault(route);
          const result = await worker.dispatchFetch(url.href, { method: request.method(), headers, body: raw ?? undefined });
          return route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers),
            body: Buffer.from(await result.arrayBuffer()) }).catch(() => {});
        }
        assert.fail('Unexpected outbound browser request ' + url.origin + url.pathname);
      });
      const page = await ctx.newPage();
      page.on('pageerror', err => errors.push(err.message));
      await page.goto(app + '/seed');
      const value = await page.evaluate(key => {
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki' }).format(new Date());
        const value = JSON.stringify({ version: 6, active: null, recovery: [], activities: [],
          plan: [{ id: 'existing-local-data', title: 'Local data only', date: day, sport: 'run', kind: 'run-easy',
            duration: 40, status: 'planned', locked: false, priority: 'key' }] });
        localStorage.setItem(key, value);
        return value;
      }, storeKey);
      await page.goto(app + '/Gym/');
      await page.locator('#coach-chat-entry').click();
      await page.locator('#pilot-device').click();
      const publicField = page.locator('#pilot-public');
      await publicField.waitFor();
      const grant = { ...JSON.parse(await publicField.inputValue()), expiresAt: Date.now() + 120_000 };
      assert.deepEqual(Object.keys(grant.publicKey).sort(), ['crv','kty','x','y']);
      assert.equal((await admin('grant', grant)).status, 200);
      const consent = page.locator('#pilot-consent');
      const button = name => page.locator('[data-pilot-case="' + name + '"]');
      const status = text => page.locator('#pilot-status').getByText(text).waitFor();
      assert.equal(await button('general').isEnabled(), false);
      assert.equal(await page.locator('#coach-pilot textarea:not([readonly])').count(), 0);
      assert.equal(calls.length, 0);
      await consent.check();
      await button('general').click();
      await page.locator('#pilot-answer').getByText(isFi ? '<b>Synteettinen vastaus</b>' : '<b>Synthetic response</b>').waitFor();
      assert.equal(await page.locator('#pilot-answer b').count(), 0);
      await page.locator('#pilot-usage').getByText(/gpt-6.1-terra.*1100 \/ 35/).waitFor();
      if (isFi) {
        const reply = await admin('confirm-gen', { requestId: calls[0].requestId });
        assert.equal(reply.status, 200);
        assert.equal((await reply.json()).firstGen.confirmed, true);
      }
      await button('ease').click();
      await page.locator('#pilot-proposal').getByText(isFi ? /20 min.*vain luettava/ : /20 min.*read-only/).waitFor();
      assert.equal(await page.locator('#pilot-proposal button,#pilot-proposal a,#pilot-proposal input').count(), 0);
      await page.locator('#pilot-local').getByText(isFi ? /40 minuutin/ : /40-minute/).waitFor();
      const before = providerCalls.length;
      for (const name of ['rest', 'urgent', 'retained']) {
        await button(name).click();
        await status(isFi ? 'Testitulos valmis.' : 'Test result ready.');
        assert.equal(await page.locator('#pilot-proposal').isVisible(), false);
        assert.equal(await page.locator('#pilot-usage').innerText(), '');
      }
      assert.equal(providerCalls.length, before);
      for (const call of calls) {
        assert.deepEqual(Object.keys(call).sort(), ['caseId', 'consent', 'locale', 'requestId', 'schemaVersion']);
        assert.equal(call.locale, locale);
      }

      function stubResponse(route, durationMinutes) {
        const input = JSON.parse(route.request().postData());
        const { day, assessment } = pilotFixture(input.caseId, input.locale, Date.now());
        return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': app },
          body: JSON.stringify({ ...input, day, decision: assessment.decision, source: 'ai', model,
            proposal: { ...assessment.allowedProposal, durationMinutes }, safetyGate: 'routine',
            usage: { inputTokens: 1100, outputTokens: 35 }, answer: null, applied: false }) });
      }
      fault = route => stubResponse(route, 30);
      await button('ease').click();
      await status(isFi ? 'Testivastausta ei voitu hyväksyä.' : 'The test response could not be accepted.');
      assert.equal(await page.locator('#pilot-proposal').isVisible(), false);

      let start, release, sent;
      const started = new Promise(resolve => { start = resolve; });
      const held = new Promise(resolve => { release = resolve; });
      const lateReply = new Promise(resolve => { sent = resolve; });
      fault = async route => {
        start();
        await held;
        await stubResponse(route, 20).catch(() => {});
        sent();
      };
      await button('ease').click();
      await started;
      await page.locator('#pilot-cancel').click();
      release();
      await lateReply;
      await status(isFi ? 'Testipyyntö keskeytettiin.' : 'The test request was cancelled.');
      assert.equal(await page.locator('#pilot-proposal').isVisible(), false);
      await consent.uncheck();
      assert.equal(await button('general').isEnabled(), false);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), storeKey), value);
      assert.deepEqual(errors, []);
      await ctx.close();
      console.log(locale + ' at ' + width + ' px: signed fixture-only UI, read-only proposal, local veto, invalid/late response and unchanged v6.');
    }
    assert.equal(providerCalls.length, 4);
    assert.deepEqual(providerCalls.map(input => input.context?.plans[0].durationMinutes ?? null), [null, 40, null, 40]);
  } finally {
    await browser?.close();
    await worker?.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
