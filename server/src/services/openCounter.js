/**
 * Counts each viewer's "open" of a locker item at most once per day, so the visible
 * "N opens" can't be inflated by repeating the request. Kept in memory: this is a single
 * small instance, and a restart only means a viewer may be counted once more that day.
 */
const MAX_KEYS = 100_000;
let day = new Date().toISOString().slice(0, 10);
let seen = new Set();

export function shouldCountOpen(itemId, viewerKey) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day || seen.size >= MAX_KEYS) {
    day = today;
    seen = new Set();
  }
  const key = `${itemId}|${viewerKey}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}
