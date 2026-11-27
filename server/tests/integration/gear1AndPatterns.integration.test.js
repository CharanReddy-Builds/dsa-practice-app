import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../app.js";
import Pattern from "../../models/Pattern.js";
import Problem from "../../models/Problem.js";
import { clearTestDb, connectTestDb, disconnectTestDb } from "./testSetup.js";

describe("Stage 7B: Gear 1 & Patterns HTTP API", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it("POST /api/problems/gear1 creates problem, auto-detects platform, sets gear=1, and upserts Pattern", async () => {
    const lcRes = await request(app)
      .post("/api/problems/gear1")
      .send({
        title: "Valid Parentheses",
        url: "https://leetcode.com/problems/valid-parentheses/",
        topic: "Stack & Queue",
        pattern: "Parenthesis Matching",
        track: "live",
      });

    expect(lcRes.status).toBe(201);
    expect(lcRes.body.problem.platform).toBe("leetcode");
    expect(lcRes.body.problem.gear).toBe(1);
    expect(lcRes.body.problem.track).toBe("live");
    expect(lcRes.body.problem.url).toBe("https://leetcode.com/problems/valid-parentheses");
    expect(lcRes.body.pattern.name).toBe("Parenthesis Matching");
    expect(lcRes.body.pattern.learned).toBe(false);

    const gfgRes = await request(app)
      .post("/api/problems/gear1")
      .send({
        title: "Sort a Stack",
        url: "https://practice.geeksforgeeks.org/problems/sort-a-stack/1",
        topic: "Stack & Queue",
        pattern: "Parenthesis Matching", // existing pattern should not duplicate
        track: "live",
      });

    expect(gfgRes.status).toBe(201);
    expect(gfgRes.body.problem.platform).toBe("gfg");
    expect(await Pattern.countDocuments()).toBe(1);
    expect(await Problem.countDocuments()).toBe(2);
  });

  it("POST /api/problems/gear1 rejects duplicate URLs including trailing slash & #fragment variants with 409", async () => {
    await request(app).post("/api/problems/gear1").send({
      title: "Valid Parentheses",
      url: "https://leetcode.com/problems/valid-parentheses",
      topic: "Stack & Queue",
      pattern: "Parenthesis Matching",
      track: "live",
    });

    const dupSlash = await request(app).post("/api/problems/gear1").send({
      title: "Valid Parentheses Trailing Slash",
      url: "https://leetcode.com/problems/valid-parentheses/",
      topic: "Stack & Queue",
      pattern: "Parenthesis Matching",
      track: "live",
    });
    expect(dupSlash.status).toBe(409);
    expect(dupSlash.body.error).toMatch(/already exists/i);

    const dupHash = await request(app).post("/api/problems/gear1").send({
      title: "Valid Parentheses Hash",
      url: "https://leetcode.com/problems/valid-parentheses/#description",
      topic: "Stack & Queue",
      pattern: "Parenthesis Matching",
      track: "live",
    });
    expect(dupHash.status).toBe(409);
    expect(await Problem.countDocuments()).toBe(1);
  });

  it("POST /api/problems/gear1 returns 400 Bad Request on missing, malformed, or invalid inputs", async () => {
    const cases = [
      { url: "https://leetcode.com/problems/a", topic: "T", pattern: "P" }, // missing title
      { title: "Missing Url", topic: "T", pattern: "P" },
      { title: "Bad Url", url: "not-a-valid-url", topic: "T", pattern: "P" },
      { title: "FTP Url", url: "ftp://leetcode.com/problems/a", topic: "T", pattern: "P" },
      {
        title: "Bad Track",
        url: "https://leetcode.com/problems/a",
        topic: "T",
        pattern: "P",
        track: "invalid_track",
      },
    ];

    for (const payload of cases) {
      const res = await request(app).post("/api/problems/gear1").send(payload);
      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    }
  });

  it("PATCH /api/patterns/:id updates playbook fields and handles invalid IDs, bad types, and missing IDs with 400/404", async () => {
    const pat = await Pattern.create({
      name: "Monotonic Stack",
      topic: "Stack & Queue",
      learned: false,
    });

    const patchRes = await request(app)
      .patch(`/api/patterns/${pat._id}`)
      .send({
        learned: true,
        intuition: "Maintain increasing/decreasing order",
        constraintSignals: "Next greater or smaller element",
        javaTemplate: "Deque<Integer> st = new ArrayDeque<>();",
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.pattern.learned).toBe(true);
    expect(patchRes.body.pattern.intuition).toBe("Maintain increasing/decreasing order");
    expect(patchRes.body.pattern.constraintSignals).toBe("Next greater or smaller element");
    expect(patchRes.body.pattern.javaTemplate).toBe("Deque<Integer> st = new ArrayDeque<>();");

    const fromDb = await Pattern.findById(pat._id).lean();
    expect(fromDb.learned).toBe(true);
    expect(fromDb.javaTemplate).toBe("Deque<Integer> st = new ArrayDeque<>();");

    // Malformed ObjectId -> 400 (never 500 CastError)
    const badIdRes = await request(app)
      .patch("/api/patterns/not-an-id")
      .send({ learned: true });
    expect(badIdRes.status).toBe(400);

    // Non-existent valid ObjectId -> 404
    const fakeId = new mongoose.Types.ObjectId();
    const notFoundRes = await request(app)
      .patch(`/api/patterns/${fakeId}`)
      .send({ learned: true });
    expect(notFoundRes.status).toBe(404);

    // Invalid body (no allowed fields) -> 400
    const emptyBodyRes = await request(app).patch(`/api/patterns/${pat._id}`).send({});
    expect(emptyBodyRes.status).toBe(400);

    // Type torture on PATCH -> must return 400, NOT 500 CastError
    const badTypeRes = await request(app)
      .patch(`/api/patterns/${pat._id}`)
      .send({ learned: "definitely-not-a-boolean" });
    expect(badTypeRes.status).toBe(400);
  });

  it("GET /api/problems/patterns-list returns sorted unique pattern names", async () => {
    await Pattern.create([
      { name: "Two Pointers", topic: "Two Pointer Technique" },
      { name: "Binary Search", topic: "Binary Search" },
      { name: "Sliding Window", topic: "Arrays & Strings" },
    ]);

    const res = await request(app).get("/api/problems/patterns-list");
    expect(res.status).toBe(200);
    expect(res.body.patterns).toEqual([
      "Binary Search",
      "Sliding Window",
      "Two Pointers",
    ]);
  });
});
