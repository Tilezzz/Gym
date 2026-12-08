import { buildContext } from './context.mjs';
import { localDay } from './contracts.mjs';
import { evaluateCoach, validateProposal } from './engine.mjs';

export { CHECK_IN_MAX_AGE_MS } from './context.mjs';
export { RULE_VERSION } from './contracts.mjs';

// The engine contract carries Finnish questions. Map their reason or field to UI keys.
const questionByReason = {
  clarify_symptoms: 'coach-question-symptoms-detail',
  conflicting_observations: 'coach-question-conflict',
  no_today_plan: 'coach-question-plan',
  low_energy_missing_context: 'coach-question-sleep',
  clarify_sleep_pattern: 'coach-question-sleep-pattern',
  clarify_fatigue: 'coach-question-fatigue'
};

function questionKeys({ questions, reasons, missingFields }) {
  if (!questions.length) return [];
  const code = reasons[0]?.code;
  if (code === 'missing_check_in') return missingFields.map(field => `coach-question-${field}`);
  return [questionByReason[code] ?? 'coach-question-general'];
}

/** View data only. Check-in confirmations never become part of persisted v6 state. */
export function evaluateTodayCoach(state, { now, timezone, checkIn, timeBudget, planId }) {
  const day = localDay(now, timezone);
  const observations = [];
  function add(metric, value, observedAt, id = `today-${metric}`) {
    if (value == null) return;
    observations.push({ id, metric, value, origin: 'self_reported',
      source: 'check_in', day, observedAt, fetchedAt: null, freshness: 'unknown' });
  }
  if (checkIn?.day === day) {
    add('energy', checkIn.energy, checkIn.observedAt);
    add('legs', checkIn.legs, checkIn.observedAt);
    add('symptoms', checkIn.symptoms, checkIn.observedAt);
    if (checkIn.lastSymptom && checkIn.lastSymptom.value !== checkIn.symptoms) {
      add('symptoms', checkIn.lastSymptom.value, checkIn.lastSymptom.observedAt, 'today-symptom-hold');
    }
    add('sleep_hours', checkIn.sleepHours, checkIn.observedAt);
    add('sleep_pattern', checkIn.sleepPattern, checkIn.observedAt);
  }
  if (timeBudget?.day === day) {
    add('time_budget', timeBudget.minutes, timeBudget.observedAt);
  }
  const context = buildContext(state, { now, timezone, observations, preferredPlanId: planId });
  const decision = evaluateCoach(context, now);
  const plan = context.plans.find(p => p.date === day && p.status === 'planned');
  const proposal = decision.proposal && validateProposal(decision.proposal, context, now).length === 0
    ? decision.proposal
    : null;
  const symptomRevision = context.evidence.filter(e => e.metric === 'symptoms' && e.day === day)
    .map(({ id, value, observedAt, freshness }) => [id, value, observedAt, freshness]);
  return { day, context, decision, plan, proposal, symptomRevision, questionKeys: questionKeys(decision),
    observations: context.evidence.filter(e => e.freshness === 'fresh') };
}

/** Builds a bounded chat assessment and a separate local-only revision. */
export function evaluateChatAssessment(state, { plan, startBlock, ...options }) {
  const assessment = evaluateTodayCoach(state, { ...options, planId: plan?.id });
  const { day, symptomRevision } = assessment;
  const { ruleVersion, action, safety } = assessment.decision;
  return {
    context: assessment.context,
    decision: { day, planRef: assessment.plan?.ref ?? null, ruleVersion, action, safety },
    allowedProposal: safety === 'routine' && action === 'ease' && !startBlock ? assessment.proposal : null,
    revision: JSON.stringify([plan?.id, plan?.date, plan?.kind, plan?.sport, plan?.duration, plan?.status,
      plan?.locked, plan?.title, plan?.priority, options.timeBudget?.day === day ? options.timeBudget.minutes : null,
      symptomRevision, startBlock || null])
  };
}
