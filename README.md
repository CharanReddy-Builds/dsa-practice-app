# DSA Craft Engine (Java Edition)

A focused full-stack spaced-repetition study workspace for mastering Java Data Structures & Algorithms without burnout or tab clutter.

## Core Capabilities

- **3-Slot Daily Focus (`/`)**: Serves one structured queue per day (Monday–Saturday) with zero bloat:
  - **Slot 1 · Revision**: Most overdue FSRS review (`due <= endOfToday`) with blind-pattern recall, falling back to learned Gear 2 patterns or backlog.
  - **Slot 2 · Live Class**: Active Gear 1 / Gear 2 problem aligned with your live coursework.
  - **Slot 3 · Backlog**: Steady Catch-up across foundational Java DSA tracks.
- **Pattern-First Gating & Playbooks (`/roadmap`)**: Surfacing *"Learn First"* theory guides whenever unlearned patterns enter today's queue, plus slide-over Playbook drawers to record Core Intuition, Constraint Signals, and Java templates.
- **Blind Pattern Recognition & FSRS v5 Scheduling**: Hides pattern tags on Gear 2 & revision cards behind a guess-and-reveal gate before logging solve time and rating (`Again`, `Hard`, `Good`, `Easy`) via `ts-fsrs` (`enable_short_term: false` day-level intervals).
- **Local Markdown Mistake Blogs (`/blogs`)**: Automatically exports structured reflection notes (`Where I Got Stuck`, `Pattern Signal`, `Rule to Remember`) as `.md` files inside `mistake-blogs/` and resurfaces past rules on repeat attempts.
- **Revisions & History Dashboard (`/history`)**: FSRS due-date queue with `Due Now`, `Learning`, `Review`, and `Mastered` filters, full chronological attempt logs, and one-click `Re-attempt` / `View Note →` navigation.
- **Sunday Weekly Revision Studio (`/weekly`)**: Automatically activates on Sundays (or anytime via preview) for a 3-step consolidation ritual: dynamic rotating **Blind Pattern Drill** with persistent **Drill History**, **Mistake Lessons & Pattern Digest**, and **Weakest 2 Targeted Re-Solve**.

---

## Local Development Setup (Ubuntu / Linux)

### 1. Prerequisites
- Node.js (`v18+`)
- MongoDB running locally on `mongodb://127.0.0.1:27017`

Start MongoDB:
```bash
systemctl start mongod
```

### 2. Backend Setup & Seed Real Bookmarks
```bash
cd server
npm install
cp .env.example .env   # Uses PORT=5000 and MONGO_URI=mongodb://127.0.0.1:27017/dsa_craft
npm run seed           # Idempotently parses data/bookmarks_26_11_2026.html (Java-only filter)
npm run dev            # Starts Express API on http://localhost:5000
```

### 3. Frontend Setup
```bash
cd client
npm install
npm run dev            # Starts Vite UI on http://localhost:5173 (proxies /api -> localhost:5000)
```

---

## Standalone Ubuntu Desktop App (Zero-Terminal Mode)

You can run DSA Craft Engine directly from your Ubuntu App Grid / Dock without keeping a terminal open (Express serves the production `client/dist/` bundle on `http://127.0.0.1:5000` and launches Chrome in `--app` window mode):

```bash
cd client && npm run build
../desktop/install-desktop.sh                      # Installs GNOME App Grid launcher & icon
# Optional: ../desktop/install-desktop.sh --desktop-shortcut
```

Right-click the **DSA Craft Engine** app icon and choose **Stop Background Server** (or run `./desktop/stop-dsa-craft.sh`) whenever you want to shut down the local Node server.

---

## Automated QA & Production Build Commands

All test suites isolate themselves strictly against `mongodb://127.0.0.1:27017/dsa_craft_test`, temporary `os.tmpdir()` `BLOGS_DIR` directories, and isolated E2E ports (`5055` / `5179`). Production `dsa_craft` and `mistake-blogs/` are never touched.

### Backend (`server/`)
- `npm run test:unit` — Stage 7A white-box unit & coverage tests (`tests/unit`)
- `npm run test:integration` — Stage 7B HTTP/Mongo/Disk integration tests (`tests/integration`)
- `npm run test:system` — Stage 7D security, concurrency, boundary & full-dataset load tests (`tests/system`)
- `npm run test:uat` — Stage 7E 7-day Monday–Sunday lifecycle UAT (`tests/uat`)
- `npm run test:all` — Runs all backend suites (`unit` + `integration` + `system` + `uat`) sequentially
- `npm run test:coverage` — Runs Vitest unit coverage report

### Frontend (`client/`)
- `npm run test:e2e` — Stages 7C, 7D & 7E Playwright headless Chromium suite (`e2e/*.spec.js`)
- `npm run lint` — ESLint check across client source and E2E specs
- `npm run build` — Production Vite bundle (`dist/`)

See [QA_REPORT.md](./QA_REPORT.md) for full test results, latency benchmarks, and resolved defects across Stages 7A–7E.
