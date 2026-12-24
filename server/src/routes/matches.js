import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.js';
import {
  getBallsSince,
  getMatchSummary,
  listMatches,
  simulateNextBall,
} from '../services/matchService.js';

const router = Router();
const MAX_BATCH = 30;

function parseSince(rawSince) {
  if (rawSince === undefined || rawSince === '') {
    return 0;
  }
  const value = Number(rawSince);
  if (!Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
}

router.get('/', async (_req, res, next) => {
  try {
    res.json({ matches: await listMatches() });
  } catch (err) {
    next(err);
  }
});

router.get('/:matchId', async (req, res, next) => {
  try {
    const summary = await getMatchSummary(req.params.matchId);
    return res.status(200).json(summary);
  } catch (err) {
    return next(err);
  }
});

router.get('/:matchId/balls', async (req, res, next) => {
  try {
    const since = parseSince(req.query.since);
    if (since === null) {
      return res.status(400).json({ error: 'since must be a non-negative integer' });
    }
    const feed = await getBallsSince(req.params.matchId, since);
    return res.status(200).json(feed);
  } catch (err) {
    return next(err);
  }
});

router.post('/:matchId/simulate', requireAdmin, async (req, res, next) => {
  try {
    const { matchId } = req.params;
    const rawCount = req.body?.count;
    const count = rawCount === undefined ? 1 : Number(rawCount);

    if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH) {
      return res.status(400).json({
        error: `count must be an integer between 1 and ${MAX_BATCH}`,
      });
    }

    const simulatedBalls = [];
    let latestEvent = null;
    let loopRolledOver = false;

    for (let i = 0; i < count; i += 1) {
      latestEvent = await simulateNextBall(matchId);
      simulatedBalls.push(latestEvent.ball);
      if (latestEvent.loopRolledOver) {
        loopRolledOver = true;
      }
    }

    return res.status(201).json({
      match: latestEvent.match,
      ball: latestEvent.ball,
      balls: simulatedBalls,
      scoreboard: latestEvent.scoreboard,
      loopRolledOver,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;