import { useState } from 'react';
import { X } from 'lucide-react';
import { createMatch } from '../lib/api.ts';
import type { MatchDocument, MatchFormat } from '../shared/types.ts';

interface NewMatchModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (match: MatchDocument) => void;
}

export function NewMatchModal({ open, onClose, onCreated }: NewMatchModalProps) {
  const [series, setSeries] = useState('Champions T20 Cup');
  const [matchNumber, setMatchNumber] = useState('1st Match');
  const [format, setFormat] = useState<MatchFormat>('T20');
  const [venue, setVenue] = useState('M. Chinnaswamy Stadium');
  const [city, setCity] = useState('Bengaluru');
  const [homeName, setHomeName] = useState('Mumbai XI');
  const [homeCode, setHomeCode] = useState('MUM');
  const [awayName, setAwayName] = useState('Bengaluru XI');
  const [awayCode, setAwayCode] = useState('BLR');
  const [overs, setOvers] = useState(20);
  const [battingFirst, setBattingFirst] = useState<'home' | 'away'>('home');
  const [startImmediately, setStartImmediately] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!series.trim() || !venue.trim() || !city.trim() || !homeName.trim() || !awayName.trim()) {
      setError('Please complete all required match details.');
      return;
    }
    setSubmitting(true);
    try {
      const { match } = await createMatch({
        series: series.trim(),
        matchNumber: matchNumber.trim() || '1st Match',
        format,
        venue: venue.trim(),
        city: city.trim(),
        maxOversPerInnings: overs,
        homeTeam: { name: homeName.trim(), code: homeCode.trim().toUpperCase(), color: '#0B6E4F' },
        awayTeam: { name: awayName.trim(), code: awayCode.trim().toUpperCase(), color: '#B45309' },
        battingFirst,
        startImmediately,
      });
      onCreated(match);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0E1A15]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Create new match"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#E2E6E3] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E6E3] flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0E1A15]">Create New Match</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new match dialog"
            className="p-1.5 rounded-lg text-[#526059] hover:text-[#0E1A15] hover:bg-[#F5F6F4] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <p className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="nm-series" className="block text-xs font-medium text-[#526059] mb-1">
                Series
              </label>
              <input
                id="nm-series"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
              />
            </div>
            <div>
              <label htmlFor="nm-number" className="block text-xs font-medium text-[#526059] mb-1">
                Match Label
              </label>
              <input
                id="nm-number"
                value={matchNumber}
                onChange={(e) => setMatchNumber(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="nm-format" className="block text-xs font-medium text-[#526059] mb-1">
                Format
              </label>
              <select
                id="nm-format"
                value={format}
                onChange={(e) => {
                  const next = e.target.value as MatchFormat;
                  setFormat(next);
                  setOvers(next === 'T20' ? 20 : next === 'ODI' ? 50 : 90);
                }}
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm bg-white"
              >
                <option value="T20">T20</option>
                <option value="ODI">ODI</option>
                <option value="TEST">Test</option>
              </select>
            </div>
            <div>
              <label htmlFor="nm-overs" className="block text-xs font-medium text-[#526059] mb-1">
                Overs
              </label>
              <input
                id="nm-overs"
                type="number"
                min={1}
                max={90}
                value={overs}
                onChange={(e) => setOvers(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="nm-batfirst" className="block text-xs font-medium text-[#526059] mb-1">
                Bats First
              </label>
              <select
                id="nm-batfirst"
                value={battingFirst}
                onChange={(e) => setBattingFirst(e.target.value as 'home' | 'away')}
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm bg-white"
              >
                <option value="home">Home</option>
                <option value="away">Away</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="nm-venue" className="block text-xs font-medium text-[#526059] mb-1">
                Venue
              </label>
              <input
                id="nm-venue"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
              />
            </div>
            <div>
              <label htmlFor="nm-city" className="block text-xs font-medium text-[#526059] mb-1">
                City
              </label>
              <input
                id="nm-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <div className="col-span-3">
              <label htmlFor="nm-home" className="block text-xs font-medium text-[#526059] mb-1">
                Home Team
              </label>
              <input
                id="nm-home"
                value={homeName}
                onChange={(e) => setHomeName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
              />
            </div>
            <div>
              <label htmlFor="nm-home-code" className="block text-xs font-medium text-[#526059] mb-1">
                Code
              </label>
              <input
                id="nm-home-code"
                value={homeCode}
                maxLength={5}
                onChange={(e) => setHomeCode(e.target.value.toUpperCase())}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <div className="col-span-3">
              <label htmlFor="nm-away" className="block text-xs font-medium text-[#526059] mb-1">
                Away Team
              </label>
              <input
                id="nm-away"
                value={awayName}
                onChange={(e) => setAwayName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
              />
            </div>
            <div>
              <label htmlFor="nm-away-code" className="block text-xs font-medium text-[#526059] mb-1">
                Code
              </label>
              <input
                id="nm-away-code"
                value={awayCode}
                maxLength={5}
                onChange={(e) => setAwayCode(e.target.value.toUpperCase())}
                required
                className="w-full px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm font-mono uppercase"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#0E1A15] cursor-pointer">
            <input
              type="checkbox"
              checked={startImmediately}
              onChange={(e) => setStartImmediately(e.target.checked)}
              className="w-4 h-4 accent-[#0B6E4F]"
            />
            <span>Start match live immediately</span>
          </label>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E2E6E3] text-sm font-medium text-[#526059] hover:text-[#0E1A15] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Match'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
