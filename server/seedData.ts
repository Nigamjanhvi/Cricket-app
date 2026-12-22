import { applyBallDelivery, startSecondInnings } from '../src/shared/cricketEngine.ts';
import type {
  BallEventDocument,
  ChatMessageDocument,
  MatchDocument,
  RecordBallInput,
} from '../src/shared/types.ts';

function buildBaseMatch(
  params: Omit<MatchDocument, 'innings' | 'currentInningsIndex' | 'target' | 'resultText' | 'updatedAt'>,
  battingFirst: 'home' | 'away',
): MatchDocument {
  const batTeam = params.teams[battingFirst];
  const bowlTeam = params.teams[battingFirst === 'home' ? 'away' : 'home'];
  const opener1 = batTeam.squad[0];
  const opener2 = batTeam.squad[1];
  const bowler1 = bowlTeam.squad[bowlTeam.squad.length - 1];

  return {
    ...params,
    currentInningsIndex: 0,
    target: null,
    resultText: params.status === 'upcoming' ? 'Match yet to begin' : '',
    updatedAt: params.startTime,
    innings: [
      {
        inningsNumber: 1,
        battingTeam: batTeam.name,
        bowlingTeam: bowlTeam.name,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        maxOvers: params.maxOversPerInnings,
        extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
        batters: [
          { name: opener1, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissalText: 'not out', order: 1 },
          { name: opener2, runs: 0, balls: 0, fours: 0, sixes: 0, isOut: false, dismissalText: 'not out', order: 2 },
        ],
        bowlers: [
          { name: bowler1, legalBalls: 0, maidens: 0, runsConceded: 0, wickets: 0, dots: 0, wides: 0, noBalls: 0 },
        ],
        striker: opener1,
        nonStriker: opener2,
        currentBowler: bowler1,
        nextBatterIndex: 2,
        fallOfWickets: [],
        isComplete: false,
        currentOverRuns: 0,
      },
    ],
  };
}

function replaySequence(
  initial: MatchDocument,
  innings1: RecordBallInput[],
  innings2?: RecordBallInput[],
): { match: MatchDocument; balls: BallEventDocument[] } {
  let match = initial;
  const balls: BallEventDocument[] = [];
  const startMs = Date.parse(initial.startTime);

  const runList = (list: RecordBallInput[], prefix: string) => {
    list.forEach((input, idx) => {
      const createdAt = new Date(startMs + balls.length * 42_000).toISOString();
      const res = applyBallDelivery(match, balls, input, {
        eventId: `${initial.matchId}-${prefix}-${idx + 1}`,
        createdAt,
      });
      match = res.match;
      balls.push(res.ball);
    });
  };

  runList(innings1, 'i1');
  if (innings2 && innings2.length > 0) {
    match = startSecondInnings(match);
    runList(innings2, 'i2');
  }

  return { match, balls };
}

export interface SeedBundle {
  matches: MatchDocument[];
  balls: BallEventDocument[];
  chats: ChatMessageDocument[];
}

export function createSeedData(): SeedBundle {
  // 1. Live T20I Thriller: India vs Australia at Wankhede (2nd innings chase in full flow)
  const indVsAusBase = buildBaseMatch(
    {
      matchId: 'ind-aus-t20-3',
      series: 'Border-Gavaskar T20I Series',
      matchNumber: '3rd T20I',
      format: 'T20',
      venue: 'Wankhede Stadium',
      city: 'Mumbai',
      startTime: '2026-12-22T13:30:00.000Z',
      toss: 'Australia won the toss and elected to bowl first',
      status: 'live',
      maxOversPerInnings: 20,
      heroImage: '/src/assets/images/stadium_wankhede_night_1797953586516.jpg',
      teams: {
        home: {
          code: 'IND',
          name: 'India',
          color: '#0B6E4F',
          squad: [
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
        },
        away: {
          code: 'AUS',
          name: 'Australia',
          color: '#B45309',
          squad: [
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
        },
      },
    },
    'home',
  );

  // Build realistic 20-over 1st innings (186/6) via patterned ball script
  const indBowlers = ['M. Starc', 'J. Hazlewood', 'P. Cummins', 'A. Zampa', 'S. Abbott'];
  const indInn1: RecordBallInput[] = [];
  const inn1Runs = [
    1, 4, 0, 2, 1, 0,   // ov 1 (8)
    0, 4, 6, 1, 0, 1,   // ov 2 (12)
    1, 0, 4, 0, 2, 1,   // ov 3 (8)
    0, 6, 0, 1, 4, 0,   // ov 4 (11)
    1, 2, 0, 1, 1, 4,   // ov 5 (9)
    0, 0, 4, 1, 2, 1,   // ov 6 (8)
    1, 1, 0, 1, 2, 0,   // ov 7 (5)
    1, 0, 6, 1, 0, 1,   // ov 8 (9)
    0, 1, 2, 0, 4, 1,   // ov 9 (8)
    1, 1, 0, 2, 1, 4,   // ov 10 (9)
    2, 0, 1, 1, 0, 2,   // ov 11 (6)
    1, 4, 0, 1, 6, 0,   // ov 12 (12)
    0, 1, 4, 2, 1, 1,   // ov 13 (9)
    1, 0, 2, 1, 0, 4,   // ov 14 (8)
    6, 1, 0, 1, 2, 1,   // ov 15 (11)
    0, 4, 1, 2, 1, 0,   // ov 16 (8)
    1, 6, 4, 0, 1, 2,   // ov 17 (14)
    0, 1, 2, 4, 0, 1,   // ov 18 (8)
    4, 1, 6, 0, 1, 1,   // ov 19 (13)
    1, 4, 0, 1, 4, 0,   // ov 20 (10) -> 186
  ];
  const inn1Wickets = new Set([16, 38, 63, 86, 102, 117]);
  inn1Runs.forEach((r, i) => {
    const bowlerName = indBowlers[Math.floor(i / 6) % indBowlers.length];
    const isWicket = inn1Wickets.has(i);
    indInn1.push({
      batRuns: isWicket ? 0 : r,
      bowlerName,
      isWicket,
      wicketKind: isWicket ? (i % 2 === 0 ? 'caught' : 'bowled') : 'none',
      fielder: isWicket && i % 2 === 0 ? 'G. Maxwell' : null,
      commentary: isWicket
        ? `Breakthrough for Australia! ${bowlerName} strikes at Wankhede and the crowd goes hushed for a beat.`
        : r === 6
          ? `Huge strike into the Garware Pavilion off ${bowlerName}! Clean swing through the arc.`
          : r === 4
            ? `Timed sharply past cover-point off ${bowlerName} — races across the slick evening outfield.`
            : undefined,
    });
  });

  // 2nd innings chase: Australia 141/4 in 15.2 overs (chasing 187, need 46 off 28)
  const ausBowlers = ['J. Bumrah', 'M. Siraj', 'A. Singh', 'A. Patel', 'K. Yadav', 'H. Pandya'];
  const inn2Script: RecordBallInput[] = [
    { batRuns: 4, bowlerName: 'M. Siraj', commentary: 'Cracked through backward point — Head opens the chase with authority.' },
    { batRuns: 0, bowlerName: 'M. Siraj' },
    { batRuns: 1, bowlerName: 'M. Siraj' },
    { batRuns: 6, bowlerName: 'M. Siraj', commentary: 'Marsh gets under a length ball and launches it deep over mid-wicket.' },
    { batRuns: 1, bowlerName: 'M. Siraj' },
    { batRuns: 0, bowlerName: 'M. Siraj' },

    // Ov 2
    { batRuns: 0, bowlerName: 'J. Bumrah' },
    { batRuns: 1, bowlerName: 'J. Bumrah' },
    { batRuns: 0, bowlerName: 'J. Bumrah' },
    { batRuns: 4, bowlerName: 'J. Bumrah' },
    { batRuns: 0, extraType: 'wide', extraRuns: 1, bowlerName: 'J. Bumrah' },
    { batRuns: 1, bowlerName: 'J. Bumrah' },
    { batRuns: 0, bowlerName: 'J. Bumrah' },

    // Ov 3
    { batRuns: 6, bowlerName: 'A. Singh' },
    { batRuns: 2, bowlerName: 'A. Singh' },
    { batRuns: 0, isWicket: true, wicketKind: 'bowled', bowlerName: 'A. Singh', commentary: 'Timber! In-swinger sneaks between bat and pad — Head is castled early.' },
    { batRuns: 1, bowlerName: 'A. Singh' },
    { batRuns: 4, bowlerName: 'A. Singh' },
    { batRuns: 0, bowlerName: 'A. Singh' },

    // Ov 4..14 concise pattern
    ...[
      1, 4, 0, 2, 1, 1,  // ov 4 (9)
      6, 0, 1, 0, 4, 1,  // ov 5 (12)
      0, 1, 1, 0, 2, 4,  // ov 6 (8)
      1, 0, 1, 2, 0, 1,  // ov 7 (5)
      4, 1, 0, 1, 1, 2,  // ov 8 (9)
      0, 6, 1, 0, 1, 1,  // ov 9 (9)
      1, 0, 4, 1, 0, 2,  // ov 10 (8)
      0, 1, 1, 2, 0, 1,  // ov 11 (5)
      4, 0, 6, 1, 2, 0,  // ov 12 (13)
      1, 1, 0, 4, 1, 1,  // ov 13 (8)
      0, 2, 1, 1, 4, 2,  // ov 14 (10)
      1, 6, 0, 1, 2, 0,  // ov 15 (10)
      4, 1,              // ov 16.2 (5)
    ].map((r, i) => {
      const overIdx = 3 + Math.floor(i / 6);
      const bowlerName = ausBowlers[overIdx % ausBowlers.length];
      const isW = i === 18 || i === 42 || i === 61;
      return {
        batRuns: isW ? 0 : r,
        bowlerName,
        isWicket: isW,
        wicketKind: isW ? (i === 42 ? 'lbw' : 'caught') : 'none',
        fielder: isW && i !== 42 ? 'S. Yadav' : null,
      } as RecordBallInput;
    }),
  ];

  const indAus = replaySequence(indVsAusBase, indInn1, inn2Script);

  // 2. Live ODI: England vs South Africa at Lord's (1st innings active)
  const engSaBase = buildBaseMatch(
    {
      matchId: 'eng-sa-odi-2',
      series: 'Heritage ODI Series',
      matchNumber: '2nd ODI',
      format: 'ODI',
      venue: "Lord's Cricket Ground",
      city: 'London',
      startTime: '2026-12-22T10:30:00.000Z',
      toss: 'South Africa won the toss and elected to bat first',
      status: 'live',
      maxOversPerInnings: 50,
      heroImage: '/src/assets/images/stadium_lords_day_1797953586399.jpg',
      teams: {
        home: {
          code: 'ENG',
          name: 'England',
          color: '#1D4ED8',
          squad: [
            'P. Salt',
            'B. Duckett',
            'J. Root',
            'H. Brook',
            'J. Buttler',
            'L. Livingstone',
            'S. Curran',
            'C. Woakes',
            'A. Rashid',
            'J. Archer',
            'M. Wood',
          ],
        },
        away: {
          code: 'SA',
          name: 'South Africa',
          color: '#15803D',
          squad: [
            'Q. de Kock',
            'T. Bavuma',
            'R. van der Dussen',
            'A. Markram',
            'H. Klaasen',
            'D. Miller',
            'M. Jansen',
            'K. Maharaj',
            'K. Rabada',
            'L. Ngidi',
            'A. Nortje',
          ],
        },
      },
    },
    'away',
  );

  const engBowlers = ['J. Archer', 'C. Woakes', 'M. Wood', 'A. Rashid', 'S. Curran'];
  const saInn1: RecordBallInput[] = [];
  for (let o = 0; o < 12; o++) {
    const bowlerName = engBowlers[o % engBowlers.length];
    const pattern = o % 3 === 0 ? [0, 1, 4, 0, 2, 1] : o % 3 === 1 ? [1, 0, 0, 1, 4, 0] : [2, 1, 0, 4, 1, 0];
    pattern.forEach((r, b) => {
      const isW = (o === 4 && b === 3) || (o === 9 && b === 5);
      saInn1.push({
        batRuns: isW ? 0 : r,
        bowlerName,
        isWicket: isW,
        wicketKind: isW ? 'caught' : 'none',
        fielder: isW ? 'J. Buttler' : null,
      });
    });
  }
  saInn1.push({ batRuns: 4, bowlerName: 'M. Wood', commentary: 'Klaasen punches off the back foot down the slope for four.' });
  saInn1.push({ batRuns: 1, bowlerName: 'M. Wood' });
  const engSa = replaySequence(engSaBase, saInn1);

  // 3. Upcoming T20I: New Zealand vs Pakistan
  const nzPakBase = buildBaseMatch(
    {
      matchId: 'nz-pak-t20-1',
      series: 'Trans-Tasman T20I Series',
      matchNumber: '1st T20I',
      format: 'T20',
      venue: 'Eden Park',
      city: 'Auckland',
      startTime: '2026-12-23T06:00:00.000Z',
      toss: 'Toss scheduled 30 minutes before start',
      status: 'upcoming',
      maxOversPerInnings: 20,
      heroImage: '/src/assets/images/cricket_ball_turf_1797953586094.jpg',
      teams: {
        home: {
          code: 'NZ',
          name: 'New Zealand',
          color: '#111827',
          squad: [
            'F. Allen',
            'D. Conway',
            'K. Williamson',
            'D. Mitchell',
            'G. Phillips',
            'M. Chapman',
            'M. Santner',
            'I. Sodhi',
            'T. Southee',
            'T. Boult',
            'L. Ferguson',
          ],
        },
        away: {
          code: 'PAK',
          name: 'Pakistan',
          color: '#047857',
          squad: [
            'S. Ayub',
            'M. Rizwan',
            'B. Azam',
            'F. Zaman',
            'S. Khan',
            'I. Ahmed',
            'I. Wasim',
            'S. Afridi',
            'N. Shah',
            'H. Rauf',
            'A. Ahmed',
          ],
        },
      },
    },
    'home',
  );

  // 4. Completed Match: Sri Lanka vs West Indies (ODI)
  const slWiBase = buildBaseMatch(
    {
      matchId: 'sl-wi-odi-3',
      series: 'Island Nations Trophy',
      matchNumber: '3rd ODI',
      format: 'ODI',
      venue: 'R. Premadasa Stadium',
      city: 'Colombo',
      startTime: '2026-12-20T09:00:00.000Z',
      toss: 'West Indies won the toss and elected to bat first',
      status: 'live',
      maxOversPerInnings: 5, // compact exhibition finish so innings completes cleanly
      heroImage: '/src/assets/images/cricket_ball_turf_1797953586094.jpg',
      teams: {
        home: {
          code: 'SL',
          name: 'Sri Lanka',
          color: '#1E3A8A',
          squad: ['P. Nissanka', 'K. Mendis', 'C. Asalanka', 'A. Mathews', 'W. Hasaranga', 'M. Theekshana', 'M. Pathirana'],
        },
        away: {
          code: 'WI',
          name: 'West Indies',
          color: '#7F1D1D',
          squad: ['S. Hope', 'N. Pooran', 'R. Powell', 'S. Hetmyer', 'A. Russell', 'A. Joseph', 'G. Motie'],
        },
      },
    },
    'away',
  );
  const slWi = replaySequence(
    slWiBase,
    Array.from({ length: 30 }, (_, i) => ({
      batRuns: i % 5 === 0 ? 4 : i % 7 === 0 ? 2 : 1,
      bowlerName: i % 12 < 6 ? 'M. Pathirana' : 'W. Hasaranga',
      isWicket: i === 12 || i === 24,
      wicketKind: i === 12 ? 'bowled' : i === 24 ? 'lbw' : 'none',
    })),
    Array.from({ length: 28 }, (_, i) => ({
      batRuns: i === 27 ? 6 : i % 4 === 0 ? 4 : 1,
      bowlerName: i % 12 < 6 ? 'A. Joseph' : 'G. Motie',
      isWicket: i === 9,
      wicketKind: i === 9 ? 'caught' : 'none',
    })),
  );

  const chats: ChatMessageDocument[] = [
    {
      messageId: 'chat-1',
      matchId: 'ind-aus-t20-3',
      author: 'Arjun',
      text: 'Bumrah still has two overs left — this chase is going right down to the 20th.',
      createdAt: '2026-12-22T15:02:00.000Z',
    },
    {
      messageId: 'chat-2',
      matchId: 'ind-aus-t20-3',
      author: 'Hannah',
      text: 'Dew is definitely settling on the outfield, boundaries are skidding quickly.',
      createdAt: '2026-12-22T15:04:10.000Z',
    },
    {
      messageId: 'chat-3',
      matchId: 'ind-aus-t20-3',
      author: 'Dev',
      text: 'Required rate is climbing toward 10 an over. Huge couple of overs ahead.',
      createdAt: '2026-12-22T15:05:45.000Z',
    },
    {
      messageId: 'chat-4',
      matchId: 'eng-sa-odi-2',
      author: 'Oliver',
      text: 'Classic Lord’s carry for Mark Wood from the Nursery End.',
      createdAt: '2026-12-22T11:22:00.000Z',
    },
  ];

  return {
    matches: [indAus.match, engSa.match, nzPakBase, slWi.match],
    balls: [...indAus.balls, ...engSa.balls, ...slWi.balls],
    chats,
  };
}
