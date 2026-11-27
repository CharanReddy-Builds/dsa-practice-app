import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  ExternalLink,
  Lightbulb,
  Loader2,
  Radar,
  Save,
  X,
} from 'lucide-react';
import { updatePattern } from '../api/client.js';
import { safeHref } from '../utils/formatters.js';

/**
 * Slide-over Playbook drawer for inspecting a Pattern's mentor theory links
 * and editing personal intuition, constraint signals, and Java templates.
 */
export default function PatternPlaybookDrawer({
  pattern,
  onClose,
  onPatternUpdated,
}) {
  const [intuition, setIntuition] = useState('');
  const [constraintSignals, setConstraintSignals] = useState('');
  const [javaTemplate, setJavaTemplate] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const prevPatternIdRef = useRef(null);

  useEffect(() => {
    if (!pattern) {
      prevPatternIdRef.current = null;
      return;
    }
    setIntuition(pattern.intuition || '');
    setConstraintSignals(pattern.constraintSignals || '');
    setJavaTemplate(pattern.javaTemplate || '');
    if (prevPatternIdRef.current !== pattern._id) {
      prevPatternIdRef.current = pattern._id;
      setError('');
      setSavedNotice(false);
    }
  }, [pattern]);

  useEffect(() => {
    if (!pattern) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pattern, onClose]);

  if (!pattern) return null;

  const hasChanges =
    intuition !== (pattern.intuition || '') ||
    constraintSignals !== (pattern.constraintSignals || '') ||
    javaTemplate !== (pattern.javaTemplate || '');

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedNotice(false);

    try {
      const data = await updatePattern(pattern._id, {
        intuition,
        constraintSignals,
        javaTemplate,
      });
      if (data?.pattern) {
        onPatternUpdated(data.pattern);
      }
      setSavedNotice(true);
    } catch (err) {
      setError(err.message || 'Failed to save playbook notes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${pattern.name} Playbook`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-sky-400">
                <BookOpen className="h-3.5 w-3.5" />
                Pattern Playbook
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  pattern.learned
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {pattern.learned ? 'Learned' : 'Not Learned'}
              </span>
            </div>
            <h2 className="mt-1 truncate text-lg font-semibold text-white">
              {pattern.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Topic: <span className="text-slate-300">{pattern.topic}</span> ·{' '}
              {pattern.completedProblems ?? 0} / {pattern.totalProblems ?? 0}{' '}
              problems solved
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
            aria-label="Close playbook drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <form
          onSubmit={handleSave}
          className="flex flex-1 flex-col overflow-y-auto"
        >
          <div className="flex-1 space-y-6 p-6">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            {/* Mentor Theory Links */}
            <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Theory &amp; Bookmark References
              </h3>
              {pattern.theoryLinks?.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {pattern.theoryLinks.map((link) => (
                    <li key={link.url}>
                      <a
                        href={safeHref(link.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-sky-300 transition hover:border-sky-500/40 hover:bg-slate-900 hover:text-sky-200"
                      >
                        <span className="line-clamp-1 font-medium">
                          {link.title || link.url}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-sky-300" />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No theory bookmarks attached to this pattern.
                </p>
              )}
            </section>

            {/* Core Intuition */}
            <div>
              <label
                htmlFor="playbook-intuition"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
                Core Intuition &amp; Mental Model
              </label>
              <textarea
                id="playbook-intuition"
                rows={4}
                value={intuition}
                onChange={(e) => {
                  setIntuition(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder="Explain the core invariant or why this pattern beats brute force..."
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Constraint Signals */}
            <div>
              <label
                htmlFor="playbook-signals"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                <Radar className="h-3.5 w-3.5 text-purple-400" />
                Constraint Signals &amp; Triggers
              </label>
              <textarea
                id="playbook-signals"
                rows={3}
                value={constraintSignals}
                onChange={(e) => {
                  setConstraintSignals(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder="e.g. N <= 10^5, 'next greater/smaller element', contiguous subarray with positive numbers..."
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Java Template */}
            <div>
              <label
                htmlFor="playbook-java"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                <Code2 className="h-3.5 w-3.5 text-emerald-400" />
                Java Template
              </label>
              <textarea
                id="playbook-java"
                rows={9}
                spellCheck={false}
                value={javaTemplate}
                onChange={(e) => {
                  setJavaTemplate(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder={`Deque<Integer> st = new ArrayDeque<>();\nfor (int i = 0; i < n; i++) {\n    while (!st.isEmpty() && nums[st.peek()] < nums[i]) {\n        int idx = st.pop();\n    }\n    st.push(i);\n}`}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 font-mono text-xs leading-relaxed text-emerald-200 placeholder-slate-600 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/95 px-6 py-4">
            <div className="text-xs">
              {savedNotice ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Playbook saved to database
                </span>
              ) : hasChanges ? (
                <span className="text-amber-300">Unsaved changes</span>
              ) : (
                <span className="text-slate-500">All changes saved</span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : savedNotice && !hasChanges ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Playbook
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
