import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { getRoadmap, updatePattern } from '../api/client.js';
import PatternPlaybookDrawer from '../components/PatternPlaybookDrawer.jsx';
import { TRACK_META } from '../utils/formatters.js';

const TRACK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live Class' },
  { key: 'backlog', label: 'Backlog' },
  { key: 'upcoming', label: 'Upcoming' },
];

function pct(done, total) {
  if (!total) return 0;
  return Math.min(100, Math.round((done / total) * 100));
}

export default function Roadmap({ refreshTrigger = 0, onPatternsUpdated }) {
  const [roadmap, setRoadmap] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [trackFilter, setTrackFilter] = useState('all');
  const [expandedTopics, setExpandedTopics] = useState({});
  const [togglingId, setTogglingId] = useState(null);
  const [activePattern, setActivePattern] = useState(null);

  const loadRoadmap = useCallback(async () => {
    setError('');
    try {
      const data = await getRoadmap();
      const topics = data?.roadmap || [];
      setRoadmap(topics);
      // Expand the first topic on initial load so patterns & playbook controls are immediately discoverable.
      setExpandedTopics((prev) => {
        if (Object.keys(prev).length > 0 || topics.length === 0) return prev;
        return { [topics[0].topic]: true };
      });
    } catch (err) {
      setError(err.message || 'Failed to load roadmap.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoadmap();
  }, [loadRoadmap, refreshTrigger]);

  const trackCounts = useMemo(() => {
    const counts = { all: roadmap.length, live: 0, backlog: 0, upcoming: 0 };
    for (const item of roadmap) {
      if (counts[item.track] != null) counts[item.track]++;
    }
    return counts;
  }, [roadmap]);

  const totals = useMemo(() => {
    let patternsLearned = 0;
    let totalPatterns = 0;
    let completedProblems = 0;
    let totalProblems = 0;
    for (const item of roadmap) {
      patternsLearned += item.learnedPatterns || 0;
      totalPatterns += item.totalPatterns || 0;
      completedProblems += item.completedProblems || 0;
      totalProblems += item.totalProblems || 0;
    }
    return {
      patternsLearned,
      totalPatterns,
      completedProblems,
      totalProblems,
    };
  }, [roadmap]);

  const filteredTopics = useMemo(() => {
    if (trackFilter === 'all') return roadmap;
    return roadmap.filter((t) => t.track === trackFilter);
  }, [roadmap, trackFilter]);

  const toggleTopic = (topicName) => {
    setExpandedTopics((prev) => ({
      ...prev,
      [topicName]: !prev[topicName],
    }));
  };

  const setAllExpanded = (expanded) => {
    const next = {};
    for (const topic of filteredTopics) {
      next[topic.topic] = expanded;
    }
    setExpandedTopics((prev) => ({ ...prev, ...next }));
  };

  const mergeUpdatedPattern = (updated) => {
    setRoadmap((prev) =>
      prev.map((topicEntry) => {
        const hasMatch = topicEntry.patterns.some((p) => p._id === updated._id);
        if (!hasMatch) return topicEntry;

        const nextPatterns = topicEntry.patterns.map((p) =>
          p._id === updated._id
            ? {
                ...p,
                learned: updated.learned,
                intuition: updated.intuition ?? '',
                constraintSignals: updated.constraintSignals ?? '',
                javaTemplate: updated.javaTemplate ?? '',
              }
            : p
        );

        return {
          ...topicEntry,
          learnedPatterns: nextPatterns.filter((p) => p.learned).length,
          patterns: nextPatterns,
        };
      })
    );

    setActivePattern((prev) =>
      prev && prev._id === updated._id
        ? {
            ...prev,
            learned: updated.learned,
            intuition: updated.intuition ?? '',
            constraintSignals: updated.constraintSignals ?? '',
            javaTemplate: updated.javaTemplate ?? '',
          }
        : prev
    );
  };

  const handleToggleLearned = async (pattern) => {
    setTogglingId(pattern._id);
    setError('');
    try {
      const data = await updatePattern(pattern._id, {
        learned: !pattern.learned,
      });
      if (data?.pattern) {
        mergeUpdatedPattern(data.pattern);
      }
      onPatternsUpdated?.();
    } catch (err) {
      setError(err.message || 'Could not update pattern status.');
    } finally {
      setTogglingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          Loading topic &amp; pattern roadmap...
        </div>
      </div>
    );
  }

  if (error && roadmap.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center">
        <p className="text-sm font-medium text-red-200">{error}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            loadRoadmap();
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Curriculum Overview · {roadmap.length} Topics
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Patterns &amp; Roadmap
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs">
            <span className="text-slate-400">Patterns Learned: </span>
            <span className="font-semibold text-emerald-300">
              {totals.patternsLearned} / {totals.totalPatterns}
            </span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs">
            <span className="text-slate-400">Problems Completed: </span>
            <span className="font-semibold text-sky-300">
              {totals.completedProblems} / {totals.totalProblems}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Track Filter Pills + Expand Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {TRACK_FILTERS.map((filter) => {
            const active = trackFilter === filter.key;
            return (
              <button
                key={filter.key}
                type="button"
                onClick={() => setTrackFilter(filter.key)}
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
                  {trackCounts[filter.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        {filteredTopics.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setAllExpanded(true)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={() => setAllExpanded(false)}
              className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
            >
              Collapse All
            </button>
          </div>
        )}
      </div>

      {/* Topic Cards */}
      {filteredTopics.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
          <Layers className="mx-auto h-7 w-7 text-slate-500" />
          <p className="mt-3 text-sm font-medium text-slate-300">
            No topics in this track yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Switch tracks above or add problems with &ldquo;+ Add Gear 1&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredTopics.map((topic) => {
            const isExpanded = Boolean(expandedTopics[topic.topic]);
            const trackMeta = TRACK_META[topic.track] || TRACK_META.upcoming;
            const patternsPct = pct(topic.learnedPatterns, topic.totalPatterns);
            const problemsPct = pct(topic.completedProblems, topic.totalProblems);

            return (
              <section
                key={topic.topic}
                className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 transition-colors"
              >
                {/* Topic Header Toggle */}
                <button
                  type="button"
                  onClick={() => toggleTopic(topic.topic)}
                  aria-expanded={isExpanded}
                  className="flex w-full flex-col gap-4 px-5 py-4 text-left transition hover:bg-slate-800/35 md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-400">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-semibold text-white">
                          {topic.topic}
                        </h2>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${trackMeta.badgeClass}`}
                        >
                          {trackMeta.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {topic.totalPatterns}{' '}
                        {topic.totalPatterns === 1 ? 'pattern' : 'patterns'} ·{' '}
                        {topic.totalProblems}{' '}
                        {topic.totalProblems === 1 ? 'problem' : 'problems'}
                      </p>
                    </div>
                  </div>

                  {/* Dual Progress Bars */}
                  <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 md:w-96 md:shrink-0">
                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Patterns Learned</span>
                        <span className="font-semibold text-emerald-300">
                          {topic.learnedPatterns} / {topic.totalPatterns}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${patternsPct}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Problems Solved</span>
                        <span className="font-semibold text-sky-300">
                          {topic.completedProblems} / {topic.totalProblems}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-sky-400 transition-all duration-300"
                          style={{ width: `${problemsPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </button>

                {/* Expanded Pattern List */}
                {isExpanded && (
                  <div className="border-t border-slate-800/80 bg-slate-950/40 px-5 py-4">
                    {topic.patterns.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No patterns recorded for this topic yet.
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {topic.patterns.map((pat) => {
                          const isToggling = togglingId === pat._id;
                          const hasPlaybookNotes = Boolean(
                            pat.intuition?.trim() ||
                              pat.constraintSignals?.trim() ||
                              pat.javaTemplate?.trim()
                          );

                          return (
                            <li
                              key={pat._id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-medium text-slate-100">
                                    {pat.name}
                                  </span>
                                  {hasPlaybookNotes && (
                                    <span className="inline-flex items-center gap-1 rounded border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-medium text-purple-300">
                                      <Sparkles className="h-2.5 w-2.5" />
                                      Playbook Notes
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                  <span>
                                    {pat.completedProblems ?? 0} /{' '}
                                    {pat.totalProblems ?? 0} problems solved
                                  </span>
                                  {pat.theoryLinks?.length > 0 && (
                                    <span>
                                      · {pat.theoryLinks.length}{' '}
                                      {pat.theoryLinks.length === 1
                                        ? 'theory link'
                                        : 'theory links'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isToggling}
                                  onClick={() => handleToggleLearned(pat)}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                    pat.learned
                                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                                  }`}
                                >
                                  {isToggling ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : pat.learned ? (
                                    <Check className="h-3.5 w-3.5" />
                                  ) : null}
                                  {pat.learned ? 'Learned' : 'Not Learned'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setActivePattern(pat)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/20"
                                >
                                  <BookOpen className="h-3.5 w-3.5" />
                                  Open Playbook
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Side Drawer for Pattern Playbook */}
      <PatternPlaybookDrawer
        pattern={activePattern}
        onClose={() => setActivePattern(null)}
        onPatternUpdated={mergeUpdatedPattern}
      />
    </div>
  );
}
