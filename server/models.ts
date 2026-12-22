import mongoose, { Schema } from 'mongoose';

const batterSchema = new Schema(
  {
    name: { type: String, required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
    isOut: { type: Boolean, default: false },
    dismissalText: { type: String, default: 'not out' },
    order: { type: Number, required: true },
  },
  { _id: false },
);

const bowlerSchema = new Schema(
  {
    name: { type: String, required: true },
    legalBalls: { type: Number, default: 0 },
    maidens: { type: Number, default: 0 },
    runsConceded: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    dots: { type: Number, default: 0 },
    wides: { type: Number, default: 0 },
    noBalls: { type: Number, default: 0 },
  },
  { _id: false },
);

const fowSchema = new Schema(
  {
    wicketNumber: { type: Number, required: true },
    score: { type: Number, required: true },
    overs: { type: String, required: true },
    batter: { type: String, required: true },
  },
  { _id: false },
);

const inningsSchema = new Schema(
  {
    inningsNumber: { type: Number, enum: [1, 2], required: true },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    maxOvers: { type: Number, required: true },
    extras: {
      wides: { type: Number, default: 0 },
      noBalls: { type: Number, default: 0 },
      byes: { type: Number, default: 0 },
      legByes: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    },
    batters: { type: [batterSchema], default: [] },
    bowlers: { type: [bowlerSchema], default: [] },
    striker: { type: String, required: true },
    nonStriker: { type: String, required: true },
    currentBowler: { type: String, required: true },
    nextBatterIndex: { type: Number, default: 2 },
    fallOfWickets: { type: [fowSchema], default: [] },
    isComplete: { type: Boolean, default: false },
    currentOverRuns: { type: Number, default: 0 },
  },
  { _id: false },
);

const teamSchema = new Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    color: { type: String, required: true },
    squad: { type: [String], default: [] },
  },
  { _id: false },
);

const matchSchema = new Schema(
  {
    matchId: { type: String, required: true, unique: true, index: true },
    series: { type: String, required: true },
    matchNumber: { type: String, required: true },
    format: { type: String, enum: ['T20', 'ODI', 'TEST'], required: true, index: true },
    venue: { type: String, required: true },
    city: { type: String, required: true },
    startTime: { type: String, required: true },
    toss: { type: String, default: '' },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'innings_break', 'completed'],
      required: true,
      index: true,
    },
    resultText: { type: String, default: '' },
    maxOversPerInnings: { type: Number, required: true },
    target: { type: Number, default: null },
    currentInningsIndex: { type: Number, enum: [0, 1], default: 0 },
    teams: {
      home: { type: teamSchema, required: true },
      away: { type: teamSchema, required: true },
    },
    innings: { type: [inningsSchema], default: [] },
    heroImage: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false },
);

const ballEventSchema = new Schema(
  {
    eventId: { type: String, required: true, unique: true },
    matchId: { type: String, required: true, index: true },
    inningsNumber: { type: Number, enum: [1, 2], required: true },
    sequence: { type: Number, required: true },
    overNumber: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    overLabel: { type: String, required: true },
    batter: { type: String, required: true },
    bowler: { type: String, required: true },
    nonStriker: { type: String, required: true },
    batRuns: { type: Number, required: true },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none',
    },
    extraRuns: { type: Number, default: 0 },
    totalRuns: { type: Number, required: true },
    isLegal: { type: Boolean, required: true },
    isFour: { type: Boolean, default: false },
    isSix: { type: Boolean, default: false },
    isWicket: { type: Boolean, default: false },
    wicketKind: {
      type: String,
      enum: ['none', 'bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket'],
      default: 'none',
    },
    dismissedBatter: { type: String, default: null },
    fielder: { type: String, default: null },
    commentary: { type: String, required: true },
    shortLabel: { type: String, required: true },
    teamRunsAfter: { type: Number, required: true },
    teamWicketsAfter: { type: Number, required: true },
    idempotencyKey: { type: String, sparse: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);

ballEventSchema.index({ matchId: 1, sequence: -1 });
ballEventSchema.index({ matchId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

const chatMessageSchema = new Schema(
  {
    messageId: { type: String, required: true, unique: true },
    matchId: { type: String, required: true, index: true },
    author: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);

chatMessageSchema.index({ matchId: 1, createdAt: 1 });

export const MatchModel =
  mongoose.models.Match || mongoose.model('Match', matchSchema);
export const BallEventModel =
  mongoose.models.BallEvent || mongoose.model('BallEvent', ballEventSchema);
export const ChatMessageModel =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
