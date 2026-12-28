import { extractHandwritingFeatures } from '../../core/handwriting.js';
import { selectAdaptiveExercise } from '../../core/adaptive.js';
import { assessStrokeComponents } from '../../core/stroke-assessment.js';

const STORAGE_KEY = 'ezhuthu-local-rehab-v1';
const DEFAULT_USER = {
  id: 'local-practice-user', full_name: 'Practice learner',
  email: 'local-practice@ezhuthu.invalid', preferred_language: 'English',
  dominant_hand: 'Right', role: 'user',
};

function readState() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (value && Array.isArray(value.samples) && Array.isArray(value.sessions)) return value;
  } catch { /* Corrupt local cache is isolated to this dev store. */ }
  return { user: DEFAULT_USER, samples: [], sessions: [] };
}

function writeState(state) { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function parseBody(options) { try { return JSON.parse(options?.body || '{}'); } catch { return {}; } }
function notFound() { throw new Error('This action is not available in local practice mode.'); }

export async function localRehabApi(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body = parseBody(options);
  const state = readState();
  if (path === '/dashboard' && method === 'GET') {
    const latestSample = state.samples.find((sample) => sample.metrics?.sufficient);
    const latestSession = state.sessions[0];
    const sessionIsCurrent = latestSession && (!latestSample || new Date(latestSession.completed_at) >= new Date(latestSample.created_at));
    const currentFeatures = sessionIsCurrent ? latestSession.metrics : latestSample?.metrics;
    const history = sessionIsCurrent
      ? [...state.sessions.slice(1), ...(latestSample ? [latestSample] : [])].sort((a, b) => new Date(b.completed_at || b.created_at) - new Date(a.completed_at || a.created_at))
      : state.sessions;
    const language = state.user.preferred_language === 'Tamil' ? 'Tamil' : 'English';
    return { user: state.user, samples: state.samples, sessions: state.sessions,
      exercise: selectAdaptiveExercise(currentFeatures || extractHandwritingFeatures([]), history, language,
        { sequenceHistory: state.sessions, currentTarget: sessionIsCurrent ? latestSession.target : null }), storage: 'local' };
  }
  if (path === '/history' && method === 'GET') return state.samples;
  const sampleMatch = path.match(/^\/samples\/([^/]+)$/);
  if (sampleMatch && method === 'GET') {
    const sample = state.samples.find((item) => item.id === sampleMatch[1]);
    if (!sample) throw new Error('Sample not found in local practice history.');
    return sample;
  }
  if (path === '/samples' && method === 'POST') {
    const sample = { id: crypto.randomUUID(), language: body.language === 'Tamil' ? 'Tamil' : 'English',
      prompt: body.prompt || '', image_data: body.imageData || null, strokes: body.strokes || [],
      metrics: extractHandwritingFeatures(body.strokes || []), ai_analysis: null,
      created_at: new Date().toISOString(), local_only: true };
    state.samples.unshift(sample); writeState(state); return sample;
  }
  if (path === '/sessions' && method === 'POST') {
    if (body.submissionId) {
      const existing = state.sessions.find((item) => item.client_submission_id === body.submissionId);
      if (existing) return existing;
    }
    const session = { id: crypto.randomUUID(), language: body.language === 'Tamil' ? 'Tamil' : 'English',
      category: body.category || 'Guided writing', difficulty: Number(body.difficulty) || 1,
      target: body.target || '', source_target: body.sourceTarget || null, source_language: body.sourceLanguage || null, repetitions: Number(body.repetitions) || 1, strokes: body.strokes || [], score: null,
      client_submission_id: body.submissionId || null,
      metrics: { ...extractHandwritingFeatures(body.strokes || []), componentAssessment: assessStrokeComponents(body.strokes || [], body.target,
        state.sessions) }, recommendation_reason: body.reason || '',
      completed_at: new Date().toISOString(), local_only: true };
    state.sessions.unshift(session); writeState(state); return session;
  }
  if (path === '/profile' && method === 'PUT') { state.user = { ...state.user, ...body }; writeState(state); return state.user; }
  if (path === '/assistant' && method === 'POST') {
    throw new Error('Gemini assistant replies require the backend and a configured Gemini API key. Local handwriting measurements and recommendations still work.');
  }
  return notFound();
}

export function clearLocalRehabData() { localStorage.removeItem(STORAGE_KEY); }
