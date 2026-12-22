import { useState } from 'react';
import { Send } from 'lucide-react';
import { postChatMessage } from '../lib/api.ts';
import type { ChatMessageDocument } from '../shared/types.ts';

interface ChatTabProps {
  matchId: string;
  messages: ChatMessageDocument[];
}

export function ChatTab({ matchId, messages }: ChatTabProps) {
  const [author, setAuthor] = useState('CricketFan');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAuthor = author.trim();
    const cleanText = text.trim();
    if (!cleanAuthor || !cleanText) {
      setError('Enter both a display name and a message.');
      return;
    }
    setError(null);
    setSending(true);
    try {
      await postChatMessage(matchId, cleanAuthor, cleanText);
      setText('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-[#E2E6E3] rounded-xl overflow-hidden flex flex-col">
      <div className="px-5 py-3.5 border-b border-[#E2E6E3]">
        <h3 className="text-sm font-semibold text-[#0E1A15]">Match Room Chat</h3>
        <p className="text-xs text-[#526059]">Messages broadcast live to viewers in this match room</p>
      </div>

      <div className="p-5 space-y-3 max-h-96 overflow-y-auto bg-[#FAFBF9]">
        {messages.length === 0 ? (
          <p className="text-sm text-[#526059] text-center py-8">
            No messages yet. Share the first take on this match.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.messageId} className="bg-white border border-[#EEF1EF] rounded-lg px-4 py-2.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-[#0E1A15]">{m.author}</span>
                <span className="font-mono text-[11px] text-[#526059] tabular-nums">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-sm text-[#0E1A15]">{m.text}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-[#E2E6E3] space-y-2.5">
        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <label className="sr-only" htmlFor="chat-author">
            Display name
          </label>
          <input
            id="chat-author"
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            maxLength={32}
            placeholder="Your name"
            className="sm:w-36 px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm text-[#0E1A15] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30 focus:border-[#0B6E4F]"
          />
          <label className="sr-only" htmlFor="chat-message">
            Message
          </label>
          <input
            id="chat-message"
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={320}
            placeholder="Comment on the match..."
            className="flex-1 px-3 py-2 rounded-lg border border-[#E2E6E3] text-sm text-[#0E1A15] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/30 focus:border-[#0B6E4F]"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{sending ? 'Sending...' : 'Send'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
