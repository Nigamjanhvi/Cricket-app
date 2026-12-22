import { useState } from 'react';
import { Undo2, X } from 'lucide-react';
import { ballsToOvers } from '../shared/cricketEngine.ts';
import type { ExtraType, MatchDocument, RecordBallInput, WicketKind } from '../shared/types.ts';

interface ScorerDrawerProps {
  open: boolean;
  match: MatchDocument | null;
  onClose: () => void;
  onRecordBall: (input: RecordBallInput) => Promise<void>;
  onUndoBall: () => Promise<void>;
  onStartSecondInnings: () => Promise<void>;
}

export function ScorerDrawer({
  open,
  match,
  onClose,
  onRecordBall,
  onUndoBall,
  onStartSecondInnings,
}: ScorerDrawerProps) {
  const [extraType, setExtraType] = useState<ExtraType>('none');
  const [isWicket, setIsWicket] = useState(false);
  const [wicketKind, setWicketKind] = useState<WicketKind>('caught');
  const [fielder, setFielder] = useState('');
  const [bowlerOverride, setBowlerOverride] = useState('');
  const [commentary, setCommentary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !match) return null;

  const activeInn = match.innings[match.currentInningsIndex];
  const bowlingSquad =
    activeInn && match.teams.home.name === activeInn.bowlingTeam
      ? match.teams.home.squad
      : match.teams.away.squad;

  const submitDelivery = async (runs: number) => {
    setBusy(true);
    setError(null);
    try {
      const payload: RecordBallInput = {
        batRuns: extraType === 'wide' || extraType === 'bye' || extraType === 'legbye' ? 0 : runs,
        extraType,
        extraRuns:
          extraType === 'none'
            ? 0
            : extraType === 'wide' || extraType === 'noball'
              ? 1 + (extraType === 'wide' ? runs : 0)
              : Math.max(1, runs),
        isWicket,
        wicketKind: isWicket ? wicketKind : 'none',
        fielder: isWicket && fielder.trim() ? fielder.trim() : null,
        bowlerName: bowlerOverride.trim() || activeInn?.currentBowler || null,
        commentary: commentary.trim() || undefined,
        idempotencyKey: `${match.matchId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      };
      await onRecordBall(payload);
      setExtraType('none');
      setIsWicket(false);
      setFielder('');
      setCommentary('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    setBusy(true);
    setError(null);
    try {
      await onUndoBall();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canScore = match.status !== 'completed' && match.status !== 'innings_break';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0E1A15]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Scorer Console"
    >
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-[#E2E6E3] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E2E6E3] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0E1A15]">Scorer Console</h2>
            <p className="text-xs text-[#526059]">
              {match.teams.home.code} vs {match.teams.away.code} · Authoritative live scoring
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scorer console"
            className="p-2 rounded-lg text-[#526059] hover:text-[#0E1A15] hover:bg-[#F5F6F4] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeInn && (
            <div className="p-4 rounded-xl bg-[#0E1A15] text-white">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-white/75">{activeInn.battingTeam}</span>
                <span className="font-mono text-2xl font-semibold tabular-nums">
                  {activeInn.runs}/{activeInn.wickets}{' '}
                  <span className="text-sm text-white/70">
                    ({ballsToOvers(activeInn.legalBalls)})
                  </span>
                </span>
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-white/15 flex items-center justify-between text-xs text-white/80">
                <span>On strike: {activeInn.striker}*</span>
                <span>Bowler: {bowlerOverride || activeInn.currentBowler}</span>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          {match.status === 'innings_break' && (
            <button
              type="button"
              onClick={onStartSecondInnings}
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold cursor-pointer"
            >
              Start 2nd Innings Chase
            </button>
          )}

          {match.status === 'completed' && (
            <div className="p-4 rounded-lg bg-[#F5F6F4] border border-[#E2E6E3] text-sm text-[#0E1A15]">
              Match complete: {match.resultText}. You can undo the last ball if a correction is needed.
            </div>
          )}

          {canScore && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#526059] mb-2" htmlFor="scorer-bowler">
                  Active Bowler
                </label>
                <select
                  id="scorer-bowler"
                  value={bowlerOverride || activeInn?.currentBowler || ''}
                  onChange={(e) => setBowlerOverride(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm text-[#0E1A15] bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30"
                >
                  {bowlingSquad.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#526059] mb-2">Delivery Type</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'Legal' },
                      { id: 'wide', label: 'Wide' },
                      { id: 'noball', label: 'No Ball' },
                      { id: 'bye', label: 'Bye' },
                      { id: 'legbye', label: 'Leg Bye' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setExtraType(item.id)}
                      className={`py-2 px-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        extraType === item.id
                          ? 'bg-[#0E1A15] text-white border-[#0E1A15]'
                          : 'bg-white text-[#526059] border-[#E2E6E3] hover:text-[#0E1A15]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-[#0E1A15] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isWicket}
                    onChange={(e) => setIsWicket(e.target.checked)}
                    className="w-4 h-4 accent-[#B91C1C]"
                  />
                  <span>Wicket on this delivery</span>
                </label>

                {isWicket && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <select
                      aria-label="Dismissal kind"
                      value={wicketKind}
                      onChange={(e) => setWicketKind(e.target.value as WicketKind)}
                      className="px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm bg-white"
                    >
                      <option value="caught">Caught</option>
                      <option value="bowled">Bowled</option>
                      <option value="lbw">LBW</option>
                      <option value="run_out">Run Out</option>
                      <option value="stumped">Stumped</option>
                      <option value="hit_wicket">Hit Wicket</option>
                    </select>
                    <input
                      type="text"
                      value={fielder}
                      onChange={(e) => setFielder(e.target.value)}
                      placeholder="Fielder (optional)"
                      className="px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#526059] mb-2" htmlFor="scorer-note">
                  Commentary Note (optional)
                </label>
                <input
                  id="scorer-note"
                  type="text"
                  value={commentary}
                  onChange={(e) => setCommentary(e.target.value)}
                  maxLength={240}
                  placeholder="Describe the shot or delivery..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm text-[#0E1A15]"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#526059] mb-2">
                  Record Runs &amp; Broadcast
                </span>
                <div className="grid grid-cols-3 gap-2.5">
                  {[0, 1, 2, 3, 4, 6].map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={busy}
                      onClick={() => submitDelivery(r)}
                      className={`h-14 rounded-xl font-mono text-lg font-semibold transition-colors cursor-pointer disabled:opacity-60 border ${
                        isWicket
                          ? 'bg-[#B91C1C] hover:bg-[#991B1B] text-white border-[#B91C1C]'
                          : r === 6
                            ? 'bg-[#0B6E4F] hover:bg-[#08573E] text-white border-[#0B6E4F]'
                            : r === 4
                              ? 'bg-[#B45309] hover:bg-[#92400E] text-white border-[#B45309]'
                              : 'bg-[#F5F6F4] hover:bg-[#E7ECE8] text-[#0E1A15] border-[#E2E6E3]'
                      }`}
                    >
                      {isWicket ? `W+${r}` : r}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#E2E6E3] bg-[#FAFBF9] flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleUndo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E2E6E3] bg-white hover:bg-[#F5F6F4] text-sm font-medium text-[#0E1A15] disabled:opacity-50 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
            <span>Undo Last Ball</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[#526059] hover:text-[#0E1A15] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
