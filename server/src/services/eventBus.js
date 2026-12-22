import { EventEmitter } from 'node:events';

/**
 * Process-wide EventEmitter decoupling ball simulation from Phase 2 WebSocket broadcast.
 * Events:
 *   - 'ball'          -> ({ matchId, ball, match, lifecycleEvent })
 *   - 'match:update'  -> ({ matchId, match })
 *   - 'innings:switch'-> ({ matchId, inningsCompleted, firstInningsScore, target })
 *   - 'match:looped'  -> ({ matchId, resultSummary, finalScore })
 */
export const matchEventBus = new EventEmitter();
matchEventBus.setMaxListeners(50);
