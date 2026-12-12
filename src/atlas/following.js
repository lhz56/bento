// What's changed is a local reading list. Keep just project names and a bounded set of opened PR
// numbers. A title or an excerpt from a private repository must never become part of this record.
import { parsePull, parseRepo } from './githubLinks.js';

export const MAX_PROJECTS = 6;
const MAX_READ = 240;
const valid = (s) =>
  typeof s === 'string' && s.length <= 200 && /^[\w-]+\/(?!\.+$)[\w.-]+$/.test(s);
const numberOK = (n) => Number.isSafeInteger(n) && n > 0 && n <= 9999999999;

export function projectName(input) {
  const text = String(input || '').trim();
  const pull = parsePull(text);
  if (pull) return pull.full;
  if (!valid(text.replace(/\/$/, '')) && !/^(?:https?:\/\/)?(?:www\.)?github\.com\//i.test(text))
    return null;
  const full = parseRepo(text);
  return valid(full) ? full : null;
}

/** @typedef {{full:string, read:number[]}} Followed */
/** @returns {Followed[]} */
export function cleanFollowing(value) {
  const list = [];
  const seen = new Set();
  if (!Array.isArray(value)) return list;
  for (const p of value) {
    if (!valid(p?.full) || seen.has(p.full.toLowerCase())) continue;
    seen.add(p.full.toLowerCase());
    const read = Array.isArray(p.read) ? p.read.filter(numberOK) : [];
    list.push({ full: p.full, read: [...new Set(read)].slice(0, MAX_READ) });
    if (list.length === MAX_PROJECTS) break;
  }
  return list;
}

/** Only mark the actual snapshot read. A merge arriving during refresh hasn't been seen yet.
 * @param {Followed[]} list @param {{full:string, number:number}[]} items */
export function markRead(list, items) {
  let changed = false;
  const next = list.map((p) => {
    const numbers = items
      .filter((item) => item.full.toLowerCase() === p.full.toLowerCase() && numberOK(item.number))
      .map((item) => item.number);
    if (!numbers.some((n) => !p.read.includes(n))) return p;
    changed = true;
    return { full: p.full, read: [...new Set([...numbers, ...p.read])].slice(0, MAX_READ) };
  });
  return changed ? next : list;
}

/** Match on the project as well as the number. Sorting stays stable even when several PRs land together.
 * @param {Followed[]} list @param {Record<string, any>} results */
export function feedItems(list, results) {
  return list
    .flatMap(({ full, read }) =>
      (results[full]?.merges || []).map((pr) => ({
        ...pr,
        full,
        unread: !read.includes(pr.number),
      })),
    )
    .sort((a, b) => b.mergedAt - a.mergedAt || b.number - a.number || a.full.localeCompare(b.full));
}
