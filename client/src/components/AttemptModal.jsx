import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Loader2,
  X,
} from 'lucide-react';
import { logAttempt } from '../api/client.js';
import { formatNextReviewLabel } from '../utils/formatters.js';

const RATINGS = [
  {
    value: 'Again',
    desc: 'Saw solution / Completely stuck',
    activeClass: 'border-red-500 bg-red-500/15 text-red-200 ring-1 ring-red-500/40',
    badgeClass: 'text-red-400',
  },
  {
    value: 'Hard',
    desc: 'Needed hint / Took too long',
    activeClass:
      'border-orange-500 bg-orange-500/15 text-orange-200 ring-1 ring-orange-500/40',
    badgeClass: 'text-orange-400',
  },
  {
    value: 'Good',
    desc: 'Solved cleanly',
    activeClass:
      'border-emerald-500 bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-500/40',
    badgeClass: 'text-emerald-400',
  },
  {
    value: 'Easy',
    desc: 'Solved fast & effortlessly',
    activeClass: 'border-sky-500 bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/40',
    badgeClass: 'text-sky-400',
  },
];

export default function AttemptModal({
  slot,
  problem: problemProp,
  guessedPattern = '',
  attemptExtra = {},
  onClose,
  onAttemptLogged,
}) {
  const problem = problemProp ?? slot?.problem;

  const [timeTakenMinutes, setTimeTakenMinutes] = useState('');
  const [rating, setRating] = useState('Good');
  const [whereStuck, setWhereStuck] = useState('');
  const [patternSignal, setPatternSignal] = useState('');
  const [ruleToRemember, setRuleToRemember] = useState('');
  const [notesExpanded, setNotesExpanded] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const numericTime = Number(timeTakenMinutes);
  const shouldHighlightNotes =
    rating === 'Again' ||
    rating === 'Hard' ||
    (timeTakenMinutes !== '' && Number.isFinite(numericTime) && numericTime >= 35);

  useEffect(() => {
    if (shouldHighlightNotes) {
      setNotesExpanded(true);
    }
  }, [shouldHighlightNotes]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');

    if (
      timeTakenMinutes === '' ||
      !Number.isFinite(numericTime) ||
      numericTime < 0
    ) {
      setError('Please enter a valid non-negative time in minutes.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const data = await logAttempt({
        ...attemptExtra,
        problemId: problem._id,
        timeTakenMinutes: numericTime,
        rating,
        guessedPattern: guessedPattern || '',
        whereStuck,
        patternSignal,
        ruleToRemember,
      });

      setResult(data);
      await Promise.resolve(onAttemptLogged(problem._id, data));
    } catch (err) {
      submittingRef.current = false;
      setError(err.message || 'Failed to save attempt.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {result ? 'Attempt Recorded' : 'Log Problem Attempt'}
            </p>
            <h2 className="mt-0.5 truncate text-lg font-semibold text-white">
              {problem.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300">
                {problem.topic}
              </span>
              <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-medium text-sky-300">
                Pattern: {problem.pattern}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        {result ? (
          <div className="space-y-5 p-6">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-emerald-200">
                    Saved with rating &ldquo;{result.attemptLog.rating}&rdquo;
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-sm text-emerald-100/90">
                    <CalendarClock className="h-4 w-4 text-emerald-300" />
                    <span>{formatNextReviewLabel(result.nextReviewDate)}</span>
                  </div>
                </div>
              </div>
            </div>

            {result.attemptLog.markdownFilePath ? (
              <div className="flex items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-200">
                <FileText className="h-4 w-4 shrink-0 text-sky-400" />
                <div className="min-w-0">
                  <span className="font-medium">Mistake Blog saved: </span>
                  <code className="break-all rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-xs text-sky-300">
                    {result.attemptLog.markdownFilePath}
                  </code>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No reflection notes entered — skipped Markdown blog export for this attempt.
              </p>
            )}

            {result.previousRules?.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-200">
                  <History className="h-4 w-4 text-amber-400" />
                  Your Past Rules for This Problem
                </div>
                <ul className="space-y-2">
                  {result.previousRules.map((rule, idx) => (
                    <li
                      key={`${idx}-${rule.slice(0, 16)}`}
                      className="rounded-lg border border-amber-500/20 bg-slate-950/60 px-3 py-2 text-sm text-slate-200"
                    >
                      {rule}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-slate-100 px-5 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 p-6">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            {/* Time taken */}
            <div>
              <label
                htmlFor="timeTakenMinutes"
                className="block text-sm font-medium text-slate-200"
              >
                Time Taken (mins)
              </label>
              <input
                id="timeTakenMinutes"
                type="number"
                min="0"
                step="1"
                required
                placeholder="e.g. 25"
                value={timeTakenMinutes}
                onChange={(e) => setTimeTakenMinutes(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 sm:w-48"
              />
            </div>

            {/* FSRS Rating */}
            <div>
              <span className="block text-sm font-medium text-slate-200">
                FSRS Rating
              </span>
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {RATINGS.map((item) => {
                  const selected = rating === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setRating(item.value)}
                      className={`rounded-xl border p-3 text-left transition ${
                        selected
                          ? item.activeClass
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-sm font-semibold ${
                            selected ? '' : item.badgeClass
                          }`}
                        >
                          {item.value}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mistake & Lesson Blog Section */}
            <div
              className={`rounded-xl border transition ${
                shouldHighlightNotes
                  ? 'border-amber-500/40 bg-amber-500/5'
                  : 'border-slate-800 bg-slate-950/50'
              }`}
            >
              <button
                type="button"
                onClick={() => setNotesExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between px-4 py-3 text-left"
              >
                <div className="flex items-center gap-2">
                  <BookOpen
                    className={`h-4 w-4 ${
                      shouldHighlightNotes ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-sm font-medium text-slate-100">
                    Mistake &amp; Lesson Blog
                  </span>
                  {shouldHighlightNotes ? (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                      Recommended — capture what tripped you up
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">
                      (Optional — saves a .md note)
                    </span>
                  )}
                </div>
                {notesExpanded ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              {notesExpanded && (
                <div className="space-y-3.5 border-t border-slate-800/80 px-4 py-4">
                  <div>
                    <label
                      htmlFor="whereStuck"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Where did I get stuck or waste time?
                    </label>
                    <textarea
                      id="whereStuck"
                      rows={2}
                      value={whereStuck}
                      onChange={(e) => setWhereStuck(e.target.value)}
                      placeholder="e.g. Missed handling duplicate elements on the stack pop condition..."
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="patternSignal"
                      className="block text-xs font-medium text-slate-300"
                    >
                      What signal in the problem/constraints points to the pattern?
                    </label>
                    <textarea
                      id="patternSignal"
                      rows={2}
                      value={patternSignal}
                      onChange={(e) => setPatternSignal(e.target.value)}
                      placeholder="e.g. Finding next smaller element to left & right in O(n) -> Monotonic Stack"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ruleToRemember"
                      className="block text-xs font-medium text-slate-300"
                    >
                      One crisp rule to remember next time
                    </label>
                    <textarea
                      id="ruleToRemember"
                      rows={2}
                      value={ruleToRemember}
                      onChange={(e) => setRuleToRemember(e.target.value)}
                      placeholder="e.g. Store indices (not values) in the stack and flush with a 0 sentinel."
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Attempt &amp; Schedule
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
