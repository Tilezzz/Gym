'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const catalog = vm.runInNewContext(html.slice(html.indexOf('const __catalog ='), html.indexOf('const __engine ='))
  + '\n__catalog');
const { EXERCISES, ADAPTIVE_EXERCISES, movementInfo, compatibleExercises, workoutEquipment } = catalog;
const ids = exercises => Array.from(exercises, x => x.id);
const alternatives = (id, venue, level = 'beginner', excluded = []) =>
  ids(compatibleExercises(id, { equipment: workoutEquipment[venue], level, excluded }));

test('all old IDs remain and every exercise has unique structured movement data', () => {
  const old = 'hack legpress squat rdl hamcurl hipthrust calves bench incline chestpress row latpull cable-row shoulderpress lateral rear biceps triceps abs kb-goblet kb-split kb-rdl kb-row kb-floor pushup kb-press kb-calves kb-core kb-swing'.split(' ');
  assert.deepEqual(ids(ADAPTIVE_EXERCISES), old);
  assert.deepEqual(ids(EXERCISES).slice(0, old.length), old);
  assert.equal(new Set(ids(EXERCISES)).size, EXERCISES.length);
  assert.ok(EXERCISES.length >= 60);
  for (const id of ids(EXERCISES)) {
    const move = movementInfo[id];
    assert.ok(move.name && move.pattern && move.muscles.length && move.equipment.length && move.level);
    assert.ok(Array.isArray(move.restrictions));
    for (const key of [move.pattern, ...move.muscles, ...move.equipment, move.level, ...move.restrictions]) {
      assert.equal(html.split("'move-" + key + "':").length, 3, 'missing a locale for ' + key);
    }
  }
});

test('cable crunch gets trunk flexion at the gym and at home, never squats or bracing', () => {
  assert.deepEqual(alternatives('abs', 'gym'), ['machine-crunch', 'bw-crunch', 'bw-reverse-crunch']);
  assert.deepEqual(alternatives('abs', 'home'), ['bw-crunch', 'bw-reverse-crunch']);
  assert.deepEqual(alternatives('abs', 'home', 'intermediate'), ['bw-crunch', 'bw-reverse-crunch', 'kb-crunch']);
  assert.deepEqual(alternatives('kb-core', 'home'), ['bw-oblique-crunch']);
  assert.deepEqual(alternatives('kb-core', 'home', 'intermediate'), ['bw-oblique-crunch', 'kb-side-bend']);
  assert.deepEqual(alternatives('bw-dead-bug', 'home', 'advanced'), []);
});

test('equipment, same primary target, direction, skill and already scheduled IDs are hard gates', () => {
  assert.deepEqual(alternatives('abs', 'home', 'beginner', ['bw-crunch', 'bw-reverse-crunch']), []);
  assert.ok(!alternatives('bench', 'gym', 'advanced').includes('close-grip-bench'));
  assert.ok(!alternatives('incline', 'gym', 'advanced').includes('db-bench'));
  assert.ok(!alternatives('latpull', 'gym').includes('chin-up'));
  assert.ok(alternatives('latpull', 'gym', 'advanced').includes('chin-up'));
  assert.ok(!alternatives('kb-swing', 'home', 'advanced').includes('kb-snatch'));
  assert.deepEqual(ids(compatibleExercises('abs', { equipment: ['cable'], level: 'advanced' })), []);
});

test('incline pressing offers three beginner gym alternatives and appropriate intermediate options', () => {
  assert.deepEqual(alternatives('incline', 'gym'), ['incline-neutral-db', 'incline-machine', 'incline-cable']);
  const intermediate = alternatives('incline', 'gym', 'intermediate');
  for (const id of ['incline-barbell', 'incline-cable-bench', 'decline-pushup']) assert.ok(intermediate.includes(id), id);
  for (const id of ['db-bench', 'landmine-press', 'chestpress']) assert.ok(!intermediate.includes(id), id);
  assert.deepEqual(ids(compatibleExercises('incline', { equipment: ['cable'], level: 'beginner' })), ['incline-cable']);
  assert.deepEqual(alternatives('incline', 'gym', 'beginner', ['incline-neutral-db','incline-machine']), ['incline-cable']);
  assert.deepEqual(alternatives('incline', 'home'), []);
});

test('expanded library maintains coverage, stable IDs and safe home equipment', () => {
  assert.equal(EXERCISES.length, 106);
  for (const [id, candidate, venue, level] of [
    ['rdl','cable-pull-through','gym','beginner'],
    ['shoulderpress','machine-shoulder-press','gym','beginner'],
    ['triceps','rope-pushdown','gym','beginner'],
    ['kb-split','bw-split-squat','home','beginner'],
    ['kb-rdl','kb-two-hand-rdl','home','beginner'],
    ['kb-press','kb-seated-press','home','intermediate'],
    ['kb-swing','kb-dead-stop-swing','home','intermediate'],
    ['kb-floor','kneeling-pushup','home','beginner'],
    ['kb-row','kb-two-hand-row','home','beginner']
  ]) assert.ok(alternatives(id, venue, level).includes(candidate), id + ': ' + candidate);
  for (const e of EXERCISES) {
    for (const id of alternatives(e.id, 'home', 'advanced')) {
      assert.ok(movementInfo[id].equipment.every(tool => workoutEquipment.home.includes(tool)));
    }
  }
});
