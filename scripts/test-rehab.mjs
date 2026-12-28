import assert from 'node:assert/strict';
import { extractHandwritingFeatures } from '../core/handwriting.js';
import { assessStrokeComponents, STROKE_TEMPLATES } from '../core/stroke-assessment.js';
import { selectAdaptiveExercise } from '../core/adaptive.js';
import { assessProgression, DEFAULT_PROGRESSION_THRESHOLD } from '../core/progression.js';
import { getRelatedValidatedCharacter } from '../core/stroke-mapping.js';
import { drawTracingGuide } from '../src/core/trace-guide.js';

const toStrokes = (template, mutate = () => {}) => template.components.map((component, index) => {
  const source = mutate(component.points, component.id, index) || component.points;
  return source.map(([x, y], pointIndex) => ({ x: x * (template.aspectRatio || 1) * 500, y: y * 500, t: pointIndex * 40 }));
});
const goodAStrokes = toStrokes(STROKE_TEMPLATES.A);
const goodA = assessStrokeComponents(goodAStrokes, 'A');
assert.deepEqual(goodA.components.map((component) => component.status), ['good', 'good', 'good']);
assert.equal(goodA.overallSimilarityPercent, 100);
const translatedAndLargerA = assessStrokeComponents(goodAStrokes.map((stroke) => stroke.map((point) => ({ ...point,
  x: point.x * 2 + 140, y: point.y * 2 + 90 }))), 'A');
assert.equal(translatedAndLargerA.overallSimilarityPercent, goodA.overallSimilarityPercent);
const proportionVariantA = assessStrokeComponents(goodAStrokes.map((stroke) => stroke.map((point) => ({ ...point,
  x: point.x * .9 }))), 'A');
assert.ok(proportionVariantA.overallSimilarityPercent > 0 && proportionVariantA.overallSimilarityPercent < goodA.overallSimilarityPercent);
const wrongCharacter = assessStrokeComponents(toStrokes(STROKE_TEMPLATES.T), 'A');
assert.ok(wrongCharacter.overallSimilarityPercent < goodA.overallSimilarityPercent);
const partialA = assessStrokeComponents([goodAStrokes[0], goodAStrokes[2]], 'A');
assert.ok(partialA.overallSimilarityPercent > 0 && partialA.overallSimilarityPercent < goodA.overallSimilarityPercent);
assert.equal(partialA.components.find((item) => item.id === 'right-diagonal').missing, true);
const circle = Array.from({ length: 24 }, (_, index) => ({ x: 260 + Math.cos(index / 24 * Math.PI * 2) * 70,
  y: 260 + Math.sin(index / 24 * Math.PI * 2) * 70, t: index * 30 }));
const AWithExtraLoop = assessStrokeComponents([goodAStrokes[0], circle, goodAStrokes[1], goodAStrokes[2]], 'A');
assert.equal(AWithExtraLoop.extraStrokeCount, 1);
assert.ok(AWithExtraLoop.components.filter((item) => item.id !== 'extra-1').every((item) => item.status === 'good'));
assert.ok(AWithExtraLoop.overallSimilarityPercent < goodA.overallSimilarityPercent);
const emptyAssessment = assessStrokeComponents([], 'A');
assert.equal(emptyAssessment.validAttempt, false);
assert.equal(emptyAssessment.progression.eligible, false);
assert.equal(assessStrokeComponents(goodAStrokes, 'B').supported, false);
const poorRightA = assessStrokeComponents(toStrokes(STROKE_TEMPLATES.A, (points, id) => id === 'right-diagonal' ? [[.5,.95],[.88,.95]] : points), 'A');
assert.equal(poorRightA.components.find((component) => component.id === 'right-diagonal').status, 'needs_improvement');
assert.equal(poorRightA.components.find((component) => component.id === 'left-diagonal').status, 'good');
assert.equal(poorRightA.components.find((component) => component.id === 'horizontal-line').status, 'good');

const corrective = selectAdaptiveExercise({ sufficient: true, componentAssessment: poorRightA }, [], 'English', {
  currentTarget: 'A', sequenceHistory: [{ target: 'A', language: 'English' }],
});
assert.equal(corrective.category, 'Isolated stroke practice');
assert.equal(corrective.target, 'stroke:right-diagonal');
assert.match(corrective.reason, /Right diagonal needs work/);

const poorStroke = assessStrokeComponents([[[500,0],[250,250],[0,500]].map(([x,y], index) => ({x,y,t:index*70}))], 'stroke:right-diagonal');
const repeat = selectAdaptiveExercise({ sufficient: true, componentAssessment: poorStroke }, [], 'English', {
  currentTarget: 'stroke:right-diagonal', sequenceHistory: [{ target: 'stroke:right-diagonal', language: 'English', source_target: 'A', source_language: 'English' }],
});
assert.equal(repeat.target, 'stroke:right-diagonal');
assert.equal(repeat.adaptation, 'reduce_for_component_weakness');

const horizontalWeak = assessStrokeComponents(toStrokes(STROKE_TEMPLATES.A, (points, id) => id === 'horizontal-line' ? [[.3,.95],[.7,.95]] : points), 'A');
const horizontalStep = selectAdaptiveExercise({ sufficient: true, componentAssessment: horizontalWeak }, [], 'English', {
  currentTarget: 'A', sequenceHistory: [{ target: 'A', language: 'English' }],
});
assert.equal(horizontalStep.target, 'stroke:horizontal-line');
const horizontalGood = assessStrokeComponents(toStrokes(STROKE_TEMPLATES['stroke:horizontal-line']), 'stroke:horizontal-line');
const tamilTransfer = selectAdaptiveExercise({ sufficient: true, componentAssessment: horizontalGood }, [], 'English', {
  currentTarget: 'stroke:horizontal-line',
  sequenceHistory: [{ target: 'stroke:horizontal-line', language: 'English', source_target: 'T', source_language: 'English' }],
});
assert.equal(tamilTransfer.target, 'உ');
assert.equal(tamilTransfer.language, 'Tamil');
assert.match(tamilTransfer.reason, /documented movement/);

const tamilGood = assessStrokeComponents(toStrokes(STROKE_TEMPLATES['உ']), 'உ');
assert.ok(tamilGood.components.every((component) => component.status === 'good'));
assert.equal(tamilGood.overallSimilarityPercent, 100);
assert.ok(assessStrokeComponents(toStrokes(STROKE_TEMPLATES.T), 'உ').overallSimilarityPercent < tamilGood.overallSimilarityPercent);
const historicalPasses = ['Tamil','Tamil'].map(() => ({ target: 'உ', language: 'Tamil', difficulty: 2,
  metrics: { sufficient: true, componentAssessment: assessStrokeComponents(toStrokes(STROKE_TEMPLATES['உ']), 'உ') } }));
const progress = selectAdaptiveExercise({ sufficient: true, componentAssessment: goodA }, historicalPasses, 'English', {
  currentTarget: 'A', sequenceHistory: [{ target: 'A', language: 'English' }],
});
assert.equal(progress.adaptation, 'increase_after_repeated_component_success');
assert.equal(progress.difficulty, 3);

const timedStrokes = Array.from({ length: 20 }, (_, index) => ({ x: index * 4, y: Math.sin(index / 2) * 12, t: index * 60, pressure: .5 }));
const measured = extractHandwritingFeatures([timedStrokes, timedStrokes.map((point) => ({ ...point, x: point.x * .7 + 20 }))]);
assert.equal(measured.sufficient, true);
assert.ok(measured.speedPxPerSecond > 0);
assert.equal(measured.accuracy, null);
assert.equal(measured.accuracyStatus, 'unavailable_without_verified_reference_template');
assert.equal(getRelatedValidatedCharacter('horizontal-line', '\u0b89', 'Tamil').target, 'T');
assert.equal(getRelatedValidatedCharacter('horizontal-line', 'A', 'English').target, '\u0b89');
const tamilToEnglish = selectAdaptiveExercise({ componentAssessment: tamilGood }, [], 'Tamil', {
  currentTarget: '\u0b89', sequenceHistory: [{ target: '\u0b89', language: 'Tamil' }],
});
assert.equal(tamilToEnglish.target, 'T');
assert.equal(tamilToEnglish.language, 'English');
const englishToTamilAgain = selectAdaptiveExercise({ componentAssessment: assessStrokeComponents(toStrokes(STROKE_TEMPLATES.T), 'T') }, [], 'English', {
  currentTarget: 'T', sequenceHistory: [{ target: 'T', language: 'English' }],
});
assert.equal(englishToTamilAgain.target, '\u0b89');

const thresholdAssessment = { supported: true, components: [
  { id: 'one', status: 'moderate', similarityPercent: 65 },
  { id: 'two', status: 'needs_improvement', similarityPercent: 45 },
  { id: 'three', status: 'good', similarityPercent: 85 },
] };
assert.equal(DEFAULT_PROGRESSION_THRESHOLD, 55);
assert.equal(assessProgression(thresholdAssessment).scorePercent, 65);
assert.equal(assessProgression(thresholdAssessment).eligible, true);
assert.equal(assessProgression(thresholdAssessment).mastery, false);
assert.equal(assessProgression({ ...thresholdAssessment, overallSimilarityPercent: 54 }).eligible, false);
assert.equal(assessProgression({ ...thresholdAssessment, overallSimilarityPercent: 55 }).eligible, true);
assert.equal(assessProgression({ ...thresholdAssessment, overallSimilarityPercent: 65 }).eligible, true);
assert.equal(assessProgression(thresholdAssessment, 70).eligible, false);
assert.equal(assessProgression({ supported: false }).available, false);

const priorPrecision = [80, 80].map((score) => ({ target: 'A', metrics: { componentAssessment: {
  supported: true, components: [{ id: 'left-diagonal', similarityPercent: score }],
} } }));
const precision = assessStrokeComponents(goodAStrokes, 'A', priorPrecision).components[0];
assert.equal(precision.precisionAttemptCount, 3);
assert.equal(precision.precisionPercent, 91);

let guideCalls = 0, guideStrokeCount = 0;
const guideContext = new Proxy({}, { get: (_target, key) => key === 'save' || key === 'restore' ? () => {} :
  ['beginPath', 'fill', 'closePath', 'arc', 'moveTo', 'lineTo', 'fillText'].includes(key) ? () => { guideCalls += 1; } :
  key === 'stroke' ? () => { guideCalls += 1; guideStrokeCount += 1; } : undefined,
  set: () => true });
drawTracingGuide(guideContext, 900, 520, STROKE_TEMPLATES.A);
assert.ok(guideCalls > 0);
assert.equal(guideStrokeCount, STROKE_TEMPLATES.A.strokeCount);
console.log('Assessment/adaptation checks passed: per-component weak and good results, persistent correction, bilingual horizontal transfer, threshold eligibility vs mastery, three-attempt precision, tracing-guide render calls, and captured trajectory metrics.');
