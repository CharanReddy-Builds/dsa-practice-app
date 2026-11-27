/**
 * routes/history.js — GET /api/history
 *
 * Returns KPI summary stats, the FSRS revision schedule for all attempted
 * problems sorted soonest/most-overdue first, and recent attempt history.
 */

import { Router } from "express";
import Problem from "../models/Problem.js";
import Pattern from "../models/Pattern.js";
import AttemptLog from "../models/AttemptLog.js";
import { endOfDay } from "../services/queueService.js";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    const eod = endOfDay(new Date());

    const [revisionQueue, patternsLearned, totalPatterns, attemptHistory] =
      await Promise.all([
        Problem.find({ status: { $ne: "new" } })
          .select("_id title url platform topic pattern gear track status fsrs")
          .sort({ "fsrs.due": 1 })
          .lean(),
        Pattern.countDocuments({ learned: true }),
        Pattern.countDocuments(),
        AttemptLog.find()
          .populate("problemId", "title url topic pattern platform")
          .sort({ attemptedAt: -1 })
          .limit(100)
          .lean(),
      ]);

    let dueNow = 0;
    let learningCount = 0;
    let reviewCount = 0;
    let masteredCount = 0;

    for (const prob of revisionQueue) {
      if (prob.fsrs?.due != null && new Date(prob.fsrs.due) <= eod) {
        dueNow++;
      }
      if (prob.status === "learning") learningCount++;
      else if (prob.status === "review") reviewCount++;
      else if (prob.status === "mastered") masteredCount++;
    }

    res.json({
      stats: {
        totalSolved: revisionQueue.length,
        dueNow,
        learningCount,
        reviewCount,
        masteredCount,
        patternsLearned,
        totalPatterns,
      },
      revisionQueue,
      attemptHistory,
    });
  } catch (err) {
    console.error("GET /api/history error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
