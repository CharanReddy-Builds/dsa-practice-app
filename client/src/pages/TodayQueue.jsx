import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  getPatternsList,
  getTodayPlan,
  markPatternLearned,
} from '../api/client.js';
import BlindPatternGate from '../components/BlindPatternGate.jsx';
import AttemptModal from '../components/AttemptModal.jsx';
import {
  formatNextReviewLabel,
  formatPlatform,
  RATING_BADGE_STYLES,
  safeHref,
} from '../utils/formatters.js';

const SLOT_BADGES = {
  completed: {
    label: 'Completed Today',
    className: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  revision: {
    label: 'Slot 1 · Revision',
    className: 'border-purple-500/35 bg-purple-500/15 text-purple-300',
  },
  live: {
    label: 'Slot 2 · Live Class',
    className: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  },
  backlog: {
    label: 'Slot 3 · Backlog',
    className: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
};

export default function TodayQueue({ refreshTrigger = 0, onPatternsUpdated }) {
  const [plan, setPlan] = useState(null);
  const [patternsList, setPatternsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [learningId, setLearningId] = useState(null);
  const [guesses, setGuesses] = useState({});
  const [activeSlot, setActiveSlot] = useState(null);
  const [attemptSubmitted, setAttemptSubmitted] = useState(false);

  const loadData = useCallback(async () => {
    setError('');
    try {
      const todayData = await getTodayPlan();
      if (!todayData || !Array.isArray(todayData.slots) && todayData.mode !== 'weekly_revision') {
        throw new Error('Unexpected response format from /api/today.');
      }
      setPlan(todayData);

      try {
        const patternsData = await getPatternsList();
        setPatternsList(patternsData?.patterns || []);
      } catch {
        // Keep existing queue rendered even if pattern autocomplete list fails transiently.
      }
    } catch (err) {
      setError(err.message || 'Failed to load Today Queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const handleMarkPatternLearned = async (concept) => {
    setLearningId(concept._id);
    setError('');
    try {
      await markPatternLearned(concept._id);
      await loadData();
      onPatternsUpdated?.();
    } catch (err) {
      setError(err.message || 'Could not mark pattern as learned.');
    } finally {
      setLearningId(null);
    }
  };

  const handleGuessSubmitted = (problemId, guessedPattern) => {
    setGuesses((prev) => ({
      ...prev,
      [problemId]: { guessedPattern, revealed: true },
    }));
  };

  const handleAttemptLogged = async () => {
    setAttemptSubmitted(true);
    await loadData();
  };

  const handleCloseAttemptModal = async () => {
    const shouldRefresh = attemptSubmitted;
    setActiveSlot(null);
    setAttemptSubmitted(false);
    if (shouldRefresh) {
      await loadData();
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          Loading today&apos;s practice queue...
        </div>
      </div>
    );
  }

  if (error && !plan) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
        <p className="text-sm font-medium text-red-200">{error}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadData();
          }}
          className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (plan?.mode === 'weekly_revision') {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-purple-500/35 bg-slate-900 p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/15 text-purple-300">
            <Calendar className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold text-white">
            Today is Sunday — Weekly Revision Mode
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-400">
            No new problem grind today. Review this week&apos;s mistake notes,
            run the blind pattern drill, and re-solve your weakest problems.
          </p>
          <Link
            to="/weekly"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-purple-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-purple-400"
          >
            Go to Weekly Review
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  const slots = (plan?.slots || []).filter((slot) => Boolean(slot?.problem));
  const conceptsToLearn = plan?.conceptsToLearnToday || [];
  const dailyTarget = plan?.dailyTarget ?? 3;
  const completedCount = plan?.completedCount ?? 0;
  const progressPercent = Math.min(
    100,
    Math.round((completedCount / Math.max(1, dailyTarget)) * 100)
  );
  const allDone = completedCount >= dailyTarget;

  return (
    <div className="space-y-8">
      {/* Page Header + Progress Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Daily {dailyTarget}-Slot Focus · {plan?.date}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Today&apos;s Practice Queue
          </h1>
        </div>

        <div className="w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 sm:w-72">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">
              {completedCount} / {dailyTarget} Completed Today
            </span>
            <span className="text-slate-400">{progressPercent}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                allDone ? 'bg-emerald-400' : 'bg-sky-400'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* "Done for Today" Zero-Fatigue Banner */}
      {allDone && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/20 text-emerald-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-emerald-100">
                {completedCount}/{dailyTarget} Complete — Done for Today. Stop
                here and let your brain consolidate.
              </h2>
              <p className="mt-1 text-sm text-emerald-200/80">
                Every problem has been scheduled by FSRS. Come back tomorrow for
                a fresh 3-slot queue.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* "Learn First" Concept Banner */}
      {conceptsToLearn.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-slate-900 p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/15 text-amber-300">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-amber-100">
                Learn First — Unlearned Patterns in Today&apos;s Queue
              </h2>
              <p className="text-xs text-slate-400">
                Study the core concept &amp; theory links below before jumping
                into implementation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {conceptsToLearn.map((concept) => {
              const isMarking = learningId === concept._id;
              return (
                <div
                  key={concept._id}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          {concept.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {concept.topic}
                        </p>
                      </div>
                    </div>

                    {concept.theoryLinks?.length > 0 ? (
                      <div className="mt-3 space-y-1.5">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                          Theory Resources
                        </p>
                        <ul className="space-y-1">
                          {concept.theoryLinks.map((link) => (
                            <li key={link.url}>
                              <a
                                href={safeHref(link.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs text-sky-400 transition hover:text-sky-300 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3 shrink-0" />
                                <span className="line-clamp-1">
                                  {link.title || link.url}
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-slate-500">
                        No theory links attached yet.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isMarking}
                    onClick={() => handleMarkPatternLearned(concept)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isMarking ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    Mark Pattern Learned
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Today's Problem Cards */}
      {slots.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
          <p className="text-sm text-slate-400">
            No problems available in today&apos;s queue. Add a Gear 1 problem or
            check your Roadmap.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {slots.map((slot) => {
            const { problem, attemptToday } = slot;
            const isCompleted = Boolean(slot.completed);
            const badge =
              SLOT_BADGES[slot.slotType] ||
              (isCompleted ? SLOT_BADGES.completed : SLOT_BADGES.backlog);
            const guessState = guesses[problem._id];
            const nextReviewDate =
              attemptToday?.nextReviewDate ?? problem.fsrs?.due ?? null;

            return (
              <article
                key={problem._id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                  isCompleted
                    ? 'border-emerald-500/35 bg-slate-900/70'
                    : 'border-slate-800 bg-slate-900'
                }`}
              >
                <div className="space-y-4">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-md border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                        {formatPlatform(problem.platform)}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          problem.gear === 1
                            ? 'border-teal-500/35 bg-teal-500/10 text-teal-300'
                            : 'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        Gear {problem.gear}
                      </span>
                    </div>
                  </div>

                  {/* Title & Topic */}
                  <div>
                    <h3 className="text-lg font-semibold leading-snug text-white">
                      {problem.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Topic:{' '}
                      <span className="text-slate-300">{problem.topic}</span>
                    </p>
                  </div>

                  {/* Unlearned pattern subtle notice */}
                  {!isCompleted && !slot.patternLearned && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>Learn pattern above before attempting</span>
                    </div>
                  )}

                  {/* Completed View vs Pattern Gate / Direct Badge */}
                  {isCompleted ? (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          Logged Today
                        </span>
                        <div className="flex items-center gap-1.5">
                          {attemptToday?.timeTakenMinutes != null && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950/80 px-2 py-0.5 text-[11px] text-slate-300">
                              <Clock className="h-3 w-3 text-slate-400" />
                              {attemptToday.timeTakenMinutes}m
                            </span>
                          )}
                          {attemptToday?.rating && (
                            <span
                              className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                                RATING_BADGE_STYLES[attemptToday.rating] || ''
                              }`}
                            >
                              {attemptToday.rating}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-emerald-100/90">
                        {formatNextReviewLabel(nextReviewDate)}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Pattern:{' '}
                        <span className="text-slate-200">{problem.pattern}</span>
                      </p>
                    </div>
                  ) : slot.isBlindPattern ? (
                    <BlindPatternGate
                      actualPattern={problem.pattern}
                      patternsList={patternsList}
                      guessState={guessState}
                      onGuessSubmitted={(guessed) =>
                        handleGuessSubmitted(problem._id, guessed)
                      }
                    />
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200">
                      <span>Pattern: {problem.pattern}</span>
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="mt-5 flex items-center gap-2.5 border-t border-slate-800/80 pt-4">
                  <a
                    href={safeHref(problem.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                  >
                    Open Problem
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  {!isCompleted && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttemptSubmitted(false);
                        setActiveSlot(slot);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-white"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Log Attempt
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Attempt & Mistake Logger Modal */}
      {activeSlot && (
        <AttemptModal
          slot={activeSlot}
          guessedPattern={
            guesses[activeSlot.problem._id]?.guessedPattern || ''
          }
          onClose={handleCloseAttemptModal}
          onAttemptLogged={handleAttemptLogged}
        />
      )}
    </div>
  );
}
