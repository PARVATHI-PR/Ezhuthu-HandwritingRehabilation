import { STROKE_TEMPLATES, getRelatedValidatedCharacter } from './stroke-mapping.js';
import { assessProgression, DEFAULT_PROGRESSION_THRESHOLD } from './progression.js';

function weakestComponent(assessment) {
  if (!assessment?.supported) return null;
  return [...assessment.components].filter((item) => item.status !== 'good')
    .sort((a, b) => (a.similarityPercent ?? -1) - (b.similarityPercent ?? -1))[0] || null;
}

function chooseNext(currentFeatures, currentTarget, currentLanguage, sourceTarget, sourceLanguage) {
  const assessment = currentFeatures?.componentAssessment;
  if (!assessment?.supported) {
    const preferred = currentLanguage === 'Tamil' ? '\u0b89' : 'A';
    return { target: preferred, language: STROKE_TEMPLATES[preferred].language,
      reason: `Start with ${STROKE_TEMPLATES[preferred].character}, the first supported reference for this practice language.` };
  }
  const weak = weakestComponent(assessment);
  if (weak) {
    const isolated = `stroke:${weak.id}`;
    if (STROKE_TEMPLATES[isolated]) return { target: isolated, language: currentLanguage,
      sourceTarget: sourceTarget || currentTarget, sourceLanguage: sourceLanguage || currentLanguage, componentId: weak.id,
      reason: `${weak.label} needs work (scored ${weak.similarityPercent}%). Practise that movement alone; it remains flagged even if the overall score allows progression.` };
    return { target: currentTarget || assessment.target, language: currentLanguage, componentId: weak.id,
      reason: `${weak.label} needs reinforcement, but no validated isolated guide exists. Repeat ${STROKE_TEMPLATES[currentTarget]?.character || currentTarget} with its component guide.` };
  }

  const improvedComponent = currentTarget?.startsWith('stroke:') ? currentTarget.slice(7) : null;
  if (improvedComponent) {
    const relation = getRelatedValidatedCharacter(improvedComponent, sourceTarget, sourceLanguage);
    if (relation) return { target: relation.target, language: relation.language, componentId: improvedComponent,
      sourceTarget: relation.target, sourceLanguage: relation.language,
      reason: `The isolated ${improvedComponent.replaceAll('-', ' ')} now matches its reference. Try ${STROKE_TEMPLATES[relation.target].character} in ${relation.language} to check transfer of the same documented movement.` };
    return { target: sourceTarget || 'A', language: sourceLanguage || 'English', componentId: improvedComponent,
      reason: `The isolated ${improvedComponent.replaceAll('-', ' ')} improved. Return to ${STROKE_TEMPLATES[sourceTarget]?.character || sourceTarget || 'A'} to check transfer into the original character.` };
  }

  const template = STROKE_TEMPLATES[currentTarget || assessment.target];
  for (const item of template?.components || []) {
    const relation = getRelatedValidatedCharacter(item.id, currentTarget || assessment.target, currentLanguage);
    if (relation) return { target: relation.target, language: relation.language, componentId: item.id,
      sourceTarget: relation.target, sourceLanguage: relation.language,
      reason: `All mapped movements in ${template.character} met the progression threshold. Continue with ${STROKE_TEMPLATES[relation.target].character} in ${relation.language}, linked by the documented ${item.id.replaceAll('-', ' ')} movement.` };
  }
  const related = (template?.relatedCharacters || []).find((key) => STROKE_TEMPLATES[key]?.language === currentLanguage);
  if (related) return { target: related, language: currentLanguage,
    reason: `${template.character} met the progression threshold. Continue with related ${STROKE_TEMPLATES[related].character}, which shares a mapped movement.` };
  return { target: currentTarget || assessment.target, language: currentLanguage,
    reason: `The supported components met the progression threshold. Repeat ${template?.character || currentTarget} for another measured attempt before advancing.` };
}

export function selectAdaptiveExercise(currentFeatures, history = [], language = 'English', options = {}) {
  const currentTarget = options.currentTarget || null;
  const sequenceHistory = options.sequenceHistory || history;
  const latest = sequenceHistory[0];
  const next = chooseNext(currentFeatures, currentTarget, latest?.language || language,
    latest?.source_target, latest?.source_language);
  const template = STROKE_TEMPLATES[next.target];
  const progression = assessProgression(currentFeatures?.componentAssessment);
  const prior = history.filter((attempt) => attempt.target === next.target && attempt.metrics?.componentAssessment?.supported);
  const currentWeak = Boolean(weakestComponent(currentFeatures?.componentAssessment));
  const previousDifficulty = prior[0]?.difficulty || 1;
  const repeatedMastery = prior.slice(0, 2).filter((attempt) => assessProgression(attempt.metrics.componentAssessment).mastery).length;
  let difficulty = previousDifficulty, adaptation = 'hold_for_more_evidence';
  if (currentWeak || (progression.available && !progression.eligible)) {
    difficulty = Math.max(1, previousDifficulty - 1);
    adaptation = 'reduce_for_component_weakness';
  } else if (repeatedMastery >= 2) {
    difficulty = Math.min(5, previousDifficulty + 1);
    adaptation = 'increase_after_repeated_component_success';
  } else if (!history.length) {
    difficulty = 1;
    adaptation = 'baseline';
  }
  return {
    category: next.target.startsWith('stroke:') ? 'Isolated stroke practice' : 'Character component practice',
    target: next.target, language: next.language || language, targetDisplay: template?.character || next.target,
    sourceTarget: next.sourceTarget || null, sourceLanguage: next.sourceLanguage || null,
    difficulty, repetitions: difficulty <= 2 ? 3 : 5,
    assistance: difficulty <= 2 ? 'Full visual guide' : 'Faded visual guide',
    focus: next.componentId?.replaceAll('-', ' ') || 'mapped character components',
    reason: next.reason, adaptation, metricUsed: next.componentId || 'componentAssessment',
    sequenceNumber: sequenceHistory.length + 1,
    supportedComponents: template?.components.map((item) => item.id) || [],
    progressionThreshold: DEFAULT_PROGRESSION_THRESHOLD,
    progressionEligible: progression.eligible, mastery: progression.mastery,
    assessmentRequired: true,
  };
}
