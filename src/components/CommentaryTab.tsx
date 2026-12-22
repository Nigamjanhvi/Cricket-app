import { useState } from 'react';
import type { BallEventDocument, MatchDocument } from '../shared/types.ts';

interface CommentaryTabProps {
  match: MatchDocument;
  balls: BallEventDocument[];
}

type BallFilter = 'all' | 'boundaries' | 'wickets';

function badgeStyle(ball: BallEventDocument): string {
  if (ball.isWicket) return 'bg-[#B91C1C] text-white';
  if (ball.isSix) return 'bg-[#0B6E4F] text-white';
  if (ball.isFour) return 'bg-[#B45309] text-white';
  if (ball.extraType !== 'none') return 'bg-[#F0EFE9] text-[#92400E]';
  return 'bg-[#F1F4F2] text-[#0E1A15]';
}

export function CommentaryTab({ match, balls }: CommentaryTabProps) {
  const [filter, setFilter] = useState<BallFilter>('all');
  const [inningsFilter, setInningsFilter] = useState<0 | 1 | 2>(0);

  const visible = balls.filter((b) => {
    if (inningsFilter !== 0 && b.inningsNumber !== inningsFilter) return false;
    if (filter === 'boundaries' && !b.isFour && !b.isSix) return false;
    if (filter === 'wickets' && !b.isWicket) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Commentary filter"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EBEEEC]"
        >
          {(['all', 'boundaries', 'wickets'] as const).map((key) => {
            const label =
              key === 'all' ? 'All Balls' : key === 'boundaries' ? 'Boundaries' : 'Wickets';
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#0E1A15] shadow-xs'
                    : 'text-[#526059] hover:text-[#0E1A15]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {match.innings.length > 1 && (
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EBEEEC]">
            {[
              { id: 0 as const, label: 'All Innings' },
              { id: 1 as const, label: `${match.innings[0].battingTeam} 1st` },
              { id: 2 as const, label: `${match.innings[1].battingTeam} 2nd` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setInningsFilter(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  inningsFilter === item.id
                    ? 'bg-white text-[#0E1A15] shadow-xs'
                    : 'text-[#526059] hover:text-[#0E1A15]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="bg-white border border-[#E2E6E3] rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-[#0E1A15]">No deliveries match this view</p>
          <p className="mt-1 text-xs text-[#526059]">
            {balls.length === 0
              ? 'Open the Scorer Console to record the opening delivery.'
              : 'Try switching the filter back to All Balls.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E6E3] rounded-xl divide-y divide-[#EEF1EF]">
          {visible.map((ball) => (
            <article key={ball.eventId} className="p-4 flex items-start gap-4">
              <div className="w-12 shrink-0 pt-0.5 text-right">
                <span className="font-mono text-xs font-medium text-[#526059] tabular-nums">
                  {ball.overLabel}
                </span>
              </div>

              <div
                className={`w-10 h-8 rounded-md shrink-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums ${badgeStyle(ball)}`}
              >
                {ball.shortLabel}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm text-[#0E1A15] leading-relaxed">{ball.commentary}</p>
                <p className="mt-1 text-xs text-[#526059] tabular-nums">
                  {ball.bowler} to {ball.batter}
                  <span aria-hidden="true"> · </span>
                  {ball.teamRunsAfter}/{ball.teamWicketsAfter}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
