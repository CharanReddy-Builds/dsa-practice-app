import mongoose from "mongoose";

const drillRoundEntrySchema = new mongoose.Schema(
  {
    problemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Problem",
      required: true,
    },
    title: { type: String, required: true, trim: true },
    topic: { type: String, default: "", trim: true },
    platform: { type: String, default: "other" },
    guessedPattern: { type: String, required: true, trim: true },
    actualPattern: { type: String, required: true, trim: true },
    correct: { type: Boolean, required: true },
    answeredAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const drillRoundSchema = new mongoose.Schema(
  {
    weekKey: {
      type: String,
      required: true,
      index: true,
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
    totalCards: {
      type: Number,
      required: true,
      min: 1,
    },
    correctCount: {
      type: Number,
      required: true,
      min: 0,
    },
    scorePercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    entries: {
      type: [drillRoundEntrySchema],
      default: [],
    },
  },
  { timestamps: true }
);

export default mongoose.model("DrillRound", drillRoundSchema);
