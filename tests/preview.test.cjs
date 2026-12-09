'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function setup(language = 'fi') {
  let now = Date.now();
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const ctx={console,Date:TestDate,Math,Intl,crypto:require('node:crypto').webcrypto,
    localStorage:{getItem:()=>null,setItem:()=>{throw Error('Preview must not write storage');}}};
  const engine=html.slice(html.indexOf('const __i18n = (() => {'),html.indexOf('const __external = (() => {'));
  const view=html.slice(html.indexOf('function coachSessionProposal('),html.indexOf('function planEvent('));
  const train=html.slice(html.indexOf('function kindsBySport('),html.indexOf('function swapCandidates('));
  const active=html.slice(html.indexOf('function activeView('),html.indexOf('function svgSpark('));
  vm.runInNewContext(engine+`
    const {generate,coachEvidence,coachRecommendation,getRecovery,progression,recoveryAdvice,weekStats,formatDuration,startSession}=__engine;
    const {TEMPLATES,ACTIVITIES}=__catalog;
    const {today,localDate}=__types;
    const {translate,formatDay}=__i18n.create(${JSON.stringify(language)},()=>localStorage);
    let state=__engine.initial(),coachBudget=null,localCoachCheckIn=null,customWorkout=false,selectedKind='gym-full-a',selectedMinutes=45,previewPlanId='';
    let restUntil = 0, tab = 'today', activeModal = '';
    const localCoachModule = null;
    let workoutApproval = null;
    const allowNewWorkoutApprovals = true;
    let startPending = false, safetySubmitting = false, safetyUnverifiedInView = false;
    let sharedSafety = { version: 1, revision: null, hold: null };
    const startWithSafety = async check => check(sharedSafety, () => 'saved');
    const refreshSharedSafety = async () => {};
    const useSharedSafety = snapshot => { sharedSafety = snapshot; };
    let workoutLibraryOpen = false;
    const events = [];
    const render = () => events.push('render');
    const notify = message => events.push(message);
    const alert = message => events.push(message);
    const reportSave = result => events.push(result === 'saved' ? 'commit' : result);
    const window = { scrollTo() {} };
    const activitySummary = () => ({ minutes: { endurance: 0 } });
    const recoveryContext = () => null;
    const bp = () => '', planEvent = () => '', activityRow = () => '';
    const localCoachCard = () => '';
    const effectiveCoachRecommendation = day => coachRecommendation(state, day);
    const adaptiveAcceptedCards = () => '';
    const adaptiveRequestView = () => '';
    const omittedByAdaptivePlan = () => false;
    const autoSyncEnabled = false;
    const fmt = String;
    const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const pill = v => '<span>'+esc(v)+'</span>';
    const btn = (action, title, variant = 'ghost', extra = '') => \`<button class="btn \${variant}" data-action="\${action}" \${extra}>\${esc(title)}</button>\`;
  `+view+train+active+`;globalThis.api={engine:__engine,state,today,plannedWorkoutDecision,trainSelection,previewView,todayView,trainView,
    workoutSelectionKey,startDisplayedWorkout,events,
    configure(o){if('budget' in o)coachBudget={day:today(),minutes:o.budget};if('coach' in o)localCoachCheckIn=o.coach;
      if('custom' in o)customWorkout=o.custom;if('safety' in o)sharedSafety=o.safety;if(o.id)previewPlanId=o.id;}};`,ctx);
  ctx.api.setTime = date => { now = date.getTime(); };
  return ctx.api;
}
function plan(a,kind,date=a.today(),locked=false) {
  const p={id:kind+date,kind,title:kind,sport:kind.startsWith('gym')?'strength':'run',duration:60,date,status:'planned',priority:'key',locked};
  a.state.plan=[p];return p;
}
test('Preview leaves history, plan and an active workout byte-for-byte unchanged',()=>{
  const a=setup(),p=plan(a,'gym-full-a','2099-01-01');
  a.state.active={id:'existing',sets:[{done:true,weight:50}],startedAt:'2026-11-24T10:00:00Z'};
  a.configure({id:p.id});const before=JSON.stringify(a.state);
  const view=a.previewView();
  assert.match(view,/Hack-kyykky/);assert.match(view,/RIR/);assert.doesNotMatch(view,/data-action="start-plan"/);
  assert.equal(JSON.stringify(a.state),before);
});
test('Future interval preview retains planned intensity despite poor recovery today',()=>{
  const a=setup(),p=plan(a,'run-quality','2099-01-01');
  a.state.recovery=[{date:a.today(),energy:1,legs:3,sleepHours:4,pain:false}];
  const before=JSON.stringify(a.state),future=a.plannedWorkoutDecision(p);
  assert.equal(future.session.kind,'run-quality');assert.ok(future.session.segments.length>1);
  assert.equal(JSON.stringify(a.state),before);
});
test('Today preview, Train selection and started session agree on recovery adjustment and budget', async () =>{
  const a=setup(),p=plan(a,'run-long');
  a.state.recovery=[{date:a.today(),energy:1,legs:3,sleepHours:4,pain:false}];
  a.configure({budget:30});
  const preview=a.plannedWorkoutDecision(p),choice=a.trainSelection();
  assert.equal(choice.plan.id,p.id);assert.equal(choice.kind,'run-easy');assert.equal(choice.minutes,30);
  assert.equal(JSON.stringify(choice.session),JSON.stringify(preview.session));
  await a.startDisplayedWorkout(a.workoutSelectionKey(preview), () => choice);
  assert.equal(JSON.stringify(a.state.active.session),JSON.stringify(preview.session));
});
test('Locked future plans are previewed without changing their kind or state',()=>{
  const a=setup(),p=plan(a,'run-quality','2099-01-01',true);
  const before=JSON.stringify(a.state);assert.equal(a.plannedWorkoutDecision(p).session.kind,p.kind);
  assert.equal(JSON.stringify(a.state),before);
});
test('Rest day does not select a future plan as today; explicit manual choice overrides today',()=>{
  const a=setup();plan(a,'run-long','2099-01-01');
  assert.equal(a.trainSelection().plan,null);
  plan(a,'run-quality');assert.equal(a.trainSelection().kind,'run-quality');
  a.configure({custom:true});assert.equal(a.trainSelection().plan,null);assert.equal(a.trainSelection().kind,'gym-full-a');
});
test('Preview escapes plan titles and blocks start when pain is reported',()=>{
  const a=setup(),p=plan(a,'run-quality');p.title='<img src=x onerror=alert(1)>';
  a.state.recovery=[{date:a.today(),pain:true}];a.configure({id:p.id});
  const view=a.previewView();assert.doesNotMatch(view,/<img/);assert.match(view,/&lt;img/);
  assert.match(view,/data-action="start-plan"[^>]*disabled/);
});

test('Midnight invalidates the visible start and yesterday’s budget until the new workout is confirmed', async () => {
  const a = setup();
  a.setTime(new Date(2026, 10, 27, 23, 59, 59));
  const previous = plan(a, 'run-quality');
  const next = { ...previous, id: 'next', date: '2026-11-28', kind: 'run-long' };
  a.state.plan.push(next);
  a.state.activities.push({ id: 'synthetic-history' });
  a.configure({ budget: 30 });
  const shown = a.trainSelection();
  assert.equal(shown.minutes, 30);
  const before = JSON.stringify(a.state);
  a.setTime(new Date(2026, 10, 28, 0, 0, 0));
  const refreshed = a.trainSelection();
  assert.equal(refreshed.plan.id, next.id);
  assert.equal(refreshed.minutes, 60);
  await a.startDisplayedWorkout(a.workoutSelectionKey(shown), () => refreshed);
  assert.equal(JSON.stringify(a.state), before);
  assert.equal(a.events[0], 'render');
  assert.match(a.events[1], /vahvista aloitus uudelleen/);
  await a.startDisplayedWorkout(a.workoutSelectionKey(refreshed), () => refreshed);
  assert.equal(a.state.active.planId, next.id);
  assert.equal(a.state.active.session.kind, 'run-long');
  assert.equal(JSON.stringify(a.state.activities), '[{"id":"synthetic-history"}]');
});

test('High leg load softens Today, Preview, Train and the saved session to the same easy run', async () => {
  const a = setup();
  const p = plan(a, 'run-quality');
  a.configure({ id: p.id });
  const shown = a.plannedWorkoutDecision(p);
  a.state.recovery = [{ date: a.today(), energy: 3, legs: 3 }];
  assert.equal(a.engine.coachEvidence(a.state).level, 'check');
  const preview = a.plannedWorkoutDecision(p);
  const selected = a.trainSelection();
  assert.equal(preview.adjustment.kind, 'run-easy');
  assert.equal(preview.session.reduced, true);
  assert.match(preview.adjustment.reason, /Tehoharjoitus muutettiin kevyeksi/);
  assert.ok(a.todayView().includes(`<h2 class="headline">${preview.session.title}</h2>`));
  assert.ok(a.previewView().includes(`<h1 class="mt">${preview.session.title}</h1>`));
  assert.equal(a.workoutSelectionKey(preview), a.workoutSelectionKey(selected));
  await a.startDisplayedWorkout(a.workoutSelectionKey(shown), () => selected);
  assert.equal(a.state.active, null, 'A previously rendered interval start must not start the new easy session');
  await a.startDisplayedWorkout(a.workoutSelectionKey(preview), () => selected);
  assert.deepEqual(a.state.active.session, preview.session);
});

test('An active workout takes priority over another planned workout in Today and Train', () => {
  for (const [language, label] of [['fi', 'Jatka harjoitusta'], ['en', 'Continue workout']]) {
    const a = setup(language);
    plan(a, 'run-quality');
    a.engine.startSession(a.state, 'run-easy', 30);
    a.configure({ coach: { day: a.today(), symptoms: 'pain' } });
    const before = JSON.stringify(a.state);
    for (const view of [a.todayView(), a.trainView()]) {
      assert.match(view, new RegExp(`class="btn primary[^>]*>${label}</button>`));
      assert.match(view, /Easy Base Run/);
      assert.doesNotMatch(view, /data-action="start-(?:plan|selected)"/);
    }
    assert.equal(JSON.stringify(a.state), before);
  }
});

test('Today, Train and Preview show the same duration and localized goal for the guarded choice', () => {
  for (const [language, label, goal] of [
    ['fi', 'Aloita harjoitus', 'Aerobinen perusta'],
    ['en', 'Start workout', 'Build an aerobic base']
  ]) {
    const a = setup(language);
    const p = plan(a, 'run-quality');
    a.state.recovery = [{ date: a.today(), energy: 3, legs: 3 }];
    a.configure({ id: p.id, budget: 30 });
    const before = JSON.stringify(a.state);
    const session = a.trainSelection().session;
    const views = [a.todayView(), a.trainView(), a.previewView()];
    const keys = views.map(view => view.match(/data-workout="([^"]+)"/)?.[1]);
    assert.ok(keys[0]);
    assert.deepEqual(keys, [keys[0], keys[0], keys[0]]);
    for (const view of views) {
      assert.match(view, new RegExp(`${label} · ${session.estimatedMinutes} min</button>`));
      assert.match(view, new RegExp(`<dd>${session.estimatedMinutes} min</dd>`));
      assert.match(view, new RegExp(`<dd>${goal}</dd>`));
    }
    for (const [view, prefix] of [[views[0], 'today'], [views[1], 'train']]) {
      assert.match(view, new RegExp(`<details class="workout-panel" data-workout-panel="${prefix}-time">`));
      assert.match(view, new RegExp(`<details class="workout-panel" data-workout-panel="${prefix}-reasons">`));
      assert.ok(view.indexOf(label) < view.indexOf(`data-workout-panel="${prefix}-time"`));
    }
    assert.equal(JSON.stringify(a.state), before);
  }
});

test('A future planned workout stays a preview and a reported symptom prevents starting', async () => {
  const a = setup('en');
  const future = plan(a, 'run-quality', '2099-01-01');
  a.configure({ id: future.id });
  assert.match(a.todayView(), /No workout scheduled today/);
  assert.doesNotMatch(a.todayView(), /data-action="start-(?:plan|selected)"/);
  assert.doesNotMatch(a.previewView(), /data-action="start-plan"/);
  assert.equal(a.trainSelection().plan, null);

  const p = plan(a, 'run-quality');
  a.configure({ id: p.id, coach: { day: a.today(), symptoms: 'none' } });
  a.state.recovery = [{ date: a.today(), pain: true }];
  const before = JSON.stringify(a.state);
  for (const view of [a.todayView(), a.trainView()]) {
    assert.match(view, /Pain or illness was reported/);
    assert.match(view, /data-action="start-(?:plan|selected)"[^>]*disabled/);
  }
  const choice = a.trainSelection();
  await a.startDisplayedWorkout(a.workoutSelectionKey(choice), () => choice);
  assert.match(a.events.at(-1), /Pain or illness was reported/);
  assert.equal(JSON.stringify(a.state), before);
});

for (const [language, messages] of [
  ['fi', { symptom: 'Tämän päivän Coach-check-inissä ilmoitettiin oireesta.', urgent: 'Hakeudu kiireelliseen arvioon ennen harjoittelua.' }],
  ['en', { symptom: 'Today’s Coach check-in flagged a symptom.', urgent: 'Seek urgent assessment before training.' }]
]) {
  for (const symptom of ['pain', 'illness', 'unclear', 'urgent']) {
    test(`${language}: Coach ${symptom} blocks Today, Train and Preview despite an earlier symptom-free recovery`, async () => {
      const a = setup(language);
      const reportedAt = new Date(2026, 10, 27, 7);
      a.setTime(reportedAt);
      const p = plan(a, 'run-quality');
      a.configure({ id: p.id });
      a.state.recovery = [{ date: a.today(), energy: 4, legs: 1, pain: false }];
      a.state.activities = [{ id: 'synthetic-history' }];
      const before = JSON.stringify(a.state);
      const selected = a.workoutSelectionKey(a.plannedWorkoutDecision(p));
      const message = symptom === 'urgent' ? messages.urgent : messages.symptom;

      for (const [at, checkIn] of [
        [reportedAt, { symptoms: symptom }],
        [new Date(2026, 10, 27, 20, 30), { symptoms: 'none', lastSymptom: { value: symptom, observedAt: reportedAt.toISOString() } }]
      ]) {
        a.setTime(at);
        a.configure({ coach: { ...checkIn, day: a.today(), observedAt: at.toISOString() } });
        for (const view of [a.todayView(), a.trainView(), a.previewView()]) {
          assert.ok(view.includes(message));
          assert.match(view, /data-action="start-(?:plan|selected)"[^>]*disabled aria-describedby="workout-start-warning"/);
        }
        for (const choice of [a.plannedWorkoutDecision(p), a.trainSelection()]) {
          assert.equal(a.workoutSelectionKey(choice), selected);
          await a.startDisplayedWorkout(selected, () => choice);
          assert.ok(a.events.at(-1).includes(message));
        }
        assert.equal(JSON.stringify(a.state), before);
      }
    });
  }
}

test('a Coach symptom also blocks a manual workout in Train', async () => {
  const a = setup('en');
  a.configure({ custom: true, coach: { day: a.today(), symptoms: 'illness' } });
  assert.match(a.trainView(), /data-action="start-selected"[^>]*disabled/);
  const choice = a.trainSelection();
  assert.equal(choice.plan, null);
  await a.startDisplayedWorkout(a.workoutSelectionKey(choice), () => choice);
  assert.equal(a.state.active, null);
  assert.match(a.events.at(-1), /flagged a symptom/);
});

test('a symptom-free Coach check-in keeps the current choice, but a stored urgent hold survives midnight', async () => {
  const a = setup('en');
  a.setTime(new Date(2026, 10, 28, 8));
  const p = plan(a, 'run-quality');
  a.state.recovery = [{ date: a.today(), energy: 3, legs: 3, pain: false }];
  a.configure({ id: p.id, coach: { day: a.today(), symptoms: 'none' } });
  const choice = a.trainSelection();
  const shown = a.workoutSelectionKey(choice);
  a.configure({ safety: { version: 1, revision: 'hold', hold: { day: '2026-11-27', symptom: 'urgent' } } });
  await a.startDisplayedWorkout(shown, () => choice);
  assert.match(a.events.at(-1), /previously recorded urgent symptom/);
  assert.equal(a.state.active, null);
  a.configure({ safety: { version: 1, revision: 'cleared', hold: null } });
  await a.startDisplayedWorkout(shown, () => choice);
  assert.equal(a.state.active, null, 'the previous workout confirmation is stale');
  await a.startDisplayedWorkout(a.workoutSelectionKey(choice), () => choice);
  assert.equal(a.state.active.planId, p.id);
  assert.deepEqual(a.state.active.session, choice.session);
});

test('A changed plan identity or lock invalidates an otherwise identical start', async () => {
  const a = setup();
  const p = plan(a, 'run-easy');
  const displayed = a.plannedWorkoutDecision(p);
  const expected = a.workoutSelectionKey(displayed);
  p.locked = true;
  const current = a.plannedWorkoutDecision(p);
  assert.deepEqual(current.session, displayed.session);
  await a.startDisplayedWorkout(expected, () => current);
  assert.equal(a.state.active, null);
  assert.match(a.events.at(-1), /vahvista aloitus uudelleen/);
});

test('A locked quality run keeps its planned intensity even with high leg load', async () => {
  const a = setup();
  const p = plan(a, 'run-quality', a.today(), true);
  a.state.recovery = [{ date: a.today(), energy: 3, legs: 3, pain: false }];
  const choice = a.trainSelection();
  assert.equal(choice.session.kind, 'run-quality');
  assert.equal(choice.assessment, null, 'the workout is available without the optional Coach module');
  await a.startDisplayedWorkout(a.workoutSelectionKey(choice), (day, safety) =>
    a.plannedWorkoutDecision(p, day, { safety }));
  assert.deepEqual(a.state.active.session, choice.session);
  assert.equal(p.status, 'planned');
  assert.equal(p.duration, 60);
});

test('Starting a custom workout preserves the planned workout and saves no plan reference', async () => {
  const a = setup();
  const p = plan(a, 'run-quality');
  a.configure({ custom: true });
  const choice = a.trainSelection();
  await a.startDisplayedWorkout(a.workoutSelectionKey(choice), day => a.trainSelection(day));
  assert.equal(a.state.active.planId, undefined);
  assert.deepEqual(a.state.active.session, choice.session);
  assert.equal(a.state.plan[0], p);
  assert.equal(p.status, 'planned');
});
