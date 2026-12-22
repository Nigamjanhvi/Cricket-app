import type {
  BallEventDocument,
  ChatMessageDocument,
  MatchDetailResponse,
  MatchDocument,
  MatchFormat,
  RecordBallInput,
} from '../shared/types.ts';

export interface TacticalSummary {
  headline: string;
  phaseAssessment: string;
  keyBattle: string;
  tacticalCall: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body;
}

export function fetchMatches(): Promise<{ matches: MatchDocument[]; count: number }> {
  return requestJson('/api/matches');
}

export function fetchMatchDetail(matchId: string): Promise<MatchDetailResponse> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}`);
}

export interface CreateMatchPayload {
  series: string;
  matchNumber: string;
  format: MatchFormat;
  venue: string;
  city: string;
  maxOversPerInnings?: number;
  homeTeam: { code: string; name: string; color: string; squad?: string[] };
  awayTeam: { code: string; name: string; color: string; squad?: string[] };
  battingFirst: 'home' | 'away';
  startImmediately: boolean;
}

export function createMatch(payload: CreateMatchPayload): Promise<{ match: MatchDocument }> {
  return requestJson('/api/matches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function recordBall(
  matchId: string,
  payload: RecordBallInput,
): Promise<{ ball: BallEventDocument; match: MatchDocument; deduplicated: boolean }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/balls`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function undoLastBall(matchId: string): Promise<{
  match: MatchDocument;
  balls: BallEventDocument[];
  overSummaries: MatchDetailResponse['overSummaries'];
  winProbability: MatchDetailResponse['winProbability'];
}> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/balls/undo`, {
    method: 'POST',
  });
}

export function startSecondInningsRequest(matchId: string): Promise<{ match: MatchDocument }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/innings/start-second`, {
    method: 'POST',
  });
}

export function postChatMessage(
  matchId: string,
  author: string,
  text: string,
): Promise<{ message: ChatMessageDocument }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ author, text }),
  });
}

export function requestAiCommentary(
  matchId: string,
): Promise<{ insight: TacticalSummary; generatedAt: string }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/ai/commentary`, {
    method: 'POST',
  });
}

export function requestAiQuestion(
  matchId: string,
  question: string,
): Promise<{ answer: string; generatedAt: string }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/ai/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}
