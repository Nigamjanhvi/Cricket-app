export type MatchFormat = 'T20' | 'ODI' | 'TEST';
export type MatchStatus = 'upcoming' | 'live' | 'innings_break' | 'completed';
export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind =
  | 'none'
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'hit_wicket';

export interface BatterInnings {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText: string;
  order: number;
}

export interface BowlerInnings {
  name: string;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  dots: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batter: string;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface InningsState {
  inningsNumber: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  maxOvers: number;
  extras: ExtrasBreakdown;
  batters: BatterInnings[];
  bowlers: BowlerInnings[];
  striker: string;
  nonStriker: string;
  currentBowler: string;
  nextBatterIndex: number;
  fallOfWickets: FallOfWicket[];
  isComplete: boolean;
  /** Tracks runs conceded in the current ongoing over for maiden calculation. */
  currentOverRuns: number;
}

export interface TeamInfo {
  code: string;
  name: string;
  color: string;
  squad: string[];
}

export interface MatchDocument {
  matchId: string;
  series: string;
  matchNumber: string;
  format: MatchFormat;
  venue: string;
  city: string;
  startTime: string;
  toss: string;
  status: MatchStatus;
  resultText: string;
  maxOversPerInnings: number;
  target: number | null;
  currentInningsIndex: 0 | 1;
  teams: {
    home: TeamInfo;
    away: TeamInfo;
  };
  innings: InningsState[];
  heroImage: string;
  updatedAt: string;
}

export interface BallEventDocument {
  eventId: string;
  matchId: string;
  inningsNumber: 1 | 2;
  sequence: number;
  overNumber: number;
  ballInOver: number;
  overLabel: string;
  batter: string;
  bowler: string;
  nonStriker: string;
  batRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketKind: WicketKind;
  dismissedBatter: string | null;
  fielder: string | null;
  commentary: string;
  shortLabel: string;
  teamRunsAfter: number;
  teamWicketsAfter: number;
  idempotencyKey?: string;
  createdAt: string;
}

export interface ChatMessageDocument {
  messageId: string;
  matchId: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface RecordBallInput {
  batRuns: number;
  extraType?: ExtraType;
  extraRuns?: number;
  isWicket?: boolean;
  wicketKind?: WicketKind;
  dismissedBatter?: string | null;
  fielder?: string | null;
  nextBatter?: string | null;
  bowlerName?: string | null;
  commentary?: string;
  idempotencyKey?: string;
}

export interface OverSummary {
  inningsNumber: 1 | 2;
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  bowler: string;
  balls: string[];
}

export interface MatchDetailResponse {
  match: MatchDocument;
  balls: BallEventDocument[];
  overSummaries: OverSummary[];
  winProbability: {
    battingTeam: string;
    bowlingTeam: string;
    battingPct: number;
    bowlingPct: number;
  };
  chat: ChatMessageDocument[];
}

export type WsClientMessage =
  | { type: 'subscribe'; matchId: string }
  | { type: 'unsubscribe'; matchId: string }
  | { type: 'ping' }
  | { type: 'chat:send'; matchId: string; author: string; text: string };

export type WsServerMessage =
  | { type: 'match:snapshot'; matchId: string; detail: MatchDetailResponse; viewers: number }
  | {
      type: 'ball:recorded';
      matchId: string;
      ball: BallEventDocument;
      match: MatchDocument;
      overSummaries: OverSummary[];
      winProbability: MatchDetailResponse['winProbability'];
    }
  | {
      type: 'ball:undone';
      matchId: string;
      match: MatchDocument;
      balls: BallEventDocument[];
      overSummaries: OverSummary[];
      winProbability: MatchDetailResponse['winProbability'];
    }
  | { type: 'match:updated'; matchId: string; match: MatchDocument }
  | { type: 'chat:message'; matchId: string; message: ChatMessageDocument }
  | { type: 'presence:count'; matchId: string; viewers: number }
  | { type: 'pong'; ts: number }
  | { type: 'error'; message: string };
