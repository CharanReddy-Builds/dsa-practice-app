import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  ExternalLink,
  FileText,
  Lightbulb,
  Loader2,
  Radar,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { getBlogById, getBlogs } from '../api/client.js';
import {
  formatAttemptDate,
  formatPlatform,
  formatShortDate,
  RATING_BADGE_STYLES,
  safeHref,
} from '../utils/formatters.js';

const RATING_OPTIONS = ['All', 'Again', 'Hard', 'Good', 'Easy'];

function formatBlindGuessLabel(log) {
  if (log.patternGuessCorrect === true) {
    return log.guessedPattern?.trim()
      ? `Correct (${log.guessedPattern.trim()})`
      : 'Correct';
  }
  if (log.patternGuessCorrect === false) {
    return log.guessedPattern?.trim()
      ? `Missed (${log.guessedPattern.trim()})`
      : 'Missed';
  }
  return 'N/A';
}

export default function MistakeBlogs({ refreshTrigger = 0 }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlAttemptId = searchParams.get('attemptId');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [patternFilter, setPatternFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');

  const [blogs, setBlogs] = useState([]);
  const [topicOptions, setTopicOptions] = useState([]);
  const [patternOptions, setPatternOptions] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedId, setSelectedId] = useState(urlAttemptId || null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(urlAttemptId));
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [showRawMarkdown, setShowRawMarkdown] = useState(false);

  // Sync URL query param (?attemptId=...) when navigated from History page.
  useEffect(() => {
    if (urlAttemptId) {
      setSelectedId(urlAttemptId);
      setMobileDetailOpen(true);
    }
  }, [urlAttemptId]);

  // Debounce search query slightly for smooth typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch filtered blogs list whenever filters change.
  const loadBlogs = useCallback(async () => {
    setLoadingList(true);
    setListError('');
    try {
      const data = await getBlogs({
        search: debouncedSearch,
        topic: topicFilter,
        pattern: patternFilter,
        rating: ratingFilter,
      });
      const items = data?.blogs || [];
      setBlogs(items);

      // Populate full topic/pattern filter options when viewing unfiltered set.
      const isUnfiltered =
        !debouncedSearch && !topicFilter && !patternFilter && !ratingFilter;
      if (isUnfiltered) {
        const topics = [
          ...new Set(items.map((b) => b.problemId?.topic).filter(Boolean)),
        ].sort((a, b) => a.localeCompare(b));
        const patterns = [
          ...new Set(items.map((b) => b.problemId?.pattern).filter(Boolean)),
        ].sort((a, b) => a.localeCompare(b));
        setTopicOptions(topics);
        setPatternOptions(patterns);
      }

      setSelectedId((prev) => {
        if (prev && items.some((b) => b._id === prev)) return prev;
        return items[0]?._id || null;
      });
    } catch (err) {
      setListError(err.message || 'Failed to load mistake blogs.');
    } finally {
      setLoadingList(false);
    }
  }, [debouncedSearch, topicFilter, patternFilter, ratingFilter]);

  useEffect(() => {
    loadBlogs();
  }, [loadBlogs, refreshTrigger]);

  // Fetch selected blog detail via GET /api/blogs/:attemptId.
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError('');
      return;
    }

    let cancelled = false;
    setLoadingDetail(true);
    setDetailError('');
    setShowRawMarkdown(false);

    getBlogById(selectedId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setDetail(null);
          setDetailError(err.message || 'Could not load blog note.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const handleSelectBlog = (attemptId) => {
    setSelectedId(attemptId);
    setMobileDetailOpen(true);
    if (searchParams.has('attemptId')) {
      setSearchParams({ attemptId }, { replace: true });
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setTopicFilter('');
    setPatternFilter('');
    setRatingFilter('');
    if (searchParams.has('attemptId')) {
      setSearchParams({}, { replace: true });
    }
  };

  const hasActiveFilters = Boolean(
    searchInput || topicFilter || patternFilter || ratingFilter
  );

  const selectedLog = detail?.attemptLog;
  const selectedProblem = detail?.problem;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Reflection Archive &amp; Exported Markdown
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Mistake &amp; Lesson Blogs
          </h1>
        </div>

        <span className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-slate-300">
          {blogs.length} {blogs.length === 1 ? 'note' : 'notes'} shown
        </span>
      </div>

      {/* Filter Bar */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Search Input */}
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search problem, stuck point, signal, or rule..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-8 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Topic Dropdown */}
          <div className="md:col-span-3">
            <select
              aria-label="Filter by topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All Topics</option>
              {topicOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Pattern Dropdown */}
          <div className="md:col-span-4">
            <select
              aria-label="Filter by pattern"
              value={patternFilter}
              onChange={(e) => setPatternFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All Patterns</option>
              {patternOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rating Pills + Reset */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-slate-400">Rating:</span>
            {RATING_OPTIONS.map((opt) => {
              const value = opt === 'All' ? '' : opt;
              const active = ratingFilter === value;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setRatingFilter(value)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-sky-400 transition hover:text-sky-300"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {listError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {listError}
        </div>
      )}

      {/* Main Content */}
      {loadingList ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
            Loading mistake blogs...
          </div>
        </div>
      ) : blogs.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-500" />
          <h2 className="mt-3 text-base font-semibold text-white">
            {hasActiveFilters
              ? 'No notes match your current filters'
              : 'No mistake blogs logged yet'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            {hasActiveFilters
              ? 'Try clearing your search query or switching Topic, Pattern, or Rating filters.'
              : 'When you fill out "Where I Got Stuck", "Pattern Signal", or "Rule to Remember" while logging an attempt, a searchable Markdown blog note is saved automatically.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Clear All Filters
            </button>
          ) : (
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              Go to Today&apos;s Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Pane: Note Cards */}
          <div
            className={`space-y-2.5 lg:col-span-5 ${
              mobileDetailOpen ? 'hidden lg:block' : 'block'
            }`}
          >
            {blogs.map((item) => {
              const isSelected = selectedId === item._id;
              const prob = item.problemId;
              const rulePreview = item.ruleToRemember?.trim();
              const fallbackPreview =
                item.patternSignal?.trim() || item.whereStuck?.trim();

              return (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => handleSelectBlog(item._id)}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-sky-500/60 bg-slate-900 ring-1 ring-sky-500/30'
                      : 'border-slate-800 bg-slate-900/75 hover:border-slate-700 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs text-slate-400">
                      {formatShortDate(item.attemptedAt)}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        RATING_BADGE_STYLES[item.rating] ||
                        'border-slate-700 bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.rating}
                    </span>
                  </div>

                  <h3 className="mt-1.5 line-clamp-1 text-sm font-semibold text-white">
                    {prob?.title || 'Problem Record'}
                  </h3>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {prob?.pattern && (
                      <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                        {prob.pattern}
                      </span>
                    )}
                    {prob?.topic && (
                      <span className="text-[11px] text-slate-400">
                        {prob.topic}
                      </span>
                    )}
                  </div>

                  {rulePreview ? (
                    <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
                      <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="line-clamp-1 font-medium">
                        {rulePreview}
                      </span>
                    </div>
                  ) : fallbackPreview ? (
                    <p className="mt-2.5 line-clamp-1 text-xs text-slate-400">
                      {fallbackPreview}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Right Pane: Detail Reader */}
          <div
            className={`lg:col-span-7 ${
              mobileDetailOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6 lg:sticky lg:top-24">
              {mobileDetailOpen && (
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 lg:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Notes
                </button>
              )}

              {loadingDetail ? (
                <div className="flex min-h-[260px] items-center justify-center">
                  <div className="flex items-center gap-2.5 text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                    Loading reflection detail...
                  </div>
                </div>
              ) : detailError ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200">
                  {detailError}
                </div>
              ) : !selectedLog ? (
                <div className="flex min-h-[260px] flex-col items-center justify-center text-center text-slate-400">
                  <BookOpen className="h-7 w-7 text-slate-600" />
                  <p className="mt-2 text-sm">
                    Select a note from the list to read its full breakdown.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Problem Title & Metadata */}
                  <div className="border-b border-slate-800 pb-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-400">
                          {formatAttemptDate(selectedLog.attemptedAt)}
                        </p>
                        <h2 className="mt-1 text-xl font-semibold text-white">
                          {selectedProblem?.title || 'Problem Reflection'}
                        </h2>
                      </div>

                      {safeHref(selectedProblem?.url) && (
                        <a
                          href={safeHref(selectedProblem.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                        >
                          Open Problem
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      {selectedProblem?.topic && (
                        <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                          {selectedProblem.topic}
                        </span>
                      )}
                      {selectedProblem?.pattern && (
                        <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-medium text-sky-300">
                          {selectedProblem.pattern}
                        </span>
                      )}
                      {selectedProblem?.platform && (
                        <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                          {formatPlatform(selectedProblem.platform)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                        <Clock className="h-3 w-3 text-slate-400" />
                        {selectedLog.timeTakenMinutes} mins
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-semibold ${
                          RATING_BADGE_STYLES[selectedLog.rating] ||
                          'border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {selectedLog.rating}
                      </span>
                      <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                        Blind Guess: {formatBlindGuessLabel(selectedLog)}
                      </span>
                    </div>
                  </div>

                  {/* Rule to Remember (Prominent First or Clear Section) */}
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                      <Lightbulb className="h-4 w-4 text-amber-400" />
                      Rule to Remember
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-amber-100">
                      {selectedLog.ruleToRemember?.trim() || 'None noted.'}
                    </p>
                  </div>

                  {/* Where I Got Stuck */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <AlertTriangle className="h-4 w-4 text-orange-400" />
                      Where I Got Stuck
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {selectedLog.whereStuck?.trim() || 'None noted.'}
                    </p>
                  </div>

                  {/* The Pattern Signal */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <Radar className="h-4 w-4 text-purple-400" />
                      The Pattern Signal
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {selectedLog.patternSignal?.trim() || 'None noted.'}
                    </p>
                  </div>

                  {/* Local Markdown File Path & Raw Preview Toggle */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs text-slate-300">
                        <FileText className="h-4 w-4 shrink-0 text-sky-400" />
                        <span className="shrink-0 text-slate-400">
                          Markdown File:
                        </span>
                        <code className="truncate rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                          {selectedLog.markdownFilePath ||
                            'Generated dynamically (no path recorded)'}
                        </code>
                      </div>

                      {detail?.markdown && (
                        <button
                          type="button"
                          onClick={() => setShowRawMarkdown((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800"
                        >
                          <Sparkles className="h-3 w-3 text-sky-400" />
                          {showRawMarkdown ? 'Hide Raw .md' : 'View Raw .md'}
                        </button>
                      )}
                    </div>

                    {showRawMarkdown && detail?.markdown && (
                      <pre className="mt-3 max-h-64 overflow-auto rounded-lg border border-slate-800 bg-slate-900/90 p-3 font-mono text-xs leading-relaxed text-slate-300">
                        {detail.markdown}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
