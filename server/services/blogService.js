/**
 * blogService.js — Exports reflection notes from AttemptLogs to local Markdown
 *                  files under <project-root>/mistake-blogs/ (or BLOGS_DIR)
 *                  and reads them back safely.
 */

import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { formatLocalDate } from "../utils/helpers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_BLOGS_DIR = path.join(PROJECT_ROOT, "mistake-blogs");
export const BLOGS_DIR = DEFAULT_BLOGS_DIR;

/** Resolve active blogs directory, honoring process.env.BLOGS_DIR when set. */
export function getBlogsDir() {
  return process.env.BLOGS_DIR
    ? path.resolve(process.env.BLOGS_DIR)
    : DEFAULT_BLOGS_DIR;
}

/** Returns true if the attempt contains any non-empty reflection note. */
export function hasReflectionContent(attemptLog = {}) {
  return Boolean(
    attemptLog.whereStuck?.trim() ||
      attemptLog.patternSignal?.trim() ||
      attemptLog.ruleToRemember?.trim()
  );
}

/** Converts a problem title into a safe, concise filename slug. */
export function slugifyTitle(title) {
  const slug = String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return slug || "problem";
}

/** Format the blind pattern guess metadata value cleanly. */
function formatBlindGuess(attemptLog) {
  if (attemptLog.patternGuessCorrect === true) {
    return attemptLog.guessedPattern?.trim()
      ? `Correct (${attemptLog.guessedPattern.trim()})`
      : "Correct";
  }
  if (attemptLog.patternGuessCorrect === false) {
    return attemptLog.guessedPattern?.trim()
      ? `Missed (guessed: ${attemptLog.guessedPattern.trim()})`
      : "Missed";
  }
  return "N/A";
}

/**
 * Render clean Markdown for a problem + attempt reflection.
 * Used both when writing files to disk and as a fallback in GET /api/blogs/:attemptId.
 */
export function renderMistakeBlogMarkdown({ problem, attemptLog }) {
  const dateStr = formatLocalDate(attemptLog.attemptedAt || new Date());
  const title = problem?.title || "Untitled Problem";
  const whereStuck = attemptLog.whereStuck?.trim() || "_None noted._";
  const patternSignal = attemptLog.patternSignal?.trim() || "_None noted._";
  const ruleToRemember = attemptLog.ruleToRemember?.trim() || "_None noted._";

  return [
    `# ${title}`,
    "",
    `- **Date:** ${dateStr}`,
    `- **Topic:** ${problem?.topic || "Unknown"}`,
    `- **Pattern:** ${problem?.pattern || "Unknown"}`,
    `- **Platform:** ${problem?.platform || "other"}`,
    `- **URL:** ${problem?.url || "N/A"}`,
    `- **Time Taken (mins):** ${attemptLog.timeTakenMinutes ?? "N/A"}`,
    `- **Rating:** ${attemptLog.rating || "N/A"}`,
    `- **Blind Pattern Guess:** ${formatBlindGuess(attemptLog)}`,
    "",
    "## Where I Got Stuck",
    "",
    whereStuck,
    "",
    "## The Pattern Signal (Aha Moment)",
    "",
    patternSignal,
    "",
    "## Rule to Remember",
    "",
    ruleToRemember,
    "",
  ].join("\n");
}

/**
 * Write a mistake blog Markdown file inside `getBlogsDir()`.
 * Only writes if at least one of `whereStuck`, `patternSignal`, or `ruleToRemember`
 * is non-empty. Handles same-day collisions by appending `-2`, `-3`, etc.
 *
 * @returns {Promise<string|null>} Relative path (e.g. `mistake-blogs/2026-11-26_foo.md`) or null.
 */
export async function saveMistakeBlog({ problem, attemptLog }) {
  if (!hasReflectionContent(attemptLog)) {
    return null;
  }

  const blogsDir = getBlogsDir();
  await fs.mkdir(blogsDir, { recursive: true });

  const dateStr = formatLocalDate(attemptLog.attemptedAt || new Date());
  const baseName = `${dateStr}_${slugifyTitle(problem?.title)}`;
  const markdown = renderMistakeBlogMarkdown({ problem, attemptLog });

  let suffix = 1;
  while (true) {
    const filename =
      suffix === 1 ? `${baseName}.md` : `${baseName}-${suffix}.md`;
    const fullPath = path.resolve(blogsDir, filename);

    if (!fullPath.startsWith(blogsDir + path.sep)) {
      throw new Error("Resolved blog path escapes configured blogs directory.");
    }

    try {
      await fs.writeFile(fullPath, markdown, { encoding: "utf-8", flag: "wx" });
      return path.posix.join("mistake-blogs", filename);
    } catch (err) {
      if (err.code === "EEXIST") {
        suffix++;
        continue;
      }
      throw err;
    }
  }
}

/**
 * Read the raw Markdown file from disk for an AttemptLog, falling back
 * to generating it from DB fields if missing or moved.
 */
export async function readMistakeBlogMarkdown({ problem, attemptLog }) {
  if (attemptLog?.markdownFilePath) {
    const rawPath = String(attemptLog.markdownFilePath);
    if (!rawPath.includes("\0") && !path.isAbsolute(rawPath)) {
      const blogsDir = path.resolve(getBlogsDir());
      const relative = rawPath.replace(/^mistake-blogs[/\\]/, "");
      const resolved = path.resolve(blogsDir, relative);

      if (resolved.startsWith(blogsDir + path.sep)) {
        try {
          const [realBlogsDir, realResolved] = await Promise.all([
            fs.realpath(blogsDir),
            fs.realpath(resolved),
          ]);
          if (realResolved.startsWith(realBlogsDir + path.sep)) {
            return await fs.readFile(realResolved, "utf-8");
          }
        } catch {
          // File missing, outside blogsDir, or broken symlink; fall back cleanly.
        }
      }
    }
  }

  return renderMistakeBlogMarkdown({ problem, attemptLog });
}
