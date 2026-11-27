import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getBlogsDir,
  readMistakeBlogMarkdown,
  renderMistakeBlogMarkdown,
  saveMistakeBlog,
} from "../../services/blogService.js";

const SAMPLE_PROBLEM = {
  title: "Largest Rectangle in Histogram",
  topic: "Stack & Queue",
  pattern: "Monotonic Stack",
  platform: "leetcode",
  url: "https://leetcode.com/problems/largest-rectangle-in-histogram",
};

describe("blogService", () => {
  let tempDir;
  let prevBlogsDir;

  beforeEach(async () => {
    prevBlogsDir = process.env.BLOGS_DIR;
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "dsa-craft-blogs-"));
    process.env.BLOGS_DIR = tempDir;
  });

  afterEach(async () => {
    if (prevBlogsDir === undefined) {
      delete process.env.BLOGS_DIR;
    } else {
      process.env.BLOGS_DIR = prevBlogsDir;
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("uses temp BLOGS_DIR during tests and falls back cleanly when unset", () => {
    expect(getBlogsDir()).toBe(path.resolve(tempDir));
    delete process.env.BLOGS_DIR;
    expect(getBlogsDir().endsWith(`${path.sep}mistake-blogs`)).toBe(true);
  });

  it("does not write a file and returns null when reflection fields are empty or whitespace-only", async () => {
    const emptyResult = await saveMistakeBlog({
      problem: SAMPLE_PROBLEM,
      attemptLog: {
        attemptedAt: new Date("2026-11-27T10:00:00Z"),
        rating: "Good",
        timeTakenMinutes: 20,
        whereStuck: "",
        patternSignal: "   \t  ",
        ruleToRemember: "\n\n",
      },
    });

    expect(emptyResult).toBeNull();
    const files = await fs.readdir(tempDir);
    expect(files).toHaveLength(0);
  });

  it("creates a valid markdown file with metadata and reads it back safely", async () => {
    const attemptLog = {
      attemptedAt: new Date("2026-11-27T10:00:00Z"),
      rating: "Hard",
      timeTakenMinutes: 35,
      guessedPattern: "Sliding Window",
      patternGuessCorrect: false,
      whereStuck: "Missed right boundary width calculation.",
      patternSignal: "Need previous & next smaller element.",
      ruleToRemember: "Store increasing indices in stack and flush with 0.",
    };

    const relPath = await saveMistakeBlog({
      problem: SAMPLE_PROBLEM,
      attemptLog,
    });

    expect(relPath).toMatch(/^mistake-blogs\/2026-11-27_largest-rectangle-in-histogram\.md$/);

    const diskPath = path.join(tempDir, path.basename(relPath));
    const contents = await fs.readFile(diskPath, "utf-8");

    expect(contents).toContain("# Largest Rectangle in Histogram");
    expect(contents).toContain("- **Topic:** Stack & Queue");
    expect(contents).toContain("- **Pattern:** Monotonic Stack");
    expect(contents).toContain("- **Rating:** Hard");
    expect(contents).toContain("Missed (guessed: Sliding Window)");
    expect(contents).toContain("Missed right boundary width calculation.");
    expect(contents).toContain("Need previous & next smaller element.");
    expect(contents).toContain("Store increasing indices in stack and flush with 0.");

    const readBack = await readMistakeBlogMarkdown({
      problem: SAMPLE_PROBLEM,
      attemptLog: { ...attemptLog, markdownFilePath: relPath },
    });
    expect(readBack).toBe(contents);
  });

  it("sanitizes malicious, path-traversal, and oversized problem titles safely inside BLOGS_DIR", async () => {
    const uglyTitles = [
      "A/B Testing",
      "Sum <= K & 100%?!",
      "../../evil",
      "../../../..",
      `${"Very-Long-Problem-Title-".repeat(10)}End`,
    ];

    for (const title of uglyTitles) {
      const relPath = await saveMistakeBlog({
        problem: { ...SAMPLE_PROBLEM, title },
        attemptLog: {
          attemptedAt: new Date("2026-11-27T10:00:00Z"),
          rating: "Again",
          timeTakenMinutes: 40,
          ruleToRemember: `Rule for ${title}`,
        },
      });

      expect(relPath).toBeTruthy();
      expect(relPath).not.toContain("..");

      const filename = path.basename(relPath);
      const resolved = path.resolve(tempDir, filename);
      expect(resolved.startsWith(tempDir + path.sep)).toBe(true);
      expect(filename.length).toBeLessThanOrEqual(110);

      const content = await fs.readFile(resolved, "utf-8");
      expect(content).toContain(`Rule for ${title}`);
    }
  });

  it("handles same-day collisions without overwriting earlier notes", async () => {
    const first = await saveMistakeBlog({
      problem: SAMPLE_PROBLEM,
      attemptLog: {
        attemptedAt: new Date("2026-11-27T09:00:00Z"),
        rating: "Again",
        timeTakenMinutes: 40,
        patternGuessCorrect: true,
        ruleToRemember: "First rule of the day",
      },
    });

    const second = await saveMistakeBlog({
      problem: SAMPLE_PROBLEM,
      attemptLog: {
        attemptedAt: new Date("2026-11-27T16:00:00Z"),
        rating: "Good",
        timeTakenMinutes: 18,
        patternGuessCorrect: false,
        ruleToRemember: "Second rule of the day",
      },
    });

    expect(first).not.toBe(second);
    expect(second).toMatch(/-2\.md$/);

    const content1 = await fs.readFile(path.join(tempDir, path.basename(first)), "utf-8");
    const content2 = await fs.readFile(path.join(tempDir, path.basename(second)), "utf-8");
    expect(content1).toContain("First rule of the day");
    expect(content2).toContain("Second rule of the day");
  });

  it("rejects path traversal on readMistakeBlogMarkdown and falls back cleanly", async () => {
    const md = await readMistakeBlogMarkdown({
      problem: SAMPLE_PROBLEM,
      attemptLog: {
        attemptedAt: new Date("2026-11-27T10:00:00Z"),
        rating: "Good",
        timeTakenMinutes: 12,
        markdownFilePath: "../../etc/passwd",
        ruleToRemember: "Fallback content",
      },
    });

    expect(md).toBe(
      renderMistakeBlogMarkdown({
        problem: SAMPLE_PROBLEM,
        attemptLog: {
          attemptedAt: new Date("2026-11-27T10:00:00Z"),
          rating: "Good",
          timeTakenMinutes: 12,
          markdownFilePath: "../../etc/passwd",
          ruleToRemember: "Fallback content",
        },
      })
    );
  });

  it("falls back cleanly when markdownFilePath inside BLOGS_DIR was deleted from disk", async () => {
    const attemptLog = {
      attemptedAt: new Date("2026-11-27T10:00:00Z"),
      rating: "Good",
      timeTakenMinutes: 12,
      markdownFilePath: "mistake-blogs/2026-11-27_missing-note.md",
      ruleToRemember: "Rendered fallback rule",
    };

    const md = await readMistakeBlogMarkdown({
      problem: SAMPLE_PROBLEM,
      attemptLog,
    });

    expect(md).toContain("Rendered fallback rule");
  });
});
