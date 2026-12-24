import { query, withTransaction } from '../db/pool.js';
import { calculateScoreboard, normalizeBall } from '../domain/scoreboard.js';
import {
  buildInningsStatsSnapshot,
  generateNextBallSpec,
  isLoopComplete,
} from '../domain/simulator.js';

const listeners = new Set();

/**
 * Subscribe to committed ball events (used by WebSocket, predictions, and AI).
 */
export function onBallSimulated(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitBallSimulated(event) {
  for (const listener of listeners) {
    try {
      const result = listener(event);
      if (result && typeof result.catch === 'function') {
        result.catch((err) => console.error('Ball listener error:', err));
      }
    } catch (err) {
      console.error('Ball listener error:', err);
    }
  }
}

function serializeMatch(row) {
  return {
    id: row.id,
    title: row.title,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    totalOvers: Number(row.total_overs),
    maxWickets: Number(row.max_wickets),
    loopNumber: Number(row.loop_number),
    status: row.status,
    updatedAt: row.updated_at,
  };
}

export async function listMatches() {
  const { rows } = await query('SELECT * FROM matches ORDER BY id');
  return rows.map(serializeMatch);
}

export async function getMatchSummary(matchId = 'demo') {
  const matchRes = await query('SELECT * FROM matches WHERE id = $1', [matchId]);
  const matchRow = matchRes.rows[0];
  if (!matchRow) {
    const err = new Error(`Match '${matchId}' not found`);
    err.statusCode = 404;
    throw err;
  }

  const loopNumber = Number(matchRow.loop_number);
  const [loopBallsRes, lastSeqRes] = await Promise.all([
    query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND loop_number = $2
       ORDER BY seq ASC`,
      [matchId, loopNumber],
    ),
    query(
      'SELECT COALESCE(MAX(seq), 0) AS last_seq FROM balls WHERE match_id = $1',
      [matchId],
    ),
  ]);

  const scoreboard = calculateScoreboard(loopBallsRes.rows);
  const lastSeq = Number(lastSeqRes.rows[0]?.last_seq || 0);

  return {
    match: serializeMatch(matchRow),
    scoreboard,
    lastSeq,
  };
}

/**
 * Returns every saved ball for a match with seq > since in ascending order.
 * Intentionally unpaginated so reconnecting clients receive all missed balls.
 */
export async function getBallsSince(matchId = 'demo', since = 0) {
  const matchRes = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
  if (!matchRes.rows[0]) {
    const err = new Error(`Match '${matchId}' not found`);
    err.statusCode = 404;
    throw err;
  }

  const { rows } = await query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC`,
    [matchId, since],
  );

  const balls = rows.map(normalizeBall);
  const lastSeq = balls.length > 0 ? balls[balls.length - 1].seq : since;

  return {
    matchId,
    since,
    count: balls.length,
    lastSeq,
    balls,
  };
}

let simulationQueue = Promise.resolve();

// The auto simulator and the admin endpoint share one queue, so balls are
// saved and broadcast strictly in seq order.
export function simulateNextBall(matchId = 'demo') {
  const result = simulationQueue.then(() => saveAndEmitNextBall(matchId));
  simulationQueue = result.catch(() => {});
  return result;
}

async function saveAndEmitNextBall(matchId) {
  const event = await withTransaction(async (client) => {
    const matchRes = await client.query(
      'SELECT * FROM matches WHERE id = $1 FOR UPDATE',
      [matchId],
    );
    const match = matchRes.rows[0];
    if (!match) {
      const err = new Error(`Match '${matchId}' not found`);
      err.statusCode = 404;
      throw err;
    }

    let activeLoop = Number(match.loop_number);
    let loopBallsRes = await client.query(
      `SELECT * FROM balls
       WHERE match_id = $1 AND loop_number = $2
       ORDER BY seq ASC`,
      [matchId, activeLoop],
    );
    let loopBalls = loopBallsRes.rows;
    let currentBoard = calculateScoreboard(loopBalls);

    let loopRolledOver = false;
    let completedLoop = null;
    let completedLoopStats = null;

    if (isLoopComplete(currentBoard, match)) {
      completedLoop = activeLoop;
      completedLoopStats = buildInningsStatsSnapshot(currentBoard, completedLoop);

      await client.query(
        `INSERT INTO innings_summaries (match_id, loop_number, stats, status)
         VALUES ($1, $2, $3::jsonb, 'pending')
         ON CONFLICT (match_id, loop_number) DO NOTHING`,
        [matchId, completedLoop, JSON.stringify(completedLoopStats)],
      );

      activeLoop += 1;
      await client.query(
        'UPDATE matches SET loop_number = $1, updated_at = NOW() WHERE id = $2',
        [activeLoop, matchId],
      );

      match.loop_number = activeLoop;
      loopBalls = [];
      currentBoard = calculateScoreboard([]);
      loopRolledOver = true;
    }

    // Global monotonic seq that keeps increasing across restarts and loops
    const seqRes = await client.query('SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM balls');
    const nextSeq = Number(seqRes.rows[0].next_seq);

    const spec = generateNextBallSpec(loopBalls);

    const insertRes = await client.query(
      `INSERT INTO balls (
        seq, match_id, loop_number, over_number, ball_in_over,
        batsman, non_striker, bowler, outcome,
        runs_off_bat, extras, extra_type, is_legal_ball,
        is_wicket, wicket_type, dismissed_batter, commentary_status
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9,
        $10, $11, $12, $13,
        $14, $15, $16, 'pending'
      )
      RETURNING *`,
      [
        nextSeq,
        matchId,
        activeLoop,
        spec.overNumber,
        spec.ballInOver,
        spec.batsman,
        spec.nonStriker,
        spec.bowler,
        spec.outcome,
        spec.runsOffBat,
        spec.extras,
        spec.extraType,
        spec.isLegalBall,
        spec.isWicket,
        spec.wicketType,
        spec.dismissedBatter,
      ],
    );

    const savedRow = insertRes.rows[0];
    const updatedBalls = [...loopBalls, savedRow];
    const updatedScoreboard = calculateScoreboard(updatedBalls);

    const justCompletedOver = spec.isLegalBall && spec.ballInOver === 6
      ? updatedScoreboard.overSummaries.find((o) => o.overNumber === spec.overNumber) || null
      : null;

    await client.query('UPDATE matches SET updated_at = NOW() WHERE id = $1', [matchId]);

    return {
      match: {
        id: match.id,
        title: match.title,
        battingTeam: match.batting_team,
        bowlingTeam: match.bowling_team,
        totalOvers: Number(match.total_overs),
        maxWickets: Number(match.max_wickets),
        loopNumber: activeLoop,
        status: match.status,
      },
      ball: normalizeBall(savedRow),
      scoreboard: updatedScoreboard,
      justCompletedOver,
      loopRolledOver,
      completedLoop,
      completedLoopStats,
    };
  });

  emitBallSimulated(event);
  return event;
}