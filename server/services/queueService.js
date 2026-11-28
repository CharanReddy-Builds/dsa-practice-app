/**
 * queueService.js — 3-slot Daily Queue engine with Concept/Pattern-first gating
 *                   and Sunday Weekly Revision mode.
 */

import Problem from "../models/Problem.js";
import Pattern from "../models/Pattern.js";
import AttemptLog from "../models/AttemptLog.js";
import DailyPlan from "../models/DailyPlan.js";
import WeeklySession from "../models/WeeklySession.js";
import DrillRound from "../models/DrillRound.js";
import { formatLocalDate } from "../utils/helpers.js";

// ── Helpers ────────────────────────────────────────────────────────────────

/** Returns a Date set to 00:00:00.000 on the same calendar day (local TZ). */
function startOfDay(d) {
  const sod = new Date(d);
  sod.setHours(0, 0, 0, 0);
  return sod;
}

/** Returns a Date set to 23:59:59.999 on the same calendar day (local TZ). */
export function endOfDay(d) {
  const eod = new Date(d);
  eod.setHours(23, 59, 59, 999);
  return eod;
}

/** Returns a Date `daysAgo` days before `now`, at 00:00:00.000 local. */
function daysAgoMidnight(now, daysAgo) {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Deduplicate theoryLinks by normalized URL while preserving order. */
export function dedupeTheoryLinks(links = []) {
  const seen = new Set();
  const unique = [];
  for (const link of links) {
    if (!link?.url || seen.has(link.url)) continue;
    seen.add(link.url);
    unique.push(link);
  }
  return unique;
}

/**
 * Given a problem doc, determines whether this is a blind-pattern
 * problem (the student should try to identify the pattern on their own).
 * - Revision problems are always blind-pattern.
 * - Gear 2 problems are always blind-pattern.
 * - Gear 1 problems are NOT blind-pattern (they're guided).
 */
function isBlind(problem, slotType) {
  if (slotType === "revision") return true;
  return problem.gear === 2;
}

/** Project a Problem document into the locked API slot contract shape. */
function formatProblem(doc) {
  return {
    _id: doc._id,
    title: doc.title,
    url: doc.url,
    platform: doc.platform,
    topic: doc.topic,
    pattern: doc.pattern,
    gear: doc.gear,
    track: doc.track,
    status: doc.status,
    fsrs: doc.fsrs ?? {
      due: null,
      stability: 0,
      difficulty: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      last_review: null,
    },
  };
}

/** Enforce the locked slot shape across completed and active slots. */
function formatSlot({
  slotType,
  completed,
  isBlindPattern,
  patternLearned,
  problem,
  attemptToday = null,
}) {
  return {
    slotType,
    completed,
    isBlindPattern,
    patternLearned,
    problem: formatProblem(problem),
    attemptToday,
  };
}

// ── Slot Builders ──────────────────────────────────────────────────────────

async function pickDueRevision(now, excludeIds) {
  const eod = endOfDay(now);
  const problem = await Problem.findOne({
    "fsrs.due": { $lte: eod },
    "fsrs.reps": { $gte: 1 },
    _id: { $nin: excludeIds },
  })
    .sort({ "fsrs.due": 1 })
    .lean();

  return problem
    ? { slotType: "revision", problem, isBlindPattern: true }
    : null;
}

/**
 * Slot 1 — Due Revision.
 * Find the most overdue Problem where fsrs.due <= endOfToday.
 * Fallback: pick 1 new Gear 2 from a learned pattern (or backlog).
 */
async function pickSlot1(now, excludeIds) {
  let problem = (await pickDueRevision(now, excludeIds))?.problem ?? null;

  if (problem) {
    return {
      slotType: "revision",
      problem,
      isBlindPattern: true,
    };
  }

  // Fallback — new Gear 2 from a learned pattern.
  const learnedPatterns = await Pattern.find({ learned: true })
    .select("name")
    .lean();
  const learnedNames = learnedPatterns.map((p) => p.name);

  if (learnedNames.length > 0) {
    problem = await Problem.findOne({
      status: "new",
      gear: 2,
      pattern: { $in: learnedNames },
      _id: { $nin: excludeIds },
    }).lean();
  }

  // Second fallback — any new Gear 2 from backlog.
  if (!problem) {
    problem = await Problem.findOne({
      status: "new",
      gear: 2,
      track: "backlog",
      _id: { $nin: excludeIds },
    }).lean();
  }

  if (!problem) return null;

  return {
    slotType: "revision",
    problem,
    isBlindPattern: true,
  };
}

/**
 * Slot 2 (live) / Slot 3 (backlog) — Pick 1 new problem for a given track.
 * Prefer gear: 1 if any exist, else gear: 2.
 */
async function pickTrackSlot(track, excludeIds) {
  for (const gear of [1, 2]) {
    const problem = await Problem.findOne({
      status: "new",
      track,
      gear,
      _id: { $nin: excludeIds },
    }).lean();

    if (problem) {
      return {
        slotType: track,
        problem,
        isBlindPattern: isBlind(problem, track),
      };
    }
  }
  return null;
}

// ── Main exports ───────────────────────────────────────────────────────────

/**
 * Build the daily plan for the student matching the locked /api/today contract.
 *
 * @param {Date}    [now=new Date()]    — Override "now" for testing.
 * @param {boolean} [forceSunday=false] — Force weekly-revision mode.
 * @returns {Promise<Object>}
 */
export async function getTodayPlan(now = new Date(), forceSunday = false) {
  // ── Sunday → Weekly Revision ─────────────────────────────────────────────
  if (now.getDay() === 0 || forceSunday) {
    const weeklyData = await getWeeklyRevisionData(now);
    return { mode: "weekly_revision", ...weeklyData };
  }

  // ── Normal day → MongoDB-backed 3-slot queue (pinned per local day) ────
  const dailyTarget = 3;
  const dateKey = formatLocalDate(now);
  const startOfToday = startOfDay(now);
  const endOfToday = endOfDay(now);

  // Pull all attempts logged today, sorted ascending so later attempts overwrite earlier ones.
  const [todaysAttempts, existingDailyPlan] = await Promise.all([
    AttemptLog.find({
      attemptedAt: { $gte: startOfToday, $lte: endOfToday },
    })
      .populate("problemId")
      .sort({ attemptedAt: 1 })
      .lean(),
    DailyPlan.findOne({ date: dateKey }).lean(),
  ]);

  const pinnedEntries = existingDailyPlan?.slots || [];
  const pinnedIdSet = new Set(
    pinnedEntries.map((entry) => entry.problemId?.toString()).filter(Boolean)
  );

  // Deduplicate by problemId, keeping the latest attempt today.
  // Bonus Roadmap solves update FSRS/History/Blogs without filling Today's 3-slot cap
  // unless that problem was already one of Today's pinned DailyPlan slots.
  const latestByProblemId = new Map();
  for (const log of todaysAttempts) {
    if (!log.problemId) continue;
    const pid = log.problemId._id.toString();
    if (log.source === "roadmap" && !pinnedIdSet.has(pid)) continue;
    latestByProblemId.set(pid, log);
  }

  const completedLogs = [...latestByProblemId.values()];
  const remainingCount = Math.max(0, dailyTarget - completedLogs.length);
  const completedIdSet = new Set(
    completedLogs.map((log) => log.problemId._id.toString())
  );

  const pinnedProblemIds = pinnedEntries.map((entry) => entry.problemId);
  const pinnedProblems =
    pinnedProblemIds.length > 0
      ? await Problem.find({ _id: { $in: pinnedProblemIds } }).lean()
      : [];
  const pinnedById = new Map(
    pinnedProblems.map((p) => [p._id.toString(), p])
  );

  const validPinnedEntries = [];
  const rawActiveSlots = [];
  const excludeIds = completedLogs.map((log) => log.problemId._id);
  const seenPinnedIds = new Set();

  // Keep unfinished pinned slots stable across reloads, pattern-learned updates,
  // partial completions, and newly added Gear 1 problems.
  for (const entry of pinnedEntries) {
    const pid = entry.problemId?.toString();
    if (!pid || seenPinnedIds.has(pid)) continue;
    const prob = pinnedById.get(pid);
    if (!prob) continue;

    seenPinnedIds.add(pid);
    validPinnedEntries.push({
      problemId: prob._id,
      slotType: entry.slotType,
      isBlindPattern: entry.isBlindPattern,
    });

    if (!completedIdSet.has(pid) && rawActiveSlots.length < remainingCount) {
      excludeIds.push(prob._id);
      rawActiveSlots.push({
        slotType: entry.slotType,
        problem: prob,
        isBlindPattern: entry.isBlindPattern,
      });
    }
  }

  const newlyPickedEntries = [];
  const existingTypes = new Set(rawActiveSlots.map((s) => s.slotType));
  const completedTracks = new Set(
    completedLogs.map((l) => l.problemId.track)
  );

  // If no DailyPlan existed yet and user already solved non-live problem(s) today,
  // prioritize overdue revisions first, then ensure the Live slot still surfaces.
  if (
    !existingDailyPlan &&
    completedLogs.length > 0 &&
    !completedTracks.has("live") &&
    rawActiveSlots.length < remainingCount
  ) {
    const dueRev = await pickDueRevision(now, excludeIds);
    if (dueRev) {
      excludeIds.push(dueRev.problem._id);
      rawActiveSlots.push(dueRev);
      newlyPickedEntries.push({
        problemId: dueRev.problem._id,
        slotType: dueRev.slotType,
        isBlindPattern: dueRev.isBlindPattern,
      });
      existingTypes.add("revision");
    } else if (!existingTypes.has("live")) {
      const liveSlot = await pickTrackSlot("live", excludeIds);
      if (liveSlot) {
        excludeIds.push(liveSlot.problem._id);
        rawActiveSlots.push(liveSlot);
        newlyPickedEntries.push({
          problemId: liveSlot.problem._id,
          slotType: liveSlot.slotType,
          isBlindPattern: liveSlot.isBlindPattern,
        });
        existingTypes.add("live");
      }
    }
  }

  if (rawActiveSlots.length < remainingCount && !existingTypes.has("revision")) {
    const slot1 = await pickSlot1(now, excludeIds);
    if (slot1) {
      excludeIds.push(slot1.problem._id);
      rawActiveSlots.push(slot1);
      newlyPickedEntries.push({
        problemId: slot1.problem._id,
        slotType: slot1.slotType,
        isBlindPattern: slot1.isBlindPattern,
      });
      existingTypes.add("revision");
    }
  }

  for (const track of ["live", "backlog"]) {
    if (rawActiveSlots.length >= remainingCount) break;
    if (existingTypes.has(track)) continue;
    const slot = await pickTrackSlot(track, excludeIds);
    if (slot) {
      excludeIds.push(slot.problem._id);
      rawActiveSlots.push(slot);
      newlyPickedEntries.push({
        problemId: slot.problem._id,
        slotType: slot.slotType,
        isBlindPattern: slot.isBlindPattern,
      });
      existingTypes.add(track);
    }
  }

  if (rawActiveSlots.length < remainingCount) {
    for (const picker of [
      () => pickSlot1(now, excludeIds),
      () => pickTrackSlot("live", excludeIds),
      () => pickTrackSlot("backlog", excludeIds),
    ]) {
      if (rawActiveSlots.length >= remainingCount) break;
      const extra = await picker();
      if (extra) {
        excludeIds.push(extra.problem._id);
        rawActiveSlots.push(extra);
        newlyPickedEntries.push({
          problemId: extra.problem._id,
          slotType: extra.slotType,
          isBlindPattern: extra.isBlindPattern,
        });
      }
    }
  }

  const nextPlanSlots = [...validPinnedEntries, ...newlyPickedEntries];
  if (
    nextPlanSlots.length > 0 &&
    (!existingDailyPlan ||
      newlyPickedEntries.length > 0 ||
      validPinnedEntries.length !== pinnedEntries.length)
  ) {
    try {
      await DailyPlan.findOneAndUpdate(
        { date: dateKey },
        { $set: { slots: nextPlanSlots } },
        { upsert: true }
      );
    } catch (err) {
      if (err.code !== 11000) throw err;
      await DailyPlan.findOneAndUpdate(
        { date: dateKey },
        { $set: { slots: nextPlanSlots } }
      );
    }
  }

  // Batch lookup unique Patterns across both completed and active slots.
  const allPatternNames = [
    ...new Set([
      ...completedLogs.map((l) => l.problemId.pattern),
      ...rawActiveSlots.map((s) => s.problem.pattern),
    ]),
  ];
  const allPatternDocs =
    allPatternNames.length > 0
      ? await Pattern.find({ name: { $in: allPatternNames } }).lean()
      : [];
  const patternByName = new Map(allPatternDocs.map((p) => [p.name, p]));

  const completedSlots = completedLogs.map((log) => {
    const pat = patternByName.get(log.problemId.pattern);
    return formatSlot({
      slotType: "completed",
      completed: true,
      isBlindPattern: isBlind(log.problemId, log.problemId.track),
      patternLearned: pat?.learned ?? false,
      problem: log.problemId,
      attemptToday: {
        _id: log._id,
        rating: log.rating,
        timeTakenMinutes: log.timeTakenMinutes,
        attemptedAt: log.attemptedAt,
        guessedPattern: log.guessedPattern ?? "",
        patternGuessCorrect: log.patternGuessCorrect ?? null,
        nextReviewDate: log.problemId.fsrs?.due ?? null,
        markdownFilePath: log.markdownFilePath ?? "",
      },
    });
  });

  const activeSlots = rawActiveSlots.map((slot) => {
    const pat = patternByName.get(slot.problem.pattern);
    return formatSlot({
      slotType: slot.slotType,
      completed: false,
      isBlindPattern: slot.isBlindPattern,
      patternLearned: pat?.learned ?? false,
      problem: slot.problem,
      attemptToday: null,
    });
  });

  // Concepts the student should learn before solving today's remaining active problems.
  const activePatternNames = new Set(
    rawActiveSlots.map((s) => s.problem.pattern)
  );
  const conceptsToLearnToday = [...activePatternNames]
    .map((name) => patternByName.get(name))
    .filter((p) => p && !p.learned)
    .map((p) => ({
      _id: p._id,
      name: p.name,
      topic: p.topic,
      intuition: p.intuition,
      constraintSignals: p.constraintSignals,
      javaTemplate: p.javaTemplate,
      theoryLinks: dedupeTheoryLinks(p.theoryLinks),
    }));

  return {
    mode: "daily",
    date: formatLocalDate(now),
    dailyTarget,
    completedCount: completedSlots.length,
    conceptsToLearnToday,
    slots: [...completedSlots, ...activeSlots],
  };
}

/** Returns the local YYYY-MM-DD of the Sunday ending `d`'s Mon–Sun week. */
export function getWeekKey(d = new Date()) {
  const date = new Date(d);
  const day = date.getDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  date.setDate(date.getDate() + daysUntilSunday);
  return formatLocalDate(date);
}

const DRILL_LIMIT = 5;

/**
 * Load all unique solved/attempted problem candidates for the Blind Pattern Drill,
 * tracking each problem's latest AttemptLog timestamp.
 */
async function loadBlindDrillPool(now = new Date()) {
  const fourteenDaysAgo = daysAgoMidnight(now, 14);
  const [solvedProblems, recentLogs14] = await Promise.all([
    Problem.find({ status: { $ne: "new" } })
      .select("title url platform topic pattern status updatedAt")
      .lean(),
    AttemptLog.find({ attemptedAt: { $gte: fourteenDaysAgo } })
      .populate("problemId", "title url platform topic pattern status updatedAt")
      .sort({ attemptedAt: -1 })
      .lean(),
  ]);

  const solvedIds = solvedProblems.map((p) => p._id);
  const latestSolvedLogs =
    solvedIds.length > 0
      ? await AttemptLog.aggregate([
          { $match: { problemId: { $in: solvedIds } } },
          { $group: { _id: "$problemId", latestAt: { $max: "$attemptedAt" } } },
        ])
      : [];
  const latestAtById = new Map(
    latestSolvedLogs.map((row) => [
      row._id.toString(),
      new Date(row.latestAt).getTime(),
    ])
  );

  const pool = new Map();

  for (const prob of solvedProblems) {
    const pid = prob._id.toString();
    pool.set(pid, {
      problemId: prob._id,
      title: prob.title,
      url: prob.url,
      platform: prob.platform,
      topic: prob.topic,
      answerPattern: prob.pattern,
      latestAttemptAt:
        latestAtById.get(pid) ?? new Date(prob.updatedAt || 0).getTime(),
    });
  }

  for (const log of recentLogs14) {
    if (!log.problemId) continue;
    const pid = log.problemId._id.toString();
    const attemptTime = new Date(log.attemptedAt).getTime();
    const existing = pool.get(pid);
    if (!existing) {
      pool.set(pid, {
        problemId: log.problemId._id,
        title: log.problemId.title,
        url: log.problemId.url,
        platform: log.problemId.platform,
        topic: log.problemId.topic,
        answerPattern: log.problemId.pattern,
        latestAttemptAt: attemptTime,
      });
    } else if (attemptTime > existing.latestAttemptAt) {
      existing.latestAttemptAt = attemptTime;
    }
  }

  return pool;
}

/** Format a drill pool item cleanly without exposing internal sort metadata. */
function toDrillCard(item) {
  return {
    problemId: item.problemId,
    title: item.title,
    url: item.url,
    platform: item.platform,
    topic: item.topic,
    answerPattern: item.answerPattern, // hidden in UI until user guesses
  };
}

/**
 * Rank and select up to `limit` Blind Pattern Drill problems dynamically:
 *   1. Problems not in the immediately preceding round
 *   2. Never-drilled solved problems
 *   3. Problems missed in their latest drill round
 *   4. Least-recently drilled problems
 *   5. Most recently attempted problem (tie-breaker)
 */
export function selectBlindDrillCandidates(
  pool,
  drillHistory = [],
  previousRoundIds = [],
  limit = DRILL_LIMIT
) {
  const drillStatsById = new Map();
  // drillHistory is sorted completedAt descending
  for (const round of drillHistory) {
    for (const entry of round.entries || []) {
      if (!entry?.problemId) continue;
      const pid = entry.problemId.toString();
      if (!drillStatsById.has(pid)) {
        drillStatsById.set(pid, {
          drillCount: 1,
          lastDrilledAt: new Date(
            entry.answeredAt || round.completedAt || 0
          ).getTime(),
          lastWasMissed: entry.correct === false,
        });
      } else {
        drillStatsById.get(pid).drillCount++;
      }
    }
  }

  const prevSet = new Set(previousRoundIds.map((id) => id.toString()));

  const sorted = [...pool.values()].sort((a, b) => {
    const pidA = a.problemId.toString();
    const pidB = b.problemId.toString();
    const sA = drillStatsById.get(pidA) || {
      drillCount: 0,
      lastDrilledAt: 0,
      lastWasMissed: false,
    };
    const sB = drillStatsById.get(pidB) || {
      drillCount: 0,
      lastDrilledAt: 0,
      lastWasMissed: false,
    };

    const inPrevA = prevSet.has(pidA) ? 1 : 0;
    const inPrevB = prevSet.has(pidB) ? 1 : 0;
    if (inPrevA !== inPrevB) return inPrevA - inPrevB;

    const unseenA = sA.drillCount === 0 ? 0 : 1;
    const unseenB = sB.drillCount === 0 ? 0 : 1;
    if (unseenA !== unseenB) return unseenA - unseenB;

    const missedA = sA.lastWasMissed ? 0 : 1;
    const missedB = sB.lastWasMissed ? 0 : 1;
    if (missedA !== missedB) return missedA - missedB;

    if (sA.lastDrilledAt !== sB.lastDrilledAt) {
      return sA.lastDrilledAt - sB.lastDrilledAt;
    }

    return b.latestAttemptAt - a.latestAttemptAt;
  });

  const picked = sorted.slice(0, limit);

  // If pool <= limit and we have multiple problems matching exact same previous order,
  // rotate by 1 so clicking "New Drill Round" refreshes question order cleanly —
  // unless card 0 holds strict unseen/missed priority over card 1.
  if (
    picked.length > 1 &&
    previousRoundIds.length === picked.length &&
    picked.every(
      (item, idx) => item.problemId.toString() === previousRoundIds[idx].toString()
    )
  ) {
    const firstStats = drillStatsById.get(picked[0].problemId.toString()) || {
      drillCount: 0,
      lastWasMissed: false,
    };
    const secondStats = drillStatsById.get(picked[1].problemId.toString()) || {
      drillCount: 0,
      lastWasMissed: false,
    };
    const firstHasStrictPriority =
      (firstStats.drillCount === 0 && secondStats.drillCount > 0) ||
      (firstStats.lastWasMissed && !secondStats.lastWasMissed);

    if (!firstHasStrictPriority) {
      return [...picked.slice(1), picked[0]];
    }
  }

  return picked;
}

/**
 * Rotate the active week's Blind Pattern Drill to a fresh set of questions,
 * resetting current round guesses while keeping all archived DrillRounds.
 */
export async function rotateBlindDrillRound(
  now = new Date(),
  previousRoundIds = []
) {
  const weekKey = getWeekKey(now);
  const [pool, drillHistory] = await Promise.all([
    loadBlindDrillPool(now),
    DrillRound.find().sort({ completedAt: -1 }).limit(30).lean(),
  ]);

  const selected = selectBlindDrillCandidates(
    pool,
    drillHistory,
    previousRoundIds,
    DRILL_LIMIT
  );
  const nextIds = selected.map((c) => c.problemId);

  if (nextIds.length > 0 || (await WeeklySession.exists({ weekKey }))) {
    await WeeklySession.findOneAndUpdate(
      { weekKey },
      {
        $set: {
          drillProblemIds: nextIds,
          drillGuesses: [],
          activeDrillRoundId: null,
        },
      },
      { upsert: true }
    );
  }

  return selected.map(toDrillCard);
}

/** Compute overall drill summary metrics across all recorded DrillRound history. */
function buildDrillStats(drillHistory, poolSize) {
  const drilledIds = new Set();
  let totalAnswered = 0;
  let totalCorrect = 0;

  for (const round of drillHistory) {
    for (const entry of round.entries || []) {
      totalAnswered++;
      if (entry.correct) totalCorrect++;
      if (entry.problemId) drilledIds.add(entry.problemId.toString());
    }
  }

  return {
    totalRounds: drillHistory.length,
    totalAnswered,
    overallAccuracy:
      totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : null,
    uniqueProblemsDrilled: drilledIds.size,
    totalAvailablePool: poolSize,
  };
}

/**
 * Build the Sunday Weekly Revision payload.
 *
 * @param {Date} [now=new Date()]
 * @returns {Promise<Object>}
 */
export async function getWeeklyRevisionData(now = new Date()) {
  const sevenDaysAgo = daysAgoMidnight(now, 7);
  const weekKey = getWeekKey(now);

  // ── 1. Recent logs (last 7 days) + drill pool + WeeklySession + DrillHistory
  const [allRecentLogs, drillPool, sessionDoc, drillHistory] =
    await Promise.all([
      AttemptLog.find({ attemptedAt: { $gte: sevenDaysAgo } })
        .populate("problemId", "title url platform topic pattern status fsrs")
        .sort({ attemptedAt: -1 })
        .lean(),
      loadBlindDrillPool(now),
      WeeklySession.findOne({ weekKey }).lean(),
      DrillRound.find().sort({ completedAt: -1 }).limit(20).lean(),
    ]);

  const validRecentLogs = allRecentLogs.filter((log) => Boolean(log.problemId));

  const recentLogs = validRecentLogs.filter(
    (log) =>
      (log.whereStuck && log.whereStuck.trim()) ||
      (log.ruleToRemember && log.ruleToRemember.trim()) ||
      (log.patternSignal && log.patternSignal.trim())
  );

  // ── 2. Blind pattern drill (pinned per active round, grows/rotates cleanly)
  const pinnedIds = (sessionDoc?.drillProblemIds || []).map((id) =>
    id.toString()
  );
  let activeDrillItems = pinnedIds
    .map((id) => drillPool.get(id))
    .filter(Boolean);

  if (activeDrillItems.length === 0 && drillPool.size > 0) {
    activeDrillItems = selectBlindDrillCandidates(
      drillPool,
      drillHistory,
      [],
      DRILL_LIMIT
    );
  } else if (activeDrillItems.length < DRILL_LIMIT && drillPool.size > activeDrillItems.length) {
    // Append newly solved problems cleanly into remaining open slots without wiping active guesses
    const existingSet = new Set(
      activeDrillItems.map((i) => i.problemId.toString())
    );
    const additional = selectBlindDrillCandidates(
      new Map([...drillPool.entries()].filter(([k]) => !existingSet.has(k))),
      drillHistory,
      [],
      DRILL_LIMIT - activeDrillItems.length
    );
    activeDrillItems = [...activeDrillItems, ...additional];
  }

  const blindPatternDrill = activeDrillItems.map(toDrillCard);
  const nextDrillIds = activeDrillItems.map((item) => item.problemId);
  const drillIdsChanged =
    nextDrillIds.length !== pinnedIds.length ||
    nextDrillIds.some((id, i) => id.toString() !== pinnedIds[i]);

  if (drillIdsChanged && nextDrillIds.length > 0) {
    await WeeklySession.findOneAndUpdate(
      { weekKey },
      { $set: { drillProblemIds: nextDrillIds } },
      { upsert: true }
    );
  }

  const drillStats = buildDrillStats(drillHistory, drillPool.size);

  // ── 3. Weakest problems (last 7 days, top 2 unique, session-persistent) ─
  // Deduplicate by problem keeping each problem's LATEST attempt in last 7 days
  // so re-attempts reflect current rating/time rather than old superseded logs.
  const latestByProblem = new Map();
  for (const log of allRecentLogs) {
    if (!log.problemId) continue;
    const pid = log.problemId._id.toString();
    if (!latestByProblem.has(pid)) {
      latestByProblem.set(pid, log);
    }
  }

  const ratingWeight = { Again: 1, Hard: 2, Good: 3, Easy: 4 };
  const sortedLatestWeak = [...latestByProblem.values()].sort((a, b) => {
    const ratingDiff =
      (ratingWeight[a.rating] ?? 3) - (ratingWeight[b.rating] ?? 3);
    if (ratingDiff !== 0) return ratingDiff;
    const timeDiff = (b.timeTakenMinutes ?? 0) - (a.timeTakenMinutes ?? 0);
    if (timeDiff !== 0) return timeDiff;
    return new Date(b.attemptedAt) - new Date(a.attemptedAt);
  });

  // Preserve any weakest targets already re-attempted in this weekly session.
  const storedTargets = sessionDoc?.weakestTargets || [];
  const completedTargets = storedTargets.filter((t) => Boolean(t.reattemptedAt));
  const completedIdSet = new Set(
    completedTargets.map((t) => t.problemId.toString())
  );

  const completedProbDocs =
    completedIdSet.size > 0
      ? await Problem.find({ _id: { $in: [...completedIdSet] } })
          .select("title url platform topic pattern status fsrs")
          .lean()
      : [];
  const completedProbById = new Map(
    completedProbDocs.map((p) => [p._id.toString(), p])
  );

  const weakestProblems = [];
  const persistedTargetsPayload = [];

  for (const target of completedTargets.slice(0, 2)) {
    const pid = target.problemId.toString();
    const liveProb = completedProbById.get(pid);
    if (!liveProb) continue;

    persistedTargetsPayload.push({
      problemId: liveProb._id,
      initialRating: target.initialRating || target.reattemptRating,
      initialTimeMinutes:
        target.initialTimeMinutes ?? target.reattemptTimeMinutes ?? 0,
      initialAttemptedAt: target.initialAttemptedAt ?? target.reattemptedAt,
      reattemptedAt: target.reattemptedAt,
      reattemptRating: target.reattemptRating,
      reattemptTimeMinutes: target.reattemptTimeMinutes,
    });

    weakestProblems.push({
      problemId: liveProb._id,
      title: liveProb.title,
      url: liveProb.url,
      platform: liveProb.platform,
      topic: liveProb.topic,
      pattern: liveProb.pattern,
      rating: target.reattemptRating || latestByProblem.get(pid)?.rating || "Good",
      timeTakenMinutes:
        target.reattemptTimeMinutes ??
        latestByProblem.get(pid)?.timeTakenMinutes ??
        0,
      attemptedAt: target.reattemptedAt,
      initialRating: target.initialRating,
      initialTimeMinutes: target.initialTimeMinutes,
      nextReviewDate: liveProb.fsrs?.due ?? null,
      status: liveProb.status,
      reps: liveProb.fsrs?.reps ?? 0,
      reattemptedInSession: true,
    });
  }

  for (const log of sortedLatestWeak) {
    if (weakestProblems.length >= 2) break;
    const pid = log.problemId._id.toString();
    if (completedIdSet.has(pid)) continue;

    persistedTargetsPayload.push({
      problemId: log.problemId._id,
      initialRating: log.rating,
      initialTimeMinutes: log.timeTakenMinutes ?? 0,
      initialAttemptedAt: log.attemptedAt,
      reattemptedAt: null,
      reattemptRating: "",
      reattemptTimeMinutes: null,
    });

    weakestProblems.push({
      problemId: log.problemId._id,
      title: log.problemId.title,
      url: log.problemId.url,
      platform: log.problemId.platform,
      topic: log.problemId.topic,
      pattern: log.problemId.pattern,
      rating: log.rating,
      timeTakenMinutes: log.timeTakenMinutes,
      attemptedAt: log.attemptedAt,
      initialRating: log.rating,
      initialTimeMinutes: log.timeTakenMinutes,
      nextReviewDate: log.problemId.fsrs?.due ?? null,
      status: log.problemId.status,
      reps: log.problemId.fsrs?.reps ?? 0,
      reattemptedInSession: false,
    });
  }

  // Persist current weakest target IDs so re-attempts from /history or /weekly stay tracked.
  if (persistedTargetsPayload.length > 0) {
    await WeeklySession.findOneAndUpdate(
      { weekKey },
      { $set: { weakestTargets: persistedTargetsPayload } },
      { upsert: true }
    );
  }

  // ── 4. Weekly summary stats (last 7 days) ───────────────────────────────
  const attemptsCount = validRecentLogs.length;
  const uniqueProblemsCount = latestByProblem.size;
  const avgTimeMinutes =
    attemptsCount > 0
      ? Math.round(
          validRecentLogs.reduce(
            (sum, l) => sum + (Number(l.timeTakenMinutes) || 0),
            0
          ) / attemptsCount
        )
      : 0;

  const blindAttempts = validRecentLogs.filter(
    (l) => typeof l.patternGuessCorrect === "boolean"
  );
  const blindCorrect = blindAttempts.filter(
    (l) => l.patternGuessCorrect === true
  ).length;
  const blindAccuracy =
    blindAttempts.length > 0
      ? Math.round((blindCorrect / blindAttempts.length) * 100)
      : null;

  const weeklyStats = {
    attemptsCount,
    uniqueProblemsCount,
    avgTimeMinutes,
    blindAccuracy,
    lessonsLoggedCount: recentLogs.length,
  };

  // ── 5. Patterns touched in the last 7 days ──────────────────────────────
  const touchedPatternNames = [
    ...new Set(
      validRecentLogs.map((l) => l.problemId.pattern).filter(Boolean)
    ),
  ];

  let patternsTouched = [];
  if (touchedPatternNames.length > 0) {
    const rawPatterns = await Pattern.find({
      name: { $in: touchedPatternNames },
    })
      .select(
        "_id name topic learned intuition constraintSignals javaTemplate theoryLinks"
      )
      .lean();

    patternsTouched = rawPatterns.map((p) => ({
      _id: p._id,
      name: p.name,
      topic: p.topic,
      learned: p.learned,
      intuition: p.intuition ?? "",
      constraintSignals: p.constraintSignals ?? "",
      javaTemplate: p.javaTemplate ?? "",
      theoryLinks: dedupeTheoryLinks(p.theoryLinks),
    }));
  }

  // ── 6. Serialize persisted weekly session state ─────────────────────────
  const drillGuesses = {};
  for (const g of sessionDoc?.drillGuesses || []) {
    drillGuesses[g.problemId.toString()] = {
      guessedPattern: g.guessedPattern,
      correct: g.correct,
      revealed: true,
      answeredAt: g.answeredAt,
    };
  }

  const validRecentLogIds = new Set(recentLogs.map((l) => l._id.toString()));
  const reviewedRuleIds = (sessionDoc?.reviewedRuleIds || [])
    .map((id) => id.toString())
    .filter((id) => validRecentLogIds.has(id));

  return {
    weekStart: formatLocalDate(sevenDaysAgo),
    weekEnd: formatLocalDate(now),
    totalAttempts: attemptsCount,
    weeklyStats,
    patternsTouched,
    recentLogs,
    blindPatternDrill,
    drillHistory,
    drillStats,
    weakestProblems,
    weeklySession: {
      weekKey,
      drillProblemIds: nextDrillIds,
      activeDrillRoundId: sessionDoc?.activeDrillRoundId ?? null,
      drillGuesses,
      reviewedRuleIds,
    },
  };
}
