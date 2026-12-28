const finite = Number.isFinite;

export function normalizeStrokes(strokes = []) {
  return (Array.isArray(strokes) ? strokes : []).map((stroke) =>
    (Array.isArray(stroke) ? stroke : []).filter((point) =>
      point && finite(point.x) && finite(point.y) && finite(point.t),
    ),
  ).filter((stroke) => stroke.length > 0);
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function coefficientOfVariation(values) {
  if (values.length < 3) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (Math.abs(mean) < 1e-9) return null;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance) / Math.abs(mean);
}

/**
 * Extracts only measurements supported by captured pointer trajectories.
 * Coordinates are CSS pixels; speed is therefore px/s and is not a physical
 * pen speed. Accuracy is intentionally unavailable without a verified stroke
 * template or handwriting recognizer.
 */
export function extractHandwritingFeatures(rawStrokes = [], options = {}) {
  const strokes = normalizeStrokes(rawStrokes);
  const points = strokes.flat();
  const segments = [];
  const turnAngles = [];
  const reversals = [];
  const segmentSpeeds = [];
  const pressures = [];
  let pathLengthPx = 0;
  let activeDurationMs = 0;
  let movingSegmentCount = 0;

  for (const stroke of strokes) {
    if (stroke.length > 1) {
      activeDurationMs += Math.max(0, stroke.at(-1).t - stroke[0].t);
    }
    for (let i = 0; i < stroke.length; i += 1) {
      const point = stroke[i];
      if (finite(point.pressure) && point.pressure > 0) pressures.push(point.pressure);
      if (i === 0) continue;
      const previous = stroke[i - 1];
      const dx = point.x - previous.x;
      const dy = point.y - previous.y;
      const distance = Math.hypot(dx, dy);
      const dt = point.t - previous.t;
      if (distance > 0.25) {
        pathLengthPx += distance;
        movingSegmentCount += 1;
      }
      if (distance > 0.25 && dt > 0) {
        const speed = distance / (dt / 1000);
        if (finite(speed) && speed < 10000) segmentSpeeds.push(speed);
      }
      segments.push({ dx, dy, distance, dt });
      if (i >= 2) {
        const before = stroke[i - 2];
        const ax = previous.x - before.x;
        const ay = previous.y - before.y;
        const bx = dx;
        const by = dy;
        const denom = Math.hypot(ax, ay) * Math.hypot(bx, by);
        if (denom > 0.25) {
          const cosine = Math.max(-1, Math.min(1, (ax * bx + ay * by) / denom));
          const angle = Math.acos(cosine) * 180 / Math.PI;
          turnAngles.push(angle);
          if (angle >= 120) reversals.push(angle);
        }
      }
    }
  }

  const firstTime = points.length ? Math.min(...points.map((point) => point.t)) : null;
  const lastTime = points.length ? Math.max(...points.map((point) => point.t)) : null;
  const elapsedDurationMs = firstTime === null ? null : Math.max(0, lastTime - firstTime);
  const pressureMean = pressures.length
    ? pressures.reduce((sum, value) => sum + value, 0) / pressures.length
    : null;
  const pressureCv = pressures.length >= 3 && pressureMean > 0
    ? coefficientOfVariation(pressures)
    : null;
  const speedCv = coefficientOfVariation(segmentSpeeds);
  const strokeLengths = strokes.map((stroke) => stroke.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - stroke[index].x, point.y - stroke[index].y), 0)).filter((value) => value > 0);
  const strokeLengthCv = coefficientOfVariation(strokeLengths);
  const strokeBounds = strokes.filter((stroke) => stroke.length > 1).map((stroke) => {
    const xs = stroke.map((point) => point.x), ys = stroke.map((point) => point.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2,
      size: Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
  });
  const sizeVariation = coefficientOfVariation(strokeBounds.map((bounds) => bounds.size).filter((value) => value > 0));
  const gaps = strokeBounds.slice(1).map((bounds, index) => Math.hypot(bounds.x - strokeBounds[index].x, bounds.y - strokeBounds[index].y));
  const p90Turn = turnAngles.length
    ? [...turnAngles].sort((a, b) => a - b)[Math.floor((turnAngles.length - 1) * 0.9)]
    : null;

  const minimumPoints = options.minimumPoints ?? 12;
  const minimumPathLengthPx = options.minimumPathLengthPx ?? 24;
  const minimumDurationMs = options.minimumDurationMs ?? 120;
  const qualityIssues = [];
  if (points.length < minimumPoints) qualityIssues.push(`Capture at least ${minimumPoints} pointer points (got ${points.length}).`);
  if (pathLengthPx < minimumPathLengthPx) qualityIssues.push(`Write a little farther across the canvas (at least ${minimumPathLengthPx} px of movement).`);
  if (activeDurationMs < minimumDurationMs) qualityIssues.push('Keep writing for at least 0.12 seconds so pace can be measured.');
  if (movingSegmentCount < 4) qualityIssues.push('More moving stroke segments are needed for trajectory measurements.');
  const sufficient = qualityIssues.length === 0;

  return {
    sufficient,
    qualityIssues,
    pointCount: points.length,
    strokeCount: strokes.length,
    movingSegmentCount,
    pathLengthPx: Number(pathLengthPx.toFixed(2)),
    activeDurationMs: Number(activeDurationMs.toFixed(1)),
    elapsedDurationMs: elapsedDurationMs === null ? null : Number(elapsedDurationMs.toFixed(1)),
    speedPxPerSecond: sufficient && activeDurationMs > 0
      ? Number((pathLengthPx / (activeDurationMs / 1000)).toFixed(2))
      : null,
    pointRatePerSecond: sufficient && activeDurationMs > 0
      ? Number((points.length / (activeDurationMs / 1000)).toFixed(2))
      : null,
    meanTurnDegrees: sufficient && turnAngles.length
      ? Number((turnAngles.reduce((sum, value) => sum + value, 0) / turnAngles.length).toFixed(2))
      : null,
    p90TurnDegrees: sufficient ? (p90Turn === null ? null : Number(p90Turn.toFixed(2))) : null,
    reversalsPer100Px: sufficient && pathLengthPx > 0
      ? Number((reversals.length / pathLengthPx * 100).toFixed(3))
      : null,
    withinStrokeSpeedCv: sufficient && speedCv !== null ? Number(speedCv.toFixed(3)) : null,
    strokeLengthConsistencyCv: sufficient && strokeLengthCv !== null ? Number(strokeLengthCv.toFixed(3)) : null,
    sizeVariationCv: sufficient && sizeVariation !== null ? Number(sizeVariation.toFixed(3)) : null,
    meanInterStrokeSpacingPx: sufficient && gaps.length ? Number((gaps.reduce((sum, value) => sum + value, 0) / gaps.length).toFixed(2)) : null,
    spacingConsistencyCv: sufficient ? coefficientOfVariation(gaps) : null,
    pressureAvailable: pressures.length > 0,
    pressureSampleCount: pressures.length,
    pressureMean: pressureMean === null ? null : Number(pressureMean.toFixed(3)),
    pressureCv: sufficient && pressureCv !== null ? Number(pressureCv.toFixed(3)) : null,
    accuracy: null,
    accuracyStatus: 'unavailable_without_verified_reference_template',
    measuredAt: new Date().toISOString(),
  };
}

export function compareFeatures(current, previous) {
  if (!current || !previous) return { available: false, reason: 'A previous adequate attempt is needed for comparison.' };
  if (!current.sufficient || !previous.sufficient) {
    return { available: false, reason: 'Both attempts need enough captured movement for a reliable comparison.' };
  }
  const compare = (key, lowerIsBetter = true) => {
    const now = current[key];
    const before = previous[key];
    if (!finite(now) || !finite(before)) return null;
    return { current: now, previous: before, change: Number((now - before).toFixed(3)), direction: lowerIsBetter ? (now < before ? 'improved' : now > before ? 'needs_attention' : 'unchanged') : (now > before ? 'improved' : now < before ? 'needs_attention' : 'unchanged') };
  };
  return {
    available: true,
    reversalsPer100Px: compare('reversalsPer100Px'),
    withinStrokeSpeedCv: compare('withinStrokeSpeedCv'),
    speedPxPerSecond: compare('speedPxPerSecond', false),
    pressureCv: compare('pressureCv'),
  };
}

export function medianOf(values) {
  return median(values.filter(finite));
}
