import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { checkMessageSafety, createSlidingWindowLimiter } from '../domain/chatSafety.js';
import { isAbusiveByAI } from '../services/moderationService.js';
import { checkSharedRate, isBusEnabled } from '../services/bus.js';
import { broadcastToMatch } from '../ws/wsServer.js';

const router = Router();
const MAX_MESSAGE_LENGTH = 500;
const chatLimiter = createSlidingWindowLimiter({ max: 5, windowMs: 10_000 });

function serializeMessage(row) {
  return {
    id: Number(row.id),
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    userRole: row.user_role,
    body: row.body,
    createdAt: row.created_at,
  };
}

router.get('/:matchId/chat', async (req, res, next) => {
  try {
    const { matchId } = req.params;
    const rawLimit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1
      ? Math.min(rawLimit, 100)
      : 50;

    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (!matchCheck.rows[0]) {
      return res.status(404).json({ error: `Match '${matchId}' not found` });
    }

    const { rows } = await query(
      `SELECT m.id, m.match_id, m.user_id, m.body, m.created_at,
              u.name AS user_name, u.role AS user_role
       FROM messages m
       JOIN users u ON u.id = m.user_id
       WHERE m.match_id = $1
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $2`,
      [matchId, limit],
    );

    // Return oldest -> newest for natural chat scrollback
    return res.status(200).json({
      matchId,
      messages: rows.reverse().map(serializeMessage),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:matchId/chat', requireAuth, async (req, res, next) => {
  try {
    const { matchId } = req.params;
    const rawBody = req.body?.text;
    const body = typeof rawBody === 'string' ? rawBody.trim() : '';

    if (!body) {
      return res.status(400).json({ error: 'Message body is required' });
    }
    if (body.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`,
      });
    }

    // Reject abusive messages with 422 before saving or broadcasting
    const safety = checkMessageSafety(body);
    if (!safety.safe) {
      return res.status(422).json({ error: safety.reason });
    }

    // Enforce max 5 messages per 10 seconds per fan
    const rate = isBusEnabled()
      ? await checkSharedRate(req.user.id)
      : chatLimiter.check(req.user.id);
    if (!rate.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil(rate.retryAfterMs / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded: max 5 messages per 10 seconds',
        retryAfterMs: rate.retryAfterMs,
      });
    }

    const matchCheck = await query('SELECT id FROM matches WHERE id = $1', [matchId]);
    if (!matchCheck.rows[0]) {
      return res.status(404).json({ error: `Match '${matchId}' not found` });
    }

    if (await isAbusiveByAI(body)) {
      return res.status(422).json({ error: 'Message rejected due to abusive or inappropriate content' });
    }

    const { rows } = await query(
      `INSERT INTO messages (match_id, user_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, body, created_at`,
      [matchId, req.user.id, body],
    );

    const message = serializeMessage({
      ...rows[0],
      user_name: req.user.name,
      user_role: req.user.role,
    });

    broadcastToMatch(matchId, {
      type: 'chat',
      matchId,
      message,
      timestamp: new Date().toISOString(),
    });

    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
});

export default router;