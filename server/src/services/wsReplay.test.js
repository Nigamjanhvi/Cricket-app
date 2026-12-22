import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { dataStore } from '../models/store.js';
import { createInitialMatch, applySimulatedDelivery } from '../utils/scoreEngine.js';
import { pubsub } from './pubsub.js';
import { createWebSocketHub } from './wsHub.js';

test('reconnect replay drains buffered live balls without gaps or duplicates', async () => {
  dataStore.resetMemoryOnly();
  await pubsub.init();

  let match = createInitialMatch({ _id: 'replay-test', oversLimit: 5 });
  await dataStore.upsertMatch(match);

  // Seed balls 1..3 before client connects
  for (let seq = 1; seq <= 3; seq++) {
    const step = applySimulatedDelivery(match, seq, {
      runs: 1,
      extrasType: 'none',
      extrasRuns: 0,
      isWicket: false,
    });
    match = step.match;
    await dataStore.insertBall(step.ball);
    await dataStore.upsertMatch(match);
  }

  // Slow down getBallsSince momentarily to guarantee live balls arrive during replay state
  const origGetBallsSince = dataStore.getBallsSince.bind(dataStore);
  dataStore.getBallsSince = async (matchId, since) => {
    const rows = await origGetBallsSince(matchId, since);
    // Simulate a live ball 4 arriving mid-replay (already in DB or broadcast concurrently)
    const step4 = applySimulatedDelivery(match, 4, {
      runs: 4,
      extrasType: 'none',
      extrasRuns: 0,
      isWicket: false,
    });
    match = step4.match;
    await dataStore.insertBall(step4.ball);
    await dataStore.upsertMatch(match);
    // Broadcast seq 4 (and duplicate seq 3!) while connection is in replaying state
    await pubsub.publish(matchId, {
      type: 'ball',
      seq: 3,
      data: rows[rows.length - 1],
      scoreboard: match.scoreboard,
    });
    await pubsub.publish(matchId, {
      type: 'ball',
      seq: 4,
      data: step4.ball,
      scoreboard: match.scoreboard,
    });
    return rows;
  };

  const server = http.createServer();
  const hub = createWebSocketHub(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const received = [];
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=replay-test&since=1`);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        received.push(msg.seq);
        if (received.length === 3) {
          ws.close();
          resolve();
        }
      }
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error(`Timed out waiting for replay; got ${received}`)), 3000);
  });

  // Restore helper and cleanup
  dataStore.getBallsSince = origGetBallsSince;
  hub.close();
  await pubsub.close();
  await new Promise((resolve) => server.close(resolve));

  assert.deepEqual(received, [2, 3, 4]);
});
