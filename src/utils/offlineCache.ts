import type { AuthUser, BallDoc, MatchDoc } from '../types/live.ts';

const MATCH_CACHE_KEY = 'krikbuzz_cached_match_v1';
const BALLS_CACHE_KEY = 'krikbuzz_cached_balls_v1';
const AUTH_CACHE_KEY = 'krikbuzz_auth_v1';
const MAX_CACHED_BALLS = 30;

export function saveMatchCache(match: MatchDoc): void {
  try {
    localStorage.setItem(
      MATCH_CACHE_KEY,
      JSON.stringify({ match, cachedAt: new Date().toISOString() }),
    );
  } catch {
    // Ignore storage quota errors in private mode.
  }
}

export function loadMatchCache(): { match: MatchDoc; cachedAt: string } | null {
  try {
    const raw = localStorage.getItem(MATCH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { match?: MatchDoc; cachedAt?: string };
    if (!parsed.match || !parsed.match.scoreboard) return null;
    return { match: parsed.match, cachedAt: parsed.cachedAt ?? '' };
  } catch {
    return null;
  }
}

export function saveBallsCache(balls: BallDoc[]): void {
  try {
    const slice = balls.slice(0, MAX_CACHED_BALLS);
    localStorage.setItem(BALLS_CACHE_KEY, JSON.stringify(slice));
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadBallsCache(): BallDoc[] {
  try {
    const raw = localStorage.getItem(BALLS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BallDoc[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_CACHED_BALLS) : [];
  } catch {
    return [];
  }
}

export function saveAuthSession(token: string, user: AuthUser): void {
  try {
    localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ token, user }));
  } catch {
    // Ignore storage errors.
  }
}

export function loadAuthSession(): { token: string; user: AuthUser } | null {
  try {
    const raw = localStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; user?: AuthUser };
    if (!parsed.token || !parsed.user?.id) return null;
    return { token: parsed.token, user: parsed.user };
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(AUTH_CACHE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
