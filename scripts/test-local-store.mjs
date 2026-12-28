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
  difficulty: refreshed.exercise.difficulty, target: refreshed.exercise.target, repetitions: refreshed.exercise.repetitions,
  strokes: [strokes], reason: refreshed.exercise.reason }) });
const afterPractice = await localRehabApi('/dashboard');
assert.equal(afterPractice.sessions[0].id, session.id);
assert.ok(['reversalsPer100Px', 'withinStrokeSpeedCv', 'sizeVariationCv', 'spacingConsistencyCv'].includes(afterPractice.exercise.metricUsed));
console.log('Local storage checks passed for stable user, saved samples, refresh persistence, session capture, and next recommendation.');
