/**
 * routes/blogs.js — GET /api/blogs and GET /api/blogs/:attemptId
 *
 * Lists reflection-annotated AttemptLogs with topic/pattern/rating/search
 * filters, and fetches full blog details + Markdown from disk (or fallback).
 */

import { Router } from "express";
import mongoose from "mongoose";
import AttemptLog from "../models/AttemptLog.js";
import { readMistakeBlogMarkdown } from "../services/blogService.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const { topic, pattern, rating, search } = req.query;

    for (const [key, val] of Object.entries({ topic, pattern, rating, search })) {
      if (val !== undefined && typeof val !== "string") {
        return res
          .status(400)
          .json({ error: `Query parameter '${key}' must be a string.` });
      }
    }

    const logs = await AttemptLog.find({
      $or: [
        { whereStuck: { $regex: /\S/ } },
        { patternSignal: { $regex: /\S/ } },
        { ruleToRemember: { $regex: /\S/ } },
      ],
    })
      .populate("problemId", "title url topic pattern platform")
      .sort({ attemptedAt: -1 })
      .lean();

    let blogs = logs.filter((log) => Boolean(log.problemId));

    if (typeof topic === "string" && topic.trim()) {
      const target = topic.trim().toLowerCase();
      blogs = blogs.filter(
        (b) => b.problemId.topic?.toLowerCase() === target
      );
    }

    if (typeof pattern === "string" && pattern.trim()) {
      const target = pattern.trim().toLowerCase();
      blogs = blogs.filter(
        (b) => b.problemId.pattern?.toLowerCase() === target
      );
    }

    if (typeof rating === "string" && rating.trim()) {
      const target = rating.trim().toLowerCase();
      blogs = blogs.filter((b) => b.rating?.toLowerCase() === target);
    }

    if (typeof search === "string" && search.trim()) {
      const q = search.trim().toLowerCase();
      blogs = blogs.filter((b) =>
        [
          b.problemId.title,
          b.whereStuck,
          b.patternSignal,
          b.ruleToRemember,
        ].some((field) => field && field.toLowerCase().includes(q))
      );
    }

    res.json({ count: blogs.length, blogs });
  } catch (err) {
    console.error("GET /api/blogs error:", err);
    res.status(500).json({ error: err.message });
  }
});

router.get("/:attemptId", async (req, res) => {
  try {
    const { attemptId } = req.params;
    if (typeof attemptId !== "string" || !mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: "Invalid attemptId." });
    }

    const attemptLog = await AttemptLog.findById(req.params.attemptId)
      .populate("problemId")
      .lean();

    if (!attemptLog) {
      return res.status(404).json({ error: "Blog attempt not found." });
    }

    const markdown = await readMistakeBlogMarkdown({
      problem: attemptLog.problemId,
      attemptLog,
    });

    res.json({
      attemptLog,
      problem: attemptLog.problemId,
      markdown,
    });
  } catch (err) {
    console.error("GET /api/blogs/:attemptId error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
