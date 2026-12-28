import assert from 'node:assert/strict';
import { localRehabApi } from '../src/core/local-rehab-store.js';
import { STROKE_TEMPLATES } from '../core/stroke-mapping.js';

const cache = new Map();
globalThis.localStorage = {
  getItem: (key) => cache.get(key) ?? null,
  setItem: (key, value) => cache.set(key, value),
  removeItem: (key) => cache.delete(key),
};

const toStrokes = (template) =>
  template.components.map((component) =>
    component.points.map(([x, y], i) => ({
      x: x * (template.aspectRatio || 1) * 400 + 50,
      y: y * 400 + 50,
      t: i * 40,
      pressure: 0,
    }))
  );

const weakStrokes = [
  Array.from({ length: 24 }, (_, index) => ({
    x: index * 3,
    y: Math.sin(index / 2) * 15,
    t: index * 50,
    pressure: 0,
  })),
];

// 1. Initial dashboard starts with an alphabet ('A')
const initial = await localRehabApi('/dashboard');
assert.equal(initial.user.id, 'local-practice-user');
assert.equal(initial.exercise.target, 'A');
assert.equal(initial.exercise.stage, 'alphabet_probe');
assert.equal(initial.exercise.progressionThreshold, 55);

// 2. Duplicate submission prevention & practice record saving
const s1 = await localRehabApi('/sessions', {
  method: 'POST',
  body: JSON.stringify({
    language: 'English',
    category: initial.exercise.category,
    stage: initial.exercise.stage,
    submissionId: '33333333-3333-4333-8333-333333333333',
    difficulty: initial.exercise.difficulty,
    target: 'A',
    repetitions: initial.exercise.repetitions,
    strokes: weakStrokes,
    reason: initial.exercise.reason,
  }),
});
const dup = await localRehabApi('/sessions', {
  method: 'POST',
  body: JSON.stringify({
    language: 'English',
    category: initial.exercise.category,
    stage: initial.exercise.stage,
    submissionId: '33333333-3333-4333-8333-333333333333',
    difficulty: initial.exercise.difficulty,
    target: 'A',
    repetitions: initial.exercise.repetitions,
    strokes: weakStrokes,
    reason: initial.exercise.reason,
  }),
});
assert.equal(dup.id, s1.id);
assert.equal(s1.passed, false);
assert.equal(s1.practiced_item.target, 'A');
assert.equal(s1.practiced_item.threshold, 55);

// 3. Second weak attempt on 'A' steps down to simple_strokes with guide replay
await localRehabApi('/sessions', {
  method: 'POST',
  body: JSON.stringify({
    language: 'English',
    category: initial.exercise.category,
    stage: 'alphabet_probe',
    difficulty: 1,
    target: 'A',
    repetitions: 3,
    strokes: weakStrokes,
    reason: 'Second attempt',
  }),
});
const afterTwoFails = await localRehabApi('/dashboard');
assert.equal(afterTwoFails.exercise.stage, 'simple_strokes');
assert.equal(afterTwoFails.exercise.shouldReplayGuide, true);
const simpleTarget = afterTwoFails.exercise.target;

// 4. Passing simple stroke (>= 55%) advances to complex_strokes
const simplePass = await localRehabApi('/sessions', {
  method: 'POST',
  body: JSON.stringify({
    language: 'English',
    category: afterTwoFails.exercise.category,
    stage: 'simple_strokes',
    difficulty: 1,
    target: simpleTarget,
    sourceTarget: 'A',
    sourceLanguage: 'English',
    repetitions: 3,
    strokes: toStrokes(STROKE_TEMPLATES[simpleTarget]),
    reason: 'Simple stroke pass',
  }),
});
assert.equal(simplePass.passed, true);
assert.ok(simplePass.accuracy >= 55);

const atComplex = await localRehabApi('/dashboard');
assert.equal(atComplex.exercise.stage, 'complex_strokes');
const complexTarget = atComplex.exercise.target;

// 5. Passing complex stroke (>= 55%) returns to alphabets ('A')
await localRehabApi('/sessions', {
  method: 'POST',
  body: JSON.stringify({
    language: 'English',
    category: atComplex.exercise.category,
    stage: 'complex_strokes',
    difficulty: 2,
    target: complexTarget,
    sourceTarget: 'A',
    sourceLanguage: 'English',
    repetitions: 3,
    strokes: toStrokes(STROKE_TEMPLATES[complexTarget]),
    reason: 'Complex stroke pass',
  }),
});
const backToAlphabets = await localRehabApi('/dashboard');
assert.equal(backToAlphabets.exercise.stage, 'alphabets');
assert.equal(backToAlphabets.exercise.target, 'A');

// 6. Verify practice records endpoint saved all 4 practiced entries
const records = await localRehabApi('/practice/records');
assert.equal(records.length, 4);
assert.deepEqual(
  records.map((r) => r.stage),
  ['complex_strokes', 'simple_strokes', 'alphabet_probe', 'alphabet_probe']
);
assert.ok(records.every((r) => r.practiced_item && r.practiced_item.target === r.target));

console.log(
  'ALL LOCAL STORE TESTS PASSED: full alphabet -> simple -> complex -> alphabet flow, 55% threshold, duplicate prevention, and practice record persistence.'
);
