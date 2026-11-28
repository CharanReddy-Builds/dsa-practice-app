import mongoose from "mongoose";

const pinnedSlotSchema = new mongoose.Schema(
  {
    problemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Problem",
      required: true,
    },
    slotType: {
      type: String,
      enum: ["revision", "live", "backlog"],
      required: true,
    },
    isBlindPattern: {
      type: Boolean,
      required: true,
    },
  },
  { _id: false }
);

const dailyPlanSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      unique: true,
      required: true,
    },
    slots: {
      type: [pinnedSlotSchema],
      default: [],
    },
  },
  { timestamps: true }
);

export default mongoose.model("DailyPlan", dailyPlanSchema);
