// A project and each of its pull requests have separate addresses, even when pasted from a GitHub subpage.
// Keep the number through Home, Explore, the command palette, bento:// and shared /try links.
const PULL =
  /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w-]+\/(?!\.+(?:\/|#))[\w.-]+)(?:\/pull\/|#)([1-9]\d{0,9})(?:[/?#][^\s]*)?$/i;
const PULL_PATH = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?[\w-]+\/[\w.-]+\/pull(?:[/?#]|$)/i;
export const EXAMPLE_PULL = 'lhz56/bento/pull/3';
export const PULL_HELP = 'Include the pull request number, like github.com/owner/repo/pull/42.';

// An unfinished PR address must not be treated as a question, sent to a model or opened as a whole repo.
export const invalidPull = (input) =>
  PULL_PATH.test(String(input || '').trim()) && !parsePull(input);

// The homepage and extension keep pasted addresses after # so the project name stays out of requests to Bento’s web host.
export function fragmentRepo(hash) {
  if (!hash.startsWith('#repo=')) return null;
  const raw = new URLSearchParams(hash.slice(1)).get('repo');
  return raw && parseRepo(raw) === raw ? raw : null;
}

/** @param {string} input */
export function parsePull(input) {
  const m = PULL.exec(String(input || '').trim());
  if (!m || m[1].length > 200) return null;
  return { full: m[1], number: Number(m[2]), key: `${m[1]}/pull/${m[2]}` };
}

export function parseRepo(input) {
  const text = String(input || '')
    .trim()
    .replace(/\/$/, '')
    .replace(/\.git$/, '');
  const pull = parsePull(text);
  if (pull) return pull.key;
  // Don't silently open the default branch when a pull request number is missing or invalid.
  if (PULL_PATH.test(text)) return null;
  const match =
    /(?:^|[\s/@])(?:www\.)?github\.com[/:]([\w.-]+)\/([\w.-]+)/i.exec(text) ||
    /^([\w-]+)\/([\w.-]+)$/.exec(text);
  return match && !/^\.+$/.test(match[1]) && !/^\.+$/.test(match[2])
    ? `${match[1]}/${match[2]}`
    : null;
}
