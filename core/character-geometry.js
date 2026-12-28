import { normalizeStrokes } from './handwriting.js';

function resample(points, count = 16) {
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = lengths.at(-1);
  if (!total) return Array.from({ length: count }, () => ({ x: 0, y: 0 }));
  return Array.from({ length: count }, (_, index) => {
    const target = total * index / (count - 1);
    let right = lengths.findIndex((length) => length >= target);
    if (right < 1) right = 1;
    const left = right - 1, span = lengths[right] - lengths[left], ratio = span ? (target - lengths[left]) / span : 0;
    return { x: points[left].x + (points[right].x - points[left].x) * ratio,
      y: points[left].y + (points[right].y - points[left].y) * ratio };
  });
}

function fingerprint(rawStrokes) {
  const strokes = normalizeStrokes(rawStrokes).filter((stroke) => stroke.length > 1);
  if (!strokes.length) return null;
  const points = strokes.flat(), minX = Math.min(...points.map((point) => point.x)), maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y)), maxY = Math.max(...points.map((point) => point.y));
  const width = maxX - minX, height = maxY - minY;
  if (!width || !height) return null;
  return strokes.flatMap((stroke) => resample(stroke).flatMap((point) => [(point.x - minX) / width, (point.y - minY) / height]));
}

function distance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  return Math.sqrt(a.reduce((sum, value, index) => sum + (value - b[index]) ** 2, 0) / a.length);
}

/** Produces user-observed script pairs only after repeated captured geometry. */
export function findObservedCharacterPairs(attempts, maximumDistance = 0.16) {
  const groups = new Map();
  for (const attempt of attempts) {
    if (!attempt.metrics?.sufficient || !['English', 'Tamil'].includes(attempt.language) || [...String(attempt.target || '').trim()].length !== 1) continue;
    const shape = fingerprint(attempt.strokes);
    if (!shape) continue;
    const key = `${attempt.language}:${String(attempt.target).trim()}`;
    if (!groups.has(key)) groups.set(key, { language: attempt.language, target: String(attempt.target).trim(), shapes: [] });
    groups.get(key).shapes.push(shape);
  }
  const representatives = [...groups.values()].filter((group) => group.shapes.length >= 2)
    .map((group) => {
      const reference = group.shapes[0];
      if (group.shapes.some((shape) => distance(reference, shape) > maximumDistance)) return null;
      const shape = reference.map((_, index) => group.shapes.reduce((sum, current) => sum + current[index], 0) / group.shapes.length);
      return { ...group, shape };
    }).filter(Boolean);
  const candidates = [];
  for (const english of representatives.filter((group) => group.language === 'English')) {
    for (const tamil of representatives.filter((group) => group.language === 'Tamil')) {
      const pairDistance = distance(english.shape, tamil.shape);
      if (pairDistance <= maximumDistance) candidates.push({ english: english.target, tamil: tamil.target, distance: Number(pairDistance.toFixed(4)),
        englishAttempts: english.shapes.length, tamilAttempts: tamil.shapes.length, source: 'repeated_user_stroke_geometry' });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const usedEnglish = new Set(), usedTamil = new Set(), pairs = [];
  for (const candidate of candidates) if (!usedEnglish.has(candidate.english) && !usedTamil.has(candidate.tamil)) {
    usedEnglish.add(candidate.english); usedTamil.add(candidate.tamil); pairs.push(candidate);
  }
  return pairs;
}
