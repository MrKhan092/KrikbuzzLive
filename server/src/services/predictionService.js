import { query, withTransaction } from '../db/pool.js';
import { onBallSimulated } from './matchService.js';
import { broadcastToMatch } from '../ws/wsServer.js';
import {
  bucketForRuns,
  isOverLocked,
  isValidBucket,
  scorePrediction,
} from '../domain/predictions.js';

function serializePrediction(row) {
  return {
    id: Number(row.id),
    userId: row.user_id,
    matchId: row.match_id,
    loopNumber: Number(row.loop_number),
    overNumber: Number(row.over_number),
    bucket: row.bucket,
    actualRuns: row.actual_runs === null ? null : Number(row.actual_runs),
    actualBucket: row.actual_runs === null ? null : bucketForRuns(row.actual_runs),
    points: row.points === null ? null : Number(row.points),
    status: row.status,
    createdAt: row.created_at,
    scoredAt: row.scored_at,
  };
}

export async function createPrediction({ userId, matchId, overNumber, bucket }) {
  if (!Number.isInteger(overNumber) || overNumber < 1) {
    const err = new Error('overNumber must be a positive integer');
    err.statusCode = 400;
    throw err;
  }
  if (!isValidBucket(bucket)) {
    const err = new Error("bucket must be one of '0-5', '6-10', or '11+'");
    err.statusCode = 400;
    throw err;
  }

  try {
    return await withTransaction(async (client) => {
      const matchRes = await client.query(
        'SELECT id, total_overs, loop_number FROM matches WHERE id = $1 FOR UPDATE',
        [matchId],
      );
      const match = matchRes.rows[0];
      if (!match) {
        const err = new Error(`Match '${matchId}' not found`);
        err.statusCode = 404;
        throw err;
      }

      if (overNumber > Number(match.total_overs)) {
        const err = new Error(`overNumber must be between 1 and ${match.total_overs}`);
        err.statusCode = 400;
        throw err;
      }

      const loopNumber = Number(match.loop_number);
      const startedRes = await client.query(
        `SELECT over_number
         FROM balls
         WHERE match_id = $1 AND loop_number = $2 AND over_number >= $3
         LIMIT 1`,
        [matchId, loopNumber, overNumber],
      );

      if (isOverLocked(startedRes.rows, overNumber)) {
        const err = new Error(`Predictions for over ${overNumber} are already locked`);
        err.statusCode = 409;
        throw err;
      }

      const { rows } = await client.query(
        `INSERT INTO predictions (user_id, match_id, loop_number, over_number, bucket, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         RETURNING *`,
        [userId, matchId, loopNumber, overNumber, bucket],
      );

      return serializePrediction(rows[0]);
    });
  } catch (err) {
    if (err?.code === '23505') {
      const conflict = new Error(`You already submitted a prediction for over ${overNumber}`);
      conflict.statusCode = 409;
      throw conflict;
    }
    throw err;
  }
}

export async function scoreOverPredictions({ matchId, loopNumber, overNumber, actualRuns }) {
  const { rows: pending } = await query(
    `SELECT id, bucket
     FROM predictions
     WHERE match_id = $1
       AND loop_number = $2
       AND over_number = $3
       AND status = 'pending'`,
    [matchId, loopNumber, overNumber],
  );

  if (pending.length === 0) {
    return { scoredCount: 0, actualRuns, actualBucket: bucketForRuns(actualRuns) };
  }

  let actualBucket = bucketForRuns(actualRuns);
  for (const row of pending) {
    const scored = scorePrediction(row.bucket, actualRuns);
    actualBucket = scored.actualBucket;
    await query(
      `UPDATE predictions
       SET actual_runs = $1,
           points = $2,
           status = 'scored',
           scored_at = NOW()
       WHERE id = $3`,
      [actualRuns, scored.points, row.id],
    );
  }

  return {
    scoredCount: pending.length,
    actualRuns,
    actualBucket,
  };
}

export async function getUserPredictions({ userId, matchId }) {
  const matchRes = await query(
    'SELECT id, loop_number, total_overs FROM matches WHERE id = $1',
    [matchId],
  );
  const match = matchRes.rows[0];
  if (!match) {
    const err = new Error(`Match '${matchId}' not found`);
    err.statusCode = 404;
    throw err;
  }

  const loopNumber = Number(match.loop_number);
  const [predsRes, maxOverRes] = await Promise.all([
    query(
      `SELECT * FROM predictions
       WHERE user_id = $1 AND match_id = $2
       ORDER BY created_at DESC`,
      [userId, matchId],
    ),
    query(
      `SELECT COALESCE(MAX(over_number), 0) AS highest_started_over
       FROM balls
       WHERE match_id = $1 AND loop_number = $2`,
      [matchId, loopNumber],
    ),
  ]);

  const highestStartedOver = Number(maxOverRes.rows[0]?.highest_started_over || 0);
  const nextOpenOver = highestStartedOver + 1;

  return {
    matchId,
    loopNumber,
    totalOvers: Number(match.total_overs),
    highestStartedOver,
    nextOpenOver: nextOpenOver <= Number(match.total_overs) ? nextOpenOver : null,
    predictions: predsRes.rows.map(serializePrediction),
  };
}

export async function getLeaderboard({ matchId, limit = 50 }) {
  const matchRes = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
  if (!matchRes.rows[0]) {
    const err = new Error(`Match '${matchId}' not found`);
    err.statusCode = 404;
    throw err;
  }

  const { rows } = await query(
    `SELECT
       u.id AS user_id,
       u.name AS user_name,
       COALESCE(SUM(p.points), 0)::INT AS total_points,
       COUNT(p.id) FILTER (WHERE p.status = 'scored')::INT AS scored_count,
       COUNT(p.id) FILTER (WHERE p.points = 10)::INT AS exact_hits,
       COUNT(p.id) FILTER (WHERE p.points = 3)::INT AS near_misses
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 AND p.status = 'scored'
     GROUP BY u.id, u.name
     ORDER BY total_points DESC, exact_hits DESC, near_misses DESC, scored_count ASC, u.name ASC
     LIMIT $2`,
    [matchId, limit],
  );

  return {
    matchId,
    leaderboard: rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.user_id,
      name: row.user_name,
      points: row.total_points,
      scoredCount: row.scored_count,
      exactHits: row.exact_hits,
      nearMisses: row.near_misses,
    })),
  };
}

export function registerPredictionListeners() {
  return onBallSimulated(async (event) => {
    const matchId = event.match.id;

    if (event.justCompletedOver) {
      const loopNumber = event.ball.loopNumber;
      const overNumber = event.justCompletedOver.overNumber;
      const actualRuns = event.justCompletedOver.runs;

      const result = await scoreOverPredictions({
        matchId,
        loopNumber,
        overNumber,
        actualRuns,
      });

      if (result.scoredCount > 0) {
        broadcastToMatch(matchId, {
          type: 'predictions_scored',
          matchId,
          loopNumber,
          overNumber,
          actualRuns: result.actualRuns,
          actualBucket: result.actualBucket,
          scoredCount: result.scoredCount,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // Score any partial final over if the previous loop ended all-out before ball 6
    if (event.loopRolledOver && event.completedLoop) {
      const { rows: partialOvers } = await query(
        `SELECT over_number, COALESCE(SUM(total_runs), 0)::INT AS actual_runs
         FROM balls
         WHERE match_id = $1 AND loop_number = $2
         GROUP BY over_number`,
        [matchId, event.completedLoop],
      );

      for (const over of partialOvers) {
        const result = await scoreOverPredictions({
          matchId,
          loopNumber: event.completedLoop,
          overNumber: Number(over.over_number),
          actualRuns: over.actual_runs,
        });
        if (result.scoredCount > 0) {
          broadcastToMatch(matchId, {
            type: 'predictions_scored',
            matchId,
            loopNumber: event.completedLoop,
            overNumber: Number(over.over_number),
            actualRuns: result.actualRuns,
            actualBucket: result.actualBucket,
            scoredCount: result.scoredCount,
            timestamp: new Date().toISOString(),
          });
        }
      }
    }
  });
}
