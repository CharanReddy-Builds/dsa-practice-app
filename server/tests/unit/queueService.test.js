import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import AttemptLog from "../../models/AttemptLog.js";
import DailyPlan from "../../models/DailyPlan.js";
import WeeklySession from "../../models/WeeklySession.js";
import DrillRound from "../../models/DrillRound.js";
import {
  dedupeTheoryLinks,
  endOfDay,
  getTodayPlan,
  getWeekKey,
  getWeeklyRevisionData,
  rotateBlindDrillRound,
} from "../../services/queueService.js";

const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/dsa_craft_test";
const FRIDAY_NOON = new Date("2026-11-27T12:00:00");
const SUNDAY_NOON = new Date("2026-11-29T12:00:00");

async function createPattern(overrides = {}) {
  return Pattern.create({
    name: overrides.name ?? `Pat-${Math.random().toString(36).slice(2, 8)}`,
    topic: overrides.topic ?? "Stack & Queue",
    learned: overrides.learned ?? false,
    theoryLinks: overrides.theoryLinks ?? [],
    ...overrides,
  });
}

async function createProblem(overrides = {}) {
  const uid = Math.random().toString(36).slice(2, 8);
  return Problem.create({
    title: overrides.title ?? `Problem ${uid}`,
    url: overrides.url ?? `https://leetcode.com/problems/prob-${uid}`,
    platform: overrides.platform ?? "leetcode",
    topic: overrides.topic ?? "Stack & Queue",
    pattern: overrides.pattern ?? "Monotonic Stack",
    gear: overrides.gear ?? 2,
    track: overrides.track ?? "live",
    status: overrides.status ?? "new",
    fsrs: overrides.fsrs ?? {
      due: null,
      stability: 0,
      difficulty: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      last_review: null,
    },
  });
}

describe("queueService (isolated dsa_craft_test DB)", () => {
  beforeAll(async () => {
    expect(TEST_MONGO_URI.endsWith("/dsa_craft_test")).toBe(true);
    await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 2000 });
  });

  beforeEach(async () => {
    if (mongoose.connection.readyState !== 1) return;
    await Promise.all([
      Pattern.deleteMany({}),
      Problem.deleteMany({}),
      AttemptLog.deleteMany({}),
      DailyPlan.deleteMany({}),
      WeeklySession.deleteMany({}),
      DrillRound.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await Promise.all([
        Pattern.deleteMany({}),
        Problem.deleteMany({}),
        AttemptLog.deleteMany({}),
        DailyPlan.deleteMany({}),
        WeeklySession.deleteMany({}),
        DrillRound.deleteMany({}),
      ]);
      await mongoose.disconnect();
    }
  });

  it("returns empty daily queue cleanly when DB is empty", async () => {
    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.mode).toBe("daily");
    expect(plan.dailyTarget).toBe(3);
    expect(plan.completedCount).toBe(0);
    expect(plan.slots).toEqual([]);
    expect(plan.conceptsToLearnToday).toEqual([]);
  });

  it("picks 3 distinct problems prioritizing overdue revision and gear 1 over gear 2", async () => {
    await createPattern({ name: "Overdue Pat", topic: "Arrays & Strings", learned: true });
    await createPattern({ name: "Live Pat", topic: "Stack & Queue", learned: false });
    await createPattern({ name: "Backlog Pat", topic: "Arrays & Strings", learned: true });

    const overdueOlder = await createProblem({
      title: "Overdue Most",
      topic: "Arrays & Strings",
      pattern: "Overdue Pat",
      track: "backlog",
      gear: 2,
      status: "learning",
      fsrs: { due: new Date("2026-11-25T10:00:00"), reps: 1, lapses: 0, state: 2 },
    });
    await createProblem({
      title: "Overdue Newer",
      topic: "Arrays & Strings",
      pattern: "Overdue Pat",
      track: "backlog",
      gear: 2,
      status: "learning",
      fsrs: { due: new Date("2026-11-26T10:00:00"), reps: 1, lapses: 0, state: 2 },
    });

    await createProblem({
      title: "Live Gear 2",
      topic: "Stack & Queue",
      pattern: "Live Pat",
      track: "live",
      gear: 2,
      status: "new",
    });
    const liveG1 = await createProblem({
      title: "Live Gear 1",
      topic: "Stack & Queue",
      pattern: "Live Pat",
      track: "live",
      gear: 1,
      status: "new",
    });

    await createProblem({
      title: "Backlog Gear 2",
      topic: "Arrays & Strings",
      pattern: "Backlog Pat",
      track: "backlog",
      gear: 2,
      status: "new",
    });
    const backlogG1 = await createProblem({
      title: "Backlog Gear 1",
      topic: "Arrays & Strings",
      pattern: "Backlog Pat",
      track: "backlog",
      gear: 1,
      status: "new",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.completedCount).toBe(0);
    expect(plan.slots).toHaveLength(3);

    const ids = plan.slots.map((s) => s.problem._id.toString());
    expect(new Set(ids).size).toBe(3);

    expect(plan.slots[0].slotType).toBe("revision");
    expect(plan.slots[0].problem._id.toString()).toBe(overdueOlder._id.toString());
    expect(plan.slots[0].isBlindPattern).toBe(true);

    expect(plan.slots[1].slotType).toBe("live");
    expect(plan.slots[1].problem._id.toString()).toBe(liveG1._id.toString());
    expect(plan.slots[1].isBlindPattern).toBe(false);

    expect(plan.slots[2].slotType).toBe("backlog");
    expect(plan.slots[2].problem._id.toString()).toBe(backlogG1._id.toString());
    expect(plan.slots[2].isBlindPattern).toBe(false);
  });

  it("handles Slot 1 fallback to learned Gear 2 when nothing is due yet", async () => {
    await createPattern({ name: "Learned Pat", topic: "Trees", learned: true });
    const learnedGear2 = await createProblem({
      title: "Learned Gear 2",
      topic: "Trees",
      pattern: "Learned Pat",
      track: "upcoming",
      gear: 2,
      status: "new",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.slots).toHaveLength(1);
    expect(plan.slots[0].slotType).toBe("revision");
    expect(plan.slots[0].problem._id.toString()).toBe(learnedGear2._id.toString());
  });

  it("returns 1 completed + 2 active slots without repeating completed problem", async () => {
    await createPattern({ name: "P1", topic: "Stack & Queue", learned: true });
    const pDone = await createProblem({
      title: "Done Today",
      topic: "Stack & Queue",
      pattern: "P1",
      track: "live",
      gear: 2,
      status: "review",
      fsrs: { due: new Date("2026-11-30T10:00:00"), reps: 1, state: 2 },
    });
    const pActive1 = await createProblem({
      title: "Live Active",
      topic: "Stack & Queue",
      pattern: "P1",
      track: "live",
      gear: 1,
      status: "new",
    });
    const pActive2 = await createProblem({
      title: "Learned Rev Candidate",
      topic: "Arrays & Strings",
      pattern: "P1",
      track: "backlog",
      gear: 2,
      status: "new",
    });

    await AttemptLog.create({
      problemId: pDone._id,
      attemptedAt: new Date("2026-11-27T09:00:00"),
      timeTakenMinutes: 18,
      rating: "Good",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.completedCount).toBe(1);
    expect(plan.slots).toHaveLength(3);
    expect(plan.slots[0].completed).toBe(true);
    expect(plan.slots[0].slotType).toBe("completed");
    expect(plan.slots[0].problem._id.toString()).toBe(pDone._id.toString());
    expect(plan.slots[0].attemptToday.rating).toBe("Good");

    const activeIds = plan.slots.slice(1).map((s) => s.problem._id.toString());
    expect(activeIds).not.toContain(pDone._id.toString());
    expect(activeIds).toContain(pActive1._id.toString());
    expect(activeIds).toContain(pActive2._id.toString());
  });

  it("returns 3 completed slots and empty conceptsToLearnToday when 3 are logged today", async () => {
    await createPattern({ name: "Unlearned Pat", topic: "Stack & Queue", learned: false });
    const probs = await Promise.all([
      createProblem({ pattern: "Unlearned Pat", status: "review" }),
      createProblem({ pattern: "Unlearned Pat", status: "review" }),
      createProblem({ pattern: "Unlearned Pat", status: "review" }),
      createProblem({ pattern: "Unlearned Pat", status: "new" }),
    ]);

    for (let i = 0; i < 3; i++) {
      await AttemptLog.create({
        problemId: probs[i]._id,
        attemptedAt: new Date(`2026-11-27T08:0${i}:00`),
        timeTakenMinutes: 15,
        rating: "Good",
      });
    }

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.completedCount).toBe(3);
    expect(plan.slots).toHaveLength(3);
    expect(plan.slots.every((s) => s.completed === true)).toBe(true);
    expect(plan.conceptsToLearnToday).toEqual([]);
  });

  it("supports over-achiever (>3 completed today) without crashing or adding active slots", async () => {
    await createPattern({ name: "P", learned: false });
    const probs = await Promise.all([
      createProblem({ pattern: "P", status: "review" }),
      createProblem({ pattern: "P", status: "review" }),
      createProblem({ pattern: "P", status: "review" }),
      createProblem({ pattern: "P", status: "review" }),
      createProblem({ pattern: "P", status: "new" }),
    ]);

    for (let i = 0; i < 4; i++) {
      await AttemptLog.create({
        problemId: probs[i]._id,
        attemptedAt: new Date(`2026-11-27T08:0${i}:00`),
        timeTakenMinutes: 12,
        rating: "Easy",
      });
    }

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.completedCount).toBe(4);
    expect(plan.slots).toHaveLength(4);
    expect(plan.slots.every((s) => s.completed)).toBe(true);
    expect(plan.conceptsToLearnToday).toEqual([]);
  });

  it("deduplicates same problem attempted twice today, keeping the latest attempt", async () => {
    const prob = await createProblem({ status: "review" });

    await AttemptLog.create({
      problemId: prob._id,
      attemptedAt: new Date("2026-11-27T08:00:00"),
      timeTakenMinutes: 35,
      rating: "Again",
    });
    await AttemptLog.create({
      problemId: prob._id,
      attemptedAt: new Date("2026-11-27T11:00:00"),
      timeTakenMinutes: 14,
      rating: "Good",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.completedCount).toBe(1);
    expect(plan.slots).toHaveLength(1);
    expect(plan.slots[0].attemptToday.rating).toBe("Good");
    expect(plan.slots[0].attemptToday.timeTakenMinutes).toBe(14);
  });

  it("filters out orphaned AttemptLogs whose referenced Problem no longer exists", async () => {
    const orphanId = new mongoose.Types.ObjectId();
    await AttemptLog.create({
      problemId: orphanId,
      attemptedAt: new Date("2026-11-27T09:00:00"),
      timeTakenMinutes: 20,
      rating: "Hard",
      ruleToRemember: "Should be skipped cleanly",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.completedCount).toBe(0);
    expect(plan.slots).toEqual([]);

    const weekly = await getTodayPlan(FRIDAY_NOON, true);
    expect(weekly.mode).toBe("weekly_revision");
    expect(weekly.weeklyStats.attemptsCount).toBe(0);
    expect(weekly.weeklyStats.uniqueProblemsCount).toBe(0);
    expect(weekly.recentLogs).toEqual([]);
    expect(weekly.blindPatternDrill).toEqual([]);
    expect(weekly.weakestProblems).toEqual([]);
  });

  it("enters weekly_revision on actual Sunday AND forceSunday=true with accurate stats and weakest 2", async () => {
    await createPattern({ name: "Monotonic Stack", topic: "Stack & Queue", learned: true });
    await createPattern({ name: "Two Pointers", topic: "Two Pointer Technique", learned: false });

    const pAgain = await createProblem({
      title: "Weakest Again",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      status: "learning",
    });
    const pHard = await createProblem({
      title: "Second Hard",
      topic: "Two Pointer Technique",
      pattern: "Two Pointers",
      status: "learning",
    });
    const pEasy = await createProblem({
      title: "Strong Easy",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      status: "review",
    });

    await AttemptLog.create({
      problemId: pAgain._id,
      attemptedAt: new Date("2026-11-26T10:00:00"),
      timeTakenMinutes: 40,
      rating: "Again",
      guessedPattern: "DP",
      patternGuessCorrect: false,
      ruleToRemember: "Use monotonic stack",
    });
    await AttemptLog.create({
      problemId: pHard._id,
      attemptedAt: new Date("2026-11-27T10:00:00"),
      timeTakenMinutes: 25,
      rating: "Hard",
      guessedPattern: "Two Pointers",
      patternGuessCorrect: true,
    });
    await AttemptLog.create({
      problemId: pEasy._id,
      attemptedAt: new Date("2026-11-28T10:00:00"),
      timeTakenMinutes: 10,
      rating: "Easy",
      patternGuessCorrect: null,
    });

    const forced = await getTodayPlan(FRIDAY_NOON, true);
    const actualSunday = await getTodayPlan(SUNDAY_NOON, false);

    for (const weekly of [forced, actualSunday]) {
      expect(weekly.mode).toBe("weekly_revision");
      expect(weekly.weeklyStats).toEqual({
        attemptsCount: 3,
        uniqueProblemsCount: 3,
        avgTimeMinutes: 25,
        blindAccuracy: 50,
        lessonsLoggedCount: 1,
      });
      expect(weekly.patternsTouched.map((p) => p.name).sort()).toEqual([
        "Monotonic Stack",
        "Two Pointers",
      ]);
      expect(weekly.recentLogs).toHaveLength(1);
      expect(weekly.blindPatternDrill).toHaveLength(3);
      expect(weekly.weakestProblems.map((w) => w.title)).toEqual([
        "Weakest Again",
        "Second Hard",
      ]);
    }
  });

  it("conceptsToLearnToday only includes unlearned patterns for remaining active slots", async () => {
    await createPattern({
      name: "Done Unlearned Pat",
      topic: "Stack & Queue",
      learned: false,
      theoryLinks: [
        { title: "T1", url: "https://example.com/t1" },
        { title: "T1 Dup", url: "https://example.com/t1" },
      ],
    });
    await createPattern({ name: "Active Learned Pat", topic: "Stack & Queue", learned: true });
    await createPattern({ name: "Active Unlearned Pat", topic: "Arrays & Strings", learned: false });

    const doneProb = await createProblem({
      title: "Completed Prob",
      pattern: "Done Unlearned Pat",
      status: "review",
    });
    await AttemptLog.create({
      problemId: doneProb._id,
      attemptedAt: new Date("2026-11-27T08:30:00"),
      timeTakenMinutes: 10,
      rating: "Good",
    });

    await createProblem({
      title: "Active Learned Prob",
      topic: "Stack & Queue",
      pattern: "Active Learned Pat",
      track: "live",
      gear: 1,
      status: "new",
    });
    await createProblem({
      title: "Active Unlearned Prob",
      topic: "Arrays & Strings",
      pattern: "Active Unlearned Pat",
      track: "backlog",
      gear: 1,
      status: "new",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.conceptsToLearnToday.map((c) => c.name)).toEqual([
      "Active Unlearned Pat",
    ]);

    const deduped = dedupeTheoryLinks([
      { title: "A", url: "https://a.com" },
      null,
      { title: "A2", url: "https://a.com" },
    ]);
    expect(deduped).toHaveLength(1);
    expect(getWeekKey(FRIDAY_NOON)).toBe("2026-11-29");
    expect(getWeekKey(SUNDAY_NOON)).toBe("2026-11-29");
    expect(endOfDay(FRIDAY_NOON).getHours()).toBe(23);
  });

  it("handles empty getWeeklyRevisionData cleanly", async () => {
    const empty = await getWeeklyRevisionData(FRIDAY_NOON);
    expect(empty.totalAttempts).toBe(0);
    expect(empty.weeklyStats).toEqual({
      attemptsCount: 0,
      uniqueProblemsCount: 0,
      avgTimeMinutes: 0,
      blindAccuracy: null,
      lessonsLoggedCount: 0,
    });
    expect(empty.patternsTouched).toEqual([]);
    expect(empty.recentLogs).toEqual([]);
    expect(empty.blindPatternDrill).toEqual([]);
    expect(empty.weakestProblems).toEqual([]);
  });

  it("handles Slot 1 backlog Gear 2 fallback when no overdue or learned patterns exist", async () => {
    const backlogG2 = await createProblem({
      title: "Backlog Gear 2 Only",
      topic: "Arrays & Strings",
      pattern: "Unlearned Backlog Pat",
      track: "backlog",
      gear: 2,
      status: "new",
    });

    const plan = await getTodayPlan(FRIDAY_NOON);
    expect(plan.slots).toHaveLength(1);
    expect(plan.slots[0].slotType).toBe("revision");
    expect(plan.slots[0].problem._id.toString()).toBe(backlogG2._id.toString());
  });

  it("hydrates persisted WeeklySession drillGuesses, reviewedRuleIds, reattempted weakestTargets, and tie-breaks", async () => {
    await createPattern({ name: "DP", topic: "Dynamic Programming", learned: false });
    const pDone = await createProblem({
      title: "Reattempted Target",
      topic: "Dynamic Programming",
      pattern: "DP",
      status: "review",
      fsrs: { due: new Date("2026-11-30T10:00:00"), reps: 2, state: 2 },
    });
    const pSlow = await createProblem({
      title: "SlowTie",
      topic: "Dynamic Programming",
      pattern: "DP",
      status: "learning",
    });
    const pFast = await createProblem({
      title: "FastTie",
      topic: "Dynamic Programming",
      pattern: "DP",
      status: "learning",
    });
    const pSameTimeOlder = await createProblem({
      title: "SameTimeOlder",
      topic: "Dynamic Programming",
      pattern: "DP",
      status: "learning",
    });

    const doneLog = await AttemptLog.create({
      problemId: pDone._id,
      attemptedAt: new Date("2026-11-27T11:00:00"),
      timeTakenMinutes: 12,
      rating: "Good",
      ruleToRemember: "DP transition reviewed",
    });
    await AttemptLog.create({
      problemId: pSlow._id,
      attemptedAt: new Date("2026-11-27T09:00:00"),
      timeTakenMinutes: 35,
      rating: "Hard",
    });
    await AttemptLog.create({
      problemId: pFast._id,
      attemptedAt: new Date("2026-11-27T10:00:00"),
      timeTakenMinutes: 20,
      rating: "Hard",
    });
    await AttemptLog.create({
      problemId: pSameTimeOlder._id,
      attemptedAt: new Date("2026-11-26T10:00:00"),
      timeTakenMinutes: 35,
      rating: "Hard",
    });

    const weekKey = getWeekKey(FRIDAY_NOON);
    await WeeklySession.create({
      weekKey,
      drillGuesses: [
        {
          problemId: pDone._id,
          guessedPattern: "DP",
          correct: true,
          answeredAt: new Date("2026-11-27T11:05:00"),
        },
      ],
      reviewedRuleIds: [doneLog._id],
      weakestTargets: [
        {
          problemId: pDone._id,
          initialRating: "Again",
          initialTimeMinutes: 40,
          reattemptedAt: new Date("2026-11-27T11:00:00"),
          reattemptRating: "Good",
          reattemptTimeMinutes: 12,
        },
      ],
    });

    const weekly = await getWeeklyRevisionData(FRIDAY_NOON);
    expect(weekly.weeklySession.drillGuesses[pDone._id.toString()].correct).toBe(true);
    expect(weekly.weeklySession.reviewedRuleIds).toEqual([doneLog._id.toString()]);
    expect(weekly.weakestProblems).toHaveLength(2);
    expect(weekly.weakestProblems[0].title).toBe("Reattempted Target");
    expect(weekly.weakestProblems[0].reattemptedInSession).toBe(true);
    expect(weekly.weakestProblems[1].title).toBe("SlowTie");
    expect(weekly.weakestProblems[1].reattemptedInSession).toBe(false);
  });

  it("rotates Blind Pattern Drill across solved problems, prioritizing unseen & previously missed cards", async () => {
    const probs = [];
    for (let i = 1; i <= 7; i++) {
      probs.push(
        await createProblem({
          title: `SolvedProb ${i}`,
          pattern: `Pat ${i}`,
          status: "review",
        })
      );
      await AttemptLog.create({
        problemId: probs[i - 1]._id,
        attemptedAt: new Date(`2026-11-2${i}T10:00:00Z`),
        timeTakenMinutes: 15,
        rating: "Good",
      });
    }

    const round1 = await getWeeklyRevisionData(FRIDAY_NOON);
    expect(round1.blindPatternDrill).toHaveLength(5);
    const round1Ids = round1.blindPatternDrill.map((c) => c.problemId.toString());

    // Simulate Round 1 completed where card 0 (probs[6]) was missed, others correct
    await DrillRound.create({
      weekKey: getWeekKey(FRIDAY_NOON),
      totalCards: 5,
      correctCount: 4,
      scorePercent: 80,
      entries: round1.blindPatternDrill.map((card, idx) => ({
        problemId: card.problemId,
        title: card.title,
        guessedPattern: idx === 0 ? "Wrong" : card.answerPattern,
        actualPattern: card.answerPattern,
        correct: idx !== 0,
      })),
    });

    const round2Cards = await rotateBlindDrillRound(FRIDAY_NOON, round1Ids);
    expect(round2Cards).toHaveLength(5);
    const round2Ids = round2Cards.map((c) => c.problemId.toString());

    // The 2 unseen problems (probs[0], probs[1]) must surface first, followed by the missed card!
    expect(round2Ids.slice(0, 2)).toContain(probs[0]._id.toString());
    expect(round2Ids.slice(0, 2)).toContain(probs[1]._id.toString());
    expect(round2Ids).toContain(round1Ids[0]);
  });

  it("pins daily slots so completing 2 problems and marking patterns learned preserves the 3rd unfinished slot and its Learn First concept", async () => {
    const pat1 = await createPattern({ name: "Two Pointer Problems", topic: "Two Pointer Technique", learned: false });
    const pat2 = await createPattern({ name: "Stack & Queue Basics", topic: "Stack & Queue", learned: false });
    const pat3 = await createPattern({ name: "Basic Java Problems", topic: "Getting Started", learned: false });

    const pBacklog1 = await createProblem({
      title: "Backlog Starter",
      topic: "Getting Started",
      pattern: pat3.name,
      track: "backlog",
      gear: 2,
      status: "new",
    });
    const pLive = await createProblem({
      title: "Design Stack Using Array",
      topic: "Stack & Queue",
      pattern: pat2.name,
      track: "live",
      gear: 2,
      status: "new",
    });
    const pTwoPtr1 = await createProblem({
      title: "Trapping Rain Water G2",
      topic: "Two Pointer Technique",
      pattern: pat1.name,
      track: "backlog",
      gear: 2,
      status: "new",
    });
    await createProblem({
      title: "Container With Most Water",
      topic: "Two Pointer Technique",
      pattern: pat1.name,
      track: "backlog",
      gear: 2,
      status: "new",
    });

    // Initial load pins [pBacklog1 (revision), pLive (live), pTwoPtr1 (backlog)]
    const initialPlan = await getTodayPlan(FRIDAY_NOON);
    expect(initialPlan.slots).toHaveLength(3);
    expect(initialPlan.conceptsToLearnToday.map((c) => c.name).sort()).toEqual([
      "Basic Java Problems",
      "Stack & Queue Basics",
      "Two Pointer Problems",
    ]);

    // Student marks Two Pointer Problems & Basic Java Problems learned, and completes pBacklog1 + pTwoPtr1
    await Pattern.updateMany(
      { name: { $in: [pat1.name, pat3.name] } },
      { $set: { learned: true } }
    );
    await AttemptLog.create({
      problemId: pBacklog1._id,
      attemptedAt: new Date("2026-11-27T10:00:00"),
      timeTakenMinutes: 15,
      rating: "Good",
    });
    await AttemptLog.create({
      problemId: pTwoPtr1._id,
      attemptedAt: new Date("2026-11-27T10:30:00"),
      timeTakenMinutes: 20,
      rating: "Good",
    });

    // Reload: pLive (unfinished) and Stack & Queue Basics concept MUST NOT vanish or morph!
    const reloaded = await getTodayPlan(FRIDAY_NOON);
    expect(reloaded.completedCount).toBe(2);
    expect(reloaded.slots).toHaveLength(3);
    const unfinished = reloaded.slots.find((s) => !s.completed);
    expect(unfinished).toBeDefined();
    expect(unfinished.slotType).toBe("live");
    expect(unfinished.problem._id.toString()).toBe(pLive._id.toString());
    expect(reloaded.conceptsToLearnToday.map((c) => c.name)).toEqual([
      "Stack & Queue Basics",
    ]);
  });

  it("does not evict pinned Gear 2 problems or Learn First concepts when adding a new Gear 1 problem mid-day", async () => {
    await createPattern({ name: "Stack & Queue Basics", topic: "Stack & Queue", learned: false });
    await createPattern({ name: "Basic Java Problems", topic: "Getting Started", learned: false });
    await createPattern({ name: "Monotonic Stack", topic: "Stack & Queue", learned: false });

    const g2Rev = await createProblem({
      title: "Basic Problems Practice",
      topic: "Getting Started",
      pattern: "Basic Java Problems",
      track: "backlog",
      gear: 2,
      status: "new",
    });
    const g2Live = await createProblem({
      title: "Design Stack Using Array",
      topic: "Stack & Queue",
      pattern: "Stack & Queue Basics",
      track: "live",
      gear: 2,
      status: "new",
    });
    const g2Backlog = await createProblem({
      title: "Java Practice Problems",
      topic: "Getting Started",
      pattern: "Basic Java Problems",
      track: "backlog",
      gear: 2,
      status: "new",
    });

    const beforeAdd = await getTodayPlan(FRIDAY_NOON);
    expect(beforeAdd.slots.map((s) => s.problem._id.toString())).toEqual([
      g2Rev._id.toString(),
      g2Live._id.toString(),
      g2Backlog._id.toString(),
    ]);

    // Add a new Gear 1 Live problem mid-day
    const newG1 = await createProblem({
      title: "Next Greater Element (Gear 1)",
      topic: "Stack & Queue",
      pattern: "Monotonic Stack",
      track: "live",
      gear: 1,
      status: "new",
    });

    const afterAddToday = await getTodayPlan(FRIDAY_NOON);
    expect(afterAddToday.slots.map((s) => s.problem._id.toString())).toEqual([
      g2Rev._id.toString(),
      g2Live._id.toString(),
      g2Backlog._id.toString(),
    ]);
    expect(afterAddToday.conceptsToLearnToday.map((c) => c.name).sort()).toEqual([
      "Basic Java Problems",
      "Stack & Queue Basics",
    ]);

    // Next calendar day picks up the newly added Gear 1 problem in Live slot cleanly
    const saturday = new Date("2026-11-28T10:00:00");
    const nextDay = await getTodayPlan(saturday);
    expect(nextDay.slots.some((s) => s.problem._id.toString() === newG1._id.toString())).toBe(true);
  });

  it("ignores extra-practice roadmap solves in Today's 3-slot cap unless already pinned in DailyPlan", async () => {
    await createPattern({ name: "Live Pat", topic: "Stack & Queue", learned: true });
    await createPattern({ name: "Backlog Pat", topic: "Arrays & Strings", learned: true });
    await createPattern({ name: "Trees BFS", topic: "Trees", learned: false });

    const pRev = await createProblem({
      title: "Pinned Overdue",
      pattern: "Live Pat",
      track: "live",
      gear: 2,
      status: "learning",
      fsrs: { due: new Date("2026-11-26T10:00:00"), reps: 1, state: 2 },
    });
    const pLive = await createProblem({
      title: "Pinned Live",
      pattern: "Live Pat",
      track: "live",
      gear: 1,
      status: "new",
    });
    const pBacklog = await createProblem({
      title: "Pinned Backlog",
      pattern: "Backlog Pat",
      track: "backlog",
      gear: 1,
      status: "new",
    });
    const pExtraRoadmap = await createProblem({
      title: "Bonus Roadmap Tree",
      topic: "Trees",
      pattern: "Trees BFS",
      track: "upcoming",
      gear: 2,
      status: "review",
      fsrs: { due: new Date("2026-12-03T10:00:00"), reps: 1, state: 2 },
    });

    const initial = await getTodayPlan(FRIDAY_NOON);
    expect(initial.completedCount).toBe(0);
    expect(initial.slots.map((s) => s.problem._id.toString())).toEqual([
      pRev._id.toString(),
      pLive._id.toString(),
      pBacklog._id.toString(),
    ]);

    // Log a bonus practice solve from Roadmap -> must NOT reduce Today Queue's 3 active slots
    await AttemptLog.create({
      problemId: pExtraRoadmap._id,
      attemptedAt: new Date("2026-11-27T11:00:00"),
      timeTakenMinutes: 20,
      rating: "Good",
      source: "roadmap",
    });

    const afterBonus = await getTodayPlan(FRIDAY_NOON);
    expect(afterBonus.completedCount).toBe(0);
    expect(afterBonus.slots.every((s) => !s.completed)).toBe(true);
    expect(afterBonus.slots.map((s) => s.problem._id.toString())).toEqual([
      pRev._id.toString(),
      pLive._id.toString(),
      pBacklog._id.toString(),
    ]);

    // However, solving a problem that WAS pinned for Today (even via Roadmap) marks that slot done cleanly
    await AttemptLog.create({
      problemId: pLive._id,
      attemptedAt: new Date("2026-11-27T11:15:00"),
      timeTakenMinutes: 15,
      rating: "Good",
      source: "roadmap",
    });

    const afterPinnedFromRoadmap = await getTodayPlan(FRIDAY_NOON);
    expect(afterPinnedFromRoadmap.completedCount).toBe(1);
    const doneSlot = afterPinnedFromRoadmap.slots.find(
      (s) => s.problem._id.toString() === pLive._id.toString()
    );
    expect(doneSlot?.completed).toBe(true);
  });
});
