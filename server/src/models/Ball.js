import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true, min: 0 },
    ballInOver: { type: Number, required: true, min: 0 },
    runs: { type: Number, required: true, min: 0, max: 6 },
    extrasType: {
      type: String,
      enum: ['none', 'wide', 'noball'],
      default: 'none',
      required: true,
    },
    extrasRuns: { type: Number, default: 0, min: 0, required: true },
    isLegalBall: { type: Boolean, required: true },
    isWicket: { type: Boolean, default: false, required: true },
    wicketType: { type: String, default: null },
    batter: { type: String, required: true },
    bowler: { type: String, required: true },
    commentary: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now, required: true },
  },
  {
    versionKey: false,
  },
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

export const Ball =
  mongoose.models.KrikbuzzBall || mongoose.model('KrikbuzzBall', ballSchema, 'balls');
