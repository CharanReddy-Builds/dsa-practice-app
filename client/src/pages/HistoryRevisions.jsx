import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { getHistory } from '../api/client.js';
import AttemptModal from '../components/AttemptModal.jsx';
import {
  formatAttemptDate,
  formatPlatform,
  formatRevisionDue,
  RATING_BADGE_STYLES,
  safeHref,
  STATUS_META,
} from '../utils/formatters.js';

const REVISION_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'dueNow', label: 'Due Now' },
  { key: 'learning', label: 'Learning' },
  { key: 'review', label: 'Review' },
  { key: 'mastered', label: 'Mastered' },
];

const DUE_TONE_CLASSES = {
  overdue: 'border-red-500/35 bg-red-500/15 text-red-300',
  dueToday: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  upcoming: 'border-slate-700 bg-slate-950 text-slate-300',
  neutral: 'border-slate-800 bg-slate-950 text-slate-400',
};

function hasReflectionNotes(log) {
  return Boolean(
    log.whereStuck?.trim() ||
      log.patternSignal?.trim() ||
      log.ruleToRemember?.trim() ||
      log.markdownFilePath?.trim()
  );
}

export default function HistoryRevisions({
  refreshTrigger = 0,
  onDataUpdated,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('schedule');
  const [scheduleFilter, setScheduleFilter] = useState('all');
  const [reattemptProblem, setReattemptProblem] = useState(null);

  const loadHistory = useCallback(async () => {
    setError('');
    try {
      const res = await getHistory();
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load revisions & history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshTrigger]);

  const stats = data?.stats || {
    totalSolved: 0,
    dueNow: 0,
    learningCount: 0,
    reviewCount: 0,
    masteredCount: 0,
    patternsLearned: 0,
    totalPatterns: 0,
  };

  const revisionQueue = useMemo(() => data?.revisionQueue || [], [data]);
  const attemptHistory = useMemo(() => data?.attemptHistory || [], [data]);

  const filterCounts = useMemo(() => {
    let dueNow = 0;
    let learning = 0;
    let review = 0;
    let mastered = 0;

    for (const prob of revisionQueue) {
      if (formatRevisionDue(prob.fsrs?.due).isDueNow) dueNow++;
      if (prob.status === 'learning') learning++;
      else if (prob.status === 'review') review++;
      else if (prob.status === 'mastered') mastered++;
    }

    return {
      all: revisionQueue.length,
      dueNow,
      learning,
      review,
      mastered,
    };
  }, [revisionQueue]);

  const filteredRevisionQueue = useMemo(() => {
    if (scheduleFilter === 'all') return revisionQueue;
    if (scheduleFilter === 'dueNow') {
      return revisionQueue.filter((p) => formatRevisionDue(p.fsrs?.due).isDueNow);
    }
    return revisionQueue.filter((p) => p.status === scheduleFilter);
  }, [revisionQueue, scheduleFilter]);

  const handleAttemptLogged = async () => {
    await loadHistory();
    onDataUpdated?.();
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          Loading revision schedule &amp; attempt history...
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
        <p className="text-sm font-medium text-red-200">{error}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadHistory();
          }}
          className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
          FSRS Memory State &amp; Practice Logs
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          Revisions &amp; History
        </h1>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Top 5 KPI Stat Cards */}
      <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Solved</span>
            <CheckCircle2 className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {stats.totalSolved}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 transition ${
            stats.dueNow > 0
              ? 'border-amber-500/45 bg-amber-500/10'
              : 'border-slate-800 bg-slate-900'
          }`}
        >
          <div
            className={`flex items-center justify-between text-xs ${
              stats.dueNow > 0 ? 'text-amber-200' : 'text-slate-400'
            }`}
          >
            <span>Due for Revision</span>
            <CalendarClock
              className={`h-4 w-4 ${
                stats.dueNow > 0 ? 'text-amber-400' : 'text-slate-500'
              }`}
            />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold ${
              stats.dueNow > 0 ? 'text-amber-200' : 'text-white'
            }`}
          >
            {stats.dueNow}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Weak / Learning</span>
            <Target className="h-4 w-4 text-orange-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {stats.learningCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Mastered</span>
            <Trophy className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-emerald-300">
            {stats.masteredCount}
          </p>
        </div>

        <div className="col-span-2 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Patterns Learned</span>
            <Sparkles className="h-4 w-4 text-purple-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {stats.patternsLearned}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {stats.totalPatterns}
            </span>
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('schedule')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === 'schedule'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
          }`}
        >
          <CalendarClock className="h-4 w-4" />
          Revision Schedule
          <span className="rounded bg-slate-950/70 px-1.5 py-0.5 text-xs text-slate-300">
            {revisionQueue.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === 'history'
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
          }`}
        >
          <History className="h-4 w-4" />
          Attempt History
          <span className="rounded bg-slate-950/70 px-1.5 py-0.5 text-xs text-slate-300">
            {attemptHistory.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Revision Schedule */}
      {activeTab === 'schedule' && (
        <div className="space-y-4">
          {revisionQueue.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
              <CalendarClock className="mx-auto h-8 w-8 text-slate-500" />
              <h2 className="mt-3 text-base font-semibold text-white">
                No problems scheduled for revision yet
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                Complete a problem from Today&apos;s Practice Queue and log your
                FSRS rating to build your personalized revision schedule.
              </p>
              <Link
                to="/"
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                Go to Today&apos;s Queue
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {REVISION_FILTERS.map((filter) => {
                  const active = scheduleFilter === filter.key;
                  const count = filterCounts[filter.key] ?? 0;
                  return (
                    <button
                      key={filter.key}
                      type="button"
                      onClick={() => setScheduleFilter(filter.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <span>{filter.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'bg-sky-500/20 text-sky-200'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {filteredRevisionQueue.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
                  No problems match this status filter.
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950/60 text-xs uppercase tracking-wider text-slate-400">
                          <th className="px-4 py-3 font-medium">Problem</th>
                          <th className="px-4 py-3 font-medium">
                            Topic &amp; Pattern
                          </th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium">
                            Reps / Lapses
                          </th>
                          <th className="px-4 py-3 font-medium">Next Review</th>
                          <th className="px-4 py-3 text-right font-medium">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {filteredRevisionQueue.map((prob) => {
                          const statusMeta =
                            STATUS_META[prob.status] || STATUS_META.new;
                          const dueInfo = formatRevisionDue(prob.fsrs?.due);

                          return (
                            <tr
                              key={prob._id}
                              className="transition hover:bg-slate-800/35"
                            >
                              <td className="px-4 py-3.5">
                                <a
                                  href={safeHref(prob.url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 font-medium text-slate-100 transition hover:text-sky-300 hover:underline"
                                >
                                  <span>{prob.title}</span>
                                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                </a>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {formatPlatform(prob.platform)} · Gear{' '}
                                  {prob.gear}
                                </p>
                              </td>

                              <td className="px-4 py-3.5">
                                <div className="flex flex-col items-start gap-1">
                                  <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300">
                                    {prob.topic}
                                  </span>
                                  <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                                    {prob.pattern}
                                  </span>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </td>

                              <td className="px-4 py-3.5 text-xs text-slate-300">
                                <span className="font-semibold text-white">
                                  {prob.fsrs?.reps ?? 0}
                                </span>{' '}
                                reps ·{' '}
                                <span
                                  className={
                                    (prob.fsrs?.lapses ?? 0) > 0
                                      ? 'font-semibold text-orange-300'
                                      : 'text-slate-400'
                                  }
                                >
                                  {prob.fsrs?.lapses ?? 0}
                                </span>{' '}
                                lapses
                              </td>

                              <td className="px-4 py-3.5">
                                <span
                                  className={`inline-block rounded-md border px-2.5 py-0.5 text-xs font-medium ${
                                    DUE_TONE_CLASSES[dueInfo.tone]
                                  }`}
                                >
                                  {dueInfo.text}
                                </span>
                              </td>

                              <td className="px-4 py-3.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setReattemptProblem(prob)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800 hover:text-white"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Re-attempt
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Attempt History */}
      {activeTab === 'history' && (
        <div>
          {attemptHistory.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
              <History className="mx-auto h-8 w-8 text-slate-500" />
              <h2 className="mt-3 text-base font-semibold text-white">
                No attempt logs yet
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                Your chronological solve log will appear here after you submit
                your first attempt.
              </p>
              <Link
                to="/"
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
              >
                Go to Today&apos;s Queue
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {attemptHistory.map((log) => {
                const prob = log.problemId;
                const notesExist = hasReflectionNotes(log);

                let guessBadge;
                if (log.patternGuessCorrect === true) {
                  guessBadge = (
                    <span className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                      Pattern Guess: Correct
                    </span>
                  );
                } else if (log.patternGuessCorrect === false) {
                  guessBadge = (
                    <span className="rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                      Pattern Guess: Missed
                    </span>
                  );
                } else {
                  guessBadge = (
                    <span className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-xs text-slate-400">
                      Pattern Guess: N/A
                    </span>
                  );
                }

                return (
                  <article
                    key={log._id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{formatAttemptDate(log.attemptedAt)}</span>
                        {prob?.topic && (
                          <>
                            <span>·</span>
                            <span className="text-slate-300">{prob.topic}</span>
                          </>
                        )}
                        {prob?.pattern && (
                          <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-medium text-sky-300">
                            {prob.pattern}
                          </span>
                        )}
                      </div>

                      <div className="mt-1">
                        {safeHref(prob?.url) ? (
                          <a
                            href={safeHref(prob.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-base font-semibold text-white transition hover:text-sky-300 hover:underline"
                          >
                            <span>{prob.title || 'Deleted Problem'}</span>
                            <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                          </a>
                        ) : (
                          <span className="text-base font-semibold text-white">
                            {prob?.title || 'Problem Record'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300">
                        <Clock className="h-3 w-3 text-slate-400" />
                        {log.timeTakenMinutes}m
                      </span>

                      <span
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                          RATING_BADGE_STYLES[log.rating] ||
                          'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {log.rating}
                      </span>

                      {guessBadge}

                      {notesExist ? (
                        <Link
                          to={`/blogs?attemptId=${encodeURIComponent(log._id)}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-200 transition hover:bg-sky-500/20"
                        >
                          View Note →
                        </Link>
                      ) : (
                        <span className="px-2 text-xs text-slate-500">
                          No note
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Re-attempt Modal */}
      {reattemptProblem && (
        <AttemptModal
          problem={reattemptProblem}
          onClose={() => setReattemptProblem(null)}
          onAttemptLogged={handleAttemptLogged}
        />
      )}
    </div>
  );
}
