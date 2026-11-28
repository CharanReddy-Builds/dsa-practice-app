/**
 * routes/attempt.js — POST /api/attempt
 *
 * Records an attempt, runs FSRS scheduling, updates the Problem,
 * saves an AttemptLog, auto-exports a Mistake Blog Markdown file if
 * reflection notes are present, syncs active WeeklySession targets,
 * and returns previous rules for this problem.
 */

import { Router } from "express";
import mongoose from "mongoose";
import Problem from "../models/Problem.js";
import AttemptLog from "../models/AttemptLog.js";
import WeeklySession from "../models/WeeklySession.js";
import { scheduleReview } from "../services/fsrsService.js";
import { saveMistakeBlog } from "../services/blogService.js";
import { getWeekKey } from "../services/queueService.js";

const router = Router();

const VALID_RATINGS = ["Again", "Hard", "Good", "Easy"];
const VALID_SOURCES = ["daily", "roadmap", "history", "weekly"];

async function syncWeeklyWeakestTarget({
  weekKey,
  problemId,
  now,
  rating,
  timeTakenMinutes,
  fromWeekly,
  initialRating,
  initialTimeMinutes,
}) {
  const matched = await WeeklySession.findOneAndUpdate(
    { weekKey, "weakestTargets.problemId": problemId },
    {
      $set: {
        "weakestTargets.$.reattemptedAt": now,
        "weakestTargets.$.reattemptRating": rating,
        "weakestTargets.$.reattemptTimeMinutes": timeTakenMinutes,
      },
    }
  );
  if (matched || fromWeekly !== true) return;

  try {
    await WeeklySession.findOneAndUpdate(
      { weekKey },
      { $setOnInsert: { weekKey } },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
  }

  const retried = await WeeklySession.findOneAndUpdate(
    { weekKey, "weakestTargets.problemId": problemId },
    {
      $set: {
        "weakestTargets.$.reattemptedAt": now,
        "weakestTargets.$.reattemptRating": rating,
        "weakestTargets.$.reattemptTimeMinutes": timeTakenMinutes,
      },
    }
  );
  if (retried) return;

  await WeeklySession.findOneAndUpdate(
    { weekKey, "weakestTargets.problemId": { $ne: problemId } },
    {
      $push: {
        weakestTargets: {
          problemId,
          initialRating: initialRating || rating,
          initialTimeMinutes: initialTimeMinutes ?? timeTakenMinutes,
          initialAttemptedAt: now,
          reattemptedAt: now,
          reattemptRating: rating,
          reattemptTimeMinutes: timeTakenMinutes,
        },
      },
    }
  );
}

router.post("/", async (req, res) => {
  try {
    const {
      problemId,
      timeTakenMinutes,
      rating,
      guessedPattern,
      whereStuck,
      patternSignal,
      ruleToRemember,
      fromWeekly = false,
      source,
      initialRating,
      initialTimeMinutes,
    } = req.body ?? {};

    // ── Validate required fields ───────────────────────────────────────────
    if (!problemId || timeTakenMinutes == null || !rating) {
      return res.status(400).json({
        error: "Missing required fields: problemId, timeTakenMinutes, rating.",
      });
    }

    if (typeof problemId !== "string" || !mongoose.isValidObjectId(problemId)) {
      return res.status(400).json({ error: "Invalid problemId." });
    }

    if (
      typeof timeTakenMinutes !== "number" ||
      !Number.isFinite(timeTakenMinutes) ||
      timeTakenMinutes < 0
    ) {
      return res.status(400).json({
        error: "timeTakenMinutes must be a finite non-negative number.",
      });
    }

    if (typeof rating !== "string" || !VALID_RATINGS.includes(rating)) {
      return res.status(400).json({
        error: `Invalid rating. Must be one of: ${VALID_RATINGS.join(", ")}.`,
      });
    }

    if (
      source !== undefined &&
      source !== null &&
      (typeof source !== "string" || !VALID_SOURCES.includes(source))
    ) {
      return res.status(400).json({
        error: `Invalid source. Must be one of: ${VALID_SOURCES.join(", ")}.`,
      });
    }
    const resolvedSource =
      typeof source === "string"
        ? source
        : fromWeekly === true
          ? "weekly"
          : "daily";

    const optionalStrings = {
      guessedPattern,
      whereStuck,
      patternSignal,
      ruleToRemember,
      initialRating,
    };
    for (const [key, val] of Object.entries(optionalStrings)) {
      if (val !== undefined && val !== null && typeof val !== "string") {
        return res
          .status(400)
          .json({ error: `Field '${key}' must be a string.` });
      }
    }

    if (
      initialTimeMinutes !== undefined &&
      initialTimeMinutes !== null &&
      (typeof initialTimeMinutes !== "number" ||
        !Number.isFinite(initialTimeMinutes) ||
        initialTimeMinutes < 0)
    ) {
      return res.status(400).json({
        error: "Field 'initialTimeMinutes' must be a non-negative number.",
      });
    }

    // ── Look up the problem ────────────────────────────────────────────────
    const existingProblem = await Problem.findById(problemId).lean();
    if (!existingProblem) {
      return res.status(404).json({ error: "Problem not found." });
    }

    // ── Fetch earlier rules for this problem before adding the new log ─────
    const priorLogs = await AttemptLog.find({
      problemId: existingProblem._id,
      ruleToRemember: { $regex: /\S/ },
    })
      .sort({ attemptedAt: -1 })
      .select("ruleToRemember -_id")
      .lean();

    const previousRules = priorLogs.map((log) => log.ruleToRemember.trim());

    // ── FSRS scheduling & atomic Problem update ────────────────────────────
    const now = new Date();
    const { fsrs: updatedFsrs, status: derivedStatus } = scheduleReview(
      existingProblem.fsrs,
      rating,
      now
    );

    const problem = await Problem.findByIdAndUpdate(
      existingProblem._id,
      { $set: { fsrs: updatedFsrs, status: derivedStatus } },
      { new: true }
    ).lean();

    if (!problem) {
      return res.status(404).json({ error: "Problem not found." });
    }

    // ── Pattern guess check ────────────────────────────────────────────────
    let patternGuessCorrect = null;
    if (typeof guessedPattern === "string" && guessedPattern.trim()) {
      patternGuessCorrect =
        guessedPattern.trim().toLowerCase() ===
        problem.pattern.trim().toLowerCase();
    }

    // ── Save AttemptLog ────────────────────────────────────────────────────
    const attemptLog = await AttemptLog.create({
      problemId: problem._id,
      attemptedAt: now,
      timeTakenMinutes,
      rating,
      guessedPattern: guessedPattern ?? "",
      patternGuessCorrect,
      whereStuck: whereStuck ?? "",
      patternSignal: patternSignal ?? "",
      ruleToRemember: ruleToRemember ?? "",
      source: resolvedSource,
    });

    // ── Export Mistake Blog Markdown (if reflection notes were provided) ───
    const markdownFilePath = await saveMistakeBlog({ problem, attemptLog });
    if (markdownFilePath) {
      attemptLog.markdownFilePath = markdownFilePath;
      await attemptLog.save();
    }

    // ── Sync active WeeklySession weakest-target progress atomically ───────
    await syncWeeklyWeakestTarget({
      weekKey: getWeekKey(now),
      problemId: problem._id,
      now,
      rating,
      timeTakenMinutes,
      fromWeekly: fromWeekly === true,
      initialRating: typeof initialRating === "string" ? initialRating : "",
      initialTimeMinutes: initialTimeMinutes ?? null,
    });

    res.status(201).json({
      problem,
      attemptLog: attemptLog.toObject(),
      nextReviewDate: updatedFsrs.due,
      previousRules,
    });
  } catch (err) {
    console.error("POST /api/attempt error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
