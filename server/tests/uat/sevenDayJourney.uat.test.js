import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import app from "../../app.js";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import AttemptLog from "../../models/AttemptLog.js";
import { getTodayPlan } from "../../services/queueService.js";
import { getBlogsDir } from "../../services/blogService.js";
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

// Explicit Mon–Sun local week (Mon Nov 23, 2026 -> Sun Nov 29, 2026)
const DAY1_MON = new Date(2026, 10, 23, 10, 0, 0);
const DAY2_TUE = new Date(2026, 10, 24, 10, 0, 0);
const DAY3_WED = new Date(2026, 10, 25, 10, 0, 0);
const DAY4_THU = new Date(2026, 10, 26, 10, 0, 0);
const DAY5_FRI = new Date(2026, 10, 27, 10, 0, 0);
const DAY6_SAT = new Date(2026, 10, 28, 10, 0, 0);
const DAY7_SUN = new Date(2026, 10, 29, 10, 0, 0);

const JAVA_STACK_TEMPLATE = `Deque<Integer> stack = new ArrayDeque<>();
for (int i = 0; i < n; i++) {
  while (!stack.isEmpty() && arr[stack.peek()] > arr[i]) {
    stack.pop();
  }
  stack.push(i);
}`;

describe("Stage 7E: End-to-End 7-Day Student Journey UAT (dsa_craft_test)", () => {
  let blogEnv;

  beforeAll(async () => {
    await connectTestDb();
    await Promise.all([
      Problem.syncIndexes(),
      Pattern.syncIndexes(),
      AttemptLog.syncIndexes(),
    ]);
    blogEnv = await setupTempBlogsDir();
  });

  beforeEach(async () => {
    await clearTestDb();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await teardownTempBlogsDir(blogEnv);
    await disconnectTestDb();
  });

  it("simulates an entire Monday-to-Sunday student week on real Java bookmarks with zero data loss", async () => {
    // Seed full real bookmarks_26_11_2026.html into isolated dsa_craft_test
    const seedResult = await seedBookmarksIntoDb(REAL_BOOKMARKS_PATH);
    expect(seedResult.problemsUpserted).toBeGreaterThan(500);
    expect(seedResult.patternsCreated).toBeGreaterThan(50);

    // ════════════════════════════════════════════════════════════════════════
    // DAY 1 (Monday) — Quick-Add Gear 1 Live Problem, Playbook Learn & Struggle
    // ════════════════════════════════════════════════════════════════════════
    vi.setSystemTime(DAY1_MON);

    const gear1Res = await request(app).post("/api/problems/gear1").send({
      title: "Next Smaller Element (Gear 1 Drill)",
      url: "https://leetcode.com/problems/next-smaller-element-uat",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack UAT",
      track: "live",
    });
    expect(gear1Res.status).toBe(201);
    const gear1ProblemId = gear1Res.body.problem._id;

    const day1PlanInitial = await getTodayPlan(DAY1_MON);
    expect(day1PlanInitial.mode).toBe("daily");
    expect(day1PlanInitial.completedCount).toBe(0);
    expect(day1PlanInitial.slots).toHaveLength(3);

    const day1Ids = day1PlanInitial.slots.map((s) => s.problem._id.toString());
    expect(new Set(day1Ids).size).toBe(3);

    const liveSlot = day1PlanInitial.slots.find((s) => s.slotType === "live");
    expect(liveSlot).toBeDefined();
    expect(liveSlot.problem._id.toString()).toBe(gear1ProblemId);
    expect(liveSlot.isBlindPattern).toBe(false);

    // Learn all unlearned patterns in Today's conceptsToLearnToday & save Java template
    expect(day1PlanInitial.conceptsToLearnToday.length).toBeGreaterThan(0);
    for (const concept of day1PlanInitial.conceptsToLearnToday) {
      const patchRes = await request(app)
        .patch(`/api/patterns/${concept._id}`)
        .send({
          learned: true,
          intuition: `Maintain invariant for ${concept.name}`,
          constraintSignals: "N <= 10^5; next smaller/greater or linear scan.",
          javaTemplate: JAVA_STACK_TEMPLATE,
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.pattern.learned).toBe(true);
    }

    const [slot1Mon, slot2Mon, slot3Mon] = day1PlanInitial.slots;
    // Also ensure Slot 1's pattern has a Java template saved so Sunday patternsTouched carries it
    const slot1PatternDoc = await Pattern.findOne({
      name: slot1Mon.problem.pattern,
    }).lean();
    if (slot1PatternDoc) {
      await request(app)
        .patch(`/api/patterns/${slot1PatternDoc._id}`)
        .send({
          learned: true,
          intuition: "Track monotonic candidates via index stack.",
          javaTemplate: JAVA_STACK_TEMPLATE,
        });
    }

    // Attempt Slot 1 (Gear 2) — Wrong blind pattern, 52 mins, Again + full mistake blog
    const monAttempt1 = await request(app).post("/api/attempt").send({
      problemId: slot1Mon.problem._id.toString(),
      timeTakenMinutes: 52,
      rating: "Again",
      guessedPattern: "Totally Wrong Pattern",
      whereStuck: "Stored element values instead of indices on the monotonic stack.",
      patternSignal: "Looking for nearest smaller element to the left/right.",
      ruleToRemember: "Check monotonic stack when looking for next smaller element",
    });
    expect(monAttempt1.status).toBe(201);
    expect(monAttempt1.body.problem.status).toBe("learning");
    expect(monAttempt1.body.attemptLog.patternGuessCorrect).toBe(false);
    expect(monAttempt1.body.attemptLog.markdownFilePath).toMatch(/^mistake-blogs\//);

    // Verify FSRS scheduled it back quickly (due <= end of Tuesday)
    const tuesdayEnd = new Date(DAY2_TUE);
    tuesdayEnd.setHours(23, 59, 59, 999);
    expect(new Date(monAttempt1.body.nextReviewDate).getTime()).toBeLessThanOrEqual(
      tuesdayEnd.getTime()
    );

    // Verify .md file written to isolated temp BLOGS_DIR
    const mdFilename = monAttempt1.body.attemptLog.markdownFilePath.replace(
      /^mistake-blogs[/\\]/,
      ""
    );
    const mdContent = await fs.readFile(path.join(getBlogsDir(), mdFilename), "utf-8");
    expect(mdContent).toContain("Check monotonic stack when looking for next smaller element");

    // Attempt Slot 2 (Hard, 38 mins, with mistake blog) & Slot 3 (Good, 20 mins, no notes)
    const monAttempt2 = await request(app).post("/api/attempt").send({
      problemId: slot2Mon.problem._id.toString(),
      timeTakenMinutes: 38,
      rating: "Hard",
      whereStuck: "Forgot stack empty guard before peek.",
      patternSignal: "Nearest smaller on stack pop.",
      ruleToRemember: "Always guard !stack.isEmpty() before calling stack.peek().",
    });
    expect(monAttempt2.status).toBe(201);

    const monAttempt3 = await request(app).post("/api/attempt").send({
      problemId: slot3Mon.problem._id.toString(),
      timeTakenMinutes: 20,
      rating: "Good",
      guessedPattern: slot3Mon.problem.pattern,
    });
    expect(monAttempt3.status).toBe(201);

    const day1PlanFinal = await getTodayPlan(DAY1_MON);
    expect(day1PlanFinal.completedCount).toBe(3);
    expect(day1PlanFinal.slots.every((s) => s.completed)).toBe(true);
    expect(day1PlanFinal.conceptsToLearnToday).toHaveLength(0);

    // ════════════════════════════════════════════════════════════════════════
    // DAY 2 (Tuesday) — Midnight Reset, Again Bounce-Back & Past Rule Recall
    // ════════════════════════════════════════════════════════════════════════
    vi.setSystemTime(DAY2_TUE);

    const day2PlanInitial = await getTodayPlan(DAY2_TUE);
    expect(day2PlanInitial.mode).toBe("daily");
    expect(day2PlanInitial.completedCount).toBe(0);
    expect(day2PlanInitial.slots).toHaveLength(3);

    // Acceptance check: Day 1's `Again` problem bounced back into Slot 1 (`revision`)
    const day2Slot1 = day2PlanInitial.slots[0];
    expect(day2Slot1.slotType).toBe("revision");
    expect(day2Slot1.isBlindPattern).toBe(true);
    expect(day2Slot1.problem._id.toString()).toBe(slot1Mon.problem._id.toString());

    // Learn any newly surfaced pattern for Day 2 slots
    for (const concept of day2PlanInitial.conceptsToLearnToday) {
      await request(app)
        .patch(`/api/patterns/${concept._id}`)
        .send({ learned: true });
    }

    // Re-attempt Slot 1 with CORRECT case-insensitive blind pattern + sharper rule -> verify previousRules
    const tueAttempt1 = await request(app).post("/api/attempt").send({
      problemId: day2Slot1.problem._id.toString(),
      timeTakenMinutes: 22,
      rating: "Good",
      guessedPattern: day2Slot1.problem.pattern.toLowerCase(),
      ruleToRemember: "Push indices only; compute span widths when popping smaller tops.",
    });
    expect(tueAttempt1.status).toBe(201);
    expect(tueAttempt1.body.attemptLog.patternGuessCorrect).toBe(true);
    expect(tueAttempt1.body.previousRules).toContain(
      "Check monotonic stack when looking for next smaller element"
    );

    // Complete Day 2's remaining 2 slots (Good & Easy)
    const day2Slot2 = day2PlanInitial.slots[1];
    const day2Slot3 = day2PlanInitial.slots[2];

    await request(app).post("/api/attempt").send({
      problemId: day2Slot2.problem._id.toString(),
      timeTakenMinutes: 24,
      rating: "Good",
      guessedPattern: day2Slot2.problem.pattern,
    });
    await request(app).post("/api/attempt").send({
      problemId: day2Slot3.problem._id.toString(),
      timeTakenMinutes: 14,
      rating: "Easy",
      guessedPattern: day2Slot3.problem.pattern,
    });

    const day2PlanFinal = await getTodayPlan(DAY2_TUE);
    expect(day2PlanFinal.completedCount).toBe(3);

    // ════════════════════════════════════════════════════════════════════════
    // DAYS 3–6 (Wednesday–Saturday) — Mastery Graduation & Consistency
    // ════════════════════════════════════════════════════════════════════════
    // Day 3 (Wednesday) — Re-attempt Day 1's Good problem (Slot 3) with Easy -> status 'mastered'
    vi.setSystemTime(DAY3_WED);
    const wedMasterAttempt = await request(app).post("/api/attempt").send({
      problemId: slot3Mon.problem._id.toString(),
      timeTakenMinutes: 11,
      rating: "Easy",
      guessedPattern: slot3Mon.problem.pattern,
    });
    expect(wedMasterAttempt.status).toBe(201);
    expect(wedMasterAttempt.body.problem.status).toBe("mastered");
    expect(wedMasterAttempt.body.problem.fsrs.reps).toBeGreaterThanOrEqual(2);
    expect(new Date(wedMasterAttempt.body.nextReviewDate).getTime()).toBeGreaterThan(
      DAY7_SUN.getTime()
    );

    const wedPlan = await getTodayPlan(DAY3_WED);
    for (const slot of wedPlan.slots.filter((s) => !s.completed)) {
      await request(app).post("/api/attempt").send({
        problemId: slot.problem._id.toString(),
        timeTakenMinutes: 19,
        rating: "Good",
        guessedPattern: slot.problem.pattern,
      });
    }

    // Day 4 (Thursday) — Complete daily queue cleanly
    vi.setSystemTime(DAY4_THU);
    const thuPlan = await getTodayPlan(DAY4_THU);
    expect(thuPlan.completedCount).toBe(0);
    for (const slot of thuPlan.slots) {
      await request(app).post("/api/attempt").send({
        problemId: slot.problem._id.toString(),
        timeTakenMinutes: 17,
        rating: "Good",
        guessedPattern: slot.problem.pattern,
      });
    }

    // Day 5 (Friday) — Include a Hard struggle with detailed mistake notes
    vi.setSystemTime(DAY5_FRI);
    const friPlan = await getTodayPlan(DAY5_FRI);
    const [friSlot1, friSlot2, friSlot3] = friPlan.slots;
    await request(app).post("/api/attempt").send({
      problemId: friSlot1.problem._id.toString(),
      timeTakenMinutes: 46,
      rating: "Hard",
      guessedPattern: "Greedy Backtracking",
      whereStuck: "Overcounted overlapping boundary cases during binary search mid check.",
      patternSignal: "Monotonic feasibility predicate over answer range.",
      ruleToRemember: "Double check inclusive hi/lo bounds in feasibility check.",
    });
    await request(app).post("/api/attempt").send({
      problemId: friSlot2.problem._id.toString(),
      timeTakenMinutes: 21,
      rating: "Good",
      guessedPattern: friSlot2.problem.pattern,
    });
    await request(app).post("/api/attempt").send({
      problemId: friSlot3.problem._id.toString(),
      timeTakenMinutes: 15,
      rating: "Easy",
      guessedPattern: friSlot3.problem.pattern,
    });

    // Day 6 (Saturday) — Complete Saturday queue + verify History & Blogs APIs
    vi.setSystemTime(DAY6_SAT);
    const satPlan = await getTodayPlan(DAY6_SAT);
    expect(satPlan.mode).toBe("daily");
    for (const slot of satPlan.slots) {
      await request(app).post("/api/attempt").send({
        problemId: slot.problem._id.toString(),
        timeTakenMinutes: 16,
        rating: "Good",
        guessedPattern: slot.problem.pattern,
      });
    }

    const historyRes = await request(app).get("/api/history");
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.stats.totalSolved).toBeGreaterThanOrEqual(6);
    expect(historyRes.body.stats.masteredCount).toBeGreaterThanOrEqual(1);
    expect(historyRes.body.stats.learningCount).toBeGreaterThanOrEqual(1);
    expect(historyRes.body.stats.patternsLearned).toBeGreaterThanOrEqual(1);

    const queue = historyRes.body.revisionQueue;
    for (let i = 1; i < queue.length; i++) {
      expect(new Date(queue[i - 1].fsrs.due).getTime()).toBeLessThanOrEqual(
        new Date(queue[i].fsrs.due).getTime()
      );
    }

    const blogsRes = await request(app).get("/api/blogs");
    expect(blogsRes.status).toBe(200);
    expect(blogsRes.body.count).toBeGreaterThanOrEqual(4);

    const blogSearchRes = await request(app).get("/api/blogs?search=monotonic");
    expect(blogSearchRes.status).toBe(200);
    expect(blogSearchRes.body.count).toBeGreaterThanOrEqual(2);

    // ════════════════════════════════════════════════════════════════════════
    // DAY 7 (Sunday) — Automatic Weekly Revision Mode & Consolidated Digest
    // ════════════════════════════════════════════════════════════════════════
    vi.setSystemTime(DAY7_SUN);

    const sundayPlan = await getTodayPlan(DAY7_SUN);
    expect(sundayPlan.mode).toBe("weekly_revision");

    // Also confirm GET /api/today (without ?sunday=true) locks out new problems automatically
    const sundayHttpRes = await request(app).get("/api/today");
    expect(sundayHttpRes.status).toBe(200);
    expect(sundayHttpRes.body.mode).toBe("weekly_revision");

    expect(sundayPlan.weeklyStats.attemptsCount).toBeGreaterThanOrEqual(6);
    expect(sundayPlan.weeklyStats.uniqueProblemsCount).toBeGreaterThanOrEqual(4);
    expect(sundayPlan.weeklyStats.blindAccuracy).toBeTypeOf("number");
    expect(sundayPlan.weeklyStats.blindAccuracy).toBeGreaterThanOrEqual(0);
    expect(sundayPlan.weeklyStats.blindAccuracy).toBeLessThanOrEqual(100);
    expect(sundayPlan.weeklyStats.lessonsLoggedCount).toBeGreaterThanOrEqual(3);

    // At least one touched pattern carries our saved Java playbook template
    const touchedWithJava = sundayPlan.patternsTouched.filter(
      (p) => p.javaTemplate && p.javaTemplate.includes("ArrayDeque")
    );
    expect(touchedWithJava.length).toBeGreaterThanOrEqual(1);

    // Blind pattern drill populated with answerPattern for Sunday recall
    expect(sundayPlan.blindPatternDrill.length).toBeGreaterThan(0);
    for (const card of sundayPlan.blindPatternDrill) {
      expect(card.answerPattern).toBeTypeOf("string");
      expect(card.answerPattern.length).toBeGreaterThan(0);
    }

    // Weakest problems surface the week's Hard/Again struggles cleanly
    expect(sundayPlan.weakestProblems.length).toBeGreaterThanOrEqual(2);
    expect(["Again", "Hard"]).toContain(sundayPlan.weakestProblems[0].rating);
  });
});
