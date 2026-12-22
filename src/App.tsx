/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  LogOut,
  MessageSquare,
  Pause,
  Play,
  Radio,
  SkipForward,
  Sparkles,
  Trophy,
  User as UserIcon,
  WifiOff,
  X,
} from 'lucide-react';
import { AskMatchPanel } from './components/AskMatchPanel.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CommunityPanel } from './components/CommunityPanel.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { useLiveMatchSocket } from './hooks/useLiveMatchSocket.ts';
import type {
  AuthUser,
  BallDoc,
  ChatEntry,
  ConnectionState,
  InningsSummaryEntry,
  LeaderboardEntry,
  MatchDoc,
  Scoreboard,
} from './types/live.ts';
import {
  clearAuthSession,
  loadAuthSession,
  loadBallsCache,
  loadMatchCache,
  saveAuthSession,
  saveBallsCache,
  saveMatchCache,
} from './utils/offlineCache.ts';

type TabKey = 'commentary' | 'predict' | 'chat' | 'ask';

const TABS: Array<{ key: TabKey; label: string; shortLabel: string; icon: typeof Radio }> = [
  { key: 'commentary', label: 'Commentary Feed', shortLabel: 'Live', icon: Radio },
  { key: 'predict', label: 'Predict & Rank', shortLabel: 'Predict', icon: Trophy },
  { key: 'chat', label: 'Fan Chat', shortLabel: 'Chat', icon: MessageSquare },
  { key: 'ask', label: 'Ask AI', shortLabel: 'Ask AI', icon: Sparkles },
];

function ballBadgeText(ball: BallDoc): string {
  if (ball.isWicket) return 'W';
  if (ball.extrasType === 'wide') return 'WD';
  if (ball.extrasType === 'noball') return 'NB';
  return String(ball.runs);
}

function ballBadgeClass(ball: BallDoc): string {
  if (ball.isWicket) return 'bg-[#B91C1C] text-white';
  if (ball.runs === 6) return 'bg-[#0B6E4F] text-white';
  if (ball.runs === 4) return 'bg-[#B45309] text-white';
  if (ball.extrasType !== 'none') return 'bg-amber-100 text-amber-900';
  return 'bg-[#EEF1EF] text-[#0E1A15]';
}

function statusMeta(state: ConnectionState): { label: string; dotClass: string } {
  if (state === 'live') return { label: 'Live', dotClass: 'bg-emerald-400' };
  if (state === 'offline') return { label: 'Offline', dotClass: 'bg-rose-400' };
  if (state === 'reconnecting') return { label: 'Reconnecting', dotClass: 'bg-amber-300' };
  return { label: 'Connecting', dotClass: 'bg-white/60' };
}

export default function App() {
  const initialMatchCache = useRef(loadMatchCache());
  const initialBallsCache = useRef(loadBallsCache());
  const initialAuth = useRef(loadAuthSession());

  const [match, setMatch] = useState<MatchDoc | null>(initialMatchCache.current?.match ?? null);
  const [balls, setBalls] = useState<BallDoc[]>(initialBallsCache.current);
  const [cachedAt, setCachedAt] = useState<string | null>(initialMatchCache.current?.cachedAt ?? null);
  const [usingOfflineCache, setUsingOfflineCache] = useState(
    () => typeof navigator !== 'undefined' && !navigator.onLine && !!initialMatchCache.current,
  );

  const [activeTab, setActiveTab] = useState<TabKey>('commentary');
  const [token, setToken] = useState<string | null>(initialAuth.current?.token ?? null);
  const [user, setUser] = useState<AuthUser | null>(initialAuth.current?.user ?? null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatEntry[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummaryEntry[]>(
    initialMatchCache.current?.match.inningsSummaries ?? [],
  );

  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [simNotice, setSimNotice] = useState<string | null>(null);
  const [simPaused, setSimPaused] = useState(false);
  const [loading, setLoading] = useState(!initialMatchCache.current);
  const [error, setError] = useState<string | null>(null);

  const showToast = useCallback((title: string, body: string) => {
    setToast({ title, body });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5500);
  }, []);

  const fetchMatch = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = loadMatchCache();
      if (cached) {
        setMatch(cached.match);
        setCachedAt(cached.cachedAt);
        setUsingOfflineCache(true);
        setError(null);
      } else {
        setError('You are offline and no cached scorecard is available yet.');
      }
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/matches');
      if (!res.ok) throw new Error('Unable to load match data');
      const data = (await res.json()) as { matches: MatchDoc[] };
      const demo = data.matches.find((m) => m._id === 'demo') ?? data.matches[0] ?? null;
      if (demo) {
        setMatch(demo);
        saveMatchCache(demo);
        setCachedAt(new Date().toISOString());
        setUsingOfflineCache(false);
        if (Array.isArray(demo.inningsSummaries)) {
          setInningsSummaries(demo.inningsSummaries);
        }
      }
      setError(null);
    } catch (err) {
      const cached = loadMatchCache();
      if (cached) {
        setMatch(cached.match);
        setCachedAt(cached.cachedAt);
        setUsingOfflineCache(true);
        setError(null);
      } else {
        setError((err as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMatch();
  }, [fetchMatch]);

  const handleBall = useCallback((incoming: BallDoc, scoreboard?: Scoreboard) => {
    if (scoreboard) {
      setMatch((prev) => {
        if (!prev) return prev;
        const next: MatchDoc = { ...prev, currentInnings: scoreboard.innings, scoreboard };
        saveMatchCache(next);
        return next;
      });
      setUsingOfflineCache(false);
      setCachedAt(new Date().toISOString());
    }
    setBalls((prev) => {
      if (prev.some((b) => b.seq === incoming.seq)) return prev;
      const next = [incoming, ...prev].slice(0, 60);
      saveBallsCache(next);
      return next;
    });
  }, []);

  const handleCommentaryUpdate = useCallback((seq: number, commentary: string) => {
    setBalls((prev) => {
      const next = prev.map((b) => (b.seq === seq ? { ...b, commentary } : b));
      saveBallsCache(next);
      return next;
    });
  }, []);

  const handleWicket = useCallback(
    (wb: BallDoc) => {
      const summary = `${wb.batter} out (${wb.wicketType ?? 'out'}) b ${wb.bowler}`;
      setSimNotice(`WICKET! ${summary}`);
      if (!wicketAlertsEnabled) return;

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('WICKET — Krikbuzz Live', {
            body: summary,
            icon: '/pwa-192x192.png',
          });
          return;
        } catch {
          // Fall back to in-app toast below.
        }
      }
      showToast('WICKET!', summary);
    },
    [wicketAlertsEnabled, showToast],
  );

  const handleChat = useCallback((incoming: ChatEntry) => {
    setChatMessages((prev) => {
      const key = incoming._id ?? `${incoming.userId}-${incoming.createdAt}-${incoming.text}`;
      if (prev.some((m) => (m._id ?? `${m.userId}-${m.createdAt}-${m.text}`) === key)) {
        return prev;
      }
      return [...prev, incoming].slice(-80);
    });
  }, []);

  const handleInningsSummary = useCallback(
    (payload: {
      scoreboard?: Scoreboard;
      info?: { resultSummary?: string; target?: number };
      summary?: InningsSummaryEntry;
    }) => {
      if (payload.scoreboard) {
        setMatch((prev) => {
          if (!prev) return prev;
          const next: MatchDoc = {
            ...prev,
            currentInnings: payload.scoreboard!.innings,
            scoreboard: payload.scoreboard!,
          };
          saveMatchCache(next);
          return next;
        });
      }
      if (payload.info?.resultSummary) {
        setSimNotice(`Match finished: ${payload.info.resultSummary}. Next loop started.`);
      } else if (payload.info?.target) {
        setSimNotice(`Innings break complete. Target set: ${payload.info.target}.`);
      }
      if (payload.summary) {
        setInningsSummaries((prev) => {
          const updated = [
            ...prev.filter((s) => s.innings !== payload.summary!.innings),
            payload.summary!,
          ];
          setMatch((curr) => {
            if (!curr) return curr;
            const withSummary = { ...curr, inningsSummaries: updated };
            saveMatchCache(withSummary);
            return withSummary;
          });
          return updated;
        });
      }
    },
    [],
  );

  const initialSeq = initialBallsCache.current[0]?.seq ?? 0;
  const { connectionState, lastSeq } = useLiveMatchSocket({
    matchId: 'demo',
    initialLastSeq: initialSeq,
    onBall: handleBall,
    onCommentaryUpdate: handleCommentaryUpdate,
    onWicket: handleWicket,
    onChat: handleChat,
    onLeaderboardUpdate: setLeaderboard,
    onInningsSummary: handleInningsSummary,
  });

  const isOffline = connectionState === 'offline';

  const toggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      showToast('Wicket Alerts', 'Notifications turned off.');
      return;
    }

    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          showToast('Wicket Alerts', 'Browser alerts blocked — showing in-app wicket alerts instead.');
        }
      } catch {
        showToast('Wicket Alerts', 'Using in-app wicket toast alerts.');
      }
    } else if (typeof Notification === 'undefined') {
      showToast('Wicket Alerts', 'Using in-app wicket toast alerts.');
    }

    setWicketAlertsEnabled(true);
    showToast('Wicket Alerts On', 'You will be alerted whenever a wicket falls.');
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
        ball?: BallDoc;
      };
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      if (action === 'pause') {
        setSimPaused(true);
        setSimNotice('Simulator paused.');
      } else if (action === 'resume') {
        setSimPaused(false);
        setSimNotice('Simulator resumed (1 ball every 3s).');
      } else if (data.ball) {
        setSimNotice(`Triggered delivery seq #${data.ball.seq}.`);
      }
    } catch (err) {
      setSimNotice((err as Error).message);
    }
  };

  const sb = match?.scoreboard;
  const recentSix = balls.slice(0, 6).reverse();
  const status = statusMeta(connectionState);

  return (
    <div className="min-h-screen bg-[#F5F6F4] text-[#0E1A15] flex flex-col pb-16 md:pb-0">
      {/* Sticky Top Bar + Compact Live Scoreboard */}
      <header className="sticky top-0 z-30 bg-[#0E1A15] text-white border-b border-white/10">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="text-base sm:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Krikbuzz Live
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-white/85 whitespace-nowrap">
              <span className={`w-2 h-2 rounded-full ${status.dotClass}`} aria-hidden="true" />
              {status.label}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleWicketAlerts}
              aria-pressed={wicketAlertsEnabled}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                wicketAlertsEnabled
                  ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                  : 'bg-white/10 border-white/20 text-white hover:bg-white/20'
              }`}
            >
              {wicketAlertsEnabled ? (
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Wicket Alerts</span>
            </button>

            <PWAInstallButton />

            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden md:inline text-xs text-white/80 whitespace-nowrap">
                  {user.name} · {user.role === 'admin' ? 'Admin' : 'Fan'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearAuthSession();
                    setToken(null);
                    setUser(null);
                  }}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Sticky Live Scoreboard Strip */}
        {sb && match && (
          <div
            aria-live="polite"
            className="border-t border-white/10 bg-[#0B1511]/95 backdrop-blur-sm"
          >
            <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
                <span className="text-xs text-white/70 truncate">
                  {match.teamA} vs {match.teamB} · {sb.battingTeam} (Inn {sb.innings})
                </span>
                <span className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums">
                  {sb.runs}/{sb.wickets}
                </span>
                <span className="font-mono text-sm text-white/80 tabular-nums">
                  ({sb.oversDisplay}/{match.oversLimit})
                </span>
                <span className="font-mono text-xs text-emerald-300 tabular-nums">
                  RR {sb.runRate}
                  {sb.target !== null ? ` · Target ${sb.target}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-white/60 mr-0.5">Last 6</span>
                {recentSix.length === 0 ? (
                  <span className="text-xs text-white/50">Waiting...</span>
                ) : (
                  recentSix.map((b) => (
                    <span
                      key={b.seq}
                      title={`${b.over}.${b.ballInOver}: ${b.bowler} to ${b.batter}`}
                      className={`min-w-7 h-7 px-1 rounded-md font-mono text-xs font-semibold inline-flex items-center justify-center tabular-nums ${ballBadgeClass(b)}`}
                    >
                      {ballBadgeText(b)}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Offline Cached View Banner */}
      {(isOffline || usingOfflineCache) && (
        <div
          role="status"
          className="bg-amber-50 border-b border-amber-200 text-amber-900"
        >
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 text-xs font-medium">
            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Offline Cached View — Showing the last saved scorecard and up to 30 deliveries
              {cachedAt ? ` from ${new Date(cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.
            </span>
          </div>
        </div>
      )}

      {/* Admin Simulator Controls Bar */}
      {user?.role === 'admin' && match && (
        <div className="bg-white border-b border-[#E2E6E3]">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#526059]">
              Admin Controls · Match ID: {match._id} · seq #{lastSeq}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isOffline}
                onClick={() => handleSimulateAction('tick')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                Bowl Next
              </button>
              <button
                type="button"
                disabled={isOffline}
                onClick={() => handleSimulateAction(simPaused ? 'resume' : 'pause')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E6E3] bg-white hover:bg-[#F5F6F4] text-[#0E1A15] text-xs font-semibold cursor-pointer disabled:opacity-50"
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
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {error && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] text-sm text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        {simNotice && (
          <div className="px-4 py-2.5 rounded-xl border border-[#0B6E4F]/20 bg-white text-xs font-medium text-[#0E1A15] flex items-center justify-between gap-2">
            <span>{simNotice}</span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setSimNotice(null)}
              className="text-[#526059] hover:text-[#0E1A15] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Desktop Tab Navigation */}
        <div
          role="tablist"
          aria-label="Match centre sections"
          className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-[#EBEEEC] w-fit"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#0E1A15] shadow-sm'
                    : 'text-[#526059] hover:text-[#0E1A15]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {loading || !match || !sb ? (
          <div className="space-y-4">
            <div className="h-44 rounded-2xl bg-[#0E1A15]/10 animate-pulse" />
            <div className="h-24 rounded-xl bg-[#0E1A15]/10 animate-pulse" />
            <div className="h-24 rounded-xl bg-[#0E1A15]/10 animate-pulse" />
          </div>
        ) : (
          <div role="tabpanel" className="space-y-5">
            {activeTab === 'commentary' && (
              <>
                <section
                  aria-label="Match banner"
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
                    className="absolute inset-0 bg-gradient-to-r from-[#0B1511] via-[#0B1511]/85 to-[#0B1511]/55"
                  />
                  <div className="relative z-10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <p className="text-xs text-white/75">
                        {match.title} · {match.oversLimit}-Over Loop
                      </p>
                      <h1
                        className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {match.title}
                      </h1>
                      <p className="mt-1 text-sm text-emerald-200 tabular-nums">
                        {sb.battingTeam} batting · Innings {sb.innings}
                        {sb.target !== null
                          ? ` · Need ${Math.max(0, sb.target - sb.runs)} runs from ${Math.max(0, match.oversLimit * 6 - sb.legalBalls)} balls`
                          : ` · Run Rate ${sb.runRate}`}
                      </p>
                    </div>
                    <div className="flex gap-5 font-mono tabular-nums text-xs sm:text-sm text-white/85">
                      <div>
                        <p className="text-white/60 text-[11px]">Legal Balls</p>
                        <p className="text-lg font-medium">{sb.legalBalls}</p>
                      </div>
                      <div>
                        <p className="text-white/60 text-[11px]">Latest Seq</p>
                        <p className="text-lg font-medium">{balls[0]?.seq ?? lastSeq}</p>
                      </div>
                    </div>
                  </div>
                </section>

                <section id="ball-feed" aria-live="polite" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#0E1A15]">Ball-by-Ball Commentary</h2>
                    <span className="text-xs text-[#526059] tabular-nums">
                      {balls.length} deliveries
                    </span>
                  </div>

                  {balls.length === 0 ? (
                    <div className="bg-white border border-[#E2E6E3] rounded-xl p-10 text-center text-sm text-[#526059]">
                      Waiting for the next live delivery from the simulator...
                    </div>
                  ) : (
                    <div className="bg-white border border-[#E2E6E3] rounded-xl divide-y divide-[#EEF1EF]">
                      {balls.map((ball) => (
                        <article key={ball.seq} className="p-4 flex items-start gap-3.5">
                          <span className="w-10 pt-1.5 text-right font-mono text-xs text-[#526059] tabular-nums shrink-0">
                            {ball.over}.{ball.ballInOver}
                          </span>
                          <span
                            className={`w-9 h-8 rounded-md shrink-0 inline-flex items-center justify-center font-mono text-xs font-semibold tabular-nums ${ballBadgeClass(ball)}`}
                          >
                            {ballBadgeText(ball)}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-semibold text-[#0E1A15]">
                              {ball.bowler} to {ball.batter}
                              {ball.isWicket ? ` — Wicket (${ball.wicketType ?? 'out'})` : ''}
                              {ball.extrasType !== 'none'
                                ? ` — ${ball.extrasType} (+${ball.extrasRuns})`
                                : ''}
                              {ball.extrasType === 'none' && !ball.isWicket
                                ? ` — ${ball.runs} run${ball.runs === 1 ? '' : 's'}`
                                : ''}
                            </p>
                            {ball.commentary && (
                              <p className="text-sm text-[#2E3C35] leading-relaxed">
                                {ball.commentary}
                              </p>
                            )}
                            <p className="text-xs text-[#526059] tabular-nums">
                              Innings {ball.innings} · seq #{ball.seq}
                            </p>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}

            {activeTab === 'predict' && (
              <CommunityPanel
                mode="predict"
                isOffline={isOffline}
                matchId={match._id}
                currentInnings={sb.innings}
                oversLimit={match.oversLimit}
                legalBalls={sb.legalBalls}
                token={token}
                leaderboard={leaderboard}
                messages={chatMessages}
                onRequireAuth={() => setAuthModalOpen(true)}
                onLeaderboardLoaded={setLeaderboard}
                onMessagesLoaded={setChatMessages}
              />
            )}

            {activeTab === 'chat' && (
              <CommunityPanel
                mode="chat"
                isOffline={isOffline}
                matchId={match._id}
                currentInnings={sb.innings}
                oversLimit={match.oversLimit}
                legalBalls={sb.legalBalls}
                token={token}
                leaderboard={leaderboard}
                messages={chatMessages}
                onRequireAuth={() => setAuthModalOpen(true)}
                onLeaderboardLoaded={setLeaderboard}
                onMessagesLoaded={setChatMessages}
              />
            )}

            {activeTab === 'ask' && (
              <AskMatchPanel
                matchId={match._id}
                summaries={inningsSummaries}
                isOffline={isOffline}
              />
            )}
          </div>
        )}
      </main>

      <footer className="hidden md:block border-t border-[#E2E6E3] bg-white mt-10">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#526059]">
          <span>Krikbuzz Live · Real-time cricket match centre</span>
          <span>Live scoring, predictions, moderated chat &amp; offline PWA scorecard</span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        role="tablist"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-[#E2E6E3] grid grid-cols-4 h-16"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer ${
                active ? 'text-[#0B6E4F]' : 'text-[#526059]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span className="truncate max-w-full px-1">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* In-App Toast Fallback for Wicket Alerts */}
      {toast && (
        <div
          role="status"
          aria-live="assertive"
          className="fixed top-20 right-4 z-50 w-72 max-w-[calc(100vw-2rem)] bg-[#0E1A15] text-white rounded-xl border border-white/15 shadow-2xl p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-rose-300">{toast.title}</p>
              <p className="mt-0.5 text-sm text-white/90">{toast.body}</p>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="text-white/60 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(nextToken, nextUser) => {
          saveAuthSession(nextToken, nextUser);
          setToken(nextToken);
          setUser(nextUser);
        }}
      />
    </div>
  );
}
