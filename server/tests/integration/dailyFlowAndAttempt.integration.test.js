import fs from "fs/promises";
import path from "path";
import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../app.js";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import {
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  setupTempBlogsDir,
  teardownTempBlogsDir,
} from "./testSetup.js";

describe("Stage 7B: Daily Queue & Attempt Lifecycle HTTP API", () => {
  let blogEnv;

  beforeAll(async () => {
    await connectTestDb();
    blogEnv = await setupTempBlogsDir();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTempBlogsDir(blogEnv);
    await disconnectTestDb();
  });

  it("walks full daily queue flow: GET /api/today -> mark learned -> POST /api/attempt -> disk .md -> Attempt 2 previousRules", async () => {
    const revPat = await Pattern.create({
      name: "Monotonic Stack",
      topic: "Stack & Queue",
      learned: false,
    });
    await Pattern.create({
      name: "Stack Basics",
      topic: "Stack & Queue",
      learned: false,
    });
    await Pattern.create({
      name: "Prefix Sum",
      topic: "Arrays & Strings",
      learned: true,
    });

    const overdueProb = await Problem.create({
      title: "Largest Rectangle in Histogram",
      url: "https://leetcode.com/problems/largest-rectangle-in-histogram",
      platform: "leetcode",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      gear: 2,
      track: "live",
      status: "learning",
      fsrs: {
        due: new Date(Date.now() - 86400000),
        stability: 1.5,
        difficulty: 5.0,
        reps: 1,
        lapses: 0,
        state: 2,
        last_review: new Date(Date.now() - 2 * 86400000),
      },
    });
    await Problem.create({
      title: "Valid Parentheses Live",
      url: "https://leetcode.com/problems/valid-parentheses",
      platform: "leetcode",
      topic: "Stack & Queue",
      pattern: "Stack Basics",
      gear: 1,
      track: "live",
      status: "new",
    });
    await Problem.create({
      title: "Subarray Sum Equals K",
      url: "https://leetcode.com/problems/subarray-sum-equals-k",
      platform: "leetcode",
      topic: "Arrays & Strings",
      pattern: "Prefix Sum",
      gear: 2,
      track: "backlog",
      status: "new",
    });
    await Problem.create({
      title: "Binary Tree Level Order",
      url: "https://leetcode.com/problems/binary-tree-level-order-traversal",
      platform: "leetcode",
      topic: "Trees",
      pattern: "BFS",
      gear: 2,
      track: "upcoming",
      status: "new",
    });

    // 1. Initial GET /api/today (Mon-Sat daily mode; verify only if not Sunday by querying today or verifying slots)
    const todayRes1 = await request(app).get("/api/today");
    expect(todayRes1.status).toBe(200);
    // Note: if current host clock happened to be Sunday this test wouldn't be daily, but today is Friday 2026-11-27
    expect(todayRes1.body.mode).toBe("daily");
    expect(todayRes1.body.completedCount).toBe(0);
    expect(todayRes1.body.slots).toHaveLength(3);
    expect(todayRes1.body.conceptsToLearnToday.map((c) => c.name)).toContain(
      "Monotonic Stack"
    );

    // 2. Mark Monotonic Stack learned via PATCH /api/patterns/:id
    const patchRes = await request(app)
      .patch(`/api/patterns/${revPat._id}`)
      .send({ learned: true });
    expect(patchRes.status).toBe(200);

    const todayRes2 = await request(app).get("/api/today");
    expect(
      todayRes2.body.conceptsToLearnToday.map((c) => c.name)
    ).not.toContain("Monotonic Stack");
    const slot0 = todayRes2.body.slots[0];
    expect(slot0.problem._id).toBe(overdueProb._id.toString());
    expect(slot0.patternLearned).toBe(true);

    // 3. Log Attempt 1 (Hard, with mistake notes + wrong guess)
    const att1Res = await request(app)
      .post("/api/attempt")
      .send({
        problemId: overdueProb._id.toString(),
        timeTakenMinutes: 45,
        rating: "Hard",
        guessedPattern: "Sliding Window",
        whereStuck: "Forgot sentinel 0 flush at end of histogram array.",
        patternSignal: "Need nearest smaller bar on left and right.",
        ruleToRemember: "Append trailing zero height to flush remaining stack.",
      });

    expect(att1Res.status).toBe(201);
    expect(att1Res.body.problem.status).toBe("learning");
    expect(att1Res.body.problem.fsrs.reps).toBe(2);
    expect(att1Res.body.previousRules).toEqual([]);
    expect(att1Res.body.attemptLog.patternGuessCorrect).toBe(false);
    expect(att1Res.body.attemptLog.markdownFilePath).toMatch(/^mistake-blogs\//);

    // Verify file exists in TEMP BLOGS_DIR
    const mdFilename = path.basename(att1Res.body.attemptLog.markdownFilePath);
    const mdDiskPath = path.join(blogEnv.tempDir, mdFilename);
    const diskMd = await fs.readFile(mdDiskPath, "utf-8");
    expect(diskMd).toContain("Append trailing zero height to flush remaining stack.");
    expect(diskMd).toContain("Forgot sentinel 0 flush");

    // 4. GET /api/today immediately reflects 1 completed slot + 2 distinct active slots
    const todayRes3 = await request(app).get("/api/today");
    expect(todayRes3.status).toBe(200);
    expect(todayRes3.body.completedCount).toBe(1);
    expect(todayRes3.body.slots).toHaveLength(3);
    expect(todayRes3.body.slots[0].completed).toBe(true);
    expect(todayRes3.body.slots[0].attemptToday.rating).toBe("Hard");

    const allSlotIds = todayRes3.body.slots.map((s) => s.problem._id);
    expect(new Set(allSlotIds).size).toBe(3);
    expect(todayRes3.body.slots.slice(1).every((s) => s.completed === false)).toBe(true);

    // 5. Log Attempt 2 on same problem -> returns previousRules and matches guessedPattern case-insensitively
    const att2Res = await request(app)
      .post("/api/attempt")
      .send({
        problemId: overdueProb._id.toString(),
        timeTakenMinutes: 16,
        rating: "Good",
        guessedPattern: "  MONOTONIC stack ",
        ruleToRemember: "Re-solved cleanly in 16 mins.",
      });

    expect(att2Res.status).toBe(201);
    expect(att2Res.body.attemptLog.patternGuessCorrect).toBe(true);
    expect(att2Res.body.previousRules).toEqual([
      "Append trailing zero height to flush remaining stack.",
    ]);
    expect(att2Res.body.attemptLog.markdownFilePath).toMatch(/-2\.md$/);
  });

  it("returns clean 400/404 validation responses on malformed POST /api/attempt payloads", async () => {
    const prob = await Problem.create({
      title: "Two Sum",
      url: "https://leetcode.com/problems/two-sum",
      platform: "leetcode",
      topic: "Arrays & Strings",
      pattern: "Hashing",
      gear: 1,
      track: "backlog",
      status: "new",
    });

    const badPayloads = [
      { problemId: prob._id.toString(), timeTakenMinutes: 10, rating: "SuperHard" },
      { problemId: prob._id.toString(), timeTakenMinutes: -5, rating: "Good" },
      { problemId: prob._id.toString(), timeTakenMinutes: "twenty", rating: "Good" },
      { problemId: "not-a-valid-objectid", timeTakenMinutes: 10, rating: "Good" },
      { timeTakenMinutes: 10, rating: "Good" },
      {
        problemId: prob._id.toString(),
        timeTakenMinutes: 10,
        rating: "Good",
        whereStuck: { invalidNestedObject: true },
      },
    ];

    for (const payload of badPayloads) {
      const res = await request(app).post("/api/attempt").send(payload);
      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    }

    const notFoundRes = await request(app)
      .post("/api/attempt")
      .send({
        problemId: new mongoose.Types.ObjectId().toString(),
        timeTakenMinutes: 15,
        rating: "Good",
      });
    expect(notFoundRes.status).toBe(404);
  });
});
