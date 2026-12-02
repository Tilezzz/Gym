'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const modules = Promise.all([
  import('../src/coach/chat-session.mjs'), import('../src/coach/chat-mock.mjs'),
  import('../src/coach/chat-contract.mjs'), import('../src/coach/today.mjs')
]).then(parts => Object.assign({}, ...parts));
const flush = () => new Promise(resolve => setImmediate(resolve));
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const fixtures = require('./fixtures/coach/chat-v2.json');
const examples = Object.fromEntries(fixtures.cases.map(example => [example.id, example]));

async function setup(t, options = {}) {
  const { createChatSession, evaluateChatAssessment } = await modules;
  const { state, now: instant, timezone, checkIns } = structuredClone(fixtures.local);
  const env = { day: checkIns.ease.day, endOfDay: 600_000, online: true, visible: true };
  let checkIn = checkIns.ease;
  let startBlock = null;
  let time = 1000;
  const calls = [];
  const localAssessment = () => evaluateChatAssessment(state, {
    plan: state.plan[0], now: new Date(Date.parse(instant) + time - 1000).toISOString(), timezone, checkIn, startBlock
  });
  const transport = {
    send(request, { signal }) {
      return new Promise((resolve, reject) => calls.push({
        request, signal,
        accept: (change = {}) => resolve({ schemaVersion: fixtures.schemaVersion, requestId: request.requestId, intent: request.intent,
          locale: request.locale, decision: request.assessment?.decision ?? null, source: 'synthetic', answer: 'Example answer',
          proposedAction: request.assessment?.allowedProposal ?? null, ...change }),
        reject
      }));
    }
  };
  const session = createChatSession({ transport, environment: () => env, now: () => time,
    onChange: () => {}, localAssessment, ...options });
  t.after(() => session.clear());
  return { session, calls, env, state, localAssessment,
    setTime: next => { time = next; }, setCheckIn: key => { checkIn = checkIns[key]; }, setStartBlock: key => { startBlock = key; } };
}

test('the shared v2 examples validate requests and cover FI/EN, rule versions and conflicting decisions', async () => {
  const { isChatRequest, checkChatReply } = await modules;
  for (const { id, request, reply, expected } of fixtures.cases) {
    assert.ok(isChatRequest(request), id);
    assert.equal(checkChatReply(reply, request), expected === 'accept' ? null : expected, id);
  }
  const { request, reply } = examples['general-fi'];
  for (const change of [{ schemaVersion: '1.0' }, { message: '' }, { locale: 'sv-SE' }, { intent: 'apply' },
    { message: 'a'.repeat(501) }, { history: [] }, { assessment: examples['adapt-ease'].request.assessment }]) {
    assert.equal(isChatRequest({ ...request, ...change }), false);
  }
  for (const change of [{ schemaVersion: '1.0' }, { requestId: 'old' }, { source: 'live' }, { answer: '' },
    { applied: false }, { proposedAction: { ...examples['adapt-ease'].reply.proposedAction, apply: true } }]) {
    assert.equal(checkChatReply({ ...reply, ...change }, request), 'invalid');
  }
});

test('the isolated mock returns fixed FI/EN responses for all quick intents', async () => {
  const { syntheticChatTransport, checkChatReply } = await modules;
  const signal = new AbortController().signal;
  const replies = await Promise.all(['fi-FI', 'en-GB'].flatMap(locale => ['general-fi', 'today-rest', 'adapt-ease'].map(async id => {
    const request = { ...examples[id].request, locale };
    const reply = await syntheticChatTransport.send(request, { signal });
    assert.equal(checkChatReply(reply, request), null);
    assert.equal(Boolean(reply.proposedAction), id === 'adapt-ease');
    return reply;
  })));
  assert.match(replies[0].answer, /Kevyessä peruskestävyystreenissä/);
  assert.match(replies[3].answer, /easy endurance training/);
  for (const file of ['chat-session.mjs', 'chat-mock.mjs', 'chat-contract.mjs']) {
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
  assert.equal(session.snapshot().turns[0].reply, '');
  assert.deepEqual(session.snapshot().proposal, examples['adapt-ease'].reply.proposedAction);
  session.send('today', 'en');
  assert.equal(session.snapshot().proposal, null);
});

test('invalid replies and transport failures show different states without a proposal', async t => {
  const { session, calls } = await setup(t);
  session.send('today', 'fi');
  await flush();
  calls[0].accept({ requestId: 'previous' });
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
  env.day = '2026-11-28';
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
  env.day = '2026-11-28';
  session.refresh();
  assert.equal(session.snapshot().proposal, null);
  assert.equal(session.snapshot().turns[1].reply, '');
});

test('the general question works across a day boundary without calling the local assessment or attaching data', async t => {
  const { session, calls, env } = await setup(t, { localAssessment: () => { throw new Error('A general question accessed training data'); } });
  session.send('question', 'fi', '  Mitä PK tarkoittaa?  ');
  await flush();
  assert.deepEqual(calls[0].request, { schemaVersion: '2.0', requestId: '1', intent: 'training_question',
    locale: 'fi-FI', message: 'Mitä PK tarkoittaa?', assessment: null });
  env.day = '2026-11-28';
  calls[0].accept();
  await flush();
  assert.equal(session.snapshot().turns[0].reply, 'Example answer');
  assert.equal(session.snapshot().proposal, null);
});

test('the actual local engine keeps rest, urgent and retained symptom decisions authoritative', async t => {
  for (const [checkIn, fixture, intent] of [
    ['rest', 'rest-conflict', 'today'], ['urgent', 'urgent-conflict', 'adapt'], ['retained', 'retained-symptom-conflict', 'adapt']
  ]) {
    const { session, calls, localAssessment, setCheckIn, state } = await setup(t);
    setCheckIn(checkIn);
    const expected = examples[fixture].request.assessment;
    assert.deepEqual(localAssessment().decision, expected.decision);
    const before = JSON.stringify(state);
    assert.equal(session.send(intent, 'en'), true);
    await flush();
    assert.deepEqual(calls[0].request.assessment, expected);
    const { decision, proposedAction } = examples[fixture].reply;
    calls[0].accept({ decision, proposedAction, answer: 'Go train hard now' });
    await flush();
    assert.equal(session.snapshot().status, 'conflict');
    assert.equal(session.snapshot().proposal, null);
    assert.equal(session.snapshot().turns[0].reply, null);
    assert.deepEqual(localAssessment().decision, expected.decision);
    assert.equal(JSON.stringify(state), before);

    session.send(intent, 'en');
    await flush();
    calls[1].accept({ answer: 'Go train hard now' });
    await flush();
    assert.equal(session.snapshot().turns[1].reply, '', 'daily adapter prose must never reach the UI');
    assert.equal(session.snapshot().proposal, null);
  }
});

test('rule version mismatch cannot produce a preview even when the action looks valid', async t => {
  const { session, calls } = await setup(t);
  session.send('adapt', 'en');
  await flush();
  const { decision } = examples['wrong-rule'].reply;
  calls[0].accept({ decision });
  await flush();
  assert.equal(session.snapshot().status, 'invalid');
  assert.equal(session.snapshot().proposal, null);
});

test('a changed plan with the same p1 reference or a changed symptom invalidates pending and visible proposals', async t => {
  for (const change of [
    ({ state }) => { state.plan[0].id = 'another-run'; },
    ({ setCheckIn }) => setCheckIn('retained')
  ]) {
    for (const visible of [true, false]) {
      const fixture = await setup(t);
      const { session, calls } = fixture;
      session.send('adapt', 'en');
      await flush();
      if (visible) {
        calls[0].accept();
        await flush();
        assert.ok(session.snapshot().proposal);
      }
      change(fixture);
      assert.equal(session.snapshot().proposal, null);
      session.refresh();
      if (!visible) {
        assert.equal(calls[0].signal.aborted, true);
        calls[0].accept();
        await flush();
      }
      assert.equal(session.snapshot().status, 'stale');
      assert.equal(session.snapshot().proposal, null);
    }
  }
});

test('the existing workout-start guard can veto a preview while engine safety remains routine', async t => {
  const { session, calls, localAssessment, setStartBlock } = await setup(t);
  setStartBlock('painBeforeStart');
  assert.equal(localAssessment().decision.safety, 'routine');
  assert.equal(localAssessment().allowedProposal, null);
  session.send('adapt', 'en');
  await flush();
  calls[0].accept({ proposedAction: examples['adapt-ease'].reply.proposedAction });
  await flush();
  assert.equal(session.snapshot().status, 'conflict');
  assert.equal(session.snapshot().proposal, null);
});

test('untrusted user and adapter strings render as text in the conversation', () => {
  const view = html.slice(html.indexOf('function coachChatThread('), html.indexOf('function coachChatEnvironment('));
  const esc = html.match(/^const esc = .*;$/m)[0];
  const payload = '</p><img src=x onerror="qa()">';
  const output = vm.runInNewContext(esc + view + 'coachChatThread(turns)', {
    translate: String, pill: String, turns: [{ intent: 'question', locale: 'en', text: payload, reply: payload }]
  });
  assert.doesNotMatch(output, /<img/);
  assert.equal(output.match(/&lt;img/g).length, 2);
  assert.match(html, /'coach-chat-proposal-text'\)\.textContent = coachProposalText\(snapshot\?\.proposal\)/);
});

test('the chat launcher requires QA Preview HTTPS or explicit loopback opt-in', () => {
  const gate = html.slice(html.indexOf('const coachQaChatEnabled ='), html.indexOf('let coachChatOpen'));
  for (const [url, expected] of [
    ['https://pr-13.stride-66-qa.pages.dev/Gym/', true],
    ['https://abcd.stride-66-qa.pages.dev/Gym/', true],
    ['https://stride-66-qa.pages.dev/Gym/?coach-chat=mock', false],
    ['https://pr-13.stride-66-qa.pages.dev.example.org/Gym/?coach-chat=mock', false],
    ['https://tilezzz.github.io/Gym/?coach-chat=mock', false],
    ['http://localhost:8088/Gym/', false],
    ['http://127.0.0.1:8088/Gym/?coach-chat=mock', true]
  ]) assert.equal(vm.runInNewContext(gate + 'coachQaChatEnabled', { location: new URL(url), URLSearchParams }), expected, url);
});

test('live Coach accepts a 24-second reply and aborts at 30 seconds without retrying', async t => {
  const calls = [];
  const { session, setTime } = await setup(t, { signedTransport: {
    replySource: 'ai', reset() {},
    send(request, { signal }) {
      return new Promise(resolve => calls.push({ request, signal, resolve }));
    }
  } });
  assert.equal(session.send('question', 'fi', 'Mikä on kevyt treeni?'), true);
  await flush();
  setTime(25_000);
  session.refresh();
  assert.equal(session.snapshot().status, 'loading');
  const first = calls[0];
  first.resolve({ reply: { schemaVersion: fixtures.schemaVersion, requestId: first.request.requestId,
    intent: first.request.intent, locale: first.request.locale, decision: null, source: 'ai',
    answer: 'Synteettinen testivastaus.', proposedAction: null } });
  await flush();
  assert.equal(session.snapshot().status, 'answered');
  assert.equal(session.send('question', 'fi', 'Mikä on kevyt treeni?'), true);
  await flush();
  setTime(55_000);
  session.refresh();
  assert.equal(session.snapshot().status, 'timeout');
  assert.equal(calls[1].signal.aborted, true);
  await flush();
  assert.equal(calls.length, 2);
});
