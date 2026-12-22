import test from 'node:test';
import assert from 'node:assert/strict';
import { createUserRateLimiter } from '../middleware/rateLimit.js';
import { dataStore } from '../models/store.js';
import { applySimulatedDelivery, createInitialMatch } from '../utils/scoreEngine.js';
import { runFastPreFilter } from './moderationService.js';
import {
  getMatchLeaderboard,
  scoreCompletedOver,
  submitPrediction,
} from './predictionService.js';
import { pubsub } from './pubsub.js';

test('predictions enforce duplicates, over lock, and end-of-over scoring (10/3/0)', async () => {
  dataStore.resetMemoryOnly();
  await pubsub.init();

  let match = createInitialMatch({ _id: 'p3-test', oversLimit: 5 });
  await dataStore.upsertMatch(match);

  const fan1 = { id: 'u1', name: 'Aarav' };
  const fan2 = { id: 'u2', name: 'Maya' };
  const fan3 = { id: 'u3', name: 'Leo' };

  // Valid predictions for upcoming over 0 (0 legal balls bowled yet)
  await submitPrediction({ matchId: 'p3-test', user: fan1, innings: 1, over: 0, bucket: '6-10' });
  await submitPrediction({ matchId: 'p3-test', user: fan2, innings: 1, over: 0, bucket: '0-5' });
  await submitPrediction({ matchId: 'p3-test', user: fan3, innings: 1, over: 0, bucket: '11+' });

  // Duplicate rejected with 409
  await assert.rejects(
    submitPrediction({ matchId: 'p3-test', user: fan1, innings: 1, over: 0, bucket: '11+' }),
    (err) => err.statusCode === 409,
  );

  // Bowl 1 wide (+1) + 6 legal balls: total = 1 + 1 + 2 + 0 + 1 + 1 + 1 = 7 runs -> bucket "6-10"
  const deliveries = [
    { runs: 0, extrasType: 'wide', extrasRuns: 1, isWicket: false },
    { runs: 1, extrasType: 'none', extrasRuns: 0, isWicket: false },
    { runs: 2, extrasType: 'none', extrasRuns: 0, isWicket: false },
    { runs: 0, extrasType: 'none', extrasRuns: 0, isWicket: false },
    { runs: 1, extrasType: 'none', extrasRuns: 0, isWicket: false },
    { runs: 1, extrasType: 'none', extrasRuns: 0, isWicket: false },
    { runs: 1, extrasType: 'none', extrasRuns: 0, isWicket: false },
  ];

  let seq = 0;
  for (const d of deliveries) {
    seq += 1;
    const res = applySimulatedDelivery(match, seq, d);
    match = res.match;
    await dataStore.insertBall(res.ball);
    await dataStore.upsertMatch(match);
  }

  // Over 0 is now locked
  await assert.rejects(
    submitPrediction({ matchId: 'p3-test', user: { id: 'u4', name: 'Sam' }, innings: 1, over: 0, bucket: '6-10' }),
    (err) => err.statusCode === 409,
  );

  // Score over 0
  const scored = await scoreCompletedOver({ matchId: 'p3-test', innings: 1, over: 0 });
  assert.equal(scored.actualRuns, 7);
  assert.equal(scored.actualBucket, '6-10');
  assert.equal(scored.scoredCount, 3);

  const lb = await getMatchLeaderboard('p3-test');
  assert.equal(lb[0].userId, 'u1'); // Exact 6-10 -> 10 pts
  assert.equal(lb[0].points, 10);
  assert.equal(lb[0].correctCount, 1);

  // Adjacent buckets (0-5 and 11+) -> 3 pts each
  const u2 = lb.find((e) => e.userId === 'u2');
  const u3 = lb.find((e) => e.userId === 'u3');
  assert.equal(u2.points, 3);
  assert.equal(u2.correctCount, 0);
  assert.equal(u3.points, 3);

  await pubsub.close();
});

test('chat rate limiter allows 5 requests per 10s then returns HTTP 429', () => {
  const limiter = createUserRateLimiter({ windowMs: 10_000, maxRequests: 5 });
  const req = { user: { id: 'fan-42' }, ip: '127.0.0.1' };
  let blockedStatus = null;
  let blockedBody = null;

  const makeRes = () => ({
    set() {},
    status(code) {
      blockedStatus = code;
      return {
        json(body) {
          blockedBody = body;
          return body;
        },
      };
    },
  });

  let passed = 0;
  for (let i = 0; i < 6; i++) {
    limiter(req, makeRes(), () => {
      passed += 1;
    });
  }

  assert.equal(passed, 5);
  assert.equal(blockedStatus, 429);
  assert.deepEqual(blockedBody, { error: 'Rate limit exceeded' });
});

test('moderation fast pre-filter blocks abuse while allowing cricket banter', () => {
  assert.equal(runFastPreFilter('What a massive six by Yadav!'), null);
  assert.equal(runFastPreFilter('Terrible shot, should have defended that'), null);
  assert.equal(runFastPreFilter('go die loser')?.allowed, false);
});
