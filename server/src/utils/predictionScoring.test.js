import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketForRuns,
  isOverLocked,
  scorePredictionBucket,
} from './predictionScoring.js';

test('bucketForRuns maps total over runs into exact Phase 3 buckets', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(24), '11+');
});

test('scorePredictionBucket awards 10 exact, 3 adjacent, 0 distant', () => {
  assert.equal(scorePredictionBucket('0-5', '0-5'), 10);
  assert.equal(scorePredictionBucket('6-10', '6-10'), 10);
  assert.equal(scorePredictionBucket('11+', '11+'), 10);

  assert.equal(scorePredictionBucket('0-5', '6-10'), 3);
  assert.equal(scorePredictionBucket('6-10', '0-5'), 3);
  assert.equal(scorePredictionBucket('6-10', '11+'), 3);
  assert.equal(scorePredictionBucket('11+', '6-10'), 3);

  assert.equal(scorePredictionBucket('0-5', '11+'), 0);
  assert.equal(scorePredictionBucket('11+', '0-5'), 0);
});

test('isOverLocked enforces upcoming-over predictions strictly', () => {
  const midOverMatch = {
    currentInnings: 1,
    oversLimit: 5,
    scoreboard: { innings: 1, legalBalls: 8 }, // over 1, 2 balls bowled
  };

  assert.equal(isOverLocked(midOverMatch, 1, 0).locked, true);
  assert.equal(isOverLocked(midOverMatch, 1, 1).locked, true);
  assert.equal(isOverLocked(midOverMatch, 1, 2).locked, false);
  assert.equal(isOverLocked(midOverMatch, 2, 0).locked, false);
  assert.equal(isOverLocked(midOverMatch, 1, 5).locked, true);

  const inningsTwoMatch = {
    currentInnings: 2,
    oversLimit: 5,
    scoreboard: { innings: 2, legalBalls: 6 }, // start of over 1 (0 balls bowled in over 1)
  };
  assert.equal(isOverLocked(inningsTwoMatch, 1, 4).locked, true);
  assert.equal(isOverLocked(inningsTwoMatch, 2, 0).locked, true);
  assert.equal(isOverLocked(inningsTwoMatch, 2, 1).locked, false);
});
