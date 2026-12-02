'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const fixture = require('./fixtures/coach/chat-wire-v2.json');
const modules = Promise.all([import('../src/coach/chat-wire.mjs'), import('../src/coach/chat-session.mjs')])
  .then(parts => Object.assign({}, ...parts));
const instant = Date.parse(fixture.now);
const clock = () => instant;
const planned = fixture.cases.find(item => item.id === 'adapt-approved');
const local = body => ({ schemaVersion: body.schemaVersion, requestId: 'local-1', intent: body.intent,
  locale: body.locale, message: body.message, assessment: body.assessment });

test('B3 response examples map to a synthetic reply, a safety notice or a local fallback', async () => {
  const { reviewWireReply } = await modules;
  for (const item of fixture.cases) {
    const outcome = reviewWireReply(item.response, local(item.request), item.request);
    if (item.id === 'adapt-server-veto') assert.deepEqual(outcome, { status: 'server-clarify' });
    else if (item.id === 'adapt-local-veto') assert.deepEqual(outcome, { status: 'server-review' });
    else {
      assert.equal(outcome.reply.requestId, 'local-1');
      assert.equal(outcome.reply.answer, item.response.reply.answer);
      assert.deepEqual(outcome.reply.proposedAction, item.response.reply.proposedAction);
    }
  }
});

test('reply validation rejects a wrong ID, rule version, proposal, weaker gate or applied result', async () => {
  const { reviewWireReply } = await modules;
  const request = local(planned.request);
  for (const edit of [
    result => { result.requestId = 'wrong'; },
    result => { result.decision.ruleVersion = 'other-rules'; },
    result => { result.reply.proposedAction.durationMinutes++; },
    result => { result.safetyGate = 'clarify'; },
    result => { result.decision.safety = 'stop'; result.decisionMatches = false; },
    result => { result.applied = true; },
    result => { result.reply.evidenceIds.push('unknown'); },
    result => { result.source = 'ai'; }
  ]) {
    const result = structuredClone(planned.response);
    edit(result);
    assert.deepEqual(reviewWireReply(result, request, planned.request), { status: 'invalid' });
  }
});

test('signing uses a fresh nonce and signature over the exact request, with empty history', async () => {
  const { createSignedCoachTransport, makeChatConsent } = await modules;
  const keys = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const consent = makeChatConsent(['plan', 'check_in', 'load_summary'], instant);
  const calls = [];
  const item = fixture.cases[1];
  const transport = createSignedCoachTransport({ getConsent: () => consent, getCredential: () => ({ id: 'a'.repeat(32), privateKey: keys.privateKey }),
    getTimezone: () => 'Asia/Tokyo', now: clock, cryptoApi: webcrypto,
    fetcher: async (url, opts) => {
      const { requestId } = JSON.parse(opts.body);
      calls.push({ url, opts, body: JSON.parse(opts.body) });
      return Response.json({ ...item.response, requestId });
    } });
  for (let i = 0; i < 2; i++) {
    const outcome = await transport.send(local(item.request), { context: planned.request.context, signal: new AbortController().signal });
    assert.equal(outcome.reply.answer, item.response.reply.answer);
  }
  assert.notEqual(calls[0].body.requestId, calls[1].body.requestId);
  assert.equal(calls[0].body.sessionId, calls[1].body.sessionId);
  const nonces = [];
  for (const { url, opts, body } of calls) {
    assert.equal(url, fixture.apiOrigin + '/coach/chat');
    assert.deepEqual(body.history, []);
    assert.equal(body.context, null);
    assert.equal(body.contextVersion, null);
    assert.equal(body.assessment, null);
    assert.equal(body.timezone, 'Asia/Tokyo');
    const auth = /^CoachV2 ([a-f0-9]{32}):(\d{13}):([\w-]{22}):([\w-]{86})$/.exec(opts.headers.Authorization);
    assert.ok(auth);
    const [, id, timestamp, nonce, signature] = auth;
    nonces.push(nonce);
    const hash = Buffer.from(await webcrypto.subtle.digest('SHA-256', Buffer.from(opts.body))).toString('hex');
    const text = ['STRIDE-COACH-V2', 'POST', '/coach/chat', fixture.apiOrigin, id, timestamp, nonce, body.requestId, hash].join('\n');
    assert.equal(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.publicKey,
      Buffer.from(signature, 'base64url'), Buffer.from(text)), true);
    assert.equal(opts.headers['X-Request-ID'], body.requestId);
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
  }
  assert.notEqual(nonces[0], nonces[1]);
});

test('missing scopes use the local assessment and revoked consent prevents signing or dispatch', async () => {
  const { createSignedCoachTransport, makeChatConsent } = await modules;
  let consent = null, calls = 0;
  let resolveCredential;
  const transport = createSignedCoachTransport({ getConsent: () => consent,
    getCredential: () => new Promise(resolve => { resolveCredential = resolve; }),
    getTimezone: () => 'Europe/Helsinki', now: clock, fetcher: () => { calls++; } });
  const opts = { context: planned.request.context, signal: new AbortController().signal };
  assert.deepEqual(await transport.send(local(planned.request), opts), { status: 'needs-consent' });
  consent = makeChatConsent(['plan', 'check_in'], instant);
  assert.deepEqual(await transport.send(local(planned.request), opts), { status: 'limited-consent' });
  assert.equal(resolveCredential, undefined);
  const { privateKey } = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  consent = makeChatConsent(['plan', 'check_in', 'load_summary'], instant);
  const pending = transport.send(local(planned.request), opts);
  consent = null;
  resolveCredential({ id: 'a'.repeat(32), privateKey });
  assert.deepEqual(await pending, { status: 'needs-consent' });
  assert.equal(calls, 0);
});

test('a late signed reply is discarded if the symptom or plan snapshot has changed', async t => {
  const { createChatSession } = await modules;
  let revision = 'initial', resolve;
  const assessment = () => ({ ...planned.request.assessment, context: planned.request.context, revision });
  const session = createChatSession({
    signedTransport: { send() { return new Promise(done => { resolve = done; }); }, reset() {} },
    localAssessment: assessment, environment: () => ({ day: '2026-11-27', online: true, visible: true }),
    onChange() {}
  });
  t.after(() => session.clear());
  session.send('adapt', 'en');
  await new Promise(done => setImmediate(done));
  revision = 'new symptom';
  resolve({ status: 'server-clarify' });
  await new Promise(done => setImmediate(done));
  assert.equal(session.snapshot().status, 'stale');
  assert.equal(session.snapshot().proposal, null);
});

test('wire mode requires the exact QA origin and the explicit mock flag', () => {
  const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const gate = html.slice(html.indexOf('const coachWireMockEnabled ='), html.indexOf('let coachConsent'));
  for (const [url, allowed] of [
    ['https://coach-b3.stride-66-qa.pages.dev/Gym/?coach-chat=wire-mock', true],
    ['https://coach-b3.stride-66-qa.pages.dev/Gym/', false],
    ['https://tilezzz.github.io/Gym/?coach-chat=wire-mock', false],
    ['https://pr-14.stride-66-qa.pages.dev/Gym/?coach-chat=wire-mock', false],
    ['http://coach-b3.stride-66-qa.pages.dev/Gym/?coach-chat=wire-mock', false]
  ]) assert.equal(vm.runInNewContext(gate + 'coachWireMockEnabled', { location: new URL(url), URLSearchParams }), allowed);
});

test('live Coach accepts only the Stride release path and pinned Worker origin', async () => {
  const { liveCoachAllowed } = await modules;
  const worker = 'https://ultra-performance-api.matti-tilvis.workers.dev';
  for (const [url, endpoint, expected] of [
    ['https://tilezzz.github.io/Gym/', worker, true],
    ['https://tilezzz.github.io/Gym/index.html', worker, true],
    ['https://tilezzz.github.io/other/', worker, false],
    ['https://coach-pilot.stride-66-qa.pages.dev/Gym/', worker, false],
    ['https://tilezzz.github.io/Gym/', worker + '.example.org', false],
    ['https://tilezzz.github.io/Gym/', '', false],
  ]) assert.equal(liveCoachAllowed(new URL(url), endpoint), expected);
});

test('live transport refuses QA responses and sends no history or workout context for a general question', async () => {
  const { createSignedCoachTransport, makeChatConsent } = await modules;
  const keys = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const item = fixture.cases.find(x => x.request.assessment === null && x.response.source === 'synthetic');
  let consent = makeChatConsent([], instant), allowed = false, calls = 0, mock = false, fail = false;
  const transport = createSignedCoachTransport({ mode: 'live', allowLive: () => allowed, getConsent: () => consent,
    getCredential: () => ({ id: 'a'.repeat(32), privateKey: keys.privateKey }), getTimezone: () => 'Europe/Helsinki',
    now: clock, cryptoApi: webcrypto,
    fetcher: async (url, opts) => {
      calls++;
      assert.equal(url, 'https://ultra-performance-api.matti-tilvis.workers.dev/coach/chat');
      const body = JSON.parse(opts.body);
      assert.equal(body.consent.provider, 'openai');
      assert.equal(body.context, null); assert.equal(body.assessment, null); assert.deepEqual(body.history, []);
      if (fail) return Response.json({ error: { code: 'coach_disabled' } }, { status: 503 });
      return Response.json({ ...item.response, requestId: body.requestId, ...(mock ? {}
        : { source: 'ai', provider: 'openai', model: 'gpt-6.1-terra' }) });
    } });
  const send = () => transport.send(local(item.request), { signal: new AbortController().signal });
  assert.deepEqual(await send(), { status: 'unavailable' });
  allowed = true;
  assert.deepEqual(await send(), { status: 'needs-consent' });
  assert.equal(calls, 0);
  consent = makeChatConsent([], instant, 'live');
  assert.equal((await send()).reply.source, 'ai');
  mock = true;
  assert.deepEqual(await send(), { status: 'invalid' });
  fail = true;
  assert.deepEqual(await send(), { status: 'unavailable' });
});
