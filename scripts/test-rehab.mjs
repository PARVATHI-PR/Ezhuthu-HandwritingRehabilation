import assert from 'node:assert/strict';
import { extractHandwritingFeatures } from '../core/handwriting.js';
import { selectAdaptiveExercise } from '../core/adaptive.js';
import { findObservedCharacterPairs } from '../core/character-geometry.js';

const feature = (reversals, rhythm = 0.4, size = 0.3, spacing = 0.3) => ({ sufficient: true,
  reversalsPer100Px: reversals, withinStrokeSpeedCv: rhythm, sizeVariationCv: size, spacingConsistencyCv: spacing });
const history = (values, difficulty = 3, metric = 'reversalsPer100Px') => values.map((value) => ({
  difficulty, metrics: { sufficient: true, [metric]: value },
}));

const baseline = selectAdaptiveExercise(feature(0.2), [], 'English');
assert.equal(baseline.adaptation, 'baseline');
assert.equal(baseline.difficulty, 1);

const poor = selectAdaptiveExercise(feature(1.1), history([0.2, 0.3, 0.4]), 'English');
assert.equal(poor.metricUsed, 'reversalsPer100Px');
assert.match(poor.reason, /direction reversals/);

const improved = selectAdaptiveExercise(feature(0.2), history([0.3, 0.4, 0.5]), 'English');
assert.equal(improved.adaptation, 'increase_after_repeated_improvement');
assert.equal(improved.difficulty, 4);

const declined = selectAdaptiveExercise(feature(0.9), history([0.4, 0.3, 0.2]), 'English');
assert.equal(declined.adaptation, 'reduce_after_repeated_decline');
assert.equal(declined.difficulty, 2);

const inconsistent = selectAdaptiveExercise(feature(0.45), history([0.4, 0.3, 0.5]), 'English');
assert.equal(inconsistent.adaptation, 'hold_after_mixed_performance');
assert.equal(inconsistent.difficulty, 3);

const sizeWeakness = selectAdaptiveExercise(feature(0.2, 0.4, 1.2), history([0.3, 0.35, 0.4], 2, 'sizeVariationCv'), 'Tamil');
assert.equal(sizeWeakness.metricUsed, 'sizeVariationCv');
assert.match(sizeWeakness.reason, /stroke-size variation/);
assert.equal(sizeWeakness.language, 'Tamil');

const points = Array.from({ length: 20 }, (_, index) => ({ x: index * 4, y: Math.sin(index / 2) * 12,
  t: index * 60, pressure: index % 3 ? 0.5 : 0.7 }));
const measured = extractHandwritingFeatures([points, points.map((point) => ({ ...point, x: point.x * 0.6 + 10, y: point.y * 0.7 + 35 })), points.map((point) => ({ ...point, x: point.x * 0.4 + 80, y: point.y * 0.4 + 55 }))]);
assert.equal(measured.sufficient, true);
assert.ok(measured.speedPxPerSecond > 0);
assert.ok(measured.sizeVariationCv !== null);
assert.ok(measured.meanInterStrokeSpacingPx > 0);
assert.equal(measured.pressureAvailable, true);
assert.equal(measured.accuracy, null);
assert.equal(measured.accuracyStatus, 'unavailable_without_verified_reference_template');

const attempt = (language, target, attemptStrokes) => ({ language, target, strokes: attemptStrokes, metrics: { sufficient: true } });
const translated = points.map((point) => ({ ...point, x: point.x * 1.8 + 80, y: point.y * 1.8 + 25 }));
assert.equal(findObservedCharacterPairs([attempt('English', 'a', [points]), attempt('English', 'a', [points]), attempt('Tamil', 'அ', [translated])]).length, 0);
const pair = findObservedCharacterPairs([attempt('English', 'a', [points]), attempt('English', 'a', [points]), attempt('Tamil', 'அ', [translated]), attempt('Tamil', 'அ', [translated])]);
assert.equal(pair.length, 1);
assert.equal(pair[0].english, 'a');
assert.equal(pair[0].tamil, 'அ');
const sequenceHistory = [attempt('English', 'a', [points]), attempt('English', 'a', [points]), attempt('Tamil', 'அ', [translated]), attempt('Tamil', 'அ', [translated]), attempt('English', 'a', [points])];
const next = selectAdaptiveExercise(feature(0.2), [], 'English', { sequenceHistory });
assert.equal(next.language, 'Tamil');
assert.equal(next.target, 'அ');
assert.ok(next.observedPair);
console.log('Rehabilitation checks passed for measured input, adaptive scenarios, and observed bilingual character geometry.');
