import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
  coverage: {
    provider: "v8",
    reporter: ["text", "json-summary"],
    include: ["services/**/*.js", "scripts/**/*.js", "utils/**/*.js"],
  },
});
