import { extractHandwritingFeatures } from '../../core/handwriting.js';
import { selectAdaptiveExercise } from '../../core/adaptive.js';
import { assessStrokeComponents } from '../../core/stroke-assessment.js';
import { STROKE_TEMPLATES, getStageForTarget } from '../../core/stroke-mapping.js';
import { DEFAULT_PROGRESSION_THRESHOLD } from '../../core/progression.js';

const STORAGE_KEY = 'ezhuthu-local-rehab-v1';
const DEFAULT_USER = {
  id: 'local-practice-user',
  full_name: 'Practice learner',
  email: 'local-practice@ezhuthu.invalid',
  preferred_language: 'English',
  dominant_hand: 'Right',
  role: 'user',
};

function readState() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (value && Array.isArray(value.samples) && Array.isArray(value.sessions)) return value;
  } catch {
    /* Corrupt local cache is isolated to this dev store. */
  }
  return { user: DEFAULT_USER, samples: [], sessions: [] };
}

function writeState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function parseBody(options) {
  try {
    return JSON.parse(options?.body || '{}');
  } catch {
    return {};
  }
}
function notFound() {
  throw new Error('This action is not available in local practice mode.');
}

export async function localRehabApi(rawPath, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body = parseBody(options);
  const state = readState();
  const [path, queryString] = String(rawPath || '').split('?');
  const params = new URLSearchParams(queryString || '');

  if (path === '/dashboard' && method === 'GET') {
    const requestedTarget = params.get('target') || null;
    const latestSample = state.samples.find((sample) => sample.metrics?.sufficient);
    const latestSession = state.sessions[0];
    const sessionIsCurrent =
      latestSession &&
      (!latestSample || new Date(latestSession.completed_at) >= new Date(latestSample.created_at));
    const currentFeatures = sessionIsCurrent ? latestSession.metrics : latestSample?.metrics;
    const history = sessionIsCurrent
      ? [...state.sessions.slice(1), ...(latestSample ? [latestSample] : [])].sort(
          (a, b) => new Date(b.completed_at || b.created_at) - new Date(a.completed_at || a.created_at)
        )
      : state.sessions;
    const language = state.user.preferred_language === 'Tamil' ? 'Tamil' : 'English';
    const practiceRecords = state.sessions.map((s) => ({
      id: s.id,
      target: s.target,
      stage: s.stage || getStageForTarget(s.target),
      language: s.language,
      category: s.category,
      accuracy: s.accuracy ?? s.metrics?.componentAssessment?.overallSimilarityPercent ?? null,
      passed: Boolean(s.passed),
      attemptNumber: s.attempt_number || 1,
      practicedItem: s.practiced_item || {},
      completedAt: s.completed_at,
    }));
    return {
      user: state.user,
      samples: state.samples,
      sessions: state.sessions,
      practiceRecords,
      exercise: selectAdaptiveExercise(
        currentFeatures || extractHandwritingFeatures([]),
        history,
        language,
        {
          sequenceHistory: state.sessions,
          currentTarget: sessionIsCurrent ? latestSession.target : null,
          requestedTarget,
        }
      ),
      storage: 'local',
    };
  }

  if (path === '/practice/records' && method === 'GET') {
    return state.sessions.map((s) => ({
      id: s.id,
      language: s.language,
      category: s.category,
      stage: s.stage || getStageForTarget(s.target),
      target: s.target,
      source_target: s.source_target || null,
      source_language: s.source_language || null,
      difficulty: s.difficulty,
      accuracy: s.accuracy ?? s.metrics?.componentAssessment?.overallSimilarityPercent ?? null,
      passed: Boolean(s.passed),
      attempt_number: s.attempt_number || 1,
      practiced_item: s.practiced_item || {},
      recommendation_reason: s.recommendation_reason || '',
      completed_at: s.completed_at,
    }));
  }

  if (path === '/history' && method === 'GET') return state.samples;
  const sampleMatch = path.match(/^\/samples\/([^/]+)$/);
  if (sampleMatch && method === 'GET') {
    const sample = state.samples.find((item) => item.id === sampleMatch[1]);
    if (!sample) throw new Error('Sample not found in local practice history.');
    return sample;
  }

  if (path === '/samples' && method === 'POST') {
    const sample = {
      id: crypto.randomUUID(),
      language: body.language === 'Tamil' ? 'Tamil' : 'English',
      prompt: body.prompt || '',
      image_data: body.imageData || null,
      strokes: body.strokes || [],
      metrics: extractHandwritingFeatures(body.strokes || []),
      ai_analysis: null,
      created_at: new Date().toISOString(),
      local_only: true,
    };
    state.samples.unshift(sample);
    writeState(state);
    return sample;
  }

  if (path === '/sessions' && method === 'POST') {
    if (body.submissionId) {
      const existing = state.sessions.find((item) => item.client_submission_id === body.submissionId);
      if (existing) return existing;
    }
    const target = body.target || '';
    const template = STROKE_TEMPLATES[target];
    const componentAssessment = assessStrokeComponents(body.strokes || [], target, state.sessions);
    const accuracy = Number.isFinite(componentAssessment?.overallSimilarityPercent)
      ? componentAssessment.overallSimilarityPercent
      : null;
    const passed = accuracy !== null && accuracy >= DEFAULT_PROGRESSION_THRESHOLD;
    const stage = body.stage || getStageForTarget(target);
    const attemptNumber = state.sessions.filter((item) => item.target === target).length + 1;
    const completedAt = new Date().toISOString();

    const session = {
      id: crypto.randomUUID(),
      language: body.language === 'Tamil' ? 'Tamil' : 'English',
      category: body.category || 'Guided writing',
      stage,
      difficulty: Number(body.difficulty) || 1,
      target,
      source_target: body.sourceTarget || null,
      source_language: body.sourceLanguage || null,
      repetitions: Number(body.repetitions) || 1,
      strokes: body.strokes || [],
      score: accuracy,
      accuracy,
      passed,
      attempt_number: attemptNumber,
      practiced_item: {
        target,
        display: template?.character || target,
        label: template?.id ? template.id.replaceAll('-', ' ') : target,
        category: body.category || 'Guided writing',
        stage,
        language: body.language === 'Tamil' ? 'Tamil' : 'English',
        accuracy,
        threshold: DEFAULT_PROGRESSION_THRESHOLD,
        passed,
        attemptNumber,
        strokeCount: Array.isArray(body.strokes) ? body.strokes.length : 0,
        weakComponents: componentAssessment?.weakComponents || [],
        recordedAt: completedAt,
      },
      client_submission_id: body.submissionId || null,
      metrics: { ...extractHandwritingFeatures(body.strokes || []), componentAssessment },
      recommendation_reason: body.reason || '',
      completed_at: completedAt,
      local_only: true,
    };
    state.sessions.unshift(session);
    writeState(state);
    return session;
  }

  if (path === '/profile' && method === 'PUT') {
    state.user = { ...state.user, ...body };
    writeState(state);
    return state.user;
  }

  if (path === '/assistant' && method === 'POST') {
    throw new Error(
      'Gemini assistant replies require the backend and a configured Gemini API key. Local handwriting measurements and recommendations still work.'
    );
  }
  return notFound();
}

export function clearLocalRehabData() {
  localStorage.removeItem(STORAGE_KEY);
}
