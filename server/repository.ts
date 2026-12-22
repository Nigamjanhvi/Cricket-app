import mongoose from 'mongoose';
import { BallEventModel, ChatMessageModel, MatchModel } from './models.ts';
import { createSeedData } from './seedData.ts';
import type {
  BallEventDocument,
  ChatMessageDocument,
  MatchDocument,
  MatchFormat,
  MatchStatus,
} from '../src/shared/types.ts';

export type DatabaseMode = 'mongodb' | 'memory';

export interface MatchFilter {
  status?: MatchStatus;
  format?: MatchFormat;
}

class MatchRepository {
  private mode: DatabaseMode = 'memory';
  private matches = new Map<string, MatchDocument>();
  private balls = new Map<string, BallEventDocument[]>();
  private chats = new Map<string, ChatMessageDocument[]>();

  async init(): Promise<void> {
    const uri = process.env.MONGODB_URI?.trim();
    if (uri) {
      try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
        this.mode = 'mongodb';
        await this.ensureMongoSeed();
        console.log('[db] Connected to MongoDB via Mongoose');
        return;
      } catch (err) {
        console.warn('[db] MongoDB connection unavailable, using in-memory store:', (err as Error).message);
      }
    }
    this.mode = 'memory';
    this.seedMemory();
    console.log('[db] Using seeded in-memory repository (set MONGODB_URI to enable Mongoose)');
  }

  getMode(): DatabaseMode {
    return this.mode;
  }

  private seedMemory(): void {
    const seed = createSeedData();
    this.matches.clear();
    this.balls.clear();
    this.chats.clear();

    for (const m of seed.matches) {
      this.matches.set(m.matchId, m);
      this.balls.set(m.matchId, []);
      this.chats.set(m.matchId, []);
    }
    for (const b of seed.balls) {
      const list = this.balls.get(b.matchId) ?? [];
      list.push(b);
      this.balls.set(b.matchId, list);
    }
    for (const c of seed.chats) {
      const list = this.chats.get(c.matchId) ?? [];
      list.push(c);
      this.chats.set(c.matchId, list);
    }
  }

  private async ensureMongoSeed(): Promise<void> {
    const count = await MatchModel.countDocuments();
    if (count > 0) return;
    const seed = createSeedData();
    await MatchModel.insertMany(seed.matches);
    if (seed.balls.length > 0) await BallEventModel.insertMany(seed.balls);
    if (seed.chats.length > 0) await ChatMessageModel.insertMany(seed.chats);
  }

  async listMatches(filter?: MatchFilter): Promise<MatchDocument[]> {
    if (this.mode === 'mongodb') {
      const query: Record<string, string> = {};
      if (filter?.status) query.status = filter.status;
      if (filter?.format) query.format = filter.format;
      return (await MatchModel.find(query).sort({ updatedAt: -1 }).lean()) as unknown as MatchDocument[];
    }
    let items = [...this.matches.values()];
    if (filter?.status) items = items.filter((m) => m.status === filter.status);
    if (filter?.format) items = items.filter((m) => m.format === filter.format);
    const statusOrder: Record<MatchStatus, number> = {
      live: 0,
      innings_break: 1,
      upcoming: 2,
      completed: 3,
    };
    return items.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);
  }

  async getMatch(matchId: string): Promise<MatchDocument | null> {
    if (this.mode === 'mongodb') {
      return (await MatchModel.findOne({ matchId }).lean()) as unknown as MatchDocument | null;
    }
    const found = this.matches.get(matchId);
    return found ? structuredClone(found) : null;
  }

  async saveMatch(match: MatchDocument): Promise<MatchDocument> {
    if (this.mode === 'mongodb') {
      await MatchModel.findOneAndUpdate({ matchId: match.matchId }, match, {
        upsert: true,
        new: true,
      });
      return match;
    }
    this.matches.set(match.matchId, structuredClone(match));
    if (!this.balls.has(match.matchId)) this.balls.set(match.matchId, []);
    if (!this.chats.has(match.matchId)) this.chats.set(match.matchId, []);
    return structuredClone(match);
  }

  async getBalls(matchId: string, options?: { innings?: number; limit?: number; beforeSeq?: number }): Promise<BallEventDocument[]> {
    let list: BallEventDocument[];
    if (this.mode === 'mongodb') {
      const query: Record<string, unknown> = { matchId };
      if (options?.innings) query.inningsNumber = options.innings;
      if (options?.beforeSeq) query.sequence = { $lt: options.beforeSeq };
      let cursor = BallEventModel.find(query).sort({ sequence: -1 });
      if (options?.limit) cursor = cursor.limit(options.limit);
      list = (await cursor.lean()) as unknown as BallEventDocument[];
      return list;
    }
    list = [...(this.balls.get(matchId) ?? [])];
    if (options?.innings) list = list.filter((b) => b.inningsNumber === options.innings);
    const beforeSeq = options?.beforeSeq;
    if (beforeSeq !== undefined) list = list.filter((b) => b.sequence < beforeSeq);
    list.sort((a, b) => b.sequence - a.sequence);
    if (options?.limit) list = list.slice(0, options.limit);
    return structuredClone(list);
  }

  async getAllBallsAsc(matchId: string): Promise<BallEventDocument[]> {
    if (this.mode === 'mongodb') {
      return (await BallEventModel.find({ matchId }).sort({ sequence: 1 }).lean()) as unknown as BallEventDocument[];
    }
    const list = [...(this.balls.get(matchId) ?? [])].sort((a, b) => a.sequence - b.sequence);
    return structuredClone(list);
  }

  async appendBall(ball: BallEventDocument): Promise<void> {
    if (this.mode === 'mongodb') {
      await BallEventModel.create(ball);
      return;
    }
    const list = this.balls.get(ball.matchId) ?? [];
    list.push(structuredClone(ball));
    this.balls.set(ball.matchId, list);
  }

  async deleteBall(matchId: string, eventId: string): Promise<void> {
    if (this.mode === 'mongodb') {
      await BallEventModel.deleteOne({ matchId, eventId });
      return;
    }
    const list = (this.balls.get(matchId) ?? []).filter((b) => b.eventId !== eventId);
    this.balls.set(matchId, list);
  }

  async getChats(matchId: string, limit = 60): Promise<ChatMessageDocument[]> {
    if (this.mode === 'mongodb') {
      const items = (await ChatMessageModel.find({ matchId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()) as unknown as ChatMessageDocument[];
      return items.reverse();
    }
    const list = this.chats.get(matchId) ?? [];
    return structuredClone(list.slice(-limit));
  }

  async appendChat(message: ChatMessageDocument): Promise<ChatMessageDocument> {
    if (this.mode === 'mongodb') {
      await ChatMessageModel.create(message);
      return message;
    }
    const list = this.chats.get(message.matchId) ?? [];
    list.push(structuredClone(message));
    this.chats.set(message.matchId, list);
    return structuredClone(message);
  }

  async close(): Promise<void> {
    if (this.mode === 'mongodb') {
      await mongoose.disconnect();
    }
  }
}

export const repository = new MatchRepository();
