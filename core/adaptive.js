import {
  ALPHABET_TARGETS,
  COMPLEX_STROKE_TARGETS,
  SIMPLE_STROKE_TARGETS,
  STROKE_TEMPLATES,
  getRelatedValidatedCharacter,
  getStageForTarget,
  mapWeakComponentToSimpleStroke,
} from './stroke-mapping.js';
import {
  assessProgression,
  DEFAULT_PROGRESSION_THRESHOLD,
  MAX_FAILS_BEFORE_STEP_DOWN,
} from './progression.js';

function weakestComponent(assessment) {
  if (!assessment?.supported) return null;
  return (
    [...assessment.components]
      .filter((item) => !item.unexpected && item.status !== 'good')
      .sort((a, b) => (a.similarityPercent ?? -1) - (b.similarityPercent ?? -1))[0] || null
  );
}

function getAttemptScore(attempt) {
  const ca = attempt?.metrics?.componentAssessment;
  if (Number.isFinite(ca?.overallSimilarityPercent)) return ca.overallSimilarityPercent;
  if (Number.isFinite(attempt?.accuracy)) return Number(attempt.accuracy);
  if (Number.isFinite(attempt?.score)) return Number(attempt.score);
  return null;
}

function countConsecutiveFailures(sequenceHistory, target, threshold) {
  let count = 0;
  for (const item of sequenceHistory) {
    if (item.target !== target) break;
    const score = getAttemptScore(item);
    if (score === null || score >= threshold) break;
    count += 1;
  }
  return count;
}

function pickNextFromList(list, currentTarget) {
  if (!list.length) return currentTarget;
  const idx = list.indexOf(currentTarget);
  if (idx === -1) return list[0];
  return list[(idx + 1) % list.length];
}

function buildUnlockedPractices(sequenceHistory, language, activeStage, activeTarget, threshold) {
  const passedTargets = new Set();
  const clearedSimple = sequenceHistory.some(
    (s) => getStageForTarget(s.target) === 'simple_strokes' && (getAttemptScore(s) ?? 0) >= threshold
  );
  const clearedComplex = sequenceHistory.some(
    (s) => getStageForTarget(s.target) === 'complex_strokes' && (getAttemptScore(s) ?? 0) >= threshold
  );
  const passedAnyAlphabet = sequenceHistory.some(
    (s) => getStageForTarget(s.target) === 'alphabets' && (getAttemptScore(s) ?? 0) >= threshold
  );

  for (const s of sequenceHistory) {
    if ((getAttemptScore(s) ?? 0) >= threshold) passedTargets.add(s.target);
  }

  const alphabets = ALPHABET_TARGETS[language === 'Tamil' ? 'Tamil' : 'English'] || ALPHABET_TARGETS.English;
  const items = [];
  const pushGroup = (targets, stage, unlocked) => {
    for (const target of targets) {
      const tpl = STROKE_TEMPLATES[target];
      if (!tpl) continue;
      items.push({
        target,
        display: tpl.character,
        label: tpl.id.replaceAll('-', ' '),
        language: stage === 'alphabets' ? tpl.language : language,
        stage,
        unlocked: unlocked || target === activeTarget || passedTargets.has(target),
        passed: passedTargets.has(target),
      });
    }
  };

  // Users can always pick their active target, simple strokes, complex strokes once simple is cleared (or after passing any alphabet >= 55%),
  // and all alphabets once they reach >= 55% accuracy on an alphabet or clear complex strokes!
  pushGroup(SIMPLE_STROKE_TARGETS, 'simple_strokes', true);
  pushGroup(
    COMPLEX_STROKE_TARGETS,
    'complex_strokes',
    activeStage === 'complex_strokes' || clearedSimple || passedAnyAlphabet || clearedComplex
  );
  pushGroup(
    alphabets,
    'alphabets',
    activeStage === 'alphabets' || activeStage === 'alphabet_probe' || passedAnyAlphabet || clearedComplex
  );

  return items;
}

function chooseNext(
  currentFeatures,
  currentTarget,
  currentLanguage,
  sourceTarget,
  sourceLanguage,
  sequenceHistory,
  threshold
) {
  const assessment = currentFeatures?.componentAssessment;
  const lang = currentLanguage === 'Tamil' ? 'Tamil' : 'English';
  const defaultAlphabet = ALPHABET_TARGETS[lang][0];

  // Stage 0: First let the user try drawing a literal (an alphabet)
  if (!assessment?.supported || !currentTarget) {
    return {
      target: defaultAlphabet,
      language: STROKE_TEMPLATES[defaultAlphabet].language,
      stage: 'alphabet_probe',
      sourceTarget: defaultAlphabet,
      sourceLanguage: STROKE_TEMPLATES[defaultAlphabet].language,
      shouldReplayGuide: false,
      failedAttempts: 0,
      reason: `Start by trying the letter ${STROKE_TEMPLATES[defaultAlphabet].character}. Reach ${threshold}% accuracy to unlock more practices, or we will step into simpler strokes to help you build control.`,
    };
  }

  const progression = assessProgression(assessment, threshold);
  const currentStage = getStageForTarget(currentTarget);
  const weak = weakestComponent(assessment);

  // Consecutive failures on this target (< 55% accuracy)
  let failedAttempts = 0;
  if (!progression.eligible) {
    const historyMatchesLatest =
      sequenceHistory[0]?.target === currentTarget &&
      getAttemptScore(sequenceHistory[0]) === progression.scorePercent;
    failedAttempts = historyMatchesLatest
      ? countConsecutiveFailures(sequenceHistory, currentTarget, threshold)
      : 1 + countConsecutiveFailures(sequenceHistory, currentTarget, threshold);
  }

  // ---- Case 1: User is practicing an ALPHABET ----
  if (currentStage === 'alphabets') {
    if (progression.eligible) {
      // Passed >= 55%! Unlock & advance to next alphabet (no 100% perfection lock!)
      const template = STROKE_TEMPLATES[currentTarget];
      const alphabets = ALPHABET_TARGETS[lang];
      const nextAlphabet = pickNextFromList(alphabets, currentTarget);
      const relation =
        !weak && template?.components
          ? template.components
              .map((item) => getRelatedValidatedCharacter(item.id, currentTarget, lang))
              .find(Boolean)
          : null;

      if (relation && sequenceHistory.length >= 2) {
        return {
          target: relation.target,
          language: relation.language,
          stage: 'alphabets',
          sourceTarget: relation.target,
          sourceLanguage: relation.language,
          shouldReplayGuide: false,
          failedAttempts: 0,
          reason: `Great work! You reached ${progression.scorePercent}% (≥ ${threshold}%) on ${template.character}. Try ${STROKE_TEMPLATES[relation.target].character} in ${relation.language} next, or choose any unlocked practice.`,
        };
      }

      return {
        target: nextAlphabet,
        language: STROKE_TEMPLATES[nextAlphabet].language,
        stage: 'alphabets',
        sourceTarget: nextAlphabet,
        sourceLanguage: STROKE_TEMPLATES[nextAlphabet].language,
        shouldReplayGuide: false,
        failedAttempts: 0,
        reason: `Great work! You reached ${progression.scorePercent}% (≥ ${threshold}%) on ${template?.character || currentTarget}. Continue with ${STROKE_TEMPLATES[nextAlphabet].character}, or select another unlocked practice.`,
      };
    }

    // Failed (< 55%) on alphabet:
    // After multiple attempts (2+ failures < 55%), move to SIMPLE STROKES!
    if (failedAttempts >= MAX_FAILS_BEFORE_STEP_DOWN) {
      const simpleTarget = mapWeakComponentToSimpleStroke(weak?.id);
      return {
        target: simpleTarget,
        language: lang,
        stage: 'simple_strokes',
        sourceTarget: sourceTarget || currentTarget,
        sourceLanguage: sourceLanguage || lang,
        componentId: weak?.id || simpleTarget.slice(7),
        shouldReplayGuide: true,
        failedAttempts,
        reason: `After ${failedAttempts} attempts below ${threshold}% on ${STROKE_TEMPLATES[currentTarget]?.character || currentTarget}, let's practise a simple foundational stroke (${STROKE_TEMPLATES[simpleTarget].character}) first. Once you reach ${threshold}%, you'll move to complex strokes and then back to letters.`,
      };
    }

    // First attempt below 55% on alphabet: give another try on the literal first
    return {
      target: currentTarget,
      language: lang,
      stage: 'alphabet_probe',
      sourceTarget: sourceTarget || currentTarget,
      sourceLanguage: sourceLanguage || lang,
      componentId: weak?.id || null,
      shouldReplayGuide: false,
      failedAttempts,
      reason: `You scored ${progression.scorePercent}% on ${STROKE_TEMPLATES[currentTarget]?.character || currentTarget} (target: ${threshold}%). Try once more following the guide—if it still feels tricky, we'll switch to simple strokes.`,
    };
  }

  // ---- Case 2: User is practicing SIMPLE STROKES ----
  if (currentStage === 'simple_strokes') {
    if (progression.eligible) {
      // Improved on simple strokes (>= 55%) -> move to COMPLEX STROKES!
      const complexTarget = COMPLEX_STROKE_TARGETS[0]; // e.g., complex:corner / complex:square
      return {
        target: complexTarget,
        language: lang,
        stage: 'complex_strokes',
        sourceTarget: sourceTarget || defaultAlphabet,
        sourceLanguage: sourceLanguage || lang,
        shouldReplayGuide: false,
        failedAttempts: 0,
        reason: `Nice improvement! You reached ${progression.scorePercent}% (≥ ${threshold}%) on simple strokes. Now try a slightly more complex stroke pattern (${STROKE_TEMPLATES[complexTarget].character}).`,
      };
    }

    // Still below 55% on simple stroke: keep practicing, replay guiding animation on 2+ failures
    return {
      target: currentTarget,
      language: lang,
      stage: 'simple_strokes',
      sourceTarget: sourceTarget || defaultAlphabet,
      sourceLanguage: sourceLanguage || lang,
      componentId: currentTarget.slice(7),
      shouldReplayGuide: failedAttempts >= MAX_FAILS_BEFORE_STEP_DOWN,
      failedAttempts,
      reason:
        failedAttempts >= MAX_FAILS_BEFORE_STEP_DOWN
          ? `You scored ${progression.scorePercent}% (below ${threshold}%). Watch the guiding animation carefully and trace the simple stroke again.`
          : `You scored ${progression.scorePercent}% on this simple stroke (target: ${threshold}%). Try once more at your own pace.`,
    };
  }

  // ---- Case 3: User is practicing COMPLEX STROKES ----
  if (currentStage === 'complex_strokes') {
    if (progression.eligible) {
      // Cleared complex strokes (>= 55%) -> return to ALPHABETS!
      const returnAlphabet =
        sourceTarget && STROKE_TEMPLATES[sourceTarget]?.stage === 'alphabets'
          ? sourceTarget
          : defaultAlphabet;
      const returnLang = STROKE_TEMPLATES[returnAlphabet]?.language || sourceLanguage || lang;
      return {
        target: returnAlphabet,
        language: returnLang,
        stage: 'alphabets',
        sourceTarget: returnAlphabet,
        sourceLanguage: returnLang,
        shouldReplayGuide: false,
        failedAttempts: 0,
        reason: `You cleared complex strokes with ${progression.scorePercent}% (≥ ${threshold}%)! Now return to practising alphabets starting with ${STROKE_TEMPLATES[returnAlphabet].character}.`,
      };
    }

    // Still below 55% on complex stroke: keep practicing, replay guiding animation on 2+ failures
    return {
      target: currentTarget,
      language: lang,
      stage: 'complex_strokes',
      sourceTarget: sourceTarget || defaultAlphabet,
      sourceLanguage: sourceLanguage || lang,
      shouldReplayGuide: failedAttempts >= MAX_FAILS_BEFORE_STEP_DOWN,
      failedAttempts,
      reason:
        failedAttempts >= MAX_FAILS_BEFORE_STEP_DOWN
          ? `You scored ${progression.scorePercent}% (below ${threshold}%). Watch the guiding animation draw each step, then try again.`
          : `You scored ${progression.scorePercent}% on this complex stroke (target: ${threshold}%). Take your time and try again.`,
    };
  }

  return {
    target: defaultAlphabet,
    language: lang,
    stage: 'alphabets',
    sourceTarget: defaultAlphabet,
    sourceLanguage: lang,
    shouldReplayGuide: false,
    failedAttempts: 0,
    reason: `Practise ${STROKE_TEMPLATES[defaultAlphabet].character} and aim for ${threshold}% accuracy.`,
  };
}

function categoryForStage(stage) {
  if (stage === 'simple_strokes') return 'Simple stroke practice';
  if (stage === 'complex_strokes') return 'Complex stroke practice';
  if (stage === 'alphabet_probe') return 'Alphabet practice';
  return 'Alphabet practice';
}

export function selectAdaptiveExercise(
  currentFeatures,
  history = [],
  language = 'English',
  options = {}
) {
  const threshold = options.threshold ?? DEFAULT_PROGRESSION_THRESHOLD;
  const currentTarget = options.currentTarget || null;
  const sequenceHistory = options.sequenceHistory || history;
  const latest = sequenceHistory[0];
  const requestedTarget =
    options.requestedTarget && STROKE_TEMPLATES[options.requestedTarget]
      ? options.requestedTarget
      : null;

  const next = requestedTarget
    ? {
        target: requestedTarget,
        language:
          STROKE_TEMPLATES[requestedTarget].stage === 'alphabets'
            ? STROKE_TEMPLATES[requestedTarget].language
            : language,
        stage: getStageForTarget(requestedTarget),
        sourceTarget: latest?.source_target || requestedTarget,
        sourceLanguage: latest?.source_language || language,
        shouldReplayGuide: false,
        failedAttempts: 0,
        reason: `Practising ${STROKE_TEMPLATES[requestedTarget].character}. Reach ${threshold}% accuracy to complete and advance.`,
      }
    : chooseNext(
        currentFeatures,
        currentTarget,
        latest?.language || language,
        latest?.source_target,
        latest?.source_language,
        sequenceHistory,
        threshold
      );

  const template = STROKE_TEMPLATES[next.target];
  const progression = assessProgression(currentFeatures?.componentAssessment, threshold);
  const prior = history.filter(
    (attempt) => attempt.target === next.target && attempt.metrics?.componentAssessment?.supported
  );
  const previousDifficulty = prior[0]?.difficulty || 1;
  const repeatedPasses = prior
    .slice(0, 2)
    .filter((attempt) => assessProgression(attempt.metrics.componentAssessment, threshold).eligible)
    .length;

  let difficulty = previousDifficulty;
  let adaptation = 'hold_for_more_evidence';
  if (progression.available && !progression.eligible) {
    difficulty = Math.max(1, previousDifficulty - 1);
    adaptation =
      next.stage === 'simple_strokes'
        ? 'step_down_to_simple_strokes'
        : 'reduce_for_component_weakness';
  } else if (next.stage === 'complex_strokes' && progression.eligible) {
    difficulty = Math.max(2, previousDifficulty);
    adaptation = 'advance_to_complex_strokes';
  } else if (next.stage === 'alphabets' && currentTarget?.startsWith('complex:') && progression.eligible) {
    difficulty = Math.max(2, previousDifficulty);
    adaptation = 'return_to_alphabets';
  } else if (repeatedPasses >= 2) {
    difficulty = Math.min(5, previousDifficulty + 1);
    adaptation = 'increase_after_repeated_success';
  } else if (!history.length) {
    difficulty = 1;
    adaptation = 'baseline';
  }

  const resolvedLanguage = next.language || language;
  const unlockedPractices = buildUnlockedPractices(
    sequenceHistory,
    resolvedLanguage,
    next.stage,
    next.target,
    threshold
  );

  return {
    category: categoryForStage(next.stage),
    stage: next.stage,
    target: next.target,
    language: resolvedLanguage,
    targetDisplay: template?.character || next.target,
    sourceTarget: next.sourceTarget || null,
    sourceLanguage: next.sourceLanguage || null,
    difficulty,
    repetitions: difficulty <= 2 ? 3 : 5,
    assistance: difficulty <= 2 ? 'Guided animated trace' : 'Faded animated guide',
    focus:
      template?.stage === 'alphabets'
        ? template.label || template.language
        : next.componentId?.replaceAll('-', ' ') || template?.label || template?.id?.replaceAll('-', ' ') || 'stroke control',
    reason: next.reason,
    adaptation,
    metricUsed: next.componentId || 'componentAssessment',
    sequenceNumber: sequenceHistory.length + 1,
    supportedComponents: template?.components.map((item) => item.id) || [],
    progressionThreshold: threshold,
    progressionEligible: progression.eligible,
    mastery: progression.mastery,
    shouldReplayGuide: Boolean(next.shouldReplayGuide),
    failedAttempts: next.failedAttempts || 0,
    unlockedPractices,
    assessmentRequired: true,
  };
}
