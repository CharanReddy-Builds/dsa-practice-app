import path from "path";
import { fileURLToPath } from "url";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../app.js";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import AttemptLog from "../../models/AttemptLog.js";
import WeeklySession from "../../models/WeeklySession.js";
import { getTodayPlan } from "../../services/queueService.js";
import { seedBookmarksIntoDb } from "../../scripts/seedBookmarks.js";
import {
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  setupTempBlogsDir,
  teardownTempBlogsDir,
} from "../integration/testSetup.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REAL_BOOKMARKS_PATH = path.resolve(
  __dirname,
  "..",
  "..",
  "data",
  "bookmarks_26_11_2026.html"
);

describe("Stage 7D: Concurrency Races, Time Boundaries & Full-Scale Load Benchmark", () => {
  let blogEnv;

  beforeAll(async () => {
    await connectTestDb();
    await Promise.all([
      Problem.syncIndexes(),
      Pattern.syncIndexes(),
      AttemptLog.syncIndexes(),
      WeeklySession.syncIndexes(),
    ]);
    blogEnv = await setupTempBlogsDir();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTempBlogsDir(blogEnv);
    await disconnectTestDb();
  });

  it("handles 5 simultaneous duplicate POST /api/problems/gear1 calls cleanly (1 x 201, 4 x 409)", async () => {
    const payload = {
      title: "Trapping Rain Water",
      url: "https://leetcode.com/problems/trapping-rain-water/",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      track: "live",
    };

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app).post("/api/problems/gear1").send(payload)
      )
    );

    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(
      await Problem.countDocuments({
        url: "https://leetcode.com/problems/trapping-rain-water",
      })
    ).toBe(1);
    expect(
      await Pattern.countDocuments({ name: "Monotonic Stack" })
    ).toBe(1);
  });

  it("handles concurrent double-submit POST /api/attempt without 500 or file collision, keeping completedCount deduplicated", async () => {
    const prob = await Problem.create({
      title: "Concurrent Double Submit",
      url: "https://leetcode.com/problems/concurrent-double-submit",
      platform: "leetcode",
      topic: "Arrays & Strings",
      pattern: "Sliding Window",
      gear: 2,
      track: "live",
      status: "new",
    });
    await Pattern.create({
      name: "Sliding Window",
      topic: "Arrays & Strings",
      learned: true,
    });

    const payload = {
      problemId: prob._id.toString(),
      timeTakenMinutes: 28,
      rating: "Hard",
      guessedPattern: "Sliding Window",
      whereStuck: "Boundary off-by-one during shrink step.",
      ruleToRemember: "Shrink while condition is violated.",
      fromWeekly: true,
      initialRating: "Again",
      initialTimeMinutes: 40,
    };

    const [res1, res2] = await Promise.all([
      request(app).post("/api/attempt").send(payload),
      request(app).post("/api/attempt").send(payload),
    ]);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(res1.body.attemptLog.markdownFilePath).toMatch(/^mistake-blogs\//);
    expect(res2.body.attemptLog.markdownFilePath).toMatch(/^mistake-blogs\//);
    expect(res1.body.attemptLog.markdownFilePath).not.toBe(
      res2.body.attemptLog.markdownFilePath
    );

    // Ensure WeeklySession weakestTargets was not duplicated under concurrent upsert
    const session = await WeeklySession.findOne({}).lean();
    expect(session.weakestTargets).toHaveLength(1);

    const todayRes = await request(app).get("/api/today");
    expect(todayRes.status).toBe(200);
    if (todayRes.body.mode === "daily") {
      expect(todayRes.body.completedCount).toBe(1);
    }
  });

  it("enforces exact midnight & Saturday -> Sunday -> Monday boundary transitions", async () => {
    const prob = await Problem.create({
      title: "Midnight Boundary",
      url: "https://leetcode.com/problems/midnight-boundary",
      platform: "leetcode",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      gear: 2,
      track: "live",
      status: "learning",
    });

    // Attempt logged at 23:59:59.999 local on Thursday 2026-11-26
    const yesterdayLastMs = new Date(2026, 10, 26, 23, 59, 59, 999);
    await AttemptLog.create({
      problemId: prob._id,
      attemptedAt: yesterdayLastMs,
      timeTakenMinutes: 15,
      rating: "Good",
    });

    // Friday 2026-11-27 00:00:00.001 local -> yesterday's attempt NOT counted today
    const fridayFirstMs = new Date(2026, 10, 27, 0, 0, 0, 1);
    const fridayPlan = await getTodayPlan(fridayFirstMs);
    expect(fridayPlan.mode).toBe("daily");
    expect(fridayPlan.completedCount).toBe(0);

    // Saturday 2026-11-28 23:59:59.999 -> still daily
    const saturdayLastSec = new Date(2026, 10, 28, 23, 59, 59, 999);
    const saturdayPlan = await getTodayPlan(saturdayLastSec);
    expect(saturdayPlan.mode).toBe("daily");

    // Sunday 2026-11-29 00:00:01.000 -> switches to weekly_revision
    const sundayFirstSec = new Date(2026, 10, 29, 0, 0, 1, 0);
    const sundayPlan = await getTodayPlan(sundayFirstSec);
    expect(sundayPlan.mode).toBe("weekly_revision");

    // Monday 2026-11-30 00:00:01.000 -> switches back to daily
    const mondayFirstSec = new Date(2026, 10, 30, 0, 0, 1, 0);
    const mondayPlan = await getTodayPlan(mondayFirstSec);
    expect(mondayPlan.mode).toBe("daily");
  });

  it("benchmarks full bookmarks dataset + 50 AttemptLogs under < 500ms across all 5 heavy endpoints", async () => {
    const seedStats = await seedBookmarksIntoDb(REAL_BOOKMARKS_PATH);
    expect(seedStats.problemsUpserted).toBeGreaterThan(500);

    const sampleProblems = await Problem.find().limit(25).lean();
    expect(sampleProblems.length).toBe(25);

    const now = Date.now();
    const attemptDocs = [];
    const problemUpdates = [];
    const ratings = ["Again", "Hard", "Good", "Easy"];

    for (let i = 0; i < 50; i++) {
      const prob = sampleProblems[i % sampleProblems.length];
      const rating = ratings[i % ratings.length];
      const at = new Date(now - i * 2 * 3600000);
      attemptDocs.push({
        problemId: prob._id,
        attemptedAt: at,
        timeTakenMinutes: 15 + (i % 35),
        rating,
        guessedPattern: prob.pattern,
        patternGuessCorrect: i % 3 !== 0,
        whereStuck: i % 2 === 0 ? `Stack overflow check ${i}` : "",
        patternSignal: `Monotonic stack invariant signal ${i}`,
        ruleToRemember: `Always track stack indices (${i})`,
      });

      if (i < 25) {
        problemUpdates.push({
          updateOne: {
            filter: { _id: prob._id },
            update: {
              $set: {
                status: i % 3 === 0 ? "learning" : "review",
                fsrs: {
                  due: new Date(now + (i % 5 === 0 ? -86400000 : 2 * 86400000)),
                  stability: 2.5,
                  difficulty: 5.0,
                  reps: 2,
                  lapses: i % 4 === 0 ? 1 : 0,
                  state: 2,
                  last_review: at,
                },
              },
            },
          },
        });
      }
    }

    await Promise.all([
      AttemptLog.insertMany(attemptDocs),
      Problem.bulkWrite(problemUpdates),
    ]);

    const endpoints = [
      "/api/today",
      "/api/roadmap",
      "/api/history",
      "/api/blogs?search=stack",
      "/api/today?sunday=true",
    ];

    const timings = {};
    for (const ep of endpoints) {
      const start = performance.now();
      const res = await request(app).get(ep);
      const elapsedMs = Math.round((performance.now() - start) * 100) / 100;
      timings[ep] = elapsedMs;

      expect(res.status, `${ep} must return 200`).toBe(200);
      expect(elapsedMs, `${ep} latency ${elapsedMs}ms exceeded 500ms`).toBeLessThan(
        500
      );
    }

    console.log("STAGE_7D_LATENCY_MS:", JSON.stringify(timings));
  });
});
