// Taking a GitHub project apart in the browser: its file list, then the files worth reading, straight from GitHub (or
// jsDelivr, a public mirror, when GitHub's hourly limit for this connection is used up). The reading itself is the Mac
// app's (electron/atlas-core.cjs). No server of Bento's and no AI is involved.
import * as coreNs from '../../electron/atlas-core.cjs';
import { fillTree, partOnly } from '../atlas/bigTree.js';
import { gh, getToken } from './github.js';

// (bundled, its names are on the namespace; in Node, which the tests run in, they're on its default)
const core = /** @type {any} */ (coreNs).default?.skipName
  ? /** @type {any} */ (coreNs).default
  : coreNs;

const RAW = 'https://raw.githubusercontent.com';
const API = 'https://api.github.com/repos';
const LIST = 'https://data.jsdelivr.com/v1/packages/gh';
const CDN = 'https://cdn.jsdelivr.net/gh';

// how much a phone should have to fetch: a big project gets a fair sample from each of its parts (pickFiles)
const MAX_FILES = 400;
const MAX_FILE = 400_000;
const MAX_TOTAL = 12_000_000;
const AT_ONCE = 16;

const REPO = /^(?!\.+\/)[\w.-]+\/(?!\.+$)[\w.-]+$/;
/** the name a project's saved file list goes by, the same for any capitals (scripts/repo-lists.mjs) */
const listName = (full) => `${full.toLowerCase().replace('/', '__')}.json`;
const enc = (p) => String(p).split('/').map(encodeURIComponent).join('/');

/** what was fetched, for reading files and searching: root → { texts, all }. Only the last few projects stay. */
const OPEN = new Map();
const keepOpen = (root, project) => {
  OPEN.delete(root);
  OPEN.set(root, project);
  while (OPEN.size > 3) OPEN.delete(OPEN.keys().next().value);
};
const fullOf = (root) => (String(root).startsWith('gh:') ? String(root).slice(3) : null);

const OFFLINE = 'Couldn’t reach GitHub. Check your connection, then try again.';
// an error that also says, in one word, what kind it is (counted on the web as repo-fail-<why>: web.js failKind)
/** @param {string} message @param {string} why */
const fail = (message, why) => Object.assign(new Error(message), { why });
// (GitHub's API goes with your token if you added one: web/github.js)
const ask = (url, opts) =>
  gh(url, opts).catch(() => {
    throw fail(OFFLINE, 'net');
  });
/** with a token, the repos it reads come from GitHub's API, which works for private ones too */
const PRIVATE = new Set();

export async function meta(full) {
  if (!REPO.test(full)) return null;
  const res = await ask(`${API}/${full}`);
  if (!res.ok) return null;
  const repo = await res.json();
  if (repo.private) PRIVATE.add(repo.full_name);
  return {
    full: repo.full_name,
    description: repo.description,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    license: repo.license?.spdx_id,
    topics: repo.topics || [],
    avatar: repo.owner?.avatar_url,
    owner: repo.owner?.login,
    url: repo.html_url,
    homepage: repo.homepage,
    pushed: repo.pushed_at,
    created: repo.created_at,
    language: repo.language,
    size: 0, // (GitHub's number counts all history; only the current files are fetched here, so it never warns)
    fork: repo.fork,
    isPrivate: repo.private,
  };
}

// how many single-letter edits turn one name into the other (a typo is one or two)
const edits = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
/**
 * A project not found under that name: the public one it most likely meant, found by GitHub's search (the same
 * name with a typo or two, or the same name under its best-known owner), or null. One request; never fatal.
 * @param {string} full @returns {Promise<string | null>}
 */
export async function nearby(full) {
  const [owner, name] = full.toLowerCase().split('/');
  const close = (a, b) => a !== b && edits(a, b) <= (b.length > 5 ? 2 : 1);
  const json = async (url) => {
    const res = await gh(url).catch(() => null);
    return res?.ok ? res.json().catch(() => null) : null;
  };
  // a typo in the name: the owner's own projects
  const theirs = await json(
    `https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=100&sort=pushed`,
  );
  const mine = (Array.isArray(theirs) ? theirs : []).find((r) =>
    close(String(r.name).toLowerCase(), name),
  );
  if (mine) return mine.full_name;
  // a typo in the owner, or the same name under its best-known owner
  const found = await json(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(name)}+in:name&sort=stars&per_page=10`,
  );
  const items = found?.items || [];
  const typo = items.find((r) => {
    const [o, n] = String(r.full_name).toLowerCase().split('/');
    return n === name && close(o, owner);
  });
  if (typo) return typo.full_name;
  const same = items.filter((r) => String(r.name).toLowerCase() === name);
  return same[0] && same[0].stargazers_count >= 100 ? same[0].full_name : null;
}

/**
 * The file list saved with the site (scripts/repo-lists.mjs): the projects it links to and other well-known big ones,
 * which jsDelivr won't list (over 50 MB: Node, Next.js, Django…) and GitHub may cut short.
 * @param {string} full @returns {Promise<(Map<string, number> & { cut?: boolean, part?: boolean }) | null>}
 */
async function savedList(full) {
  const res = await fetch(`./lists/${listName(full)}`).catch(() => null);
  const list = res?.ok ? await res.json().catch(() => null) : null;
  return Array.isArray(list?.files)
    ? Object.assign(new Map(list.files), { cut: !!list.cut, part: !!list.part })
    : null;
}

/** every file's path and size @returns {Promise<Map<string, number>>} */
async function listFiles(full) {
  const res = await ask(`${API}/${full}/git/trees/HEAD?recursive=1`);
  if (res.ok) {
    const { tree, truncated } = await res.json();
    // (cut short: the site's saved list is whole for the big projects people know, and costs no requests)
    if (truncated) {
      const list = await savedList(full);
      if (list) return list;
      return fillTree(tree, async (sha, deep) => {
        const r = await gh(`${API}/${full}/git/trees/${sha}${deep ? '?recursive=1' : ''}`).catch(
          () => null,
        );
        return r?.ok ? r.json() : null;
      });
    }
    return new Map(tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.size || 0]));
  }
  if (res.status === 409) throw fail(`${full} is empty: there’s no code in it yet.`, 'empty');
  if (res.status === 404)
    throw Object.assign(
      fail(
        getToken()
          ? `Couldn’t find ${full} on GitHub, even with your token. Is the name right, and can the token read it?`
          : `Couldn’t find ${full} on GitHub. Is the name right? If it’s private, add a GitHub token below.`,
        '404',
      ),
      { suggest: await nearby(full).catch(() => null) },
    );
  // GitHub's hourly limit for this connection: the mirror has most projects' file lists
  const mirror = await fetch(`${LIST}/${full}@HEAD?structure=flat`, {
    signal: AbortSignal.timeout(8000), // (a name it hasn't seen can take it half a minute to refuse)
  }).catch(() => null);
  if (mirror?.ok) {
    const { files } = await mirror.json();
    return new Map(files.map((f) => [f.name.replace(/^\//, ''), f.size || 0]));
  }
  const saved = await savedList(full);
  if (saved) return Object.assign(saved, { saved: true });
  const reset = +res.headers.get('x-ratelimit-reset') * 1000;
  const mins = reset > Date.now() ? Math.ceil((reset - Date.now()) / 60000) : 0;
  // (when the limit lifts is known: the page tries again by itself then)
  throw Object.assign(
    fail(
      mins
        ? `GitHub lets each connection open about 30 projects an hour, and yours has. Bento will try again by itself in ${mins} min.`
        : 'GitHub is busy right now. Bento will try again by itself in a minute.',
      'rate',
    ),
    { retryAt: mins ? reset : Date.now() + 60_000 },
  );
}

async function fetchText(full, path) {
  // with a token, files come through the API, which reads private repos too (the raw and mirror addresses don't take
  // a token); a private one has nowhere else to come from
  if (getToken() || PRIVATE.has(full)) {
    const res = await gh(`${API}/${full}/contents/${enc(path)}`, {
      headers: { accept: 'application/vnd.github.raw' },
    }).catch(() => null);
    if (res?.ok) return res.text();
    if (PRIVATE.has(full) || res?.status === 404) return null;
  }
  const raw = await fetch(`${RAW}/${full}/HEAD/${enc(path)}`).catch(() => null);
  if (raw?.ok) return raw.text();
  if (raw && raw.status === 404) return null;
  const mirror = await fetch(`${CDN}/${full}@HEAD/${enc(path)}`).catch(() => null);
  return mirror?.ok ? mirror.text() : null;
}

/** @param {string} full @param {(p: { phase: string, pct: number }) => void} [onProgress] */
export async function fetchRepo(full, onProgress) {
  if (!REPO.test(full)) throw new Error('That doesn’t look like owner/name.');
  const root = `gh:${full}`;
  /** @type {{ kind: 'github', root: string, name: string, full: string, fromList?: boolean }} */
  const src = { kind: 'github', root, name: full, full };
  if (OPEN.has(root)) return src;
  onProgress?.({ phase: 'receiving', pct: 0 });
  const sizes = await listFiles(full);
  // (counted on the web: a project opened from its saved file list, web.js atlasFetch)
  if (/** @type {any} */ (sizes).saved) src.fromList = true;
  const all = [...sizes.keys()].filter((p) => {
    const parts = p.split('/');
    return parts.length <= 13 && !parts.some(core.skipName);
  });
  // the manifests first, then where the project starts and what that imports, then the rest of the sample (small
  // files first) until the budget is used: the same plan the offline benchmark reads (scripts/bench-snapshot.mjs)
  let shown = 0;
  const { texts, picked, of, wanted } = await core.gatherFiles({
    all,
    sizes,
    get: (path) => fetchText(full, path),
    max: MAX_FILES,
    maxFile: MAX_FILE,
    maxTotal: MAX_TOTAL,
    atOnce: AT_ONCE,
    onProgress: (pct) => onProgress?.({ phase: 'receiving', pct: (shown = Math.max(shown, pct)) }),
  });
  if (wanted.length && texts.size < wanted.length / 2)
    throw fail(OFFLINE, PRIVATE.has(full) ? 'private' : 'net');
  keepOpen(root, { texts, all, sizes, of, picked });
  return src;
}

export async function analyze(root, name) {
  const full = fullOf(root);
  if (!full) throw new Error('That project isn’t open in Bento any more. Open it again.');
  if (!OPEN.has(root)) await fetchRepo(full);
  const { texts, all, sizes } = OPEN.get(root);
  const facts = core.analyzeFiles({
    all,
    read: (p) => texts.get(p) ?? null,
    size: (p) => sizes.get(p) || 0,
    root,
    name,
    max: MAX_FILES,
  });
  // (GitHub didn't list every file: the count on the map is "at least")
  if (/** @type {any} */ (sizes).cut) facts.readOfMore = true;
  if (/** @type {any} */ (sizes).part) partOnly(facts);
  if (!facts.files.length) throw fail(`There’s no code in ${full} that Bento can read.`, 'empty');
  return facts;
}

export async function readFile(root, path) {
  const full = fullOf(root);
  if (!full) throw new Error('That project isn’t open in Bento any more. Open it again.');
  const have = OPEN.get(root)?.texts.get(path);
  if (have != null) return have;
  const text = await fetchText(full, path);
  if (text == null) throw new Error('GitHub didn’t send this file.');
  return text;
}

export async function search(root, words) {
  const full = fullOf(root);
  if (!full) return [];
  // (a project reopened from this browser has its facts, but not every file's text: fetched when a question needs them)
  if (!OPEN.has(root)) await fetchRepo(full).catch(() => {});
  const project = OPEN.get(root);
  if (!project) return [];
  const ws = [...new Set((words || []).map((w) => String(w).toLowerCase()))]
    .filter((w) => w.length >= 3)
    .slice(0, 10);
  return ws.length
    ? core.searchFiles([...project.texts.keys()], ws, (p) => project.texts.get(p))
    : [];
}

export const forget = (full) => OPEN.delete(`gh:${full}`);
