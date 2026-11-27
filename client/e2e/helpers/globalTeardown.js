import fs from 'fs/promises';
import { disconnectE2EDb } from './seedTestDb.js';

export default async function globalTeardown() {
  try {
    await disconnectE2EDb();
  } catch {
    // Best-effort cleanup if tests already disconnected cleanly
  }

  const blogsDir = process.env.E2E_BLOGS_DIR;
  if (blogsDir) {
    await fs.rm(blogsDir, { recursive: true, force: true });
  }
}
