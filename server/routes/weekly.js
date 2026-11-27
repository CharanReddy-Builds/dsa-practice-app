/**
 * routes/weekly.js — Persisted state endpoints for Weekly Revision Studio.
 *
 * Saves Blind Pattern Drill answers, auto-archives completed rounds to DrillRound,
 * rotates fresh Blind Pattern Drill rounds, toggles Mistake Rule reviews, and
 * supports resetting the drill or weekly checklist in MongoDB.
 */

import { Router } from "express";
import mongoose from "mongoose";
import Problem from "../models/Problem.js";
import WeeklySession from "../models/WeeklySession.js";
import DrillRound from "../models/DrillRound.js";
import {
  getWeekKey,
  getWeeklyRevisionData,
  rotateBlindDrillRound,
} from "../services/queueService.js";

const router = Router();

/**
 * Archive or update the current round's DrillRound document from session.drillGuesses.
 */
async function persistDrillRoundFromSession(session) {
  if (!session?.drillGuesses?.length) return null;

  const guessIds = session.drillGuesses.map((g) => g.problemId);
  const probs = await Problem.find({ _id: { $in: guessIds } })
    .select("title topic platform pattern")
    .lean();
  const probById = new Map(probs.map((p) => [p._id.toString(), p]));

  const entries = [];
  for (const g of session.drillGuesses) {
    const p = probById.get(g.problemId.toString());
    if (!p) continue;
    entries.push({
      problemId: p._id,
      title: p.title,
      topic: p.topic || "",
      platform: p.platform || "other",
      guessedPattern: g.guessedPattern,
      actualPattern: p.pattern,
      correct: g.correct,
      answeredAt: g.answeredAt || new Date(),
    });
  }

  if (entries.length === 0) return null;

  const totalCards = entries.length;
  const correctCount = entries.filter((e) => e.correct).length;
  const scorePercent = Math.round((correctCount / totalCards) * 100);
  const payload = {
    weekKey: session.weekKey,
    completedAt: new Date(),
    totalCards,
    correctCount,
    scorePercent,
    entries,
  };

  if (session.activeDrillRoundId) {
    return DrillRound.findByIdAndUpdate(
      session.activeDrillRoundId,
      { $set: payload },
      { new: true }
    ).lean();
  }

  const created = await DrillRound.create(payload);
  session.activeDrillRoundId = created._id;
  await session.save();
  return created.toObject();
}

/** Record or update one Blind Pattern Drill guess and auto-archive when round finishes. */
router.put("/drill", async (req, res) => {
  try {
    const { problemId, guessedPattern } = req.body ?? {};

    if (typeof problemId !== "string" || !mongoose.isValidObjectId(problemId)) {
      return res.status(400).json({ error: "Invalid problemId." });
    }
    if (typeof guessedPattern !== "string" || !guessedPattern.trim()) {
      return res.status(400).json({ error: "guessedPattern is required." });
    }

    const problem = await Problem.findById(problemId)
      .select("pattern title topic platform")
      .lean();
    if (!problem) {
      return res.status(404).json({ error: "Problem not found." });
    }

    const cleanedGuess = guessedPattern.trim();
    const correct =
      cleanedGuess.toLowerCase() === problem.pattern.trim().toLowerCase();
    const weekKey = getWeekKey(new Date());

    let session = await WeeklySession.findOne({ weekKey });
    if (!session) {
      session = new WeeklySession({ weekKey });
    }

    const pidStr = problemId.toString();
    const existingIdx = session.drillGuesses.findIndex(
      (g) => g.problemId.toString() === pidStr
    );

    const entry = {
      problemId,
      guessedPattern: cleanedGuess,
      correct,
      answeredAt: new Date(),
    };

    if (existingIdx !== -1) {
      session.drillGuesses[existingIdx] = entry;
    } else {
      session.drillGuesses.push(entry);
    }

    await session.save();

    // Auto-archive round to DrillRound once all cards in the active round are answered
    const activeIds = (session.drillProblemIds || []).map((id) => id.toString());
    const guessedSet = new Set(
      session.drillGuesses.map((g) => g.problemId.toString())
    );
    const roundCompleted =
      activeIds.length > 0 && activeIds.every((id) => guessedSet.has(id));

    let completedRound = null;
    if (roundCompleted) {
      completedRound = await persistDrillRoundFromSession(session);
    }

    const drillHistory = await DrillRound.find()
      .sort({ completedAt: -1 })
      .limit(20)
      .lean();

    res.json({
      drillGuess: { ...entry, revealed: true },
      roundCompleted,
      completedRound,
      drillHistory,
    });
  } catch (err) {
    console.error("PUT /api/weekly/drill error:", err);
    res.status(500).json({ error: err.message });
  }
});

/** Clear current Blind Pattern Drill guesses so user can retry the active cards. */
router.delete("/drill", async (_req, res) => {
  try {
    const weekKey = getWeekKey(new Date());
    await WeeklySession.findOneAndUpdate(
      { weekKey },
      { $set: { drillGuesses: [], activeDrillRoundId: null } },
      { upsert: true }
    );
    res.json({ cleared: true });
  } catch (err) {
    console.error("DELETE /api/weekly/drill error:", err);
    res.status(500).json({ error: err.message });
  }
});

/** Archive partial/active drill progress if unarchived, then rotate a new round of cards. */
router.post("/drill/new-round", async (_req, res) => {
  try {
    const now = new Date();
    const weekKey = getWeekKey(now);
    const session = await WeeklySession.findOne({ weekKey });

    if (session?.drillGuesses?.length > 0 && !session.activeDrillRoundId) {
      await persistDrillRoundFromSession(session);
    }

    const previousIds = session?.drillProblemIds || [];
    await rotateBlindDrillRound(now, previousIds);
    const updated = await getWeeklyRevisionData(now);

    res.json(updated);
  } catch (err) {
    console.error("POST /api/weekly/drill/new-round error:", err);
    res.status(500).json({ error: err.message });
  }
});

/** Toggle whether an AttemptLog's Mistake Rule is marked Reviewed in Step 2. */
router.put("/rules/:attemptId/toggle", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (typeof attemptId !== "string" || !mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: "Invalid attemptId." });
    }

    const weekKey = getWeekKey(new Date());
    let session = await WeeklySession.findOne({ weekKey });
    if (!session) {
      session = new WeeklySession({ weekKey });
    }

    const existingIdx = session.reviewedRuleIds.findIndex(
      (id) => id.toString() === attemptId
    );
    let reviewed;
    if (existingIdx !== -1) {
      session.reviewedRuleIds.splice(existingIdx, 1);
      reviewed = false;
    } else {
      session.reviewedRuleIds.push(attemptId);
      reviewed = true;
    }

    await session.save();
    res.json({
      reviewed,
      reviewedRuleIds: session.reviewedRuleIds.map((id) => id.toString()),
    });
  } catch (err) {
    console.error("PUT /api/weekly/rules/:attemptId/toggle error:", err);
    res.status(500).json({ error: err.message });
  }
});

/** Reset all weekly checklist state for the current week (preserves DrillRound archive). */
router.delete("/session", async (_req, res) => {
  try {
    const weekKey = getWeekKey(new Date());
    await WeeklySession.deleteOne({ weekKey });
    res.json({ reset: true });
  } catch (err) {
    console.error("DELETE /api/weekly/session error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
