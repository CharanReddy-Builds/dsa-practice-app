import mongoose from "mongoose";

const problemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    url: {
      type: String,
      unique: true,
      required: true,
      trim: true,
    },
    platform: {
      type: String,
      enum: [
        "leetcode",
        "gfg",
        "codingninjas",
        "interviewbit",
        "pepcoding",
        "spoj",
        "cses",
        "hackerrank",
        "other",
      ],
      default: "other",
    },
    topic: {
      type: String,
      required: true,
      trim: true,
    },
    pattern: {
      type: String,
      required: true,
      trim: true,
    },
    gear: {
      type: Number,
      enum: [1, 2],
      default: 2,
    },
    track: {
      type: String,
      enum: ["live", "backlog", "upcoming"],
      required: true,
    },
    status: {
      type: String,
      enum: ["new", "learning", "review", "mastered"],
      default: "new",
    },
    fsrs: {
      due: { type: Date, default: null },
      stability: { type: Number, default: 0 },
      difficulty: { type: Number, default: 0 },
      reps: { type: Number, default: 0 },
      lapses: { type: Number, default: 0 },
      state: { type: Number, default: 0 },
      last_review: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

problemSchema.index({ status: 1, "fsrs.due": 1 });
problemSchema.index({ status: 1, track: 1, gear: 1 });

export default mongoose.model("Problem", problemSchema);
