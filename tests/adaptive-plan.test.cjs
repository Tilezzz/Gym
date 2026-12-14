'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const coach = import('../src/coach/adaptive-plan.mjs');

const day = '2026-12-09';
const squat = { id: 'squat', name: 'Takakyykky', venue: 'gym', group: 'Etureidet' };
const row = { id: 'row', name: 'Rintatuettu soutu', venue: 'gym', group: 'Selkä' };
const swing = { id: 'kb-swing', name: 'Kahvakuulaheilautus', venue: 'home', ballistic: true };
const catalog = [squat, row, swing];
const state = {
    identity: 'private',
    plan: [{ id: 'interval', date: '2026-12-11', kind: 'run-quality', duration: 45, status: 'planned' }],
    activities: [{ day: 'ignored', date: '2026-12-08', sport: 'strength', notes: 'private', duration: 45, sessionRpe: 9,
        sets: [{ exerciseId: 'squat', weight: 80, reps: 6, rir: 2, done: true },
            { exerciseId: 'row', weight: 40, reps: 10, rir: 2, done: false }] }]
};
const input = {
    intent: 'Only two sessions available this week.', experience: 'intermediate',
    equipment: ['gym', 'running'],
    goals: [{ kind: 'strength', label: 'Stronger squat' }, { kind: 'running', label: 'Half marathon under 1:35' }],
    slots: [{ day: '2026-12-11', minutes: 40 }, { day: '2026-12-13', minutes: 35 }],
    recovery: { status: 'limited', legLoad: 'high' }
};
const proposal = () => ({
    sessions: [
        { slot: 0, title: 'Light squat exposure and rows', rationale: 'Keep squat practice with fewer sets after heavy legs.',
            kind: 'strength', minutes: 35, exercises: [
                { id: 'squat', sets: 2, reps: 5, restSeconds: 180, rir: 3, kg: 72.5 },
                { id: 'row', sets: 3, reps: 8, restSeconds: 120, rir: 3, kg: null }
            ], segments: [] },
        { slot: 1, title: 'Easy aerobic run', rationale: 'Keep aerobic work without stacking intensity.',
            kind: 'run-easy', minutes: 35, exercises: [],
            segments: [{ title: 'Warm-up', minutes: 8, effort: 'easy' },
                { title: 'Aerobic block', minutes: 22, effort: 'easy' }, { title: 'Cool-down', minutes: 5, effort: 'easy' }] }
    ], omitted: ['interval'], nextWeek: 'Review recovery before restoring the interval.',
    goalImpacts: ['Maintains squat practice.', 'Maintains aerobic frequency.']
});
const context = ({ buildAdaptiveContext }) => buildAdaptiveContext(state, input, catalog, day);

test('Two training windows generate a bounded, minimized snapshot and a v6-compatible proposed session', async () => {
    const api = await coach;
    const { validateAdaptivePlan, adaptSession } = api;
    const data = context(api);
    const before = JSON.stringify(state);
    assert.deepEqual(data.history[0].sets, [{ id: 'squat', kg: 80, reps: 6, rir: 2 }]);
    assert.deepEqual(data.catalog.map(exercise => exercise.id), ['squat', 'row']);
    assert.doesNotMatch(JSON.stringify(data), /private|identity|notes/);
    const valid = validateAdaptivePlan(proposal(), data);
    const draft = adaptSession(valid.sessions[0], catalog);
    assert.equal(draft.kind, 'gym-full-a');
    assert.deepEqual(draft.exercises.map(exercise => [exercise.id, exercise.sets, exercise.min, exercise.rest,
        exercise.targetRir, exercise.adaptiveKg]), [['squat', 2, 5, 180, 3, 72.5], ['row', 3, 8, 120, 3, null]]);
    assert.equal(JSON.stringify(state), before);
});

test('Window, unsupported movement, guessed load, hard work and locked-day violations reject the whole response', async () => {
    const api = await coach;
    const { validateAdaptivePlan } = api;
    const data = context(api);
    for (const [edit, reason] of [
        [p => { p.sessions[1].slot = 0; }, /slot/],
        [p => { p.sessions[0].minutes = 41; }, /session/],
        [p => { p.sessions[0].exercises[0].id = 'kb-swing'; }, /exercise/],
        [p => { p.sessions[0].exercises[0].kg = 81; }, /load/],
        [p => { p.sessions[0].exercises[1].kg = 10; }, /load/],
        [p => { p.sessions[1].segments[1].effort = 'hard'; }, /segments/]
    ]) {
        const crafted = proposal();
        edit(crafted);
        assert.throws(() => validateAdaptivePlan(crafted, data), reason);
    }
    const locked = { ...data, planned: [{ id: 'fixed', day: data.slots[0].day, locked: true }, ...data.planned] };
    const conflicting = proposal();
    conflicting.sessions.pop();
    assert.throws(() => validateAdaptivePlan(conflicting, locked), /locked-day/);
    const remaining = proposal();
    remaining.sessions.shift();
    assert.equal(validateAdaptivePlan(remaining, locked).sessions[0].slot, 1);
});

test('Event acknowledgement consumes exact revisions and keeps data received while the model was running', async () => {
    const { observeAdaptiveChanges, acknowledgeAdaptiveChanges } = await coach;
    const q1 = observeAdaptiveChanges(null, { workout: 'a', week: '2026-W50' });
    const q2 = observeAdaptiveChanges(q1, { workout: 'a' });
    assert.deepEqual(q2, q1);
    const q3 = observeAdaptiveChanges(q2, { workout: 'b' });
    assert.deepEqual(acknowledgeAdaptiveChanges(q3, q1.pending).pending, [{ kind: 'workout', revision: 'b' }]);
});

test('A requested two-workout limit covers the entire planning window and cannot drop a locked workout', async () => {
    const { buildAdaptiveContext, validateAdaptivePlan } = await coach;
    const limitInput = { ...input, limitWeek: true };
    const longRun = { ...state.plan[0], id: 'long', date: '2026-12-14', kind: 'run-long' };
    const current = { ...state, plan: [...state.plan, longRun] };
    const data = buildAdaptiveContext(current, limitInput, catalog, day);
    assert.equal(data.sessionLimit, 2);
    assert.throws(() => validateAdaptivePlan(proposal(), data), /session-limit/);
    assert.equal(validateAdaptivePlan({ ...proposal(), omitted: ['interval', 'long'] }, data).sessions.length, 2);
    assert.throws(() => buildAdaptiveContext({ ...current, plan: [...state.plan, { ...longRun, locked: true }] },
        limitInput, catalog, day), /limit-locked/);
    const locked = { ...longRun, date: input.slots[1].day, locked: true };
    const selected = buildAdaptiveContext({ ...state, plan: [...state.plan, locked] }, limitInput, catalog, day);
    assert.equal(validateAdaptivePlan({ ...proposal(), sessions: proposal().sessions.slice(0, 1) }, selected).sessions.length, 1);
    assert.throws(() => buildAdaptiveContext({ ...state, plan: Array.from({ length: 13 }, (_, index) =>
        ({ ...longRun, id: 'long-' + index })) }, limitInput, catalog, day), /limit-context/);
});

test('quick Coach starts from the next unlocked plan with explicit editable defaults', async () => {
    const { adaptiveDefaults, adaptiveSummary, adaptiveForm, adaptiveRequestStatus } = await import('../src/coach/adaptive-ui.mjs');
    const input = adaptiveDefaults({ profile: {strengthTarget: 2,runTarget: 3,maxMinutes: 60}, plan: [
        {date: day,status:'planned',locked:true,sport:'strength',duration:60},
        {date:'2026-12-11',status:'planned',sport:'run',duration:35}
    ] }, 'fi', day, '2026-12-15');
    assert.deepEqual(input.slots,[{day:'2026-12-11',minutes:35}]);
    assert.equal(input.goals[0].kind,'running');
    assert.equal(input.experience,'beginner');
    assert.equal(input.limitWeek,false);
    assert.match(adaptiveSummary(input,'fi'),/35 min/);
    const html = adaptiveForm({language:'fi',esc:String,input,start:day,end:'2026-12-15',available:true,busy:false});
    assert.match(html,/<details[^>]*id="adaptive-details"\s*>/);
    assert.match(html,/name="consent" required>/);
    assert.doesNotMatch(html,/name="consent"[^>]*checked/);
    assert.equal(adaptiveRequestStatus({status:502,code:'provider_failed'}, {aborted:false}),'providerUnavailable');
    assert.equal(adaptiveRequestStatus({status:403}, {aborted:false}),'serviceAccess');
});
