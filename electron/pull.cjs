// Read-only GitHub PR snapshots for the browser and the desktop bridge. The patch comes from the PR, never from
// today's default branch. Read the head tree separately so a slow or unavailable map can't hold up the walkthrough.
const core = require('./atlas-core.cjs');

const REPO = /^[\w-]+\/(?!\.+$)[\w.-]+$/;
const SHA = /^[a-f0-9]{40}$/;
const safePath = (p) =>
  typeof p === 'string' &&
  p.length <= 2048 &&
  !p.includes('\0') &&
  !p.split('/').some((s) => !s || s === '.' || s === '..');
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const validRepo = (s) => typeof s === 'string' && s.length <= 200 && REPO.test(s);
const validHead = (s) => typeof s === 'string' && SHA.test(s);
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
const BAD = 'GitHub didn’t send a complete pull request. Try again.';
const MOVED =
  'This pull request changed while Bento was reading it. Try again for the latest version.';

function problem(status, limited = false) {
  if (status === 429 || limited)
    return new Error('GitHub’s hourly limit was reached. Try again later.');
  if (status === 404) {
    const error = new Error(
      'Couldn’t find this pull request on GitHub. Check the number and your access to the project.',
    );
    return Object.assign(error, { why: '404' });
  }
  if (status === 401 || status === 403)
    return new Error(
      'GitHub declined access. Check your sign-in and read access to pull requests and contents.',
    );
  if (status === 422)
    return new Error('GitHub couldn’t read this change. Check the pull request number.');
  return new Error('Couldn’t reach GitHub. Check your connection and try again.');
}

// One bounded list per followed project. Updated order admits old PRs merged today, but also old
// discussions with new comments. Only an actual merge earns a place, ordered by the merge itself.
/** @param {string} full @param {(path:string) => Promise<any>} get */
async function readMerged(full, get) {
  if (!validRepo(full)) throw new Error('Enter a GitHub project as owner/name.');
  const path = `repos/${full}/pulls?state=closed&sort=updated&direction=desc&per_page=30`;
  let rows;
  try {
    rows = await get(path);
  } catch (error) {
    if (error?.why !== '404') throw error;
    // GitHub also returns 404 on a public repository that has turned off pull requests. Only
    // check the setting in that case. Missing metadata never implies a private project is public.
    const repo = await get(`repos/${full}`).catch(() => null);
    if (repo?.has_pull_requests === false)
      return { merges: [], limited: false, pullsDisabled: true };
    throw error;
  }
  if (!Array.isArray(rows)) throw new Error('GitHub didn’t send a list of changes. Try again.');
  const seen = new Set();
  const merges = [];
  for (const row of rows.slice(0, 30)) {
    const number = count(row?.number);
    if (!number || number > 9999999999 || seen.has(number)) continue;
    if (typeof row.merged_at !== 'string' || row.state !== 'closed') continue;
    const mergedAt = Date.parse(row.merged_at);
    if (!Number.isFinite(mergedAt) || mergedAt <= 0) continue;
    seen.add(number);
    // Drop bodies, refs, users and URLs before data crosses the bridge. Links are built from full + number.
    const title = typeof row.title === 'string' ? row.title.trim().slice(0, 500) : '';
    merges.push({ number, title: title || `Pull request #${number}`, mergedAt });
  }
  merges.sort((a, b) => b.mergedAt - a.mergedAt || b.number - a.number);
  return { merges, limited: rows.length >= 30 };
}

// Large patches are still listed. Limit how much code crosses the phone bridge and how much the browser keeps.
const PATCH_LIMIT = 160_000;
const TOTAL_LIMIT = 3_000_000;
const ROW_LIMIT = 80_000;
const MAX_FILES = 3000;
const CHANGES = new Set(['added', 'removed', 'renamed', 'copied', 'modified', 'changed']);

/**
 * @param {string} full @param {number} number
 * @param {(path:string) => Promise<any>} get GitHub API response as JSON
 */
async function readPull(full, number, get) {
  if (!validRepo(full) || !Number.isInteger(number) || number < 1 || number > 9999999999)
    throw new Error('Paste a GitHub pull request link with its number.');
  const path = `repos/${full}/pulls/${number}`;
  const pr = await get(path);
  if (
    pr?.number !== number ||
    !validHead(pr.head?.sha) ||
    !validHead(pr.base?.sha) ||
    !Number.isSafeInteger(pr.changed_files) ||
    pr.changed_files < 0
  )
    throw new Error(BAD);
  const files = [];
  const seen = new Set();
  let remaining = TOTAL_LIMIT;
  let linesLeft = ROW_LIMIT;
  const want = Math.min(MAX_FILES, pr.changed_files);
  for (let i = 0; i < want; i += 100) {
    const page = await get(`${path}/files?per_page=100&page=${1 + i / 100}`);
    if (!Array.isArray(page)) throw new Error(BAD);
    for (const f of page.slice(0, 100)) {
      if (!safePath(f?.filename)) continue;
      if (seen.has(f.filename)) throw new Error(MOVED);
      seen.add(f.filename);
      const patch = typeof f.patch === 'string' ? f.patch : '';
      const limit = Math.min(PATCH_LIMIT, remaining);
      // Empty lines still cost a row, so a character budget alone is not enough on a small device.
      let text =
        patch.length > limit ? patch.slice(0, Math.max(0, patch.lastIndexOf('\n', limit))) : patch;
      if (text) {
        const rows = text.split('\n', Math.min(12_000, linesLeft));
        linesLeft -= rows.length;
        text = rows.join('\n');
      }
      remaining -= text.length;
      files.push({
        p: f.filename,
        from: safePath(f.previous_filename) ? f.previous_filename : null,
        status: CHANGES.has(f.status) ? f.status : 'modified',
        plus: count(f.additions),
        minus: count(f.deletions),
        patch: text,
        clipped: text.length < patch.length,
        ...core.fileKind(f.filename),
      });
    }
    if (page.length < 100) break;
  }
  // /files isn't a pinned endpoint. A push (or a retargeted base) during pagination must never mix revisions.
  if (!pr.merged && want) {
    const check = await get(path);
    if (
      check?.head?.sha !== pr.head.sha ||
      check?.base?.sha !== pr.base.sha ||
      check?.changed_files !== pr.changed_files
    )
      throw new Error(MOVED);
  }
  if (files.length > pr.changed_files || (want && !files.length)) throw new Error(BAD);
  return {
    full,
    number,
    head: pr.head.sha,
    base: pr.base.sha,
    private: pr.base.repo?.private !== false || pr.head.repo?.private === true,
    // A deleted fork can still have a perfectly good diff. Never send an unknown or private path to a public mirror.
    publicHead: pr.base.repo?.private === false && pr.head.repo?.private === false,
    title: String(pr.title || `Pull request #${number}`).slice(0, 500),
    author: String(pr.user?.login || '').slice(0, 100),
    description: String(pr.body || '').slice(0, 8000),
    state: pr.merged ? 'Merged' : pr.state === 'closed' ? 'Closed' : pr.draft ? 'Draft' : 'Open',
    target: String(pr.base.ref || '').slice(0, 160),
    commits: count(pr.commits),
    plus: count(pr.additions),
    minus: count(pr.deletions),
    total: pr.changed_files,
    files,
  };
}

const stem = (p) =>
  p
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/^(test|spec)[._-]|[._-](test|spec)$/g, '');
const dir = (p) => p.slice(0, p.lastIndexOf('/') + 1);

/** Read a bounded sample, changed source first, then local tests, neighbours and a cross-section of the project.
 * @param {string} full @param {string} head @param {string[]} paths
 * @param {(path:string) => Promise<any>} get
 * @param {((url:string) => Promise<string>) | null} raw public files only; otherwise read GitHub blobs with authentication
 */
async function readImpact(full, head, paths, get, raw) {
  if (
    !validRepo(full) ||
    !validHead(head) ||
    !Array.isArray(paths) ||
    paths.length > 250 ||
    !paths.every(safePath)
  )
    throw new Error(BAD);
  const tree = await get(`repos/${full}/git/trees/${head}?recursive=1`);
  if (!Array.isArray(tree?.tree)) throw new Error(BAD);
  const blobs = new Map();
  for (const row of tree.tree) {
    if (
      row.type !== 'blob' ||
      row.mode === '120000' ||
      !safePath(row.path) ||
      !validHead(row.sha) ||
      row.path.split('/').some(core.skipName)
    )
      continue;
    blobs.set(row.path, row);
  }
  const all = [...blobs.keys()];
  const changed = new Set(paths);
  const names = new Set(paths.map(stem));
  const dirs = new Set(paths.map(dir));
  const max = raw ? 100 : 32;
  const { picked, of } = core.pickFiles(all, max);
  const candidates = new Set([
    ...paths.filter((p) => blobs.has(p) && core.fileKind(p).lang),
    ...core
      .fetchFirst(all)
      .filter((p) => !/readme/i.test(p))
      .slice(0, 8),
    ...all.filter((p) => names.has(stem(p)) && core.fileKind(p).sub === 'tests').slice(0, 12),
    ...all.filter((p) => dirs.has(dir(p)) && core.fileKind(p).lang).slice(0, Math.floor(max / 3)),
    ...picked,
  ]);
  const chosen = [];
  let bytes = 0;
  for (const p of candidates) {
    const size = blobs.get(p).size;
    if (
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > 250_000 ||
      bytes + size > 3_000_000 ||
      core.isVendored(p)
    )
      continue;
    chosen.push(p);
    bytes += size;
    if (chosen.length >= max) break;
  }
  const texts = new Map();
  // Stop scheduling batches on a slow connection, or after a run of errors. The transport also times out each
  // in-flight request. A failed raw host should cost one or two batches, never a wait for every file in the tree.
  const deadline = Date.now() + 10_000;
  const concurrency = raw ? 8 : 3;
  let misses = 0;
  let next = 0;
  const worker = async () => {
    while (next < chosen.length && misses < concurrency && Date.now() < deadline) {
      const p = chosen[next++];
      try {
        const row = blobs.get(p);
        const text = raw
          ? await raw(`https://raw.githubusercontent.com/${full}/${head}/${enc(p)}`)
          : await readBlob(full, row.sha, get);
        if (typeof text === 'string' && text.length <= 250_000 && !text.includes('\0')) {
          texts.set(p, text);
          misses = 0;
          continue;
        }
      } catch {
        // An unreadable file is a missing link, not evidence that something is unused.
      }
      misses++;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  // Raw GitHub occasionally misses a fork's commit. Recover the changed sources by blob ID, within a small
  // API budget. The blob IDs came from the pinned tree, never from a user-provided URL.
  if (raw) {
    const missing = chosen.filter((p) => changed.has(p) && !texts.has(p)).slice(0, 3);
    await Promise.all(
      missing.map(async (p) => {
        try {
          const text = await readBlob(full, blobs.get(p).sha, get);
          if (!text.includes('\0')) texts.set(p, text);
        } catch {}
      }),
    );
  }
  if (chosen.length && !texts.size) throw problem(0);
  const facts = core.analyzeFiles({
    all: chosen,
    read: (p) => texts.get(p) ?? null,
    root: head,
    name: full,
    max,
  });
  // Keep only proof of links and paths. Never cache a second copy of the PR's code or replace an ordinary Atlas.
  const links = facts.files.map((f) => ({
    p: f.p,
    layer: f.layer,
    sub: f.sub,
    loaded: texts.has(f.p),
    imports: f.imp.map((i) => facts.files[i].p),
    packages: changed.has(f.p) ? f.ext : [],
  }));
  return { links, read: texts.size, of, truncated: !!tree.truncated };
}

async function readBlob(full, sha, get) {
  const blob = await get(`repos/${full}/git/blobs/${sha}`);
  if (
    blob?.encoding !== 'base64' ||
    typeof blob.content !== 'string' ||
    blob.content.length > 360_000
  )
    throw new Error(BAD);
  return new TextDecoder().decode(Uint8Array.from(atob(blob.content), (s) => s.charCodeAt(0)));
}

module.exports = { readPull, readImpact, readMerged, problem };
