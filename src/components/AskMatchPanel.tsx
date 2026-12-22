import { useEffect, useRef, useState } from 'react';
import { HelpCircle, Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import type { InningsSummaryEntry } from '../types/live.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface AskMatchPanelProps {
  matchId: string;
  summaries: InningsSummaryEntry[];
  isOffline: boolean;
}

const SAMPLE_QUESTIONS = [
  'Who has scored the most runs in this innings?',
  'What is the current partnership and run rate?',
  'How many wickets fell in the last 12 balls?',
  'What is the weather at the stadium?',
];

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function AskMatchPanel({ matchId, summaries, isOffline }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [askedQuestion, setAskedQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [voiceSupported] = useState(() => !!getSpeechRecognitionCtor());
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = (text: string) => {
    if (!speakEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors on unsupported environments.
    }
  };

  const submitQuestion = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    if (isOffline) {
      setError('You are offline. Reconnect to ask live match questions.');
      return;
    }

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
      speakText(data.answer);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    setError(null);
    const recognition = new Ctor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Unable to transcribe voice input. Please try again or type your question.');
    };
    recognition.onend = () => {
      setListening(false);
    };

    try {
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const latestSummaries = [...summaries].sort((a, b) => b.innings - a.innings).slice(0, 2);

  return (
    <section id="ask-match" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 bg-white border border-[#E2E6E3] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0E1A15] inline-flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-[#0B6E4F]" aria-hidden="true" />
              Ask the Match
            </h2>
            <p className="text-xs text-[#526059]">
              Grounded strictly in live match ball data. Questions outside match stats are refused.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setSpeakEnabled((prev) => {
                const next = !prev;
                if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                return next;
              });
            }}
            aria-pressed={speakEnabled}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
              speakEnabled
                ? 'bg-[#0B6E4F]/10 border-[#0B6E4F]/35 text-[#0B6E4F]'
                : 'bg-white border-[#E2E6E3] text-[#526059] hover:text-[#0E1A15]'
            }`}
          >
            {speakEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{speakEnabled ? 'Read aloud on' : 'Read aloud'}</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="flex gap-2"
        >
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a match statistics question
          </label>
          <input
            id="ask-match-input"
            type="text"
            maxLength={400}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              listening
                ? 'Listening for your question...'
                : 'Ask about batters, bowlers, run rate, or last 12 balls...'
            }
            className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30"
          />
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={busy || isOffline || !voiceSupported}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={voiceSupported ? (listening ? 'Stop listening' : 'Ask with microphone') : 'Voice input unsupported in this browser'}
            className={`inline-flex items-center justify-center w-10 h-10 rounded-lg border shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              listening
                ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                : 'bg-[#F5F6F4] border-[#E2E6E3] text-[#0E1A15] hover:bg-[#EBEEEC]'
            }`}
          >
            {listening ? (
              <MicOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Mic className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="submit"
            disabled={busy || isOffline || !question.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{busy ? 'Checking...' : 'Ask'}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={busy || isOffline}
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
          <div
            role="alert"
            className="p-3 rounded-lg border border-[#B91C1C]/25 bg-[#FEF2F2] text-xs text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        {busy && (
          <div className="p-4 rounded-lg border border-[#E2E6E3] bg-[#FAFBF9] space-y-2 animate-pulse">
            <div className="h-3 w-2/5 rounded bg-[#E2E6E3]" />
            <div className="h-4 w-4/5 rounded bg-[#E2E6E3]" />
          </div>
        )}

        {askedQuestion && answer && !busy && (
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
          <div className="space-y-3">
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
