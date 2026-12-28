const configuredThreshold = Number(import.meta.env?.VITE_PROGRESS_THRESHOLD);
export const DEFAULT_PROGRESSION_THRESHOLD = Number.isFinite(configuredThreshold) && configuredThreshold >= 50 && configuredThreshold <= 70
  ? configuredThreshold : 55;

export function assessProgression(componentAssessment, threshold = DEFAULT_PROGRESSION_THRESHOLD) {
  const scores = componentAssessment?.supported
    ? componentAssessment.components.filter((item) => Number.isFinite(item.similarityPercent)).map((item) => item.similarityPercent)
    : [];
  if (!componentAssessment?.supported || componentAssessment.validAttempt === false ||
      !scores.length || scores.length !== componentAssessment.components.length) {
    return { available: false, scorePercent: null, threshold, eligible: false, mastery: false, reason: 'A complete supported component assessment is required.' };
  }
  const scorePercent = Number.isFinite(componentAssessment.overallSimilarityPercent)
    ? componentAssessment.overallSimilarityPercent
    : Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
  const mastery = !componentAssessment.extraStrokeCount && componentAssessment.components.every((item) => item.status === 'good');
  const eligible = scorePercent >= threshold;
  return { available: true, scorePercent, threshold, eligible, mastery,
    reason: eligible ? 'This valid assessment meets the progression threshold. Any weak components remain on the reinforcement list.' : 'This valid assessment is below the progression threshold, so corrective practice is recommended.' };
}
