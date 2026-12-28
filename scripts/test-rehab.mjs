import assert from 'node:assert/strict';
import { extractHandwritingFeatures } from '../core/handwriting.js';
import { assessStrokeComponents, STROKE_TEMPLATES } from '../core/stroke-assessment.js';
import { selectAdaptiveExercise } from '../core/adaptive.js';
import { assessProgression, DEFAULT_PROGRESSION_THRESHOLD } from '../core/progression.js';
import { getRelatedValidatedCharacter } from '../core/stroke-mapping.js';
import { drawGuidedAnimationFrame, drawTracingGuide } from '../src/core/trace-guide.js';

const toStrokes = (template, mutate = () => {}) =>
  template.components.map((component, index) => {
    const source = mutate(component.points, component.id, index) || component.points;
    return source.map(([x, y], pointIndex) => ({
      x: x * (template.aspectRatio || 1) * 500,
      y: y * 500,
      t: pointIndex * 40,
    }));
  });

// 1. Threshold is 55% (never requires 100%)
assert.equal(DEFAULT_PROGRESSION_THRESHOLD, 55);
const thresholdAssessment = {
  supported: true,
  components: [
    { id: 'one', status: 'moderate', similarityPercent: 60 },
    { id: 'two', status: 'needs_improvement', similarityPercent: 50 },
  ],
};
assert.equal(assessProgression({ ...thresholdAssessment, overallSimilarityPercent: 54 }).eligible, false);
assert.equal(assessProgression({ ...thresholdAssessment, overallSimilarityPercent: 55 }).eligible, true);
assert.equal(assessProgression({ ...thresholdAssessment, overallSimilarityPercent: 60 }).eligible, true);

// 2. Accuracy >= 55% on alphabet unlocks & advances WITHOUT requiring 100%
const passingAt60 = {
  supported: true,
  validAttempt: true,
  target: 'A',
  overallSimilarityPercent: 60,
  extraStrokeCount: 0,
  components: [
    { id: 'left-diagonal', label: 'Left diagonal', status: 'moderate', similarityPercent: 62 },
    { id: 'right-diagonal', label: 'Right diagonal', status: 'moderate', similarityPercent: 58 },
    { id: 'horizontal-line', label: 'Horizontal connecting line', status: 'moderate', similarityPercent: 60 },
  ],
};
const afterPass60 = selectAdaptiveExercise(
  { sufficient: true, componentAssessment: passingAt60 },
  [],
  'English',
  {
    currentTarget: 'A',
    sequenceHistory: [
      { target: 'A', language: 'English', metrics: { componentAssessment: passingAt60 } },
    ],
  }
);
assert.equal(afterPass60.progressionThreshold, 55);
assert.equal(afterPass60.progressionEligible, true);
assert.equal(afterPass60.stage, 'alphabets');
assert.notEqual(afterPass60.target, 'A', 'Passing at 60% (>= 55%) must advance to the next alphabet');
assert.ok(
  afterPass60.unlockedPractices.some((p) => p.target === 'T' && p.unlocked),
  'Other practices must unlock once 55% accuracy is reached'
);

// 3. Initial attempt starts with an alphabet (literal)
const initial = selectAdaptiveExercise({}, [], 'English');
assert.equal(initial.stage, 'alphabet_probe');
assert.equal(initial.target, 'A');

// 4. Multiple failed attempts (< 55%) on alphabet -> Simple Strokes -> pass >= 55% -> Complex Strokes -> pass >= 55% -> Alphabets
const badAttemptA = assessStrokeComponents(
  [[[50, 50], [200, 50]].map(([x, y], i) => ({ x, y, t: i * 40 }))],
  'A'
);
assert.ok(badAttemptA.overallSimilarityPercent < 55);

// 1st failure: retry alphabet once
const fail1 = selectAdaptiveExercise(
  { sufficient: true, componentAssessment: badAttemptA },
  [],
  'English',
  {
    currentTarget: 'A',
    sequenceHistory: [{ target: 'A', language: 'English', metrics: { componentAssessment: badAttemptA } }],
  }
);
assert.equal(fail1.target, 'A');
assert.equal(fail1.stage, 'alphabet_probe');
assert.equal(fail1.shouldReplayGuide, false);

// 2nd failure: step down to simple strokes + replay guiding animation
const fail2 = selectAdaptiveExercise(
  { sufficient: true, componentAssessment: badAttemptA },
  [],
  'English',
  {
    currentTarget: 'A',
    sequenceHistory: [
      { target: 'A', language: 'English', metrics: { componentAssessment: badAttemptA } },
      { target: 'A', language: 'English', metrics: { componentAssessment: badAttemptA } },
    ],
  }
);
assert.equal(fail2.stage, 'simple_strokes');
assert.ok(fail2.target.startsWith('stroke:'));
assert.equal(fail2.sourceTarget, 'A');
assert.equal(fail2.shouldReplayGuide, true);

// Pass simple stroke (>= 55%) -> advance to complex strokes
const passSimple = assessStrokeComponents(toStrokes(STROKE_TEMPLATES[fail2.target]), fail2.target);
assert.ok(passSimple.overallSimilarityPercent >= 55);
const toComplex = selectAdaptiveExercise(
  { sufficient: true, componentAssessment: passSimple },
  [],
  'English',
  {
    currentTarget: fail2.target,
    sequenceHistory: [
      {
        target: fail2.target,
        language: 'English',
        source_target: 'A',
        source_language: 'English',
        metrics: { componentAssessment: passSimple },
      },
    ],
  }
);
assert.equal(toComplex.stage, 'complex_strokes');
assert.ok(toComplex.target.startsWith('complex:'));

// Fail complex stroke twice (< 55%) -> stays on complex stroke & triggers guiding animation replay
const badComplex = assessStrokeComponents(
  [[[0, 0], [100, 100]].map(([x, y], i) => ({ x, y, t: i * 50 }))],
  'complex:square'
);
assert.ok(badComplex.overallSimilarityPercent < 55);
const complexFail2 = selectAdaptiveExercise(
  { sufficient: true, componentAssessment: badComplex },
  [],
  'English',
  {
    currentTarget: 'complex:square',
    sequenceHistory: [
      { target: 'complex:square', language: 'English', source_target: 'A', source_language: 'English', metrics: { componentAssessment: badComplex } },
      { target: 'complex:square', language: 'English', source_target: 'A', source_language: 'English', metrics: { componentAssessment: badComplex } },
    ],
  }
);
assert.equal(complexFail2.stage, 'complex_strokes');
assert.equal(complexFail2.shouldReplayGuide, true);

// Pass complex stroke (square >= 55%) -> returns to Alphabets!
const goodSquare = assessStrokeComponents(toStrokes(STROKE_TEMPLATES['complex:square']), 'complex:square');
assert.equal(goodSquare.overallSimilarityPercent, 100);
const backToAlphabet = selectAdaptiveExercise(
  { sufficient: true, componentAssessment: goodSquare },
  [],
  'English',
  {
    currentTarget: 'complex:square',
    sequenceHistory: [
      {
        target: 'complex:square',
        language: 'English',
        source_target: 'A',
        source_language: 'English',
        metrics: { componentAssessment: goodSquare },
      },
    ],
  }
);
assert.equal(backToAlphabet.stage, 'alphabets');
assert.equal(backToAlphabet.target, 'A');

// 5. Bilingual relation & trajectory features still verified
const timedStrokes = Array.from({ length: 20 }, (_, index) => ({
  x: index * 4,
  y: Math.sin(index / 2) * 12,
  t: index * 60,
  pressure: 0.5,
}));
const measured = extractHandwritingFeatures([
  timedStrokes,
  timedStrokes.map((point) => ({ ...point, x: point.x * 0.7 + 20 })),
]);
assert.equal(measured.sufficient, true);
assert.ok(measured.speedPxPerSecond > 0);
assert.equal(getRelatedValidatedCharacter('horizontal-line', '\u0b89', 'Tamil').target, 'T');

// 6. Guiding animation draws progressive frames cleanly (including square!)
let drawCalls = 0;
let strokeCalls = 0;
const mockCtx = new Proxy(
  {},
  {
    get: (_t, key) =>
      ['save', 'restore', 'setLineDash'].includes(key)
        ? () => {}
        : ['beginPath', 'fill', 'closePath', 'arc', 'moveTo', 'lineTo', 'fillText'].includes(key)
        ? () => {
            drawCalls += 1;
          }
        : key === 'stroke'
        ? () => {
            drawCalls += 1;
            strokeCalls += 1;
          }
        : undefined,
    set: () => true,
  }
);
drawTracingGuide(mockCtx, 900, 520, STROKE_TEMPLATES.A);
assert.ok(drawCalls > 0);
assert.equal(strokeCalls, STROKE_TEMPLATES.A.strokeCount);

drawCalls = 0;
strokeCalls = 0;
drawGuidedAnimationFrame(mockCtx, 900, 520, STROKE_TEMPLATES['complex:square'], 0.6);
assert.ok(drawCalls > 0);
assert.ok(strokeCalls > STROKE_TEMPLATES['complex:square'].strokeCount);

console.log(
  'ALL PRACTICE REHAB TESTS PASSED: 55% threshold, alphabet->simple->complex->alphabet progression, square guiding animation, and bilingual mapping.'
);
