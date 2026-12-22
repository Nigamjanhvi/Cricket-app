import { useState } from 'react';
import { HelpCircle, Send } from 'lucide-react';

export interface InningsSummaryEntry {
  innings: number;
  highlights: string[];
  generatedAt?: string;
}

interface AskMatchPanelProps {
  matchId: string;
  summaries: InningsSummaryEntry[];
}

const SAMPLE_QUESTIONS = [
  'Who has scored the most runs in this innings?',
  'What is the current partnership and run rate?',
  'How many wickets fell in the last 12 balls?',
  'What is the weather at the stadium?',
];

export function AskMatchPanel({ matchId, summaries }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [askedQuestion, setAskedQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submitQuestion = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setBusy(true);
    setError(null);
    setAskedQuestion(clean);
    setAnswer(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok || !data.answer) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      setAnswer(data.answer);
      setQuestion('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const latestSummaries = [...summaries].sort((a, b) => b.innings - a.innings).slice(0, 2);

  return (
    <section id="ask-match" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 bg-white border border-[#E2E6E3] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-[#0E1A15] inline-flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4 text-[#0B6E4F]" aria-hidden="true" />
            Ask the Match
          </h2>
          <p className="text-xs text-[#526059]">
            Grounded strictly in live match ball data. Questions outside match stats are refused.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a match statistics question
          </label>
          <input
            id="ask-match-input"
            type="text"
            maxLength={400}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about batters, bowlers, run rate, or last 12 balls..."
            className="flex-1 px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busy ? 'Checking...' : 'Ask'}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={busy}
              onClick={() => {
                setQuestion(sample);
                void submitQuestion(sample);
              }}
              className="px-2.5 py-1 rounded-md border border-[#E2E6E3] bg-[#F5F6F4] hover:bg-[#EBEEEC] text-xs text-[#0E1A15] cursor-pointer disabled:opacity-50"
            >
              {sample}
            </button>
          ))}
        </div>

        {error && (
          <p className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]">
            {error}
          </p>
        )}

        {askedQuestion && answer && (
          <div className="p-4 rounded-lg border border-[#E2E6E3] bg-[#FAFBF9] space-y-1.5">
            <p className="text-xs font-medium text-[#526059]">Q: {askedQuestion}</p>
            <p className="text-sm text-[#0E1A15] leading-relaxed">{answer}</p>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 bg-white border border-[#E2E6E3] rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-[#0E1A15]">Innings Highlights</h2>
          <p className="text-xs text-[#526059]">
            Auto-generated 3-bullet recap when each innings finishes.
          </p>
        </div>

        {latestSummaries.length === 0 ? (
          <p className="text-xs text-[#526059] py-4">
            Highlights will appear here automatically at the end of the current innings.
          </p>
        ) : (
          <div className="space-y-4">
            {latestSummaries.map((entry) => (
              <div
                key={entry.innings}
                className="p-3.5 rounded-lg border border-[#EEF1EF] bg-[#FAFBF9] space-y-2"
              >
                <p className="text-xs font-semibold text-[#0B6E4F]">
                  Innings {entry.innings} Summary
                </p>
                <ul className="space-y-1.5 text-xs text-[#0E1A15] list-disc pl-4 leading-relaxed">
                  {entry.highlights.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
