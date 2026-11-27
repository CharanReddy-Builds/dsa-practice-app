import mongoose from "mongoose";

const patternSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      unique: true,
      required: true,
      trim: true,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
    },
    learned: {
      type: Boolean,
      default: false,
    },
    intuition: {
      type: String,
      default: "",
    },
    constraintSignals: {
      type: String,
      default: "",
    },
    javaTemplate: {
      type: String,
      default: "",
    },
    theoryLinks: [
      {
        title: { type: String },
        url: { type: String },
      },
    ],
  },
  { timestamps: true }
);

export default mongoose.model("Pattern", patternSchema);
