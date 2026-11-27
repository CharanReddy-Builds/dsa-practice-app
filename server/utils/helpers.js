/**
 * helpers.js — Shared URL normalization, platform detection, and local date helpers.
 */

/** Detect problem platform enum value from a URL hostname. */
export function detectPlatform(hostname = "") {
  const host = hostname.toLowerCase();
  if (host.includes("leetcode")) return "leetcode";
  if (host.includes("geeksforgeeks")) return "gfg";
  if (host.includes("codingninjas")) return "codingninjas";
  if (host.includes("interviewbit")) return "interviewbit";
  if (host.includes("pepcoding")) return "pepcoding";
  if (host.includes("spoj")) return "spoj";
  if (host.includes("cses")) return "cses";
  if (host.includes("hackerrank")) return "hackerrank";
  return "other";
}

/** Strips trailing slashes and fragment identifiers for URL deduplication. */
export function normalizeUrl(raw) {
  try {
    const u = new URL(raw);
    u.hash = "";
    let str = u.toString();
    if (str.endsWith("/") && u.pathname !== "/") {
      str = str.slice(0, -1);
    }
    return str;
  } catch {
    return raw;
  }
}

/** Formats a Date as YYYY-MM-DD in the local timezone. */
export function formatLocalDate(d = new Date()) {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
