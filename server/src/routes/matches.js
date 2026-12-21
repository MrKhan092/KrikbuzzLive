import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.js';
import { simulateNextBall } from '../services/matchService.js';

const router = Router();
const MAX_BATCH = 30;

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
