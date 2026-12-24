import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getMatchSummary } from '../services/matchService.js';
import { buildGroundedAnswerPlan, numbersAreGrounded } from '../domain/matchQA.js';
import { generateWithGemini } from '../services/geminiClient.js';
import {
  generateSummaryForStoredLoop,
  getInningsSummaries,
} from '../services/summaryService.js';

const router = Router();
const MAX_QUESTION_LENGTH = 300;

router.post('/:matchId/ask', requireAuth, async (req, res, next) => {
  try {
    const { matchId } = req.params;
    const rawQuestion = req.body?.question;
    const question = typeof rawQuestion === 'string' ? rawQuestion.trim() : '';

    if (question.length < 2) {
      return res.status(400).json({ error: 'Question must be at least 2 characters' });
    }
    if (question.length > MAX_QUESTION_LENGTH) {
      return res.status(400).json({
        error: `Question must be ${MAX_QUESTION_LENGTH} characters or fewer`,
      });
    }

    const summary = await getMatchSummary(matchId);
    const plan = buildGroundedAnswerPlan(question, summary);

    // Never call Gemini for unknown/unsupported questions — avoids hallucination completely
    if (!plan.known) {
      return res.status(200).json({
        question,
        intent: plan.intent,
        known: false,
        answer: plan.fallbackAnswer,
        facts: {},
        source: 'grounded_refusal',
      });
    }

    let answer = plan.fallbackAnswer;
    let source = 'fallback';

    try {
      const generated = await generateWithGemini({
        systemInstruction: [
          'You are a strict, accurate cricket stats assistant.',
          'Answer using ONLY the verified JSON facts provided.',
          'NEVER change numbers, NEVER add outside cricket knowledge, and NEVER speculate.',
          'If the facts do not answer the question, reply exactly: "I don\'t know based on the current match data."',
          'Keep the reply concise (1-2 plain sentences, no markdown).',
        ].join(' '),
        prompt: `Question: ${question}\nVerified facts from database:\n${JSON.stringify(plan.facts)}`,
        temperature: 0.2,
        maxOutputTokens: 180,
        timeoutMs: 6_000,
      });

      if (generated && numbersAreGrounded(generated, plan.facts, plan.fallbackAnswer, question)) {
        answer = generated.trim();
        source = 'gemini';
      }
    } catch (err) {
      console.warn('Gemini Q&A fallback:', err.message);
    }

    return res.status(200).json({
      question,
      intent: plan.intent,
      known: true,
      answer,
      facts: plan.facts,
      source,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:matchId/summaries', async (req, res, next) => {
  try {
    const data = await getInningsSummaries(req.params.matchId);
    return res.status(200).json(data);
  } catch (err) {
    return next(err);
  }
});

router.post('/:matchId/summaries/:loopNumber', requireAuth, async (req, res, next) => {
  try {
    const loopNumber = Number(req.params.loopNumber);
    if (!Number.isInteger(loopNumber) || loopNumber < 1) {
      return res.status(400).json({ error: 'loopNumber must be a positive integer' });
    }
    const summary = await generateSummaryForStoredLoop(req.params.matchId, loopNumber);
    return res.status(200).json({ summary });
  } catch (err) {
    return next(err);
  }
});

export default router;