import assert from 'node:assert/strict';
import WebSocket from 'ws';

const API_URL = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const WS_URL = (process.env.WS_URL ?? API_URL.replace(/^http/, 'ws')).replace(/\/$/, '');
const MATCH_ID = process.env.MATCH_ID ?? 'demo';
const CLIENT_COUNT = Number.parseInt(process.env.CLIENT_COUNT ?? '50', 10);
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@123';
const MAX_DELIVERY_MS = 1000;

async function tryLoginAdmin() {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (res.status === 401) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Admin login failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.token;
}

async function simulateAction(token, action) {
  const res = await fetch(`${API_URL}/api/matches/${encodeURIComponent(MATCH_ID)}/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action }),
  });
  if (!res.ok) {
    throw new Error(`Simulate "${action}" failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

async function getCurrentMaxSeq() {
  const res = await fetch(`${API_URL}/api/matches/${encodeURIComponent(MATCH_ID)}/balls?since=0`);
  if (!res.ok) {
    throw new Error(`Fetch balls failed (${res.status})`);
  }
  const data = await res.json();
  if (!data.balls.length) return 0;
  return data.balls[data.balls.length - 1].seq;
}

function openClient(id, since, stateMap) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${WS_URL}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`,
    );
    const record = stateMap.get(id) ?? {
      seqs: [],
      seen: new Set(),
      duplicates: [],
      latencies: [],
    };
    stateMap.set(id, record);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        if (record.seen.has(msg.seq)) {
          record.duplicates.push(msg.seq);
        } else {
          record.seen.add(msg.seq);
        }
        record.seqs.push(msg.seq);
        if (typeof msg.publishedAt === 'number') {
          record.latencies.push(Date.now() - msg.publishedAt);
        }
      }
    });

    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

async function waitForAllClients(stateMap, targetCount, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    let allReady = true;
    for (const rec of stateMap.values()) {
      if (rec.seen.size < targetCount) {
        allReady = false;
        break;
      }
    }
    if (allReady) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  const counts = [...stateMap.values()].map((r) => r.seen.size);
  throw new Error(
    `Timed out waiting for all clients to receive ${targetCount} unique balls (min=${Math.min(...counts)}, max=${Math.max(...counts)})`,
  );
}

async function main() {
  console.log(`[loadtest] Target: ${WS_URL}/ws (match=${MATCH_ID}, clients=${CLIENT_COUNT})`);

  const token = await tryLoginAdmin();
  const useManualTicks = Boolean(token);
  if (useManualTicks) {
    await simulateAction(token, 'pause');
  } else {
    console.log(
      '[loadtest] Admin credentials unavailable; testing live 3s simulator stream directly',
    );
  }

  try {
    const baselineSeq = await getCurrentMaxSeq();
    const stateMap = new Map();

    const phase1Balls = useManualTicks ? 3 : 2;
    const offlineBalls = useManualTicks ? 4 : 2;
    const phase2Balls = useManualTicks ? 2 : 1;

    // 1. Spawn 50 concurrent WebSocket clients starting from baselineSeq
    const sockets = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, (_, idx) => openClient(idx, baselineSeq, stateMap)),
    );
    console.log(`[loadtest] Connected ${sockets.length} concurrent clients at since=${baselineSeq}`);

    // 2. Receive initial live deliveries across all 50 clients
    if (useManualTicks) {
      for (let i = 0; i < phase1Balls; i++) {
        await simulateAction(token, 'tick');
      }
    }
    await waitForAllClients(stateMap, phase1Balls, useManualTicks ? 5000 : 15_000);
    console.log(`[loadtest] Phase 1 live fan-out complete (${phase1Balls}+ balls -> ${CLIENT_COUNT} clients)`);

    // 3. Record highest seq delivered to all clients before disconnecting half
    const commonBeforeDrop = Math.min(...[...stateMap.values()].map((r) => r.seen.size));
    const reconnectIds = [];
    for (let idx = 0; idx < CLIENT_COUNT; idx += 2) {
      reconnectIds.push(idx);
      sockets[idx].close();
    }
    await new Promise((r) => setTimeout(r, 120));

    // 4. Emit or wait for balls while those 25 clients are offline
    if (useManualTicks) {
      for (let i = 0; i < offlineBalls; i++) {
        await simulateAction(token, 'tick');
      }
    } else {
      const onlineId = 1;
      const targetAfterOffline = commonBeforeDrop + offlineBalls;
      const deadline = Date.now() + 18_000;
      while (stateMap.get(onlineId).seen.size < targetAfterOffline && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    // 5. Reconnect all 25 dropped clients using their exact last received seq
    const reconnectedSockets = await Promise.all(
      reconnectIds.map((id) => {
        const rec = stateMap.get(id);
        const lastSeen = rec.seqs.length ? Math.max(...rec.seqs) : baselineSeq;
        return openClient(id, lastSeen, stateMap);
      }),
    );

    // 6. Emit or wait for final live balls after reconnect
    const targetTotal = commonBeforeDrop + offlineBalls + phase2Balls;
    if (useManualTicks) {
      for (let i = 0; i < phase2Balls; i++) {
        await simulateAction(token, 'tick');
      }
    }
    await waitForAllClients(stateMap, targetTotal, useManualTicks ? 5000 : 15_000);

    // 7. Close all sockets cleanly
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) ws.close();
    }
    for (const ws of reconnectedSockets) {
      if (ws.readyState === WebSocket.OPEN) ws.close();
    }

    // 8. Assert zero gaps, zero duplicates, and < 1000ms latency across all 50 clients
    const finalMaxSeq = Math.max(...[...stateMap.values()].map((r) => Math.max(...r.seen)));
    const expectedSeqs = Array.from(
      { length: finalMaxSeq - baselineSeq },
      (_, i) => baselineSeq + i + 1,
    );
    let maxLatencyMs = 0;
    let totalLatencyMs = 0;
    let latencySamples = 0;

    for (const [id, rec] of stateMap.entries()) {
      assert.equal(
        rec.duplicates.length,
        0,
        `Client #${id} received duplicate seq(s): ${rec.duplicates.join(', ')}`,
      );
      const sortedUnique = [...rec.seen].sort((a, b) => a - b);
      // Verify contiguous from baselineSeq+1 through client's max seen (allow trailing 1-ball in-flight difference on unpaused timer).
      const clientExpected = useManualTicks
        ? expectedSeqs
        : Array.from(
            { length: sortedUnique[sortedUnique.length - 1] - baselineSeq },
            (_, i) => baselineSeq + i + 1,
          );
      assert.deepEqual(
        sortedUnique,
        clientExpected,
        `Client #${id} had gap/mismatch. Expected ${clientExpected.join(',')}, got ${sortedUnique.join(',')}`,
      );
      for (const lat of rec.latencies) {
        if (lat > maxLatencyMs) maxLatencyMs = lat;
        totalLatencyMs += lat;
        latencySamples += 1;
      }
    }

    const avgLatencyMs = latencySamples ? (totalLatencyMs / latencySamples).toFixed(2) : '0.00';
    assert.ok(
      maxLatencyMs < MAX_DELIVERY_MS,
      `Max delivery latency ${maxLatencyMs}ms exceeded ${MAX_DELIVERY_MS}ms budget`,
    );

    console.log(
      `[loadtest] PASS: ${CLIENT_COUNT} clients · ${targetTotal}+ balls · 0 missed · 0 duplicates · avg=${avgLatencyMs}ms · max=${maxLatencyMs}ms`,
    );
  } finally {
    if (useManualTicks) {
      await simulateAction(token, 'resume');
    }
  }
}

main().catch((err) => {
  console.error('[loadtest] FAIL:', err);
  process.exit(1);
});
