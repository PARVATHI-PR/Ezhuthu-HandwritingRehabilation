import { normalizeStrokes } from './handwriting.js';
import { STROKE_TEMPLATES } from './stroke-mapping.js';
import { assessProgression } from './progression.js';
export { STROKE_TEMPLATES } from './stroke-mapping.js';

const sample = (points, count = 24) => Array.from({ length: count }, (_, index) => {
  const position = index / (count - 1) * (points.length - 1);
  const left = Math.floor(position), right = Math.min(points.length - 1, left + 1), ratio = position - left;
  return { x: points[left].x + (points[right].x - points[left].x) * ratio,
    y: points[left].y + (points[right].y - points[left].y) * ratio };
});
const pathLength = (points) => points.slice(1).reduce((sum, point, index) =>
  sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
const classify = (score) => score >= 82 ? 'good' : score >= 55 ? 'moderate' : 'needs_improvement';
const strokeEfficiency = (stroke) => {
  const length = pathLength(stroke), chord = Math.hypot(stroke.at(-1).x - stroke[0].x, stroke.at(-1).y - stroke[0].y);
  return length ? chord / length : 0;
};

function compareStroke(actual, expected, aspectDeviation) {
  const expectedPoints = expected.points.map(([x, y]) => ({ x, y }));
  const actualPoints = sample(actual);
  const expectedSamples = sample(expectedPoints);
  const pathDeviation = Math.sqrt(actualPoints.reduce((sum, point, index) =>
    sum + (point.x - expectedSamples[index].x) ** 2 + (point.y - expectedSamples[index].y) ** 2, 0) / actualPoints.length);
  const startDeviation = Math.hypot(actual[0].x - expectedPoints[0].x, actual[0].y - expectedPoints[0].y);
  const endDeviation = Math.hypot(actual.at(-1).x - expectedPoints.at(-1).x, actual.at(-1).y - expectedPoints.at(-1).y);
  const endpointDeviation = (startDeviation + endDeviation) / 2;
  const expectedLength = pathLength(expectedPoints), actualLength = pathLength(actual);
  const lengthDeviation = Math.abs(actualLength - expectedLength) / Math.max(expectedLength, .01);
  const aspectPenalty = Math.min(1.5, aspectDeviation);
  // Exponential falloff preserves graded partial credit for imperfect paths.
  const rawScore = 100 * Math.exp(-3.2 * pathDeviation - 1.7 * endpointDeviation - .24 * lengthDeviation - .42 * aspectPenalty);
  const similarityPercent = Math.max(0, Math.min(100, Math.round(rawScore)));
  return { similarityPercent, pathDeviation, endpointDeviation, lengthDeviation };
}

function alignStrokes(expected, actual) {
  const n = expected.length, m = actual.length;
  const table = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
  const steps = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null));
  table[0][0] = 0;
  const update = (i, j, cost, step) => {
    if (table[i][j] + cost < table[step.i][step.j]) {
      table[step.i][step.j] = table[i][j] + cost;
      steps[step.i][step.j] = { previous: [i, j], kind: step.kind, expectedIndex: i, actualIndex: j };
    }
  };
  for (let i = 0; i <= n; i += 1) for (let j = 0; j <= m; j += 1) {
    if (!Number.isFinite(table[i][j])) continue;
    if (i < n && j < m) update(i, j, 100 - actual[j].scores[i], { i: i + 1, j: j + 1, kind: 'match' });
    if (i < n) update(i, j, 66, { i: i + 1, j, kind: 'missing' });
    if (j < m) update(i, j, 38, { i: i, j: j + 1, kind: 'extra' });
  }
  const matches = Array(n).fill(null), extras = [];
  let i = n, j = m;
  while (i || j) {
    const step = steps[i][j];
    if (!step) break;
    if (step.kind === 'match') matches[step.expectedIndex] = step.actualIndex;
    if (step.kind === 'extra') extras.push(step.actualIndex);
    [i, j] = step.previous;
  }
  return { matches, extras: extras.reverse() };
}

export function assessStrokeComponents(rawStrokes, target, history = []) {
  const template = STROKE_TEMPLATES[target];
  if (!template || template.validationStatus !== 'reference-described' && template.source !== 'app-isolated-component') {
    return { supported: false, validAttempt: false, reason: 'Validated reference data is unavailable for this character.' };
  }
  const strokes = normalizeStrokes(rawStrokes).filter((stroke) => stroke.length > 1);
  if (!strokes.length) {
    const result = { supported: true, validAttempt: false, target,
      components: template.components.map((item) => ({ ...item, status: 'unavailable', similarityPercent: null,
        reason: 'No handwriting stroke was captured.' })), weakComponents: template.components.map((item) => item.id),
      overallSimilarityPercent: null, reason: 'Empty canvas: no valid attempt was submitted.' };
    return { ...result, progression: assessProgression({ ...result, supported: false }) };
  }

  const strokeBounds = strokes.map((stroke, index) => ({ index, minX: Math.min(...stroke.map((p) => p.x)),
    maxX: Math.max(...stroke.map((p) => p.x)), minY: Math.min(...stroke.map((p) => p.y)),
    maxY: Math.max(...stroke.map((p) => p.y)), efficiency: strokeEfficiency(stroke) }));
  const templateIsStraightOnly = template.components.every((item) =>
    strokeEfficiency(item.points.map(([x, y]) => ({ x, y }))) >= .6
  );
  // For straight-stroke references, circular/looping paths are excluded from
  // glyph registration so an extra loop cannot distort all otherwise-correct components.
  const referenceLike = templateIsStraightOnly
    ? strokeBounds.filter((bounds) => bounds.efficiency >= .48)
    : strokeBounds;
  const registration = referenceLike.length ? referenceLike : strokeBounds;
  const minX = Math.min(...registration.map((bounds) => bounds.minX));
  const maxX = Math.max(...registration.map((bounds) => bounds.maxX));
  const minY = Math.min(...registration.map((bounds) => bounds.minY));
  const maxY = Math.max(...registration.map((bounds) => bounds.maxY));
  const width = Math.max(maxX - minX, 1), height = Math.max(maxY - minY, 1);
  const actualAspect = width / height;
  const aspectDeviation = template.source === 'app-isolated-component' || !template.aspectRatio
    ? 0 : Math.abs(actualAspect - template.aspectRatio) / template.aspectRatio;
  const normalized = strokes.map((stroke) => sample(stroke).map((point) => ({
    x: (point.x - minX) / width, y: (point.y - minY) / height,
  })));
  const pairScores = template.components.map((item) => normalized.map((stroke) =>
    compareStroke(stroke, item, aspectDeviation)));
  const alignInput = normalized.map((_stroke, index) => ({ scores: pairScores.map((scores) => scores[index].similarityPercent) }));
  const alignment = alignStrokes(template.components, alignInput);
  const components = template.components.map((item, expectedIndex) => {
    const actualIndex = alignment.matches[expectedIndex];
    if (actualIndex === null) return { ...item, status: 'needs_improvement', similarityPercent: 0,
      missing: true, reason: `Missing ${item.label.toLowerCase()} stroke.` };
    const measured = pairScores[expectedIndex][actualIndex];
    const previous = history.filter((attempt) => attempt.target === target &&
      (attempt.metrics?.componentAssessment?.supported || attempt.componentAssessment?.supported))
      .map((attempt) => (attempt.metrics?.componentAssessment || attempt.componentAssessment).components?.find((old) => old.id === item.id)?.similarityPercent)
      .filter(Number.isFinite).slice(0, 2);
    const attempts = [...previous, measured.similarityPercent];
    const mean = attempts.reduce((sum, value) => sum + value, 0) / attempts.length;
    const variance = attempts.length >= 3 ? attempts.reduce((sum, value) => sum + (value - mean) ** 2, 0) / attempts.length : null;
    const status = classify(measured.similarityPercent);
    return { ...item, status, similarityPercent: measured.similarityPercent, actualStrokeIndex: actualIndex,
      pathDeviation: Number(measured.pathDeviation.toFixed(3)), endpointDeviation: Number(measured.endpointDeviation.toFixed(3)),
      lengthDeviation: Number(measured.lengthDeviation.toFixed(3)), aspectDeviation: Number(aspectDeviation.toFixed(3)),
      precisionPercent: variance === null ? null : Math.max(0, Math.round(100 - Math.sqrt(variance))),
      precisionAttemptCount: attempts.length,
      reason: status === 'good' ? 'This movement is close to its reference.' : status === 'moderate' ?
        'This movement is partly close to its reference.' : 'This movement differs in shape, direction, position, or length.' };
  });
  const extras = alignment.extras.map((actualIndex, index) => ({ id: `extra-${actualIndex}`, label: `Extra stroke ${index + 1}`,
    status: 'unexpected', unexpected: true, actualStrokeIndex: actualIndex, similarityPercent: 0,
    reason: strokeBounds[actualIndex].efficiency < .48 ? 'Unexpected curved or looping movement.' : 'Unexpected additional movement.' }));
  const weights = template.components.map((item) => item.weight || 1);
  const numerator = components.reduce((sum, item, index) => sum + (item.similarityPercent || 0) * weights[index], 0);
  const denominator = weights.reduce((sum, weight) => sum + weight, 0) + extras.length * .75;
  const overallSimilarityPercent = Math.max(0, Math.min(100, Math.round(numerator / denominator)));
  const result = { supported: true, validAttempt: true, target, source: template.source,
    mappingId: template.id, validationStatus: template.validationStatus, components: [...components, ...extras],
    overallSimilarityPercent, progressionScorePercent: overallSimilarityPercent, extraStrokeCount: extras.length,
    weakComponents: [...components.filter((item) => item.status !== 'good').map((item) => item.id), ...extras.map((item) => item.id)],
    summary: `${overallSimilarityPercent}% reference similarity. ${components.filter((item) => item.status === 'good').length} component(s) close to reference; ${components.filter((item) => item.status !== 'good').length} need practice; ${extras.length} extra movement(s).` };
  return { ...result, progression: assessProgression({ ...result, components: components.map((item) => ({ ...item, similarityPercent: item.similarityPercent })) }) };
}
