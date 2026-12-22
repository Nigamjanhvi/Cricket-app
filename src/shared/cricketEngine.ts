import type {
  BallEventDocument,
  BatterInnings,
  BowlerInnings,
  ExtraType,
  InningsState,
  MatchDocument,
  MatchFormat,
  OverSummary,
  RecordBallInput,
  WicketKind,
} from './types.ts';

export function ballsToOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completed = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completed}.${remainder}`;
}

export function oversToBalls(overs: string | number): number {
  const raw = String(overs).trim();
  if (!raw) return 0;
  const parts = raw.split('.');
  const whole = Number.parseInt(parts[0] ?? '0', 10);
  const partial = Number.parseInt(parts[1] ?? '0', 10);
  if (Number.isNaN(whole) || Number.isNaN(partial) || whole < 0 || partial < 0 || partial > 5) {
    throw new Error(`Invalid overs notation: ${overs}`);
  }
  return whole * 6 + partial;
}

export function formatRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function formatStrikeRate(runs: number, balls: number): string {
  if (balls <= 0) return '0.0';
  return ((runs * 100) / balls).toFixed(1);
}

export function formatEconomy(runsConceded: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runsConceded * 6) / legalBalls).toFixed(2);
}

export function defaultMaxOversForFormat(format: MatchFormat): number {
  if (format === 'T20') return 20;
  if (format === 'ODI') return 50;
  return 90;
}

export function cloneMatch<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function getOrCreateBatter(innings: InningsState, name: string): BatterInnings {
  let existing = innings.batters.find((b) => b.name === name);
  if (!existing) {
    existing = {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
      order: innings.batters.length + 1,
    };
    innings.batters.push(existing);
  }
  return existing;
}

export function getOrCreateBowler(innings: InningsState, name: string): BowlerInnings {
  let existing = innings.bowlers.find((b) => b.name === name);
  if (!existing) {
    existing = {
      name,
      legalBalls: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      dots: 0,
      wides: 0,
      noBalls: 0,
    };
    innings.bowlers.push(existing);
  }
  return existing;
}

function buildDismissalText(
  kind: WicketKind,
  bowler: string,
  fielder: string | null | undefined,
): string {
  const cleanFielder = fielder?.trim();
  switch (kind) {
    case 'bowled':
      return `b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'caught':
      return cleanFielder ? `c ${cleanFielder} b ${bowler}` : `c & b ${bowler}`;
    case 'stumped':
      return cleanFielder ? `st ${cleanFielder} b ${bowler}` : `st b ${bowler}`;
    case 'run_out':
      return cleanFielder ? `run out (${cleanFielder})` : 'run out';
    case 'hit_wicket':
      return `hit wicket b ${bowler}`;
    default:
      return `b ${bowler}`;
  }
}

export function buildShortBallLabel(params: {
  batRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  isWicket: boolean;
}): string {
  const { batRuns, extraType, extraRuns, isWicket } = params;
  if (isWicket) {
    if (extraType === 'wide') return 'W+WD';
    if (extraType === 'noball') return 'W+NB';
    return 'W';
  }
  if (extraType === 'wide') return extraRuns > 1 ? `${extraRuns}WD` : 'WD';
  if (extraType === 'noball') {
    const total = batRuns + extraRuns;
    return total > 1 ? `${total}NB` : 'NB';
  }
  if (extraType === 'bye') return `${extraRuns}B`;
  if (extraType === 'legbye') return `${extraRuns}LB`;
  return String(batRuns);
}

export function generateDefaultCommentary(params: {
  bowler: string;
  batter: string;
  batRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  isWicket: boolean;
  wicketKind: WicketKind;
  fielder: string | null;
}): string {
  const { bowler, batter, batRuns, extraType, extraRuns, isWicket, wicketKind, fielder } = params;
  if (isWicket) {
    const dismissal = buildDismissalText(wicketKind, bowler, fielder);
    return `OUT! ${bowler} to ${batter} — sharp breakthrough, ${batter} departs (${dismissal}).`;
  }
  if (extraType === 'wide') {
    return `${bowler} drifts outside the guideline, signalled wide (${extraRuns} extra${extraRuns > 1 ? 's' : ''}).`;
  }
  if (extraType === 'noball') {
    return `No-ball called against ${bowler}! ${batter} takes advantage as ${batRuns + extraRuns} runs go on the board.`;
  }
  if (extraType === 'bye') {
    return `Beats the bat and sneaks past the keeper — ${extraRuns} bye${extraRuns > 1 ? 's' : ''} taken.`;
  }
  if (extraType === 'legbye') {
    return `Pads up off ${bowler}, deflects into space for ${extraRuns} leg bye${extraRuns > 1 ? 's' : ''}.`;
  }
  if (batRuns === 6) {
    return `SIX! ${batter} launches ${bowler} cleanly over the rope — pure timing off the sweet spot.`;
  }
  if (batRuns === 4) {
    return `FOUR! ${batter} cracks ${bowler} through the gap and the ball races across the turf.`;
  }
  if (batRuns === 0) {
    return `${bowler} hits a tight length to ${batter}, defended solidly back down the pitch. Dot ball.`;
  }
  if (batRuns === 1) {
    return `${batter} works ${bowler} into the outfield for a calm single, rotating the strike.`;
  }
  if (batRuns === 2) {
    return `Placed nicely into the deep by ${batter}; quick calling turns it into two runs.`;
  }
  return `${batter} drives into the long outfield off ${bowler} and they push hard for ${batRuns} runs.`;
}

function getTeamSquad(match: MatchDocument, teamName: string): string[] {
  if (match.teams.home.name === teamName || match.teams.home.code === teamName) {
    return match.teams.home.squad;
  }
  return match.teams.away.squad;
}

export interface ApplyBallResult {
  match: MatchDocument;
  ball: BallEventDocument;
  deduplicated: boolean;
}

export function applyBallDelivery(
  currentMatch: MatchDocument,
  existingBalls: BallEventDocument[],
  input: RecordBallInput,
  eventMeta: { eventId: string; createdAt?: string },
): ApplyBallResult {
  // Idempotency guard: never double-record the same client event key.
  if (input.idempotencyKey) {
    const duplicate = existingBalls.find(
      (b) => b.idempotencyKey && b.idempotencyKey === input.idempotencyKey,
    );
    if (duplicate) {
      return { match: cloneMatch(currentMatch), ball: duplicate, deduplicated: true };
    }
  }

  const nextMatch = cloneMatch(currentMatch);
  if (nextMatch.status === 'completed') {
    throw new Error('Match is already completed. Cannot record further deliveries.');
  }

  const innings = nextMatch.innings[nextMatch.currentInningsIndex];
  if (!innings) {
    throw new Error('No active innings available for this match.');
  }

  if (innings.isComplete) {
    throw new Error('Current innings is complete. Start the next innings before scoring.');
  }

  const extraType: ExtraType = input.extraType ?? 'none';
  const rawBatRuns = Math.floor(input.batRuns ?? 0);
  if (rawBatRuns < 0 || rawBatRuns > 6) {
    throw new Error('Bat runs must be between 0 and 6.');
  }

  const isWide = extraType === 'wide';
  const isNoBall = extraType === 'noball';
  const isBye = extraType === 'bye';
  const isLegBye = extraType === 'legbye';
  const isLegal = !isWide && !isNoBall;

  let extraRuns = input.extraRuns !== undefined ? Math.floor(input.extraRuns) : 0;
  if (extraRuns < 0 || extraRuns > 7) {
    throw new Error('Extra runs must be between 0 and 7.');
  }
  if ((isWide || isNoBall) && extraRuns < 1) {
    extraRuns = 1;
  }
  if ((isBye || isLegBye) && extraRuns < 1) {
    extraRuns = Math.max(1, rawBatRuns);
  }

  const batRuns = isWide || isBye || isLegBye ? 0 : rawBatRuns;
  const totalRuns = batRuns + extraRuns;
  const isWicket = Boolean(input.isWicket);
  const wicketKind: WicketKind = isWicket ? (input.wicketKind && input.wicketKind !== 'none' ? input.wicketKind : 'caught') : 'none';
  const fielder = input.fielder?.trim() || null;

  if (input.bowlerName && input.bowlerName.trim()) {
    innings.currentBowler = input.bowlerName.trim();
  }

  const strikerBefore = innings.striker;
  const nonStrikerBefore = innings.nonStriker;
  const bowlerName = innings.currentBowler;

  const batterStat = getOrCreateBatter(innings, strikerBefore);
  const bowlerStat = getOrCreateBowler(innings, bowlerName);

  const overNumber = Math.floor(innings.legalBalls / 6);
  const ballInOver = isLegal ? (innings.legalBalls % 6) + 1 : (innings.legalBalls % 6) + 1;
  const overLabel = isLegal
    ? `${overNumber}.${ballInOver}`
    : `${overNumber}.${innings.legalBalls % 6}+`;

  // Update team score and extras
  innings.runs += totalRuns;
  if (isWide) innings.extras.wides += extraRuns;
  if (isNoBall) innings.extras.noBalls += extraRuns;
  if (isBye) innings.extras.byes += extraRuns;
  if (isLegBye) innings.extras.legByes += extraRuns;
  innings.extras.total =
    innings.extras.wides +
    innings.extras.noBalls +
    innings.extras.byes +
    innings.extras.legByes;

  // Update batter stats
  if (!isWide) {
    batterStat.balls += 1;
  }
  batterStat.runs += batRuns;
  const isFour = batRuns === 4;
  const isSix = batRuns === 6;
  if (isFour) batterStat.fours += 1;
  if (isSix) batterStat.sixes += 1;

  // Update bowler stats (byes & leg byes are not debited to the bowler)
  const bowlerConceded = isBye || isLegBye ? 0 : totalRuns;
  bowlerStat.runsConceded += bowlerConceded;
  innings.currentOverRuns += bowlerConceded;

  if (isWide) bowlerStat.wides += 1;
  if (isNoBall) bowlerStat.noBalls += 1;
  if (isLegal) {
    bowlerStat.legalBalls += 1;
    innings.legalBalls += 1;
    if (bowlerConceded === 0 && !isWicket) {
      bowlerStat.dots += 1;
    }
  }

  let dismissedBatter: string | null = null;
  if (isWicket) {
    const chosenOut = input.dismissedBatter?.trim() || strikerBefore;
    dismissedBatter = chosenOut;
    const outBatterStat = getOrCreateBatter(innings, chosenOut);
    outBatterStat.isOut = true;
    outBatterStat.dismissalText = buildDismissalText(wicketKind, bowlerName, fielder);

    innings.wickets += 1;
    if (wicketKind !== 'run_out') {
      bowlerStat.wickets += 1;
    }
    innings.fallOfWickets.push({
      wicketNumber: innings.wickets,
      score: innings.runs,
      overs: ballsToOvers(innings.legalBalls),
      batter: chosenOut,
    });

    // Bring in the next batter if innings isn't all out
    if (innings.wickets < 10) {
      const squad = getTeamSquad(nextMatch, innings.battingTeam);
      const alreadyBatted = new Set(innings.batters.map((b) => b.name));
      const candidate =
        (input.nextBatter && input.nextBatter.trim()) ||
        squad.find((p) => !alreadyBatted.has(p)) ||
        `Batter ${innings.nextBatterIndex + 1}`;
      getOrCreateBatter(innings, candidate);
      innings.nextBatterIndex += 1;
      if (chosenOut === innings.nonStriker) {
        innings.nonStriker = candidate;
      } else {
        innings.striker = candidate;
      }
    }
  }

  // Rotate strike on odd physical runs between the wickets (bat runs or byes/leg-byes).
  const runsForRotation = isWide || isNoBall ? Math.max(0, totalRuns - 1) : totalRuns;
  if (runsForRotation % 2 === 1 && !innings.isComplete) {
    const prevStriker = innings.striker;
    innings.striker = innings.nonStriker;
    innings.nonStriker = prevStriker;
  }

  // End-of-over accounting (maiden check + strike rotation)
  if (isLegal && innings.legalBalls % 6 === 0) {
    if (innings.currentOverRuns === 0) {
      bowlerStat.maidens += 1;
    }
    innings.currentOverRuns = 0;
    const prevStriker = innings.striker;
    innings.striker = innings.nonStriker;
    innings.nonStriker = prevStriker;
  }

  // Check innings/match completion conditions
  const oversExhausted = innings.legalBalls >= innings.maxOvers * 6;
  const allOut = innings.wickets >= 10;
  const targetChased =
    nextMatch.currentInningsIndex === 1 &&
    nextMatch.target !== null &&
    innings.runs >= nextMatch.target;

  nextMatch.status = 'live';
  if (targetChased) {
    innings.isComplete = true;
    nextMatch.status = 'completed';
    const wicketsLeft = 10 - innings.wickets;
    nextMatch.resultText = `${innings.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
  } else if (oversExhausted || allOut) {
    innings.isComplete = true;
    if (nextMatch.currentInningsIndex === 0) {
      nextMatch.target = innings.runs + 1;
      nextMatch.status = 'innings_break';
      nextMatch.resultText = `${innings.battingTeam} set a target of ${nextMatch.target} runs`;
    } else {
      nextMatch.status = 'completed';
      const firstRuns = nextMatch.innings[0].runs;
      if (innings.runs === firstRuns) {
        nextMatch.resultText = 'Match tied';
      } else {
        const margin = firstRuns - innings.runs;
        nextMatch.resultText = `${nextMatch.innings[0].battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    }
  } else if (nextMatch.currentInningsIndex === 1 && nextMatch.target !== null) {
    const needed = nextMatch.target - innings.runs;
    const ballsLeft = Math.max(0, innings.maxOvers * 6 - innings.legalBalls);
    nextMatch.resultText = `${innings.battingTeam} need ${needed} run${needed === 1 ? '' : 's'} from ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}`;
  } else {
    nextMatch.resultText = `${innings.battingTeam} batting · CRR ${formatRunRate(innings.runs, innings.legalBalls)}`;
  }

  const maxSeq = existingBalls.reduce((max, b) => (b.sequence > max ? b.sequence : max), 0);
  const shortLabel = buildShortBallLabel({ batRuns, extraType, extraRuns, isWicket });
  const commentary =
    input.commentary?.trim() ||
    generateDefaultCommentary({
      bowler: bowlerName,
      batter: strikerBefore,
      batRuns,
      extraType,
      extraRuns,
      isWicket,
      wicketKind,
      fielder,
    });

  const createdAt = eventMeta.createdAt ?? new Date().toISOString();
  nextMatch.updatedAt = createdAt;

  const ball: BallEventDocument = {
    eventId: eventMeta.eventId,
    matchId: nextMatch.matchId,
    inningsNumber: innings.inningsNumber,
    sequence: maxSeq + 1,
    overNumber,
    ballInOver,
    overLabel,
    batter: strikerBefore,
    bowler: bowlerName,
    nonStriker: nonStrikerBefore,
    batRuns,
    extraType,
    extraRuns,
    totalRuns,
    isLegal,
    isFour,
    isSix,
    isWicket,
    wicketKind,
    dismissedBatter,
    fielder,
    commentary,
    shortLabel,
    teamRunsAfter: innings.runs,
    teamWicketsAfter: innings.wickets,
    idempotencyKey: input.idempotencyKey,
    createdAt,
  };

  return { match: nextMatch, ball, deduplicated: false };
}

export function computeOverSummaries(balls: BallEventDocument[]): OverSummary[] {
  const ordered = [...balls].sort((a, b) => a.sequence - b.sequence);
  const groups = new Map<string, OverSummary>();

  for (const ball of ordered) {
    const key = `${ball.inningsNumber}-${ball.overNumber}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        inningsNumber: ball.inningsNumber,
        overNumber: ball.overNumber + 1,
        runs: 0,
        wickets: 0,
        cumulativeRuns: ball.teamRunsAfter,
        bowler: ball.bowler,
        balls: [],
      };
      groups.set(key, group);
    }
    group.runs += ball.totalRuns;
    if (ball.isWicket) group.wickets += 1;
    group.cumulativeRuns = ball.teamRunsAfter;
    group.balls.push(ball.shortLabel);
  }

  return [...groups.values()];
}

export function computeWinProbability(match: MatchDocument): {
  battingTeam: string;
  bowlingTeam: string;
  battingPct: number;
  bowlingPct: number;
} {
  const innings = match.innings[match.currentInningsIndex];
  if (!innings) {
    return {
      battingTeam: match.teams.home.name,
      bowlingTeam: match.teams.away.name,
      battingPct: 50,
      bowlingPct: 50,
    };
  }

  if (match.status === 'completed') {
    const battingWon = match.resultText.startsWith(innings.battingTeam);
    return {
      battingTeam: innings.battingTeam,
      bowlingTeam: innings.bowlingTeam,
      battingPct: battingWon ? 100 : 0,
      bowlingPct: battingWon ? 0 : 100,
    };
  }

  let battingPct = 50;
  if (match.currentInningsIndex === 1 && match.target !== null) {
    const needed = Math.max(0, match.target - innings.runs);
    const ballsLeft = Math.max(1, innings.maxOvers * 6 - innings.legalBalls);
    const wicketsInHand = Math.max(0, 10 - innings.wickets);
    const rrr = (needed * 6) / ballsLeft;
    const crr = innings.legalBalls > 0 ? (innings.runs * 6) / innings.legalBalls : rrr;
    // Logistic-inspired balance using required rate pressure and wickets in hand.
    const rateEdge = (crr - rrr) * 11;
    const wicketEdge = (wicketsInHand - 5) * 6.5;
    battingPct = Math.round(50 + rateEdge + wicketEdge);
  } else {
    const crr = innings.legalBalls > 0 ? (innings.runs * 6) / innings.legalBalls : 7.5;
    const par = match.format === 'T20' ? 8.2 : match.format === 'ODI' ? 5.8 : 3.4;
    const wicketsLost = innings.wickets;
    battingPct = Math.round(50 + (crr - par) * 9 - (wicketsLost - 3) * 4.5);
  }

  const clamped = Math.max(5, Math.min(95, battingPct));
  return {
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    battingPct: clamped,
    bowlingPct: 100 - clamped,
  };
}

export function startSecondInnings(match: MatchDocument): MatchDocument {
  const next = cloneMatch(match);
  if (next.currentInningsIndex === 1) {
    throw new Error('Second innings has already started.');
  }
  const first = next.innings[0];
  first.isComplete = true;
  if (next.target === null) {
    next.target = first.runs + 1;
  }

  const secondBattingTeam = first.bowlingTeam;
  const secondBowlingTeam = first.battingTeam;
  const battingSquad = getTeamSquad(next, secondBattingTeam);
  const bowlingSquad = getTeamSquad(next, secondBowlingTeam);

  const opener1 = battingSquad[0] ?? 'Opener 1';
  const opener2 = battingSquad[1] ?? 'Opener 2';
  const bowler1 = bowlingSquad[bowlingSquad.length - 1] ?? 'Bowler 1';

  const secondInnings: InningsState = {
    inningsNumber: 2,
    battingTeam: secondBattingTeam,
    bowlingTeam: secondBowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    maxOvers: next.maxOversPerInnings,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
    batters: [
      {
        name: opener1,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissalText: 'not out',
        order: 1,
      },
      {
        name: opener2,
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
        name: bowler1,
        legalBalls: 0,
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        dots: 0,
        wides: 0,
        noBalls: 0,
      },
    ],
    striker: opener1,
    nonStriker: opener2,
    currentBowler: bowler1,
    nextBatterIndex: 2,
    fallOfWickets: [],
    isComplete: false,
    currentOverRuns: 0,
  };

  next.innings = [first, secondInnings];
  next.currentInningsIndex = 1;
  next.status = 'live';
  next.resultText = `${secondBattingTeam} need ${next.target} runs from ${next.maxOversPerInnings * 6} balls`;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function rebuildInningsFromBalls(
  baseMatch: MatchDocument,
  ballsToReplay: BallEventDocument[],
): MatchDocument {
  const ordered = [...ballsToReplay].sort((a, b) => a.sequence - b.sequence);
  let state = cloneMatch(baseMatch);
  const firstInnings = state.innings[0];
  state.innings = [
    {
      ...firstInnings,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
      batters: [
        {
          name: getTeamSquad(state, firstInnings.battingTeam)[0] ?? firstInnings.striker,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false,
          dismissalText: 'not out',
          order: 1,
        },
        {
          name: getTeamSquad(state, firstInnings.battingTeam)[1] ?? firstInnings.nonStriker,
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
          name:
            getTeamSquad(state, firstInnings.bowlingTeam)[
              getTeamSquad(state, firstInnings.bowlingTeam).length - 1
            ] ?? firstInnings.currentBowler,
          legalBalls: 0,
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          dots: 0,
          wides: 0,
          noBalls: 0,
        },
      ],
      striker: getTeamSquad(state, firstInnings.battingTeam)[0] ?? firstInnings.striker,
      nonStriker: getTeamSquad(state, firstInnings.battingTeam)[1] ?? firstInnings.nonStriker,
      currentBowler:
        getTeamSquad(state, firstInnings.bowlingTeam)[
          getTeamSquad(state, firstInnings.bowlingTeam).length - 1
        ] ?? firstInnings.currentBowler,
      nextBatterIndex: 2,
      fallOfWickets: [],
      isComplete: false,
      currentOverRuns: 0,
    },
  ];
  state.currentInningsIndex = 0;
  state.target = null;
  state.status = 'live';
  state.resultText = '';

  const replayedBalls: BallEventDocument[] = [];
  for (const b of ordered) {
    if (b.inningsNumber === 2 && state.currentInningsIndex === 0) {
      state = startSecondInnings(state);
    }
    const res = applyBallDelivery(
      state,
      replayedBalls,
      {
        batRuns: b.batRuns,
        extraType: b.extraType,
        extraRuns: b.extraRuns,
        isWicket: b.isWicket,
        wicketKind: b.wicketKind,
        dismissedBatter: b.dismissedBatter,
        fielder: b.fielder,
        bowlerName: b.bowler,
        commentary: b.commentary,
        idempotencyKey: b.idempotencyKey,
      },
      { eventId: b.eventId, createdAt: b.createdAt },
    );
    state = res.match;
    replayedBalls.push(res.ball);
  }
  return state;
}
