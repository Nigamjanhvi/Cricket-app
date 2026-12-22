import { ballsToOvers, formatRunRate } from '../shared/cricketEngine.ts';
import type { MatchDocument } from '../shared/types.ts';

interface MatchSwitcherProps {
  matches: MatchDocument[];
  selectedMatchId: string | null;
  onSelect: (matchId: string) => void;
}

function statusLabel(status: MatchDocument['status']): string {
  if (status === 'live') return 'Live';
  if (status === 'innings_break') return 'Innings Break';
  if (status === 'upcoming') return 'Upcoming';
  return 'Final';
}

export function MatchSwitcher({ matches, selectedMatchId, onSelect }: MatchSwitcherProps) {
  if (matches.length === 0) return null;

  const gridCols =
    matches.length === 1
      ? 'grid-cols-1 max-w-md'
      : matches.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : matches.length === 3
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <div
      aria-label="Match switcher"
      className={`grid ${gridCols} gap-3`}
    >
      {matches.map((match) => {
        const isActive = match.matchId === selectedMatchId;
        const activeInn = match.innings[match.currentInningsIndex];
        const firstInn = match.innings[0];
        const scoreLine =
          match.status === 'upcoming'
            ? `Starts ${new Date(match.startTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
            : activeInn
              ? `${activeInn.runs}/${activeInn.wickets} (${ballsToOvers(activeInn.legalBalls)})`
              : '0/0 (0.0)';

        const homeIsActive = activeInn?.battingTeam === match.teams.home.name;
        const awayIsActive = activeInn?.battingTeam === match.teams.away.name;

        return (
          <button
            key={match.matchId}
            type="button"
            onClick={() => onSelect(match.matchId)}
            className={`text-left p-4 rounded-xl border transition-colors cursor-pointer bg-white ${
              isActive
                ? 'border-[#0B6E4F] ring-1 ring-[#0B6E4F]/20'
                : 'border-[#E2E6E3] hover:border-[#0E1A15]/25'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[#526059] mb-2.5">
              <span className="truncate">
                {match.format} · {match.matchNumber}
              </span>
              <span
                className={`font-semibold whitespace-nowrap shrink-0 ${
                  match.status === 'live'
                    ? 'text-[#0B6E4F]'
                    : match.status === 'innings_break'
                      ? 'text-[#B45309]'
                      : 'text-[#526059]'
                }`}
              >
                {statusLabel(match.status)}
              </span>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm ${
                    homeIsActive ? 'font-bold text-[#0E1A15]' : 'font-medium text-[#526059]'
                  }`}
                >
                  {match.teams.home.code}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#0E1A15]">
                  {match.status === 'upcoming'
                    ? '—'
                    : homeIsActive
                      ? scoreLine
                      : match.innings.length > 1
                        ? `${firstInn.runs}/${firstInn.wickets} (${ballsToOvers(firstInn.legalBalls)})`
                        : 'Yet to bat'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm ${
                    awayIsActive ? 'font-bold text-[#0E1A15]' : 'font-medium text-[#526059]'
                  }`}
                >
                  {match.teams.away.code}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#0E1A15]">
                  {match.status === 'upcoming'
                    ? '—'
                    : awayIsActive
                      ? scoreLine
                      : match.innings.length > 1 && firstInn.battingTeam === match.teams.away.name
                        ? `${firstInn.runs}/${firstInn.wickets} (${ballsToOvers(firstInn.legalBalls)})`
                        : 'Yet to bat'}
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-xs text-[#526059] truncate">
              {match.status === 'upcoming'
                ? `${match.venue}, ${match.city}`
                : match.resultText || `CRR ${formatRunRate(activeInn?.runs ?? 0, activeInn?.legalBalls ?? 0)}`}
            </p>
          </button>
        );
      })}
    </div>
  );
}
