import { GoogleGenAI } from '@google/genai';
import {
  ballsToOvers,
  formatEconomy,
  formatRunRate,
  formatStrikeRate,
} from '../src/shared/cricketEngine.ts';
import type { BallEventDocument, MatchDocument } from '../src/shared/types.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildMatchDigest(match: MatchDocument, recentBalls: BallEventDocument[]): string {
  const inn = match.innings[match.currentInningsIndex];
  const scoreSummary = match.innings
    .map((i) => `${i.battingTeam}: ${i.runs}/${i.wickets} (${ballsToOvers(i.legalBalls)}/${i.maxOvers} ov, CRR ${formatRunRate(i.runs, i.legalBalls)})`)
    .join(' | ');

  const striker = inn?.batters.find((b) => b.name === inn.striker);
  const nonStriker = inn?.batters.find((b) => b.name === inn.nonStriker);
  const bowler = inn?.bowlers.find((b) => b.name === inn.currentBowler);

  const lines = [
    `Match: ${match.teams.home.name} vs ${match.teams.away.name} (${match.format}, ${match.matchNumber}, ${match.series})`,
    `Venue: ${match.venue}, ${match.city}`,
    `Status: ${match.status} — ${match.resultText || 'In progress'}`,
    `Toss: ${match.toss}`,
    `Scores: ${scoreSummary}`,
  ];

  if (match.target) {
    lines.push(`Target: ${match.target}`);
  }
  if (striker) {
    lines.push(`Striker: ${striker.name} ${striker.runs}(${striker.balls}), 4s:${striker.fours}, 6s:${striker.sixes}, SR ${formatStrikeRate(striker.runs, striker.balls)}`);
  }
  if (nonStriker) {
    lines.push(`Non-striker: ${nonStriker.name} ${nonStriker.runs}(${nonStriker.balls}), SR ${formatStrikeRate(nonStriker.runs, nonStriker.balls)}`);
  }
  if (bowler) {
    lines.push(`Bowler: ${bowler.name} ${ballsToOvers(bowler.legalBalls)}-${bowler.maidens}-${bowler.runsConceded}-${bowler.wickets} (ECON ${formatEconomy(bowler.runsConceded, bowler.legalBalls)})`);
  }
  if (recentBalls.length > 0) {
    const ballFeed = recentBalls
      .slice(0, 12)
      .map((b) => `${b.overLabel}: ${b.shortLabel} (${b.batter} vs ${b.bowler}) - ${b.commentary}`)
      .join('\n');
    lines.push(`Recent Deliveries:\n${ballFeed}`);
  }

  return lines.join('\n');
}

export interface TacticalSummary {
  headline: string;
  phaseAssessment: string;
  keyBattle: string;
  tacticalCall: string;
}

export async function generateMatchInsight(
  match: MatchDocument,
  recentBalls: BallEventDocument[],
): Promise<TacticalSummary> {
  const ai = getClient();
  const digest = buildMatchDigest(match, recentBalls);

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Analyze this live cricket match state and provide crisp broadcast-desk commentary in JSON.\n\n${digest}`,
    system_instruction:
      'You are a sharp, authoritative cricket broadcast analyst at Krikbuzz Live. Ground every observation strictly in the supplied match numbers. Avoid clichés, hype, and markdown.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          headline: { type: 'string', description: 'Short punchy editorial headline under 12 words.' },
          phaseAssessment: { type: 'string', description: '2 concise sentences assessing momentum and scoring rate.' },
          keyBattle: { type: 'string', description: '1-2 sentences highlighting the active batter vs bowler matchup.' },
          tacticalCall: { type: 'string', description: '1 actionable tactical recommendation for the fielding or batting captain.' },
        },
        required: ['headline', 'phaseAssessment', 'keyBattle', 'tacticalCall'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model returned an empty tactical summary.');
  }
  return JSON.parse(text) as TacticalSummary;
}

export async function answerMatchQuestion(
  match: MatchDocument,
  recentBalls: BallEventDocument[],
  question: string,
): Promise<string> {
  const ai = getClient();
  const digest = buildMatchDigest(match, recentBalls);

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Match State:\n${digest}\n\nQuestion from viewer: ${question}`,
    system_instruction:
      'You are the Krikbuzz Live AI Match Desk analyst. Answer in 2-4 crisp, factual sentences grounded strictly in the provided match data. Do not invent historical stats not present in the match data.',
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const answer = interaction.output_text?.trim();
  if (!answer) {
    throw new Error('Model returned an empty answer.');
  }
  return answer;
}
