import { GoogleGenAI } from '@google/genai';

// Fast deterministic pre-filter catching unambiguous slurs, threats, and extreme harassment.
const BLOCKED_PATTERNS = [
  { regex: /\b(kill\s+yourself|kys|go\s+die)\b/i, reason: 'Threat or self-harm encouragement detected.' },
  { regex: /\b(n[i1]gg(?:er|a)|f[a@]gg?[o0]t|r[e3]t[a@]rd|ch[i1]nk|sp[i1]c|k[i1]ke)\b/i, reason: 'Hate speech or slur detected.' },
  { regex: /\b(i\s+will\s+(?:kill|murder|hurt|find)\s+you|death\s+threat)\b/i, reason: 'Violent threat detected.' },
  { regex: /\b(stupid\s+idiot|scumbag|loser\s+trash)\b/i, reason: 'Direct abusive harassment detected.' },
];

let cachedClient = null;
let cachedKey = '';

function getGeminiClient() {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export function runFastPreFilter(text) {
  const normalized = String(text ?? '').trim();
  for (const rule of BLOCKED_PATTERNS) {
    if (rule.regex.test(normalized)) {
      return { allowed: false, reason: rule.reason };
    }
  }
  return null;
}

/**
 * Moderates a fan chat message using a fast regex pre-filter followed by Gemini API
 * structured JSON output `{ allowed: boolean, reason: string }`.
 */
export async function moderateChatMessage(text) {
  const preFilterHit = runFastPreFilter(text);
  if (preFilterHit) {
    return preFilterHit;
  }

  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error('Moderation service unavailable: GEMINI_API_KEY is not configured.');
    err.statusCode = 503;
    throw err;
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: `Evaluate this live cricket match fan chat message for abuse, hate speech, slurs, harassment, or threats.\nMessage: """${text}"""`,
    system_instruction:
      'You are a strict chat moderator for a sports match centre. Allow passionate cricket banter, cheers, opinions, and mild sporting frustration. Block slurs, hate speech, harassment, personal attacks, threats, spam links, or profanity directed at people. Respond ONLY in JSON matching the schema.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          allowed: {
            type: 'boolean',
            description: 'True if the message is safe to broadcast; false if blocked.',
          },
          reason: {
            type: 'string',
            description: 'Brief plain-language explanation under 16 words.',
          },
        },
        required: ['allowed', 'reason'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    const err = new Error('Moderation model returned an empty response.');
    err.statusCode = 502;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const err = new Error('Moderation model returned malformed JSON.');
    err.statusCode = 502;
    throw err;
  }

  if (typeof parsed.allowed !== 'boolean' || typeof parsed.reason !== 'string') {
    const err = new Error('Moderation model response missing required fields.');
    err.statusCode = 502;
    throw err;
  }

  return {
    allowed: parsed.allowed,
    reason: parsed.reason.trim() || (parsed.allowed ? 'OK' : 'Policy violation'),
  };
}
