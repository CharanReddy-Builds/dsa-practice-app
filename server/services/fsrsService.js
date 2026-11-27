/**
 * fsrsService.js — Wraps ts-fsrs v5 for the DSA Craft Engine.
 *
 * Uses day-level scheduling (`enable_short_term: false`) so solved DSA
 * problems advance to future days (+1d/+2d/+3d/+8d) instead of lingering as
 * "Due Today" on intra-day flashcard minute steps.
 */

import {
  fsrs,
  createEmptyCard,
  generatorParameters,
  Rating,
  State,
} from "ts-fsrs";

/** Map our string labels to ts-fsrs numeric Rating values. */
const RATING_MAP = {
  Again: Rating.Again,
  Hard: Rating.Hard,
  Good: Rating.Good,
  Easy: Rating.Easy,
};

const scheduler = fsrs(generatorParameters({ enable_short_term: false }));

/**
 * Schedule a review and return the next FSRS state + derived status.
 *
 * @param {Object}  currentFsrsState  — The `problem.fsrs` sub-document from Mongoose.
 * @param {string}  ratingLabel       — One of 'Again' | 'Hard' | 'Good' | 'Easy'.
 * @param {Date}   [now=new Date()]   — Override "now" for testing.
 *
 * @returns {{ fsrs: Object, status: string }}
 */
export function scheduleReview(currentFsrsState, ratingLabel, now = new Date()) {
  const numericRating = RATING_MAP[ratingLabel];
  if (numericRating === undefined) {
    throw new Error(
      `Invalid rating label: "${ratingLabel}". Expected Again | Hard | Good | Easy.`
    );
  }

  // ── Build the card ───────────────────────────────────────────────────────
  let card;

  if (
    !currentFsrsState ||
    currentFsrsState.reps === 0 ||
    currentFsrsState.due === null
  ) {
    card = createEmptyCard(now);
  } else {
    const dueDate = new Date(currentFsrsState.due);
    const lastReviewDate = currentFsrsState.last_review
      ? new Date(currentFsrsState.last_review)
      : undefined;

    card = {
      due: dueDate,
      stability: currentFsrsState.stability,
      difficulty: currentFsrsState.difficulty,
      elapsed_days: 0,
      scheduled_days: 0,
      reps: currentFsrsState.reps,
      lapses: currentFsrsState.lapses,
      learning_steps: currentFsrsState.state === State.Learning ? 1 : 0,
      state: currentFsrsState.state,
      last_review: lastReviewDate,
    };
  }

  // ── Run the algorithm ────────────────────────────────────────────────────
  const scheduling = scheduler.repeat(card, now);
  const result = scheduling[numericRating];
  const updatedCard = result.card;

  // ── Map back to our Mongoose sub-doc shape ───────────────────────────────
  const updatedFsrs = {
    due: updatedCard.due,
    stability: updatedCard.stability,
    difficulty: updatedCard.difficulty,
    reps: updatedCard.reps,
    lapses: updatedCard.lapses,
    state: updatedCard.state,
    last_review: updatedCard.last_review ?? now,
  };

  // ── Derive a human-friendly status ───────────────────────────────────────
  let status;
  if (ratingLabel === "Again" || ratingLabel === "Hard") {
    status = "learning";
  } else if (ratingLabel === "Good") {
    status = "review";
  } else {
    status = updatedFsrs.reps >= 2 ? "mastered" : "review";
  }

  return { fsrs: updatedFsrs, status };
}
