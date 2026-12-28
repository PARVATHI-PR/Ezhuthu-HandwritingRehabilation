import { GoogleGenAI } from '@google/genai';

const SYSTEM_INSTRUCTION =
  'You are a supportive handwriting practice assistant. Use visible handwriting cues and supplied measured metrics only. Do not diagnose or claim medical conclusions. Keep observations cautious, clear, and simple.';

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    observations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Short, cautious qualitative observations about the handwriting sample or question.',
    },
    focus_areas: {
      type: 'array',
      items: { type: 'string' },
      description: 'Concise practice focus tags (2 to 4 short phrases).',
    },
    explanation: {
      type: 'string',
      description: 'Supportive plain-language explanation or answer for the user.',
    },
    confidence_note: {
      type: 'string',
      description: 'Brief note clarifying these are practice observations, not medical advice.',
    },
  },
  required: ['observations', 'focus_areas', 'explanation', 'confidence_note'],
};

let cachedKey = '';
let cachedClient = null;

function getClient(apiKey) {
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

export async function analyze({ metrics, language, prompt, previous, imageData }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw Object.assign(
      new Error('Gemini is not configured. Add GEMINI_API_KEY to the server .env and retry.'),
      { status: 503 }
    );
  }

  const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const input = [
    {
      type: 'text',
      text: `Language: ${language}. Prompt: ${prompt || 'unspecified'}. Metrics: ${JSON.stringify(metrics)}. Previous: ${JSON.stringify(previous || null)}.`,
    },
  ];

  if (imageData) {
    const m = imageData.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
    if (m) {
      input.push({ type: 'image', mime_type: m[1], data: m[2] });
    }
  }

  let interaction;
  try {
    const ai = getClient(apiKey);
    interaction = await ai.interactions.create({
      model,
      store: false,
      system_instruction: SYSTEM_INSTRUCTION,
      input,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
      generation_config: {
        max_output_tokens: 600,
      },
    });
  } catch (err) {
    const status = err?.status === 429 ? 429 : 502;
    const message = err?.message || 'Gemini request failed.';
    throw Object.assign(new Error(message), { status });
  }

  try {
    const rawText = String(interaction?.output_text || '').trim();
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  } catch {
    throw Object.assign(new Error('Gemini returned an unreadable response. Please retry.'), {
      status: 502,
    });
  }
}
