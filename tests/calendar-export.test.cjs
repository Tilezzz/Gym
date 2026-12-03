'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
process.env.TZ = 'Europe/Helsinki';
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const helper = html.match(/function googleCalendarUrl\([\s\S]*?^\}/m)[0];
const generateLink = vm.runInNewContext(helper + '\ngoogleCalendarUrl', { URL, URLSearchParams });
const plan = { status: 'planned', date: '2026-12-03', duration: 45, title: 'PK & mäki #1', notes: 'private', id: 'hidden' };

test('Calendar link includes only the approved event fields in local time', () => {
    const url = new URL(generateLink(plan, '17:30'));
    assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/r/eventedit');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
        action: 'TEMPLATE', text: 'Stride: PK & mäki #1', dates: '20261203T153000Z/20261203T161500Z',
        stz: 'Europe/Helsinki', etz: 'Europe/Helsinki',
    });
});
test('Calendar handles midnight and daylight-saving transitions', () => {
    assert.equal(new URL(generateLink({...plan,date:'2026-06-02'}, '23:50')).searchParams.get('dates'), '20260602T205000Z/20260602T213500Z');
    assert.equal(generateLink({...plan,date:'2026-03-29'}, '03:30'), null);
    assert.equal(new URL(generateLink({...plan,date:'2026-03-29'}, '02:45')).searchParams.get('dates'), '20260329T004500Z/20260329T013000Z');
});
test('Calendar rejects invalid or non-planned workouts', () => {
    for (const p of [null, {...plan, status:'done'}, {...plan,duration:-1}, {...plan,date:'2026-02-30'}]) assert.equal(generateLink(p, '17:30'), null);
    for (const time of ['', '24:00', '18:60', '9:00']) assert.equal(generateLink(plan, time), null);
});
