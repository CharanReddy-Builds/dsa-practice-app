/**
 * formatters.js — Display helpers and shared badge styles for platforms,
 *                 ratings, tracks, statuses, and FSRS review dates.
 */

const PLATFORM_LABELS = {
  leetcode: 'LeetCode',
  gfg: 'GFG',
  codingninjas: 'Coding Ninjas',
  interviewbit: 'InterviewBit',
  pepcoding: 'Pepcoding',
  spoj: 'SPOJ',
  cses: 'CSES',
  hackerrank: 'HackerRank',
  other: 'Other',
};

export const RATING_BADGE_STYLES = {
  Again: 'border-red-500/35 bg-red-500/15 text-red-300',
  Hard: 'border-orange-500/35 bg-orange-500/15 text-orange-300',
  Good: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  Easy: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
};

export const TRACK_META = {
  live: {
    label: 'Live Class',
    badgeClass: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  },
  backlog: {
    label: 'Backlog',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  upcoming: {
    label: 'Upcoming',
    badgeClass: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
  },
};

export const STATUS_META = {
  learning: {
    label: 'Learning',
    badgeClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  review: {
    label: 'Review',
    badgeClass: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  },
  mastered: {
    label: 'Mastered',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  new: {
    label: 'New',
    badgeClass: 'border-slate-700 bg-slate-800 text-slate-300',
  },
};

export function safeHref(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function formatPlatform(platform) {
  return PLATFORM_LABELS[platform] || platform || 'Other';
}

export function formatShortDate(dateValue) {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatAttemptDate(dateValue) {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Compute calendar-day offset and display label for FSRS due dates
 * in the Revisions & History table (`Overdue by Xd`, `Due Today`, `In X days · Date`).
 */
export function formatRevisionDue(dueDate) {
  if (!dueDate) {
    return { text: 'Not Scheduled', tone: 'neutral', isDueNow: false };
  }

  const target = new Date(dueDate);
  if (Number.isNaN(target.getTime())) {
    return { text: 'Not Scheduled', tone: 'neutral', isDueNow: false };
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  const calendarDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / 86400000
  );

  if (calendarDays < 0) {
    return {
      text: `Overdue by ${Math.abs(calendarDays)}d`,
      tone: 'overdue',
      isDueNow: true,
    };
  }

  if (calendarDays === 0) {
    return {
      text: 'Due Today',
      tone: 'dueToday',
      isDueNow: true,
    };
  }

  const shortDate = target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  return {
    text: `In ${calendarDays} ${calendarDays === 1 ? 'day' : 'days'} · ${shortDate}`,
    tone: 'upcoming',
    isDueNow: false,
  };
}

export function formatNextReviewLabel(nextReviewDate) {
  if (!nextReviewDate) return 'Scheduled';

  const target = new Date(nextReviewDate);
  if (Number.isNaN(target.getTime())) return 'Scheduled';

  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const shortDate = target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  if (diffMs <= 0) {
    return `Due now · ${shortDate}`;
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  const calendarDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / 86400000
  );

  if (calendarDays >= 1) {
    return `Scheduled back in ${calendarDays} ${
      calendarDays === 1 ? 'day' : 'days'
    } · ${shortDate}`;
  }

  const mins = Math.max(1, Math.round(diffMs / 60000));
  if (mins < 60) {
    return `Scheduled back in ${mins} min · Today`;
  }

  const hours = Math.round(mins / 60);
  return `Scheduled back in ${hours}h · Today`;
}
