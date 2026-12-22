import { formatOvers, formatRunRate } from './scoreEngine.js';

/**
 * Isolates only the balls belonging to the latest match iteration.
 * Because the demo match keeps `seq` strictly increasing while looping from
 * innings 2 back to innings 1, walking backward stops at the last loop boundary.
 */
export function selectCurrentIterationBalls(allBalls) {
  if (!Array.isArray(allBalls) || allBalls.length === 0) return [];
  const sorted = [...allBalls].sort((a, b) => a.seq - b.seq);
  const current = [sorted[sorted.length - 1]];

  for (let i = sorted.length - 2; i >= 0; i--) {
    const older = sorted[i];
    const newer = sorted[i + 1];
    // Loop reset detected: innings wrapped backward (e.g. 2 -> 1) or over jumped back in same innings.
    if (older.innings > newer.innings) break;
    if (older.innings === newer.innings && older.over > newer.over) break;
    current.push(older);
  }

  return current.reverse();
}

/**
 * Isolates the most recent contiguous run of deliveries for a given innings number.
 * Safe to call immediately after an innings switch OR right after a match loops to innings 1.
 */
export function selectLatestInningsRun(allBalls, targetInnings) {
  if (!Array.isArray(allBalls) || allBalls.length === 0) return [];
  const sorted = [...allBalls].sort((a, b) => a.seq - b.seq);

  let endIdx = -1;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].innings === targetInnings) {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) return [];

  const run = [sorted[endIdx]];
  for (let i = endIdx - 1; i >= 0; i--) {
    const older = sorted[i];
    const newer = sorted[i + 1];
    if (older.innings !== targetInnings) break;
    if (older.over > newer.over) break;
    run.push(older);
  }
  return run.reverse();
}

/**
 * Computes deterministic, ground-truth cricket statistics from a single innings' balls.
 */
export function aggregateInningsStats(inningsNumber, balls, battingTeam = null) {
  const ordered = [...(balls ?? [])].sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extrasTotal = 0;
  let wides = 0;
  let noballs = 0;

  /** @type {Map<string, { name: string, runs: number, ballsFaced: number, fours: number, sixes: number, out: boolean, dismissal: string | null }>} */
  const batterMap = new Map();
  /** @type {Map<string, { name: string, legalBalls: number, runsConceded: number, wickets: number }>} */
  const bowlerMap = new Map();
  const fallOfWickets = [];

  let partnerRuns = 0;
  let partnerBalls = 0;
  const partnerBatters = new Set();

  for (const ball of ordered) {
    const extras = Number(ball.extrasRuns ?? 0);
    const batRuns = Number(ball.runs ?? 0);
    const totalBallRuns = batRuns + extras;

    runs += totalBallRuns;
    extrasTotal += extras;
    if (ball.extrasType === 'wide') wides += 1;
    if (ball.extrasType === 'noball') noballs += 1;
    if (ball.isLegalBall) legalBalls += 1;

    // Batter stats (wides do not count as a ball faced in cricket)
    const batter = batterMap.get(ball.batter) ?? {
      name: ball.batter,
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      out: false,
      dismissal: null,
    };
    if (ball.extrasType !== 'wide') {
      batter.ballsFaced += 1;
    }
    batter.runs += batRuns;
    if (batRuns === 4) batter.fours += 1;
    if (batRuns === 6) batter.sixes += 1;
    if (ball.isWicket) {
      batter.out = true;
      batter.dismissal = `${ball.wicketType ?? 'out'} b ${ball.bowler}`;
    }
    batterMap.set(ball.batter, batter);

    // Bowler stats
    const bowler = bowlerMap.get(ball.bowler) ?? {
      name: ball.bowler,
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
    };
    if (ball.isLegalBall) bowler.legalBalls += 1;
    bowler.runsConceded += totalBallRuns;
    if (ball.isWicket) bowler.wickets += 1;
    bowlerMap.set(ball.bowler, bowler);

    // Partnership tracking
    partnerRuns += totalBallRuns;
    if (ball.extrasType !== 'wide') partnerBalls += 1;
    partnerBatters.add(ball.batter);

    if (ball.isWicket) {
      wickets += 1;
      fallOfWickets.push({
        wicketNumber: wickets,
        score: `${runs}/${wickets}`,
        oversDisplay: formatOvers(legalBalls),
        batter: ball.batter,
        bowler: ball.bowler,
        wicketType: ball.wicketType ?? 'out',
      });
      partnerRuns = 0;
      partnerBalls = 0;
      partnerBatters.clear();
    }
  }

  const batters = [...batterMap.values()].map((b) => ({
    ...b,
    strikeRate: b.ballsFaced > 0 ? ((b.runs / b.ballsFaced) * 100).toFixed(2) : '0.00',
  }));

  const bowlers = [...bowlerMap.values()].map((bw) => ({
    name: bw.name,
    legalBalls: bw.legalBalls,
    oversDisplay: formatOvers(bw.legalBalls),
    runsConceded: bw.runsConceded,
    wickets: bw.wickets,
    economy:
      bw.legalBalls > 0 ? (bw.runsConceded / (bw.legalBalls / 6)).toFixed(2) : '0.00',
  }));

  const last12Balls = ordered.slice(-12).map((b) => ({
    seq: b.seq,
    over: b.over,
    ballInOver: b.ballInOver,
    runs: b.runs,
    extrasType: b.extrasType,
    extrasRuns: b.extrasRuns,
    isWicket: b.isWicket,
    wicketType: b.wicketType,
    batter: b.batter,
    bowler: b.bowler,
  }));

  return {
    innings: inningsNumber,
    battingTeam,
    runs,
    wickets,
    legalBalls,
    oversDisplay: formatOvers(legalBalls),
    runRate: formatRunRate(runs, legalBalls),
    extrasTotal,
    wides,
    noballs,
    batters,
    bowlers,
    fallOfWickets,
    currentPartnership: {
      runs: partnerRuns,
      balls: partnerBalls,
      batters: [...partnerBatters],
    },
    last12Balls,
  };
}

/**
 * Computes full grounded match stats JSON passed to Gemini for "Ask the Match" (M6b).
 */
export function aggregateMatchStats(match, allBalls) {
  const iterBalls = selectCurrentIterationBalls(allBalls);
  const inn1Balls = iterBalls.filter((b) => b.innings === 1);
  const inn2Balls = iterBalls.filter((b) => b.innings === 2);

  const inningsData = {};
  if (inn1Balls.length > 0 || match.currentInnings === 1) {
    inningsData.innings1 = aggregateInningsStats(1, inn1Balls, match.teamA);
  }
  if (inn2Balls.length > 0 || match.currentInnings === 2) {
    inningsData.innings2 = aggregateInningsStats(2, inn2Balls, match.teamB);
  }

  const activeBalls = match.currentInnings === 2 ? inn2Balls : inn1Balls;
  const activeStats = aggregateInningsStats(
    match.currentInnings,
    activeBalls,
    match.scoreboard?.battingTeam ?? (match.currentInnings === 2 ? match.teamB : match.teamA),
  );

  return {
    matchId: match._id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    status: match.status,
    oversLimit: match.oversLimit,
    currentInnings: match.currentInnings,
    scoreboard: match.scoreboard,
    totalRuns: activeStats.runs,
    totalWickets: activeStats.wickets,
    overs: activeStats.oversDisplay,
    runRate: activeStats.runRate,
    batters: activeStats.batters,
    bowlers: activeStats.bowlers,
    fallOfWickets: activeStats.fallOfWickets,
    currentPartnership: activeStats.currentPartnership,
    last12Balls: iterBalls.slice(-12).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      over: b.over,
      ballInOver: b.ballInOver,
      runs: b.runs,
      extrasType: b.extrasType,
      extrasRuns: b.extrasRuns,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
      batter: b.batter,
      bowler: b.bowler,
    })),
    inningsBreakdown: inningsData,
  };
}
