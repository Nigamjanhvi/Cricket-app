import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBallDelivery,
  ballsToOvers,
  computeOverSummaries,
  formatRunRate,
  oversToBalls,
  rebuildInningsFromBalls,
  startSecondInnings,
} from './cricketEngine.ts';
import type { BallEventDocument, MatchDocument } from './types.ts';

function createFixtureMatch(): MatchDocument {
  return {
    matchId: 'test-match-1',
    series: 'Test Series',
    matchNumber: '1st T20I',
    format: 'T20',
    venue: 'MCG',
    city: 'Melbourne',
    startTime: '2026-12-22T14:00:00.000Z',
    toss: 'India won the toss and elected to bat',
    status: 'live',
    resultText: '',
    maxOversPerInnings: 2,
    target: null,
    currentInningsIndex: 0,
    teams: {
      home: {
        code: 'IND',
        name: 'India',
        color: '#0B6E4F',
        squad: ['Rohit', 'Gill', 'Kohli', 'SKY', 'Hardik', 'Jadeja', 'Bumrah'],
      },
      away: {
        code: 'AUS',
        name: 'Australia',
        color: '#B45309',
        squad: ['Head', 'Marsh', 'Maxwell', 'Stoinis', 'Cummins', 'Starc'],
      },
    },
    innings: [
      {
        inningsNumber: 1,
        battingTeam: 'India',
        bowlingTeam: 'Australia',
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        maxOvers: 2,
        extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
        batters: [
          {
            name: 'Rohit',
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            isOut: false,
            dismissalText: 'not out',
            order: 1,
          },
          {
            name: 'Gill',
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            isOut: false,
            dismissalText: 'not out',
            order: 2,
          },
        ],
        bowlers: [
          {
            name: 'Starc',
            legalBalls: 0,
            maidens: 0,
            runsConceded: 0,
            wickets: 0,
            dots: 0,
            wides: 0,
            noBalls: 0,
          },
        ],
        striker: 'Rohit',
        nonStriker: 'Gill',
        currentBowler: 'Starc',
        nextBatterIndex: 2,
        fallOfWickets: [],
        isComplete: false,
        currentOverRuns: 0,
      },
    ],
    heroImage: '/src/assets/images/stadium_wankhede_night_1797953586516.jpg',
    updatedAt: '2026-12-22T14:00:00.000Z',
  };
}

test('ballsToOvers and oversToBalls convert accurately', () => {
  assert.equal(ballsToOvers(0), '0.0');
  assert.equal(ballsToOvers(5), '0.5');
  assert.equal(ballsToOvers(6), '1.0');
  assert.equal(ballsToOvers(14), '2.2');
  assert.equal(oversToBalls('2.2'), 14);
  assert.equal(oversToBalls('19.5'), 119);
  assert.throws(() => oversToBalls('2.6'));
});

test('formatRunRate calculates CRR safely', () => {
  assert.equal(formatRunRate(0, 0), '0.00');
  assert.equal(formatRunRate(12, 6), '12.00');
  assert.equal(formatRunRate(45, 30), '9.00');
});

test('applyBallDelivery handles boundaries, strike rotation, wides, and wickets', () => {
  let match = createFixtureMatch();
  const balls: BallEventDocument[] = [];

  // Ball 1: Rohit hits a 4 (stays on strike)
  let res = applyBallDelivery(match, balls, { batRuns: 4, idempotencyKey: 'k1' }, { eventId: 'e1' });
  match = res.match;
  balls.push(res.ball);
  assert.equal(match.innings[0].runs, 4);
  assert.equal(match.innings[0].legalBalls, 1);
  assert.equal(match.innings[0].striker, 'Rohit');
  assert.equal(res.ball.isFour, true);

  // Idempotency replay returns same event without double counting
  const replay = applyBallDelivery(match, balls, { batRuns: 4, idempotencyKey: 'k1' }, { eventId: 'e1-dup' });
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.match.innings[0].runs, 4);

  // Wide ball: +1 extra, legalBalls unchanged, Rohit stays on strike
  res = applyBallDelivery(match, balls, { batRuns: 0, extraType: 'wide', extraRuns: 1 }, { eventId: 'e2' });
  match = res.match;
  balls.push(res.ball);
  assert.equal(match.innings[0].runs, 5);
  assert.equal(match.innings[0].legalBalls, 1);
  assert.equal(match.innings[0].extras.wides, 1);
  assert.equal(match.innings[0].striker, 'Rohit');

  // Single rotates strike to Gill
  res = applyBallDelivery(match, balls, { batRuns: 1 }, { eventId: 'e3' });
  match = res.match;
  balls.push(res.ball);
  assert.equal(match.innings[0].runs, 6);
  assert.equal(match.innings[0].legalBalls, 2);
  assert.equal(match.innings[0].striker, 'Gill');

  // Wicket removes Gill and brings in Kohli
  res = applyBallDelivery(
    match,
    balls,
    { batRuns: 0, isWicket: true, wicketKind: 'caught', fielder: 'Maxwell' },
    { eventId: 'e4' },
  );
  match = res.match;
  balls.push(res.ball);
  assert.equal(match.innings[0].wickets, 1);
  assert.equal(match.innings[0].striker, 'Kohli');
  assert.equal(match.innings[0].fallOfWickets.length, 1);
  assert.equal(match.innings[0].fallOfWickets[0].batter, 'Gill');
});

test('innings break triggers after maxOvers and chase completes match', () => {
  let match = createFixtureMatch();
  const balls: BallEventDocument[] = [];

  for (let i = 0; i < 12; i++) {
    const res = applyBallDelivery(match, balls, { batRuns: 1 }, { eventId: `inn1-${i}` });
    match = res.match;
    balls.push(res.ball);
  }
  assert.equal(match.status, 'innings_break');
  assert.equal(match.target, 13);

  // Start second innings and chase down 13 with three sixes (actually 12 + 6 = 18 >= 13)
  match = startSecondInnings(match);
  assert.equal(match.status, 'live');
  assert.equal(match.currentInningsIndex, 1);

  for (let i = 0; i < 3; i++) {
    const res = applyBallDelivery(match, balls, { batRuns: 6 }, { eventId: `inn2-${i}` });
    match = res.match;
    balls.push(res.ball);
  }
  assert.equal(match.status, 'completed');
  assert.match(match.resultText, /Australia won by 10 wickets/);

  // Undo last ball via rebuildInningsFromBalls restores in-progress chase
  const undoneMatch = rebuildInningsFromBalls(createFixtureMatch(), balls.slice(0, -1));
  assert.equal(undoneMatch.status, 'live');
  assert.equal(undoneMatch.innings[1].runs, 12);
  assert.equal(computeOverSummaries(balls).length, 3);
});
