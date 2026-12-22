import { dataStore } from '../models/store.js';
import {
  bucketForRuns,
  isOverLocked,
  isValidBucket,
  scorePredictionBucket,
} from '../utils/predictionScoring.js';
import { matchEventBus } from './eventBus.js';
import { pubsub } from './pubsub.js';

export async function submitPrediction({ matchId, user, innings, over, bucket }) {
  const match = await dataStore.findMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.statusCode = 404;
    throw err;
  }

  if (!isValidBucket(bucket)) {
    const err = new Error('Invalid bucket. Must be "0-5", "6-10", or "11+".');
    err.statusCode = 400;
    throw err;
  }

  const parsedInnings = Number(innings);
  const parsedOver = Number(over);
  if (parsedInnings !== 1 && parsedInnings !== 2) {
    const err = new Error('Innings must be 1 or 2.');
    err.statusCode = 400;
    throw err;
  }
  if (!Number.isInteger(parsedOver) || parsedOver < 0) {
    const err = new Error('Over must be a non-negative integer.');
    err.statusCode = 400;
    throw err;
  }

  const lock = isOverLocked(match, parsedInnings, parsedOver);
  if (lock.locked) {
    const err = new Error(lock.reason);
    err.statusCode = 409;
    throw err;
  }

  const existing = await dataStore.findPrediction(matchId, user.id, parsedInnings, parsedOver);
  if (existing) {
    const err = new Error('You have already submitted a prediction for this over.');
    err.statusCode = 409;
    throw err;
  }

  try {
    return await dataStore.createPrediction({
      matchId,
      userId: user.id,
      userName: user.name,
      innings: parsedInnings,
      over: parsedOver,
      bucket,
      points: null,
      createdAt: new Date(),
    });
  } catch (err) {
    if (err.code === 11000) {
      const conflict = new Error('You have already submitted a prediction for this over.');
      conflict.statusCode = 409;
      throw conflict;
    }
    throw err;
  }
}

export async function getMatchLeaderboard(matchId) {
  const match = await dataStore.findMatchById(matchId);
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.statusCode = 404;
    throw err;
  }
  return dataStore.getLeaderboard(matchId);
}

export async function getUserPredictions(matchId, userId) {
  return dataStore.listUserPredictions(matchId, userId);
}

export async function scoreCompletedOver({ matchId, innings, over }) {
  const overBalls = await dataStore.getBallsForOver(matchId, innings, over);
  if (overBalls.length === 0) return null;

  const actualRuns = overBalls.reduce(
    (sum, b) => sum + (b.runs ?? 0) + (b.extrasRuns ?? 0),
    0,
  );
  const actualBucket = bucketForRuns(actualRuns);

  const unscored = await dataStore.listUnscoredPredictionsForOver(matchId, innings, over);
  let scoredCount = 0;

  for (const pred of unscored) {
    const pts = scorePredictionBucket(pred.bucket, actualBucket);
    await dataStore.setPredictionPoints(pred.id ?? pred._id, pts);
    scoredCount += 1;
  }

  const leaderboard = await dataStore.getLeaderboard(matchId);

  await pubsub.publish(matchId, {
    type: 'leaderboard_update',
    innings,
    over,
    actualRuns,
    actualBucket,
    scoredCount,
    leaderboard,
  });

  return { actualRuns, actualBucket, scoredCount, leaderboard };
}

let scoringHookRegistered = false;

export function registerPredictionScoringHook() {
  if (scoringHookRegistered) return;
  scoringHookRegistered = true;

  matchEventBus.on('ball', ({ matchId, ball }) => {
    if (ball.isLegalBall && ball.ballInOver === 6) {
      scoreCompletedOver({
        matchId,
        innings: ball.innings,
        over: ball.over,
      }).catch((err) => {
        console.error(
          `[predictions] Failed scoring over ${ball.innings}.${ball.over} for ${matchId}:`,
          err.message,
        );
      });
    }
  });
}
