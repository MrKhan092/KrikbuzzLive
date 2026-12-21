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

  // Explicitly refuse future predictions, weather, trivia, or outside-match queries
  if (/(weather|rain|pitch report|world cup|next year|201\d|202\d|who will win|predict the winner|capital of|president|recipe|stock|bitcoin)/.test(q)) {
    return unknownPlan();
  }

  const hasBalls = (scoreboard?.totalDeliveries ?? 0) > 0;
  const matchName = match ? `${match.battingTeam} vs ${match.bowlingTeam}` : 'demo match';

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

  // Specific player stats lookup
  const matchedBatter = matchPlayer(q, scoreboard.batting);
  const matchedBowler = matchPlayer(q, scoreboard.bowling);
  if (matchedBatter || matchedBowler) {
    const facts = {};
    const parts = [];
    if (matchedBatter) {
      facts.batting = matchedBatter;
      parts.push(
        `${matchedBatter.name} has scored ${matchedBatter.runs} (${matchedBatter.balls} balls, ${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, ${matchedBatter.out ? 'out' : 'not out'})`,
      );
    }
    if (matchedBowler) {
      facts.bowling = matchedBowler;
      parts.push(
        `${matchedBowler.name} has bowled ${matchedBowler.overs} overs for ${matchedBowler.wickets}/${matchedBowler.runsConceded} (econ ${matchedBowler.economy})`,
      );
    }
    return {
      intent: 'player_stats',
      known: true,
      facts,
      fallbackAnswer: `${parts.join('. ')}.`,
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
