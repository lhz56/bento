// Only the ten public question slugs live here. Keep progress for this session
// if storage is unavailable, and let other tabs update the next suggestion.
import { useSyncExternalStore } from 'react';
import { changeById, changes } from '../atlas/changeChallenges.js';

const LEGACY = 'bento.changes.solved';
const PREFIX = LEGACY + '.';
const listeners = new Set();
function read() {
  const ids = new Set();
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY));
    if (Array.isArray(legacy)) for (const id of legacy) if (changeById(id)) ids.add(id);
  } catch {}
  try {
    for (const { id } of changes) if (localStorage.getItem(PREFIX + id) === '1') ids.add(id);
  } catch {}
  return [...ids];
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
  // Different tabs can solve different questions at the same time. Write only
  // this question so neither tab can overwrite the other's progress.
  try {
    localStorage.setItem(PREFIX + id, '1');
  } catch {}
  publish([...solved, id]);
}
window.addEventListener('storage', (event) => {
  if (event.key === null || event.key === LEGACY) return publish(read());
  if (!event.key.startsWith(PREFIX)) return;
  const id = event.key.slice(PREFIX.length);
  if (!changeById(id)) return;
  if (event.newValue !== '1') publish(read());
  else if (!solved.includes(id)) publish([...solved, id]);
});
