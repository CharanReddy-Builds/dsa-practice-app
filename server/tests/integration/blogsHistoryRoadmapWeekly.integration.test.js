import fs from "fs/promises";
import path from "path";
import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../app.js";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import AttemptLog from "../../models/AttemptLog.js";
import { saveMistakeBlog } from "../../services/blogService.js";
import {
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  setupTempBlogsDir,
  teardownTempBlogsDir,
} from "./testSetup.js";

describe("Stage 7B: Blogs, History, Roadmap & Weekly HTTP APIs", () => {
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

  async function seedControlledDataset() {
    await Pattern.create([
      {
        name: "Monotonic Stack",
        topic: "Stack & Queue",
        learned: true,
        intuition: "Track candidates monotonically",
        theoryLinks: [{ title: "Stack Guide", url: "https://example.com/stack" }],
      },
      { name: "Sliding Window", topic: "Arrays & Strings", learned: false },
      { name: "Trees BFS", topic: "Trees", learned: false },
    ]);

    const now = new Date();
    const yesterday = new Date(now.getTime() - 86400000);
    const threeDaysFuture = new Date(now.getTime() + 3 * 86400000);

    const pOverdue = await Problem.create({
      title: "Daily Temperatures",
      url: "https://leetcode.com/problems/daily-temperatures",
      platform: "leetcode",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      gear: 2,
      track: "live",
      status: "learning",
      fsrs: { due: yesterday, reps: 1, lapses: 0, state: 2 },
    });

    const pFuture = await Problem.create({
      title: "Longest Substring Without Repeating Characters",
      url: "https://leetcode.com/problems/longest-substring-without-repeating-characters",
      platform: "leetcode",
      topic: "Arrays & Strings",
      pattern: "Sliding Window",
      gear: 2,
      track: "backlog",
      status: "mastered",
      fsrs: { due: threeDaysFuture, reps: 3, lapses: 0, state: 2 },
    });

    await Problem.create({
      title: "Invert Binary Tree",
      url: "https://leetcode.com/problems/invert-binary-tree",
      platform: "leetcode",
      topic: "Trees",
      pattern: "Trees BFS",
      gear: 2,
      track: "upcoming",
      status: "new",
    });

    const olderDate = new Date(now.getTime() - 2 * 3600000);
    const newerDate = new Date(now.getTime() - 1 * 3600000);

    const logWithNote1 = await AttemptLog.create({
      problemId: pOverdue._id,
      attemptedAt: olderDate,
      timeTakenMinutes: 40,
      rating: "Hard",
      guessedPattern: "DP",
      patternGuessCorrect: false,
      whereStuck: "Compared temperatures values instead of pushing indices.",
      patternSignal: "Next warmer day in future.",
      ruleToRemember: "Always push array index onto stack.",
    });
    const path1 = await saveMistakeBlog({ problem: pOverdue, attemptLog: logWithNote1 });
    logWithNote1.markdownFilePath = path1;
    await logWithNote1.save();

    const logWithNote2 = await AttemptLog.create({
      problemId: pFuture._id,
      attemptedAt: newerDate,
      timeTakenMinutes: 18,
      rating: "Easy",
      guessedPattern: "Sliding Window",
      patternGuessCorrect: true,
      whereStuck: "",
      patternSignal: "Shrinking left pointer on duplicate map hit.",
      ruleToRemember: "Move left = Math.max(left, lastSeen + 1).",
    });
    const path2 = await saveMistakeBlog({ problem: pFuture, attemptLog: logWithNote2 });
    logWithNote2.markdownFilePath = path2;
    await logWithNote2.save();

    // Attempt with NO reflection notes (must not appear in /api/blogs)
    await AttemptLog.create({
      problemId: pFuture._id,
      attemptedAt: now,
      timeTakenMinutes: 10,
      rating: "Good",
      whereStuck: "   ",
      patternSignal: "",
      ruleToRemember: "",
    });

    return { pOverdue, pFuture, logWithNote1, logWithNote2 };
  }

  it("GET /api/blogs filters accurately, sorts newest-first, and survives regex metacharacters in ?search=", async () => {
    const { logWithNote2 } = await seedControlledDataset();

    const allRes = await request(app).get("/api/blogs");
    expect(allRes.status).toBe(200);
    expect(allRes.body.count).toBe(2);
    expect(allRes.body.blogs[0]._id).toBe(logWithNote2._id.toString());

    const topicRes = await request(app).get("/api/blogs").query({ topic: "Stack & Queue" });
    expect(topicRes.status).toBe(200);
    expect(topicRes.body.count).toBe(1);
    expect(topicRes.body.blogs[0].problemId.title).toBe("Daily Temperatures");

    const patternRes = await request(app).get("/api/blogs").query({ pattern: "Sliding Window" });
    expect(patternRes.status).toBe(200);
    expect(patternRes.body.count).toBe(1);

    const ratingRes = await request(app).get("/api/blogs").query({ rating: "Hard" });
    expect(ratingRes.status).toBe(200);
    expect(ratingRes.body.count).toBe(1);

    const searchRes = await request(app).get("/api/blogs").query({ search: "Math.max" });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.count).toBe(1);

    // Regex metacharacter torture test — must NOT crash with 500
    const regexRes = await request(app).get("/api/blogs").query({ search: "C++ (test) [1.*" });
    expect(regexRes.status).toBe(200);
    expect(regexRes.body.count).toBe(0);
  });

  it("GET /api/blogs/:attemptId reads from disk, falls back gracefully if .md deleted, and returns 400/404 cleanly", async () => {
    const { logWithNote1 } = await seedControlledDataset();

    const okRes = await request(app).get(`/api/blogs/${logWithNote1._id}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.problem.title).toBe("Daily Temperatures");
    expect(okRes.body.markdown).toContain("Always push array index onto stack.");

    // Delete file from temp disk & verify fallback regeneration still returns 200
    const diskPath = path.join(blogEnv.tempDir, path.basename(logWithNote1.markdownFilePath));
    await fs.unlink(diskPath);

    const fallbackRes = await request(app).get(`/api/blogs/${logWithNote1._id}`);
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body.markdown).toContain("# Daily Temperatures");
    expect(fallbackRes.body.markdown).toContain("Always push array index onto stack.");

    const badId = await request(app).get("/api/blogs/invalid-id");
    expect(badId.status).toBe(400);

    const notFound = await request(app).get(`/api/blogs/${new mongoose.Types.ObjectId()}`);
    expect(notFound.status).toBe(404);
  });

  it("GET /api/roadmap aggregates topics, tracks, learned patterns, and problem counts accurately", async () => {
    await seedControlledDataset();

    const res = await request(app).get("/api/roadmap");
    expect(res.status).toBe(200);
    expect(res.body.roadmap).toHaveLength(3);

    const stackTopic = res.body.roadmap.find((t) => t.topic === "Stack & Queue");
    expect(stackTopic.track).toBe("live");
    expect(stackTopic.learnedPatterns).toBe(1);
    expect(stackTopic.totalPatterns).toBe(1);
    expect(stackTopic.completedProblems).toBe(1);
    expect(stackTopic.totalProblems).toBe(1);
    expect(stackTopic.patterns[0].intuition).toBe("Track candidates monotonically");
    expect(stackTopic.patterns[0].totalProblems).toBe(1);
    expect(stackTopic.patterns[0].problems).toHaveLength(1);
    expect(stackTopic.patterns[0].problems[0].title).toBe("Daily Temperatures");
    expect(stackTopic.patterns[0].problems[0].status).toBe("learning");

    // Verify solving a new problem directly from Roadmap updates History, Blogs & Roadmap without consuming Today Queue 3/3 slots
    const treeTopic = res.body.roadmap.find((t) => t.topic === "Trees");
    const treeProblem = treeTopic.patterns[0].problems[0];
    expect(treeProblem.status).toBe("new");

    const beforeToday = await request(app).get("/api/today");
    expect(beforeToday.status).toBe(200);

    const roadmapSolve = await request(app).post("/api/attempt").send({
      problemId: treeProblem._id,
      timeTakenMinutes: 25,
      rating: "Hard",
      source: "roadmap",
      whereStuck: "Missed level size snapshot before inner BFS loop.",
      ruleToRemember: "Capture int size = queue.size() before polling level nodes.",
    });
    expect(roadmapSolve.status).toBe(201);
    expect(roadmapSolve.body.attemptLog.source).toBe("roadmap");

    const roadmapAfter = await request(app).get("/api/roadmap");
    const updatedTreeTopic = roadmapAfter.body.roadmap.find((t) => t.topic === "Trees");
    expect(updatedTreeTopic.completedProblems).toBe(1);
    expect(updatedTreeTopic.patterns[0].problems[0].status).toBe("learning");

    const historyAfter = await request(app).get("/api/history");
    expect(
      historyAfter.body.revisionQueue.some((p) => p._id === treeProblem._id)
    ).toBe(true);

    const blogsAfter = await request(app).get("/api/blogs");
    expect(
      blogsAfter.body.blogs.some((b) => b.problemId._id === treeProblem._id)
    ).toBe(true);

    const afterToday = await request(app).get("/api/today");
    if (beforeToday.body.mode === "daily") {
      expect(afterToday.body.completedCount).toBe(beforeToday.body.completedCount);
    }
  });

  it("GET /api/history computes KPI stats and sorts revisionQueue by fsrs.due ascending", async () => {
    await seedControlledDataset();

    const res = await request(app).get("/api/history");
    expect(res.status).toBe(200);
    expect(res.body.stats).toEqual({
      totalSolved: 2,
      dueNow: 1,
      learningCount: 1,
      reviewCount: 0,
      masteredCount: 1,
      patternsLearned: 1,
      totalPatterns: 3,
    });
    expect(res.body.revisionQueue.map((p) => p.title)).toEqual([
      "Daily Temperatures",
      "Longest Substring Without Repeating Characters",
    ]);
    expect(res.body.attemptHistory).toHaveLength(3);
  });

  it("GET /api/today?sunday=true and /api/weekly endpoints persist drill, history & rule toggles", async () => {
    const { pOverdue, pFuture, logWithNote1 } = await seedControlledDataset();

    const sunRes = await request(app).get("/api/today").query({ sunday: "true" });
    expect(sunRes.status).toBe(200);
    expect(sunRes.body.mode).toBe("weekly_revision");
    expect(sunRes.body.weeklyStats.attemptsCount).toBe(3);
    expect(sunRes.body.weeklyStats.uniqueProblemsCount).toBe(2);
    expect(sunRes.body.weeklyStats.lessonsLoggedCount).toBe(2);
    expect(sunRes.body.weeklyStats.blindAccuracy).toBe(50);
    expect(sunRes.body.weakestProblems[0].title).toBe("Daily Temperatures");

    // Persist a drill guess & reviewed rule toggle
    const drillSave = await request(app)
      .put("/api/weekly/drill")
      .send({ problemId: pOverdue._id.toString(), guessedPattern: "monotonic stack" });
    expect(drillSave.status).toBe(200);
    expect(drillSave.body.drillGuess.correct).toBe(true);
    expect(drillSave.body.roundCompleted).toBe(false);

    // Complete second card to auto-archive Round #1 into DrillRound history
    const drillSave2 = await request(app)
      .put("/api/weekly/drill")
      .send({ problemId: pFuture._id.toString(), guessedPattern: "DP" });
    expect(drillSave2.status).toBe(200);
    expect(drillSave2.body.roundCompleted).toBe(true);
    expect(drillSave2.body.drillHistory).toHaveLength(1);
    expect(drillSave2.body.drillHistory[0].correctCount).toBe(1);
    expect(drillSave2.body.drillHistory[0].totalCards).toBe(2);

    const ruleToggle = await request(app).put(`/api/weekly/rules/${logWithNote1._id}/toggle`);
    expect(ruleToggle.status).toBe(200);
    expect(ruleToggle.body.reviewed).toBe(true);

    const sunAfter = await request(app).get("/api/today").query({ sunday: "true" });
    expect(sunAfter.body.weeklySession.drillGuesses[pOverdue._id.toString()].correct).toBe(true);
    expect(sunAfter.body.weeklySession.reviewedRuleIds).toContain(logWithNote1._id.toString());
    expect(sunAfter.body.drillHistory).toHaveLength(1);

    // Rotate to a new drill round and confirm history + reviewed rules survive while guesses clear
    const nextRoundRes = await request(app).post("/api/weekly/drill/new-round");
    expect(nextRoundRes.status).toBe(200);
    expect(nextRoundRes.body.drillHistory).toHaveLength(1);
    expect(nextRoundRes.body.weeklySession.drillGuesses).toEqual({});
    expect(nextRoundRes.body.weeklySession.reviewedRuleIds).toContain(logWithNote1._id.toString());
    expect(nextRoundRes.body.blindPatternDrill[0].title).toBe(
      "Longest Substring Without Repeating Characters"
    ); // missed card prioritized!

    // Malformed IDs return 400 cleanly
    expect((await request(app).put("/api/weekly/drill").send({ problemId: "bad", guessedPattern: "x" })).status).toBe(400);
    expect((await request(app).put("/api/weekly/rules/bad-id/toggle")).status).toBe(400);

    await request(app).delete("/api/weekly/drill");
    await request(app).delete("/api/weekly/session");
  });
});
