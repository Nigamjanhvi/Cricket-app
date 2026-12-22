import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';

const CHANNEL_PREFIX = 'match:';
const CHANNEL_PATTERN = 'match:*';

export const ALLOWED_EVENT_TYPES = new Set([
  'ball',
  'commentary_update',
  'chat',
  'leaderboard_update',
  'innings_summary',
  'wicket_alert',
]);

class PubSubService {
  constructor() {
    this.mode = 'memory';
    this.localEmitter = new EventEmitter();
    this.localEmitter.setMaxListeners(100);
    this.pubClient = null;
    this.subClient = null;
    this.handlers = new Set();
  }

  getMode() {
    return this.mode;
  }

  onMatchEvent(handler) {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  dispatch(matchId, event) {
    for (const handler of this.handlers) {
      try {
        handler(matchId, event);
      } catch (err) {
        console.error('[pubsub] Handler error:', err.message);
      }
    }
  }

  async init() {
    const redisUrl = (process.env.REDIS_URL ?? '').trim();

    if (redisUrl) {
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
        // Initial connection errors are caught below; steady-state logs avoided on fallback.
      });
      sub.on('error', () => {
        // Initial connection errors are caught below.
      });

      try {
        await Promise.all([pub.connect(), sub.connect()]);
        await sub.psubscribe(CHANNEL_PATTERN);

        sub.on('pmessage', (_pattern, channel, rawMessage) => {
          if (!channel.startsWith(CHANNEL_PREFIX)) return;
          const matchId = channel.slice(CHANNEL_PREFIX.length);
          try {
            const event = JSON.parse(rawMessage);
            this.dispatch(matchId, event);
          } catch {
            // Ignore malformed messages on channel.
          }
        });

        this.pubClient = pub;
        this.subClient = sub;
        this.mode = 'redis';
        console.log('[pubsub] Redis Pub/Sub connected (channel pattern: match:*)');
        return this.mode;
      } catch (err) {
        console.warn(
          `[pubsub] Redis unavailable (${err.message}); falling back to in-memory EventEmitter`,
        );
        pub.disconnect();
        sub.disconnect();
      }
    } else {
      console.log('[pubsub] REDIS_URL not set; using in-memory EventEmitter');
    }

    this.mode = 'memory';
    this.localEmitter.removeAllListeners(CHANNEL_PATTERN);
    this.localEmitter.on(CHANNEL_PATTERN, ({ matchId, event }) => {
      this.dispatch(matchId, event);
    });
    return this.mode;
  }

  async publish(matchId, event) {
    if (!matchId || !event || !ALLOWED_EVENT_TYPES.has(event.type)) {
      throw new Error(`Invalid match event type: ${event?.type}`);
    }

    const payload = {
      ...event,
      matchId,
      publishedAt: event.publishedAt ?? Date.now(),
    };

    if (this.mode === 'redis' && this.pubClient) {
      await this.pubClient.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(payload));
      return;
    }

    this.localEmitter.emit(CHANNEL_PATTERN, { matchId, event: payload });
  }

  async close() {
    this.handlers.clear();
    if (this.subClient) {
      await this.subClient.punsubscribe(CHANNEL_PATTERN).catch(() => {});
      await this.subClient.quit().catch(() => {});
      this.subClient = null;
    }
    if (this.pubClient) {
      await this.pubClient.quit().catch(() => {});
      this.pubClient = null;
    }
  }
}

export const pubsub = new PubSubService();
