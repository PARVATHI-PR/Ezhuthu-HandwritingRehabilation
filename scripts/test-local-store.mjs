import assert from 'node:assert/strict';
import { localRehabApi } from '../src/core/local-rehab-store.js';

const cache = new Map();
globalThis.localStorage = {
  getItem: (key) => cache.get(key) ?? null,
  setItem: (key, value) => cache.set(key, value),
  removeItem: (key) => cache.delete(key),
};
const strokes = Array.from({ length: 24 }, (_, index) => ({ x: index * 3, y: Math.sin(index / 2) * 15,
  t: index * 50, pressure: 0 }));
const initial = await localRehabApi('/dashboard');
assert.equal(initial.user.id, 'local-practice-user');
assert.equal(initial.storage, 'local');
const sample = await localRehabApi('/samples', { method: 'POST', body: JSON.stringify({ language: 'English', prompt: 'local test', strokes: [strokes] }) });
assert.ok(sample.metrics.speedPxPerSecond > 0);
assert.equal(sample.metrics.accuracy, null);
const refreshed = await localRehabApi('/dashboard');
assert.equal(refreshed.samples[0].id, sample.id);
const session = await localRehabApi('/sessions', { method: 'POST', body: JSON.stringify({ language: 'English', category: refreshed.exercise.category,
  submissionId: '33333333-3333-4333-8333-333333333333', difficulty: refreshed.exercise.difficulty, target: refreshed.exercise.target, repetitions: refreshed.exercise.repetitions,
  strokes: [strokes], reason: refreshed.exercise.reason }) });
const duplicate = await localRehabApi('/sessions', { method: 'POST', body: JSON.stringify({ language: 'English', category: refreshed.exercise.category,
  submissionId: '33333333-3333-4333-8333-333333333333', difficulty: refreshed.exercise.difficulty, target: refreshed.exercise.target, repetitions: refreshed.exercise.repetitions,
  strokes: [strokes], reason: refreshed.exercise.reason }) });
assert.equal(duplicate.id, session.id);
const afterPractice = await localRehabApi('/dashboard');
assert.equal(afterPractice.sessions[0].id, session.id);
assert.ok(['reversalsPer100Px', 'withinStrokeSpeedCv', 'sizeVariationCv', 'spacingConsistencyCv'].includes(afterPractice.exercise.metricUsed));
const consecutive = [];
for (let index = 0; index < 5; index += 1) {
  const dashboard = await localRehabApi('/dashboard');
  consecutive.push(dashboard.exercise);
  await localRehabApi('/sessions', { method: 'POST', body: JSON.stringify({ language: dashboard.exercise.language,
    category: dashboard.exercise.category, difficulty: dashboard.exercise.difficulty, target: dashboard.exercise.target,
    repetitions: dashboard.exercise.repetitions, strokes: [strokes], reason: dashboard.exercise.reason }) });
}
assert.deepEqual(consecutive.map((exercise) => exercise.sequenceNumber), [2, 3, 4, 5, 6]);
assert.ok(consecutive.every((exercise, index) => index === 0 || exercise.language !== consecutive[index - 1].language));
assert.equal(new Set(consecutive.slice(0, 4).map((exercise) => `${exercise.language}:${exercise.target}`)).size, 4);
console.log('Local storage checks passed for stable user, refresh persistence, six consecutive sheets, bilingual sequencing, and next recommendations.');
