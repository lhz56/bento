// Project choices live on this device. The feed is fetched only while its screen is open. Results are
// reused in this tab on the way back from a walkthrough, never written to storage or sent to an AI.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { api } from '../bridge.js';
import { failKind, used, usedFromReadme, WEB } from '../web.js';
import { cleanFollowing, markRead, MAX_PROJECTS } from '../atlas/following.js';

const KEY = 'bento.following';
const FRESH = 15 * 60_000;
const listeners = new Set();
function subscribe(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function read() {
  try {
    return cleanFollowing(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return [];
  }
}
let state = { list: read(), results: {}, temporary: false, revision: 0, retry: 0 };
function publish(patch) {
  state = { ...state, ...patch };
  for (const notify of listeners) notify();
}
const snapshot = () => state;
export const useFollowing = () => useSyncExternalStore(subscribe, snapshot);

function replace(list, temporary = false) {
  // Forget a removed project's titles immediately, even if another tab removed it.
  const results = Object.fromEntries(
    list.flatMap(({ full }) => (state.results[full] ? [[full, state.results[full]]] : [])),
  );
  publish({ list, results, temporary });
}
function save(list) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    replace(list, true);
    return;
  }
  replace(list);
}
const current = () => (state.temporary ? state.list : read());
export function follow(full, number = 0) {
  const list = current();
  const next = cleanFollowing([...list, { full, read: [number] }]);
  if (next.length === list.length || list.length >= MAX_PROJECTS) return false;
  save(next);
  // Someone who landed directly on a PR can return to Explore on their next visit.
  if (WEB) {
    try {
      localStorage.setItem('bento.web.seen', '1');
    } catch {}
  }
  used('updates-follow');
  usedFromReadme('followed');
  return true;
}
export function unfollow(full) {
  save(current().filter((p) => p.full.toLowerCase() !== full.toLowerCase()));
  used('updates-unfollow');
}
export function readChanges(items) {
  const list = current();
  const next = markRead(list, items);
  if (list !== next) save(next);
}

// A token change must immediately discard private results, including those still on the wire.
export function refreshChanges() {
  publish({ results: {}, revision: state.revision + 1 });
}
// Retry the errors the reader can see. Leave successful lists and pending requests alone.
export function retryChanges(failed) {
  const results = { ...state.results };
  for (const { full } of failed) {
    if (results[full]?.error) delete results[full];
  }
  publish({ results, retry: state.retry + 1 });
}
if (WEB) window.addEventListener('bento:github-access', refreshChanges);
window.bentoRemote?.on((connection) => {
  if (connection === 'unpaired') refreshChanges();
});
window.addEventListener('storage', (e) => {
  if (!e.key || e.key === KEY) replace(read());
  if (WEB && (!e.key || e.key === 'bento.web.gh')) refreshChanges();
});

export function useChanges() {
  const value = useFollowing();
  const { list, revision, retry } = value;
  const names = list.map((p) => p.full).join(' ');
  const pending = useRef(new Map()).current;
  // Only a new access token, an explicit refresh or leaving the feed invalidates *all* reads.
  // Adding several projects quickly should cost exactly one GitHub request per project.
  useEffect(
    () => () => {
      for (const ctl of pending.values()) ctl.abort();
      pending.clear();
    },
    [pending, revision],
  );
  useEffect(() => {
    for (const [full, ctl] of pending) {
      if (state.list.some((p) => p.full === full)) continue;
      ctl.abort();
      pending.delete(full);
    }
    if (!names) return undefined;
    async function latest(full, ctl) {
      let result;
      try {
        result = await api.ghMerged(full, WEB ? ctl.signal : undefined);
      } catch (error) {
        const kind = failKind(error);
        result = { error: /declined access|sign-in/i.test(error?.message) ? 'private' : kind };
      }
      if (ctl.signal.aborted || revision !== state.revision) return;
      pending.delete(full);
      if (state.list.some((p) => p.full === full)) {
        publish({ results: { ...state.results, [full]: { ...result, at: Date.now() } } });
      }
      check();
    }
    function check() {
      if (document.hidden || revision !== state.revision) return;
      for (const { full } of state.list) {
        if (pending.size >= 2) break;
        if (pending.has(full)) continue;
        const saved = state.results[full];
        if (saved && Date.now() - saved.at < (saved.error ? 60_000 : FRESH)) continue;
        const ctl = new AbortController();
        pending.set(full, ctl);
        void latest(full, ctl);
      }
    }
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [names, revision, pending, retry]);
  return value;
}
