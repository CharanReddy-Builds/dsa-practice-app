import fs from "fs/promises";
import os from "os";
import path from "path";
import mongoose from "mongoose";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import AttemptLog from "../../models/AttemptLog.js";
import DailyPlan from "../../models/DailyPlan.js";
import WeeklySession from "../../models/WeeklySession.js";
import DrillRound from "../../models/DrillRound.js";

export const TEST_MONGO_URI = "mongodb://127.0.0.1:27017/dsa_craft_test";

export async function connectTestDb() {
  if (!TEST_MONGO_URI.endsWith("/dsa_craft_test")) {
    throw new Error("Refusing to run integration tests against non-test DB.");
  }
  await mongoose.connect(TEST_MONGO_URI, { serverSelectionTimeoutMS: 2000 });
}

export async function clearTestDb() {
  if (mongoose.connection.readyState !== 1) return;
  await Promise.all([
    Pattern.deleteMany({}),
    Problem.deleteMany({}),
    AttemptLog.deleteMany({}),
    DailyPlan.deleteMany({}),
    WeeklySession.deleteMany({}),
    DrillRound.deleteMany({}),
  ]);
}

export async function disconnectTestDb() {
  await clearTestDb();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export async function setupTempBlogsDir() {
  const prevBlogsDir = process.env.BLOGS_DIR;
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "dsa-craft-int-blogs-"));
  process.env.BLOGS_DIR = tempDir;
  return { tempDir, prevBlogsDir };
}

export async function teardownTempBlogsDir({ tempDir, prevBlogsDir } = {}) {
  if (prevBlogsDir === undefined) {
    delete process.env.BLOGS_DIR;
  } else {
    process.env.BLOGS_DIR = prevBlogsDir;
  }
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}
