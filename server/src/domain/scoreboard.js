function toInt(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / 6);
  const remainder = legalBalls % 6;
  return `${completed}.${remainder}`;
}

export function formatBallBadge(ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') {
    return ball.totalRuns > 1 ? `${ball.totalRuns}wd` : 'WD';
  }
  if (ball.extraType === 'no_ball') {
    return ball.runsOffBat > 0 ? `${ball.runsOffBat}+NB` : 'NB';
  }
  if (ball.totalRuns === 0) return '•';
  return String(ball.totalRuns);
}

export function normalizeBall(row) {
  const runsOffBat = toInt(row.runs_off_bat ?? row.runsOffBat, 0);
  const extras = toInt(row.extras, 0);
  const totalRuns = row.total_runs !== undefined || row.totalRuns !== undefined
    ? toInt(row.total_runs ?? row.totalRuns, runsOffBat + extras)
    : runsOffBat + extras;
  const extraType = row.extra_type ?? row.extraType ?? null;
  const isLegalBall = row.is_legal_ball !== undefined
    ? Boolean(row.is_legal_ball)
    : row.isLegalBall !== undefined
      ? Boolean(row.isLegalBall)
      : extraType !== 'wide' && extraType !== 'no_ball';

  return {
    seq: toInt(row.seq, 0),
    matchId: row.match_id ?? row.matchId ?? 'demo',
    loopNumber: toInt(row.loop_number ?? row.loopNumber, 1),
    overNumber: toInt(row.over_number ?? row.overNumber, 1),
    ballInOver: toInt(row.ball_in_over ?? row.ballInOver, 1),
    batsman: row.batsman,
    nonStriker: row.non_striker ?? row.nonStriker ?? '',
    bowler: row.bowler,
    outcome: row.outcome,
    runsOffBat,
    extras,
    extraType,
    totalRuns,
    isLegalBall,
    isWicket: Boolean(row.is_wicket ?? row.isWicket),
    wicketType: row.wicket_type ?? row.wicketType ?? null,
    dismissedBatter: row.dismissed_batter ?? row.dismissedBatter ?? null,
    commentary: row.commentary ?? null,
    commentaryStatus: row.commentary_status ?? row.commentaryStatus ?? 'pending',
    createdAt: row.created_at ?? row.createdAt ?? null,
  };
}

function getOrCreateBatter(map, name) {
  if (!map.has(name)) {
    map.set(name, {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      dismissal: null,
    });
  }
  return map.get(name);
}

function getOrCreateBowler(map, name) {
  if (!map.has(name)) {
    map.set(name, {
      name,
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      dots: 0,
    });
  }
  return map.get(name);
}

/**
 * Pure scoreboard calculation strictly from saved ball rows (for a single loop).
 */
export function calculateScoreboard(rawBalls = []) {
  const balls = rawBalls.map(normalizeBall).sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extrasTotal = 0;
  let wides = 0;
  let noBalls = 0;
  let fours = 0;
  let sixes = 0;

  const battersMap = new Map();
  const bowlersMap = new Map();
  const oversMap = new Map();

  for (const ball of balls) {
    runs += ball.totalRuns;
    extrasTotal += ball.extras;

    if (ball.isLegalBall) {
      legalBalls += 1;
    }

    if (ball.extraType === 'wide') wides += ball.extras;
    if (ball.extraType === 'no_ball') noBalls += ball.extras;
    if (ball.runsOffBat === 4) fours += 1;
    if (ball.runsOffBat === 6) sixes += 1;

    // Batting stats
    const batter = getOrCreateBatter(battersMap, ball.batsman);
    batter.runs += ball.runsOffBat;
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || ball.batsman;
      const outBatter = getOrCreateBatter(battersMap, outName);
      outBatter.out = true;
      outBatter.dismissal = ball.wicketType || 'out';
    }

    // Bowling stats
    const bowler = getOrCreateBowler(bowlersMap, ball.bowler);
    if (ball.isLegalBall) bowler.legalBalls += 1;
    if (ball.extraType !== 'bye' && ball.extraType !== 'leg_bye') {
      bowler.runsConceded += ball.totalRuns;
    }
    if (ball.extraType === 'wide') bowler.wides += 1;
    if (ball.extraType === 'no_ball') bowler.noBalls += 1;
    if (ball.isLegalBall && ball.totalRuns === 0 && !ball.isWicket) bowler.dots += 1;
    if (ball.isWicket && ball.wicketType !== 'run_out') {
      bowler.wickets += 1;
    }

    // Over-by-over summary
    if (!oversMap.has(ball.overNumber)) {
      oversMap.set(ball.overNumber, {
        overNumber: ball.overNumber,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        isComplete: false,
        badges: [],
      });
    }
    const over = oversMap.get(ball.overNumber);
    over.runs += ball.totalRuns;
    if (ball.isWicket) over.wickets += 1;
    if (ball.isLegalBall) over.legalBalls += 1;
    over.isComplete = over.legalBalls >= 6;
    over.badges.push(formatBallBadge(ball));
  }

  const batting = [...battersMap.values()].map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? round2((b.runs / b.balls) * 100) : 0,
  }));

  const bowling = [...bowlersMap.values()].map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? round2(bw.runsConceded / (bw.legalBalls / 6)) : 0,
  }));

  const overSummaries = [...oversMap.values()].sort((a, b) => a.overNumber - b.overNumber);

  const completedOvers = Math.floor(legalBalls / 6);
  const currentOverNumber = completedOvers + 1;
  const currentOver = overSummaries.find((o) => o.overNumber === currentOverNumber) || {
    overNumber: currentOverNumber,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    isComplete: false,
    badges: [],
  };

  const runRate = legalBalls > 0 ? round2(runs / (legalBalls / 6)) : 0;

  const topScorer = batting.length > 0
    ? [...batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
    : null;

  const bestBowler = bowling.length > 0
    ? [...bowling].sort(
      (a, b) =>
        b.wickets - a.wickets
        || a.runsConceded - b.runsConceded
        || a.economy - b.economy,
    )[0]
    : null;

  const biggestOver = overSummaries.length > 0
    ? [...overSummaries].sort((a, b) => b.runs - a.runs || a.overNumber - b.overNumber)[0]
    : null;

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  return {
    runs,
    wickets,
    legalBalls,
    totalDeliveries: balls.length,
    overs: formatOvers(legalBalls),
    completedOvers,
    currentOverNumber,
    runRate,
    extras: {
      total: extrasTotal,
      wides,
      noBalls,
    },
    boundaries: {
      fours,
      sixes,
    },
    currentOver,
    lastBall,
    lastSeq: lastBall ? lastBall.seq : 0,
    batting,
    bowling,
    overSummaries,
    topScorer,
    bestBowler,
    biggestOver,
  };
}
