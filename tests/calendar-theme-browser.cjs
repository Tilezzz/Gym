'use strict';
// Synthetic event: intercept Google before navigation; never create a real event.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const origin = process.argv[2] || 'http://127.0.0.1:8137/Gym/';
(async () => {
    const browser = await chromium.launch({ executablePath: process.env.STRIDE_CHROMIUM_BIN || undefined });
    try {
        for (const [locale, width, settings, plan, theme] of [
            ['fi-FI', 320, 'Asetukset', 'Ohjelma', 'Väriteema'],
            ['en-GB', 390, 'Settings', 'Plan', 'Colour theme'],
        ]) {
            const ctx = await browser.newContext({ locale, timezoneId:'Europe/Helsinki', viewport:{width,height:844}, isMobile:true, hasTouch:true });
            await ctx.route('https://calendar.google.com/**', route => route.fulfill({ body:'Synthetic event destination' }));
            const page = await ctx.newPage();
            await page.goto(origin, {waitUntil:'domcontentloaded'});
            await page.getByRole('button', {name:settings,exact:true}).click();
            const style = () => page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
            assert.equal(await style(), 'rgb(11, 13, 15)');
            const chooser = page.getByLabel(theme);
            await chooser.selectOption('navy');
            assert.equal(await style(), 'rgb(12, 17, 28)');
            await chooser.selectOption('sand');
            assert.equal(await style(), 'rgb(21, 17, 14)');
            await page.reload();
            await page.getByRole('button', {name:settings,exact:true}).click();
            assert.equal(await page.getByLabel(theme).inputValue(), 'sand');
            assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#15110e');
            await page.getByRole('button', {name:plan,exact:true}).click();
            await page.locator('button[data-action="preview-plan"]').first().click();
            const calendar = page.locator('#calendar-export-form');
            await calendar.locator('#calendar-time').fill('17:30');
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'layout stays within mobile width');
            const [popup] = await Promise.all([ctx.waitForEvent('page'), calendar.locator('button[type="submit"]').click()]);
            await popup.waitForURL('https://calendar.google.com/**');
            const destination = new URL(popup.url());
            assert.equal(destination.searchParams.get('action'), 'TEMPLATE');
            assert.match(destination.searchParams.get('text'), /^Stride: .+/);
            assert.match(destination.searchParams.get('dates'), /T(14|15)3000Z\//);
            assert.equal(destination.searchParams.get('stz'), 'Europe/Helsinki');
            assert.equal(await popup.evaluate(() => window.opener), null);
            await ctx.close();
            console.log(locale + ': theme persistence, mobile fit and Calendar handoff passed');
        }
    } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
