/**
 * routes/patterns.js — PATCH /api/patterns/:id
 *
 * Updates a Pattern's `learned`, `intuition`, `constraintSignals`,
 * or `javaTemplate` fields with strict input type validation.
 */

import { Router } from "express";
import mongoose from "mongoose";
import Pattern from "../models/Pattern.js";

const router = Router();

const STRING_FIELDS = new Set(["intuition", "constraintSignals", "javaTemplate"]);

router.patch("/:id", async (req, res) => {
  try {
    if (
      typeof req.params.id !== "string" ||
      !mongoose.isValidObjectId(req.params.id)
    ) {
      return res.status(400).json({ error: "Invalid pattern id." });
    }

    const body = req.body ?? {};
    const updates = {};

    if ("learned" in body) {
      if (typeof body.learned !== "boolean") {
        return res
          .status(400)
          .json({ error: "Field 'learned' must be a boolean." });
      }
      updates.learned = body.learned;
    }

    for (const field of STRING_FIELDS) {
      if (field in body) {
        if (typeof body[field] !== "string") {
          return res
            .status(400)
            .json({ error: `Field '${field}' must be a string.` });
        }
        updates[field] = body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        error:
          "No valid fields to update. Allowed: learned, intuition, constraintSignals, javaTemplate.",
      });
    }

    const pattern = await Pattern.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!pattern) {
      return res.status(404).json({ error: "Pattern not found." });
    }

    res.json({ pattern });
  } catch (err) {
    if (err.name === "CastError" || err.name === "ValidationError") {
      return res.status(400).json({ error: err.message });
    }
    console.error("PATCH /api/patterns/:id error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
