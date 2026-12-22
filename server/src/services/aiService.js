import { GoogleGenAI } from '@google/genai';
import { dataStore } from '../models/store.js';
import {
  aggregateInningsStats,
  aggregateMatchStats,
  selectLatestInningsRun,
} from '../utils/matchStats.js';
import { matchEventBus } from './eventBus.js';
import { pubsub } from './pubsub.js';

const AI_MODEL = 'gemini-3.5-flash-lite';
const REFUSAL_TEXT = 'I cannot answer that from the available match data.';

let cachedClient = null;
let cachedKey = '';
let hooksRegistered = false;

function getGeminiClient() {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export function buildFallbackCommentary(ball) {
  const deliveryLabel = `${ball.over}.${ball.ballInOver}`;
  if (ball.isWicket) {
    return `${deliveryLabel}: WICKET! ${ball.bowler} removes ${ball.batter} (${ball.wicketType ?? 'out'})!`;
  }
  if (ball.extrasType === 'wide') {
    return `${deliveryLabel}: Wide called against ${ball.bowler} as ${ball.batter} lets it pass outside the line.`;
  }
  if (ball.extrasType === 'noball') {
    return `${deliveryLabel}: No-ball from ${ball.bowler} with ${ball.batter} on strike for an extra run.`;
  }
  if (ball.runs === 6) {
    return `${deliveryLabel}: Huge SIX! ${ball.batter} launches ${ball.bowler} straight over the rope!`;
  }
  if (ball.runs === 4) {
    return `${deliveryLabel}: Cracked for FOUR! ${ball.batter} beats the field off ${ball.bowler}!`;
  }
  if (ball.runs === 0) {
    return `${deliveryLabel}: Dot ball from ${ball.bowler}, keeping ${ball.batter} quiet.`;
  }
  return `${deliveryLabel}: ${ball.batter} takes ${ball.runs} run${ball.runs === 1 ? '' : 's'} off ${ball.bowler}.`;
}

export function buildFallbackInningsSummary(stats) {
  const topBatter = [...stats.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...stats.bowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded,
  )[0];

  const teamLabel = stats.battingTeam ? `${stats.battingTeam}` : `Innings ${stats.innings}`;
  const bullet1 = `${teamLabel} posted ${stats.runs}/${stats.wickets} in ${stats.oversDisplay} overs at a run rate of ${stats.runRate}.`;
  const bullet2 = topBatter
    ? `${topBatter.name} led the batting with ${topBatter.runs} off ${topBatter.ballsFaced} balls (${topBatter.fours} fours, ${topBatter.sixes} sixes).`
    : `No batter recorded a scoring contribution in this innings.`;
  const bullet3 = topBowler
    ? `${topBowler.name} returned figures of ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.oversDisplay} overs (econ ${topBowler.economy}).`
    : `Extras contributed ${stats.extrasTotal} run${stats.extrasTotal === 1 ? '' : 's'} (${stats.wides} wides, ${stats.noballs} no-balls).`;

  return [bullet1, bullet2, bullet3];
}

/**
 * 1. Non-Blocking Ball Commentary (M6a)
 * Strictly sends ONLY the single ball JSON fields to Gemini and falls back cleanly on rate limit/error.
 */
export async function generateCommentary(ball, options = {}) {
  const singleBallPayload = {
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    extrasType: ball.extrasType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType ?? null,
    over: ball.over,
    ballInOver: ball.ballInOver,
  };

  let text = '';
  const ai = options.aiClient ?? getGeminiClient();

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Delivery data JSON:\n${JSON.stringify(singleBallPayload)}`,
        system_instruction:
          'You are an energetic live cricket commentator. Write EXACTLY 1 energetic sentence of cricket commentary using ONLY the facts in the provided ball JSON. Never invent players, fielding positions, shots, crowd reactions, or match totals.',
        store: false,
      });
      const raw = interaction.output_text?.trim().replace(/\s+/g, ' ');
      if (raw) {
        text = raw;
      }
    } catch (err) {
      console.warn(`[ai:commentary] Falling back for seq=${ball.seq}: ${err.message}`);
    }
  }

  if (!text) {
    text = buildFallbackCommentary(singleBallPayload);
  }

  await dataStore.updateBallCommentary(ball.matchId, ball.seq, text);
  await pubsub.publish(ball.matchId, {
    type: 'commentary_update',
    seq: ball.seq,
    commentary: text,
  });

  return text;
}

/**
 * 2. Grounded "Ask the Match" (M6b)
 * Computes deterministic stats from stored Ball documents and forbids Gemini from inventing numbers.
 */
export async function askTheMatch(matchId, question, options = {}) {
  const cleanQuestion = String(question ?? '').trim();
  if (!cleanQuestion) {
    const err = new Error('Please provide a non-empty question.');
    err.statusCode = 400;
    throw err;
  }
  if (cleanQuestion.length > 400) {
    const err = new Error('Question must be 400 characters or fewer.');
    err.statusCode = 400;
    throw err;
  }

  const match = await dataStore.findMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const recentBalls = await dataStore.getRecentBallsForStats(matchId, 180);
  const stats = aggregateMatchStats(match, recentBalls);

  const ai = options.aiClient ?? getGeminiClient();
  if (!ai) {
    const err = new Error('Ask the Match is unavailable: GEMINI_API_KEY is not configured.');
    err.statusCode = 503;
    throw err;
  }

  const interaction = await ai.interactions.create({
    model: AI_MODEL,
    input: `Match stats JSON:\n${JSON.stringify(stats)}\n\nQuestion: ${cleanQuestion}`,
    system_instruction:
      "You are a strict cricket stats assistant. Answer ONLY using the provided JSON data. Never invent, estimate, or extrapolate any number. If the data does not contain the answer (e.g., player age, weather, future outcome, or stats not in the JSON), explicitly refuse by saying: 'I cannot answer that from the available match data.' Respond in concise plain text without markdown formatting.",
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    const err = new Error('AI service returned an empty answer.');
    err.statusCode = 502;
    throw err;
  }

  return { answer, refusalText: REFUSAL_TEXT };
}

/**
 * 3. AI Innings Summary (G2)
 * Generates a 3-bullet innings summary strictly from the innings stats JSON, persists it on the Match doc,
 * and broadcasts `{ type: "innings_summary", innings, highlights }` over WebSocket.
 */
export async function generateInningsSummary(matchId, inningsNumber, options = {}) {
  const match = await dataStore.findMatchById(matchId);
  if (!match) return null;

  const recentBalls = await dataStore.getRecentBallsForStats(matchId, 180);
  const inningsBalls = selectLatestInningsRun(recentBalls, inningsNumber);
  if (inningsBalls.length === 0) return null;

  const battingTeam = inningsNumber === 2 ? match.teamB : match.teamA;
  const stats = aggregateInningsStats(inningsNumber, inningsBalls, battingTeam);

  let highlights = null;
  const ai = options.aiClient ?? getGeminiClient();

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Completed innings stats JSON:\n${JSON.stringify(stats)}`,
        system_instruction:
          'You are a cricket analyst summarizing a completed innings. Return exactly 3 concise factual bullet highlights using ONLY the numbers and names present in the provided JSON. Never invent or speculate on any stat outside the JSON.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              highlights: {
                type: 'array',
                items: { type: 'string' },
                minItems: 3,
                maxItems: 3,
              },
            },
            required: ['highlights'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
          highlights = parsed.highlights.map((h) => String(h).trim()).filter(Boolean);
        }
      }
    } catch (err) {
      console.warn(
        `[ai:summary] Falling back for ${matchId} innings ${inningsNumber}: ${err.message}`,
      );
    }
  }

  if (!highlights || highlights.length !== 3) {
    highlights = buildFallbackInningsSummary(stats);
  }

  await dataStore.saveInningsSummary(matchId, inningsNumber, highlights);
  await pubsub.publish(matchId, {
    type: 'innings_summary',
    innings: inningsNumber,
    highlights,
  });

  return { innings: inningsNumber, highlights };
}

/**
 * Registers non-blocking fire-and-forget hooks onto the simulator event bus.
 * Uses setImmediate so ball broadcasts are NEVER delayed by AI latency.
 */
export function registerAiHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;

  matchEventBus.on('ball', ({ ball }) => {
    setImmediate(() => {
      generateCommentary(ball).catch((err) => {
        console.error(`[ai:commentary] Unhandled error for seq=${ball?.seq}:`, err.message);
      });
    });
  });

  matchEventBus.on('innings:switch', ({ matchId, inningsCompleted }) => {
    setImmediate(() => {
      generateInningsSummary(matchId, inningsCompleted ?? 1).catch((err) => {
        console.error(`[ai:summary] Innings 1 summary error:`, err.message);
      });
    });
  });

  matchEventBus.on('match:looped', ({ matchId }) => {
    setImmediate(() => {
      generateInningsSummary(matchId, 2).catch((err) => {
        console.error(`[ai:summary] Innings 2 summary error:`, err.message);
      });
    });
  });
}
