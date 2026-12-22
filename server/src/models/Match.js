import mongoose from 'mongoose';

const scoreboardSchema = new mongoose.Schema(
  {
    innings: { type: Number, enum: [1, 2], default: 1, required: true },
    runs: { type: Number, default: 0, required: true },
    wickets: { type: Number, default: 0, required: true },
    legalBalls: { type: Number, default: 0, required: true },
    oversDisplay: { type: String, default: '0.0', required: true },
    runRate: { type: String, default: '0.00', required: true },
    battingTeam: { type: String, required: true },
    target: { type: Number, default: null },
  },
  { _id: false },
);

const inningsSummarySchema = new mongoose.Schema(
  {
    innings: { type: Number, enum: [1, 2], required: true },
    highlights: { type: [String], default: [], required: true },
    generatedAt: { type: Date, default: Date.now, required: true },
  },
  { _id: false },
);

const matchSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    teamA: { type: String, required: true, trim: true },
    teamB: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'innings_break', 'completed'],
      default: 'live',
      required: true,
    },
    currentInnings: { type: Number, enum: [1, 2], default: 1, required: true },
    oversLimit: { type: Number, default: 5, min: 1, max: 90, required: true },
    scoreboard: { type: scoreboardSchema, required: true },
    inningsSummaries: { type: [inningsSummarySchema], default: [] },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export const Match =
  mongoose.models.KrikbuzzMatch || mongoose.model('KrikbuzzMatch', matchSchema, 'matches');
