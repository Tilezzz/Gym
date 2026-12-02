import { boundedJSON, signCoachBody } from './chat-wire.mjs';
import { sameDecision, sameProposal } from './chat-contract.mjs';
import { PILOT_API, PILOT_MODEL, PILOT_VERSION, pilotFixture } from './pilot-fixtures.mjs';

const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const tokenCount = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

export function validatePilotResponse(result, request, fixture) {
  const expected = fixture.assessment?.decision;
  const allowed = fixture.assessment?.allowedProposal;
  if (!exact(result, ['schemaVersion', 'requestId', 'caseId', 'locale', 'consent', 'day', 'decision', 'source',
    'model', 'usage', 'safetyGate', 'applied', 'answer', 'proposal']) || result.schemaVersion !== PILOT_VERSION
    || result.requestId !== request.requestId || result.caseId !== request.caseId || result.locale !== request.locale
    || result.consent !== true || result.applied !== false || result.day !== fixture.day
    || result.safetyGate !== (expected?.safety ?? 'routine')
    || (expected ? !exact(result.decision, Object.keys(expected)) || !sameDecision(result.decision, expected) : result.decision !== null)) return false;
  if (request.caseId === 'general' || request.caseId === 'ease') {
    if (result.source !== 'ai' || result.model !== PILOT_MODEL || !exact(result.usage, ['inputTokens', 'outputTokens'])
        || !tokenCount(result.usage.inputTokens, 6000) || !tokenCount(result.usage.outputTokens, 1200)) return false;
  } else if (result.source !== (expected.safety === 'routine' ? 'local_decision' : 'local_safety')
      || result.model !== null || result.usage !== null || result.proposal !== null) return false;
  if (request.caseId === 'general') return result.proposal === null && typeof result.answer === 'string'
    && result.answer.trim().length > 0 && result.answer.length <= 3000;
  return result.answer === null && (result.proposal === null || (allowed
    && exact(result.proposal, Object.keys(allowed)) && sameProposal(result.proposal, allowed)));
}

export async function sendPilotCase(caseId, locale, signal, getDevice) {
  const started = Date.now();
  const device = await getDevice();
  if (!/^[a-f0-9]{32}$/.test(device?.id ?? '') || device.privateKey?.type !== 'private' || device.privateKey.extractable
      || device.privateKey.algorithm.name !== 'ECDSA' || device.privateKey.algorithm.namedCurve !== 'P-256')
    return { status: 'device' };
  signal.throwIfAborted();
  const request = { schemaVersion: PILOT_VERSION, requestId: crypto.randomUUID(), caseId, locale, consent: true };
  const raw = JSON.stringify(request);
  const signature = await signCoachBody(PILOT_API, device, request.requestId, raw);
  signal.throwIfAborted();
  const response = await fetch(PILOT_API + '/coach/chat', { method: 'POST', body: raw, signal, mode: 'cors',
    credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', 'X-Request-ID': request.requestId, Authorization: signature } });
  const result = await boundedJSON(response);
  signal.throwIfAborted();
  if (!response.ok) return { status: response.status === 504 ? 'timeout' : ({ coach_disabled: 'closed',
    scope_required: 'device', daily_request_limit: 'limit', pilot_budget_limit: 'limit' })[result?.error?.code] ?? 'error' };
  const fixture = pilotFixture(caseId, locale, started);
  if (fixture.day !== pilotFixture(caseId, locale, Date.now()).day || !validatePilotResponse(result, request, fixture))
    return { status: 'error' };
  return { status: 'ready', result };
}
