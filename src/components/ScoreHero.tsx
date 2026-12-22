import {
  ballsToOvers,
  formatEconomy,
  formatRunRate,
  formatStrikeRate,
} from '../shared/cricketEngine.ts';
import type { BallEventDocument, MatchDetailResponse } from '../shared/types.ts';
import type { SocketStatus } from '../hooks/useMatchSocket.ts';

interface ScoreHeroProps {
  detail: MatchDetailResponse;
  socketStatus: SocketStatus;
  viewers: number;
  onStartSecondInnings: () => void;
}

function ballChipStyle(ball: BallEventDocument): string {
  if (ball.isWicket) return 'bg-[#B91C1C] text-white border-[#B91C1C]';
  if (ball.isSix) return 'bg-[#0B6E4F] text-white border-[#0B6E4F]';
  if (ball.isFour) return 'bg-[#B45309] text-white border-[#B45309]';
  if (ball.extraType !== 'none') return 'bg-white/15 text-amber-200 border-white/20';
  return 'bg-white/10 text-white/90 border-white/15';
}

export function ScoreHero({
  detail,
  socketStatus,
  viewers,
  onStartSecondInnings,
}: ScoreHeroProps) {
  const { match, balls, winProbability } = detail;
  const activeInn = match.innings[match.currentInningsIndex];
  const firstInn = match.innings[0];

  const crr = formatRunRate(activeInn?.runs ?? 0, activeInn?.legalBalls ?? 0);
  const ballsLeft = activeInn ? Math.max(0, activeInn.maxOvers * 6 - activeInn.legalBalls) : 0;
  const runsNeeded =
    match.currentInningsIndex === 1 && match.target !== null && activeInn
      ? Math.max(0, match.target - activeInn.runs)
      : null;
  const rrr =
    runsNeeded !== null && ballsLeft > 0 ? ((runsNeeded * 6) / ballsLeft).toFixed(2) : null;

  const striker = activeInn?.batters.find((b) => b.name === activeInn.striker);
  const nonStriker = activeInn?.batters.find((b) => b.name === activeInn.nonStriker);
  const bowler = activeInn?.bowlers.find((b) => b.name === activeInn.currentBowler);

  const recentOverBalls = activeInn
    ? balls
        .filter((b) => b.inningsNumber === activeInn.inningsNumber)
        .slice(0, 8)
        .reverse()
    : [];

  return (
    <section
      aria-label="Live scoreboard"
      className="relative overflow-hidden rounded-2xl bg-[#0E1A15] text-white"
    >
      <img
        src={match.heroImage}
        alt={`${match.venue} stadium atmosphere`}
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-35"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#0B1511] via-[#0B1511]/85 to-[#0B1511]/55"
      />

      <div className="relative z-10 p-6 sm:p-8 flex flex-col gap-6">
        {/* Clean unboxed match metadata line */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-white/80">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-white">{match.series}</span>
            <span aria-hidden="true">·</span>
            <span>{match.matchNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{match.format}</span>
            <span aria-hidden="true">·</span>
            <span>
              {match.venue}, {match.city}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-white/75 tabular-nums">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                socketStatus === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            <span>
              {socketStatus === 'connected' ? 'Live feed connected' : 'Reconnecting'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{viewers} watching</span>
          </div>
        </div>

        {/* Main score headline & secondary innings */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="text-sm text-white/75 mb-1">
              {match.status === 'upcoming'
                ? `${match.teams.home.name} vs ${match.teams.away.name}`
                : `${activeInn?.battingTeam ?? ''} · ${
                    match.currentInningsIndex === 0 ? '1st Innings' : '2nd Innings'
                  }`}
            </p>
            {match.status === 'upcoming' ? (
              <h1
                className="text-3xl sm:text-5xl font-bold tracking-tight text-white"
                style={{ textWrap: 'balance' }}
              >
                {match.teams.home.code} vs {match.teams.away.code}
              </h1>
            ) : (
              <div className="flex flex-wrap items-baseline gap-3 sm:gap-4">
                <h1
                  data-testid="hero-score"
                  className="font-mono text-4xl sm:text-6xl font-semibold tracking-tight tabular-nums text-white"
                >
                  {activeInn?.runs ?? 0}/{activeInn?.wickets ?? 0}
                </h1>
                <span className="font-mono text-lg sm:text-2xl text-white/80 tabular-nums">
                  ({ballsToOvers(activeInn?.legalBalls ?? 0)}/{activeInn?.maxOvers ?? match.maxOversPerInnings} ov)
                </span>
              </div>
            )}

            <p className="mt-2.5 text-sm sm:text-base font-medium text-emerald-200">
              {match.resultText || match.toss}
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-6 lg:text-right">
            {match.currentInningsIndex === 1 && firstInn && (
              <div>
                <p className="text-xs text-white/65">{firstInn.battingTeam} 1st</p>
                <p className="font-mono text-lg font-medium tabular-nums text-white/95">
                  {firstInn.runs}/{firstInn.wickets} ({ballsToOvers(firstInn.legalBalls)})
                </p>
              </div>
            )}
            {match.status !== 'upcoming' && (
              <>
                <div>
                  <p className="text-xs text-white/65">CRR</p>
                  <p className="font-mono text-lg font-medium tabular-nums text-white">{crr}</p>
                </div>
                {rrr && (
                  <div>
                    <p className="text-xs text-white/65">RRR</p>
                    <p className="font-mono text-lg font-medium tabular-nums text-amber-200">{rrr}</p>
                  </div>
                )}
                {match.target !== null && (
                  <div>
                    <p className="text-xs text-white/65">Target</p>
                    <p className="font-mono text-lg font-medium tabular-nums text-white">
                      {match.target}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Innings break CTA */}
        {match.status === 'innings_break' && (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/15">
            <p className="text-sm text-amber-100">
              Innings complete. Start the chase to resume live ball-by-ball scoring.
            </p>
            <button
              type="button"
              onClick={onStartSecondInnings}
              className="px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Start 2nd Innings
            </button>
          </div>
        )}

        {/* Active crease & recent balls strip */}
        {match.status !== 'upcoming' && activeInn && (
          <div className="pt-5 border-t border-white/15 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              {striker && (
                <div>
                  <span className="font-semibold text-white">{striker.name}*</span>{' '}
                  <span className="font-mono tabular-nums text-white/85">
                    {striker.runs}({striker.balls})
                  </span>
                  <span className="ml-2 text-xs text-white/60 tabular-nums">
                    SR {formatStrikeRate(striker.runs, striker.balls)}
                  </span>
                </div>
              )}
              {nonStriker && (
                <div>
                  <span className="text-white/85">{nonStriker.name}</span>{' '}
                  <span className="font-mono tabular-nums text-white/75">
                    {nonStriker.runs}({nonStriker.balls})
                  </span>
                </div>
              )}
              {bowler && (
                <div className="text-white/80">
                  <span className="text-white/60">Bowling:</span>{' '}
                  <span className="font-medium text-white">{bowler.name}</span>{' '}
                  <span className="font-mono text-xs tabular-nums">
                    {ballsToOvers(bowler.legalBalls)}-{bowler.maidens}-{bowler.runsConceded}-
                    {bowler.wickets} · ECON {formatEconomy(bowler.runsConceded, bowler.legalBalls)}
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-wrap lg:justify-end items-center gap-1.5">
              <span className="text-xs text-white/65 mr-1.5">Recent</span>
              {recentOverBalls.length === 0 ? (
                <span className="text-xs text-white/60">No deliveries yet</span>
              ) : (
                recentOverBalls.map((b) => (
                  <span
                    key={b.eventId}
                    title={`${b.overLabel}: ${b.commentary}`}
                    className={`min-w-7 h-7 px-1.5 rounded-md border font-mono text-xs font-semibold inline-flex items-center justify-center tabular-nums ${ballChipStyle(b)}`}
                  >
                    {b.shortLabel}
                  </span>
                ))
              )}
            </div>
          </div>
        )}

        {/* Win Probability Bar */}
        {match.status !== 'upcoming' && (
          <div className="pt-2">
            <div className="flex items-center justify-between text-xs text-white/75 mb-1.5 tabular-nums">
              <span>
                {winProbability.battingTeam} {winProbability.battingPct}%
              </span>
              <span>Win probability</span>
              <span>
                {winProbability.bowlingPct}% {winProbability.bowlingTeam}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/15 flex">
              <div
                className="bg-emerald-400 transition-all duration-300"
                style={{ width: `${winProbability.battingPct}%` }}
              />
              <div
                className="bg-amber-400/85 transition-all duration-300"
                style={{ width: `${winProbability.bowlingPct}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
