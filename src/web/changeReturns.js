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

export function recordVisit(storage, newBrowser, today, send) {
  const value = storage.getItem(VISIT);
  if (!value && newBrowser) {
    storage.setItem(VISIT, String(today));
    send('visit-first');
  } else if (value && today > Number(value)) {
    storage.removeItem(VISIT);
    if (today - Number(value) === 1) send('visit-next-day');
  }
}

export function recordMerge(storage, fingerprint, viaQuiz, today, send) {
  const raw = storage.getItem(MERGE);
  if (raw === DONE) return;
  if (!raw) {
    storage.setItem(MERGE, JSON.stringify({ day: today, first: fingerprint, viaQuiz }));
    send(viaQuiz ? 'play-first' : 'walk-first');
    return;
  }
  const first = JSON.parse(raw);
  if (
    !Number.isInteger(first?.day) ||
    typeof first.first !== 'string' ||
    typeof first.viaQuiz !== 'boolean'
  )
    return;
  const age = today - first.day;
  if (age > 7) storage.setItem(MERGE, DONE);
  else if (age > 0 && first.first !== fingerprint) {
    storage.setItem(MERGE, DONE);
    send(`${first.viaQuiz ? 'play' : 'walk'}-another-${age}`);
  }
}

// Serialize competing tabs where Web Locks are supported. If local storage is
// unavailable or full, the reader still works and the browser stays out of the count.
async function update(fn) {
  try {
    if (navigator.locks) await navigator.locks.request('bento.web.returns', fn);
    else await fn();
  } catch {}
}

export function browserVisit(newBrowser, send) {
  return update(() => {
    const today = reportingDay(new Date());
    recordVisit(localStorage, newBrowser, today, send);
    const mark = localStorage.getItem(MERGE);
    if (mark && mark !== DONE && today - JSON.parse(mark)?.day > 7)
      localStorage.setItem(MERGE, DONE);
  });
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

function publicRead(pr, viaQuiz, send) {
  return update(async () => {
    if (localStorage.getItem(MERGE) === DONE) return;
    const bytes = new TextEncoder().encode(`${pr.full.toLowerCase()}#${pr.number}`);
    const result = await crypto.subtle.digest('SHA-256', bytes);
    const fingerprint = Array.from(new Uint8Array(result).slice(0, 16), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
    recordMerge(localStorage, fingerprint, !!viaQuiz, reportingDay(new Date()), send);
  });
}
