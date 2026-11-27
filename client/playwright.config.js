import fs from 'fs';
import os from 'os';
import path from 'path';
import { defineConfig } from '@playwright/test';

const e2eBlogsDir =
  process.env.E2E_BLOGS_DIR ||
  fs.mkdtempSync(path.join(os.tmpdir(), 'dsa-craft-e2e-blogs-'));
process.env.E2E_BLOGS_DIR = e2eBlogsDir;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45000,
  expect: {
    timeout: 8000,
  },
  globalTeardown: './e2e/helpers/globalTeardown.js',
  use: {
    baseURL: 'http://127.0.0.1:5179',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node ../server/index.js',
      url: 'http://127.0.0.1:5055/api/health',
      reuseExistingServer: false,
      timeout: 20000,
      env: {
        ...process.env,
        PORT: '5055',
        MONGO_URI: 'mongodb://127.0.0.1:27017/dsa_craft_test',
        BLOGS_DIR: e2eBlogsDir,
      },
    },
    {
      command: 'npx vite --port 5179 --strictPort',
      url: 'http://127.0.0.1:5179',
      reuseExistingServer: false,
      timeout: 20000,
      env: {
        ...process.env,
        VITE_API_TARGET: 'http://127.0.0.1:5055',
      },
    },
  ],
});
