'use strict';
// Local-only smoke: real service worker, synthetic data and no provider calls.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const https = require('node:https');
const { tmpdir } = require('node:os');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

const candidate = path.join(__dirname, '..');
const previous = path.resolve(process.argv[2] || '');
const key = 'ultra-performance-v6-fresh-20261106';
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

(async () => {
  assert.notEqual(previous, candidate, 'Pass a separate Stride 6.6.0 checkout');
  assert.match(await fs.readFile(path.join(previous, 'sw.js'), 'utf8'), /CACHE_NAME='ultra-performance-v6\.6\.0-stride'/);
  let root = previous;
  let browser;
  const certDir = await fs.mkdtemp(path.join(tmpdir(), 'stride-release-tls-'));
  const certFile = path.join(certDir, 'cert.pem');
  const keyFile = path.join(certDir, 'key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-keyout', keyFile, '-out', certFile], { stdio: 'ignore' });
  const server = https.createServer({ cert: await fs.readFile(certFile), key: await fs.readFile(keyFile) }, async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/Gym/')) return res.writeHead(404).end();
    const file = path.resolve(root, url.pathname.slice('/Gym/'.length) || 'index.html');
    if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
    try {
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'" }).end(await fs.readFile(file));
    } catch { res.destroy(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const app = 'https://127.0.0.1:' + server.address().port + '/Gym/';
  try {
    browser = await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined, args: ['--ignore-certificate-errors'] });
    for (const [locale, width, today, train] of [
      ['fi-FI', 320, 'Tänään', 'Treeni'], ['en-GB', 390, 'Today', 'Train'],
    ]) {
      root = previous;
      const ctx = await browser.newContext({ locale, timezoneId: 'Europe/Helsinki', viewport: { width, height: 844 },
        isMobile: true, hasTouch: true, ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      const errors = [];
      const external = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', req => { if (!req.url().startsWith(app)) external.push(req.url()); });
      await page.goto(app);
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      const original = await page.evaluate(key => {
        const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki' }).format(new Date());
        const value = JSON.stringify({ version: 6, active: null, recovery: [], activities: [],
          plan: [{ id: 'release-upgrade-fixture', title: 'Release upgrade fixture', date,
            sport: 'run', kind: 'run-easy', duration: 40, status: 'planned', locked: false, priority: 'key' }] });
        localStorage.setItem(key, value);
        return value;
      }, key);
      root = candidate;
      await page.reload();
      const nav = page.locator('nav [data-tab]');
      await nav.first().waitFor();
      assert.equal(await nav.count(), 5);
      assert.equal((await nav.first().locator('span').last().innerText()).trim(), today);
      assert.equal(await page.locator('#coach-chat-entry').count(), 0, 'Chat must be off outside QA');
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), original);
      await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
      await page.waitForFunction(async () => {
        const names = await caches.keys();
        if (names.includes('ultra-performance-v6.6.0-stride')) return false;
        const [coach, privacy] = await Promise.all(['./src/coach/today.mjs', './privacy.html']
          .map(path => caches.match(new URL(path, location.href).href)));
        return Boolean(coach && privacy);
      });
      // Exercise the new SW in a real disconnected browser, not a route stub.
      await ctx.setOffline(true);
      await page.reload();
      await nav.first().waitFor();
      assert.equal(await nav.and(page.locator('[data-tab=train]')).locator('span').last().innerText(), train);
      await nav.and(page.locator('[data-tab=train]')).click();
      assert.equal(await page.locator('nav [aria-current="page"]').getAttribute('data-tab'), 'train');
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), original);
      const notice = locale === 'fi-FI' ? 'coach-fi' : 'coach-en';
      await page.goto(app + 'privacy.html#' + notice, { waitUntil: 'domcontentloaded' });
      await page.locator('#' + notice).getByText(/OpenAI.*Cloudflare/).waitFor();
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      await ctx.close();
      console.log(locale + ': 6.6 upgrade, v6 data, default-off chat, offline navigation and privacy passed');
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
    await fs.rm(certDir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
