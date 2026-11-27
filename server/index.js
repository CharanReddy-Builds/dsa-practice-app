/**
 * index.js — DSA Craft Engine HTTP entrypoint.
 *
 * Loads environment variables, connects to MongoDB, and starts listening.
 */

import dotenv from "dotenv";
import connectDB from "./config/db.js";
import app from "./app.js";

dotenv.config();

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 DSA Craft Engine server running on http://localhost:${PORT}`);
  });
});
