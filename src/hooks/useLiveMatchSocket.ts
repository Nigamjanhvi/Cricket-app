import { useEffect, useRef, useState } from 'react';
import type {
  BallDoc,
  ChatEntry,
  ConnectionState,
  InningsSummaryEntry,
  LeaderboardEntry,
  Scoreboard,
} from '../types/live.ts';

interface WsEnvelope {
  type: string;
  seq?: number;
  commentary?: string;
  innings?: number;
  highlights?: string[];
  data?: BallDoc | ChatEntry | { resultSummary?: string; target?: number };
  scoreboard?: Scoreboard;
  leaderboard?: LeaderboardEntry[];
}

export interface UseLiveMatchSocketOptions {
  matchId: string;
  initialLastSeq?: number;
  onBall: (ball: BallDoc, scoreboard?: Scoreboard) => void;
  onCommentaryUpdate: (seq: number, commentary: string) => void;
  onWicket: (ball: BallDoc) => void;
  onChat: (msg: ChatEntry) => void;
  onLeaderboardUpdate: (rows: LeaderboardEntry[]) => void;
  onInningsSummary: (payload: {
    scoreboard?: Scoreboard;
    info?: { resultSummary?: string; target?: number };
    summary?: InningsSummaryEntry;
  }) => void;
}

/**
 * Connects to `${wsProtocol}//${window.location.host}/ws?matchId=${matchId}&since=${lastSeq}`.
 * Auto-reconnects with exponential backoff and sends `since=${lastSeq}` for gapless replay.
 */
export function useLiveMatchSocket({
  matchId,
  initialLastSeq = 0,
  onBall,
  onCommentaryUpdate,
  onWicket,
  onChat,
  onLeaderboardUpdate,
  onInningsSummary,
}: UseLiveMatchSocketOptions) {
  const [connectionState, setConnectionState] = useState<ConnectionState>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting',
  );
  const [lastSeq, setLastSeq] = useState<number>(initialLastSeq);
  const lastSeqRef = useRef<number>(initialLastSeq);

  const callbacksRef = useRef({
    onBall,
    onCommentaryUpdate,
    onWicket,
    onChat,
    onLeaderboardUpdate,
    onInningsSummary,
  });
  callbacksRef.current = {
    onBall,
    onCommentaryUpdate,
    onWicket,
    onChat,
    onLeaderboardUpdate,
    onInningsSummary,
  };

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let attempts = 0;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (closed) return;
      if (!navigator.onLine) {
        setConnectionState('offline');
        return;
      }

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${wsProtocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      setConnectionState(attempts === 0 ? 'connecting' : 'reconnecting');

      socket = new WebSocket(url);

      socket.onopen = () => {
        attempts = 0;
        setConnectionState('live');
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as WsEnvelope;
          const cb = callbacksRef.current;

          if (msg.type === 'ball' && msg.data && typeof msg.seq === 'number') {
            const incoming = msg.data as BallDoc;
            if (incoming.seq > lastSeqRef.current) {
              lastSeqRef.current = incoming.seq;
              setLastSeq(incoming.seq);
            }
            cb.onBall(incoming, msg.scoreboard);
          } else if (
            msg.type === 'commentary_update' &&
            typeof msg.seq === 'number' &&
            typeof msg.commentary === 'string'
          ) {
            cb.onCommentaryUpdate(msg.seq, msg.commentary);
          } else if (msg.type === 'wicket_alert' && msg.data) {
            cb.onWicket(msg.data as BallDoc);
          } else if (msg.type === 'chat' && msg.data) {
            cb.onChat(msg.data as ChatEntry);
          } else if (msg.type === 'leaderboard_update' && Array.isArray(msg.leaderboard)) {
            cb.onLeaderboardUpdate(msg.leaderboard);
          } else if (msg.type === 'innings_summary') {
            cb.onInningsSummary({
              scoreboard: msg.scoreboard,
              info: msg.data as { resultSummary?: string; target?: number } | undefined,
              summary:
                typeof msg.innings === 'number' && Array.isArray(msg.highlights)
                  ? { innings: msg.innings, highlights: msg.highlights }
                  : undefined,
            });
          }
        } catch {
          // Ignore malformed frames.
        }
      };

      socket.onclose = () => {
        if (closed) return;
        if (!navigator.onLine) {
          setConnectionState('offline');
          return;
        }
        attempts += 1;
        setConnectionState('reconnecting');
        const delay = Math.min(8000, 500 * Math.pow(1.7, attempts));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    const handleOnline = () => {
      attempts = 0;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      connect();
    };
    const handleOffline = () => {
      setConnectionState('offline');
      socket?.close();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      closed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [matchId]);

  return { connectionState, lastSeq };
}
