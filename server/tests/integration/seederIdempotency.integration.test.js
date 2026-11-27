import path from "path";
import { fileURLToPath } from "url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import { SKIP_FOLDERS, seedBookmarksIntoDb } from "../../scripts/seedBookmarks.js";
import { clearTestDb, connectTestDb, disconnectTestDb } from "./testSetup.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REAL_BOOKMARKS_PATH = path.resolve(
  __dirname,
  "..",
  "..",
  "data",
  "bookmarks_26_11_2026.html"
);

describe("Stage 7B: Real Bookmarks Seeder Idempotency (dsa_craft_test)", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("seeds real bookmarks_26_11_2026.html twice with zero duplicates and skips C++/Core folders", async () => {
    const run1 = await seedBookmarksIntoDb(REAL_BOOKMARKS_PATH);
    expect(run1.patternsCreated).toBeGreaterThan(50);
    expect(run1.problemsUpserted).toBeGreaterThan(500);

    const countProblems1 = await Problem.countDocuments();
    const countPatterns1 = await Pattern.countDocuments();
    expect(countProblems1).toBeGreaterThan(500);
    expect(countPatterns1).toBeGreaterThan(50);

    // Second run must be strictly idempotent
    const run2 = await seedBookmarksIntoDb(REAL_BOOKMARKS_PATH);
    expect(run2.patternsCreated).toBe(0);

    const countProblems2 = await Problem.countDocuments();
    const countPatterns2 = await Pattern.countDocuments();
    expect(countProblems2).toBe(countProblems1);
    expect(countPatterns2).toBe(countPatterns1);

    // Java-only filter verification
    const allPatterns = await Pattern.find().select("topic name -_id").lean();
    const allProblems = await Problem.find().select("topic track gear status -_id").lean();

    for (const pat of allPatterns) {
      expect(SKIP_FOLDERS.has(pat.topic.toLowerCase())).toBe(false);
    }

    const validTracks = new Set(["live", "backlog", "upcoming"]);
    for (const prob of allProblems) {
      expect(SKIP_FOLDERS.has(prob.topic.toLowerCase())).toBe(false);
      expect(validTracks.has(prob.track)).toBe(true);
      expect(prob.gear).toBe(2);
      expect(prob.status).toBe("new");
    }
  });
});
