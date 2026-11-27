import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../app.js";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import AttemptLog from "../../models/AttemptLog.js";
import { saveMistakeBlog } from "../../services/blogService.js";
import {
  clearTestDb,
  connectTestDb,
  disconnectTestDb,
  setupTempBlogsDir,
  teardownTempBlogsDir,
} from "../integration/testSetup.js";

describe("Stage 7D: Backend Security, Injection, Path Traversal & Payload Limits", () => {
  let blogEnv;

  beforeAll(async () => {
    await connectTestDb();
    await Promise.all([Problem.syncIndexes(), Pattern.syncIndexes()]);
    blogEnv = await setupTempBlogsDir();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTempBlogsDir(blogEnv);
    await disconnectTestDb();
  });

  it("blocks malicious non-HTTP(S) URL schemes in POST /api/problems/gear1 (stored XSS defense)", async () => {
    const maliciousUrls = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
      "vbscript:msgbox(1)",
      "java\tscript:alert(1)",
    ];

    for (const url of maliciousUrls) {
      const res = await request(app).post("/api/problems/gear1").send({
        title: "XSS Bait",
        url,
        topic: "Stack & Queue",
        pattern: "Monotonic Stack",
      });

      expect(res.status, `URL "${url}" must be rejected with 400`).toBe(400);
      expect(typeof res.body.error).toBe("string");
    }

    expect(await Problem.countDocuments()).toBe(0);
  });

  it("resists MongoDB NoSQL operator injections across POST, PATCH, and GET query params", async () => {
    const pat = await Pattern.create({
      name: "Sliding Window",
      topic: "Arrays & Strings",
      learned: false,
    });
    const prob = await Problem.create({
      title: "Valid Problem",
      url: "https://leetcode.com/problems/valid-problem",
      platform: "leetcode",
      topic: "Arrays & Strings",
      pattern: "Sliding Window",
      gear: 2,
      track: "live",
      status: "learning",
    });
    const log = await AttemptLog.create({
      problemId: prob._id,
      timeTakenMinutes: 20,
      rating: "Good",
      whereStuck: "Missed edge index",
    });

    // 1. POST /api/problems/gear1 with operator objects
    for (const payload of [
      {
        title: { $ne: null },
        url: "https://leetcode.com/problems/two-sum",
        topic: "Arrays & Strings",
        pattern: "HashMap",
      },
      {
        title: "Operator Track",
        url: "https://leetcode.com/problems/two-sum",
        topic: "Arrays & Strings",
        pattern: "HashMap",
        track: { $gt: "" },
      },
      {
        title: "Operator URL",
        url: { $regex: ".*" },
        topic: "Arrays & Strings",
        pattern: "HashMap",
      },
    ]) {
      const res = await request(app).post("/api/problems/gear1").send(payload);
      expect(res.status).toBe(400);
    }

    // 2. POST /api/attempt with operator objects
    for (const payload of [
      { problemId: { $ne: null }, timeTakenMinutes: 10, rating: "Good" },
      { problemId: prob._id.toString(), timeTakenMinutes: 10, rating: { $gt: "" } },
      {
        problemId: prob._id.toString(),
        timeTakenMinutes: 10,
        rating: "Good",
        whereStuck: { $regex: ".*" },
      },
      {
        problemId: prob._id.toString(),
        timeTakenMinutes: 10,
        rating: "Good",
        guessedPattern: { $ne: "" },
      },
    ]) {
      const res = await request(app).post("/api/attempt").send(payload);
      expect(res.status).toBe(400);
    }

    // 3. PATCH /api/patterns/:id with operator objects
    for (const payload of [
      { learned: { $ne: false } },
      { intuition: { $gt: "" } },
      { javaTemplate: { $regex: ".*" } },
    ]) {
      const res = await request(app)
        .patch(`/api/patterns/${pat._id.toString()}`)
        .send(payload);
      expect(res.status).toBe(400);
    }

    // 4. GET /api/blogs with operator query params — must return 400 (never 500 or unfiltered dump)
    const blogInj1 = await request(app).get(
      "/api/blogs?topic[$ne]=x&search[$gt]=a"
    );
    expect(blogInj1.status).toBe(400);

    const blogInj2 = await request(app).get("/api/blogs?rating[$regex]=.*");
    expect(blogInj2.status).toBe(400);

    // Ensure AttemptLog count unchanged and pattern unchanged
    expect(await AttemptLog.countDocuments()).toBe(1);
    const untouchedPat = await Pattern.findById(pat._id).lean();
    expect(untouchedPat.learned).toBe(false);
    expect(untouchedPat.intuition).toBe("");
    expect(log._id).toBeTruthy();
  });

  it("defends GET /api/blogs/:attemptId against path traversal and outside symlinks", async () => {
    const prob = await Problem.create({
      title: "Traversal Guard",
      url: "https://leetcode.com/problems/traversal-guard",
      platform: "leetcode",
      topic: "Trees",
      pattern: "Trees DFS",
      gear: 2,
      track: "live",
      status: "learning",
    });

    const traversalLog = await AttemptLog.create({
      problemId: prob._id,
      timeTakenMinutes: 25,
      rating: "Hard",
      whereStuck: "Safe DB fallback reflection",
      patternSignal: "DFS post-order",
      ruleToRemember: "Validate containment strictly.",
      markdownFilePath: "../../../../etc/passwd",
    });

    // Case A: ../../../../etc/passwd
    const resA = await request(app).get(`/api/blogs/${traversalLog._id}`);
    expect(resA.status).toBe(200);
    expect(resA.body.markdown).toContain("# Traversal Guard");
    expect(resA.body.markdown).toContain("Safe DB fallback reflection");
    expect(resA.body.markdown).not.toContain("root:x:0:0");

    // Case B: ../package.json
    await AttemptLog.findByIdAndUpdate(traversalLog._id, {
      markdownFilePath: "../package.json",
    });
    const resB = await request(app).get(`/api/blogs/${traversalLog._id}`);
    expect(resB.status).toBe(200);
    expect(resB.body.markdown).toContain("# Traversal Guard");
    expect(resB.body.markdown).not.toContain('"vitest"');

    // Case C: Symlink inside BLOGS_DIR pointing outside BLOGS_DIR
    const outsideTarget = path.join(os.tmpdir(), `outside-secret-${Date.now()}.txt`);
    await fs.writeFile(outsideTarget, "TOP_SECRET_OUTSIDE_FILE", "utf-8");
    const symlinkName = "evil-link.md";
    const symlinkFull = path.join(blogEnv.tempDir, symlinkName);
    await fs.symlink(outsideTarget, symlinkFull);
    await AttemptLog.findByIdAndUpdate(traversalLog._id, {
      markdownFilePath: `mistake-blogs/${symlinkName}`,
    });

    try {
      const resC = await request(app).get(`/api/blogs/${traversalLog._id}`);
      expect(resC.status).toBe(200);
      expect(resC.body.markdown).toContain("# Traversal Guard");
      expect(resC.body.markdown).not.toContain("TOP_SECRET_OUTSIDE_FILE");
    } finally {
      await fs.rm(outsideTarget, { force: true });
    }
  });

  it("handles malformed JSON cleanly (400 JSON error) and persists 40KB reflection payloads safely", async () => {
    // 1. Raw broken JSON
    const badJsonRes = await request(app)
      .post("/api/attempt")
      .set("Content-Type", "application/json")
      .send("{ broken json");

    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers["content-type"]).toContain("application/json");
    expect(badJsonRes.body.error).toBe("Invalid JSON payload.");

    // 2. 40KB reflection text in whereStuck
    const prob = await Problem.create({
      title: "Large Note Test",
      url: "https://leetcode.com/problems/large-note-test",
      platform: "leetcode",
      topic: "Graphs",
      pattern: "Graph BFS",
      gear: 2,
      track: "backlog",
      status: "new",
    });

    const hugeNote = "BfsEdgeCase-".repeat(3450); // 41.4 KB (> 40 KiB)
    expect(Buffer.byteLength(hugeNote, "utf-8")).toBeGreaterThan(40 * 1024);

    const okRes = await request(app).post("/api/attempt").send({
      problemId: prob._id.toString(),
      timeTakenMinutes: 35,
      rating: "Hard",
      whereStuck: hugeNote,
      ruleToRemember: "Keep visited set marked before enqueueing.",
    });

    expect(okRes.status).toBe(201);
    const attemptId = okRes.body.attemptLog._id;
    expect(okRes.body.attemptLog.markdownFilePath).toMatch(/^mistake-blogs\//);

    const readBack = await request(app).get(`/api/blogs/${attemptId}`);
    expect(readBack.status).toBe(200);
    expect(readBack.body.attemptLog.whereStuck).toBe(hugeNote);
    expect(readBack.body.markdown).toContain(hugeNote);
    expect(saveMistakeBlog).toBeTypeOf("function");
  });
});
