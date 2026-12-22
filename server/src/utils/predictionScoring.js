export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

export function isValidBucket(bucket) {
  return typeof bucket === 'string' && VALID_BUCKETS.includes(bucket);
}

export function bucketForRuns(totalRuns) {
  const safeRuns = Math.max(0, Number(totalRuns) || 0);
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

export function scorePredictionBucket(predictedBucket, actualBucket) {
  const predIdx = VALID_BUCKETS.indexOf(predictedBucket);
  const actualIdx = VALID_BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) return 0;

  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Checks whether a target (innings, over) has already started or finished.
 * Fans may only predict upcoming overs (before the first legal ball of that over).
 */
export function isOverLocked(match, targetInnings, targetOver) {
  if (!match || !match.scoreboard) {
    return { locked: true, reason: 'Match state unavailable.' };
  }
  const currentInnings = match.currentInnings;
  const legalBalls = match.scoreboard.legalBalls ?? 0;
  const currentOver = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;

  if (targetInnings < currentInnings) {
    return { locked: true, reason: 'That innings has already ended.' };
  }
  if (targetInnings === currentInnings) {
    if (targetOver < currentOver) {
      return { locked: true, reason: 'That over has already finished.' };
    }
    if (targetOver === currentOver && ballsInCurrentOver > 0) {
      return { locked: true, reason: 'That over has already started.' };
    }
  }
  if (targetOver >= match.oversLimit) {
    return {
      locked: true,
      reason: `Over must be less than oversLimit (${match.oversLimit}).`,
    };
  }
  return { locked: false, reason: null };
}
