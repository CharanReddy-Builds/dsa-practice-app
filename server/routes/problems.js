/**
 * routes/problems.js — POST /api/problems/gear1 and GET /api/problems/patterns-list
 *
 * Provides Gear 1 Quick-Add (Apna College DSA Sheet) and the sorted list
 * of all unique Pattern names for the Blind Pattern Guess dropdown.
 */

import { Router } from "express";
import Pattern from "../models/Pattern.js";
import Problem from "../models/Problem.js";
import { detectPlatform, normalizeUrl } from "../utils/helpers.js";

const router = Router();

const VALID_TRACKS = ["live", "backlog", "upcoming"];

router.post("/gear1", async (req, res) => {
  try {
    const { title, url, topic, pattern, track = "live" } = req.body ?? {};

    if (
      typeof title !== "string" ||
      !title.trim() ||
      typeof url !== "string" ||
      !url.trim() ||
      typeof topic !== "string" ||
      !topic.trim() ||
      typeof pattern !== "string" ||
      !pattern.trim()
    ) {
      return res.status(400).json({
        error: "Missing required fields: title, url, topic, pattern.",
      });
    }

    if (typeof track !== "string" || !VALID_TRACKS.includes(track)) {
      return res.status(400).json({
        error: `Invalid track. Must be one of: ${VALID_TRACKS.join(", ")}.`,
      });
    }

    const rawUrl = url.trim();
    if (/[\x00-\x1f\x7f]/.test(rawUrl)) {
      return res.status(400).json({ error: "Invalid problem URL." });
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        return res.status(400).json({ error: "URL must use http or https." });
      }
    } catch {
      return res.status(400).json({ error: "Invalid problem URL." });
    }

    const normalizedUrl = normalizeUrl(parsedUrl.toString());
    const trimmedTitle = title.trim();
    const trimmedTopic = topic.trim();
    const trimmedPattern = pattern.trim();

    // Check for duplicate URL cleanly before inserting.
    const existingProblem = await Problem.findOne({ url: normalizedUrl }).lean();
    if (existingProblem) {
      return res.status(409).json({
        error: "A problem with this URL already exists.",
        existingProblem,
      });
    }

    const platform = detectPlatform(parsedUrl.hostname);

    let patternDoc;
    try {
      patternDoc = await Pattern.findOneAndUpdate(
        { name: trimmedPattern },
        {
          $setOnInsert: {
            name: trimmedPattern,
            topic: trimmedTopic,
            learned: false,
          },
        },
        { upsert: true, new: true }
      ).lean();
    } catch (patErr) {
      if (patErr.code === 11000) {
        patternDoc = await Pattern.findOne({ name: trimmedPattern }).lean();
      } else {
        throw patErr;
      }
    }

    const problem = await Problem.create({
      title: trimmedTitle,
      url: normalizedUrl,
      platform,
      topic: trimmedTopic,
      pattern: trimmedPattern,
      gear: 1,
      track,
      status: "new",
    });

    res.status(201).json({
      problem: problem.toObject(),
      pattern: patternDoc,
    });
  } catch (err) {
    if (err.code === 11000) {
      const normalized =
        typeof req.body?.url === "string" ? normalizeUrl(req.body.url.trim()) : null;
      const existingProblem = normalized
        ? await Problem.findOne({ url: normalized }).lean()
        : null;
      return res.status(409).json({
        error: "A problem with this URL already exists.",
        ...(existingProblem ? { existingProblem } : {}),
      });
    }
    console.error("POST /api/problems/gear1 error:", err);
    res.status(500).json({ error: err.message });
  }
});

router.get("/patterns-list", async (_req, res) => {
  try {
    const docs = await Pattern.find().select("name -_id").lean();
    const patterns = [...new Set(docs.map((d) => d.name))].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );
    res.json({ patterns });
  } catch (err) {
    console.error("GET /api/problems/patterns-list error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
