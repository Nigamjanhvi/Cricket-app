/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Pause, Play, SkipForward, User as UserIcon, X } from 'lucide-react';
import { AskMatchPanel, type InningsSummaryEntry } from './components/AskMatchPanel.tsx';
import { CommunityPanel, type ChatEntry, type LeaderboardEntry } from './components/CommunityPanel.tsx';

interface Phase1Scoreboard {
  innings: 1 | 2;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: string;
  battingTeam: string;
  target: number | null;
}

interface Phase1Match {
  _id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: string;
  currentInnings: 1 | 2;
  oversLimit: number;
  scoreboard: Phase1Scoreboard;
  inningsSummaries?: InningsSummaryEntry[];
}

interface Phase1Ball {
  matchId: string;
  seq: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  runs: number;
  extrasType: 'none' | 'wide' | 'noball';
  extrasRuns: number;
  isLegalBall: boolean;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string;
  timestamp: string;
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'fan' | 'admin';
}

function ballBadgeText(ball: Phase1Ball): string {
  if (ball.isWicket) return 'W';
  if (ball.extrasType === 'wide') return 'WD';
  if (ball.extrasType === 'noball') return 'NB';
  return String(ball.runs);
}

function ballBadgeClass(ball: Phase1Ball): string {
  if (ball.isWicket) return 'bg-[#B91C1C] text-white';
  if (ball.runs === 6) return 'bg-[#0B6E4F] text-white';
  if (ball.runs === 4) return 'bg-[#B45309] text-white';
  if (ball.extrasType !== 'none') return 'bg-amber-100 text-amber-900';
  return 'bg-[#EEF1EF] text-[#0E1A15]';
}

export default function App() {
  const [match, setMatch] = useState<Phase1Match | null>(null);
  const [balls, setBalls] = useState<Phase1Ball[]>([]);
  const lastSeqRef = useRef(0);

  // Auth held strictly in React memory (never persisted in localStorage).
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [simNotice, setSimNotice] = useState<string | null>(null);
  const [simPaused, setSimPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [wsState, setWsState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatEntry[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummaryEntry[]>([]);

  const fetchMatchAndBalls = useCallback(async () => {
    try {
      const mRes = await fetch('/api/matches');
      if (!mRes.ok) throw new Error('Unable to load matches');
      const mData = (await mRes.json()) as { matches: Phase1Match[] };
      const demo = mData.matches.find((m) => m._id === 'demo') ?? mData.matches[0] ?? null;
      setMatch(demo);
      if (Array.isArray(demo?.inningsSummaries)) {
        setInningsSummaries(demo.inningsSummaries);
      }
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMatchAndBalls();
  }, [fetchMatchAndBalls]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let attempts = 0;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=demo&since=${lastSeqRef.current}`;
      setWsState(attempts === 0 ? 'connecting' : 'reconnecting');

      socket = new WebSocket(url);

      socket.onopen = () => {
        attempts = 0;
        setWsState('connected');
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            seq?: number;
            commentary?: string;
            innings?: number;
            highlights?: string[];
            data?: Phase1Ball | ChatEntry | { resultSummary?: string; target?: number };
            scoreboard?: Phase1Scoreboard;
            leaderboard?: LeaderboardEntry[];
          };

          if (msg.type === 'ball' && msg.data && typeof msg.seq === 'number') {
            const incomingBall = msg.data as Phase1Ball;
            if (incomingBall.seq > lastSeqRef.current) {
              lastSeqRef.current = incomingBall.seq;
            }
            if (msg.scoreboard) {
              setMatch((prev) =>
                prev ? { ...prev, currentInnings: msg.scoreboard!.innings, scoreboard: msg.scoreboard! } : prev,
              );
            }
            setBalls((prev) => {
              if (prev.some((b) => b.seq === incomingBall.seq)) return prev;
              return [incomingBall, ...prev].slice(0, 60);
            });
          } else if (
            msg.type === 'commentary_update' &&
            typeof msg.seq === 'number' &&
            typeof msg.commentary === 'string'
          ) {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary! } : b)),
            );
          } else if (msg.type === 'wicket_alert' && msg.data) {
            const wb = msg.data as Phase1Ball;
            setSimNotice(`WICKET! ${wb.batter} out (${wb.wicketType ?? 'out'}) off ${wb.bowler}.`);
          } else if (msg.type === 'innings_summary') {
            if (msg.scoreboard) {
              setMatch((prev) =>
                prev ? { ...prev, currentInnings: msg.scoreboard!.innings, scoreboard: msg.scoreboard! } : prev,
              );
              const info = msg.data as { resultSummary?: string; target?: number } | undefined;
              if (info?.resultSummary) {
                setSimNotice(`Match finished: ${info.resultSummary}. Starting next loop.`);
              } else if (info?.target) {
                setSimNotice(`Innings break complete. Target set: ${info.target}.`);
              }
            }
            if (typeof msg.innings === 'number' && Array.isArray(msg.highlights)) {
              setInningsSummaries((prev) => [
                ...prev.filter((s) => s.innings !== msg.innings),
                { innings: msg.innings!, highlights: msg.highlights! },
              ]);
            }
          } else if (msg.type === 'leaderboard_update' && Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard);
          } else if (msg.type === 'chat' && msg.data) {
            const incomingChat = msg.data as ChatEntry;
            setChatMessages((prev) => {
              const key = incomingChat._id ?? `${incomingChat.userId}-${incomingChat.createdAt}-${incomingChat.text}`;
              const exists = prev.some(
                (m) => (m._id ?? `${m.userId}-${m.createdAt}-${m.text}`) === key,
              );
              if (exists) return prev;
              return [...prev, incomingChat].slice(-80);
            });
          }
        } catch {
          // Ignore non-JSON frames.
        }
      };

      socket.onclose = () => {
        if (closed) return;
        attempts += 1;
        setWsState('reconnecting');
        const delay = Math.min(6000, 500 * Math.pow(1.6, attempts));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload =
        authMode === 'login'
          ? { email: authEmail.trim(), password: authPassword }
          : { name: authName.trim(), email: authEmail.trim(), password: authPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Authentication failed');
      }
      setToken(data.token);
      setUser(data.user);
      setAuthModalOpen(false);
      setAuthPassword('');
      setSimNotice(null);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSimulateAction = async (action: 'tick' | 'pause' | 'resume') => {
    if (!match || !token) return;
    setSimNotice(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(match._id)}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as {
        error?: string;
        running?: boolean;
        match?: Phase1Match;
        ball?: Phase1Ball;
      };
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      if (action === 'pause') {
        setSimPaused(true);
        setSimNotice('Simulator paused.');
      } else if (action === 'resume') {
        setSimPaused(false);
        setSimNotice('Simulator resumed (1 ball every 3s).');
      } else if (data.match && data.ball) {
        setSimNotice(`Triggered seq #${data.ball.seq}.`);
        await fetchMatchAndBalls();
      }
    } catch (err) {
      setSimNotice((err as Error).message);
    }
  };

  const sb = match?.scoreboard;
  const recentBalls = balls.slice(0, 8).reverse();

  return (
    <div className="min-h-screen bg-[#F5F6F4] text-[#0E1A15] flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E6E3]">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <span
            className="text-lg font-extrabold tracking-tight text-[#0E1A15] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Krikbuzz Live
          </span>

          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-[#526059]">
            <a href="#scoreboard" className="hover:text-[#0E1A15] whitespace-nowrap shrink-0">
              Live Match
            </a>
            <a href="#ask-match" className="hover:text-[#0E1A15] whitespace-nowrap shrink-0">
              Ask the Match
            </a>
            <a href="#community" className="hover:text-[#0E1A15] whitespace-nowrap shrink-0">
              Predictions &amp; Chat
            </a>
            <a href="#ball-feed" className="hover:text-[#0E1A15] whitespace-nowrap shrink-0">
              Ball Feed
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs font-medium text-[#526059] whitespace-nowrap">
                  {user.name} · {user.role === 'admin' ? 'Admin' : 'Fan'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setToken(null);
                    setUser(null);
                    setSimNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E6E3] bg-white hover:bg-[#F5F6F4] text-xs font-semibold text-[#0E1A15] cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div className="p-4 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] text-sm text-[#B91C1C]">
            {error}
          </div>
        )}

        {loading || !match || !sb ? (
          <div className="h-64 rounded-2xl bg-[#0E1A15]/10 animate-pulse" />
        ) : (
          <>
            <section
              id="scoreboard"
              aria-label="Live demo scoreboard"
              className="relative overflow-hidden rounded-2xl bg-[#0E1A15] text-white"
            >
              <img
                src="/src/assets/images/stadium_wankhede_night_1797953586516.jpg"
                alt="Floodlit cricket stadium"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-35"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0B1511] via-[#0B1511]/85 to-[#0B1511]/55"
              />

              <div className="relative z-10 p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-white/80">
                  <span>
                    {match.title} · {match.oversLimit}-Over Loop · Match ID: {match._id}
                  </span>
                  <span className="tabular-nums">
                    {wsState === 'connected'
                      ? simPaused
                        ? 'Connected · Simulator paused'
                        : 'Live · Connected'
                      : 'Reconnecting...'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                  <div>
                    <p className="text-sm text-white/75 mb-1">
                      {sb.battingTeam} · Innings {sb.innings}
                    </p>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <h1 className="font-mono text-4xl sm:text-6xl font-semibold tabular-nums">
                        {sb.runs}/{sb.wickets}
                      </h1>
                      <span className="font-mono text-lg sm:text-2xl text-white/80 tabular-nums">
                        ({sb.oversDisplay}/{match.oversLimit} ov)
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-emerald-200">
                      {sb.target !== null
                        ? `Target: ${sb.target} · Need ${Math.max(0, sb.target - sb.runs)} runs`
                        : `${match.teamA} vs ${match.teamB}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-6 sm:text-right">
                    <div>
                      <p className="text-xs text-white/65">Run Rate</p>
                      <p className="font-mono text-xl font-medium tabular-nums">{sb.runRate}</p>
                    </div>
                    <div>
                      <p className="text-xs text-white/65">Legal Balls</p>
                      <p className="font-mono text-xl font-medium tabular-nums">{sb.legalBalls}</p>
                    </div>
                    <div>
                      <p className="text-xs text-white/65">Latest Seq</p>
                      <p className="font-mono text-xl font-medium tabular-nums">
                        {balls[0]?.seq ?? 0}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-5 border-t border-white/15 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-white/65 mr-1">Recent</span>
                    {recentBalls.length === 0 ? (
                      <span className="text-xs text-white/60">Waiting for next delivery...</span>
                    ) : (
                      recentBalls.map((b) => (
                        <span
                          key={b.seq}
                          title={`seq #${b.seq} (${b.over}.${b.ballInOver}): ${b.bowler} to ${b.batter}`}
                          className={`min-w-7 h-7 px-1.5 rounded-md font-mono text-xs font-semibold inline-flex items-center justify-center tabular-nums ${ballBadgeClass(b)}`}
                        >
                          {ballBadgeText(b)}
                        </span>
                      ))
                    )}
                  </div>

                  {user?.role === 'admin' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSimulateAction('tick')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-xs font-semibold cursor-pointer"
                      >
                        <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                        Bowl Next
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSimulateAction(simPaused ? 'resume' : 'pause')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                      >
                        {simPaused ? (
                          <>
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            Resume
                          </>
                        ) : (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            Pause
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {simNotice && <p className="text-xs text-amber-200">{simNotice}</p>}
              </div>
            </section>

            <AskMatchPanel matchId={match._id} summaries={inningsSummaries} />

            <div id="community">
              <CommunityPanel
                matchId={match._id}
                currentInnings={sb.innings}
                oversLimit={match.oversLimit}
                legalBalls={sb.legalBalls}
                token={token}
                leaderboard={leaderboard}
                messages={chatMessages}
                onRequireAuth={() => {
                  setAuthError(null);
                  setAuthModalOpen(true);
                }}
                onLeaderboardLoaded={setLeaderboard}
                onMessagesLoaded={setChatMessages}
              />
            </div>

            <section id="ball-feed" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#0E1A15]">Ball-by-Ball Stream</h2>
                <span className="text-xs text-[#526059] tabular-nums">
                  {balls.length} deliveries loaded
                </span>
              </div>

              {balls.length === 0 ? (
                <div className="bg-white border border-[#E2E6E3] rounded-xl p-10 text-center text-sm text-[#526059]">
                  Simulator is live. The next delivery will appear here shortly.
                </div>
              ) : (
                <div className="bg-white border border-[#E2E6E3] rounded-xl divide-y divide-[#EEF1EF]">
                  {balls.map((ball) => (
                    <article key={ball.seq} className="p-4 flex items-start gap-4">
                      <span className="w-12 pt-1.5 text-right font-mono text-xs text-[#526059] tabular-nums shrink-0">
                        {ball.over}.{ball.ballInOver}
                      </span>
                      <span
                        className={`w-10 h-8 rounded-md shrink-0 inline-flex items-center justify-center font-mono text-xs font-semibold tabular-nums ${ballBadgeClass(ball)}`}
                      >
                        {ballBadgeText(ball)}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium text-[#0E1A15]">
                          {ball.bowler} to {ball.batter}
                          {ball.isWicket ? ` — Wicket (${ball.wicketType ?? 'out'})` : ''}
                          {ball.extrasType !== 'none' ? ` — ${ball.extrasType} (+${ball.extrasRuns})` : ''}
                          {ball.extrasType === 'none' && !ball.isWicket
                            ? ` — ${ball.runs} run${ball.runs === 1 ? '' : 's'}`
                            : ''}
                        </p>
                        {ball.commentary && (
                          <p className="text-xs text-[#2E3C35] leading-relaxed">{ball.commentary}</p>
                        )}
                        <p className="text-xs text-[#526059] tabular-nums">
                          Innings {ball.innings} · seq #{ball.seq}
                        </p>
                      </div>
                      <span className="pt-1.5 font-mono text-xs text-[#526059] tabular-nums shrink-0">
                        {new Date(ball.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-[#E2E6E3] bg-white mt-12">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#526059]">
          <span>Krikbuzz Live · Real-time cricket match centre</span>
          <span>Live match scoring, accounts, and delivery simulator</span>
        </div>
      </footer>

      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E1A15]/45 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Account sign in"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-[#E2E6E3] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E6E3] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0E1A15]">
                {authMode === 'login' ? 'Sign In' : 'Create Fan Account'}
              </h2>
              <button
                type="button"
                aria-label="Close sign in dialog"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-[#526059] hover:text-[#0E1A15] hover:bg-[#F5F6F4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="p-6 space-y-4">
              <div className="flex gap-1 p-1 rounded-lg bg-[#EBEEEC]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    authMode === 'login' ? 'bg-white text-[#0E1A15]' : 'text-[#526059]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError(null);
                  }}
                  className={`flex-1 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    authMode === 'signup' ? 'bg-white text-[#0E1A15]' : 'text-[#526059]'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              {authError && (
                <p className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]">
                  {authError}
                </p>
              )}

              {authMode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#526059] mb-1">
                    Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#526059] mb-1">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#526059] mb-1">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? 'Please wait...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
