import { CHAT_VERSION, isChatRequest, sameDecision, sameProposal } from './chat-contract.mjs';
import { SCHEMA_VERSION, decisionSchema, localDay, modelReplySchema, validateContext, validateSchema } from './contracts.mjs';
import { isGeneralTrainingQuestion } from './live-question.mjs';

const profiles = Object.freeze({
  mock: Object.freeze({ origin: 'https://coach-b3-api.stride.invalid', provider: 'mock', model: 'fixed-fi-en', source: 'synthetic' }),
  live: Object.freeze({ origin: 'https://ultra-performance-api.matti-tilvis.workers.dev', provider: 'openai', model: 'gpt-6.1-terra', source: 'ai' })
});
export function liveCoachAllowed({ origin, pathname }, workerOrigin) {
  return origin === 'https://tilezzz.github.io' && (pathname === '/Gym/' || pathname === '/Gym/index.html')
    && workerOrigin === profiles.live.origin;
}
const CONTEXT_VERSION = 'gym-04b2-1';
const plannedScopes = ['plan', 'check_in', 'load_summary', 'wearables'];
const safety = ['routine', 'clarify', 'stop'];
const encode = value => new TextEncoder().encode(value);
const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
const failure = status => ({ status });

export function makeChatConsent(scopes, now = Date.now(), mode = 'mock') {
  if (!Object.hasOwn(profiles, mode)) throw new TypeError('Unknown Coach connection');
  return Object.freeze({ version: 'coach-privacy-1', provider: profiles[mode].provider,
    scopes: Object.freeze(['chat', ...plannedScopes.filter(scope => mode === 'mock' && scopes.includes(scope))]),
    confirmedAt: new Date(now).toISOString() });
}

function consentCovers(context, consent) {
  if (!context) return true;
  const required = [];
  if (context.plans.length) required.push('plan');
  if (context.loadSummaries.length) required.push('load_summary');
  if (context.evidence.some(item => item.source === 'check_in')) required.push('check_in');
  if (context.evidence.some(item => ['garmin', 'oura'].includes(item.source))) required.push('wearables');
  return required.every(scope => consent.scopes.includes(scope));
}

export async function signCoachBody(origin, credential, requestId, raw, now = Date.now(), cryptoApi = crypto) {
  const nonce = base64url(cryptoApi.getRandomValues(new Uint8Array(16)));
  const timestamp = String(now);
  const digest = new Uint8Array(await cryptoApi.subtle.digest('SHA-256', encode(raw)));
  const bodyHash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  const signed = ['STRIDE-COACH-V2', 'POST', '/coach/chat', origin, credential.id, timestamp, nonce, requestId, bodyHash].join('\n');
  const signature = await cryptoApi.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, credential.privateKey, encode(signed));
  return `CoachV2 ${credential.id}:${timestamp}:${nonce}:${base64url(signature)}`;
}

const { allowedProposalTypes, proposal, questions, ...decisionProperties } = decisionSchema.properties;
const publicDecision = { type: 'object', additionalProperties: false,
  properties: { ...decisionProperties, day: { type: 'string', maxLength: 10 },
    planRef: { type: ['string', 'null'], maxLength: 120 } } };
publicDecision.required = Object.keys(publicDecision.properties);
const successKeys = ['schemaVersion', 'requestId', 'intent', 'locale', 'contextVersion', 'decision', 'decisionMatches',
  'reply', 'source', 'safetyGate', 'provider', 'model', 'promptVersion', 'requiresApproval', 'applied'];

export function reviewWireReply(result, request, wire, mode = 'mock') {
  if (!Object.hasOwn(profiles, mode)) return failure('invalid');
  const profile = profiles[mode];
  if (!exact(result, successKeys) || result.schemaVersion !== CHAT_VERSION || result.requestId !== wire.requestId
    || result.intent !== request.intent || result.locale !== request.locale || result.contextVersion !== wire.contextVersion
    || result.applied !== false || result.promptVersion !== 'stride-coach-2' || !safety.includes(result.safetyGate)
    || ![profile.source, 'local_safety', 'local_decision'].includes(result.source)
    || validateSchema(modelReplySchema, result.reply).length || !result.reply.answer.trim()
    || result.requiresApproval !== (result.reply.proposedAction !== null)) return failure('invalid');

  const { decision, decisionMatches, safetyGate, source, reply } = result;
  const expected = request.assessment?.decision;
  const action = reply.proposedAction;
  if (expected) {
    if (validateSchema(publicDecision, decision).length || decision.schemaVersion !== SCHEMA_VERSION
      || decision.day !== expected.day || decision.planRef !== expected.planRef
      || (decision.safety === 'stop' && decision.action !== 'rest')
      || (decision.safety === 'clarify' && decision.action !== 'ask')
      || decisionMatches !== sameDecision(decision, expected)) return failure('invalid');
  } else if (decision !== null || decisionMatches !== null || (source === 'local_decision' && mode !== 'live')) return failure('invalid');
  const evidence = new Set(wire.context?.evidence.map(item => item.id) ?? []);
  if ([...reply.evidenceIds, ...(decision?.reasons.flatMap(item => item.evidenceIds) ?? [])].some(id => !evidence.has(id)))
    return failure('invalid');
  if (safety.indexOf(safetyGate) < Math.max(safety.indexOf(expected?.safety), safety.indexOf(decision?.safety)))
    return failure('invalid');

  if (source !== profile.source) {
    if (result.provider !== null || result.model !== null || action !== null) return failure('invalid');
    if (source === 'local_safety') {
      return safetyGate !== 'routine' && reply.needsClarification ? failure('server-' + safetyGate) : failure('invalid');
    }
    return safetyGate === 'routine'
      ? failure(!decision ? 'local-review' : decision.action === 'rest' ? 'server-rest' : 'server-review') : failure('invalid');
  }
  if (result.provider !== profile.provider || result.model !== profile.model || safetyGate !== 'routine'
    || (mode === 'live' && (expected || !isGeneralTrainingQuestion(request.message, request.locale)))
    || (expected && (!decisionMatches || ['rest', 'ask', 'move'].includes(decision.action)))
    || (action && (!expected || !sameProposal(action, request.assessment.allowedProposal)))) return failure('invalid');
  return { reply: { schemaVersion: CHAT_VERSION, requestId: request.requestId, intent: request.intent, locale: request.locale,
    source: profile.source, answer: reply.answer.trim().slice(0, 1600), decision: expected ?? null, proposedAction: action } };
}

export async function boundedJSON(response) {
  if (!response.body || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) return null;
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      length += value.byteLength;
      if (length > 16384) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  } finally { reader.releaseLock(); }
}

export function createSignedCoachTransport({ getConsent, getCredential, getTimezone, getLocalDecision = () => null, now = Date.now,
  fetcher = fetch, cryptoApi = crypto, mode = 'mock', allowLive = () => false }) {
  if (!Object.hasOwn(profiles, mode)) throw new TypeError('Unknown Coach connection');
  const profile = profiles[mode];
  const allowed = () => mode !== 'live' || allowLive();
  function staysLocal(request) {
    if (mode !== 'live') return false;
    if (request.assessment || !isGeneralTrainingQuestion(request.message, request.locale)) return true;
    const decision = getLocalDecision();
    return Boolean(decision && (decision.safety !== 'routine' || decision.action === 'rest'));
  }
  let sessionId;
  function hasConsent(consent) {
    const age = now() - Date.parse(consent?.confirmedAt);
    return consent === getConsent() && consent?.version === 'coach-privacy-1' && consent.provider === profile.provider
      && consent.scopes.includes('chat') && age >= 0 && age < 86400000;
  }
  return {
    replySource: profile.source,
    reset() { sessionId = undefined; },
    async send(request, { context, signal, isCurrent = () => true }) {
      if (!allowed()) return failure('unavailable');
      if (!isChatRequest(request)) return failure('invalid');
      if (staysLocal(request)) return failure('local-review');
      const consent = getConsent();
      if (!hasConsent(consent)) return failure('needs-consent');
      const daily = request.assessment !== null;
      const timezone = daily ? context?.timezone : getTimezone();
      if (daily && (!context || validateContext(context).length
        || (context.plans.find(plan => plan.date === request.assessment.decision.day && plan.status === 'planned')?.ref ?? null) !== request.assessment.decision.planRef
        || localDay(context.asOf, timezone) !== request.assessment.decision.day
        || localDay(new Date(now()).toISOString(), timezone) !== request.assessment.decision.day
        || Math.abs(Date.parse(context.asOf) - now()) > 300000)) return failure('stale');
      if (daily && !consentCovers(context, consent)) return failure('limited-consent');

      const device = await getCredential();
      const key = device?.privateKey;
      if (!/^[a-f0-9]{32}$/.test(device?.id ?? '') || key?.type !== 'private' || key.extractable
        || key.algorithm?.name !== 'ECDSA' || key.algorithm?.namedCurve !== 'P-256' || !key.usages.includes('sign'))
        return failure('missing-device');
      signal.throwIfAborted();
      if (!hasConsent(consent)) return failure('needs-consent');
      sessionId ??= cryptoApi.randomUUID();
      const wire = { ...request, requestId: cryptoApi.randomUUID(), sessionId, timezone, consent, history: [],
        context: daily ? context : null, contextVersion: daily ? CONTEXT_VERSION : null };
      const raw = JSON.stringify(wire);
      if (encode(raw).byteLength > 24576) return failure('local-unavailable');
      const authorization = await signCoachBody(profile.origin, device, wire.requestId, raw, now(), cryptoApi);
      signal.throwIfAborted();
      if (!hasConsent(consent)) return failure('needs-consent');
      if (!allowed()) return failure('unavailable');
      if (staysLocal(request)) return failure('local-review');
      if (!isCurrent() || (daily && localDay(new Date(now()).toISOString(), timezone) !== request.assessment.decision.day)) return failure('stale');
      const response = await fetcher(profile.origin + '/coach/chat', {
        method: 'POST', body: raw, signal, mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json', 'X-Request-ID': wire.requestId, Authorization: authorization }
      });
      signal.throwIfAborted();
      if (!hasConsent(consent)) return failure('needs-consent');
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        return failure(response.status === 504 ? 'timeout'
          : mode === 'live' && response.status === 503 ? 'unavailable'
          : mode === 'live' && [401, 403].includes(response.status) ? 'missing-device' : 'error');
      }
      const result = await boundedJSON(response);
      signal.throwIfAborted();
      if (!allowed()) return failure('unavailable');
      if (staysLocal(request)) return failure('local-review');
      return hasConsent(consent) ? reviewWireReply(result, request, wire, mode) : failure('needs-consent');
    }
  };
}
