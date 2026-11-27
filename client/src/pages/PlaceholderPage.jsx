import { Link } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';

export default function PlaceholderPage({ title, phase, description }) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
      <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-sky-400">
        <Layers className="h-5 w-5" />
      </div>
      <span className="inline-block rounded-md border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs font-medium text-slate-300">
        Coming in {phase}
      </span>
      <h1 className="mt-3 text-xl font-semibold text-white">{title}</h1>
      <p className="mt-2 text-sm text-slate-400">{description}</p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Today&apos;s Queue
      </Link>
    </div>
  );
}
