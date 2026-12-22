import { useState } from 'react';
import {
  ballsToOvers,
  formatEconomy,
  formatStrikeRate,
} from '../shared/cricketEngine.ts';
import type { MatchDocument } from '../shared/types.ts';

interface ScorecardTabProps {
  match: MatchDocument;
}

export function ScorecardTab({ match }: ScorecardTabProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(match.currentInningsIndex);
  const innings = match.innings[Math.min(selectedIdx, match.innings.length - 1)];

  if (!innings) {
    return (
      <div className="bg-white border border-[#E2E6E3] rounded-xl p-10 text-center">
        <p className="text-sm text-[#526059]">Scorecard will appear once the match begins.</p>
      </div>
    );
  }

  const orderedBatters = [...innings.batters].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-5">
      {match.innings.length > 1 && (
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EBEEEC]">
          {match.innings.map((inn, idx) => (
            <button
              key={inn.inningsNumber}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedIdx === idx
                  ? 'bg-white text-[#0E1A15] shadow-xs'
                  : 'text-[#526059] hover:text-[#0E1A15]'
              }`}
            >
              {inn.battingTeam} · {inn.runs}/{inn.wickets}
            </button>
          ))}
        </div>
      )}

      {/* Batting Table */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E6E3] flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-[#0E1A15]">
            {innings.battingTeam} Batting
          </h3>
          <span className="font-mono text-xs font-semibold text-[#0E1A15] tabular-nums">
            {innings.runs}/{innings.wickets} ({ballsToOvers(innings.legalBalls)} ov)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[#EEF1EF] text-xs font-medium text-[#526059]">
                <th className="text-left px-5 py-2.5">Batter</th>
                <th className="text-left px-3 py-2.5">Dismissal</th>
                <th className="text-right px-3 py-2.5 w-14">R</th>
                <th className="text-right px-3 py-2.5 w-14">B</th>
                <th className="text-right px-3 py-2.5 w-12">4s</th>
                <th className="text-right px-3 py-2.5 w-12">6s</th>
                <th className="text-right px-5 py-2.5 w-16">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EF]">
              {orderedBatters.map((b) => {
                const isAtCrease =
                  !innings.isComplete &&
                  !b.isOut &&
                  (b.name === innings.striker || b.name === innings.nonStriker);
                return (
                  <tr key={b.name} className="hover:bg-[#F8FAF8] transition-colors">
                    <td className="px-5 py-2.5 font-medium text-[#0E1A15] whitespace-nowrap">
                      {b.name}
                      {isAtCrease && b.name === innings.striker ? ' *' : ''}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#526059]">
                      {b.isOut ? b.dismissalText : isAtCrease ? 'batting' : 'not out'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#0E1A15] tabular-nums">
                      {b.runs}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                      {b.balls}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                      {b.fours}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                      {b.sixes}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                      {formatStrikeRate(b.runs, b.balls)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-[#E2E6E3] flex flex-wrap items-center justify-between gap-2 text-xs text-[#526059] bg-[#FAFBF9]">
          <span>
            Extras: <strong className="font-mono text-[#0E1A15]">{innings.extras.total}</strong> (w{' '}
            {innings.extras.wides}, nb {innings.extras.noBalls}, b {innings.extras.byes}, lb{' '}
            {innings.extras.legByes})
          </span>
          {innings.fallOfWickets.length > 0 && (
            <span className="tabular-nums">
              FoW:{' '}
              {innings.fallOfWickets
                .map((f) => `${f.wicketNumber}-${f.score} (${f.batter}, ${f.overs})`)
                .join(' · ')}
            </span>
          )}
        </div>
      </div>

      {/* Bowling Table */}
      <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E6E3]">
          <h3 className="text-sm font-semibold text-[#0E1A15]">
            {innings.bowlingTeam} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[#EEF1EF] text-xs font-medium text-[#526059]">
                <th className="text-left px-5 py-2.5">Bowler</th>
                <th className="text-right px-3 py-2.5 w-16">O</th>
                <th className="text-right px-3 py-2.5 w-12">M</th>
                <th className="text-right px-3 py-2.5 w-14">R</th>
                <th className="text-right px-3 py-2.5 w-12">W</th>
                <th className="text-right px-3 py-2.5 w-14">Dots</th>
                <th className="text-right px-5 py-2.5 w-16">ECON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1EF]">
              {innings.bowlers.map((bw) => (
                <tr key={bw.name} className="hover:bg-[#F8FAF8] transition-colors">
                  <td className="px-5 py-2.5 font-medium text-[#0E1A15] whitespace-nowrap">
                    {bw.name}
                    {!innings.isComplete && bw.name === innings.currentBowler ? ' *' : ''}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#0E1A15] tabular-nums">
                    {ballsToOvers(bw.legalBalls)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                    {bw.maidens}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                    {bw.runsConceded}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#0E1A15] tabular-nums">
                    {bw.wickets}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                    {bw.dots}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono text-[#526059] tabular-nums">
                    {formatEconomy(bw.runsConceded, bw.legalBalls)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
