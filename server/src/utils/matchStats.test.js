import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateInningsStats,
  aggregateMatchStats,
  selectCurrentIterationBalls,
  selectLatestInningsRun,
} from './matchStats.js';

function makeBall(overrides) {
  return {
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    runs: 0,
    extrasType: 'none',
    extrasRuns: 0,
    isLegalBall: true,
    isWicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    commentary: '',
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

test('selectCurrentIterationBalls isolates only the latest demo match loop', () => {
  const all = [
    makeBall({ seq: 10, innings: 1, over: 0, ballInOver: 1, runs: 4 }),
    makeBall({ seq: 11, innings: 2, over: 0, ballInOver: 1, runs: 6 }),
    makeBall({ seq: 12, innings: 1, over: 0, ballInOver: 1, runs: 1 }),
    makeBall({ seq: 13, innings: 1, over: 0, ballInOver: 2, runs: 4 }),
  ];
  const current = selectCurrentIterationBalls(all);
  assert.deepEqual(
    current.map((b) => b.seq),
    [12, 13],
  );
});

test('selectLatestInningsRun returns the completed innings even after loop reset', () => {
  const all = [
    makeBall({ seq: 1, innings: 1, over: 0, runs: 4 }),
    makeBall({ seq: 2, innings: 2, over: 0, runs: 2 }),
    makeBall({ seq: 3, innings: 2, over: 0, runs: 6 }),
    makeBall({ seq: 4, innings: 1, over: 0, runs: 1 }),
  ];
  const inn2 = selectLatestInningsRun(all, 2);
  assert.deepEqual(
    inn2.map((b) => b.seq),
    [2, 3],
  );
});

test('aggregateInningsStats computes exact batters, bowlers, extras, partnership and fall of wickets', () => {
  const balls = [
    makeBall({ seq: 1, over: 0, ballInOver: 1, runs: 4, batter: 'S. Gill', bowler: 'M. Starc' }),
    makeBall({
      seq: 2,
      over: 0,
      ballInOver: 2,
      runs: 0,
      extrasType: 'wide',
      extrasRuns: 1,
      isLegalBall: false,
      batter: 'S. Gill',
      bowler: 'M. Starc',
    }),
    makeBall({
      seq: 3,
      over: 0,
      ballInOver: 2,
      runs: 0,
      isWicket: true,
      wicketType: 'bowled',
      batter: 'S. Gill',
      bowler: 'M. Starc',
    }),
    makeBall({ seq: 4, over: 0, ballInOver: 3, runs: 6, batter: 'V. Kohli', bowler: 'M. Starc' }),
  ];

  const stats = aggregateInningsStats(1, balls, 'India');
  assert.equal(stats.runs, 11);
  assert.equal(stats.wickets, 1);
  assert.equal(stats.legalBalls, 3);
  assert.equal(stats.oversDisplay, '0.3');
  assert.equal(stats.wides, 1);
  assert.equal(stats.extrasTotal, 1);

  const gill = stats.batters.find((b) => b.name === 'S. Gill');
  assert.equal(gill.runs, 4);
  assert.equal(gill.ballsFaced, 2); // wide excluded
  assert.equal(gill.fours, 1);
  assert.equal(gill.out, true);

  const kohli = stats.batters.find((b) => b.name === 'V. Kohli');
  assert.equal(kohli.runs, 6);
  assert.equal(kohli.sixes, 1);
  assert.equal(kohli.strikeRate, '600.00');

  const starc = stats.bowlers.find((bw) => bw.name === 'M. Starc');
  assert.equal(starc.oversDisplay, '0.3');
  assert.equal(starc.runsConceded, 11);
  assert.equal(starc.wickets, 1);
  assert.equal(starc.economy, '22.00');

  assert.equal(stats.fallOfWickets.length, 1);
  assert.equal(stats.fallOfWickets[0].score, '5/1');
  assert.equal(stats.fallOfWickets[0].oversDisplay, '0.2');
  assert.deepEqual(stats.currentPartnership, { runs: 6, balls: 1, batters: ['V. Kohli'] });
});

test('aggregateMatchStats exposes active scoreboard, last12Balls and inningsBreakdown', () => {
  const match = {
    _id: 'demo',
    title: 'India vs Australia',
    teamA: 'India',
    teamB: 'Australia',
    status: 'live',
    oversLimit: 5,
    currentInnings: 1,
    scoreboard: {
      innings: 1,
      runs: 10,
      wickets: 0,
      legalBalls: 2,
      oversDisplay: '0.2',
      runRate: '30.00',
      battingTeam: 'India',
      target: null,
    },
  };
  const balls = [
    makeBall({ seq: 1, runs: 4 }),
    makeBall({ seq: 2, ballInOver: 2, runs: 6 }),
  ];
  const full = aggregateMatchStats(match, balls);
  assert.equal(full.totalRuns, 10);
  assert.equal(full.last12Balls.length, 2);
  assert.equal(full.inningsBreakdown.innings1.runs, 10);
});
