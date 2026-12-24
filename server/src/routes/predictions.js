import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  createPrediction,
  getLeaderboard,
  getUserPredictions,
} from '../services/predictionService.js';

const router = Router();

router.post('/:matchId/predictions', requireAuth, async (req, res, next) => {
  try {
    if (Number(req.body?.innings) !== 1) {
      return res.status(400).json({ error: 'innings must be 1' });
    }
    const overNumber = Number(req.body?.over);
    const bucket = typeof req.body?.bucket === 'string' ? req.body.bucket.trim() : '';

    const prediction = await createPrediction({
      userId: req.user.id,
      matchId: req.params.matchId,
      overNumber,
      bucket,
    });

    return res.status(201).json({ prediction });
  } catch (err) {
    return next(err);
  }
});

router.get('/:matchId/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const data = await getUserPredictions({
      userId: req.user.id,
      matchId: req.params.matchId,
    });
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
});

router.get('/:matchId/leaderboard', async (req, res, next) => {
  try {
    const data = await getLeaderboard({ matchId: req.params.matchId });
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
});

export default router;
