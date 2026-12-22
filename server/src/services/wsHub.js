import { WebSocket, WebSocketServer } from 'ws';
import { dataStore } from '../models/store.js';
import { parseSinceQuery } from '../utils/validation.js';
import { matchEventBus } from './eventBus.js';
import { pubsub } from './pubsub.js';

const HEARTBEAT_INTERVAL_MS = 30_000;

export function createWebSocketHub(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  /** @type {Map<string, Set<object>>} */
  const rooms = new Map();
  let unsubscribePubSub = null;
  let busBallListener = null;

  function addConnectionToRoom(matchId, conn) {
    let members = rooms.get(matchId);
    if (!members) {
      members = new Set();
      rooms.set(matchId, members);
    }
    members.add(conn);
  }

  function removeConnectionFromRoom(matchId, conn) {
    const members = rooms.get(matchId);
    if (!members) return;
    members.delete(conn);
    if (members.size === 0) {
      rooms.delete(matchId);
    }
  }

  function sendRaw(socket, serialized) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(serialized);
    }
  }

  function sendJson(socket, obj) {
    sendRaw(socket, JSON.stringify(obj));
  }

  function deliverToConnection(conn, event, preSerialized) {
    if (conn.socket.readyState !== WebSocket.OPEN) return;

    // Duplicate & gap protection for sequence-bearing ball events.
    if (event.type === 'ball' && typeof event.seq === 'number') {
      if (event.seq <= conn.lastSentSeq) {
        return;
      }
      conn.lastSentSeq = event.seq;
    }

    sendRaw(conn.socket, preSerialized ?? JSON.stringify(event));
  }

  function broadcastEvent(matchId, event) {
    const members = rooms.get(matchId);
    if (!members || members.size === 0) return;

    const serialized = JSON.stringify(event);
    for (const conn of members) {
      if (conn.state === 'replaying') {
        conn.buffer.push(event);
      } else {
        deliverToConnection(conn, event, serialized);
      }
    }
  }

  // Subscribe to Redis / EventEmitter pubsub events for fan-out across instances.
  unsubscribePubSub = pubsub.onMatchEvent((matchId, event) => {
    broadcastEvent(matchId, event);
  });

  // Bridge Phase 1 simulator EventEmitter -> pubsub channel match:<id>.
  busBallListener = ({ matchId, ball, match, lifecycleEvent }) => {
    const ballEvent = {
      type: 'ball',
      seq: ball.seq,
      data: ball,
      scoreboard: match.scoreboard,
    };
    pubsub.publish(matchId, ballEvent).catch((err) => {
      console.error(`[ws-hub] Failed to publish ball seq=${ball.seq}:`, err.message);
    });

    if (ball.isWicket) {
      pubsub
        .publish(matchId, {
          type: 'wicket_alert',
          seq: ball.seq,
          data: ball,
          scoreboard: match.scoreboard,
        })
        .catch(() => {});
    }

    if (lifecycleEvent) {
      pubsub
        .publish(matchId, {
          type: 'innings_summary',
          data: lifecycleEvent,
          scoreboard: match.scoreboard,
        })
        .catch(() => {});
    }
  };
  matchEventBus.on('ball', busBallListener);

  // Only handle upgrades on /ws so other paths are untouched.
  httpServer.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== '/ws') {
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', async (ws, _req, url) => {
    const parsedUrl = url ?? new URL(_req.url ?? '/', 'http://localhost');
    const matchId = (parsedUrl.searchParams.get('matchId') ?? '').trim();
    const sinceParam = parsedUrl.searchParams.get('since');
    const parsedSince = parseSinceQuery(sinceParam ?? undefined);

    if (!matchId) {
      sendJson(ws, { type: 'error', message: 'Missing required query parameter: matchId' });
      ws.close(1008, 'Missing matchId');
      return;
    }
    if (!parsedSince.ok) {
      sendJson(ws, { type: 'error', message: parsedSince.error });
      ws.close(1008, 'Invalid since');
      return;
    }

    const since = parsedSince.value;

    // Step (a): Register immediately in "replaying" state with per-connection buffer.
    const conn = {
      socket: ws,
      matchId,
      state: 'replaying',
      buffer: [],
      lastSentSeq: since,
      isAlive: true,
    };

    addConnectionToRoom(matchId, conn);

    ws.on('pong', () => {
      conn.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'ping') {
          sendJson(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore non-JSON frames from client.
      }
    });

    ws.on('close', () => {
      removeConnectionFromRoom(matchId, conn);
    });

    ws.on('error', () => {
      removeConnectionFromRoom(matchId, conn);
    });

    try {
      // Step (b): Fetch missed balls from store (MongoDB/memory) with seq > since sorted asc.
      const [match, missedBalls] = await Promise.all([
        dataStore.findMatchById(matchId),
        dataStore.getBallsSince(matchId, since),
      ]);

      if (!match) {
        removeConnectionFromRoom(matchId, conn);
        sendJson(ws, { type: 'error', message: `Match "${matchId}" not found` });
        ws.close(1008, 'Match not found');
        return;
      }

      if (ws.readyState !== WebSocket.OPEN) {
        removeConnectionFromRoom(matchId, conn);
        return;
      }

      // Step (c): Replay every missed ball in strict ascending seq order.
      for (const ball of missedBalls) {
        if (ball.seq > conn.lastSentSeq) {
          sendJson(ws, {
            type: 'ball',
            seq: ball.seq,
            data: ball,
            scoreboard: match.scoreboard,
          });
          conn.lastSentSeq = ball.seq;
        }
      }

      // Step (d): Drain temporary buffer queue, keeping only seq > lastSentSeq for ball events.
      while (conn.buffer.length > 0 && ws.readyState === WebSocket.OPEN) {
        const queued = conn.buffer.shift();
        deliverToConnection(conn, queued);
      }

      // Step (e): Transition connection to live mode.
      conn.state = 'live';
    } catch (err) {
      console.error(`[ws-hub] Replay failed for ${matchId}:`, err.message);
      removeConnectionFromRoom(matchId, conn);
      sendJson(ws, { type: 'error', message: 'Replay failed' });
      ws.close(1011, 'Replay failed');
    }
  });

  // 30s heartbeat ping/pong sweep to clean up dead sockets.
  const heartbeatTimer = setInterval(() => {
    for (const members of rooms.values()) {
      for (const conn of [...members]) {
        if (!conn.isAlive) {
          removeConnectionFromRoom(conn.matchId, conn);
          conn.socket.terminate();
          continue;
        }
        conn.isAlive = false;
        if (conn.socket.readyState === WebSocket.OPEN) {
          conn.socket.ping();
        }
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();

  return {
    wss,
    getClientCount(matchId) {
      if (matchId) return rooms.get(matchId)?.size ?? 0;
      let total = 0;
      for (const members of rooms.values()) total += members.size;
      return total;
    },
    publish(matchId, event) {
      return pubsub.publish(matchId, event);
    },
    close() {
      clearInterval(heartbeatTimer);
      if (unsubscribePubSub) unsubscribePubSub();
      if (busBallListener) matchEventBus.off('ball', busBallListener);
      for (const members of rooms.values()) {
        for (const conn of members) {
          conn.socket.close();
        }
      }
      rooms.clear();
      wss.close();
    },
  };
}
