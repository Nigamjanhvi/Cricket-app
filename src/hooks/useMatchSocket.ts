import { useEffect, useRef, useState } from 'react';
import type {
  BallEventDocument,
  ChatMessageDocument,
  MatchDetailResponse,
  MatchDocument,
  WsServerMessage,
} from '../shared/types.ts';

export type SocketStatus = 'connecting' | 'connected' | 'reconnecting';

interface SocketHandlers {
  onSnapshot: (detail: MatchDetailResponse, viewers: number) => void;
  onBallRecorded: (
    ball: BallEventDocument,
    match: MatchDocument,
    overSummaries: MatchDetailResponse['overSummaries'],
    winProbability: MatchDetailResponse['winProbability'],
  ) => void;
  onBallUndone: (
    match: MatchDocument,
    balls: BallEventDocument[],
    overSummaries: MatchDetailResponse['overSummaries'],
    winProbability: MatchDetailResponse['winProbability'],
  ) => void;
  onMatchUpdated: (match: MatchDocument) => void;
  onChatMessage: (message: ChatMessageDocument) => void;
  onPresence: (viewers: number) => void;
}

export function useMatchSocket(matchId: string | null, handlers: SocketHandlers) {
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const handlersRef = useRef<SocketHandlers>(handlers);
  const wsRef = useRef<WebSocket | null>(null);
  const matchIdRef = useRef<string | null>(matchId);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    matchIdRef.current = matchId;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && matchId) {
      wsRef.current.send(JSON.stringify({ type: 'subscribe', matchId }));
    }
  }, [matchId]);

  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempts = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      wsRef.current = socket;

      setStatus(attempts === 0 ? 'connecting' : 'reconnecting');

      socket.onopen = () => {
        attempts = 0;
        setStatus('connected');
        if (matchIdRef.current) {
          socket.send(JSON.stringify({ type: 'subscribe', matchId: matchIdRef.current }));
        }
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      socket.onmessage = (event) => {
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(event.data as string) as WsServerMessage;
        } catch {
          return;
        }
        const activeId = matchIdRef.current;
        if (msg.type === 'match:snapshot' && msg.matchId === activeId) {
          handlersRef.current.onSnapshot(msg.detail, msg.viewers);
        } else if (msg.type === 'ball:recorded' && msg.matchId === activeId) {
          handlersRef.current.onBallRecorded(
            msg.ball,
            msg.match,
            msg.overSummaries,
            msg.winProbability,
          );
        } else if (msg.type === 'ball:undone' && msg.matchId === activeId) {
          handlersRef.current.onBallUndone(
            msg.match,
            msg.balls,
            msg.overSummaries,
            msg.winProbability,
          );
        } else if (msg.type === 'match:updated') {
          handlersRef.current.onMatchUpdated(msg.match);
        } else if (msg.type === 'chat:message' && msg.matchId === activeId) {
          handlersRef.current.onChatMessage(msg.message);
        } else if (msg.type === 'presence:count' && msg.matchId === activeId) {
          handlersRef.current.onPresence(msg.viewers);
        }
      };

      socket.onclose = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        if (closedByCleanup) return;
        attempts += 1;
        setStatus('reconnecting');
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempts));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  return { socketStatus: status };
}
