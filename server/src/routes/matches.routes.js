import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import { askTheMatch } from '../services/aiService.js';
import { listRecentChat, postModeratedChat } from '../services/chatService.js';
import { getBallsSince, getMatchById, listMatches } from '../services/matchService.js';
import {
  getMatchLeaderboard,
  getUserPredictions,
  submitPrediction,
} from '../services/predictionService.js';
import { ballSimulator } from '../services/simulatorService.js';
import { parseSinceQuery } from '../utils/validation.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const matches = await listMatches();
    return res.status(200).json({ matches });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const parsedSince = parseSinceQuery(req.query.since);
    if (!parsedSince.ok) {
      return res.status(400).json({ error: parsedSince.error });
    }
    const balls = await getBallsSince(matchId, parsedSince.value);
    return res.status(200).json({ balls });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const match = await getMatchById(matchId);
    if (!match) {
      return res.status(404).json({ error: `Match "${matchId}" not found` });
    }

    const rawAction = req.body?.action;
    const action = rawAction === undefined ? 'tick' : String(rawAction).toLowerCase().trim();

    if (action === 'pause') {
      const state = ballSimulator.pause(matchId);
      return res.status(200).json({ action: 'pause', ...state });
    }
    if (action === 'resume') {
      const state = ballSimulator.start(matchId);
      return res.status(200).json({ action: 'resume', ...state });
    }
    if (action === 'tick') {
      const outcome = await ballSimulator.tick(matchId);
      if (!outcome) {
        return res.status(409).json({ error: 'A delivery is already in progress for this match.' });
      }
      return res.status(200).json({
        action: 'tick',
        running: ballSimulator.isRunning(matchId),
        ball: outcome.ball,
        match: outcome.match,
      });
    }

    return res.status(400).json({
      error: 'Invalid action. Expected one of: "tick", "pause", "resume".',
    });
  } catch (err) {
    return next(err);
  }
});

// ---------------- Phase 3: Predictions & Leaderboard (M4) ----------------
router.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const { innings, over, bucket } = req.body ?? {};
    const prediction = await submitPrediction({
      matchId: req.params.id,
      user: req.user,
      innings,
      over,
      bucket,
    });
    return res.status(201).json({ prediction });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const predictions = await getUserPredictions(req.params.id, req.user.id);
    return res.status(200).json({ predictions });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const leaderboard = await getMatchLeaderboard(req.params.id);
    return res.status(200).json({ leaderboard });
  } catch (err) {
    return next(err);
  }
});

// ---------------- Phase 3: Moderated Fan Chat (M5) ----------------
router.get('/:id/chat', async (req, res, next) => {
  try {
    const messages = await listRecentChat(req.params.id, 50);
    return res.status(200).json({ messages });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/chat', requireAuth, chatRateLimiter, async (req, res, next) => {
  try {
    const { text } = req.body ?? {};
    const message = await postModeratedChat({
      matchId: req.params.id,
      user: req.user,
      text,
    });
    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
});

// ---------------- Phase 4: Grounded "Ask the Match" (M6b) ----------------
router.post('/:id/ask', async (req, res, next) => {
  try {
    const { question } = req.body ?? {};
    const { answer } = await askTheMatch(req.params.id, question);
    return res.status(200).json({ answer });
  } catch (err) {
    return next(err);
  }
});

export default router;
