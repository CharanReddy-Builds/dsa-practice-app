import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Brain,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  Flame,
  History,
  Lightbulb,
  Loader2,
  Radar,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import {
  getPatternsList,
  getTodayPlan,
  resetWeeklyDrill,
  resetWeeklySession,
  saveWeeklyDrillGuess,
  startNewWeeklyDrillRound,
  toggleWeeklyRuleReviewed,
} from '../api/client.js';
import BlindPatternGate from '../components/BlindPatternGate.jsx';
import AttemptModal from '../components/AttemptModal.jsx';
import {
  formatAttemptDate,
  formatPlatform,
  formatRevisionDue,
  RATING_BADGE_STYLES,
  safeHref,
} from '../utils/formatters.js';

function getDrillKey(item) {
  return String(item.problemId || item.url || item.title);
}

const DUE_TONE_CLASSES = {
  overdue: 'border-red-500/35 bg-red-500/15 text-red-300',
  dueToday: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  upcoming: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  neutral: 'border-slate-700 bg-slate-900 text-slate-400',
};

export default function WeeklyReview({ refreshTrigger = 0, onDataUpdated }) {
  const [weeklyData, setWeeklyData] = useState(null);
  const [patternsList, setPatternsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Persisted weekly session state synced with MongoDB
  const [drillGuesses, setDrillGuesses] = useState({});
  const [reviewedRules, setReviewedRules] = useState({});
  const [digestTab, setDigestTab] = useState('rules');
  const [reattemptProblem, setReattemptProblem] = useState(null);
  const [resettingSession, setResettingSession] = useState(false);
  const [rotatingDrill, setRotatingDrill] = useState(false);

  const hydrateFromPlan = useCallback((planData) => {
    setWeeklyData(planData);
    setDrillGuesses(planData?.weeklySession?.drillGuesses || {});

    const ruleMap = {};
    for (const id of planData?.weeklySession?.reviewedRuleIds || []) {
      ruleMap[id] = true;
    }
    setReviewedRules(ruleMap);
  }, []);

  const loadWeeklyData = useCallback(async () => {
    setError('');
    try {
      const [planData, patternsData] = await Promise.all([
        getTodayPlan(true),
        getPatternsList(),
      ]);
      hydrateFromPlan(planData);
      setPatternsList(patternsData?.patterns || []);
    } catch (err) {
      setError(err.message || 'Failed to load Sunday Weekly Revision data.');
    } finally {
      setLoading(false);
    }
  }, [hydrateFromPlan]);

  useEffect(() => {
    loadWeeklyData();
  }, [loadWeeklyData, refreshTrigger]);

  const isRealSunday = new Date().getDay() === 0;
  const stats = weeklyData?.weeklyStats || {
    attemptsCount: 0,
    uniqueProblemsCount: 0,
    avgTimeMinutes: 0,
    blindAccuracy: null,
    lessonsLoggedCount: 0,
  };

  const blindPatternDrill = useMemo(
    () => weeklyData?.blindPatternDrill || [],
    [weeklyData]
  );
  const drillHistory = useMemo(
    () => weeklyData?.drillHistory || [],
    [weeklyData]
  );
  const drillStats = weeklyData?.drillStats || {
    totalRounds: 0,
    totalAnswered: 0,
    overallAccuracy: null,
    uniqueProblemsDrilled: 0,
    totalAvailablePool: blindPatternDrill.length,
  };
  const recentLogs = useMemo(
    () => weeklyData?.recentLogs || [],
    [weeklyData]
  );
  const patternsTouched = useMemo(
    () => weeklyData?.patternsTouched || [],
    [weeklyData]
  );
  const weakestProblems = useMemo(
    () => weeklyData?.weakestProblems || [],
    [weeklyData]
  );

  // Drill scoring
  const drillSummary = useMemo(() => {
    let answered = 0;
    let correct = 0;
    for (const item of blindPatternDrill) {
      const state = drillGuesses[getDrillKey(item)];
      if (state?.revealed) {
        answered++;
        if (
          state.guessedPattern.trim().toLowerCase() ===
          item.answerPattern.trim().toLowerCase()
        ) {
          correct++;
        }
      }
    }
    return { answered, correct, total: blindPatternDrill.length };
  }, [blindPatternDrill, drillGuesses]);

  // Step completion checks
  const hasAnyWeeklyWork =
    blindPatternDrill.length > 0 ||
    recentLogs.length > 0 ||
    weakestProblems.length > 0;

  const step1Complete =
    blindPatternDrill.length === 0 ||
    drillSummary.answered === blindPatternDrill.length;

  const reviewedRulesCount = useMemo(
    () => recentLogs.filter((log) => Boolean(reviewedRules[log._id])).length,
    [recentLogs, reviewedRules]
  );

  const step2Complete =
    recentLogs.length === 0 || reviewedRulesCount === recentLogs.length;

  const reattemptedWeakCount = useMemo(
    () => weakestProblems.filter((p) => Boolean(p.reattemptedInSession)).length,
    [weakestProblems]
  );

  const step3Complete =
    weakestProblems.length === 0 ||
    reattemptedWeakCount >= weakestProblems.length;

  const consolidationComplete =
    hasAnyWeeklyWork && step1Complete && step2Complete && step3Complete;

  const hasAnyProgress =
    drillSummary.answered > 0 ||
    reviewedRulesCount > 0 ||
    reattemptedWeakCount > 0;

  const handleDrillGuess = async (item, guessedPattern) => {
    const key = getDrillKey(item);
    setDrillGuesses((prev) => ({
      ...prev,
      [key]: { guessedPattern, revealed: true },
    }));

    try {
      const res = await saveWeeklyDrillGuess({
        problemId: item.problemId,
        guessedPattern,
      });
      if (res?.drillGuess) {
        setDrillGuesses((prev) => ({
          ...prev,
          [key]: res.drillGuess,
        }));
      }
      if (res?.roundCompleted) {
        await loadWeeklyData();
      }
    } catch (err) {
      setError(err.message || 'Could not save drill answer.');
      await loadWeeklyData();
    }
  };

  const handleResetDrill = async () => {
    setDrillGuesses({});
    try {
      await resetWeeklyDrill();
      await loadWeeklyData();
    } catch (err) {
      setError(err.message || 'Could not reset drill.');
      await loadWeeklyData();
    }
  };

  const handleNewDrillRound = async () => {
    setRotatingDrill(true);
    setError('');
    try {
      const updated = await startNewWeeklyDrillRound();
      hydrateFromPlan(updated);
    } catch (err) {
      setError(err.message || 'Could not start a new drill round.');
    } finally {
      setRotatingDrill(false);
    }
  };

  const toggleRuleReviewed = async (logId) => {
    setReviewedRules((prev) => ({
      ...prev,
      [logId]: !prev[logId],
    }));

    try {
      const res = await toggleWeeklyRuleReviewed(logId);
      if (Array.isArray(res?.reviewedRuleIds)) {
        const nextMap = {};
        for (const id of res.reviewedRuleIds) nextMap[id] = true;
        setReviewedRules(nextMap);
      }
    } catch (err) {
      setError(err.message || 'Could not save reviewed toggle.');
      await loadWeeklyData();
    }
  };

  const handleResetWeeklySession = async () => {
    setResettingSession(true);
    try {
      await resetWeeklySession();
      await loadWeeklyData();
    } catch (err) {
      setError(err.message || 'Could not reset weekly session.');
    } finally {
      setResettingSession(false);
    }
  };

  const handleWeakestAttemptLogged = async () => {
    await loadWeeklyData();
    onDataUpdated?.();
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-purple-400" />
          Loading Weekly Revision Studio...
        </div>
      </div>
    );
  }

  if (error && !weeklyData) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
        <p className="text-sm font-medium text-red-200">{error}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadWeeklyData();
          }}
          className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const steps = [
    {
      num: 1,
      title: 'Blind Pattern Drill',
      done: hasAnyWeeklyWork && step1Complete,
      statusText:
        blindPatternDrill.length === 0
          ? 'None queued'
          : `${drillSummary.answered}/${blindPatternDrill.length} checked`,
    },
    {
      num: 2,
      title: 'Lessons Digest',
      done: hasAnyWeeklyWork && step2Complete,
      statusText:
        recentLogs.length === 0
          ? 'No rules logged'
          : `${reviewedRulesCount}/${recentLogs.length} reviewed`,
    },
    {
      num: 3,
      title: 'Weakest 2 Re-Solve',
      done: hasAnyWeeklyWork && step3Complete,
      statusText:
        weakestProblems.length === 0
          ? 'None queued'
          : `${reattemptedWeakCount}/${weakestProblems.length} solved`,
    },
  ];

  const canRotateDrill =
    drillSummary.answered > 0 ||
    drillStats.totalAvailablePool > blindPatternDrill.length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium ${
                isRealSunday
                  ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                  : 'border-sky-500/35 bg-sky-500/10 text-sky-300'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              {isRealSunday ? 'Sunday Mode Active' : 'Preview / Early Review'}
            </span>
            {weeklyData?.weekStart && weeklyData?.weekEnd && (
              <span className="text-xs text-slate-400">
                Window: {weeklyData.weekStart} → {weeklyData.weekEnd}
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
            Weekly Revision Studio
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Consolidate pattern recognition, review this week&apos;s mistake
            rules, and re-solve your toughest problems.
          </p>
        </div>

        {/* 3-Step Session Progress Indicator + Optional Reset */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-2.5">
            {steps.map((s) => (
              <div
                key={s.num}
                className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                  s.done
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                    s.done
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {s.done ? <Check className="h-3 w-3" /> : s.num}
                </span>
                <div>
                  <p className="font-medium leading-none">{s.title}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {s.statusText}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {hasAnyProgress && (
            <button
              type="button"
              disabled={resettingSession}
              onClick={handleResetWeeklySession}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition hover:text-slate-200 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset weekly checklist
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Weekly Consolidation Complete Banner */}
      {consolidationComplete && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/20 text-emerald-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-emerald-100">
                Weekly Consolidation Complete — Your memory is reinforced for
                the week ahead.
              </h2>
              <p className="mt-1 text-sm text-emerald-200/80">
                Blind pattern drill checked ({drillSummary.correct}/
                {drillSummary.total} accurate), {recentLogs.length} mistake{' '}
                {recentLogs.length === 1 ? 'rule' : 'rules'} reviewed, and
                weakest problems re-solved cleanly.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4 Compact KPI Cards */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Problems Attempted (7d)</span>
            <CheckCircle2 className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {stats.uniqueProblemsCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {stats.attemptsCount} total attempts · avg {stats.avgTimeMinutes}m
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Blind Pattern Accuracy</span>
            <Target className="h-4 w-4 text-purple-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {stats.blindAccuracy !== null ? `${stats.blindAccuracy}%` : 'N/A'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {stats.blindAccuracy !== null
              ? 'Across evaluated Gear 2 / revision solves'
              : 'No blind pattern guesses this week'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Lessons Logged</span>
            <Lightbulb className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {stats.lessonsLoggedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Mistake &amp; insight entries (7d)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Patterns Touched</span>
            <Brain className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {patternsTouched.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Distinct Java patterns practiced
          </p>
        </div>
      </section>

      {/* Step 1 — Smart Rotating Blind Pattern Drill & History */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-400">
              Step 1 · 5-Minute Recall
            </span>
            <h2 className="mt-0.5 text-lg font-semibold text-white">
              Blind Pattern Drill
            </h2>
            <p className="text-xs text-slate-400">
              Smart rotation across your solved pool (prioritizes new solves,
              previously missed patterns, and least-recently drilled cards).
            </p>
          </div>

          {blindPatternDrill.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  drillSummary.answered === drillSummary.total
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-purple-500/35 bg-purple-500/10 text-purple-200'
                }`}
              >
                Score: {drillSummary.correct} / {drillSummary.total}
              </div>

              {drillSummary.answered > 0 && (
                <button
                  type="button"
                  onClick={handleResetDrill}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Drill
                </button>
              )}

              {canRotateDrill && (
                <button
                  type="button"
                  disabled={rotatingDrill}
                  onClick={handleNewDrillRound}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/25 disabled:opacity-50"
                >
                  {rotatingDrill ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  New Drill Round
                </button>
              )}
            </div>
          )}
        </div>

        {blindPatternDrill.length === 0 ? (
          <div className="py-8 text-center">
            <Target className="mx-auto h-7 w-7 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-300">
              No solved problems available to drill yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Log at least one attempt in Today&apos;s Practice Queue to unlock
              the Blind Pattern Drill.
            </p>
            <Link
              to="/"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              Go to Today&apos;s Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {blindPatternDrill.map((item, idx) => {
              const key = getDrillKey(item);
              const guessState = drillGuesses[key];
              return (
                <div
                  key={key}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/50 p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Card {idx + 1} of {blindPatternDrill.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                          {item.topic}
                        </span>
                        <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-400">
                          {formatPlatform(item.platform)}
                        </span>
                      </div>
                    </div>

                    <h3 className="mt-2 text-base font-semibold text-white">
                      {item.title}
                    </h3>
                  </div>

                  <BlindPatternGate
                    actualPattern={item.answerPattern}
                    patternsList={patternsList}
                    guessState={guessState}
                    onGuessSubmitted={(guessed) =>
                      handleDrillGuess(item, guessed)
                    }
                    headerLabel="Which pattern solves this problem?"
                    buttonLabel="Check Pattern"
                    missedPrefix="Pattern is"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Drill History Archive */}
        <div className="mt-6 border-t border-slate-800/80 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-purple-400" />
              <h3 className="text-sm font-semibold text-white">Drill History</h3>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                {drillStats.totalRounds}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>
                Accuracy:{' '}
                <strong className="text-slate-200">
                  {drillStats.overallAccuracy !== null
                    ? `${drillStats.overallAccuracy}%`
                    : 'N/A'}
                </strong>
              </span>
              <span>·</span>
              <span>
                Pool Covered:{' '}
                <strong className="text-slate-200">
                  {drillStats.uniqueProblemsDrilled} /{' '}
                  {drillStats.totalAvailablePool}
                </strong>
              </span>
            </div>
          </div>

          {drillHistory.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              Complete a round above (or click &ldquo;New Drill Round&rdquo;
              after checking cards) to record your recall history.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {drillHistory.map((round, rIdx) => {
                const roundNum = drillHistory.length - rIdx;
                const highScore = round.scorePercent >= 80;
                return (
                  <div
                    key={round._id}
                    className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-200">
                          Round #{roundNum}
                        </span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">
                          {formatAttemptDate(round.completedAt)}
                        </span>
                      </div>

                      <span
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                          highScore
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {round.correctCount} / {round.totalCards} (
                        {round.scorePercent}%)
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {(round.entries || []).map((entry, eIdx) => (
                        <div
                          key={`${round._id}-${entry.problemId || eIdx}`}
                          className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                            entry.correct
                              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
                              : 'border-amber-500/25 bg-amber-500/10 text-amber-200'
                          }`}
                        >
                          {entry.correct ? (
                            <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                          ) : (
                            <XCircle className="h-3 w-3 shrink-0 text-amber-400" />
                          )}
                          <span className="truncate font-medium">
                            {entry.title}
                          </span>
                          <span className="shrink-0 opacity-80">
                            ·{' '}
                            {entry.correct
                              ? entry.actualPattern
                              : `${entry.guessedPattern} → ${entry.actualPattern}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Step 2 — Patterns & Mistake Lessons Digest */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Step 2 · Weekly Digest
            </span>
            <h2 className="mt-0.5 text-lg font-semibold text-white">
              Patterns &amp; Mistake Lessons Digest
            </h2>
            <p className="text-xs text-slate-400">
              Lock in your hard-won rules and revisit the Java templates touched
              this week.
            </p>
          </div>

          {/* Sub-tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDigestTab('rules')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                digestTab === 'rules'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
              This Week&apos;s Mistake Rules
              <span className="rounded bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-300">
                {recentLogs.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDigestTab('patterns')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                digestTab === 'patterns'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:bg-slate-950 hover:text-slate-200'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-sky-400" />
              Patterns Touched This Week
              <span className="rounded bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-300">
                {patternsTouched.length}
              </span>
            </button>
          </div>
        </div>

        {digestTab === 'rules' ? (
          recentLogs.length === 0 ? (
            <div className="py-8 text-center">
              <Lightbulb className="mx-auto h-7 w-7 text-slate-600" />
              <p className="mt-2 text-sm font-medium text-slate-300">
                No mistake lessons logged in the last 7 days.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Fill in reflection notes when logging an attempt to build your
                weekly rulebook.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {recentLogs.map((log) => {
                const isReviewed = Boolean(reviewedRules[log._id]);
                const prob = log.problemId;

                return (
                  <article
                    key={log._id}
                    className={`rounded-xl border p-4 transition ${
                      isReviewed
                        ? 'border-emerald-500/35 bg-emerald-500/5'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-white">
                            {prob?.title || 'Problem Note'}
                          </h3>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                              RATING_BADGE_STYLES[log.rating] ||
                              'border-slate-700 bg-slate-800 text-slate-300'
                            }`}
                          >
                            {log.rating}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {prob?.topic} · {prob?.pattern} ·{' '}
                          {formatAttemptDate(log.attemptedAt)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleRuleReviewed(log._id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          isReviewed
                            ? 'border-emerald-500/45 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:text-white'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {isReviewed ? 'Reviewed ✓' : 'Mark Reviewed'}
                      </button>
                    </div>

                    <div className="mt-4 space-y-3">
                      {log.ruleToRemember?.trim() && (
                        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                            <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
                            Rule to Remember
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-amber-100">
                            {log.ruleToRemember}
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {log.patternSignal?.trim() && (
                          <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-purple-300">
                              <Radar className="h-3.5 w-3.5 text-purple-400" />
                              Pattern Signal
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                              {log.patternSignal}
                            </p>
                          </div>
                        )}

                        {log.whereStuck?.trim() && (
                          <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-300">
                              <AlertTriangle className="h-3.5 w-3.5 text-orange-400" />
                              Where I Got Stuck
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                              {log.whereStuck}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : patternsTouched.length === 0 ? (
          <div className="py-8 text-center">
            <Brain className="mx-auto h-7 w-7 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-300">
              No patterns practiced in the last 7 days yet.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {patternsTouched.map((pat) => {
              const hasPlaybook = Boolean(
                pat.intuition?.trim() ||
                  pat.constraintSignals?.trim() ||
                  pat.javaTemplate?.trim()
              );

              return (
                <article
                  key={pat._id}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-white">
                          {pat.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {pat.topic}
                        </p>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          pat.learned
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {pat.learned ? 'Learned' : 'In Progress'}
                      </span>
                    </div>

                    {!hasPlaybook ? (
                      <div className="mt-4 rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3.5 text-xs text-slate-400">
                        <p>No playbook notes added for this pattern yet.</p>
                        <Link
                          to="/roadmap"
                          className="mt-2 inline-flex items-center gap-1 font-medium text-sky-400 transition hover:text-sky-300 hover:underline"
                        >
                          Add intuition &amp; Java template in Roadmap →
                        </Link>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {pat.intuition?.trim() && (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                              Intuition
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                              {pat.intuition}
                            </p>
                          </div>
                        )}

                        {pat.constraintSignals?.trim() && (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
                              Constraint Signals
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                              {pat.constraintSignals}
                            </p>
                          </div>
                        )}

                        {pat.javaTemplate?.trim() && (
                          <div>
                            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                              <Code2 className="h-3.5 w-3.5" />
                              Java Template
                            </p>
                            <pre className="mt-1.5 max-h-52 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-emerald-200">
                              {pat.javaTemplate}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Step 3 — Re-Solve Your Weakest 2 Problems */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="border-b border-slate-800 pb-4">
          <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-orange-400">
            <Flame className="h-3.5 w-3.5" />
            Step 3 · Targeted Re-Solve
          </span>
          <h2 className="mt-0.5 text-lg font-semibold text-white">
            Re-Solve Your Weakest 2 Problems
          </h2>
          <p className="text-xs text-slate-400">
            Selected from your lowest FSRS ratings and slowest solve times over
            the past 7 days. Progress &amp; updated FSRS schedules sync across
            Today and History.
          </p>
        </div>

        {weakestProblems.length === 0 ? (
          <div className="py-8 text-center">
            <Flame className="mx-auto h-7 w-7 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-300">
              No weak problems flagged from the last 7 days.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Solve problems from your Today Queue first, then revisit here on
              Sunday.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {weakestProblems.map((prob) => {
              const isReattempted = Boolean(prob.reattemptedInSession);
              const dueInfo = formatRevisionDue(prob.nextReviewDate);

              return (
                <article
                  key={prob.problemId}
                  className={`flex flex-col justify-between rounded-xl border p-5 transition ${
                    isReattempted
                      ? 'border-emerald-500/40 bg-emerald-500/5'
                      : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            RATING_BADGE_STYLES[prob.rating] ||
                            'border-slate-700 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {isReattempted ? 'Latest Rating' : 'Last Rating'}:{' '}
                          {prob.rating}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {prob.timeTakenMinutes} mins
                        </span>
                      </div>

                      {isReattempted && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Re-attempted ✓
                        </span>
                      )}
                    </div>

                    <h3 className="mt-3 text-lg font-semibold text-white">
                      {prob.title}
                    </h3>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300">
                        {prob.topic}
                      </span>
                      <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-medium text-sky-300">
                        {prob.pattern}
                      </span>
                      <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-400">
                        {formatPlatform(prob.platform)}
                      </span>
                    </div>

                    {prob.nextReviewDate && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 font-medium ${
                            DUE_TONE_CLASSES[dueInfo.tone]
                          }`}
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          Next Review: {dueInfo.text}
                        </span>
                        {prob.reps > 0 && (
                          <span className="text-[11px] text-slate-400">
                            {prob.reps} {prob.reps === 1 ? 'rep' : 'reps'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-800/80 pt-4">
                    <a
                      href={safeHref(prob.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                    >
                      Open Problem
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() =>
                        setReattemptProblem({
                          ...prob,
                          _id: prob.problemId,
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Re-Attempt Now
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Re-Attempt Modal */}
      {reattemptProblem && (
        <AttemptModal
          problem={reattemptProblem}
          attemptExtra={{
            fromWeekly: true,
            initialRating: reattemptProblem.initialRating,
            initialTimeMinutes: reattemptProblem.initialTimeMinutes,
          }}
          onClose={() => setReattemptProblem(null)}
          onAttemptLogged={handleWeakestAttemptLogged}
        />
      )}
    </div>
  );
}
