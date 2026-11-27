import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eye, HelpCircle, Search, XCircle } from 'lucide-react';

export default function BlindPatternGate({
  actualPattern,
  patternsList = [],
  guessState,
  onGuessSubmitted,
  headerLabel = 'Blind Pattern Gate — Guess before solving',
  buttonLabel = 'Guess & Reveal',
  missedPrefix = 'Actual Pattern:',
}) {
  const [query, setQuery] = useState(guessState?.guessedPattern || '');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    if (!guessState) {
      setQuery('');
    }
  }, [guessState]);

  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const handleOutsideClick = (e) => {
      if (formRef.current && !formRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutsideClick);
    return () => document.removeEventListener('pointerdown', handleOutsideClick);
  }, [dropdownOpen]);

  const filteredPatterns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return patternsList;
    return patternsList.filter((p) => p.toLowerCase().includes(q));
  }, [patternsList, query]);

  const isExactSingleMatch =
    filteredPatterns.length === 1 &&
    filteredPatterns[0].trim().toLowerCase() === query.trim().toLowerCase();

  if (guessState?.revealed) {
    const isCorrect =
      guessState.guessedPattern.trim().toLowerCase() ===
      actualPattern.trim().toLowerCase();

    return isCorrect ? (
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-200">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div>
          <span className="font-semibold">Correct!</span>{' '}
          <span>Pattern: {actualPattern}</span>
        </div>
      </div>
    ) : (
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-200">
        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <span className="font-semibold">Missed</span> — {missedPrefix}{' '}
          <span className="font-medium text-amber-100">{actualPattern}</span>
          {guessState.guessedPattern && (
            <p className="mt-0.5 text-xs text-amber-300/80">
              Your guess: {guessState.guessedPattern}
            </p>
          )}
        </div>
      </div>
    );
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) return;
    setDropdownOpen(false);
    onGuessSubmitted(cleaned);
  };

  const showSuggestions =
    dropdownOpen && filteredPatterns.length > 0 && !isExactSingleMatch;

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-800 bg-slate-950/80 p-3"
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-300">
        <HelpCircle className="h-3.5 w-3.5 text-purple-400" />
        <span>{headerLabel}</span>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
        <input
          type="text"
          value={query}
          onFocus={() => setDropdownOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDropdownOpen(false);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setDropdownOpen(true);
          }}
          placeholder="Search or pick a pattern..."
          className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
        />
      </div>

      {/* Render suggestions in normal flow so they never obscure or intercept clicks on the submit button below */}
      {showSuggestions && (
        <ul className="mt-1.5 max-h-36 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 py-1">
          {filteredPatterns.slice(0, 50).map((pat) => (
            <li key={pat}>
              <button
                type="button"
                onClick={() => {
                  setQuery(pat);
                  setDropdownOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left text-xs text-slate-200 transition hover:bg-slate-800 hover:text-white"
              >
                {pat}
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="submit"
        disabled={!query.trim()}
        className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/25 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Eye className="h-3.5 w-3.5" />
        {buttonLabel}
      </button>
    </form>
  );
}
