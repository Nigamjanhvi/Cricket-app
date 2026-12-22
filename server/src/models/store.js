import crypto from 'node:crypto';
import { isMongoConnected } from '../config/db.js';
import { Ball } from './Ball.js';
import { ChatMessage } from './ChatMessage.js';
import { Match } from './Match.js';
import { Prediction } from './Prediction.js';
import { User } from './User.js';

// In-memory fallback stores used only when MONGODB_URI is unset or unreachable.
const memUsers = new Map();
const memMatches = new Map();
const memBalls = new Map();
const memPredictions = new Map();
const memChats = new Map();

function normalizeUserDoc(doc) {
  if (!doc) return null;
  const id = doc._id ? String(doc._id) : String(doc.id);
  return {
    id,
    name: doc.name,
    email: doc.email,
    passwordHash: doc.passwordHash,
    role: doc.role,
  };
}

function clone(value) {
  return structuredClone(value);
}

export const dataStore = {
  // ---------------- Users ----------------
  async findUserByEmail(email) {
    const clean = String(email).toLowerCase().trim();
    if (isMongoConnected()) {
      const doc = await User.findOne({ email: clean }).lean();
      return normalizeUserDoc(doc);
    }
    for (const user of memUsers.values()) {
      if (user.email === clean) return clone(user);
    }
    return null;
  },

  async findUserById(id) {
    if (isMongoConnected()) {
      const doc = await User.findById(id).lean();
      return normalizeUserDoc(doc);
    }
    const found = memUsers.get(String(id));
    return found ? clone(found) : null;
  },

  async createUser({ name, email, passwordHash, role = 'fan' }) {
    const cleanEmail = String(email).toLowerCase().trim();
    if (isMongoConnected()) {
      const created = await User.create({
        name: String(name).trim(),
        email: cleanEmail,
        passwordHash,
        role: role === 'admin' ? 'admin' : 'fan',
      });
      return normalizeUserDoc(created);
    }
    for (const existing of memUsers.values()) {
      if (existing.email === cleanEmail) {
        const err = new Error('Email already registered');
        err.code = 11000;
        throw err;
      }
    }
    const user = {
      id: crypto.randomUUID(),
      name: String(name).trim(),
      email: cleanEmail,
      passwordHash,
      role: role === 'admin' ? 'admin' : 'fan',
    };
    memUsers.set(user.id, user);
    return clone(user);
  },

  // ---------------- Matches ----------------
  async listMatches() {
    if (isMongoConnected()) {
      return Match.find({}).sort({ updatedAt: -1 }).lean();
    }
    return [...memMatches.values()].map(clone);
  },

  async findMatchById(matchId) {
    const id = String(matchId);
    if (isMongoConnected()) {
      return Match.findById(id).lean();
    }
    const found = memMatches.get(id);
    return found ? clone(found) : null;
  },

  async upsertMatch(matchDoc) {
    const id = String(matchDoc._id);
    const { inningsSummaries, ...rest } = matchDoc;
    if (isMongoConnected()) {
      const update = Array.isArray(inningsSummaries)
        ? { $set: rest, $setOnInsert: { inningsSummaries } }
        : { $set: rest };
      const saved = await Match.findByIdAndUpdate(id, update, {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }).lean();
      return saved;
    }
    const existing = memMatches.get(id);
    const copy = clone({
      ...rest,
      _id: id,
      inningsSummaries: existing?.inningsSummaries ?? (Array.isArray(inningsSummaries) ? inningsSummaries : []),
    });
    memMatches.set(id, copy);
    if (!memBalls.has(id)) {
      memBalls.set(id, []);
    }
    return clone(copy);
  },

  // ---------------- Balls ----------------
  async getLastSeq(matchId) {
    const id = String(matchId);
    if (isMongoConnected()) {
      const latest = await Ball.findOne({ matchId: id })
        .sort({ seq: -1 })
        .select('seq')
        .lean();
      return latest ? latest.seq : 0;
    }
    const list = memBalls.get(id) ?? [];
    return list.length === 0 ? 0 : list[list.length - 1].seq;
  },

  async insertBall(ballDoc) {
    const id = String(ballDoc.matchId);
    if (isMongoConnected()) {
      const created = await Ball.create(ballDoc);
      return created.toObject();
    }
    const list = memBalls.get(id) ?? [];
    if (list.some((b) => b.seq === ballDoc.seq)) {
      const err = new Error(`Duplicate ball seq ${ballDoc.seq} for match ${id}`);
      err.code = 11000;
      throw err;
    }
    const stored = clone({
      ...ballDoc,
      timestamp:
        ballDoc.timestamp instanceof Date
          ? ballDoc.timestamp.toISOString()
          : ballDoc.timestamp,
    });
    list.push(stored);
    memBalls.set(id, list);
    return clone(stored);
  },

  async getBallsSince(matchId, since = 0) {
    const id = String(matchId);
    const minSeq = Number.isFinite(since) ? since : 0;
    if (isMongoConnected()) {
      return Ball.find({ matchId: id, seq: { $gt: minSeq } })
        .sort({ seq: 1 })
        .lean();
    }
    const list = memBalls.get(id) ?? [];
    return list
      .filter((b) => b.seq > minSeq)
      .sort((a, b) => a.seq - b.seq)
      .map(clone);
  },

  async getBallsForOver(matchId, innings, over) {
    const id = String(matchId);
    if (isMongoConnected()) {
      // Because demo loops replay innings/overs over time, inspect only the latest run of balls since the last innings reset (seq descending).
      const recent = await Ball.find({ matchId: id, innings, over })
        .sort({ seq: -1 })
        .limit(30)
        .lean();
      if (recent.length === 0) return [];
      const contiguous = [recent[0]];
      for (let i = 1; i < recent.length; i++) {
        // A gap > 10 seq numbers indicates an earlier demo loop iteration of the same over.
        if (recent[i - 1].seq - recent[i].seq > 10) break;
        contiguous.push(recent[i]);
      }
      return contiguous.reverse();
    }
    const list = memBalls.get(id) ?? [];
    const matching = list.filter((b) => b.innings === innings && b.over === over);
    if (matching.length === 0) return [];
    const contiguous = [matching[matching.length - 1]];
    for (let i = matching.length - 2; i >= 0; i--) {
      if (matching[i + 1].seq - matching[i].seq > 10) break;
      contiguous.push(matching[i]);
    }
    return contiguous.reverse().map(clone);
  },

  async getRecentBallsForStats(matchId, limit = 180) {
    const id = String(matchId);
    if (isMongoConnected()) {
      const docs = await Ball.find({ matchId: id })
        .sort({ seq: -1 })
        .limit(limit)
        .lean();
      return docs.reverse();
    }
    const list = memBalls.get(id) ?? [];
    return list.slice(-limit).map(clone);
  },

  async updateBallCommentary(matchId, seq, commentary) {
    const id = String(matchId);
    const cleanText = String(commentary ?? '').trim();
    if (isMongoConnected()) {
      await Ball.updateOne({ matchId: id, seq }, { $set: { commentary: cleanText } });
      return;
    }
    const list = memBalls.get(id) ?? [];
    const target = list.find((b) => b.seq === seq);
    if (target) {
      target.commentary = cleanText;
    }
  },

  async saveInningsSummary(matchId, innings, highlights) {
    const id = String(matchId);
    const entry = {
      innings,
      highlights: Array.isArray(highlights) ? highlights.map(String) : [],
      generatedAt: new Date(),
    };
    if (isMongoConnected()) {
      await Match.updateOne({ _id: id }, { $pull: { inningsSummaries: { innings } } });
      await Match.updateOne({ _id: id }, { $push: { inningsSummaries: entry } });
      return entry;
    }
    const match = memMatches.get(id);
    if (match) {
      const existing = Array.isArray(match.inningsSummaries) ? match.inningsSummaries : [];
      match.inningsSummaries = [
        ...existing.filter((s) => s.innings !== innings),
        { ...entry, generatedAt: entry.generatedAt.toISOString() },
      ];
    }
    return { ...entry, generatedAt: entry.generatedAt.toISOString() };
  },

  // ---------------- Predictions ----------------
  async findPrediction(matchId, userId, innings, over) {
    const id = String(matchId);
    const uid = String(userId);
    if (isMongoConnected()) {
      return Prediction.findOne({ matchId: id, userId: uid, innings, over }).lean();
    }
    const key = `${id}:${uid}:${innings}:${over}`;
    const found = memPredictions.get(key);
    return found ? clone(found) : null;
  },

  async createPrediction(doc) {
    const id = String(doc.matchId);
    const uid = String(doc.userId);
    if (isMongoConnected()) {
      const created = await Prediction.create(doc);
      return created.toObject();
    }
    const key = `${id}:${uid}:${doc.innings}:${doc.over}`;
    if (memPredictions.has(key)) {
      const err = new Error('Duplicate prediction');
      err.code = 11000;
      throw err;
    }
    const saved = {
      id: crypto.randomUUID(),
      ...doc,
      createdAt:
        doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    };
    memPredictions.set(key, saved);
    return clone(saved);
  },

  async listUnscoredPredictionsForOver(matchId, innings, over) {
    const id = String(matchId);
    if (isMongoConnected()) {
      return Prediction.find({ matchId: id, innings, over, points: null }).lean();
    }
    const out = [];
    for (const pred of memPredictions.values()) {
      if (
        pred.matchId === id &&
        pred.innings === innings &&
        pred.over === over &&
        pred.points === null
      ) {
        out.push(clone(pred));
      }
    }
    return out;
  },

  async setPredictionPoints(predId, points) {
    if (isMongoConnected()) {
      await Prediction.updateOne({ _id: predId }, { $set: { points } });
      return;
    }
    for (const pred of memPredictions.values()) {
      if (pred.id === predId || pred._id === predId) {
        pred.points = points;
        break;
      }
    }
  },

  async listUserPredictions(matchId, userId) {
    const id = String(matchId);
    const uid = String(userId);
    if (isMongoConnected()) {
      return Prediction.find({ matchId: id, userId: uid })
        .sort({ createdAt: -1 })
        .limit(40)
        .lean();
    }
    return [...memPredictions.values()]
      .filter((p) => p.matchId === id && p.userId === uid)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 40)
      .map(clone);
  },

  async getLeaderboard(matchId) {
    const id = String(matchId);
    if (isMongoConnected()) {
      const rows = await Prediction.aggregate([
        { $match: { matchId: id, points: { $ne: null } } },
        {
          $group: {
            _id: '$userId',
            name: { $last: '$userName' },
            points: { $sum: '$points' },
            correctCount: {
              $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
            },
          },
        },
        { $sort: { points: -1, correctCount: -1, name: 1 } },
        {
          $project: {
            _id: 0,
            userId: '$_id',
            name: 1,
            points: 1,
            correctCount: 1,
          },
        },
      ]);
      return rows;
    }

    const totals = new Map();
    for (const pred of memPredictions.values()) {
      if (pred.matchId !== id || pred.points === null) continue;
      const entry = totals.get(pred.userId) ?? {
        userId: pred.userId,
        name: pred.userName,
        points: 0,
        correctCount: 0,
      };
      entry.points += pred.points;
      if (pred.points === 10) entry.correctCount += 1;
      totals.set(pred.userId, entry);
    }
    return [...totals.values()].sort(
      (a, b) =>
        b.points - a.points ||
        b.correctCount - a.correctCount ||
        a.name.localeCompare(b.name),
    );
  },

  // ---------------- Chat ----------------
  async getRecentChatMessages(matchId, limit = 50) {
    const id = String(matchId);
    if (isMongoConnected()) {
      const docs = await ChatMessage.find({ matchId: id })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return docs.reverse();
    }
    const list = memChats.get(id) ?? [];
    return list.slice(-limit).map(clone);
  },

  async createChatMessage(doc) {
    const id = String(doc.matchId);
    if (isMongoConnected()) {
      const created = await ChatMessage.create(doc);
      return created.toObject();
    }
    const list = memChats.get(id) ?? [];
    const saved = {
      _id: crypto.randomUUID(),
      ...doc,
      createdAt:
        doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    };
    list.push(saved);
    memChats.set(id, list);
    return clone(saved);
  },

  // Kept only for unit-test isolation if needed.
  resetMemoryOnly() {
    memUsers.clear();
    memMatches.clear();
    memBalls.clear();
    memPredictions.clear();
    memChats.clear();
  },
};
