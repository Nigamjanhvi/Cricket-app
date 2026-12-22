import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  correctCount: number;
}

export interface ChatEntry {
  _id?: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

interface CommunityPanelProps {
  matchId: string;
  currentInnings: 1 | 2;
  oversLimit: number;
  legalBalls: number;
  token: string | null;
  leaderboard: LeaderboardEntry[];
  messages: ChatEntry[];
  mode?: 'both' | 'predict' | 'chat';
  isOffline?: boolean;
  onRequireAuth: () => void;
  onLeaderboardLoaded: (rows: LeaderboardEntry[]) => void;
  onMessagesLoaded: (rows: ChatEntry[]) => void;
}

const BUCKETS = ['0-5', '6-10', '11+'] as const;

export function CommunityPanel({
  matchId,
  currentInnings,
  oversLimit,
  legalBalls,
  token,
  leaderboard,
  messages,
  mode = 'both',
  isOffline = false,
  onRequireAuth,
  onLeaderboardLoaded,
  onMessagesLoaded,
}: CommunityPanelProps) {
  const currentOver = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  const nextPredictableOver = ballsInOver > 0 ? currentOver + 1 : currentOver;
  const isMatchEndingOver = currentInnings === 2 && nextPredictableOver >= oversLimit;
  const defaultTargetInnings =
    nextPredictableOver >= oversLimit && currentInnings === 1 ? 2 : currentInnings;
  const defaultTargetOver =
    nextPredictableOver >= oversLimit && currentInnings === 1 ? 0 : nextPredictableOver;

  const [predBucket, setPredBucket] = useState<'0-5' | '6-10' | '11+'>('6-10');
  const [predNotice, setPredNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [predBusy, setPredBusy] = useState(false);

  const [chatText, setChatText] = useState('');
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);

  useEffect(() => {
    if (isOffline) return;
    fetch(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.leaderboard) onLeaderboardLoaded(data.leaderboard);
      })
      .catch(() => {});

    fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.messages) onMessagesLoaded(data.messages);
      })
      .catch(() => {});
  }, [matchId, isOffline, onLeaderboardLoaded, onMessagesLoaded]);

  const handlePredict = async () => {
    if (!token) {
      onRequireAuth();
      return;
    }
    if (isOffline) {
      setPredNotice({ kind: 'err', text: 'Offline — reconnect to submit predictions.' });
      return;
    }
    setPredBusy(true);
    setPredNotice(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          innings: defaultTargetInnings,
          over: defaultTargetOver,
          bucket: predBucket,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setPredNotice({
        kind: 'ok',
        text: `Locked in "${predBucket}" for Innings ${defaultTargetInnings}, Over ${defaultTargetOver + 1}.`,
      });
    } catch (err) {
      setPredNotice({ kind: 'err', text: (err as Error).message });
    } finally {
      setPredBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    if (isOffline) {
      setChatNotice('Offline — reconnect to send chat messages.');
      return;
    }
    const clean = chatText.trim();
    if (!clean) return;
    setChatBusy(true);
    setChatNotice(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: clean }),
      });
      const data = (await res.json()) as { error?: string; reason?: string };
      if (!res.ok) {
        const msg = data.reason ? `${data.error}: ${data.reason}` : data.error || 'Message rejected';
        throw new Error(msg);
      }
      setChatText('');
    } catch (err) {
      setChatNotice((err as Error).message);
    } finally {
      setChatBusy(false);
    }
  };

  const showPredict = mode === 'both' || mode === 'predict';
  const showChat = mode === 'both' || mode === 'chat';

  return (
    <section className={mode === 'both' ? 'grid grid-cols-1 lg:grid-cols-12 gap-5' : 'space-y-5'}>
      {/* Predictions & Leaderboard */}
      {showPredict && (
      <div className={mode === 'both' ? 'lg:col-span-5 space-y-5' : 'grid grid-cols-1 md:grid-cols-12 gap-5'}>
        <div className={`${mode === 'both' ? '' : 'md:col-span-5'} bg-white border border-[#E2E6E3] rounded-xl p-5 space-y-4`}>
          <div>
            <h2 className="text-sm font-bold text-[#0E1A15]">Predict Next Over</h2>
            <p className="text-xs text-[#526059]">
              {isMatchEndingOver
                ? 'Final over in progress · Predictions reopen next loop'
                : `Innings ${defaultTargetInnings} · Over ${defaultTargetOver + 1} · Exact 10 pts, adjacent 3 pts`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b}
                type="button"
                disabled={isMatchEndingOver}
                onClick={() => setPredBucket(b)}
                className={`py-2.5 rounded-lg border font-mono text-sm font-semibold transition-colors ${
                  isMatchEndingOver
                    ? 'bg-[#F5F6F4] text-[#94A39B] border-[#E2E6E3] cursor-not-allowed'
                    : predBucket === b
                      ? 'bg-[#0E1A15] text-white border-[#0E1A15] cursor-pointer'
                      : 'bg-[#F5F6F4] text-[#0E1A15] border-[#E2E6E3] hover:bg-[#EBEEEC] cursor-pointer'
                }`}
              >
                {b}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={predBusy || isMatchEndingOver}
            onClick={handlePredict}
            className="w-full py-2.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {isMatchEndingOver
              ? 'Waiting for next match loop'
              : token
                ? predBusy
                  ? 'Submitting...'
                  : `Submit "${predBucket}" Prediction`
                : 'Sign In to Predict'}
          </button>

          {predNotice && (
            <p
              className={`text-xs ${
                predNotice.kind === 'ok' ? 'text-[#0B6E4F]' : 'text-[#B91C1C]'
              }`}
            >
              {predNotice.text}
            </p>
          )}
        </div>

        <div className={`${mode === 'both' ? '' : 'md:col-span-7'} bg-white border border-[#E2E6E3] rounded-xl overflow-hidden`}>
          <div className="px-5 py-3.5 border-b border-[#E2E6E3]">
            <h2 className="text-sm font-bold text-[#0E1A15]">Leaderboard</h2>
          </div>
          {leaderboard.length === 0 ? (
            <p className="p-5 text-xs text-[#526059]">
              Points update automatically after each completed over.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#EEF1EF] text-xs text-[#526059]">
                  <th className="text-left px-5 py-2">Fan</th>
                  <th className="text-right px-3 py-2">Exact</th>
                  <th className="text-right px-5 py-2">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1EF]">
                {leaderboard.map((row) => (
                  <tr key={row.userId}>
                    <td className="px-5 py-2 font-medium text-[#0E1A15]">{row.name}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-[#526059] tabular-nums">
                      {row.correctCount}
                    </td>
                    <td className="px-5 py-2 text-right font-mono font-semibold text-[#0B6E4F] tabular-nums">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      )}

      {/* Moderated Live Chat */}
      {showChat && (
      <div className={`${mode === 'both' ? 'lg:col-span-7' : ''} bg-white border border-[#E2E6E3] rounded-xl flex flex-col overflow-hidden`}>
        <div className="px-5 py-3.5 border-b border-[#E2E6E3]">
          <h2 className="text-sm font-bold text-[#0E1A15]">Fan Chat</h2>
          <p className="text-xs text-[#526059]">
            Live moderated room · Max 5 messages per 10 seconds
          </p>
        </div>

        <div className="flex-1 p-4 space-y-2.5 max-h-80 overflow-y-auto bg-[#FAFBF9]">
          {messages.length === 0 ? (
            <p className="text-xs text-[#526059] text-center py-8">
              No messages yet. Sign in and join the match conversation.
            </p>
          ) : (
            messages.map((m, idx) => (
              <div
                key={m._id ?? `${m.userId}-${m.createdAt}-${idx}`}
                className="bg-white border border-[#EEF1EF] rounded-lg px-3.5 py-2"
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="text-xs font-semibold text-[#0E1A15]">{m.userName}</span>
                  <span className="font-mono text-[11px] text-[#526059] tabular-nums">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-sm text-[#0E1A15]">{m.text}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSendChat} className="p-4 border-t border-[#E2E6E3] space-y-2">
          {chatNotice && <p className="text-xs text-[#B91C1C]">{chatNotice}</p>}
          <div className="flex gap-2">
            <label htmlFor="live-chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="live-chat-input"
              type="text"
              maxLength={300}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={token ? 'Say something about the over...' : 'Sign in to chat'}
              className="flex-1 px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
            />
            <button
              type="submit"
              disabled={chatBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{token ? 'Send' : 'Sign In'}</span>
            </button>
          </div>
        </form>
      </div>
      )}
    </section>
  );
}
