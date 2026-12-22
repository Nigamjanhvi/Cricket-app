export interface Scoreboard {
  innings: 1 | 2;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: string;
  battingTeam: string;
  target: number | null;
}

export interface InningsSummaryEntry {
  innings: number;
  highlights: string[];
  generatedAt?: string;
}

export interface MatchDoc {
  _id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: string;
  currentInnings: 1 | 2;
  oversLimit: number;
  scoreboard: Scoreboard;
  inningsSummaries?: InningsSummaryEntry[];
}

export interface BallDoc {
  matchId: string;
  seq: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  runs: number;
  extrasType: 'none' | 'wide' | 'noball';
  extrasRuns: number;
  isLegalBall: boolean;
  isWicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  commentary: string;
  timestamp: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'fan' | 'admin';
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  correctCount: number;
}

export interface ChatEntry {
  _id?: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';
