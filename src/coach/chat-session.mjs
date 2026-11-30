export const CHAT_VERSION = 1;
export const CHAT_TEXT_LIMIT = 500;
const intents = ['today', 'question', 'adapt'];
const locales = ['fi', 'en'];
const fields = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const textWithin = (value, limit) => typeof value === 'string' && value.length <= limit && value.trim().length > 0;

export function isChatRequest(request) {
  return fields(request, ['version', 'requestId', 'intent', 'locale', 'text'])
    && request.version === CHAT_VERSION && textWithin(request.requestId, 64)
    && intents.includes(request.intent) && locales.includes(request.locale)
    && (request.text === '' ? request.intent !== 'question' : textWithin(request.text, CHAT_TEXT_LIMIT));
}

export function isChatReply(reply, requestId) {
  return fields(reply, ['version', 'requestId', 'source', 'text', 'proposal'])
    && reply.version === CHAT_VERSION && reply.requestId === requestId && reply.source === 'synthetic'
    && textWithin(reply.text, 1600)
    && (reply.proposal === null || (fields(reply.proposal, ['kind', 'text'])
      && reply.proposal.kind === 'read_only' && textWithin(reply.proposal.text, 700)));
}

export function createChatSession({ transport, environment, onChange, now = Date.now,
  timeoutMs = 8000, proposalAgeMs = 5 * 60_000 }) {
  let nextId = 0;
  let turns = [];
  let pending = null;
  let proposal = null;
  let proposalTimer;
  let status = 'idle';

  function refresh() {
    const env = environment();
    if (env.online && status === 'offline') {
      status = 'idle';
      onChange();
    }
    if (proposal && (!env.online || proposal.day !== env.day || now() >= proposal.expiresAt)) {
      clearProposal();
      onChange();
    }
    if (!pending) return;
    if (!env.online) finish('offline');
    else if (pending.day !== env.day) finish('stale');
    else if (now() >= pending.deadline) finish('timeout');
    else if (!env.visible) finish('cancelled');
  }

  function clearProposal() {
    clearTimeout(proposalTimer);
    proposal = null;
  }

  function finish(next, reply) {
    const job = pending;
    pending = null;
    clearTimeout(job.timer);
    status = next;
    if (!reply) {
      job.controller.abort();
    } else {
      job.turn.reply = reply.text;
      if (reply.proposal) {
        const expiresAt = Math.min(now() + proposalAgeMs, environment().endOfDay);
        proposal = { day: job.day, expiresAt, text: reply.proposal.text };
        proposalTimer = setTimeout(() => {
          clearProposal();
          onChange();
        }, Math.max(0, expiresAt - now()));
      }
    }
    onChange();
  }

  function send(intent, locale, text = '') {
    refresh();
    const env = environment();
    if (pending || !env.online || !env.visible || typeof text !== 'string') return false;
    const request = Object.freeze({ version: CHAT_VERSION, requestId: String(++nextId), intent, locale, text: text.trim() });
    if (!isChatRequest(request)) return false;
    const turn = { intent, locale, text: request.text, reply: null };
    turns = [...turns.slice(-11), turn];
    clearProposal();
    const controller = new AbortController();
    const deadline = now() + timeoutMs;
    const job = { controller, day: env.day, deadline, turn };
    job.timer = setTimeout(() => {
      refresh();
      if (pending === job) finish('timeout');
    }, timeoutMs);
    pending = job;
    status = 'loading';
    onChange();
    void Promise.resolve().then(() => {
      if (pending === job) return transport.send(request, { signal: controller.signal });
    }).then(reply => {
      if (pending !== job) return;
      refresh();
      if (pending === job) {
        if (isChatReply(reply, request.requestId)) finish('answered', reply);
        else finish('invalid');
      }
    }).catch(() => {
      if (pending !== job) return;
      refresh();
      if (pending === job) finish('error');
    });
    return true;
  }

  return {
    send, refresh,
    cancel() { if (pending) finish('cancelled'); },
    clear() {
      turns = [];
      clearProposal();
      if (pending) finish('idle');
      else {
        status = 'idle';
        onChange();
      }
    },
    snapshot() {
      const env = environment();
      const current = proposal && env.online && proposal.day === env.day && now() < proposal.expiresAt;
      return { status: env.online ? status : 'offline', turns: turns.map(turn => ({ ...turn })),
        proposal: current ? proposal.text : null };
    }
  };
}
