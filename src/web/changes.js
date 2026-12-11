// What changed in a GitHub project since you took it apart, for someone coming back to the web version: how many
// commits, then (only when asked) which files, sorted into the boxes of its picture and each with the first line that
// changed. Straight from GitHub in the visitor's browser, one request each, and
// remembered for this tab so the start screen never asks twice. Any failure is "don't know": nothing is shown.
import { gh } from './github.js';

const API = 'https://api.github.com/repos';
const SEEN = 'bento.web.news';
const FRESH = 30 * 60_000; // how long an answer is good for in this tab
const TOO_NEW = 60 * 60_000; // a map this young has nothing to report

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const midnight = (t) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();

/** "since …": the day a map was made, the way you'd say it @param {number} at @param {number} [now] */
export function dayWord(at, now = Date.now()) {
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  if (days <= 0) return 'earlier today';
  if (days === 1) return 'yesterday';
  const d = new Date(at);
  return days < 7 ? DAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** what GitHub's list of commits since then says @param {any[]} commits */
export function sumUp(commits) {
  if (!Array.isArray(commits)) return null;
  const oldest = commits[commits.length - 1];
  return {
    n: commits.length,
    more: commits.length >= 30,
    // the commit just before the first new one: what the files are compared against
    base: oldest?.parents?.[0]?.sha || null,
    says: String(commits[0]?.commit?.message || '')
      .split('\n')[0]
      .slice(0, 90),
  };
}

/**
 * the first line a change touches in the file as it is now, from GitHub's patch (each hunk's header, "-a,b +c,d", then its lines):
 * the first added line, else where the first hunk starts. null with no patch (a big or binary file) or nothing left.
 * @param {string} [patch]
 */
export function firstLine(patch) {
  const s = String(patch || '');
  const m = /@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@[^\n]*/.exec(s);
  if (!m) return null;
  let n = Number(m[1]);
  for (const l of s.slice(m.index + m[0].length + 1).split('\n')) {
    if (l.startsWith('@@')) break;
    if (l.startsWith('+')) return n;
    if (l.startsWith('-') || l.startsWith('\\')) continue;
    n++;
  }
  return Number(m[1]) || null;
}

/**
 * the changed files sorted into the boxes of the project's picture (the ones the map shows), the box with the most
 * first; files no box holds go last, in one group with id null
 * @template {{ p: string }} F @param {F[]} files @param {(p: string) => string | null | undefined} boxOf
 * @returns {{ id: string | null, files: F[] }[]}
 */
export function groupChanges(files, boxOf) {
  /** @type {Map<string | null, F[]>} */
  const by = new Map();
  for (const f of files || []) {
    const id = boxOf(f.p) || null;
    if (!by.has(id)) by.set(id, []);
    by.get(id).push(f);
  }
  return [...by]
    .map(([id, fs]) => ({ id, files: fs }))
    .sort(
      (a, b) => Number(a.id === null) - Number(b.id === null) || b.files.length - a.files.length,
    );
}

const KINDS = { added: 'new', removed: 'gone', renamed: 'moved' };
/** GitHub's comparison, as the files that changed: new ones first, then the most changed @param {any} cmp */
export function filesOf(cmp) {
  const rank = { new: 0, changed: 1, moved: 1, gone: 2 };
  return (cmp?.files || [])
    .map((f) => ({
      p: String(f.filename),
      kind: KINDS[f.status] || 'changed',
      lines: (f.additions || 0) + (f.deletions || 0),
      line: f.status === 'removed' ? null : firstLine(f.patch),
    }))
    .sort((a, b) => rank[a.kind] - rank[b.kind] || b.lines - a.lines);
}

const recall = () => {
  try {
    return JSON.parse(sessionStorage.getItem(SEEN) || '{}');
  } catch {
    return {};
  }
};
const keepNews = (full, news) => {
  try {
    sessionStorage.setItem(SEEN, JSON.stringify({ ...recall(), [full]: news }));
  } catch {}
};

/**
 * How many commits a project has had since `at`. null when it can't be known (offline, GitHub's hourly limit) or
 * when the map is too new to ask.
 * @param {string} full owner/name @param {number} at when its map was made
 */
export async function newsOf(full, at) {
  if (!at || Date.now() - at < TOO_NEW) return null;
  const had = recall()[full];
  if (had && had.at === at && Date.now() - had.asked < FRESH) return had;
  try {
    const res = await gh(`${API}/${full}/commits?since=${new Date(at).toISOString()}&per_page=30`);
    if (!res.ok) return null;
    const sum = sumUp(await res.json());
    if (!sum) return null;
    const news = { ...sum, at, asked: Date.now() };
    keepNews(full, news);
    return news;
  } catch {
    return null;
  }
}

/** the files that changed since the commit before the first new one @param {string} full @param {string} base */
export async function changedFiles(full, base) {
  if (!base) return null;
  try {
    const res = await gh(`${API}/${full}/compare/${base}...HEAD?per_page=1`);
    return res.ok ? filesOf(await res.json()) : null;
  } catch {
    return null;
  }
}
