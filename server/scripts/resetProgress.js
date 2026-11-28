/**
 * resetProgress.js — Clean-slate Day 1 reset on the primary MongoDB database.
 *
 * Deletes AttemptLogs, WeeklySessions, DrillRounds, dummy Gear 1 Problems, and
 * test Markdown files under <project-root>/mistake-blogs/, while preserving all
 * seeded Gear 2 Problems and Pattern definitions + theoryLinks.
 *
 * Requires explicit `--confirm` flag to execute:
 *   node scripts/resetProgress.js --confirm
 */

import fs from "fs/promises";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import AttemptLog from "../models/AttemptLog.js";
import DailyPlan from "../models/DailyPlan.js";
import DrillRound from "../models/DrillRound.js";
import Pattern from "../models/Pattern.js";
import Problem from "../models/Problem.js";
import WeeklySession from "../models/WeeklySession.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const SERVER_ROOT = resolve(__dirname, "..");
const PROJECT_ROOT = resolve(SERVER_ROOT, "..");
const BLOGS_DIR = join(PROJECT_ROOT, "mistake-blogs");

const EMPTY_FSRS = {
  due: null,
  stability: 0,
  difficulty: 0,
  reps: 0,
  lapses: 0,
  state: 0,
  last_review: null,
};

async function resetMistakeBlogsDir(blogsDir) {
  await fs.mkdir(blogsDir, { recursive: true });
  const entries = await fs.readdir(blogsDir);
  let deletedMdCount = 0;

  for (const name of entries) {
    if (name.endsWith(".md")) {
      await fs.rm(join(blogsDir, name), { force: true });
      deletedMdCount++;
    }
  }

  await fs.writeFile(join(blogsDir, ".gitkeep"), "", "utf-8");

  const remainingEntries = await fs.readdir(blogsDir);
  const remainingMdCount = remainingEntries.filter((n) =>
    n.endsWith(".md")
  ).length;

  return { deletedMdCount, remainingMdCount };
}

async function run() {
  if (!process.argv.includes("--confirm")) {
    console.error(
      "\n⚠️  Refusing to reset database without explicit confirmation."
    );
    console.error("   Run with:  node scripts/resetProgress.js --confirm\n");
    process.exit(1);
  }

  dotenv.config({ path: resolve(SERVER_ROOT, ".env") });
  await connectDB();

  const dbName = mongoose.connection.name;
  console.log(`\n🧹 Resetting progress on database "${dbName}"...`);

  // 1. Delete all AttemptLog, DailyPlan, WeeklySession, and DrillRound documents
  const [attemptDel, , sessionDel, drillDel] = await Promise.all([
    AttemptLog.deleteMany({}),
    DailyPlan.deleteMany({}),
    WeeklySession.deleteMany({}),
    DrillRound.deleteMany({}),
  ]);

  // 2. Delete dummy gear: 1 problems added during manual testing (keep gear: 2)
  const gear1Del = await Problem.deleteMany({ gear: 1 });

  // 3. Reset all remaining Problem documents cleanly to 'new' + empty FSRS
  await Problem.updateMany(
    {},
    {
      $set: {
        status: "new",
        fsrs: EMPTY_FSRS,
      },
    }
  );

  // 4. Reset Pattern progress fields while preserving all mentor theoryLinks
  await Pattern.updateMany(
    {},
    {
      $set: {
        learned: false,
        intuition: "",
        constraintSignals: "",
        javaTemplate: "",
      },
    }
  );

  // 5. Remove dummy test .md files in mistake-blogs/ and ensure .gitkeep exists
  const { deletedMdCount, remainingMdCount } =
    await resetMistakeBlogsDir(BLOGS_DIR);

  // 6. Query final verification counts directly from DB
  const [
    totalProblems,
    newProblems,
    totalPatterns,
    unlearnedPatterns,
    attemptLogCount,
    weeklySessionCount,
    drillRoundCount,
  ] = await Promise.all([
    Problem.countDocuments(),
    Problem.countDocuments({ status: "new" }),
    Pattern.countDocuments(),
    Pattern.countDocuments({ learned: false }),
    AttemptLog.countDocuments(),
    WeeklySession.countDocuments(),
    DrillRound.countDocuments(),
  ]);

  console.log("\n┌──────────────────────────────────────────────────────┐");
  console.log("│           🧼  CLEAN SLATE RESET SUMMARY              │");
  console.log("├──────────────────────────────────────────────────────┤");
  console.log(
    `│  Database               : ${String(dbName).padStart(26)} │`
  );
  console.log(
    `│  AttemptLogs deleted    : ${String(attemptDel.deletedCount).padStart(26)} │`
  );
  console.log(
    `│  WeeklySessions deleted : ${String(sessionDel.deletedCount).padStart(26)} │`
  );
  console.log(
    `│  DrillRounds deleted    : ${String(drillDel.deletedCount).padStart(26)} │`
  );
  console.log(
    `│  Dummy Gear 1 deleted   : ${String(gear1Del.deletedCount).padStart(26)} │`
  );
  console.log(
    `│  Test .md deleted       : ${String(deletedMdCount).padStart(26)} │`
  );
  console.log("├──────────────────────────────────────────────────────┤");
  console.log(
    `│  Total Problems         : ${String(totalProblems).padStart(26)} │`
  );
  console.log(
    `│  Problems (status=new)  : ${String(newProblems).padStart(26)} │`
  );
  console.log(
    `│  Total Patterns         : ${String(totalPatterns).padStart(26)} │`
  );
  console.log(
    `│  Patterns (learned=no)  : ${String(unlearnedPatterns).padStart(26)} │`
  );
  console.log(
    `│  AttemptLog count       : ${String(attemptLogCount).padStart(26)} │`
  );
  console.log(
    `│  WeeklySession count    : ${String(weeklySessionCount).padStart(26)} │`
  );
  console.log(
    `│  DrillRound count       : ${String(drillRoundCount).padStart(26)} │`
  );
  console.log(
    `│  .md files in blogs dir : ${String(remainingMdCount).padStart(26)} │`
  );
  console.log("└──────────────────────────────────────────────────────┘\n");

  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error("❌ Reset failed:", err);
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  process.exit(1);
});
