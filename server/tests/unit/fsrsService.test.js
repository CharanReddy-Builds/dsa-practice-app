import { describe, expect, it } from "vitest";
import { State } from "ts-fsrs";
import { scheduleReview } from "../../services/fsrsService.js";

const FIXED_NOW = new Date("2026-11-27T09:00:00.000Z");

describe("fsrsService.scheduleReview", () => {
  it("handles first review (reps: 0, due: null) across all 4 ratings with ordered future dates", () => {
    const initial = { reps: 0, due: null, stability: 0, difficulty: 0, lapses: 0, state: 0 };

    const again = scheduleReview(initial, "Again", FIXED_NOW);
    const hard = scheduleReview(initial, "Hard", FIXED_NOW);
    const good = scheduleReview(initial, "Good", FIXED_NOW);
    const easy = scheduleReview(initial, "Easy", FIXED_NOW);

    for (const res of [again, hard, good, easy]) {
      expect(res.fsrs.due).toBeInstanceOf(Date);
      expect(Number.isNaN(res.fsrs.due.getTime())).toBe(false);
      expect(res.fsrs.due.getTime()).toBeGreaterThanOrEqual(FIXED_NOW.getTime());
      expect(res.fsrs.reps).toBe(1);
      expect(res.fsrs.last_review).toEqual(FIXED_NOW);
    }

    expect(again.fsrs.due.getTime()).toBeLessThanOrEqual(hard.fsrs.due.getTime());
    expect(hard.fsrs.due.getTime()).toBeLessThanOrEqual(good.fsrs.due.getTime());
    expect(good.fsrs.due.getTime()).toBeLessThanOrEqual(easy.fsrs.due.getTime());

    expect(again.status).toBe("learning");
    expect(hard.status).toBe("learning");
    expect(good.status).toBe("review");
    expect(easy.status).toBe("review"); // reps === 1 -> review, mastered starts at reps >= 2
  });

  it("initializes cleanly when currentFsrsState is null or omitted", () => {
    const res = scheduleReview(null, "Good", FIXED_NOW);
    expect(res.status).toBe("review");
    expect(res.fsrs.reps).toBe(1);
    expect(res.fsrs.due.getTime()).toBeGreaterThan(FIXED_NOW.getTime());
  });

  it("promotes to mastered on Easy when reps becomes >= 2", () => {
    const step1 = scheduleReview({ reps: 0, due: null }, "Good", FIXED_NOW);
    const day3 = new Date(FIXED_NOW.getTime() + 3 * 86400000);

    const step2 = scheduleReview(step1.fsrs, "Easy", day3);
    expect(step2.fsrs.reps).toBe(2);
    expect(step2.status).toBe("mastered");
  });

  it("runs multi-step Good -> Good -> Again lifecycle, incrementing lapses and reverting to learning", () => {
    const step1 = scheduleReview({ reps: 0, due: null }, "Good", FIXED_NOW);
    expect(step1.status).toBe("review");
    expect(step1.fsrs.lapses).toBe(0);

    const day3 = new Date(FIXED_NOW.getTime() + 3 * 86400000);
    const step2 = scheduleReview(step1.fsrs, "Good", day3);
    expect(step2.status).toBe("review");
    expect(step2.fsrs.reps).toBe(2);
    expect(step2.fsrs.lapses).toBe(0);

    const day10 = new Date(day3.getTime() + 7 * 86400000);
    const step3 = scheduleReview(step2.fsrs, "Again", day10);
    expect(step3.fsrs.reps).toBe(3);
    expect(step3.fsrs.lapses).toBe(1);
    expect(step3.status).toBe("learning");
    expect(step3.fsrs.due.getTime()).toBeGreaterThan(day10.getTime());
  });

  it("handles legacy State.Learning card reconstitution cleanly without last_review", () => {
    const learningState = {
      due: FIXED_NOW,
      stability: 1.5,
      difficulty: 5.0,
      reps: 1,
      lapses: 0,
      state: State.Learning,
      last_review: null,
    };
    const res = scheduleReview(learningState, "Hard", FIXED_NOW);
    expect(res.status).toBe("learning");
    expect(res.fsrs.reps).toBe(2);
    expect(res.fsrs.due.getTime()).toBeGreaterThan(FIXED_NOW.getTime());
  });

  it("throws a descriptive error for invalid rating values", () => {
    const initial = { reps: 0, due: null };
    expect(() => scheduleReview(initial, "Invalid", FIXED_NOW)).toThrow(
      /Invalid rating label/
    );
    expect(() => scheduleReview(initial, null, FIXED_NOW)).toThrow(
      /Invalid rating label/
    );
    expect(() => scheduleReview(initial, "", FIXED_NOW)).toThrow(
      /Invalid rating label/
    );
    expect(() => scheduleReview(initial, undefined, FIXED_NOW)).toThrow(
      /Invalid rating label/
    );
  });
});
