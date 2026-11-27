/**
 * client.js — Thin fetch wrapper for the DSA Craft Engine REST API.
 */

class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request(path, options = {}) {
  const res = await fetch(path, {
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message = data?.error || `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, data);
  }

  return data;
}

export function getTodayPlan(sunday = false) {
  const qs = sunday ? '?sunday=true' : '';
  return request(`/api/today${qs}`);
}

export function getPatternsList() {
  return request('/api/problems/patterns-list');
}

export function markPatternLearned(patternId) {
  return updatePattern(patternId, { learned: true });
}

export function getRoadmap() {
  return request('/api/roadmap');
}

export function updatePattern(patternId, payload) {
  return request(`/api/patterns/${encodeURIComponent(patternId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function getHistory() {
  return request('/api/history');
}

export function getBlogs(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' && value.trim()) {
      searchParams.set(key, value.trim());
    }
  }
  const qs = searchParams.toString();
  return request(qs ? `/api/blogs?${qs}` : '/api/blogs');
}

export function getBlogById(attemptId) {
  return request(`/api/blogs/${encodeURIComponent(attemptId)}`);
}

export function logAttempt(payload) {
  return request('/api/attempt', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function addGear1Problem(payload) {
  return request('/api/problems/gear1', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveWeeklyDrillGuess(payload) {
  return request('/api/weekly/drill', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function resetWeeklyDrill() {
  return request('/api/weekly/drill', { method: 'DELETE' });
}

export function startNewWeeklyDrillRound() {
  return request('/api/weekly/drill/new-round', { method: 'POST' });
}

export function toggleWeeklyRuleReviewed(attemptId) {
  return request(`/api/weekly/rules/${encodeURIComponent(attemptId)}/toggle`, {
    method: 'PUT',
  });
}

export function resetWeeklySession() {
  return request('/api/weekly/session', { method: 'DELETE' });
}
