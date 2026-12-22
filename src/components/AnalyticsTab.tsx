import type { MatchDetailResponse } from '../shared/types.ts';

interface AnalyticsTabProps {
  detail: MatchDetailResponse;
}

export function AnalyticsTab({ detail }: AnalyticsTabProps) {
  const { match, overSummaries, winProbability } = detail;
  const inn1 = overSummaries.filter((o) => o.inningsNumber === 1);
  const inn2 = overSummaries.filter((o) => o.inningsNumber === 2);

  if (overSummaries.length === 0) {
    return (
      <div className="bg-white border border-[#E2E6E3] rounded-xl p-10 text-center">
        <p className="text-sm font-medium text-[#0E1A15]">No over data recorded yet</p>
        <p className="mt-1 text-xs text-[#526059]">
          Worm and Manhattan charts populate automatically as deliveries are scored.
        </p>
      </div>
    );
  }

  const maxOvers = Math.max(
    1,
    ...inn1.map((o) => o.overNumber),
    ...inn2.map((o) => o.overNumber),
  );
  const maxCumRuns = Math.max(
    20,
    ...inn1.map((o) => o.cumulativeRuns),
    ...inn2.map((o) => o.cumulativeRuns),
  );
  const maxOverRuns = Math.max(
    6,
    ...inn1.map((o) => o.runs),
    ...inn2.map((o) => o.runs),
  );

  // Worm SVG coordinates
  const W = 640;
  const H = 220;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const toX = (ov: number) => padL + (ov / maxOvers) * innerW;
  const toY = (runs: number) => padT + innerH - (runs / maxCumRuns) * innerH;

  const buildPolyline = (series: typeof inn1) => {
    if (series.length === 0) return '';
    return [`${toX(0)},${toY(0)}`, ...series.map((o) => `${toX(o.overNumber)},${toY(o.cumulativeRuns)}`)].join(' ');
  };

  const activeManhattan = inn2.length > 0 ? inn2 : inn1;
  const activeInnObj = inn2.length > 0 ? match.innings[1] : match.innings[0];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Worm Chart */}
        <div className="lg:col-span-8 bg-white border border-[#E2E6E3] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0E1A15]">Cumulative Score Progression</h3>
              <p className="text-xs text-[#526059]">Over-by-over run worm with wicket markers</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#526059]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[#0B6E4F] inline-block" />
                {match.innings[0]?.battingTeam}
              </span>
              {inn2.length > 0 && match.innings[1] && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-[#B45309] inline-block" />
                  {match.innings[1].battingTeam}
                </span>
              )}
            </div>
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Score worm chart">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = Math.round(maxCumRuns * t);
              const y = toY(val);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#EEF1EF" strokeWidth="1" />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#526059"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {inn1.length > 0 && (
              <>
                <polyline
                  fill="none"
                  stroke="#0B6E4F"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  points={buildPolyline(inn1)}
                />
                {inn1
                  .filter((o) => o.wickets > 0)
                  .map((o) => (
                    <circle
                      key={`w1-${o.overNumber}`}
                      cx={toX(o.overNumber)}
                      cy={toY(o.cumulativeRuns)}
                      r="3.8"
                      fill="#B91C1C"
                    />
                  ))}
              </>
            )}

            {inn2.length > 0 && (
              <>
                <polyline
                  fill="none"
                  stroke="#B45309"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  points={buildPolyline(inn2)}
                />
                {inn2
                  .filter((o) => o.wickets > 0)
                  .map((o) => (
                    <circle
                      key={`w2-${o.overNumber}`}
                      cx={toX(o.overNumber)}
                      cy={toY(o.cumulativeRuns)}
                      r="3.8"
                      fill="#B91C1C"
                      stroke="#FFFFFF"
                      strokeWidth="1"
                    />
                  ))}
              </>
            )}

            <text
              x={W / 2}
              y={H - 6}
              textAnchor="middle"
              fontSize="10"
              fill="#526059"
              fontFamily="DM Sans, sans-serif"
            >
              Overs completed ({maxOvers})
            </text>
          </svg>
        </div>

        {/* Win Probability Snapshot */}
        <div className="lg:col-span-4 bg-white border border-[#E2E6E3] rounded-xl p-5 flex flex-col justify-between gap-5">
          <div>
            <h3 className="text-sm font-semibold text-[#0E1A15]">Win Probability Model</h3>
            <p className="text-xs text-[#526059] mt-0.5">
              Calculated from run rate pressure and wickets in hand
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-sm mb-1.5">
                <span className="font-medium text-[#0E1A15]">{winProbability.battingTeam}</span>
                <span className="font-mono font-semibold text-[#0B6E4F] tabular-nums">
                  {winProbability.battingPct}%
                </span>
              </div>
              <div className="h-2.5 bg-[#EEF1EF] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0B6E4F] transition-all duration-300"
                  style={{ width: `${winProbability.battingPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-sm mb-1.5">
                <span className="font-medium text-[#0E1A15]">{winProbability.bowlingTeam}</span>
                <span className="font-mono font-semibold text-[#B45309] tabular-nums">
                  {winProbability.bowlingPct}%
                </span>
              </div>
              <div className="h-2.5 bg-[#EEF1EF] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#B45309] transition-all duration-300"
                  style={{ width: `${winProbability.bowlingPct}%` }}
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-[#526059] border-t border-[#EEF1EF] pt-3">
            Red markers on the worm chart indicate overs containing at least one wicket.
          </p>
        </div>
      </div>

      {/* Manhattan Runs per Over */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0E1A15]">
              Runs per Over · {activeInnObj?.battingTeam ?? ''}
            </h3>
            <p className="text-xs text-[#526059]">Manhattan over-by-over scoring rhythm</p>
          </div>
          <span className="text-xs text-[#526059] tabular-nums">
            Peak over: {Math.max(...activeManhattan.map((o) => o.runs))} runs
          </span>
        </div>

        <div className="grid grid-flow-col auto-cols-fr gap-1.5 items-end h-36 pt-4 overflow-x-auto">
          {activeManhattan.map((o) => {
            const pct = Math.max(6, Math.round((o.runs / maxOverRuns) * 100));
            return (
              <div key={`${o.inningsNumber}-${o.overNumber}`} className="flex flex-col items-center gap-1 min-w-5 h-full justify-end">
                <span className="font-mono text-[10px] text-[#526059] tabular-nums">{o.runs}</span>
                <div
                  title={`Over ${o.overNumber}: ${o.runs} runs, ${o.wickets} wkt (${o.bowler})`}
                  className={`w-full rounded-t-sm transition-all ${
                    o.wickets > 0 ? 'bg-[#B91C1C]' : 'bg-[#0B6E4F]'
                  }`}
                  style={{ height: `${pct}%` }}
                />
                <span className="font-mono text-[10px] text-[#526059] tabular-nums">
                  {o.overNumber}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
