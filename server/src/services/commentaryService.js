import { query } from '../db/pool.js';
import { onBallSimulated } from './matchService.js';
import { broadcastToMatch, hasViewers } from '../ws/wsServer.js';
import { env } from '../config/env.js';
import { generateWithGemini } from './geminiClient.js';
import { numbersAreGrounded } from '../domain/matchQA.js';

export function buildFallbackCommentary(ball, scoreboard) {
  const score = `${scoreboard?.runs ?? 0}/${scoreboard?.wickets ?? 0}`;

  if (ball.isWicket) {
    const outBatter = ball.dismissedBatter || ball.batsman;
    return `WICKET! ${outBatter} is out (${ball.wicketType || 'out'}) off ${ball.bowler}. Score moves to ${score}.`;
  }
  if (ball.extraType === 'wide') {
    return `Wide from ${ball.bowler}, ${ball.totalRuns} extra run${ball.totalRuns > 1 ? 's' : ''}. (${score})`;
  }
  if (ball.extraType === 'no_ball') {
    return `No-ball from ${ball.bowler}: ${ball.runsOffBat} off the bat plus ${ball.extras} extra. (${score})`;
  }
  if (ball.totalRuns === 6) return `SIX! ${ball.batsman} takes ${ball.bowler} for six. (${score})`;
  if (ball.totalRuns === 4) return `FOUR! ${ball.batsman} finds the boundary off ${ball.bowler}. (${score})`;
  if (ball.totalRuns === 0) return `Dot ball from ${ball.bowler} to ${ball.batsman}. (${score})`;
  return `${ball.batsman} takes ${ball.totalRuns} run${ball.totalRuns > 1 ? 's' : ''} off ${ball.bowler}. (${score})`;
}

// After a quota error, stop calling the model for a minute and use templates
let pausedUntil = 0;

let lastCallAt = 0;

/**
 * Saves free-tier quota: no calls when nobody is watching, and a gap between
 * calls. Wickets and boundaries only need a short gap.
 */
export function shouldUseAI(ball, { now, lastCall, gapSeconds, watched }) {
  if (gapSeconds <= 0) return true;
  if (!watched) return false;
  const bigMoment = ball.isWicket || ball.runsOffBat >= 4;
  const wait = bigMoment ? Math.min(gapSeconds, 6) : gapSeconds;
  return now - lastCall >= wait * 1000;
}

function buildCommentaryPrompt(ball, scoreboard, match) {
  const overLabel = `${ball.overNumber - 1}.${ball.ballInOver}`;
  const facts = {
    match: `${match.battingTeam} vs ${match.bowlingTeam}`,
    overBall: overLabel,
    bowler: ball.bowler,
    batsman: ball.batsman,
    outcome: ball.outcome,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    score: `${scoreboard.runs}/${scoreboard.wickets}`,
    overs: scoreboard.overs,
  };

  return `Write ONE exciting, natural cricket commentary line (max 25 words) strictly from these facts. Do not invent any player, shot history, or numbers not listed:\n${JSON.stringify(facts)}`;
}

async function generateAndPersistCommentary(event) {
  const { match, ball, scoreboard } = event;
  let commentary = '';
  let commentaryStatus = 'fallback';

  try {
    const now = Date.now();
    const useAI = now >= pausedUntil && shouldUseAI(ball, {
      now,
      lastCall: lastCallAt,
      gapSeconds: env.aiCommentaryGapSeconds,
      watched: hasViewers(match.id),
    });
    if (useAI) lastCallAt = now;

    const generated = !useAI ? null : await generateWithGemini({
      systemInstruction:
        'You are a concise live cricket commentator. Use only the provided ball facts. Output plain text only (1 sentence, no quotes, no markdown).',
      prompt: buildCommentaryPrompt(ball, scoreboard, match),
      temperature: 0.75,
      maxOutputTokens: 160,
      timeoutMs: 6_000,
    });

    if (generated && numbersAreGrounded(generated, buildCommentaryPrompt(ball, scoreboard, match))) {
      commentary = generated.replace(/^["']|["']$/g, '').trim();
      commentaryStatus = 'generated';
    } else {
      commentary = buildFallbackCommentary(ball, scoreboard);
      commentaryStatus = 'fallback';
    }
  } catch (err) {
    if (err.message.includes('429')) pausedUntil = Date.now() + 60_000;
    console.warn(`Gemini commentary fallback for seq=${ball.seq}:`, err.message);
    commentary = buildFallbackCommentary(ball, scoreboard);
    commentaryStatus = 'fallback';
  }

  await query(
    `UPDATE balls
     SET commentary = $1,
         commentary_status = $2
     WHERE seq = $3`,
    [commentary, commentaryStatus, ball.seq],
  );

  broadcastToMatch(match.id, {
    type: 'commentary',
    matchId: match.id,
    seq: ball.seq,
    commentary,
    commentaryStatus,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Registers a non-blocking listener so ball broadcasts NEVER wait on Gemini.
 */
export function registerCommentaryListeners() {
  return onBallSimulated((event) => {
    setImmediate(() => {
      generateAndPersistCommentary(event).catch((err) => {
        console.error(`Failed to save commentary for seq=${event.ball?.seq}:`, err.message);
      });
    });
  });
}