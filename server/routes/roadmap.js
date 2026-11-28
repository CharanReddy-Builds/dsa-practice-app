/**
 * routes/roadmap.js — GET /api/roadmap
 *
 * Aggregates all Patterns and Problems grouped by topic and track,
 * returning progress stats and full pattern playbook details per topic.
 */

import { Router } from "express";
import Pattern from "../models/Pattern.js";
import Problem from "../models/Problem.js";
import { dedupeTheoryLinks } from "../services/queueService.js";

const router = Router();

const TRACK_ORDER = { live: 0, backlog: 1, upcoming: 2 };

function createTopicEntry(topic, track = null) {
  return {
    topic,
    track,
    totalPatterns: 0,
    learnedPatterns: 0,
    totalProblems: 0,
    completedProblems: 0,
    patterns: [],
  };
}

router.get("/", async (_req, res) => {
  try {
    const [patterns, problems] = await Promise.all([
      Pattern.find().lean(),
      Problem.find()
        .select("_id title url platform topic pattern gear track status fsrs")
        .sort({ gear: 1, _id: 1 })
        .lean(),
    ]);

    const topicMap = new Map();
    const patternStats = new Map();
    const problemsByPattern = new Map();

    for (const prob of problems) {
      if (!patternStats.has(prob.pattern)) {
        patternStats.set(prob.pattern, {
          totalProblems: 0,
          completedProblems: 0,
        });
      }
      const pStat = patternStats.get(prob.pattern);
      pStat.totalProblems++;
      if (prob.status !== "new") pStat.completedProblems++;

      if (!problemsByPattern.has(prob.pattern)) {
        problemsByPattern.set(prob.pattern, []);
      }
      problemsByPattern.get(prob.pattern).push({
        _id: prob._id,
        title: prob.title,
        url: prob.url,
        platform: prob.platform,
        topic: prob.topic,
        pattern: prob.pattern,
        gear: prob.gear,
        track: prob.track,
        status: prob.status,
        fsrs: prob.fsrs ?? { due: null, reps: 0, lapses: 0, state: 0 },
      });
    }

    for (const pat of patterns) {
      if (!topicMap.has(pat.topic)) {
        topicMap.set(pat.topic, createTopicEntry(pat.topic));
      }
      const entry = topicMap.get(pat.topic);
      const pStat = patternStats.get(pat.name) ?? {
        totalProblems: 0,
        completedProblems: 0,
      };

      entry.totalPatterns++;
      if (pat.learned) entry.learnedPatterns++;
      entry.patterns.push({
        _id: pat._id,
        name: pat.name,
        topic: pat.topic,
        learned: pat.learned,
        intuition: pat.intuition ?? "",
        constraintSignals: pat.constraintSignals ?? "",
        javaTemplate: pat.javaTemplate ?? "",
        theoryLinks: dedupeTheoryLinks(pat.theoryLinks),
        totalProblems: pStat.totalProblems,
        completedProblems: pStat.completedProblems,
        problems: problemsByPattern.get(pat.name) ?? [],
      });
    }

    for (const prob of problems) {
      if (!topicMap.has(prob.topic)) {
        topicMap.set(prob.topic, createTopicEntry(prob.topic, prob.track));
      }
      const entry = topicMap.get(prob.topic);
      entry.totalProblems++;
      if (prob.status !== "new") entry.completedProblems++;

      // Prefer higher-priority track deterministically (live < backlog < upcoming)
      // so topics with mixed tracks (e.g. Stack & Queue) stay in their primary track.
      if (
        !entry.track ||
        (TRACK_ORDER[prob.track] ?? 3) < (TRACK_ORDER[entry.track] ?? 3)
      ) {
        entry.track = prob.track;
      }
    }

    const roadmap = [...topicMap.values()].sort(
      (a, b) =>
        (TRACK_ORDER[a.track] ?? 3) - (TRACK_ORDER[b.track] ?? 3) ||
        a.topic.localeCompare(b.topic)
    );

    res.json({ roadmap });
  } catch (err) {
    console.error("GET /api/roadmap error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
