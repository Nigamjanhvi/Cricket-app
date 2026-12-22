import { env } from '../config/env.js';
import { dataStore } from '../models/store.js';
import {
  applySimulatedDelivery,
  generateRealisticDelivery,
} from '../utils/scoreEngine.js';
import { matchEventBus } from './eventBus.js';

class BallSimulator {
  constructor() {
    this.timers = new Map();
    this.inFlight = new Set();
    this.lastSeqByMatch = new Map();
  }

  async nextSeq(matchId) {
    if (!this.lastSeqByMatch.has(matchId)) {
      const persisted = await dataStore.getLastSeq(matchId);
      this.lastSeqByMatch.set(matchId, persisted);
    }
    const next = this.lastSeqByMatch.get(matchId) + 1;
    this.lastSeqByMatch.set(matchId, next);
    return next;
  }

  isRunning(matchId) {
    return this.timers.has(matchId);
  }

  start(matchId = 'demo', intervalMs = env.simulatorIntervalMs) {
    if (this.timers.has(matchId)) {
      return { running: true, matchId };
    }
    const timer = setInterval(() => {
      this.tick(matchId).catch((err) => {
        console.error(`[simulator:${matchId}] tick failed:`, err.message);
      });
    }, intervalMs);
    // Allow graceful exit if process is shutting down.
    timer.unref?.();
    this.timers.set(matchId, timer);
    console.log(`[simulator] Started always-live feed for "${matchId}" every ${intervalMs}ms`);
    return { running: true, matchId };
  }

  pause(matchId = 'demo') {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
    return { running: false, matchId };
  }

  stopAll() {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
  }

  async tick(matchId = 'demo', customDelivery = null) {
    if (this.inFlight.has(matchId)) {
      return null;
    }
    this.inFlight.add(matchId);

    try {
      const match = await dataStore.findMatchById(matchId);
      if (!match) {
        const err = new Error(`Match "${matchId}" not found`);
        err.statusCode = 404;
        throw err;
      }

      const seq = await this.nextSeq(matchId);
      const delivery = customDelivery ?? generateRealisticDelivery();
      const { ball, match: updatedMatch, lifecycleEvent } = applySimulatedDelivery(
        match,
        seq,
        delivery,
        new Date(),
      );

      const savedBall = await dataStore.insertBall(ball);
      const savedMatch = await dataStore.upsertMatch(updatedMatch);

      matchEventBus.emit('ball', {
        matchId,
        ball: savedBall,
        match: savedMatch,
        lifecycleEvent,
      });
      matchEventBus.emit('match:update', {
        matchId,
        match: savedMatch,
      });
      if (lifecycleEvent?.type === 'innings:switch') {
        matchEventBus.emit('innings:switch', { matchId, ...lifecycleEvent });
      } else if (lifecycleEvent?.type === 'match:looped') {
        matchEventBus.emit('match:looped', { matchId, ...lifecycleEvent });
      }

      return { ball: savedBall, match: savedMatch, lifecycleEvent };
    } finally {
      this.inFlight.delete(matchId);
    }
  }
}

export const ballSimulator = new BallSimulator();
