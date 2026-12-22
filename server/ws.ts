import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  computeOverSummaries,
  computeWinProbability,
} from '../src/shared/cricketEngine.ts';
import { pubsub } from './pubsub.ts';
import { repository } from './repository.ts';
import type {
  MatchDetailResponse,
  WsClientMessage,
  WsServerMessage,
} from '../src/shared/types.ts';

interface TrackedSocket extends WebSocket {
  isAlive: boolean;
  subscriptions: Set<string>;
}

const roomSockets = new Map<string, Set<TrackedSocket>>();
let wss: WebSocketServer | null = null;

function sendJson(socket: WebSocket, payload: WsServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

export function getRoomViewerCount(matchId: string): number {
  return roomSockets.get(matchId)?.size ?? 0;
}

export function broadcastToRoom(matchId: string, payload: WsServerMessage): void {
  const members = roomSockets.get(matchId);
  if (!members || members.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const client of members) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

function unsubscribeSocket(socket: TrackedSocket, matchId: string): void {
  socket.subscriptions.delete(matchId);
  const members = roomSockets.get(matchId);
  if (!members) return;
  members.delete(socket);
  if (members.size === 0) {
    roomSockets.delete(matchId);
  } else {
    broadcastToRoom(matchId, {
      type: 'presence:count',
      matchId,
      viewers: members.size,
    });
  }
}

export async function buildMatchDetail(matchId: string): Promise<MatchDetailResponse | null> {
  const match = await repository.getMatch(matchId);
  if (!match) return null;
  const allBallsAsc = await repository.getAllBallsAsc(matchId);
  const recentBalls = [...allBallsAsc].reverse().slice(0, 80);
  const chat = await repository.getChats(matchId, 60);

  return {
    match,
    balls: recentBalls,
    overSummaries: computeOverSummaries(allBallsAsc),
    winProbability: computeWinProbability(match),
    chat,
  };
}

export function attachWebSocketServer(httpServer: HttpServer): WebSocketServer {
  wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (rawSocket) => {
    const socket = rawSocket as TrackedSocket;
    socket.isAlive = true;
    socket.subscriptions = new Set<string>();

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('message', async (buffer) => {
      let msg: WsClientMessage;
      try {
        msg = JSON.parse(buffer.toString()) as WsClientMessage;
      } catch {
        sendJson(socket, { type: 'error', message: 'Invalid JSON WebSocket frame.' });
        return;
      }

      if (msg.type === 'ping') {
        sendJson(socket, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'subscribe' && typeof msg.matchId === 'string') {
        const matchId = msg.matchId.trim();
        if (!matchId) return;
        let members = roomSockets.get(matchId);
        if (!members) {
          members = new Set<TrackedSocket>();
          roomSockets.set(matchId, members);
        }
        members.add(socket);
        socket.subscriptions.add(matchId);

        const detail = await buildMatchDetail(matchId);
        if (!detail) {
          sendJson(socket, { type: 'error', message: `Match ${matchId} not found.` });
          return;
        }
        const viewers = members.size;
        sendJson(socket, { type: 'match:snapshot', matchId, detail, viewers });
        broadcastToRoom(matchId, { type: 'presence:count', matchId, viewers });
        return;
      }

      if (msg.type === 'unsubscribe' && typeof msg.matchId === 'string') {
        unsubscribeSocket(socket, msg.matchId.trim());
        return;
      }

      if (msg.type === 'chat:send' && typeof msg.matchId === 'string') {
        const matchId = msg.matchId.trim();
        const author = String(msg.author ?? '').trim().slice(0, 32);
        const text = String(msg.text ?? '').trim().slice(0, 320);
        if (!author || !text) {
          sendJson(socket, { type: 'error', message: 'Author and message text are required.' });
          return;
        }
        const match = await repository.getMatch(matchId);
        if (!match) {
          sendJson(socket, { type: 'error', message: 'Match not found.' });
          return;
        }
        const message = await repository.appendChat({
          messageId: crypto.randomUUID(),
          matchId,
          author,
          text,
          createdAt: new Date().toISOString(),
        });
        await pubsub.publish(matchId, { type: 'chat:message', matchId, message });
      }
    });

    socket.on('close', () => {
      for (const matchId of [...socket.subscriptions]) {
        unsubscribeSocket(socket, matchId);
      }
    });
  });

  const heartbeat = setInterval(() => {
    if (!wss) return;
    for (const rawSocket of wss.clients) {
      const socket = rawSocket as TrackedSocket;
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30_000);

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}
