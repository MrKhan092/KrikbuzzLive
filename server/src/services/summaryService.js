import { query } from '../db/pool.js';
import { onBallSimulated } from './matchService.js';
import { broadcastToMatch } from '../ws/wsServer.js';
import { generateWithGemini } from './geminiClient.js';

function serializeSummary(row) {
  return {
    id: Number(row.id),
    matchId: row.match_id,
    loopNumber: Number(row.loop_number),
    stats: row.stats,
    summary: row.summary,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function buildFallbackInningsSummary(stats, match) {
  const team = match?.battingTeam || 'The batting side';
  const runs = stats?.runs ?? 0;
  const wickets = stats?.wickets ?? 0;
  const overs = stats?.overs ?? '0.0';
  const runRate = Number(stats?.runRate ?? 0).toFixed(2);
  const parts = [`${team} finished Loop #${stats?.loopNumber ?? 1} at ${runs}/${wickets} in ${overs} overs (RR ${runRate}).`];

  if (stats?.topScorer) {
    parts.push(
      `Top scorer was ${stats.topScorer.name} with ${stats.topScorer.runs} off ${stats.topScorer.balls} balls.`,
    );
  }
  if (stats?.bestBowler) {
    parts.push(
      `Best bowler was ${stats.bestBowler.name} with ${stats.bestBowler.wickets}/${stats.bestBowler.runsConceded}.`,
    );
  }
  if (stats?.biggestOver) {
    parts.push(
      `The biggest over was Over ${stats.biggestOver.overNumber} (${stats.biggestOver.runs} runs).`,
    );
  }

  return parts.join(' ');
}

export async function generateAndSaveSummary({ match, loopNumber, stats }) {
  const conciseFacts = {
    match: `${match.battingTeam} vs ${match.bowlingTeam}`,
    loopNumber,
    runs: stats.runs,
    wickets: stats.wickets,
    overs: stats.overs,
    runRate: stats.runRate,
    extras: stats.extras,
    boundaries: stats.boundaries,
    topScorer: stats.topScorer,
    bestBowler: stats.bestBowler,
    biggestOver: stats.biggestOver,
  };

  let summary = '';
  let status = 'fallback';

  try {
    const generated = await generateWithGemini({
      systemInstruction:
        'You are a concise cricket match reporter. Write a crisp 2-3 sentence innings summary using ONLY the provided JSON stats. Never invent events or change numbers. Plain text only.',
      prompt: `Summarize this completed innings:\n${JSON.stringify(conciseFacts)}`,
      temperature: 0.45,
      maxOutputTokens: 240,
      timeoutMs: 8_000,
    });
    if (generated) {
      summary = generated.trim();
      status = 'generated';
    } else {
      summary = buildFallbackInningsSummary(stats, match);
      status = 'fallback';
    }
  } catch (err) {
    console.warn(`Gemini summary fallback for loop=${loopNumber}:`, err.message);
    summary = buildFallbackInningsSummary(stats, match);
    status = 'fallback';
  }

  const { rows } = await query(
    `INSERT INTO innings_summaries (match_id, loop_number, stats, summary, status)
     VALUES ($1, $2, $3::jsonb, $4, $5)
     ON CONFLICT (match_id, loop_number) DO UPDATE
       SET summary = EXCLUDED.summary,
           status = EXCLUDED.status
     RETURNING *`,
    [match.id, loopNumber, JSON.stringify(stats), summary, status],
  );

  const saved = serializeSummary(rows[0]);
  broadcastToMatch(match.id, {
    type: 'innings_summary',
    matchId: match.id,
    summary: saved,
    timestamp: new Date().toISOString(),
  });

  return saved;
}

export async function getInningsSummaries(matchId = 'demo') {
  const matchRes = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
  if (!matchRes.rows[0]) {
    const err = new Error(`Match '${matchId}' not found`);
    err.statusCode = 404;
    throw err;
  }

  const { rows } = await query(
    `SELECT * FROM innings_summaries
     WHERE match_id = $1
     ORDER BY loop_number DESC`,
    [matchId],
  );

  return {
    matchId,
    summaries: rows.map(serializeSummary),
  };
}

export async function generateSummaryForStoredLoop(matchId, loopNumber) {
  const [matchRes, existingRes] = await Promise.all([
    query('SELECT * FROM matches WHERE id = $1', [matchId]),
    query(
      'SELECT * FROM innings_summaries WHERE match_id = $1 AND loop_number = $2',
      [matchId, loopNumber],
    ),
  ]);

  const matchRow = matchRes.rows[0];
  if (!matchRow) {
    const err = new Error(`Match '${matchId}' not found`);
    err.statusCode = 404;
    throw err;
  }

  const existing = existingRes.rows[0];
  if (!existing) {
    const err = new Error(`No completed innings snapshot found for loop ${loopNumber}`);
    err.statusCode = 404;
    throw err;
  }

  const match = {
    id: matchRow.id,
    battingTeam: matchRow.batting_team,
    bowlingTeam: matchRow.bowling_team,
  };

  return generateAndSaveSummary({
    match,
    loopNumber,
    stats: existing.stats,
  });
}

export function registerSummaryListeners() {
  return onBallSimulated((event) => {
    if (!event.loopRolledOver || !event.completedLoop || !event.completedLoopStats) {
      return;
    }

    setImmediate(() => {
      generateAndSaveSummary({
        match: event.match,
        loopNumber: event.completedLoop,
        stats: event.completedLoopStats,
      }).catch((err) => {
        console.error(
          `Failed to generate innings summary for loop=${event.completedLoop}:`,
          err.message,
        );
      });
    });
  });
}
