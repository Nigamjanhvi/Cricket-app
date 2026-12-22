const TEAM_PLAYERS = {
  India: [
    'Y. Jaiswal',
    'S. Gill',
    'S. Yadav',
    'T. Varma',
    'H. Pandya',
    'R. Singh',
    'A. Patel',
    'K. Yadav',
    'A. Singh',
    'M. Siraj',
    'J. Bumrah',
  ],
  Australia: [
    'T. Head',
    'M. Marsh',
    'J. Inglis',
    'G. Maxwell',
    'M. Stoinis',
    'T. David',
    'P. Cummins',
    'A. Zampa',
    'S. Abbott',
    'J. Hazlewood',
    'M. Starc',
  ],
};

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'run_out', 'stumped'];

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function formatRunRate(runs, legalBalls) {
  if (legalBalls <= 0) return '0.00';
  return (runs / (legalBalls / 6)).toFixed(2);
}

export function createInitialScoreboard(battingTeam, innings = 1, target = null) {
  return {
    innings,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    oversDisplay: '0.0',
    runRate: '0.00',
    battingTeam,
    target,
  };
}

export function createInitialMatch({
  _id = 'demo',
  title = 'India vs Australia · Live T20',
  teamA = 'India',
  teamB = 'Australia',
  oversLimit = 5,
} = {}) {
  return {
    _id,
    title,
    teamA,
    teamB,
    status: 'live',
    currentInnings: 1,
    oversLimit,
    scoreboard: createInitialScoreboard(teamA, 1, null),
  };
}

export function generateRealisticDelivery(rng = Math.random) {
  const roll = rng();

  if (roll < 0.06) {
    return {
      runs: 0,
      extrasType: 'wide',
      extrasRuns: 1,
      isLegalBall: false,
      isWicket: false,
      wicketType: null,
    };
  }
  if (roll < 0.09) {
    return {
      runs: 0,
      extrasType: 'noball',
      extrasRuns: 1,
      isLegalBall: false,
      isWicket: false,
      wicketType: null,
    };
  }
  if (roll < 0.16) {
    const wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
    return {
      runs: 0,
      extrasType: 'none',
      extrasRuns: 0,
      isLegalBall: true,
      isWicket: true,
      wicketType,
    };
  }
  if (roll < 0.42) {
    return { runs: 0, extrasType: 'none', extrasRuns: 0, isLegalBall: true, isWicket: false, wicketType: null };
  }
  if (roll < 0.68) {
    return { runs: 1, extrasType: 'none', extrasRuns: 0, isLegalBall: true, isWicket: false, wicketType: null };
  }
  if (roll < 0.80) {
    return { runs: 2, extrasType: 'none', extrasRuns: 0, isLegalBall: true, isWicket: false, wicketType: null };
  }
  if (roll < 0.82) {
    return { runs: 3, extrasType: 'none', extrasRuns: 0, isLegalBall: true, isWicket: false, wicketType: null };
  }
  if (roll < 0.94) {
    return { runs: 4, extrasType: 'none', extrasRuns: 0, isLegalBall: true, isWicket: false, wicketType: null };
  }
  return { runs: 6, extrasType: 'none', extrasRuns: 0, isLegalBall: true, isWicket: false, wicketType: null };
}

function pickPlayers(match, scoreboard) {
  const battingSquad = TEAM_PLAYERS[scoreboard.battingTeam] ?? [
    `${scoreboard.battingTeam} Opener 1`,
    `${scoreboard.battingTeam} Opener 2`,
    `${scoreboard.battingTeam} Batter 3`,
  ];
  const bowlingTeam = scoreboard.battingTeam === match.teamA ? match.teamB : match.teamA;
  const bowlingSquad = TEAM_PLAYERS[bowlingTeam] ?? [
    `${bowlingTeam} Bowler 1`,
    `${bowlingTeam} Bowler 2`,
  ];

  const batterIdx = Math.min(battingSquad.length - 1, scoreboard.wickets + (scoreboard.legalBalls % 2));
  const overIndex = Math.floor(scoreboard.legalBalls / 6);
  const bowlerIdx = (bowlingSquad.length - 1 - (overIndex % Math.min(5, bowlingSquad.length)) + bowlingSquad.length) % bowlingSquad.length;

  return {
    batter: battingSquad[batterIdx],
    bowler: bowlingSquad[bowlerIdx],
  };
}

/**
 * Pure state transition for a single simulated delivery.
 * Preserves strictly increasing `seq` even across innings transitions and demo loops.
 */
export function applySimulatedDelivery(match, nextSeq, delivery, now = new Date()) {
  const sb = { ...match.scoreboard };
  const currentInnings = sb.innings;
  const over = Math.floor(sb.legalBalls / 6);

  const isWideOrNoBall = delivery.extrasType === 'wide' || delivery.extrasType === 'noball';
  const extrasRuns = isWideOrNoBall ? Math.max(1, delivery.extrasRuns ?? 1) : 0;
  const runs = isWideOrNoBall ? 0 : Math.min(6, Math.max(0, delivery.runs ?? 0));
  const isLegalBall = !isWideOrNoBall;
  const isWicket = Boolean(delivery.isWicket) && !isWideOrNoBall;
  const wicketType = isWicket ? delivery.wicketType ?? 'caught' : null;
  const ballInOver = isLegalBall ? (sb.legalBalls % 6) + 1 : sb.legalBalls % 6;

  const { batter, bowler } = pickPlayers(match, sb);

  const ball = {
    matchId: match._id,
    seq: nextSeq,
    innings: currentInnings,
    over,
    ballInOver,
    runs,
    extrasType: delivery.extrasType ?? 'none',
    extrasRuns,
    isLegalBall,
    isWicket,
    wicketType,
    batter,
    bowler,
    commentary: '',
    timestamp: now,
  };

  // Apply delivery to scoreboard
  sb.runs += runs + extrasRuns;
  if (isWicket) {
    sb.wickets += 1;
  }
  if (isLegalBall) {
    sb.legalBalls += 1;
  }
  sb.oversDisplay = formatOvers(sb.legalBalls);
  sb.runRate = formatRunRate(sb.runs, sb.legalBalls);

  const maxLegalBalls = match.oversLimit * 6;
  const allOut = sb.wickets >= 10;
  const oversDone = sb.legalBalls >= maxLegalBalls;
  const targetChased = currentInnings === 2 && sb.target !== null && sb.runs >= sb.target;

  let lifecycleEvent = null;
  let updatedMatch = {
    ...match,
    status: 'live',
    currentInnings,
    scoreboard: sb,
  };

  if (currentInnings === 1 && (allOut || oversDone)) {
    const target = sb.runs + 1;
    updatedMatch = {
      ...match,
      status: 'live',
      currentInnings: 2,
      scoreboard: createInitialScoreboard(match.teamB, 2, target),
    };
    lifecycleEvent = {
      type: 'innings:switch',
      inningsCompleted: 1,
      firstInningsScore: `${sb.runs}/${sb.wickets}`,
      target,
    };
  } else if (currentInnings === 2 && (targetChased || allOut || oversDone)) {
    const resultSummary = targetChased
      ? `${sb.battingTeam} chased ${sb.target} with ${10 - sb.wickets} wicket(s) left`
      : sb.runs === sb.target - 1
        ? `Match tied at ${sb.runs}`
        : `${match.teamA} defended ${sb.target - 1} by ${sb.target - 1 - sb.runs} run(s)`;

    // Reset seamlessly into a fresh innings 1 for always-live demo loop while keeping seq strictly increasing.
    updatedMatch = {
      ...match,
      status: 'live',
      currentInnings: 1,
      scoreboard: createInitialScoreboard(match.teamA, 1, null),
    };
    lifecycleEvent = {
      type: 'match:looped',
      resultSummary,
      finalScore: `${sb.runs}/${sb.wickets}`,
    };
  }

  return { ball, match: updatedMatch, lifecycleEvent };
}
