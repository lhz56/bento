// Anonymous web-only return counters. Both ends use the report's New York
// calendar so a return on day N can be attributed to its start by subtraction.
// No ID, URL, date, hash or project data goes to the counter.
import { changeById } from '../atlas/changeChallenges.js';

const VISIT = 'bento.web.next-day';
const MERGE = 'bento.web.first-merge';
const DONE = 'done';

export function reportingDay(date) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  const day = Object.fromEntries(
    fmt.formatToParts(date).map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(day.year, day.month - 1, day.day) / 86400_000;
}

// Return at most one action per transaction. Only send it after commit.
export function recordVisit(state, newBrowser, today) {
  if (state.merge && today - state.merge.day > 7) state.merge = DONE;
  if (state.visit == null && newBrowser) {
    state.visit = today;
    return 'visit-first';
  }
  if (today > state.visit) {
    const age = today - state.visit;
    delete state.visit;
    if (age === 1) return 'visit-next-day';
  }
}

export function recordMerge(state, fingerprint, viaQuiz, today) {
  const first = state.merge;
  if (first === DONE) return;
  if (!first) {
    state.merge = { day: today, first: fingerprint, viaQuiz };
    return viaQuiz ? 'play-first' : 'walk-first';
  }
  if (
    !Number.isInteger(first.day) ||
    typeof first.first !== 'string' ||
    typeof first.viaQuiz !== 'boolean'
  )
    return;
  const age = today - first.day;
  if (age > 7) state.merge = DONE;
  else if (age > 0 && first.first !== fingerprint) {
    state.merge = DONE;
    return `${first.viaQuiz ? 'play' : 'walk'}-another-${age}`;
  }
}

// WebKit tabs can still see stale localStorage just after a Web Lock is released.
// A single IndexedDB read/write transaction serializes the comparison and update.
// Keep one small record, separate from the reader's project cache. Ignore failures
// (including blocked storage) without counting a return that couldn't be saved.
function update(change, send) {
  try {
    const visit = localStorage.getItem(VISIT);
    const merge = localStorage.getItem(MERGE);
    const open = indexedDB.open('bento-returns', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('windows');
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('windows', 'readwrite');
        const store = tx.objectStore('windows');
        const read = store.get('web');
        let event;
        read.onsuccess = () => {
          const state = read.result || {};
          // Keep any window started by the original localStorage counters.
          if (!read.result) {
            if (visit && Number.isInteger(Number(visit))) state.visit = Number(visit);
            if (merge === DONE) state.merge = DONE;
            else if (merge) {
              try {
                state.merge = JSON.parse(merge);
              } catch {}
            }
          }
          const previous = JSON.stringify(read.result);
          event = change(state);
          if (previous !== JSON.stringify(state)) store.put(state, 'web');
        };
        tx.oncomplete = () => {
          try {
            if (visit) localStorage.removeItem(VISIT);
            if (merge) localStorage.removeItem(MERGE);
          } catch {}
          if (event) send(event);
        };
      } catch {
      } finally {
        // close() lets outstanding transactions finish.
        db.close();
      }
    };
  } catch {}
}

export function browserVisit(newBrowser, send) {
  const today = reportingDay(new Date());
  update((state) => recordVisit(state, newBrowser, today), send);
}

export function mergedVisit(pr, viaQuiz, send) {
  if (pr.private !== false || pr.state !== 'Merged') return;
  return publicRead(pr, viaQuiz, send);
}

// A real attempt is a read, even without opening the diff. A link preview
// or a page load alone isn't. Use the same key for the question and its PR.
export function challengeAttempt(id, send) {
  const item = changeById(id);
  if (item) return publicRead(item, true, send);
}

async function publicRead(pr, viaQuiz, send) {
  try {
    const today = reportingDay(new Date());
    const bytes = new TextEncoder().encode(`${pr.full.toLowerCase()}#${pr.number}`);
    const result = await crypto.subtle.digest('SHA-256', bytes);
    const fingerprint = Array.from(new Uint8Array(result).slice(0, 16), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
    update((state) => recordMerge(state, fingerprint, !!viaQuiz, today), send);
  } catch {}
}
