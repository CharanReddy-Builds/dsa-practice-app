import { useRef, useState } from 'react';
import { AlertCircle, Loader2, Plus, X } from 'lucide-react';
import { addGear1Problem } from '../api/client.js';

const COMMON_TOPICS = [
  'Stack & Queue',
  'Getting Started',
  'Arrays & Strings',
  'Sorting Algorithms',
  'Binary Search',
  'Two Pointer Technique',
  'Recursion & Backtracking',
  'Bit Manipulation',
  'Linked List',
  'Number Theory',
  'Greedy Algorithms',
  'Trees',
  'Hashmap & Heaps',
  'Graphs',
  'Dynamic Programming',
  'Trie or Prefix Tree',
];

const TRACK_OPTIONS = [
  { value: 'live', label: 'Live Class' },
  { value: 'backlog', label: 'Backlog' },
  { value: 'upcoming', label: 'Upcoming' },
];

export default function AddGear1Modal({
  patternsList = [],
  onClose,
  onSuccess,
}) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [topic, setTopic] = useState('Stack & Queue');
  const [pattern, setPattern] = useState('');
  const [track, setTrack] = useState('live');

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError('');
    setSubmitting(true);

    try {
      const data = await addGear1Problem({
        title: title.trim(),
        url: url.trim(),
        topic: topic.trim(),
        pattern: pattern.trim(),
        track,
      });
      await Promise.resolve(onSuccess(data));
      onClose();
    } catch (err) {
      submittingRef.current = false;
      if (err.status === 409) {
        const existingTitle = err.data?.existingProblem?.title;
        setError(
          existingTitle
            ? `This URL already exists in your sheet as "${existingTitle}".`
            : err.message || 'A problem with this URL already exists.'
        );
      } else {
        setError(err.message || 'Could not add Gear 1 problem.');
      }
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
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-sky-400">
              Apna College DSA Sheet
            </p>
            <h2 className="text-lg font-semibold text-white">
              Quick-Add Gear 1 Problem
            </h2>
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

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="gear1-title"
              className="block text-xs font-medium text-slate-300"
            >
              Problem Title
            </label>
            <input
              id="gear1-title"
              type="text"
              required
              placeholder="e.g. Next Greater Element I"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="gear1-url"
              className="block text-xs font-medium text-slate-300"
            >
              Problem URL
            </label>
            <input
              id="gear1-url"
              type="url"
              required
              placeholder="https://leetcode.com/problems/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="gear1-topic"
                className="block text-xs font-medium text-slate-300"
              >
                Topic
              </label>
              <input
                id="gear1-topic"
                type="text"
                required
                list="gear1-topics-list"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Stack & Queue"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <datalist id="gear1-topics-list">
                {COMMON_TOPICS.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="gear1-pattern"
                className="block text-xs font-medium text-slate-300"
              >
                Pattern
              </label>
              <input
                id="gear1-pattern"
                type="text"
                required
                list="gear1-patterns-list"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="Pick existing or type new"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <datalist id="gear1-patterns-list">
                {patternsList.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-300">
              Track
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {TRACK_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTrack(opt.value)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    track === opt.value
                      ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add Gear 1
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
