/**
 * seedBookmarks.js — Idempotent parser + MongoDB seeder
 *
 * Parses a Chrome bookmarks HTML export, classifies each link as a theory
 * resource or coding problem, then upserts Patterns and Problems into MongoDB.
 *
 * Usage:  node scripts/seedBookmarks.js
 */

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import * as cheerio from "cheerio";
import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import Pattern from "../models/Pattern.js";
import Problem from "../models/Problem.js";
import { detectPlatform, normalizeUrl } from "../utils/helpers.js";

export { detectPlatform, normalizeUrl };

// ── Resolve paths ──────────────────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const BOOKMARKS_PATH = resolve(
  __dirname,
  "..",
  "data",
  "bookmarks_26_11_2026.html"
);

// ── Constants ──────────────────────────────────────────────────────────────

/** Folders to skip entirely (Java-only filter). */
export const SKIP_FOLDERS = new Set([
  "stl c++",
  "c++ programming basics",
  "core subjects",
]);

/** Domains / path patterns that mark a URL as a theory resource. */
export const THEORY_PATTERNS = [
  (url) =>
    url.hostname === "programiz.com" || url.hostname.endsWith(".programiz.com"),
  (url) =>
    url.hostname === "cp-algorithms.com" ||
    url.hostname.endsWith(".cp-algorithms.com"),
  (url) =>
    url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com"),
  (url) =>
    url.hostname === "javatpoint.com" ||
    url.hostname.endsWith(".javatpoint.com"),
  (url) =>
    url.hostname === "enjoyalgorithms.com" ||
    url.hostname.endsWith(".enjoyalgorithms.com"),
  (url) =>
    url.hostname === "interviewkickstart.com" ||
    url.hostname.endsWith(".interviewkickstart.com"),
  (url) =>
    (url.hostname === "scaler.com" || url.hostname.endsWith(".scaler.com")) &&
    url.pathname.startsWith("/topics"),
  (url) =>
    (url.hostname === "geeksforgeeks.org" ||
      url.hostname.endsWith(".geeksforgeeks.org")) &&
    url.hostname !== "practice.geeksforgeeks.org",
];

/** Domain + path combos that mark a URL as a coding problem. */
export const PROBLEM_PATTERNS = [
  (url) =>
    (url.hostname === "leetcode.com" || url.hostname.endsWith(".leetcode.com")) &&
    url.pathname.includes("/problems"),
  (url) => url.hostname === "practice.geeksforgeeks.org",
  (url) =>
    url.hostname === "codingninjas.com" ||
    url.hostname.endsWith(".codingninjas.com"),
  (url) =>
    url.hostname === "interviewbit.com" && url.pathname.includes("/problems"),
  (url) =>
    url.hostname === "pepcoding.com" || url.hostname.endsWith(".pepcoding.com"),
  (url) => url.hostname === "spoj.com" || url.hostname.endsWith(".spoj.com"),
  (url) => url.hostname === "cses.fi" || url.hostname.endsWith(".cses.fi"),
  (url) =>
    url.hostname === "hackerrank.com" ||
    url.hostname.endsWith(".hackerrank.com"),
  (url) =>
    url.hostname === "lintcode.com" || url.hostname.endsWith(".lintcode.com"),
  (url) =>
    url.hostname === "codechef.com" || url.hostname.endsWith(".codechef.com"),
  (url) =>
    url.hostname === "codingbat.com" || url.hostname.endsWith(".codingbat.com"),
];

/** Topics that go into the `backlog` track. */
export const BACKLOG_TOPICS = new Set([
  "Getting Started",
  "Arrays & Strings",
  "Sorting Algorithms",
  "Binary Search",
  "Two Pointer Technique",
  "Recursion & Backtracking",
  "Bit Manipulation",
  "Linked List",
  "Number Theory",
]);

/**
 * Determine the track for a problem.
 *
 * - `live`    : Topic is "Stack & Queue" AND pattern is NOT "Doubly Ended Queue"
 * - `backlog` : Topic is in BACKLOG_TOPICS
 * - `upcoming`: Everything else
 */
export function assignTrack(topic, patternName, _title) {
  if (topic === "Stack & Queue") {
    if (patternName === "Doubly Ended Queue") return "upcoming";
    return "live";
  }
  if (BACKLOG_TOPICS.has(topic)) return "backlog";
  return "upcoming";
}

// ── Classification ─────────────────────────────────────────────────────────

export function classify(rawUrl, title) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return "unknown";
  }

  // Title-based override
  if (title && title.toLowerCase().includes("theory")) return "theory";

  for (const test of PROBLEM_PATTERNS) {
    if (test(parsed)) return "problem";
  }
  for (const test of THEORY_PATTERNS) {
    if (test(parsed)) return "theory";
  }

  return "unknown";
}

// ── HTML Bookmark Traversal ────────────────────────────────────────────────

/**
 * Walk the nested <DL> tree.  Each <DT> either holds an <H3> (a folder)
 * or an <A> (a bookmark link).  We track the folder path to derive
 * [Topic] -> [Pattern].
 */
export function walkBookmarks($, dlElement, folderPath, results, seenUrls) {
  const children = $(dlElement).children("dt");

  children.each((_i, dt) => {
    const h3 = $(dt).children("h3").first();
    if (h3.length) {
      const folderName = h3.text().trim();

      if (SKIP_FOLDERS.has(folderName.toLowerCase())) return;

      const nestedDl = $(dt).children("dl").first();
      if (nestedDl.length) {
        walkBookmarks(
          $,
          nestedDl,
          [...folderPath, folderName],
          results,
          seenUrls
        );
      }
      return;
    }

    const anchor = $(dt).children("a").first();
    if (!anchor.length) return;

    const rawUrl = anchor.attr("href");
    const title = anchor.text().trim();
    if (!rawUrl || !title) return;

    const normalized = normalizeUrl(rawUrl);

    if (seenUrls.has(normalized)) return;
    seenUrls.add(normalized);

    let relevantPath = folderPath;
    const dsaIdx = folderPath.findIndex(
      (f) =>
        f.toLowerCase().includes("dsa sheet") ||
        f.toLowerCase().includes("dsa craft")
    );
    if (dsaIdx !== -1) {
      relevantPath = folderPath.slice(dsaIdx + 1);
    }

    if (relevantPath.length < 2) {
      if (relevantPath.length === 1) {
        results.push({
          title,
          url: normalized,
          topic: relevantPath[0],
          pattern: relevantPath[0],
          folderPath,
        });
      }
      return;
    }

    const topic = relevantPath[0];
    const pattern = relevantPath[1];
    results.push({ title, url: normalized, topic, pattern, folderPath });
  });
}

/**
 * Parse raw Chrome bookmark HTML into deduplicated, Java-filtered entries.
 * Pure helper safe for unit testing without touching MongoDB or disk.
 */
export function parseBookmarksHtml(html) {
  const $ = cheerio.load(html);
  const seenUrls = new Set();
  const results = [];
  const rootDl = $("dl").first();
  if (rootDl.length) {
    walkBookmarks($, rootDl, [], results, seenUrls);
  }
  return results;
}

// ── Main Seeder ────────────────────────────────────────────────────────────

/**
 * Seed parsed Patterns & Problems idempotently into the active Mongoose connection.
 * Safe for integration tests against an already-connected test database.
 */
export async function seedBookmarksIntoDb(bookmarksPath = BOOKMARKS_PATH) {
  let html;
  try {
    html = readFileSync(bookmarksPath, "utf-8");
  } catch {
    throw new Error(`Could not read bookmarks file at: ${bookmarksPath}`);
  }

  const results = parseBookmarksHtml(html);

  const stats = {
    parsedLinks: results.length,
    patternsCreated: 0,
    patternsUpdated: 0,
    problemsUpserted: 0,
    theoryLinksAttached: 0,
    skipped: 0,
    byTrack: { live: 0, backlog: 0, upcoming: 0 },
  };

  const theoryByPattern = new Map();
  const problemsToUpsert = [];

  for (const entry of results) {
    const kind = classify(entry.url, entry.title);

    if (kind === "theory") {
      const key = entry.pattern;
      if (!theoryByPattern.has(key)) {
        theoryByPattern.set(key, { topic: entry.topic, links: [] });
      }
      theoryByPattern.get(key).links.push({
        title: entry.title,
        url: entry.url,
      });
      stats.theoryLinksAttached++;
    } else if (kind === "problem") {
      problemsToUpsert.push(entry);
    } else {
      stats.skipped++;
    }
  }

  const allPatterns = new Map();
  for (const [name, data] of theoryByPattern) {
    allPatterns.set(name, data.topic);
  }
  for (const p of problemsToUpsert) {
    if (!allPatterns.has(p.pattern)) {
      allPatterns.set(p.pattern, p.topic);
    }
  }

  for (const [name, topic] of allPatterns) {
    const theoryLinks = theoryByPattern.get(name)?.links || [];

    const result = await Pattern.findOneAndUpdate(
      { name },
      {
        $setOnInsert: { name, topic, learned: false },
        $addToSet: { theoryLinks: { $each: theoryLinks } },
      },
      { upsert: true, new: true, includeResultMetadata: true }
    );

    if (result?.lastErrorObject?.upserted) {
      stats.patternsCreated++;
    } else {
      stats.patternsUpdated++;
    }
  }

  for (const entry of problemsToUpsert) {
    let parsedUrl;
    try {
      parsedUrl = new URL(entry.url);
    } catch {
      continue;
    }

    const platform = detectPlatform(parsedUrl.hostname);
    const track = assignTrack(entry.topic, entry.pattern, entry.title);

    await Problem.findOneAndUpdate(
      { url: entry.url },
      {
        $setOnInsert: {
          title: entry.title,
          url: entry.url,
          platform,
          topic: entry.topic,
          pattern: entry.pattern,
          gear: 2,
          track,
          status: "new",
          fsrs: {
            due: null,
            stability: 0,
            difficulty: 0,
            reps: 0,
            lapses: 0,
            state: 0,
            last_review: null,
          },
        },
      },
      { upsert: true, new: true }
    );

    stats.problemsUpserted++;
    stats.byTrack[track]++;
  }

  return stats;
}

async function seed() {
  dotenv.config({ path: resolve(__dirname, "..", ".env") });
  await connectDB();

  let stats;
  try {
    stats = await seedBookmarksIntoDb(BOOKMARKS_PATH);
  } catch (err) {
    console.error(`\n❌  ${err.message}\n`);
    console.error("   Place your Chrome bookmarks export there and re-run.\n");
    process.exit(1);
  }

  console.log(`\n📄  Parsed ${stats.parsedLinks} unique links from bookmarks.\n`);

  console.log("┌────────────────────────────────────────────────────┐");
  console.log("│           🌱  SEED SUMMARY                        │");
  console.log("├────────────────────────────────────────────────────┤");
  console.log(`│  Patterns created     : ${String(stats.patternsCreated).padStart(6)}                   │`);
  console.log(`│  Patterns updated     : ${String(stats.patternsUpdated).padStart(6)}                   │`);
  console.log(`│  Problems upserted    : ${String(stats.problemsUpserted).padStart(6)}                   │`);
  console.log(`│  Theory links attached: ${String(stats.theoryLinksAttached).padStart(6)}                   │`);
  console.log(`│  Skipped (unknown)    : ${String(stats.skipped).padStart(6)}                   │`);
  console.log("├────────────────────────────────────────────────────┤");
  console.log("│  Track breakdown:                                  │");
  console.log(`│    🟢 live            : ${String(stats.byTrack.live).padStart(6)}                   │`);
  console.log(`│    🟡 backlog         : ${String(stats.byTrack.backlog).padStart(6)}                   │`);
  console.log(`│    🔵 upcoming        : ${String(stats.byTrack.upcoming).padStart(6)}                   │`);
  console.log("└────────────────────────────────────────────────────┘");

  await mongoose.disconnect();
  console.log("\n✅ Done. MongoDB disconnected.\n");
}

const isDirectRun =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  seed().catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exit(1);
  });
}
