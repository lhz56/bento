// Only the ten public question slugs live here. Keep progress for this session
// if storage is unavailable, and let other tabs update the next suggestion.
import { useSyncExternalStore } from 'react';
import { changeById } from '../atlas/changeChallenges.js';

const KEY = 'bento.changes.solved';
const listeners = new Set();
function read() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(ids) ? [...new Set(ids.filter(changeById))] : [];
  } catch {
    return [];
  }
}
let solved = read();
function publish(ids) {
  solved = ids;
  for (const notify of listeners) notify();
}
function subscribe(notify) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
const snapshot = () => solved;
export const useSolvedChanges = () => useSyncExternalStore(subscribe, snapshot);

export function markSolved(id) {
  if (!changeById(id) || solved.includes(id)) return;
  const next = [...new Set([...read(), ...solved, id])];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  publish(next);
}
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) publish(read());
});
