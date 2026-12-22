import { useState } from 'react';
import { requestAiCommentary, requestAiQuestion, type TacticalSummary } from '../lib/api.ts';

interface AiDeskTabProps {
  matchId: string;
}

export function AiDeskTab({ matchId }: AiDeskTabProps) {
  const [insight, setInsight] = useState<TacticalSummary | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const handleGenerateBrief = async () => {
    setLoadingBrief(true);
    setBriefError(null);
    try {
      const res = await requestAiCommentary(matchId);
      setInsight(res.insight);
    } catch (err) {
      setBriefError((err as Error).message);
    } finally {
      setLoadingBrief(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = question.trim();
    if (clean.length < 3) {
      setAskError('Enter a question of at least 3 characters.');
      return;
    }
    setAsking(true);
    setAskError(null);
    try {
      const res = await requestAiQuestion(matchId, clean);
      setAnswer(res.answer);
    } catch (err) {
      setAskError((err as Error).message);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 bg-white border border-[#E2E6E3] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0E1A15]">Tactical Broadcast Brief</h3>
            <p className="text-xs text-[#526059]">
              On-demand analysis grounded in the live scoreboard and recent deliveries
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateBrief}
            disabled={loadingBrief}
            className="px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {loadingBrief ? 'Generating...' : 'Generate Brief'}
          </button>
        </div>

        {briefError && (
          <div className="p-3.5 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]">
            {briefError}
          </div>
        )}

        {insight ? (
          <div className="space-y-4 pt-2 border-t border-[#EEF1EF]">
            <h4 className="text-lg font-bold text-[#0E1A15]">{insight.headline}</h4>
            <div className="space-y-3 text-sm text-[#0E1A15]">
              <div>
                <p className="text-xs font-medium text-[#526059] mb-1">Phase Assessment</p>
                <p className="leading-relaxed">{insight.phaseAssessment}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#526059] mb-1">Key Matchup</p>
                <p className="leading-relaxed">{insight.keyBattle}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#526059] mb-1">Captain’s Call</p>
                <p className="leading-relaxed">{insight.tacticalCall}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-10 text-center border border-dashed border-[#E2E6E3] rounded-lg">
            <p className="text-sm text-[#526059]">
              Click Generate Brief to analyze momentum, matchups, and death-overs strategy.
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 bg-white border border-[#E2E6E3] rounded-xl p-6 flex flex-col gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0E1A15]">Ask the Analyst</h3>
          <p className="text-xs text-[#526059]">
            Ask questions about the current chase, bowlers, or scoring rate
          </p>
        </div>

        <form onSubmit={handleAsk} className="space-y-3">
          <label className="sr-only" htmlFor="ai-question">
            Match question
          </label>
          <textarea
            id="ai-question"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            placeholder="e.g. What run rate does Australia need from here and who looks most threatening?"
            className="w-full px-3 py-2.5 rounded-lg border border-[#E2E6E3] text-sm text-[#0E1A15] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30 focus:border-[#0B6E4F]"
          />
          <button
            type="submit"
            disabled={asking}
            className="w-full px-4 py-2 rounded-lg bg-[#0E1A15] hover:bg-[#1C2D26] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {asking ? 'Analyzing...' : 'Ask Analyst'}
          </button>
        </form>

        {askError && (
          <div className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]">
            {askError}
          </div>
        )}

        {answer && (
          <div className="p-4 rounded-lg bg-[#F5F7F5] border border-[#E2E6E3] text-sm text-[#0E1A15] leading-relaxed">
            {answer}
          </div>
        )}
      </div>
    </div>
  );
}
