import { medianOf } from './handwriting.js';
import { findObservedCharacterPairs } from './character-geometry.js';

const characters = {
  English: ['a', 'e', 'i', 'm', 'n', 'o', 'r', 's', 'u', 'v', 'w', 'z'],
  Tamil: ['அ', 'ஆ', 'இ', 'ஈ', 'உ', 'எ', 'ஏ', 'க', 'ம', 'ந', 'வ', 'ழ'],
};
const metricDescriptions = {
  reversalsPer100Px: 'direction reversals',
  withinStrokeSpeedCv: 'within-stroke speed variation',
  sizeVariationCv: 'stroke-size variation',
  spacingConsistencyCv: 'stroke-spacing variation',
};

function validHistory(history, metric) {
  return history.filter((attempt) => attempt.metrics?.sufficient && Number.isFinite(attempt.metrics[metric]));
}

function chooseSequence(history, preferredLanguage) {
  const latest = history[0];
  const language = latest?.language === 'English' ? 'Tamil' : latest?.language === 'Tamil' ? 'English'
    : preferredLanguage === 'Tamil' ? 'Tamil' : 'English';
  const observedPairs = findObservedCharacterPairs(history);
  const latestTarget = String(latest?.target || '').trim();
  const matchingPair = latest?.language === 'English'
    ? observedPairs.find((pair) => pair.english === latestTarget)
    : observedPairs.find((pair) => pair.tamil === latestTarget);
  const pairedTarget = language === 'English' ? matchingPair?.english : matchingPair?.tamil;
  const recent = history.filter((attempt) => attempt.language === language).slice(0, 3)
    .map((attempt) => String(attempt.target || '').trim());
  const target = pairedTarget && pairedTarget !== latestTarget ? pairedTarget
    : characters[language].find((character) => !recent.includes(character))
      || characters[language][history.length % characters[language].length];
  return { language, target, sequenceNumber: history.length + 1,
    observedPair: matchingPair ? { source: latestTarget, target: pairedTarget, distance: matchingPair.distance } : null };
}

export function selectAdaptiveExercise(currentFeatures, history = [], language = 'English', options = {}) {
  const sequenceHistory = options.sequenceHistory || history;
  const sequence = chooseSequence(sequenceHistory, language);
  const prior = history.filter((attempt) => attempt.metrics?.sufficient);
  if (!currentFeatures?.sufficient) return {
    category: 'Bilingual character practice', target: sequence.target, language: sequence.language,
    focus: 'baseline measurement', difficulty: 1, repetitions: 3, assistance: 'Full visual guide',
    reason: (currentFeatures?.qualityIssues || ['Write a short sample to establish a baseline.']).join(' '),
    assessmentRequired: true, adaptation: 'insufficient_data', metricUsed: null,
    sequenceNumber: sequence.sequenceNumber, observedPair: sequence.observedPair,
  };

  const metrics = ['reversalsPer100Px', 'withinStrokeSpeedCv', 'sizeVariationCv', 'spacingConsistencyCv'];
  const baselines = Object.fromEntries(metrics.map((metric) => [metric,
    medianOf(validHistory(prior, metric).slice(0, 5).map((attempt) => attempt.metrics[metric]))]));
  let metric = metrics.find((key) => baselines[key] !== null && Number.isFinite(currentFeatures[key])
    && currentFeatures[key] > baselines[key] * 1.2 + 0.02) || metrics.find((key) => baselines[key] !== null);
  let reason = metric
    ? `This sequence targets ${metricDescriptions[metric]} using ${sequence.language} character practice. Recent attempts guide the next step.`
    : 'This is a gentle starting exercise. More measured attempts are needed to identify a personal movement pattern.';

  let difficulty = 1, adaptation = 'baseline';
  const comparable = metric ? validHistory(prior, metric).slice(0, 3) : [];
  if (comparable.length >= 3) {
    const values = comparable.map((attempt) => attempt.metrics[metric]);
    const current = currentFeatures[metric];
    const previousDifficulty = comparable[0].difficulty || 1;
    if (current < values[0] && values[0] <= values[1] && values[1] <= values[2]) {
      difficulty = Math.min(5, previousDifficulty + 1);
      adaptation = 'increase_after_repeated_improvement';
      reason = `Measured ${metricDescriptions[metric]} improved across three consecutive comparisons, so this sequence advances one step.`;
    } else if (current > values[0] && values[0] >= values[1] && values[1] >= values[2]) {
      difficulty = Math.max(1, previousDifficulty - 1);
      adaptation = 'reduce_after_repeated_decline';
      reason = `Measured ${metricDescriptions[metric]} declined across repeated attempts, so this sequence steps back and keeps full guidance.`;
    } else {
      difficulty = previousDifficulty;
      adaptation = 'hold_after_mixed_performance';
      reason = `Performance is mixed, so difficulty stays at ${difficulty} while the next ${sequence.language} character reinforces ${metricDescriptions[metric]}.`;
    }
  }

  return {
    category: 'Bilingual character practice', target: sequence.target, language: sequence.language,
    focus: metric ? metricDescriptions[metric] : 'character practice', difficulty,
    repetitions: difficulty <= 2 ? 3 : 5, assistance: difficulty <= 2 ? 'Full visual guide' : 'Faded visual guide',
    reason, assessmentRequired: false, adaptation, metricUsed: metric,
    baseline: metric ? baselines[metric] : null, historyCount: prior.length,
    sequenceNumber: sequence.sequenceNumber, observedPair: sequence.observedPair,
  };
}
