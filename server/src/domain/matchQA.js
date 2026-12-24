function matchPlayer(lowerQuestion, players = []) {
  for (const player of players) {
    const full = player.name.toLowerCase();
    const parts = full.split(/\s+/);
    const last = parts[parts.length - 1];
    const first = parts[0];
    if (
      lowerQuestion.includes(full)
      || (last.length >= 4 && new RegExp(`\\b${last}\\b`, 'i').test(lowerQuestion))
      || (first.length >= 4 && new RegExp(`\\b${first}\\b`, 'i').test(lowerQuestion))
    ) {
      return player;
    }
  }
  return null;
}

// Every word in a question must be one we understand. Anything else (an unknown
// player, "required", "captain", "yesterday") means the data can't answer it.
const VOCABULARY = new Set(`a about all who take or an and any are at away ball balls bat bats batsman batter batting been best biggest boundaries
boundary bowl bowled bowler bowling bowls by can conceded crr current currently did do does doing economy expensive extra extras
fall fallen far four fours from gave give given got happened has have he him his highest hit hits how in innings is it just last
latest leading lost made many match me most much no noball noballs now of off on out over overs played please previous rate run
runs score scored scorer scoring show six sixes so status strike summary taken tell that the their them there this to took top
total was were what which who take taking or whom wicket wickets wide wides with s whats hows been`.split(/\s+/));

function hasUnknownWords(question, players) {
  const names = new Set(players.flatMap((p) => p.name.toLowerCase().split(/\s+/)));
  return question
    .replace(/no-ball/g, 'noball')
    .split(/[^a-z0-9]+/)
    .some((word) => word && !/^\d+$/.test(word) && !VOCABULARY.has(word) && !names.has(word));
}

/** True only if every number in the text also appears in the verified facts. */
export function numbersAreGrounded(text, ...sources) {
  const numbers = (value) => (String(value).match(/\d+(\.\d+)?/g) || []).map(Number);
  const allowed = new Set(sources.flatMap((s) => numbers(typeof s === 'string' ? s : JSON.stringify(s))));
  return numbers(text).every((n) => allowed.has(n));
}

function unknownPlan(reason = "I don't know based on the current match data.") {
  return {
    intent: 'unknown',
    known: false,
    facts: {},
    fallbackAnswer: reason,
  };
}

/**
 * Pure deterministic planner: extracts exact match stats from DB-calculated
 * scoreboard so Gemini only words verified facts (and never guesses).
 */
export function buildGroundedAnswerPlan(question, { match, scoreboard }) {
  const q = String(question || '').trim().toLowerCase();
  if (!q) {
    return unknownPlan('Please ask a question about the current match.');
  }

  const players = [...(scoreboard?.batting ?? []), ...(scoreboard?.bowling ?? [])];

  // Only the current innings is answerable
  if (/(last|previous)\s+(match|innings|game)/.test(q) || hasUnknownWords(q, players)) {
    return unknownPlan();
  }

  const hasBalls = (scoreboard?.totalDeliveries ?? 0) > 0;
  const matchName = match ? `${match.battingTeam} vs ${match.bowlingTeam}` : 'demo match';

  // A named player: answer about that player only, never with team totals
  const batter = matchPlayer(q, scoreboard.batting);
  const bowler = matchPlayer(q, scoreboard.bowling);
  if (batter || bowler) {
    const asksBowling = /(wicket|bowl|econom|conceded|gave)/.test(q);
    const asksBatting = /(score|bat|four|six|boundar|strike|\bruns?\b)/.test(q) && !asksBowling;
    if (asksBowling && !bowler) return unknownPlan(`${batter.name} has not bowled in this innings.`);
    if (asksBatting && !batter) return unknownPlan(`${bowler.name} has not batted in this innings.`);
    const facts = {};
    const parts = [];
    if (batter && !asksBowling) {
      facts.batting = batter;
      parts.push(`${batter.name} has scored ${batter.runs} (${batter.balls} balls, ${batter.fours} fours, ${batter.sixes} sixes, ${batter.out ? 'out' : 'not out'})`);
    }
    if (bowler && !asksBatting) {
      facts.bowling = bowler;
      parts.push(`${bowler.name} has bowled ${bowler.overs} overs for ${bowler.wickets}/${bowler.runsConceded} (econ ${bowler.economy})`);
    }
    return { intent: 'player_stats', known: true, facts, fallbackAnswer: `${parts.join('. ')}.` };
  }

  // Specific over lookup: e.g. "runs in over 3" / "over 2"
  const overMatch = q.match(/\bover\s+(\d+)\b/);
  if (overMatch) {
    const targetOver = Number(overMatch[1]);
    const summary = scoreboard.overSummaries.find((o) => o.overNumber === targetOver);
    if (!summary) {
      return unknownPlan(`I don't have data for over ${targetOver} yet.`);
    }
    return {
      intent: 'over_runs',
      known: true,
      facts: {
        overNumber: targetOver,
        runs: summary.runs,
        wickets: summary.wickets,
        legalBalls: summary.legalBalls,
        isComplete: summary.isComplete,
        balls: summary.badges,
      },
      fallbackAnswer: `Over ${targetOver} produced ${summary.runs} run${summary.runs === 1 ? '' : 's'} and ${summary.wickets} wicket${summary.wickets === 1 ? '' : 's'} (${summary.isComplete ? 'complete' : `${summary.legalBalls} legal balls so far`}).`,
    };
  }

  // Top scorer
  if (/(top\s*scorer|highest\s*scorer|most\s*runs|leading\s*(run|batsman|batter)|best\s*(batsman|batter)|who.*scored.*most)/.test(q)) {
    if (!hasBalls || !scoreboard.topScorer) {
      return unknownPlan("I don't know yet because no balls have been bowled in this innings.");
    }
    const p = scoreboard.topScorer;
    return {
      intent: 'top_scorer',
      known: true,
      facts: {
        name: p.name,
        runs: p.runs,
        balls: p.balls,
        fours: p.fours,
        sixes: p.sixes,
        strikeRate: p.strikeRate,
        out: p.out,
      },
      fallbackAnswer: `${p.name} is the top scorer with ${p.runs} run${p.runs === 1 ? '' : 's'} off ${p.balls} ball${p.balls === 1 ? '' : 's'} (SR ${p.strikeRate}, ${p.out ? 'out' : 'not out'}).`,
    };
  }

  // Best bowler / most wickets
  if (/(best\s*bowler|top\s*bowler|most\s*wickets|highest\s*wicket|leading\s*wicket|who.*took.*most\s*wickets)/.test(q)) {
    if (!hasBalls || !scoreboard.bestBowler) {
      return unknownPlan("I don't know yet because no balls have been bowled in this innings.");
    }
    const bw = scoreboard.bestBowler;
    return {
      intent: 'best_bowler',
      known: true,
      facts: {
        name: bw.name,
        wickets: bw.wickets,
        runsConceded: bw.runsConceded,
        overs: bw.overs,
        economy: bw.economy,
      },
      fallbackAnswer: `${bw.name} is the best bowler with ${bw.wickets}/${bw.runsConceded} in ${bw.overs} overs (economy ${bw.economy}).`,
    };
  }

  // Biggest over
  if (/(biggest\s*over|highest\s*over|most\s*expensive\s*over|best\s*over)/.test(q)) {
    if (!hasBalls || !scoreboard.biggestOver) {
      return unknownPlan("I don't know yet because no overs have started in this innings.");
    }
    const ov = scoreboard.biggestOver;
    return {
      intent: 'biggest_over',
      known: true,
      facts: {
        overNumber: ov.overNumber,
        runs: ov.runs,
        wickets: ov.wickets,
        balls: ov.badges,
      },
      fallbackAnswer: `The biggest over so far is Over ${ov.overNumber} with ${ov.runs} runs and ${ov.wickets} wicket${ov.wickets === 1 ? '' : 's'}.`,
    };
  }

  // Extras
  if (/(extra|wide|no[\s-]?ball)/.test(q)) {
    return {
      intent: 'extras',
      known: true,
      facts: {
        total: scoreboard.extras.total,
        wides: scoreboard.extras.wides,
        noBalls: scoreboard.extras.noBalls,
      },
      fallbackAnswer: `There have been ${scoreboard.extras.total} extras so far (${scoreboard.extras.wides} wides, ${scoreboard.extras.noBalls} no-balls).`,
    };
  }

  // Boundaries (fours / sixes)
  if (/(four|six|boundar)/.test(q)) {
    return {
      intent: 'boundaries',
      known: true,
      facts: {
        fours: scoreboard.boundaries.fours,
        sixes: scoreboard.boundaries.sixes,
        totalBoundaries: scoreboard.boundaries.fours + scoreboard.boundaries.sixes,
      },
      fallbackAnswer: `There have been ${scoreboard.boundaries.fours} fours and ${scoreboard.boundaries.sixes} sixes so far.`,
    };
  }

  // Run rate
  if (/(run\s*rate|\bcrr\b|scoring\s*rate)/.test(q)) {
    return {
      intent: 'run_rate',
      known: true,
      facts: {
        runRate: scoreboard.runRate,
        runs: scoreboard.runs,
        overs: scoreboard.overs,
      },
      fallbackAnswer: `The current run rate is ${scoreboard.runRate.toFixed(2)} (${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs).`,
    };
  }

  // Last / latest ball
  if (/(last\s*ball|latest\s*ball|previous\s*ball|just\s*happened)/.test(q)) {
    if (!scoreboard.lastBall) {
      return unknownPlan("No balls have been bowled yet in this innings.");
    }
    const b = scoreboard.lastBall;
    return {
      intent: 'last_ball',
      known: true,
      facts: {
        seq: b.seq,
        overBall: `${b.overNumber - 1}.${b.ballInOver}`,
        bowler: b.bowler,
        batsman: b.batsman,
        outcome: b.outcome,
        totalRuns: b.totalRuns,
        isWicket: b.isWicket,
        wicketType: b.wicketType,
        commentary: b.commentary,
      },
      fallbackAnswer: b.commentary
        || `Ball #${b.seq} (${b.overNumber - 1}.${b.ballInOver}): ${b.bowler} to ${b.batsman} — ${b.isWicket ? `WICKET (${b.wicketType || 'out'})` : `${b.outcome}`}.`,
    };
  }

  // Current score / wickets / overs / match status
  if (/(score|wicket|how\s*many\s*runs|what\s*over|overs\s*bowled|status|loop|summary)/.test(q)) {
    return {
      intent: 'score',
      known: true,
      facts: {
        match: matchName,
        loopNumber: match?.loopNumber ?? 1,
        runs: scoreboard.runs,
        wickets: scoreboard.wickets,
        overs: scoreboard.overs,
        runRate: scoreboard.runRate,
        topScorer: scoreboard.topScorer?.name ?? null,
        bestBowler: scoreboard.bestBowler?.name ?? null,
      },
      fallbackAnswer: `${matchName} (Loop #${match?.loopNumber ?? 1}): ${scoreboard.runs}/${scoreboard.wickets} in ${scoreboard.overs} overs (CRR ${scoreboard.runRate.toFixed(2)}).`,
    };
  }

  return unknownPlan();
}