import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { dataStore } from '../src/models/store.js';
import { registerPredictionScoringHook } from '../src/services/predictionService.js';
import { pubsub } from '../src/services/pubsub.js';
import { seedInitialData } from '../src/services/seedService.js';
import { ballSimulator } from '../src/services/simulatorService.js';

const EXTERNAL_BASE_URL = (process.env.CONTRACT_BASE_URL ?? '').trim().replace(/\/+$/, '');
const TEST_LIVE_AI = process.env.TEST_LIVE_AI === '1';

async function requestJson(baseUrl, path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

test('Krikbuzz Live API contract suite', async (t) => {
  let baseUrl = EXTERNAL_BASE_URL;
  let server = null;

  if (!baseUrl) {
    dataStore.resetMemoryOnly();
    await pubsub.init();
    await seedInitialData();
    registerPredictionScoringHook();

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }

  t.after(async () => {
    ballSimulator.stopAll();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  const ts = Date.now();
  const fanEmail = `contract-fan-${ts}@krikbuzz.live`;
  const fanPassword = 'FanPassword1!';
  let fanToken = '';
  let adminToken = '';

  await t.test('GET /api/health returns 200 { status: "ok" }', async () => {
    const res = await requestJson(baseUrl, '/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  await t.test('POST /api/auth/signup creates a fan user and returns JWT', async () => {
    const res = await requestJson(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name: 'Contract Fan', email: fanEmail, password: fanPassword }),
    });
    assert.equal(res.status, 201);
    assert.ok(typeof res.body.token === 'string' && res.body.token.length > 10);
    assert.equal(res.body.user.email, fanEmail);
    assert.equal(res.body.user.role, 'fan');
    assert.equal(res.body.user.passwordHash, undefined);
    fanToken = res.body.token;
  });

  await t.test('POST /api/auth/login succeeds for fan and seeded admin', async () => {
    const fanLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: fanPassword }),
    });
    assert.equal(fanLogin.status, 200);
    assert.equal(fanLogin.body.user.role, 'fan');
    fanToken = fanLogin.body.token;

    const adminLogin = await requestJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: env.adminSeed.email,
        password: env.adminSeed.password,
      }),
    });
    if (!EXTERNAL_BASE_URL) {
      assert.equal(adminLogin.status, 200);
      assert.equal(adminLogin.body.user.role, 'admin');
    }
    if (adminLogin.status === 200) {
      adminToken = adminLogin.body.token;
    }
  });

  await t.test('POST /api/matches/demo/simulate enforces auth (401) and admin role (403)', async () => {
    const unauth = await requestJson(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      body: JSON.stringify({ action: 'tick' }),
    });
    assert.equal(unauth.status, 401);

    const fanRes = await requestJson(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ action: 'tick' }),
    });
    assert.equal(fanRes.status, 403);

    if (adminToken) {
      const adminRes = await requestJson(baseUrl, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'tick' }),
      });
      assert.equal(adminRes.status, 200);
      assert.ok(adminRes.body.ball?.seq >= 1);
    }
  });

  await t.test('GET /api/matches and GET /api/matches/demo/balls?since= work in ascending seq order', async () => {
    const matchesRes = await requestJson(baseUrl, '/api/matches');
    assert.equal(matchesRes.status, 200);
    assert.ok(Array.isArray(matchesRes.body.matches));
    assert.ok(matchesRes.body.matches.some((m) => m._id === 'demo'));

    const allBalls = await requestJson(baseUrl, '/api/matches/demo/balls?since=0');
    assert.equal(allBalls.status, 200);
    assert.ok(Array.isArray(allBalls.body.balls));
    for (let i = 1; i < allBalls.body.balls.length; i++) {
      assert.ok(allBalls.body.balls[i].seq > allBalls.body.balls[i - 1].seq);
    }

    const firstSeq = allBalls.body.balls[0]?.seq ?? 0;
    const filtered = await requestJson(baseUrl, `/api/matches/demo/balls?since=${firstSeq}`);
    assert.equal(filtered.status, 200);
    assert.ok(filtered.body.balls.every((b) => b.seq > firstSeq));
  });

  await t.test('Predictions enforce bucket validation, duplicate 409, over lock, and leaderboard aggregation', async () => {
    const matchesRes = await requestJson(baseUrl, '/api/matches');
    const demo = matchesRes.body.matches.find((m) => m._id === 'demo');
    const sb = demo.scoreboard;
    const currentOver = Math.floor(sb.legalBalls / 6);
    const ballsInOver = sb.legalBalls % 6;
    const targetOver = ballsInOver > 0 ? currentOver + 1 : currentOver;
    const canPredictCurrentMatch = !(sb.innings === 2 && targetOver >= demo.oversLimit);
    const innings = targetOver >= demo.oversLimit && sb.innings === 1 ? 2 : sb.innings;
    const over = targetOver >= demo.oversLimit && sb.innings === 1 ? 0 : targetOver;

    const unauth = await requestJson(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      body: JSON.stringify({ innings, over, bucket: '6-10' }),
    });
    assert.equal(unauth.status, 401);

    const badBucket = await requestJson(baseUrl, '/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings, over, bucket: '99+' }),
    });
    assert.equal(badBucket.status, 400);

    if (canPredictCurrentMatch) {
      const created = await requestJson(baseUrl, '/api/matches/demo/predictions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ innings, over, bucket: '6-10' }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.prediction.bucket, '6-10');

      const dup = await requestJson(baseUrl, '/api/matches/demo/predictions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ innings, over, bucket: '0-5' }),
      });
      assert.equal(dup.status, 409);
    }

    if (sb.legalBalls > 0 || sb.innings > 1) {
      const locked = await requestJson(baseUrl, '/api/matches/demo/predictions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ innings: 1, over: 0, bucket: '0-5' }),
      });
      assert.ok(locked.status === 400 || locked.status === 409);
    }

    const lb = await requestJson(baseUrl, '/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.ok(Array.isArray(lb.body.leaderboard));
  });

  await t.test('Chat enforces moderation (422, not saved) and sliding-window rate limit (6th in 10s -> 429)', async () => {
    const blocked = await requestJson(baseUrl, '/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'go die loser' }),
    });
    assert.equal(blocked.status, 422);
    assert.equal(blocked.body.error, 'Message blocked by moderation');
    assert.ok(typeof blocked.body.reason === 'string' && blocked.body.reason.length > 0);

    // Send 5 more requests quickly (1st above already consumed 1/5 slots -> 5th here is 6th total -> 429)
    const burstStatuses = [];
    for (let i = 0; i < 5; i++) {
      const res = await requestJson(baseUrl, '/api/matches/demo/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ text: `go die spam ${i}` }),
      });
      burstStatuses.push(res.status);
    }
    assert.deepEqual(burstStatuses.slice(0, 4), [422, 422, 422, 422]);
    assert.equal(burstStatuses[4], 429);

    const history = await requestJson(baseUrl, '/api/matches/demo/chat');
    assert.equal(history.status, 200);
    assert.ok(Array.isArray(history.body.messages));
    assert.equal(
      history.body.messages.some((m) => String(m.text).includes('go die')),
      false,
    );
  });

  await t.test('POST /api/matches/demo/ask validates input and enforces grounding/fail-closed behavior', async () => {
    const empty = await requestJson(baseUrl, '/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: '   ' }),
    });
    assert.equal(empty.status, 400);

    const missingMatch = await requestJson(baseUrl, '/api/matches/nonexistent-match-id/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the current score?' }),
    });
    assert.equal(missingMatch.status, 404);

    if (TEST_LIVE_AI) {
      const grounded = await requestJson(baseUrl, '/api/matches/demo/ask', {
        method: 'POST',
        body: JSON.stringify({ question: 'What is the current score and run rate?' }),
      });
      assert.equal(grounded.status, 200);
      assert.ok(typeof grounded.body.answer === 'string' && grounded.body.answer.length > 0);

      const refused = await requestJson(baseUrl, '/api/matches/demo/ask', {
        method: 'POST',
        body: JSON.stringify({ question: 'What is the weather at the stadium and player age?' }),
      });
      assert.equal(refused.status, 200);
      assert.ok(
        refused.body.answer.includes('I cannot answer that from the available match data.'),
      );
    } else if (!EXTERNAL_BASE_URL) {
      const prevKey = process.env.GEMINI_API_KEY;
      process.env.GEMINI_API_KEY = '';
      try {
        const noKey = await requestJson(baseUrl, '/api/matches/demo/ask', {
          method: 'POST',
          body: JSON.stringify({ question: 'What is the current score?' }),
        });
        assert.equal(noKey.status, 503);
      } finally {
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});
