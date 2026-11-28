import mongoose from "mongoose";

const attemptLogSchema = new mongoose.Schema(
  {
    problemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Problem",
      required: true,
    },
    attemptedAt: {
      type: Date,
      default: Date.now,
    },
    timeTakenMinutes: {
      type: Number,
      required: true,
    },
    rating: {
      type: String,
      enum: ["Again", "Hard", "Good", "Easy"],
      required: true,
    },
    guessedPattern: {
      type: String,
      default: "",
    },
    patternGuessCorrect: {
      type: Boolean,
      default: null,
    },
    whereStuck: {
      type: String,
      default: "",
    },
    patternSignal: {
      type: String,
      default: "",
    },
    ruleToRemember: {
      type: String,
      default: "",
    },
    markdownFilePath: {
      type: String,
      default: "",
    },
    source: {
      type: String,
      enum: ["daily", "roadmap", "history", "weekly"],
      default: "daily",
    },
  },
  { timestamps: true }
);

attemptLogSchema.index({ attemptedAt: -1 });
attemptLogSchema.index({ problemId: 1, attemptedAt: -1 });

export default mongoose.model("AttemptLog", attemptLogSchema);
