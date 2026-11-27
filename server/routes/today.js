/**
 * routes/today.js — GET /api/today
 *
 * Returns the daily 3-slot plan, or Sunday weekly revision data.
 * Query: ?sunday=true  — force weekly revision mode for testing.
 */

import { Router } from "express";
import { getTodayPlan } from "../services/queueService.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const forceSunday = req.query.sunday === "true";
    const plan = await getTodayPlan(new Date(), forceSunday);
    res.json(plan);
  } catch (err) {
    console.error("GET /api/today error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
