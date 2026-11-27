/**
 * app.js — Configured Express application for DSA Craft Engine.
 *
 * Exported cleanly without calling connectDB() or app.listen() so HTTP
 * integration tests can mount supertest(app) against an isolated test DB.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import cors from "cors";

import todayRoutes from "./routes/today.js";
import roadmapRoutes from "./routes/roadmap.js";
import patternRoutes from "./routes/patterns.js";
import attemptRoutes from "./routes/attempt.js";
import blogRoutes from "./routes/blogs.js";
import problemRoutes from "./routes/problems.js";
import historyRoutes from "./routes/history.js";
import weeklyRoutes from "./routes/weekly.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, "..", "client", "dist");
const clientIndexHtml = path.join(clientDistPath, "index.html");

const app = express();

// ── Middleware ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: "256kb" }));

// ── Health check ───────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ── Routes ─────────────────────────────────────────────────────────────────
app.use("/api/today", todayRoutes);
app.use("/api/roadmap", roadmapRoutes);
app.use("/api/patterns", patternRoutes);
app.use("/api/attempt", attemptRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/problems", problemRoutes);
app.use("/api/history", historyRoutes);
app.use("/api/weekly", weeklyRoutes);

// ── Static Production Frontend + SPA Fallback ──────────────────────────────
if (fs.existsSync(clientDistPath) && fs.existsSync(clientIndexHtml)) {
  app.use(express.static(clientDistPath));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api")) {
      return res.sendFile(clientIndexHtml);
    }
    return next();
  });
}

// ── JSON & Payload Error Handler ───────────────────────────────────────────
app.use((err, _req, res, next) => {
  if (
    err?.type === "entity.parse.failed" ||
    (err instanceof SyntaxError && err.status === 400 && "body" in err)
  ) {
    return res.status(400).json({ error: "Invalid JSON payload." });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: "Request payload too large." });
  }
  return next(err);
});

export default app;
