import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySimulatedDelivery,
  createInitialMatch,
  formatOvers,
  formatRunRate,
} from './scoreEngine.js';

test('formatOvers and formatRunRate follow X.Y and 2-decimal rules', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(14), '2.2');
  assert.equal(formatRunRate(0, 0), '0.00');
  assert.equal(formatRunRate(15, 6), '15.00');
  assert.equal(formatRunRate(20, 14), '8.57');
});

test('wides and noballs add 1 extra run without incrementing legalBalls', () => {
  let match = createInitialMatch({ _id: 'demo', oversLimit: 2 });

  const wideStep = applySimulatedDelivery(match, 1, {
    runs: 0,
    extrasType: 'wide',
    extrasRuns: 1,
    isWicket: false,
  });
  assert.equal(wideStep.ball.seq, 1);
  assert.equal(wideStep.ball.isLegalBall, false);
  assert.equal(wideStep.ball.extrasRuns, 1);
  assert.equal(wideStep.match.scoreboard.runs, 1);
  assert.equal(wideStep.match.scoreboard.legalBalls, 0);
  assert.equal(wideStep.match.scoreboard.oversDisplay, '0.0');

  const noBallStep = applySimulatedDelivery(wideStep.match, 2, {
    runs: 0,
    extrasType: 'noball',
    extrasRuns: 1,
    isWicket: false,
  });
  assert.equal(noBallStep.ball.seq, 2);
  assert.equal(noBallStep.ball.isLegalBall, false);
  assert.equal(noBallStep.match.scoreboard.runs, 2);
  assert.equal(noBallStep.match.scoreboard.legalBalls, 0);
});

test('innings switch and demo match loop preserve strictly increasing seq', () => {
  let match = createInitialMatch({ _id: 'demo', oversLimit: 1 });
  let seq = 0;

  // Complete innings 1 (6 legal balls of 2 runs = 12/0, target 13)
  for (let i = 0; i < 6; i++) {
    seq += 1;
    const res = applySimulatedDelivery(match, seq, {
      runs: 2,
      extrasType: 'none',
      extrasRuns: 0,
      isWicket: false,
    });
    match = res.match;
    if (i === 5) {
      assert.equal(res.lifecycleEvent?.type, 'innings:switch');
      assert.equal(res.lifecycleEvent?.target, 13);
    }
  }

  assert.equal(match.currentInnings, 2);
  assert.equal(match.scoreboard.target, 13);
  assert.equal(match.scoreboard.battingTeam, 'Australia');

  // Complete innings 2 with 3 sixes -> target chased, loops back to innings 1
  for (let i = 0; i < 3; i++) {
    seq += 1;
    const res = applySimulatedDelivery(match, seq, {
      runs: 6,
      extrasType: 'none',
      extrasRuns: 0,
      isWicket: false,
    });
    match = res.match;
    if (i === 2) {
      assert.equal(res.lifecycleEvent?.type, 'match:looped');
      assert.equal(res.ball.seq, 9);
    }
  }

  assert.equal(match.currentInnings, 1);
  assert.equal(match.scoreboard.runs, 0);
  assert.equal(match.scoreboard.target, null);
  assert.equal(seq, 9);
});
