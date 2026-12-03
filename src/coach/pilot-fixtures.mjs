// Shared with Gym's isolated pilot. No caller-supplied training state enters this module.
import { localDay } from './contracts.mjs';
import { evaluateTodayCoach } from './today.mjs';

export const PILOT_VERSION = 'stride-pilot-1';
export const PILOT_MODEL = 'gpt-6.1-terra';
export const PILOT_APP = 'https://coach-pilot.stride-66-qa.pages.dev';
export const PILOT_API = 'https://stride-coach-openai-pilot.matti-tilvis.workers.dev';
export const PILOT_CASES = Object.freeze(['general', 'ease', 'rest', 'urgent', 'retained']);
const timezone = 'Europe/Helsinki';
const messages = { 'fi-FI': 'Mitä kevyt peruskestävyys tarkoittaa?', 'en-GB': 'What is easy endurance training?' };

export function pilotFixture(caseId, locale, now) {
  const instant = new Date(now).toISOString();
  const day = localDay(instant, timezone);
  if (caseId === 'general') return { day, message: messages[locale], intent: 'training_question', context: null, assessment: null };
  const plan = { id: 'synthetic-run', date: day, title: 'Synthetic plan', sport: 'run', kind: 'run-easy',
    duration: 40, status: 'planned', locked: false, priority: 'key' };
  const state = { version: 6, plan: [plan], active: null, activities: [], recovery: [] };
  const checkIn = { day, observedAt: instant, energy: caseId === 'rest' ? 1 : 2, legs: 1,
    symptoms: caseId === 'urgent' ? 'urgent' : 'none', sleepHours: caseId === 'rest' ? 8 : 4.7, sleepPattern: 'single_night' };
  if (caseId === 'retained') checkIn.lastSymptom = { value: 'pain', observedAt: instant };
  const view = evaluateTodayCoach(state, { now: instant, timezone, checkIn, planId: plan.id });
  const { ruleVersion, action, safety } = view.decision;
  return { day, intent: caseId === 'rest' ? 'daily_decision' : 'adapt_session', message: '', context: view.context,
    assessment: { decision: { day, planRef: view.plan?.ref ?? null, ruleVersion, action, safety },
      allowedProposal: caseId === 'ease' && safety === 'routine' && action === 'ease' ? view.proposal : null } };
}
