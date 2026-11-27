# DSA Craft Engine — QA Report

## Stage 7A: Unit & White-Box Testing

**Test Runner:** Vitest v5.1.2 + `@vitest/coverage-v8` (`npm run test:coverage` in `server/`)  
**Isolation Verified:**
- MongoDB tests ran strictly against isolated `mongodb://127.0.0.1:27017/dsa_craft_test` with full cleanup in `beforeEach` and `afterAll`.
- Filesystem tests overrode `process.env.BLOGS_DIR` to unique per-test temporary directories under `os.tmpdir()` and cleaned up in `afterEach`. Production `dsa_craft` and `mistake-blogs/` remained untouched.

### Test Results Summary
- **Total Suites:** 4 passed (4)
- **Total Tests:** 31 passed, 0 failed (31 total)
  - `tests/unit/fsrsService.test.js`: 6 / 6 passed
  - `tests/unit/blogService.test.js`: 7 / 7 passed
  - `tests/unit/bookmarkParser.test.js`: 5 / 5 passed
  - `tests/unit/queueService.test.js`: 13 / 13 passed

### Statement & Branch Coverage

| Module | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: |
| `services/fsrsService.js` | 100.00% | 95.45% | 100.00% | 100.00% |
| `services/blogService.js` | 95.83% | 72.22% | 100.00% | 95.83% |
| `services/queueService.js` | 97.28% | 78.10% | 100.00% | 100.00% |
| `services/` (aggregate) | 97.22% | 78.40% | 100.00% | 99.13% |
| `utils/helpers.js` | 100.00% | 100.00% | 100.00% | 100.00% |
| `scripts/seedBookmarks.js` *(pure parser + track helpers; CLI `seed()` uninvoked in unit suite)* | 57.61% | 79.56% | 92.59% | 55.63% |

### Bugs & Edge Cases Uncovered and Fixed

1. **`queueService.js` — Orphaned `AttemptLog` skewed weekly KPI stats:**
   - **Finding:** In `getWeeklyRevisionData()`, while `recentLogs`, `blindPatternDrill`, `weakestProblems`, `uniqueProblemsCount`, and `patternsTouched` skipped orphaned `AttemptLog` entries whose referenced `Problem` had been deleted (`!log.problemId`), `weeklyStats.attemptsCount`, `avgTimeMinutes`, and `blindAccuracy` were computed from unfiltered `allRecentLogs`, producing inconsistent metrics (e.g., `attemptsCount: 1` when `uniqueProblemsCount: 0`).
   - **Fix:** Filtered `validRecentLogs = allRecentLogs.filter((log) => Boolean(log.problemId))` before calculating `weeklyStats` and `patternsTouched` in `server/services/queueService.js`.

2. **`blogService.js` — `BLOGS_DIR` override & path containment gap:**
   - **Finding:** `BLOGS_DIR` was evaluated once at module load, preventing runtime directory overrides via `process.env.BLOGS_DIR` and breaking `readMistakeBlogMarkdown()` lookups against an overridden directory. `saveMistakeBlog()` also lacked an explicit resolved-path containment assertion.
   - **Fix:** Added `getBlogsDir()` in `server/services/blogService.js`, enforced `fullPath.startsWith(blogsDir + path.sep)` before writing, and updated `readMistakeBlogMarkdown()` to strip the `mistake-blogs/` prefix and resolve safely against `getBlogsDir()`.

3. **`seedBookmarks.js` — Unconditional import-time DB execution:**
   - **Finding:** `seedBookmarks.js` invoked `dotenv.config()` and `seed()` unconditionally at module evaluation time, making pure parser/classification helpers impossible to unit-test without connecting to `dsa_craft` and mutating MongoDB.
   - **Fix:** Extracted `parseBookmarksHtml()`, exported pure helpers (`SKIP_FOLDERS`, `THEORY_PATTERNS`, `PROBLEM_PATTERNS`, `BACKLOG_TOPICS`, `assignTrack`, `classify`, `walkBookmarks`, `parseBookmarksHtml`, `detectPlatform`, `normalizeUrl`), moved `dotenv.config()` inside `seed()`, and guarded `seed()` execution with a direct-CLI `fileURLToPath(import.meta.url)` check.

## Stage 7B: Integration Testing

**Test Runner:** Vitest v5.1.2 + Supertest v7.3.2 (`npm run test:backend` in `server/`)  
**Architecture Refactor:** Split Express app configuration into `server/app.js` (exported cleanly for `supertest(app)`) while keeping `server/index.js` as the DB-connecting HTTP listener so production CLI (`node index.js` / `npm run dev`) works identically without port conflicts in tests.  
**Isolation Verified:**
- All HTTP integration suites executed sequentially (`fileParallelism: false`) against `mongodb://127.0.0.1:27017/dsa_craft_test` with full cleanup between tests and in `afterAll`.
- Disk writes targeted unique temp directories via `process.env.BLOGS_DIR` under `os.tmpdir()`. Production `dsa_craft` and `mistake-blogs/` remained untouched.

### Test Results Summary
- **Stage 7B Integration Suites:** 4 passed (4) — **13 passed / 0 failed**
  - `tests/integration/gear1AndPatterns.integration.test.js`: 5 / 5 passed
  - `tests/integration/dailyFlowAndAttempt.integration.test.js`: 2 / 2 passed
  - `tests/integration/blogsHistoryRoadmapWeekly.integration.test.js`: 5 / 5 passed
  - `tests/integration/seederIdempotency.integration.test.js`: 1 / 1 passed *(real `bookmarks_26_11_2026.html` seeded twice against `dsa_craft_test`)*
- **Stage 7A + Stage 7B Combined (`npm run test:backend`):** **8 passed (8 suites) — 44 passed / 0 failed**

### Bugs & Edge Cases Uncovered and Fixed

1. **`routes/patterns.js` — Unhandled Mongoose `CastError` returned HTTP 500 on invalid field types:**
   - **Finding:** `PATCH /api/patterns/:id` passed arbitrary `req.body` values straight to `Pattern.findByIdAndUpdate`, causing `{ learned: "definitely-not-a-boolean" }` to trigger an unhandled `CastError` and respond with HTTP `500` instead of `400 Bad Request`.
   - **Fix:** Added explicit runtime type checks (`boolean` for `learned`; `string` for `intuition`, `constraintSignals`, `javaTemplate`) plus explicit `CastError`/`ValidationError` -> `400` handling in `server/routes/patterns.js`.

2. **`scripts/seedBookmarks.js` — Deprecated Mongoose `rawResult: true` option broke pattern creation counts:**
   - **Finding:** `Pattern.findOneAndUpdate(..., { upsert: true, new: true, rawResult: true })` relies on a removed Mongoose option in Mongoose v8.9.2 (`includeResultMetadata: true` is required in Mongoose 8), so `result.lastErrorObject?.upserted` was always `undefined` and `stats.patternsCreated` reported `0` even on initial database seeding.
   - **Fix:** Replaced `rawResult: true` with `includeResultMetadata: true` in `server/scripts/seedBookmarks.js` and extracted `seedBookmarksIntoDb()` so the real `bookmarks_26_11_2026.html` seeder runs idempotently against isolated test databases as well as production CLI.

3. **`routes/attempt.js` — Missing type validation on optional string reflection fields:**
   - **Finding:** Sending non-string values (e.g., nested JSON objects) in optional fields (`guessedPattern`, `whereStuck`, `patternSignal`, `ruleToRemember`) on `POST /api/attempt` could cause Mongoose `CastError`/`ValidationError` to bubble as HTTP `500`.
   - **Fix:** Added strict type validation returning clean `400 Bad Request` errors when optional reflection fields are non-string values in `server/routes/attempt.js`.

## Stage 7C: Black-Box E2E Testing (Playwright)

**Test Runner:** Playwright v1.65.1 (`chromium_headless_shell`, sequential `workers: 1`, `npm run test:e2e` in `client/`)  
**Isolation Verified:**
- Started an isolated backend instance (`PORT=5055`, `MONGO_URI=mongodb://127.0.0.1:27017/dsa_craft_test`, unique temp `BLOGS_DIR` in `os.tmpdir()`) and isolated Vite dev server (`port 5179`, `VITE_API_TARGET=http://127.0.0.1:5055`).
- `globalTeardown.js` cleaned up all `dsa_craft_test` collections and removed the temporary `BLOGS_DIR`. Production `dsa_craft` and `mistake-blogs/` remained untouched.
- Strict browser error harness (`e2e/helpers/strictTest.js`) asserted zero uncaught `pageerror`, zero unexpected `console.error`, and zero HTTP `>= 500` responses across all specs.

### Test Results Summary
- **Stage 7C Playwright E2E Suites:** **5 passed / 0 failed** (37.4s)
  1. `e2e/01-today-queue.spec.js`: Passed (8.1s) — 3-slot daily loop, Learn First banner + persistence, Blind Pattern Gate hide/reveal, `AttemptModal` auto-expanded Mistake Blog on `Hard` (40m), `.md` save confirmation, `1/3` and `3/3` progress counter + reload persistence, Done for Today banner.
  2. `e2e/02-gear1-quick-add.spec.js`: Passed (4.2s) — Navbar `+ Add Gear 1` modal creation & inline `409 Conflict` duplicate URL handling.
  3. `e2e/03-roadmap-playbook.spec.js`: Passed (4.8s) — Track filter pills (`All`, `Live Class`, `Backlog`, `Upcoming`), Learned toggle persistence, Playbook drawer mentor `theoryLinks`, and editable `intuition` / `constraintSignals` / monospace `javaTemplate` persistence across reload.
  4. `e2e/04-history-and-blogs.spec.js`: Passed (5.3s) — 5 KPI cards, Revision Schedule filter pills (`Due Now`, `Learning`, `Review`, `Mastered`), row `Re-attempt` FSRS update, Attempt History `View Note →` deep link into `/blogs?attemptId=...`, search + Topic/Pattern/Rating filters, and detail reader.
  5. `e2e/05-weekly-review-and-responsive.spec.js`: Passed (8.3s) — KPI cards, Blind Pattern Drill score + reset, Mistake Rule `Reviewed ✓` reload persistence, Patterns Touched digest tab, Weakest 2 `Re-Attempt Now` reload persistence, plus `390x844` mobile horizontal overflow check (`scrollWidth <= innerWidth + 2`) across `/`, `/roadmap`, `/history`, `/blogs`, and `/weekly`.
- **Stage 7A + Stage 7B Backend Confirmation (`npm run test:backend`):** 8 passed (44 / 44 tests).

### Real Bugs Uncovered and Fixed During Stage 7C

1. **`PatternPlaybookDrawer.jsx` — Save confirmation toast immediately wiped after saving:**
   - **Finding:** Clicking **Save Playbook** invoked `onPatternUpdated(data.pattern)` in `Roadmap.jsx`, which replaced the `activePattern` object reference. On the next render, `PatternPlaybookDrawer`'s `useEffect([pattern])` fired and unconditionally called `setSavedNotice(false)`, erasing `"Playbook saved to database"` immediately after a successful save.
   - **Fix:** Tracked `prevPatternIdRef` in `client/src/components/PatternPlaybookDrawer.jsx` so `error` and `savedNotice` reset only when opening a different pattern ID, not when the currently open pattern updates in place.

2. **`BlindPatternGate.jsx` — Dropdown overlay intercepted clicks on submit button:**
   - **Finding:** Typing a pattern name into `Search or pick a pattern...` left the `position: absolute` `<ul>` dropdown menu floating directly over the **Guess & Reveal** / **Check Pattern** submit button below it, intercepting real pointer clicks on both Today Queue (`/`) and Weekly Review (`/weekly`). Furthermore, `onBlur` timer dismissal risked closing/shifting elements mid-click.
   - **Fix:** Refactored `client/src/components/BlindPatternGate.jsx` to render the suggestions list in normal document flow above the submit button (with `pointerdown` outside-click + `Escape` dismissal and auto-collapse on exact single match), ensuring the submit button is never obscured or click-intercepted.


## Stage 7D: System, Chaos & Security Testing

**Test Runners:** Vitest v5.1.2 + Supertest v7.3.2 (`npm run test:all` in `server/`) and Playwright v1.65.1 (`npm run test:e2e` in `client/`)  
**Isolation Verified:**
- Executed strictly against `mongodb://127.0.0.1:27017/dsa_craft_test`, temporary `os.tmpdir()` `BLOGS_DIR` directories, and isolated test ports (`5055` / `5179`). Production `dsa_craft` and `mistake-blogs/` remained untouched (verified only the original 2 `.md` files exist).

### Test Results Summary
- **Backend Unit Suite (`tests/unit`, 4 files):** **32 passed / 0 failed**
  - `queueService.test.js`: 14 / 14 | `blogService.test.js`: 7 / 7 | `fsrsService.test.js`: 6 / 6 | `bookmarkParser.test.js`: 5 / 5
- **Backend Integration Suite (`tests/integration`, 4 files):** **13 passed / 0 failed**
  - `gear1AndPatterns.integration.test.js`: 5 / 5 | `blogsHistoryRoadmapWeekly.integration.test.js`: 5 / 5 | `dailyFlowAndAttempt.integration.test.js`: 2 / 2 | `seederIdempotency.integration.test.js`: 1 / 1
- **Backend System Suite (`tests/system`, 2 files):** **8 passed / 0 failed**
  - `security.system.test.js`: 4 / 4 *(URL scheme blocking, NoSQL `$` operator defense, path traversal + outside symlink guard, malformed JSON & >40 KiB reflection persistence)*
  - `concurrencyAndLoad.system.test.js`: 4 / 4 *(5x concurrent duplicate Gear 1 race `1×201 + 4×409`, concurrent double-submit `POST /api/attempt` without collisions, exact midnight & Sat/Sun/Mon boundaries, full-bookmarks load benchmark)*
- **Combined Backend Run (`npm run test:all`):** **10 / 10 files — 53 passed / 0 failed** (28.80s)
- **Playwright E2E Suite (`npm run test:e2e`, 6 spec files):** **9 passed / 0 failed** (53.9s)
  - Existing E2E specs (`01`–`05`): 5 / 5 passed
  - `e2e/06-chaos-security-prod.spec.js`: 4 / 4 passed *(Stored XSS execution across all 5 routes + Playbook drawer + Blog reader, empty-DB resilience across all 5 pages, simulated `/api/today` 500 error banner + Retry check, `AttemptModal` double-submit lock)*
- **Client Lint & Production Build (`npm run lint && npm run build`):** **Passed (exit 0)** — `2189` modules bundled (`dist/assets/index-KeDMYh0B.js`, `9.48s`).

### Full-Dataset Performance Benchmark (Bookmarks Seed + 50 AttemptLogs)
| Endpoint | Measured Latency | Budget (< 500ms) |
| --- | ---: | --- |
| `GET /api/today` | 16.59 ms | Pass |
| `GET /api/roadmap` | 71.51 ms | Pass |
| `GET /api/history` | 17.78 ms | Pass |
| `GET /api/blogs?search=stack` | 15.30 ms | Pass |
| `GET /api/today?sunday=true` | 31.88 ms | Pass |

### Vulnerabilities, Concurrency & Chaos Bugs Uncovered and Fixed

1. **`server/app.js` — Malformed JSON payloads leaked Express HTML errors instead of JSON `400`:**
   - **Finding:** Sending invalid JSON (`"{ broken json"`) with `Content-Type: application/json` bypassed route handlers inside `express.json()` and fell back to Express's default HTML error handler instead of returning a structured JSON `400 Bad Request`.
   - **Fix:** Added a payload size cap (`express.json({ limit: "256kb" })`) and explicit JSON syntax / payload error-handling middleware in `server/app.js` returning `{ error: "Invalid JSON payload." }` (`400`) and `413`.

2. **`server/routes/blogs.js` — Operator query parameters silently bypassed filters instead of rejecting:**
   - **Finding:** Sending Express-parsed operator objects like `?topic[$ne]=x&search[$gt]=a` caused `typeof topic === "string"` checks to skip filtering, returning unfiltered blog entries instead of rejecting NoSQL query operator tampering.
   - **Fix:** Added explicit `typeof val !== "string"` validation returning `400 Bad Request` for non-string `topic`, `pattern`, `rating`, or `search` query params, plus `typeof attemptId === "string"` guards on `/:attemptId`.

3. **`server/services/blogService.js` — Symlink & null-byte path traversal hardening on blog reads:**
   - **Finding:** `readMistakeBlogMarkdown()` checked `path.resolve()` prefix containment lexically but did not reject null bytes or verify `fs.realpath()` targets against `BLOGS_DIR`, leaving a potential bypass if a symlink inside `BLOGS_DIR` pointed outside.
   - **Fix:** Rejected paths containing `\0` or leading `/` and verified canonical containment with `fs.realpath(blogsDir)` and `fs.realpath(resolved)` before reading from disk, falling back cleanly to DB-rendered Markdown otherwise.

4. **`server/routes/problems.js` — Concurrent new-pattern `E11000` race in `POST /api/problems/gear1`:**
   - **Finding:** Under concurrent requests introducing a brand-new `pattern`, two simultaneous `Pattern.findOneAndUpdate(..., { upsert: true })` operations could race on `Pattern.name`'s unique index (`11000`) and fall into the URL duplicate handler, falsely returning `"A problem with this URL already exists."` Additionally, `track` type validation and URL control-character checks needed tightening.
   - **Fix:** Caught `Pattern` upsert `11000` separately to fetch and reuse the existing `Pattern`, returned consistent `409` `{ error, existingProblem }` on URL duplicates, enforced `typeof track === "string"`, and rejected ASCII control characters in URLs.

5. **`server/routes/attempt.js` — Concurrency race on `Problem.save()` and `WeeklySession` under double-submits:**
   - **Finding:** Simultaneous `POST /api/attempt` calls mutated `problem` in memory and called `session.save()` / `WeeklySession.create()`, risking Mongoose `VersionError` or `E11000` duplicate-key `500` errors on `weekKey` or duplicate `weakestTargets` pushes.
   - **Fix:** Replaced `problem.save()` with atomic `Problem.findByIdAndUpdate`, implemented race-safe `syncWeeklyWeakestTarget()` using atomic `findOneAndUpdate` + `E11000` upsert retry + `$ne` duplicate guard, and enforced strict string/number validation for `problemId`, `rating`, `initialRating`, and `initialTimeMinutes`.

6. **`server/routes/patterns.js` & `server/routes/weekly.js` — Non-string ObjectId injection guards & Mongo query indexes:**
   - **Finding:** Non-string values (objects) could reach `mongoose.isValidObjectId(...)` in route params/bodies, and large bookmark datasets scanned `Problem` / `AttemptLog` collections without composite indexes.
   - **Fix:** Enforced `typeof id === "string"` before `isValidObjectId`, and added query indexes on `AttemptLog` (`{ attemptedAt: -1 }`, `{ problemId: 1, attemptedAt: -1 }`) and `Problem` (`{ status: 1, "fsrs.due": 1 }`, `{ status: 1, track: 1, gear: 1 }`).

7. **`client/` UI Security (`safeHref`) & Synchronous Double-Submit Locks (`useRef`):**
   - **Finding:** Even with React's JSX text escaping preventing `<script>` / `<img onerror>` execution, external `<a href>` tags rendered raw stored URLs directly, and rapid same-tick double-submits in modals before React committed `submitting` state could race `handleSubmit`.
   - **Fix:** Added `safeHref()` (`http:`/`https:` allowlist) in `client/src/utils/formatters.js` across external links (`TodayQueue.jsx`, `HistoryRevisions.jsx`, `MistakeBlogs.jsx`, `PatternPlaybookDrawer.jsx`, `WeeklyReview.jsx`), and added synchronous `useRef(false)` submission locks alongside `disabled={submitting}` in `AttemptModal.jsx` and `AddGear1Modal.jsx`.


## Stage 7E: User Acceptance Testing (UAT)

**Test Runners:** Vitest v5.1.2 + Supertest v7.3.2 (`npm run test:all` in `server/`) and Playwright v1.65.1 (`npm run test:e2e` in `client/`)  
**Isolation Verified:**
- Simulated the full 7-day student lifecycle against `mongodb://127.0.0.1:27017/dsa_craft_test` and temporary `os.tmpdir()` `BLOGS_DIR` directories, seeded from the real `server/data/bookmarks_26_11_2026.html` file.
- Verified production `dsa_craft` (`1538` problems, `154` patterns, `5` attempt logs) and `mistake-blogs/` (`2026-11-27_java-practice-problems.md`, `2026-11-27_palindrome-pairs.md`) remained completely untouched.

### UAT Test Coverage & Results
- **Backend 7-Day Lifecycle UAT (`tests/uat/sevenDayJourney.uat.test.js`):** **1 / 1 passed**
  - **Day 1 (Mon):** Quick-added Gear 1 Live Stack problem -> verified `live` slot in `getTodayPlan(monday)` -> learned pattern + saved Java template via `PATCH /api/patterns/:id` -> attempted Slot 1 (`52m`, wrong blind pattern, `Again`, full mistake blog) + Slots 2–3 (`Hard`, `Good`) -> verified `.md` file on disk in temp `BLOGS_DIR`, `status: 'learning'`, quick FSRS bounce-back due `<=` Tuesday, `completedCount: 3`, and `conceptsToLearnToday: []`.
  - **Day 2 (Tue):** Verified midnight reset (`completedCount: 0`) -> confirmed Day 1 `Again` returned automatically in **Slot 1 (`revision`)** with `isBlindPattern: true` -> re-attempted with case-insensitive matching blind pattern + `Good` -> verified `previousRules` resurfaced Day 1's exact `"Check monotonic stack when looking for next smaller element"` rule -> completed remaining 2 slots.
  - **Days 3–6 (Wed–Sat):** Graduated Day 1's `Good` problem via `Easy` on review to `status: 'mastered'` (`reps >= 2`, `fsrs.due` pushed past Sunday), logged Friday `Hard` struggle notes, and verified `GET /api/history` (`masteredCount >= 1`, `learningCount >= 1`, `fsrs.due` ascending) and `GET /api/blogs?search=monotonic`.
  - **Day 7 (Sun):** Confirmed `getTodayPlan(sunday)` and `GET /api/today` automatically locked into `mode: 'weekly_revision'`, returning populated `weeklyStats` (non-null `blindAccuracy` `0–100`, `lessonsLoggedCount >= 3`), `patternsTouched` carrying saved Java templates (`ArrayDeque`), `blindPatternDrill` cards with `answerPattern`, and `weakestProblems` surfacing `Again`/`Hard` items.
- **Browser Sunday Consolidation UAT (`client/e2e/07-sunday-uat-journey.spec.js`):** **1 / 1 passed**
  - Completed all 3 cards in Step 1 (`Blind Pattern Drill` -> `Score: 3 / 3`, `Round #1`), marked all 3 rules `Reviewed ✓` in Step 2 and verified rendered Java template under `Patterns Touched This Week`, re-attempted both weakest problems (`Again`/`Hard`) via `AttemptModal` in Step 3 (`Re-attempted ✓` x 2), and asserted the `Weekly Consolidation Complete` banner appeared with zero page/console/`5xx` errors.
  - *UAT Spec Adjustment Note:* Initial Playwright run clicked `Re-Attempt Now` `.first()` twice because completed cards retain an enabled `Re-Attempt Now` button for repeat retries; updated `e2e/07-sunday-uat-journey.spec.js` to click `.nth(i)` across both cards.

---

## Final Release Sign-Off

| QA Layer | Scope | Command | Outcome |
| --- | --- | --- | --- |
| **Stage 7A · Unit** | FSRS, blog disk I/O, bookmark parser, queue engine (`tests/unit`) | `npm run test:unit` / `npm run test:all` | **32 / 32 passed** (4 files) |
| **Stage 7B · Integration** | REST APIs + MongoDB + `.md` disk + idempotent seeder (`tests/integration`) | `npm run test:integration` / `npm run test:all` | **13 / 13 passed** (4 files) |
| **Stage 7D · System / Security / Load** | URL scheme/NoSQL/path-traversal security, concurrency races, boundaries, <500ms load (`tests/system`) | `npm run test:system` / `npm run test:all` | **8 / 8 passed** (2 files) |
| **Stage 7E · Backend UAT** | 7-day Monday–Sunday lifecycle on real bookmarks (`tests/uat`) | `npm run test:uat` / `npm run test:all` | **1 / 1 passed** (1 file) |
| **Total Backend Verification** | Complete `server/` suite | `cd server && npm run test:all` | **54 / 54 passed** (11 files, `33.19s`) |
| **Stages 7C + 7D + 7E · E2E** | Full UI workflows, XSS/empty-DB/500 chaos, responsive layout, Sunday UAT (`client/e2e`) | `cd client && npm run test:e2e` | **10 / 10 passed** (7 specs, `1.1m`) |
| **Frontend Build & Lint** | ESLint + Vite production bundle | `cd client && npm run lint && npm run build` | **Passed (exit 0)** (`2189` modules, `dist/assets/index-KeDMYh0B.js`) |
| **Production Data Safety** | Isolated `dsa_craft_test` + temp `BLOGS_DIR` | Verified after final run | **`dsa_craft` (`1538`/`154`/`5`) & `mistake-blogs/` (`2` files) untouched** |
