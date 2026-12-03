'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const coach = import('../src/coach/today.mjs');
const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');

const day = '2026-11-27';
const now = `${day}T09:00:00Z`;
const timezone = 'Europe/Helsinki';
const plan = { id: 'run', date: day, kind: 'run-easy', sport: 'run', duration: 40, status: 'planned', locked: false };
const checkIn = Object.freeze({ day, observedAt: now, energy: 2, legs: 1, symptoms: 'none', sleepHours: 4.7, sleepPattern: 'single_night' });
const v6 = (changes = {}) => ({ version: 6, plan: [{ ...plan }], activities: [], recovery: [], active: null, ...changes });

async function assess(state, extra = {}) {
  const { evaluateTodayCoach } = await coach;
  return evaluateTodayCoach(state, { now, timezone, ...extra });
}

test('Today previews a validated shortening from an explicit current Smart Check-in with no state changes', async () => {
  const state = Object.freeze(v6({ plan: Object.freeze([Object.freeze({ ...plan })]),
    activities: Object.freeze([]), recovery: Object.freeze([]) }));
  const before = JSON.stringify(state);
  const result = await assess(state, { checkIn });
  assert.equal(result.decision.action, 'ease');
  assert.equal(result.proposal?.durationMinutes, 20);
  assert.equal(result.plan.durationMinutes, 40);
  assert.ok(result.decision.reasons.some(reason => reason.code === 'incomplete_load_history'));
  assert.equal(JSON.stringify(state), before);
});

test('stored recovery and stale confirmations never masquerade as a fresh symptom or sleep report', async () => {
  const state = v6({ recovery: [{ date: day, energy: 2, legs: 1, sleepHours: 4.7, pain: false }] });
  for (const observations of [undefined, { ...checkIn, day: '2026-11-26' }, { ...checkIn, observedAt: `${day}T00:00:00+02:00` }]) {
    const result = await assess(state, { now: `${day}T13:00:00Z`, checkIn: observations });
    assert.deepEqual(result.decision.missingFields, ['symptoms', 'energy']);
    assert.equal(result.proposal, null);
  }
  const noSleep = await assess(state, { checkIn: { ...checkIn, sleepHours: undefined } });
  assert.deepEqual(noSleep.decision.missingFields, ['sleep_hours']);
  const noPattern = await assess(state, { checkIn: { ...checkIn, sleepPattern: undefined } });
  assert.deepEqual(noPattern.decision.missingFields, ['sleep_pattern']);
});

test('the Today check-in is usable at exactly 12 hours and expires immediately after', async () => {
  const early = { ...checkIn, observedAt: `${day}T00:00:00.000Z` };
  const state = v6();
  const boundary = await assess(state, { now: `${day}T12:00:00.000Z`, checkIn: early });
  assert.equal(boundary.proposal?.durationMinutes, 20);
  assert.ok(boundary.observations.some(evidence => evidence.metric === 'sleep_hours'));
  const expired = await assess(state, { now: `${day}T12:00:00.001Z`, checkIn: early });
  assert.deepEqual(expired.decision.missingFields, ['symptoms', 'energy']);
  assert.ok(!expired.observations.some(evidence => evidence.metric === 'sleep_hours'));
  assert.equal(expired.proposal, null);
});

test('a symptom-free answer cannot hide a same-day safety observation', async () => {
  const recordedPain = await assess(v6({ recovery: [{ date: day, pain: true }] }), { checkIn });
  assert.equal(recordedPain.decision.safety, 'clarify');
  assert.equal(recordedPain.proposal, null);
  const lastSymptom = { value: 'urgent', observedAt: now };
  const updated = await assess(v6(), { checkIn: { ...checkIn, lastSymptom } });
  assert.equal(updated.decision.safety, 'stop');
  assert.equal(updated.proposal, null);
  const next = await assess(v6({ plan: [{ ...plan, date: '2026-11-28' }] }), {
    now: '2026-11-28T09:00:00Z', checkIn: { ...checkIn, lastSymptom }
  });
  assert.deepEqual(next.decision.missingFields, ['symptoms', 'energy']);
});

test('the adapter assesses the workout already selected by Today and supplies question keys', async () => {
  const anotherPlan = { ...plan, id: 'a-run', duration: 70 };
  const state = v6({ plan: [plan, anotherPlan] });
  const before = JSON.stringify(state);
  const selected = await assess(state, { planId: plan.id });
  assert.equal(selected.plan.durationMinutes, 40);
  assert.deepEqual(selected.questionKeys, ['coach-question-symptoms', 'coach-question-energy']);
  const withoutSleep = await assess(state, { planId: plan.id, checkIn: { ...checkIn, sleepHours: undefined } });
  assert.deepEqual(withoutSleep.questionKeys, ['coach-question-sleep']);
  assert.equal(JSON.stringify(state), before);
});

test('the Coach card translates engine questions and updates on local day rollover without replacing workout controls', async () => {
  const i18n = html.slice(html.indexOf('const __i18n ='), html.indexOf('const __types ='));
  const dateHelpers = html.slice(html.indexOf('const __types ='), html.indexOf('const __catalog ='));
  const view = html.slice(html.indexOf('function localCoachResult('), html.indexOf('function localCoachCheckInModal('));
  const assessment = await assess(v6());
  for (const [language, question, dayChanged, unavailable] of [
    ['fi', 'Onko sinulla nyt kipua tai sairausoireita?', 'Vuorokausi vaihtui', 'Paikallinen Coach ei ole käytettävissä'],
    ['en', 'Do you currently have pain or symptoms of illness?', 'The local day changed', 'Local Coach is unavailable']
  ]) {
    const nextDay = new Date(2026, 10, 28);
    const result = {};
    const actions = {};
    const checkInButton = {};
    const panel = { dataset: { day, planId: plan.id }, querySelector: selector =>
      ({ '#local-coach-result': result, '#local-coach-actions': actions, '[data-action="local-coach-check-in"]': checkInButton })[selector] };
    const ui = {
      language, assessment, state: v6(), plan, nextDay,
      esc: String, workoutMinutes: minutes => `${minutes} min`,
      Date: class extends Date { constructor(...args) { super(...(args.length ? args : [nextDay.getTime()])); } },
      document: { getElementById: id => {
        assert.equal(id, 'local-coach');
        return panel;
      } },
      setTimeout: callback => { assert.equal(callback.name, 'refreshLocalCoach'); },
      clearTimeout() {}
    };
    vm.runInNewContext(i18n + dateHelpers + `
      const { localDate } = __types;
      const { translate } = __i18n.create(language, () => ({ getItem: () => null }));
      const coachChatOpen = false;
      let localCoachModule = { evaluateTodayCoach: () => assessment, CHECK_IN_MAX_AGE_MS: 12 * 3600000 };
      let localCoachRefreshTimer, localCoachCheckIn, coachBudget;
      ` + view + `
      globalThis.assessmentView = localCoachResult(plan, nextDay);
      refreshLocalCoach();
      localCoachModule = null;
      globalThis.unavailableView = localCoachResult(plan, nextDay);
    `, ui);
    assert.ok(ui.assessmentView.includes(question));
    assert.ok(ui.unavailableView.includes(unavailable));
    assert.ok(result.innerHTML.includes(dayChanged));
    assert.equal(checkInButton.hidden, true);
    assert.deepEqual(ui.state, v6());
  }
});

test('symptoms, an active draft, locked plans and future plans cannot produce a change preview', async () => {
  const withPain = await assess(v6({ recovery: [{ date: day, pain: true }] }));
  assert.equal(withPain.decision.safety, 'clarify');
  const reportedPain = await assess(v6(), { checkIn: { ...checkIn, symptoms: 'unclear' } });
  assert.equal(reportedPain.decision.safety, 'clarify');
  const active = await assess(v6({ active: { planId: plan.id } }), { checkIn });
  const locked = await assess(v6({ plan: [{ ...plan, locked: true }] }), { checkIn });
  const future = await assess(v6({ plan: [{ ...plan, date: '2026-11-28' }] }), { checkIn });
  assert.equal(active.decision.action, 'ask');
  assert.equal(locked.plan.locked, true);
  assert.equal(future.plan, undefined);
  for (const result of [withPain, reportedPain, active, locked, future]) assert.equal(result.proposal, null);
});

test('the explicit Today budget affects only the preview and expires across local days', async () => {
  const state = v6();
  const rested = { ...checkIn, energy: 4, sleepHours: 8, sleepPattern: undefined };
  const budget = { day, observedAt: now, minutes: 15 };
  assert.equal((await assess(state, { checkIn: rested, timeBudget: budget })).decision.action, 'move');
  const old = await assess(state, { checkIn: rested, timeBudget: { ...budget, day: '2026-11-26' } });
  assert.equal(old.decision.action, 'perform');
  assert.equal(state.plan[0].duration, 40);
});
