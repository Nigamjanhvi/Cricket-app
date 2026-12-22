import assert from 'node:assert/strict';
import test from 'node:test';
import { dataStore } from '../models/store.js';
import {
  askTheMatch,
  buildFallbackCommentary,
  generateCommentary,
  generateInningsSummary,
} from './aiService.js';
import { pubsub } from './pubsub.js';

function seedDemoMatchAndBalls() {
  dataStore.resetMemoryOnly();
  return dataStore.upsertMatch({
    _id: 'demo-ai',
    title: 'India vs Australia',
    teamA: 'India',
    teamB: 'Australia',
    status: 'live',
    currentInnings: 1,
    oversLimit: 5,
    scoreboard: {
      innings: 1,
      runs: 10,
      wickets: 1,
      legalBalls: 2,
      oversDisplay: '0.2',
      runRate: '30.00',
      battingTeam: 'India',
      target: null,
    },
    inningsSummaries: [],
  });
}

test('generateCommentary updates Ball commentary and broadcasts commentary_update using single-ball JSON only', async () => {
  await pubsub.init();
  await seedDemoMatchAndBalls();

  const ball = await dataStore.insertBall({
    matchId: 'demo-ai',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    runs: 4,
    extrasType: 'none',
    extrasRuns: 0,
    isLegalBall: true,
    isWicket: false,
    wicketType: null,
    batter: 'S. Gill',
    bowler: 'M. Starc',
    commentary: '',
    timestamp: new Date(),
  });

  const captured = [];
  const off = pubsub.onMatchEvent((matchId, event) => {
    captured.push({ matchId, event });
  });

  let seenPrompt = '';
  const fakeAi = {
    interactions: {
      async create(req) {
        seenPrompt = req.input;
        return { output_text: 'Gill crunches Starc through the covers for a blazing four!' };
      },
    },
  };

  const text = await generateCommentary(ball, { aiClient: fakeAi });
  off();

  assert.equal(text, 'Gill crunches Starc through the covers for a blazing four!');
  assert.ok(seenPrompt.includes('"batter":"S. Gill"'));
  assert.ok(!seenPrompt.includes('scoreboard'));

  const [persisted] = await dataStore.getBallsSince('demo-ai', 0);
  assert.equal(persisted.commentary, text);
  assert.equal(captured[0].event.type, 'commentary_update');
  assert.equal(captured[0].event.seq, 1);
  assert.equal(captured[0].event.commentary, text);
});

test('generateCommentary falls back cleanly when Gemini throws rate-limit error', async () => {
  await pubsub.init();
  await seedDemoMatchAndBalls();
  const ball = await dataStore.insertBall({
    matchId: 'demo-ai',
    seq: 2,
    innings: 1,
    over: 0,
    ballInOver: 2,
    runs: 6,
    extrasType: 'none',
    extrasRuns: 0,
    isLegalBall: true,
    isWicket: false,
    wicketType: null,
    batter: 'R. Sharma',
    bowler: 'P. Cummins',
    commentary: '',
    timestamp: new Date(),
  });

  const failingAi = {
    interactions: {
      async create() {
        throw new Error('429 rate limited');
      },
    },
  };

  const text = await generateCommentary(ball, { aiClient: failingAi });
  assert.equal(text, buildFallbackCommentary(ball));
  assert.ok(text.includes('SIX'));
});

test('askTheMatch passes deterministic stats JSON and strict anti-hallucination prompt', async () => {
  await seedDemoMatchAndBalls();
  await dataStore.insertBall({
    matchId: 'demo-ai',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    runs: 4,
    extrasType: 'none',
    extrasRuns: 0,
    isLegalBall: true,
    isWicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'J. Hazlewood',
    commentary: '',
    timestamp: new Date(),
  });

  let capturedReq = null;
  const fakeAi = {
    interactions: {
      async create(req) {
        capturedReq = req;
        return { output_text: 'V. Kohli has scored 4 runs off 1 ball.' };
      },
    },
  };

  const res = await askTheMatch('demo-ai', 'Who scored the most runs?', { aiClient: fakeAi });
  assert.equal(res.answer, 'V. Kohli has scored 4 runs off 1 ball.');
  assert.ok(capturedReq.system_instruction.includes('I cannot answer that from the available match data.'));
  assert.ok(capturedReq.input.includes('"totalRuns":4'));
  assert.ok(capturedReq.input.includes('"last12Balls"'));
  assert.ok(capturedReq.input.includes('"fallOfWickets"'));
  assert.ok(capturedReq.input.includes('"currentPartnership"'));

  await assert.rejects(() => askTheMatch('demo-ai', '   ', { aiClient: fakeAi }), {
    statusCode: 400,
  });
});

test('generateInningsSummary persists 3 highlights on Match and broadcasts innings_summary', async () => {
  await pubsub.init();
  await seedDemoMatchAndBalls();
  await dataStore.insertBall({
    matchId: 'demo-ai',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    runs: 6,
    extrasType: 'none',
    extrasRuns: 0,
    isLegalBall: true,
    isWicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    commentary: '',
    timestamp: new Date(),
  });

  const captured = [];
  const off = pubsub.onMatchEvent((matchId, event) => {
    captured.push({ matchId, event });
  });

  const failingAi = {
    interactions: {
      async create() {
        throw new Error('rate limit');
      },
    },
  };

  const result = await generateInningsSummary('demo-ai', 1, { aiClient: failingAi });
  off();

  assert.equal(result.innings, 1);
  assert.equal(result.highlights.length, 3);
  assert.ok(result.highlights[0].includes('6/0'));

  const updatedMatch = await dataStore.findMatchById('demo-ai');
  assert.equal(updatedMatch.inningsSummaries.length, 1);
  assert.equal(updatedMatch.inningsSummaries[0].innings, 1);

  assert.equal(captured[0].event.type, 'innings_summary');
  assert.equal(captured[0].event.innings, 1);
  assert.equal(captured[0].event.highlights.length, 3);
});
