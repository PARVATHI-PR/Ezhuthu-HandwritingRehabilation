const configuredThreshold = Number(import.meta.env?.VITE_PROGRESS_THRESHOLD);
export const DEFAULT_PROGRESSION_THRESHOLD =
  Number.isFinite(configuredThreshold) && configuredThreshold >= 50 && configuredThreshold <= 70
    ? configuredThreshold
    : 55;

export const MAX_FAILS_BEFORE_STEP_DOWN = 2;

export function assessProgression(componentAssessment, threshold = DEFAULT_PROGRESSION_THRESHOLD) {
  const expectedComponents = componentAssessment?.supported
    ? componentAssessment.components.filter((item) => !item.unexpected)
    : [];
  const scores = expectedComponents
    .filter((item) => Number.isFinite(item.similarityPercent))
    .map((item) => item.similarityPercent);

  if (
    !componentAssessment?.supported ||
    componentAssessment.validAttempt === false ||
    !scores.length ||
    scores.length !== expectedComponents.length
  ) {
    return {
      available: false,
      scorePercent: null,
      threshold,
      eligible: false,
      passed: false,
      mastery: false,
      reason: 'A complete supported component assessment is required.',
    };
  }

  const scorePercent = Number.isFinite(componentAssessment.overallSimilarityPercent)
    ? componentAssessment.overallSimilarityPercent
    : Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);

  const mastery =
    !componentAssessment.extraStrokeCount &&
    expectedComponents.every((item) => item.status === 'good');

  const eligible = scorePercent >= threshold;

  return {
    available: true,
    scorePercent,
    threshold,
    eligible,
    passed: eligible,
    mastery,
    reason: eligible
      ? `Great work! ${scorePercent}% meets the ${threshold}% progression threshold—you can advance or try other practices.`
      : `Scored ${scorePercent}% (below the ${threshold}% threshold). Keep practicing or watch the guided animation.`,
  };
}
