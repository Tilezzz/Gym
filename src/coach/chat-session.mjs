import { CHAT_INTENTS, CHAT_LOCALES, CHAT_VERSION, checkChatReply, isChatRequest, sameDecision, sameProposal } from './chat-contract.mjs';

export function createChatSession({ transport, signedTransport, environment, localAssessment = () => null, onChange, now = Date.now,
  timeoutMs = signedTransport?.replySource === 'ai' ? 30_000 : 8_000, proposalAgeMs = 5 * 60_000 }) {
  // The live Worker may take up to 25 seconds. Keep five seconds for device
  // signing and network overhead; demo and mock deadlines remain unchanged.
  let nextId = 0;
  let turns = [];
  let pending = null;
  let proposal = null;
  let proposalTimer;
  let noticeBinding = null;
  let status = 'idle';

  function currentAssessment(binding, env) {
    const requested = binding.request.assessment;
    if (requested === null) return true;
    if (requested.decision.day !== env.day) return false;
    const current = localAssessment();
    return current !== null && current.revision === binding.revision && sameDecision(current.decision, requested.decision)
      && (binding.request.intent !== CHAT_INTENTS.adapt || sameProposal(current.allowedProposal, requested.allowedProposal));
  }

  function refresh() {
    const env = environment();
    if (env.online && status === 'offline') {
      status = 'idle';
      onChange();
    }
    if (proposal) {
      const expired = !env.online || now() >= proposal.expiresAt;
      if (expired || !currentAssessment(proposal, env)) {
        clearProposal();
        if (!expired) status = 'stale';
        onChange();
      }
    }
    if (noticeBinding && !currentAssessment(noticeBinding, env)) {
      noticeBinding = null;
      status = 'stale';
      onChange();
    }
    if (!pending) return;
    if (!env.online) finish('offline');
    else if (!currentAssessment(pending, env)) finish('stale');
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
    if (next.startsWith('server-')) noticeBinding = { request: job.request, revision: job.revision };
    if (!reply) {
      job.controller.abort();
    } else {
      // A daily answer is rendered from the local decision, never the adapter's prose.
      job.turn.replySource = reply.source;
      job.turn.reply = job.request.assessment === null ? reply.answer : '';
      if (reply.proposedAction) {
        const expiresAt = Math.min(now() + proposalAgeMs, environment().endOfDay);
        proposal = { request: job.request, revision: job.revision, expiresAt, value: job.request.assessment.allowedProposal };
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
    noticeBinding = null;
    const needsAssessment = intent === 'today' || intent === 'adapt';
    const local = needsAssessment ? localAssessment() : null;
    if (needsAssessment && (!local || local.decision.day !== env.day)) {
      clearProposal();
      status = 'local-unavailable';
      onChange();
      return false;
    }
    const assessment = local && Object.freeze({
      decision: Object.freeze({ ...local.decision }),
      allowedProposal: intent === 'adapt' && local.allowedProposal ? Object.freeze({ ...local.allowedProposal }) : null
    });
    const request = Object.freeze({ schemaVersion: CHAT_VERSION, requestId: String(++nextId),
      intent: CHAT_INTENTS[intent], locale: CHAT_LOCALES[locale], message: text.trim(), assessment });
    if (!isChatRequest(request)) return false;
    const turn = { intent, locale, text: request.message, reply: null };
    turns = [...turns.slice(-11), turn];
    clearProposal();
    const controller = new AbortController();
    const deadline = now() + timeoutMs;
    const job = { controller, request, revision: local?.revision, deadline, turn };
    job.timer = setTimeout(() => {
      refresh();
      if (pending === job) finish('timeout');
    }, timeoutMs);
    pending = job;
    status = 'loading';
    onChange();
    void Promise.resolve().then(() => {
      if (pending !== job) return;
      return signedTransport
        ? signedTransport.send(request, { context: local?.context ?? null, signal: controller.signal,
            isCurrent: () => currentAssessment(job, environment()) })
        : Promise.resolve(transport.send(request, { signal: controller.signal })).then(reply => ({ reply }));
    }).then(outcome => {
      if (pending !== job) return;
      refresh();
      if (pending === job) {
        const { status, reply } = outcome;
        if (status) return finish(status);
        const rejection = checkChatReply(reply, request, signedTransport?.replySource ?? 'synthetic');
        if (rejection) finish(rejection);
        else finish('answered', reply);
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
      noticeBinding = null;
      signedTransport?.reset();
      clearProposal();
      if (pending) finish('idle');
      else {
        status = 'idle';
        onChange();
      }
    },
    snapshot() {
      const env = environment();
      const current = proposal && env.online && now() < proposal.expiresAt && currentAssessment(proposal, env);
      const currentStatus = noticeBinding && !currentAssessment(noticeBinding, env) ? 'stale' : status;
      return { status: env.online ? currentStatus : 'offline', turns: turns.map(turn => ({ ...turn })),
        proposal: current ? { ...proposal.value } : null };
    }
  };
}
