import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  applyBallDelivery,
  computeOverSummaries,
  computeWinProbability,
  defaultMaxOversForFormat,
  rebuildInningsFromBalls,
  startSecondInnings,
} from '../../src/shared/cricketEngine.ts';
import { answerMatchQuestion, generateMatchInsight } from '../gemini.ts';
import { pubsub } from '../pubsub.ts';
import { repository } from '../repository.ts';
import { buildMatchDetail } from '../ws.ts';
import type { MatchDocument, MatchFormat, MatchStatus } from '../../src/shared/types.ts';

export const apiRouter = Router();

const createMatchSchema = z.object({
  series: z.string().trim().min(2).max(120),
  matchNumber: z.string().trim().min(1).max(40).default('1st Match'),
  format: z.enum(['T20', 'ODI', 'TEST']),
  venue: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  startTime: z.string().trim().optional(),
  toss: z.string().trim().max(160).optional(),
  maxOversPerInnings: z.number().int().min(1).max(90).optional(),
  homeTeam: z.object({
    code: z.string().trim().min(2).max(5).transform((s) => s.toUpperCase()),
    name: z.string().trim().min(2).max(60),
    color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#0B6E4F'),
    squad: z.array(z.string().trim().min(1).max(60)).min(2).max(15).optional(),
  }),
  awayTeam: z.object({
    code: z.string().trim().min(2).max(5).transform((s) => s.toUpperCase()),
    name: z.string().trim().min(2).max(60),
    color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#B45309'),
    squad: z.array(z.string().trim().min(1).max(60)).min(2).max(15).optional(),
  }),
  battingFirst: z.enum(['home', 'away']).default('home'),
  startImmediately: z.boolean().default(true),
});

const statusUpdateSchema = z.object({
  status: z.enum(['upcoming', 'live', 'innings_break', 'completed']),
  resultText: z.string().trim().max(160).optional(),
});

const recordBallSchema = z.object({
  batRuns: z.number().int().min(0).max(6),
  extraType: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']).default('none'),
  extraRuns: z.number().int().min(0).max(7).default(0),
  isWicket: z.boolean().default(false),
  wicketKind: z
    .enum(['none', 'bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket'])
    .default('none'),
  dismissedBatter: z.string().trim().max(60).nullable().optional(),
  fielder: z.string().trim().max(60).nullable().optional(),
  nextBatter: z.string().trim().max(60).nullable().optional(),
  bowlerName: z.string().trim().max(60).nullable().optional(),
  commentary: z.string().trim().max(400).optional(),
  idempotencyKey: z.string().trim().max(100).optional(),
});

const chatSchema = z.object({
  author: z.string().trim().min(1).max(32),
  text: z.string().trim().min(1).max(320),
});

const aiAskSchema = z.object({
  question: z.string().trim().min(3).max(300),
});

function defaultSquadFor(code: string): string[] {
  return Array.from({ length: 11 }, (_, idx) => `${code} Player ${idx + 1}`);
}

function slugifyId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: repository.getMode(),
    pubsub: pubsub.getMode(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

apiRouter.get('/matches', async (req, res) => {
  try {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
    const rawFormat = typeof req.query.format === 'string' ? req.query.format.toUpperCase() : undefined;

    const validStatuses: MatchStatus[] = ['upcoming', 'live', 'innings_break', 'completed'];
    const validFormats: MatchFormat[] = ['T20', 'ODI', 'TEST'];

    const status = rawStatus && validStatuses.includes(rawStatus as MatchStatus)
      ? (rawStatus as MatchStatus)
      : undefined;
    const format = rawFormat && validFormats.includes(rawFormat as MatchFormat)
      ? (rawFormat as MatchFormat)
      : undefined;

    const matches = await repository.listMatches({ status, format });
    res.json({ matches, count: matches.length });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/matches', async (req, res) => {
  const parsed = createMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid match payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const data = parsed.data;
    const maxOvers = data.maxOversPerInnings ?? defaultMaxOversForFormat(data.format);
    const homeSquad = data.homeTeam.squad?.length ? data.homeTeam.squad : defaultSquadFor(data.homeTeam.code);
    const awaySquad = data.awayTeam.squad?.length ? data.awayTeam.squad : defaultSquadFor(data.awayTeam.code);
    const battingTeam = data.battingFirst === 'home' ? data.homeTeam.name : data.awayTeam.name;
    const bowlingTeam = data.battingFirst === 'home' ? data.awayTeam.name : data.homeTeam.name;
    const batSquad = data.battingFirst === 'home' ? homeSquad : awaySquad;
    const bowlSquad = data.battingFirst === 'home' ? awaySquad : homeSquad;

    const now = new Date().toISOString();
    const matchId = `${slugifyId(data.homeTeam.code)}-${slugifyId(data.awayTeam.code)}-${Date.now().toString(36)}`;

    const match: MatchDocument = {
      matchId,
      series: data.series,
      matchNumber: data.matchNumber,
      format: data.format,
      venue: data.venue,
      city: data.city,
      startTime: data.startTime || now,
      toss: data.toss || `${battingTeam} won the toss and elected to bat first`,
      status: data.startImmediately ? 'live' : 'upcoming',
      resultText: data.startImmediately ? `${battingTeam} batting` : 'Match yet to begin',
      maxOversPerInnings: maxOvers,
      target: null,
      currentInningsIndex: 0,
      teams: {
        home: { ...data.homeTeam, squad: homeSquad },
        away: { ...data.awayTeam, squad: awaySquad },
      },
      innings: [
        {
          inningsNumber: 1,
          battingTeam,
          bowlingTeam,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          maxOvers,
          extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
          batters: [
            { name: batSquad[0], runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissalText: 'not out', order: 1 },
            { name: batSquad[1], runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissalText: 'not out', order: 2 },
          ],
          bowlers: [
            {
              name: bowlSquad[bowlSquad.length - 1],
              legalBalls: 0,
              maidens: 0,
              runsConceded: 0,
              wickets: 0,
              dots: 0,
              wides: 0,
              noBalls: 0,
            },
          ],
          striker: batSquad[0],
          nonStriker: batSquad[1],
          currentBowler: bowlSquad[bowlSquad.length - 1],
          nextBatterIndex: 2,
          fallOfWickets: [],
          isComplete: false,
          currentOverRuns: 0,
        },
      ],
      heroImage:
        data.format === 'ODI'
          ? '/src/assets/images/stadium_lords_day_1797953586399.jpg'
          : '/src/assets/images/stadium_wankhede_night_1797953586516.jpg',
      updatedAt: now,
    };

    const saved = await repository.saveMatch(match);
    res.status(201).json({ match: saved });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/matches/:matchId', async (req, res) => {
  try {
    const detail = await buildMatchDetail(req.params.matchId);
    if (!detail) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json(detail);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.patch('/matches/:matchId/status', async (req, res) => {
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const existing = await repository.getMatch(req.params.matchId);
    if (!existing) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    existing.status = parsed.data.status;
    if (parsed.data.resultText !== undefined) {
      existing.resultText = parsed.data.resultText;
    }
    existing.updatedAt = new Date().toISOString();
    const saved = await repository.saveMatch(existing);
    await pubsub.publish(saved.matchId, { type: 'match:updated', matchId: saved.matchId, match: saved });
    res.json({ match: saved });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/matches/:matchId/innings/start-second', async (req, res) => {
  try {
    const existing = await repository.getMatch(req.params.matchId);
    if (!existing) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const updated = startSecondInnings(existing);
    const saved = await repository.saveMatch(updated);
    await pubsub.publish(saved.matchId, { type: 'match:updated', matchId: saved.matchId, match: saved });
    res.json({ match: saved });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

apiRouter.get('/matches/:matchId/scorecard', async (req, res) => {
  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({
      matchId: match.matchId,
      status: match.status,
      resultText: match.resultText,
      target: match.target,
      innings: match.innings,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/matches/:matchId/balls', async (req, res) => {
  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const innings = req.query.innings ? Number.parseInt(String(req.query.innings), 10) : undefined;
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '30'), 10) || 30));
    const beforeSeq = req.query.beforeSeq ? Number.parseInt(String(req.query.beforeSeq), 10) : undefined;

    const balls = await repository.getBalls(req.params.matchId, {
      innings: innings === 1 || innings === 2 ? innings : undefined,
      limit,
      beforeSeq: beforeSeq && beforeSeq > 0 ? beforeSeq : undefined,
    });
    res.json({ balls, count: balls.length });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/matches/:matchId/balls', async (req, res) => {
  const parsed = recordBallSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ball delivery payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const existingBalls = await repository.getAllBallsAsc(match.matchId);
    const result = applyBallDelivery(match, existingBalls, parsed.data, {
      eventId: crypto.randomUUID(),
    });

    if (!result.deduplicated) {
      await repository.saveMatch(result.match);
      await repository.appendBall(result.ball);
      const updatedBalls = [...existingBalls, result.ball];
      const overSummaries = computeOverSummaries(updatedBalls);
      const winProbability = computeWinProbability(result.match);
      await pubsub.publish(match.matchId, {
        type: 'ball:recorded',
        matchId: match.matchId,
        ball: result.ball,
        match: result.match,
        overSummaries,
        winProbability,
      });
    }

    res.status(result.deduplicated ? 200 : 201).json({
      ball: result.ball,
      match: result.match,
      deduplicated: result.deduplicated,
    });
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
  }
});

apiRouter.post('/matches/:matchId/balls/undo', async (req, res) => {
  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const existingBalls = await repository.getAllBallsAsc(match.matchId);
    if (existingBalls.length === 0) {
      res.status(409).json({ error: 'No recorded deliveries to undo.' });
      return;
    }

    const lastBall = existingBalls[existingBalls.length - 1];
    const remaining = existingBalls.slice(0, -1);
    const rebuiltMatch = rebuildInningsFromBalls(match, remaining);

    await repository.deleteBall(match.matchId, lastBall.eventId);
    await repository.saveMatch(rebuiltMatch);

    const recentBalls = [...remaining].reverse().slice(0, 80);
    const overSummaries = computeOverSummaries(remaining);
    const winProbability = computeWinProbability(rebuiltMatch);

    await pubsub.publish(match.matchId, {
      type: 'ball:undone',
      matchId: match.matchId,
      match: rebuiltMatch,
      balls: recentBalls,
      overSummaries,
      winProbability,
    });

    res.json({
      undoneEventId: lastBall.eventId,
      match: rebuiltMatch,
      balls: recentBalls,
      overSummaries,
      winProbability,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/matches/:matchId/chat', async (req, res) => {
  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const messages = await repository.getChats(match.matchId, 60);
    res.json({ messages, count: messages.length });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/matches/:matchId/chat', async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat message', details: parsed.error.flatten() });
    return;
  }

  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const message = await repository.appendChat({
      messageId: crypto.randomUUID(),
      matchId: match.matchId,
      author: parsed.data.author,
      text: parsed.data.text,
      createdAt: new Date().toISOString(),
    });
    await pubsub.publish(match.matchId, { type: 'chat:message', matchId: match.matchId, message });
    res.status(201).json({ message });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/matches/:matchId/ai/commentary', async (req, res) => {
  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const recentBalls = await repository.getBalls(match.matchId, { limit: 18 });
    const insight = await generateMatchInsight(match, recentBalls);
    res.json({ insight, generatedAt: new Date().toISOString() });
  } catch (err) {
    const msg = (err as Error).message || 'Gemini analysis failed';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 502;
    res.status(status).json({ error: msg });
  }
});

apiRouter.post('/matches/:matchId/ai/ask', async (req, res) => {
  const parsed = aiAskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a question between 3 and 300 characters.' });
    return;
  }
  try {
    const match = await repository.getMatch(req.params.matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const recentBalls = await repository.getBalls(match.matchId, { limit: 24 });
    const answer = await answerMatchQuestion(match, recentBalls, parsed.data.question);
    res.json({ answer, generatedAt: new Date().toISOString() });
  } catch (err) {
    const msg = (err as Error).message || 'Gemini analyst request failed';
    const status = msg.includes('GEMINI_API_KEY') ? 503 : 502;
    res.status(status).json({ error: msg });
  }
});
