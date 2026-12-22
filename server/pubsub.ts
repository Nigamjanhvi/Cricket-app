import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type { WsServerMessage } from '../src/shared/types.ts';

export type PubSubMode = 'redis' | 'local';

interface PublishedEnvelope {
  channel: string;
  matchId: string;
  payload: WsServerMessage;
}

const MATCH_CHANNEL = 'krikbuzz:matches';

export class MatchPubSub {
  private mode: PubSubMode = 'local';
  private localBus = new EventEmitter();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  async init(onMessage: (matchId: string, payload: WsServerMessage) => void): Promise<void> {
    const redisUrl = process.env.REDIS_URL?.trim();
    if (redisUrl) {
      try {
        const pub = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          connectTimeout: 3000,
        });
        const sub = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          connectTimeout: 3000,
        });
        pub.on('error', () => {
          // Handled via fallback below during init or transient drops.
        });
        sub.on('error', () => {
          // Handled via fallback below during init or transient drops.
        });
        await Promise.all([pub.connect(), sub.connect()]);
        await sub.subscribe(MATCH_CHANNEL);
        sub.on('message', (_channel, raw) => {
          try {
            const parsed = JSON.parse(raw) as PublishedEnvelope;
            if (parsed.matchId && parsed.payload) {
              onMessage(parsed.matchId, parsed.payload);
            }
          } catch {
            // Ignore malformed envelope
          }
        });
        this.pubClient = pub;
        this.subClient = sub;
        this.mode = 'redis';
        console.log('[pubsub] Connected to Redis via ioredis');
        return;
      } catch (err) {
        console.warn('[pubsub] Redis unavailable, using local event bus:', (err as Error).message);
        this.pubClient?.disconnect();
        this.subClient?.disconnect();
        this.pubClient = null;
        this.subClient = null;
      }
    }

    this.mode = 'local';
    this.localBus.removeAllListeners(MATCH_CHANNEL);
    this.localBus.on(MATCH_CHANNEL, (envelope: PublishedEnvelope) => {
      onMessage(envelope.matchId, envelope.payload);
    });
    console.log('[pubsub] Using local event bus (set REDIS_URL to enable ioredis fan-out)');
  }

  getMode(): PubSubMode {
    return this.mode;
  }

  async publish(matchId: string, payload: WsServerMessage): Promise<void> {
    const envelope: PublishedEnvelope = {
      channel: MATCH_CHANNEL,
      matchId,
      payload,
    };
    if (this.mode === 'redis' && this.pubClient) {
      await this.pubClient.publish(MATCH_CHANNEL, JSON.stringify(envelope));
      return;
    }
    this.localBus.emit(MATCH_CHANNEL, envelope);
  }

  async close(): Promise<void> {
    if (this.pubClient) {
      await this.pubClient.quit().catch(() => {});
      this.pubClient = null;
    }
    if (this.subClient) {
      await this.subClient.quit().catch(() => {});
      this.subClient = null;
    }
  }
}

export const pubsub = new MatchPubSub();
