import mongoose from "mongoose";

const drillGuessSchema = new mongoose.Schema(
  {
    problemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Problem",
      required: true,
    },
    guessedPattern: {
      type: String,
      required: true,
      trim: true,
    },
    correct: {
      type: Boolean,
      required: true,
    },
    answeredAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const weakestTargetSchema = new mongoose.Schema(
  {
    problemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Problem",
      required: true,
    },
    initialRating: { type: String, default: "" },
    initialTimeMinutes: { type: Number, default: 0 },
    initialAttemptedAt: { type: Date, default: null },
    reattemptedAt: { type: Date, default: null },
    reattemptRating: { type: String, default: "" },
    reattemptTimeMinutes: { type: Number, default: null },
  },
  { _id: false }
);

const weeklySessionSchema = new mongoose.Schema(
  {
    weekKey: {
      type: String,
      unique: true,
      required: true,
    },
    drillProblemIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Problem" }],
      default: [],
    },
    drillGuesses: {
      type: [drillGuessSchema],
      default: [],
    },
    activeDrillRoundId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DrillRound",
      default: null,
    },
    reviewedRuleIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "AttemptLog" }],
      default: [],
    },
    weakestTargets: {
      type: [weakestTargetSchema],
      default: [],
    },
  },
  { timestamps: true }
);

export default mongoose.model("WeeklySession", weeklySessionSchema);
