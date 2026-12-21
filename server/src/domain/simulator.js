import { calculateScoreboard, normalizeBall } from './scoreboard.js';

export const BATTING_LINEUP = [
  'Rohit Sharma',
  'Shubman Gill',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Hardik Pandya',
  'Rishabh Pant',
  'Ravindra Jadeja',
  'Axar Patel',
  'Kuldeep Yadav',
  'Jasprit Bumrah',
  'Mohammed Siraj',
];

export const BOWLING_ATTACK = [
  'Mitchell Starc',
  'Kagiso Rabada',
  'Rashid Khan',
  'Anrich Nortje',
  'Trent Boult',
  'Pat Cummins',
];

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'stumped', 'run_out'];

const OUTCOME_WEIGHTS = [
  { outcome: 'dot', weight: 28 },
  { outcome: '1', weight: 30 },
  { outcome: '2', weight: 10 },
  { outcome: '3', weight: 2 },
  { outcome: '4', weight: 12 },
  { outcome: '6', weight: 6 },
  { outcome: 'wicket', weight: 5 },
  { outcome: 'wide', weight: 4 },
  { outcome: 'no_ball', weight: 3 },
];

const NO_BALL_BAT_RUNS = [
  { runs: 0, weight: 45 },
  { runs: 1, weight: 25 },
  { runs: 2, weight: 10 },
  { runs: 4, weight: 13 },
  { runs: 6, weight: 7 },
];

function pickWeighted(items, rng = Math.random) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let target = rng() * total;
  for (const item of items) {
    target -= item.weight;
    if (target <= 0) return item;
  }
  return items[items.length - 1];
}

export function isLoopComplete(scoreboard, match) {
  const totalOvers = Number(match.total_overs ?? match.totalOvers ?? 20);
  const maxWickets = Number(match.max_wickets ?? match.maxWickets ?? 10);
  return scoreboard.completedOvers >= totalOvers || scoreboard.wickets >= maxWickets;
}

/**
 * Reconstructs striker, non-striker, next batter index, and current bowler
 * strictly from the saved balls of the active loop (restart-safe).
 */
export function deriveCreaseState(rawBalls = []) {
  const balls = rawBalls.map(normalizeBall).sort((a, b) => a.seq - b.seq);

  let striker = BATTING_LINEUP[0];
  let nonStriker = BATTING_LINEUP[1];
  let nextBatterIdx = 2;
  let legalBalls = 0;

  for (const ball of balls) {
    if (ball.isWicket) {
      const dismissed = ball.dismissedBatter || ball.batsman;
      const replacement = BATTING_LINEUP[nextBatterIdx] || `Batter ${nextBatterIdx + 1}`;
      nextBatterIdx += 1;

      if (dismissed === nonStriker) {
        nonStriker = replacement;
      } else {
        striker = replacement;
      }
    }

    if (ball.runsOffBat % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (ball.isLegalBall) {
      legalBalls += 1;
      if (legalBalls % 6 === 0) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
  }

  const overNumber = Math.floor(legalBalls / 6) + 1;
  const ballInOver = (legalBalls % 6) + 1;
  const bowler = BOWLING_ATTACK[(overNumber - 1) % BOWLING_ATTACK.length];

  return {
    striker,
    nonStriker,
    bowler,
    overNumber,
    ballInOver,
    legalBalls,
  };
}

/**
 * Generates the next ball specification for the active loop.
 */
export function generateNextBallSpec(rawBalls = [], rng = Math.random) {
  const crease = deriveCreaseState(rawBalls);
  const { outcome } = pickWeighted(OUTCOME_WEIGHTS, rng);

  let runsOffBat = 0;
  let extras = 0;
  let extraType = null;
  let isLegalBall = true;
  let isWicket = false;
  let wicketType = null;
  let dismissedBatter = null;

  switch (outcome) {
    case 'dot':
      break;
    case '1':
    case '2':
    case '3':
    case '4':
    case '6':
      runsOffBat = Number(outcome);
      break;
    case 'wide':
      extraType = 'wide';
      extras = rng() < 0.15 ? 2 : 1;
      isLegalBall = false;
      break;
    case 'no_ball':
      extraType = 'no_ball';
      extras = 1;
      runsOffBat = pickWeighted(NO_BALL_BAT_RUNS, rng).runs;
      isLegalBall = false;
      break;
    case 'wicket':
      isWicket = true;
      wicketType = WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)];
      dismissedBatter = wicketType === 'run_out' && rng() < 0.35
        ? crease.nonStriker
        : crease.striker;
      break;
    default:
      break;
  }

  return {
    overNumber: crease.overNumber,
    ballInOver: crease.ballInOver,
    batsman: crease.striker,
    nonStriker: crease.nonStriker,
    bowler: crease.bowler,
    outcome,
    runsOffBat,
    extras,
    extraType,
    isLegalBall,
    isWicket,
    wicketType,
    dismissedBatter,
  };
}

export function buildInningsStatsSnapshot(scoreboard, loopNumber) {
  return {
    loopNumber,
    runs: scoreboard.runs,
    wickets: scoreboard.wickets,
    overs: scoreboard.overs,
    legalBalls: scoreboard.legalBalls,
    runRate: scoreboard.runRate,
    extras: scoreboard.extras,
    boundaries: scoreboard.boundaries,
    topScorer: scoreboard.topScorer,
    bestBowler: scoreboard.bestBowler,
    biggestOver: scoreboard.biggestOver,
    batting: scoreboard.batting,
    bowling: scoreboard.bowling,
  };
}

export function computeLoopScoreboard(rawBalls = []) {
  return calculateScoreboard(rawBalls);
}
