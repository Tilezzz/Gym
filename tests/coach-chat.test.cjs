'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const modules = Promise.all([
  import('../src/coach/chat-session.mjs'), import('../src/coach/chat-mock.mjs')
]).then(parts => Object.assign({}, ...parts));
const flush = () => new Promise(resolve => setImmediate(resolve));
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const fixture = { version: 1, source: 'synthetic', text: 'Example answer',
  proposal: { kind: 'read_only', text: 'Example proposal' } };

async function setup(t, options = {}) {
  const { createChatSession } = await modules;
  const env = { day: '2026-11-29', endOfDay: 600_000, online: true, visible: true };
  let time = 1000;
  const calls = [];
  const statuses = [];
  const transport = {
    send(request, { signal }) {
      return new Promise((resolve, reject) => calls.push({
        request, signal, accept: (reply = fixture) => resolve({ requestId: request.requestId, ...reply }), reject
      }));
    }
  };
  const session = createChatSession({ transport, environment: () => env, now: () => time,
    onChange: () => statuses.push(session.snapshot().status), ...options });
  t.after(() => session.clear());
  return { session, calls, statuses, env, setTime: next => { time = next; } };
}

test('v1 requires exact synthetic request and reply shapes', async () => {
  const { isChatRequest, isChatReply } = await modules;
  const request = { version: 1, requestId: '1', intent: 'question', locale: 'fi', text: 'Mitä tarkoittaa PK?' };
  assert.ok(isChatRequest(request));
  for (const change of [{ version: 2 }, { text: '' }, { locale: 'sv' }, { intent: 'apply' },
    { text: 'a'.repeat(501) }, { trainingHistory: [] }]) assert.equal(isChatRequest({ ...request, ...change }), false);
  const reply = { ...fixture, requestId: request.requestId };
  assert.ok(isChatReply(reply, '1'));
  assert.ok(isChatReply({ ...reply, proposal: null }, '1'));
  for (const change of [{ version: 2 }, { requestId: 'old' }, { source: 'live' }, { text: '' },
    { proposal: { kind: 'read_only', text: 'Example', apply: true } }]) assert.equal(isChatReply({ ...reply, ...change }, '1'), false);
});

test('the isolated mock returns fixed FI/EN responses for all quick intents', async () => {
  const { syntheticChatTransport, isChatReply } = await modules;
  const signal = new AbortController().signal;
  const replies = await Promise.all(['fi', 'en'].flatMap(locale => ['today', 'question', 'adapt'].map(async intent => {
    const requestId = `${locale}-${intent}`;
    const reply = await syntheticChatTransport.send({ version: 1, requestId, intent, locale,
      text: intent === 'question' ? 'synthetic input' : '' }, { signal });
    assert.ok(isChatReply(reply, requestId));
    assert.equal(Boolean(reply.proposal), intent === 'adapt');
    assert.doesNotMatch(reply.text, /synthetic input/);
    return reply;
  })));
  assert.match(replies[0].text, /esimerkkilenkki/);
  assert.match(replies[3].text, /fictional workout/);
  for (const file of ['chat-session.mjs', 'chat-mock.mjs']) {
    const source = fs.readFileSync(path.join(__dirname, '../src/coach', file), 'utf8');
    assert.doesNotMatch(source, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(|\b(localStorage|sessionStorage|indexedDB|activities|recovery)\b/);
  }
});

test('one request at a time; the active preview is distinct from the reply and is dismissed on a new request', async t => {
  const { session, calls } = await setup(t);
  assert.equal(session.send('adapt', 'en'), true);
  assert.equal(session.send('today', 'en'), false);
  await flush();
  assert.equal(calls.length, 1);
  calls[0].accept();
  await flush();
  assert.equal(session.snapshot().turns[0].reply, fixture.text);
  assert.equal(session.snapshot().proposal, fixture.proposal.text);
  session.send('today', 'en');
  assert.equal(session.snapshot().proposal, null);
});

test('invalid replies and transport failures show different states without a proposal', async t => {
  const { session, calls } = await setup(t);
  session.send('today', 'fi');
  await flush();
  calls[0].accept({ ...fixture, requestId: 'previous' });
  await flush();
  assert.equal(session.snapshot().status, 'invalid');
  assert.equal(session.snapshot().turns[0].reply, null);
  assert.equal(session.snapshot().proposal, null);
  session.send('adapt', 'fi');
  await flush();
  calls[1].reject(new Error('synthetic failure'));
  await flush();
  assert.equal(session.snapshot().status, 'error');
  assert.equal(session.snapshot().proposal, null);
});

test('a real deadline aborts a hung transport and suppresses its late reply', async t => {
  const { session, calls } = await setup(t, { timeoutMs: 15 });
  session.send('adapt', 'en');
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(calls[0].signal.aborted, true);
  calls[0].accept();
  await flush();
  assert.equal(session.snapshot().status, 'timeout');
  assert.equal(session.snapshot().proposal, null);
  assert.equal(session.snapshot().turns[0].reply, null);
});

test('cancel and clear ignore an adapter that responds despite cancellation', async t => {
  const { session, calls } = await setup(t);
  session.send('adapt', 'en');
  await flush();
  session.cancel();
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(session.snapshot().status, 'cancelled');
  session.send('today', 'en');
  await flush();
  calls[0].accept();
  await flush();
  assert.equal(session.snapshot().status, 'loading');
  assert.equal(session.snapshot().proposal, null);
  session.clear();
  assert.equal(calls[1].signal.aborted, true);
  calls[1].accept();
  await flush();
  assert.deepEqual(session.snapshot(), { status: 'idle', turns: [], proposal: null });
});

test('offline blocks requests, cancels in-flight work and allows a new request after reconnect', async t => {
  const { session, calls, env } = await setup(t);
  env.online = false;
  assert.equal(session.send('today', 'en'), false);
  assert.equal(session.snapshot().status, 'offline');
  env.online = true;
  session.send('adapt', 'en');
  await flush();
  env.online = false;
  session.refresh();
  assert.equal(calls[0].signal.aborted, true);
  calls[0].accept();
  await flush();
  env.online = true;
  session.refresh();
  assert.equal(session.snapshot().status, 'idle');
  assert.equal(session.snapshot().proposal, null);
  assert.equal(session.send('today', 'en'), true);
});

test('backgrounding, suspended wall time and a new local day discard stale replies', async t => {
  const { session, calls, env, setTime } = await setup(t);
  session.send('adapt', 'en');
  await flush();
  env.visible = false;
  session.refresh();
  env.visible = true;
  calls[0].accept();
  await flush();
  assert.equal(session.snapshot().status, 'cancelled');
  session.send('adapt', 'en');
  await flush();
  setTime(10_000);
  calls[1].accept();
  await flush();
  assert.equal(session.snapshot().status, 'timeout');
  session.send('adapt', 'en');
  await flush();
  env.day = '2026-11-30';
  calls[2].accept();
  await flush();
  assert.equal(session.snapshot().status, 'stale');
  assert.equal(session.snapshot().proposal, null);
  assert.ok(session.snapshot().turns.every(turn => turn.reply === null));
});

test('an answered suggestion expires by age or local midnight while conversation text remains', async t => {
  const { session, calls, env, setTime } = await setup(t);
  session.send('adapt', 'en');
  await flush();
  calls[0].accept();
  await flush();
  setTime(301_001);
  session.refresh();
  assert.equal(session.snapshot().proposal, null);
  session.send('adapt', 'en');
  await flush();
  calls[1].accept();
  await flush();
  env.day = '2026-11-30';
  session.refresh();
  assert.equal(session.snapshot().proposal, null);
  assert.equal(session.snapshot().turns[1].reply, fixture.text);
});

test('untrusted user and adapter strings render as text in the conversation', () => {
  const view = html.slice(html.indexOf('function coachChatThread('), html.indexOf('function coachChatEnvironment('));
  const esc = html.match(/^const esc = .*;$/m)[0];
  const payload = '</p><img src=x onerror="qa()">';
  const output = vm.runInNewContext(esc + view + 'coachChatThread(turns)', {
    translate: String, pill: String, turns: [{ locale: 'en', text: payload, reply: payload }]
  });
  assert.doesNotMatch(output, /<img/);
  assert.equal(output.match(/&lt;img/g).length, 2);
  assert.match(html, /'coach-chat-proposal-text'\)\.textContent = snapshot\?\.proposal/);
});

test('the chat launcher requires QA Preview HTTPS or explicit loopback opt-in', () => {
  const gate = html.slice(html.indexOf('const coachChatEnabled ='), html.indexOf('let coachChatOpen'));
  for (const [url, expected] of [
    ['https://pr-13.stride-66-qa.pages.dev/Gym/', true],
    ['https://abcd.stride-66-qa.pages.dev/Gym/', true],
    ['https://stride-66-qa.pages.dev/Gym/?coach-chat=mock', false],
    ['https://pr-13.stride-66-qa.pages.dev.example.org/Gym/?coach-chat=mock', false],
    ['https://tilezzz.github.io/Gym/?coach-chat=mock', false],
    ['http://localhost:8088/Gym/', false],
    ['http://127.0.0.1:8088/Gym/?coach-chat=mock', true]
  ]) assert.equal(vm.runInNewContext(gate + 'coachChatEnabled', { location: new URL(url), URLSearchParams }), expected, url);
});
