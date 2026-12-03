import { RULE_VERSION, proposalSchema, validDay, validateSchema } from './contracts.mjs';

export const CHAT_VERSION = '2.0';
export const CHAT_TEXT_LIMIT = 500;
export const CHAT_INTENTS = Object.freeze({ today: 'daily_decision', question: 'training_question', adapt: 'adapt_session' });
export const CHAT_LOCALES = Object.freeze({ fi: 'fi-FI', en: 'en-GB' });

const decisionFields = ['day', 'planRef', 'ruleVersion', 'action', 'safety'];
const proposalFields = Object.keys(proposalSchema.properties);
const fields = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const textWithin = (value, limit) => typeof value === 'string' && value.length <= limit && value.trim().length > 0;
const equalFields = (a, b, keys) => keys.every(key => a[key] === b[key]);
export const sameDecision = (a, b) => equalFields(a, b, decisionFields);
export const sameProposal = (a, b) => a === null || b === null ? a === b : equalFields(a, b, proposalFields);

function isDecision(decision) {
  return fields(decision, decisionFields) && validDay(decision.day)
    && (decision.planRef === null || textWithin(decision.planRef, 120))
    && decision.ruleVersion === RULE_VERSION
    && ['perform', 'ease', 'move', 'rest', 'ask'].includes(decision.action)
    && ['routine', 'clarify', 'stop'].includes(decision.safety)
    && (decision.safety !== 'clarify' || decision.action === 'ask')
    && (decision.safety !== 'stop' || decision.action === 'rest');
}

function isPreview(proposal) {
  return validateSchema(proposalSchema, proposal).length === 0 && proposal.targetDate === null
    && (proposal.type === 'shorten_session' ? proposal.durationMinutes !== null && proposal.targetKind === null
      : proposal.type === 'replace_with_easy' && proposal.durationMinutes === null
        && ['run-easy', 'cycle-easy'].includes(proposal.targetKind));
}

export function isChatRequest(request) {
  if (!fields(request, ['schemaVersion', 'requestId', 'intent', 'locale', 'message', 'assessment'])
    || request.schemaVersion !== CHAT_VERSION || !textWithin(request.requestId, 64)
    || !Object.values(CHAT_INTENTS).includes(request.intent) || !Object.values(CHAT_LOCALES).includes(request.locale)) return false;
  if (request.intent === CHAT_INTENTS.question) {
    return request.assessment === null && textWithin(request.message, CHAT_TEXT_LIMIT);
  }
  const { assessment } = request;
  return request.message === '' && fields(assessment, ['decision', 'allowedProposal']) && isDecision(assessment.decision)
    && (assessment.allowedProposal === null || (request.intent === CHAT_INTENTS.adapt
      && assessment.decision.safety === 'routine' && assessment.decision.action === 'ease'
      && isPreview(assessment.allowedProposal) && assessment.allowedProposal.planRef === assessment.decision.planRef));
}

/** Returns the rejection status, or null if the reply agrees with the trusted request. */
export function checkChatReply(reply, request, expectedSource = 'synthetic') {
  if (!isChatRequest(request) || !fields(reply, ['schemaVersion', 'requestId', 'intent', 'locale', 'source', 'answer', 'decision', 'proposedAction'])
    || reply.schemaVersion !== CHAT_VERSION || reply.requestId !== request.requestId || reply.intent !== request.intent
    || reply.locale !== request.locale || reply.source !== expectedSource || !['synthetic', 'ai'].includes(expectedSource) || !textWithin(reply.answer, 1600)
    || (reply.decision !== null && !isDecision(reply.decision))
    || (reply.proposedAction !== null && !isPreview(reply.proposedAction))) return 'invalid';
  if (request.assessment === null) {
    return reply.decision === null && reply.proposedAction === null ? null : 'conflict';
  }
  const { decision, allowedProposal } = request.assessment;
  if (!reply.decision || !sameDecision(reply.decision, decision)) return 'conflict';
  if (reply.proposedAction && !sameProposal(reply.proposedAction, allowedProposal)) return 'conflict';
  return null;
}
