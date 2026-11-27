import { NavLink } from 'react-router-dom';
import { Code2, Plus } from 'lucide-react';

const NAV_LINKS = [
  { to: '/', label: 'Today' },
  { to: '/roadmap', label: 'Roadmap' },
  { to: '/history', label: 'Revisions & History' },
  { to: '/blogs', label: 'Mistake Blogs' },
  { to: '/weekly', label: 'Weekly Review' },
];

export default function Navbar({ onOpenAddGear1 }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
            <Code2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-slate-100">
                DSA Craft Engine
              </span>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                Java Edition
              </span>
            </div>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1">
          {NAV_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <button
          type="button"
          onClick={onOpenAddGear1}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-1.5 text-sm font-medium text-sky-200 transition hover:bg-sky-500/25 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
        >
          <Plus className="h-4 w-4" />
          Add Gear 1
        </button>
      </div>
    </header>
  );
}
