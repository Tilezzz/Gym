'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const moduleLoad = import('../src/coach/exercise-substitution.mjs');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const lib = vm.runInNewContext(html.slice(html.indexOf('const __catalog ='), html.indexOf('const __engine ='))
  + '\n__catalog');
const now = Date.parse('2026-12-10T12:05:00Z');
const current = lib.byId('abs');
const set = { id: 'target', exerciseId: 'abs', done: false };
const draft = { id: 'private-active-id', date: '2026-12-10', startedAt: '2026-12-10T12:00:00Z', availableMinutes: 20,
  session: { exercises: [current, lib.byId('hack')] }, sets: [set, { id: 'unchanged', exerciseId: 'hack', done: true }] };

function options(overrides = {}) {
  return { draft: structuredClone(draft), current, compatible: lib.compatibleExercises, movementInfo: lib.movementInfo,
    input: { goal: 'strength', experience: 'intermediate', equipment: ['machine', 'bodyweight'] },
    recovery: 'normal', day: draft.date, timezone: 'Etc/UTC', now,
    previous: id => id === 'machine-crunch' ? { weight: 20, reps: 12, rir: 3 } : null,
    ...overrides };
}

test('exercise context contains minimized candidate-only history and uses the rest of the session budget', async () => {
  const { buildExerciseContext } = await moduleLoad;
  const inputs = options();
  const before = JSON.stringify(inputs.draft);
  const c = buildExerciseContext(inputs);
  assert.deepEqual(c.other, ['hack']);
  assert.deepEqual(c.history, [{ id: 'machine-crunch', kg: 20, reps: 12, rir: 3 }]);
  assert.equal(c.availableMinutes, 15, 'a completed other movement takes no more workout time');
  inputs.draft.sets[1].done = false;
  assert.equal(buildExerciseContext(inputs).availableMinutes, 14);
  assert.equal(JSON.stringify(draft), before);
  assert.ok(!JSON.stringify(c).includes(draft.id));
  assert.ok(!c.candidates.includes('hack'));
  assert.ok(!c.history.some(row => row.id === 'hack'));
});

test('completed target, insufficient time and a different local day produce no request', async () => {
  const { buildExerciseContext } = await moduleLoad;
  const inputs = options();
  inputs.draft.sets[0].done = true;
  assert.equal(buildExerciseContext(inputs), null);
  assert.equal(buildExerciseContext(options({ now: now + 20 * 60000 })), null);
  assert.equal(buildExerciseContext(options({ day: '2026-12-11' })), null);
  assert.equal(buildExerciseContext(options({ input: { ...inputs.input, equipment: ['barbell'] } })), null);
});

test('response validation binds the request, permitted IDs and grounded reasons', async () => {
  const { buildExerciseContext, validateExerciseOffer, exerciseBinding } = await moduleLoad;
  const context = buildExerciseContext(options());
  const id = 'request-1', choice = { id: 'machine-crunch', reasons: ['same-purpose', 'prior-practice'] };
  const proposal = { version: 1, requestId: id, alternatives: [choice] };
  const validate = body => validateExerciseOffer(body, id, context, lib.movementInfo);
  assert.deepEqual(validate(proposal), [choice]);
  assert.throws(() => validate({ ...proposal, requestId: 'previous-request' }));
  assert.throws(() => validate({ ...proposal, alternatives: [{ ...choice, id: 'hack' }] }));
  assert.throws(() => validate({ ...proposal, alternatives: [{ ...choice, id: 'bw-crunch' }] }));
  assert.throws(() => validate({ ...proposal, alternatives: [{ ...choice, kg: 99 }] }));
  assert.throws(() => validate({ ...proposal, alternatives: [choice, choice] }));
  assert.notEqual(exerciseBinding(draft, { revision: 'before' }, context, 'en', 'device'),
    exerciseBinding(draft, { revision: 'after' }, context, 'en', 'device'));
});
