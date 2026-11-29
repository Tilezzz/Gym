'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const source = html.slice(html.indexOf('const __i18n ='), html.indexOf('const __types ='));
const { create } = vm.runInNewContext(`${source}\n__i18n`);
const languageKey = 'stride-language';
const historyKey = 'ultra-performance-v6-fresh-20261106';

test('The first language is Finnish for fi browser tags and English otherwise', () => {
    const storage = () => ({ getItem: () => null, setItem: () => assert.fail('Defaults must not write storage') });
    for (const tag of ['fi', 'fi-FI', 'FI-fi']) assert.equal(create(tag, storage).language, 'fi');
    for (const tag of ['en-GB', 'sv-FI', 'de-DE', '', undefined]) assert.equal(create(tag, storage).language, 'en');
    assert.equal(create('fi', () => ({ getItem: () => 'unrecognised' })).language, 'fi');
});

test('A selection survives reopening and only writes the separate preference key', () => {
    const history = JSON.stringify({ version: 6, activities: [{ id: 'test-run', title: 'Iltalenkki' }], active: { id: 'active-test' } });
    const values = new Map([[historyKey, history]]);
    const storage = () => ({ getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) });
    const localization = create('fi-FI', storage);
    localization.select('en');
    assert.equal(localization.translate('settings'), 'Settings');
    assert.equal(create('fi-FI', storage).language, 'en');
    localization.select('es');
    assert.deepEqual([...values], [[historyKey, history], [languageKey, 'en']]);
    localization.select('fi');
    assert.equal(create('en-GB', storage).language, 'fi');
    assert.equal(values.get(historyKey), history);
});

test('An incomplete Finnish dictionary and unknown keys fall back to English text', () => {
    const localization = create('fi', () => ({ getItem: () => null }));
    assert.equal(localization.translate('mainMenu'), 'Päävalikko');
    assert.equal(localization.translate('unavailable'), 'Text unavailable');
    assert.equal(localization.translate('missingExample'), 'Text unavailable');
    assert.equal(localization.translate('toString'), 'Text unavailable');
});

test('Storage failures leave language usable and report separate read and write errors', () => {
    const denied = () => { throw new Error('Storage denied'); };
    const localization = create('fi', denied);
    assert.equal(localization.language, 'fi');
    assert.equal(localization.storageError, 'languageLoadError');
    assert.match(localization.translate(localization.storageError), /lukea/);
    localization.select('en');
    assert.equal(localization.language, 'en');
    assert.equal(localization.storageError, 'languageSaveError');
    assert.match(localization.translate(localization.storageError), /Could not save/);

    let failed = true;
    const recoverable = create('fi', () => ({ getItem: () => null, setItem: () => { if (failed) denied(); } }));
    recoverable.select('en');
    assert.equal(recoverable.storageError, 'languageSaveError');
    failed = false;
    recoverable.select('fi');
    assert.equal(recoverable.storageError, '');
});

test('Locale helpers change display formatting while keeping the local clock and number value', () => {
    const localization = create('fi', () => ({ getItem: () => null, setItem: () => {} }));
    const clock = new Date(2026, 0, 4, 2, 15);
    const options = { weekday: 'long', day: 'numeric', month: 'long' };
    assert.equal(localization.formatDay('2026-01-04', options), clock.toLocaleDateString('fi-FI', options));
    assert.equal(localization.formatNumber(12.5, 2), '12,50');
    assert.equal(localization.formatDateTime(clock.toISOString()), clock.toLocaleString('fi-FI'));
    localization.select('en');
    assert.equal(localization.formatDay('2026-01-04', options), clock.toLocaleDateString('en-GB', options));
    assert.equal(localization.formatNumber(12.5, 2), '12.50');
    assert.equal(localization.formatDateTime(clock.toISOString()), clock.toLocaleString('en-GB'));
});
