// On demand, find importers and tests in the version under review. Analyze in
// this worker and return only paths and edges that lead to the selected changes.
const { createHash } = require('node:crypto');
const core = require('./atlas-core.cjs');
const { MOVED } = require('./local-git.cjs');

const MAX = 750;
const manifest =
  /(?:^|\/)(?:package\.json|go\.mod|tsconfig[^/]*\.json|jsconfig\.json|pyproject\.toml)$/;
const stem = (p) =>
  p
    .split('/')
    .pop()
    .replace(/\.[^.]+$/, '')
    .replace(/(?:\.(?:test|spec)|_test)$/, '')
    .replace(/^test_/, '')
    .toLowerCase();
const folder = (p) => p.slice(0, p.lastIndexOf('/') + 1);
const test = (p, sub) => sub === 'tests' || /(?:^|\/)scripts\/(?:check|smoke|test)[-.]/i.test(p);

// The renderer cannot supply a revision, a filename, or a working directory.
// Include the scope even when two comparisons currently have the same patch.
function stamp(head, scope, files) {
  return createHash('sha256')
    .update(JSON.stringify([head, scope, files]))
    .digest('hex');
}

async function links({ repo, files, scope, expected, entries, allowed, text }) {
  if (stamp(repo.head, scope, files) !== expected) throw new Error(MOVED);
  const changed = new Set(
    files.filter((f) => f.status !== 'conflict').flatMap((f) => (f.from ? [f.p, f.from] : [f.p])),
  );
  const retired = new Set(
    files.flatMap((f) => (f.from ? [f.from] : f.status === 'removed' ? [f.p] : [])),
  );
  const names = new Set([...changed].map(stem));
  const dirs = new Set([...changed].map(folder));
  const candidates = [];
  for (const [p, entry] of entries) {
    if (!entry || entry.conflict || entry.intent || !allowed(p, entry) || core.isVendored(p))
      continue;
    const { lang, sub } = core.fileKind(p);
    if (!core.READS_IMPORTS.has(lang) && !manifest.test(p)) continue;
    const priority = changed.has(p)
      ? 0
      : manifest.test(p)
        ? 1
        : names.has(stem(p))
          ? 2
          : dirs.has(folder(p))
            ? 3
            : test(p, sub)
              ? 4
              : 5;
    candidates.push({ p, entry, priority });
  }
  const selected = candidates.sort((a, b) => a.priority - b.priority).slice(0, MAX);
  const blobs = await repo.blobs(selected.map((c) => c.entry.oid).filter(Boolean), 200_000);
  const sources = new Map();
  let budget = 12 << 20;
  for (const { p, entry } of selected) {
    const bytes = entry.oid ? blobs.get(entry.oid) : entry.bytes;
    if (!bytes || bytes.length > Math.min(budget, 200_000)) continue;
    const source = text(bytes);
    if (source === null) continue;
    budget -= bytes.length;
    sources.set(p, source);
  }
  // Include the old location in resolution only as a possible *broken*
  // reference. No deleted source or working files from another scope are read.
  const all = [...new Set([...selected.map((c) => c.p), ...retired])];
  const facts = core.analyzeFiles({
    all,
    read: (p) => sources.get(p) ?? null,
    root: '',
    name: '',
    max: all.length,
  });
  const dependents = new Map();
  for (const f of facts.files) {
    if (!sources.has(f.p)) continue;
    for (const id of f.imp) {
      const target = facts.files[id].p;
      if (!dependents.has(target)) dependents.set(target, []);
      dependents.get(target).push({ p: f.p, test: test(f.p, f.sub) });
    }
  }
  const rows = [];
  let clipped = sources.size < candidates.length;
  for (const target of changed) {
    const direct = dependents.get(target) || [];
    if (!direct.length) continue;
    const via = [];
    if (direct.length > 24) clipped = true;
    const known = new Set(direct.map((d) => d.p));
    for (const item of direct.slice(0, 24)) {
      if (item.test) continue;
      for (const d of dependents.get(item.p) || []) {
        if (!d.test || known.has(d.p) || d.p === target) continue;
        known.add(d.p);
        via.push({ p: d.p, via: item.p });
      }
    }
    const tests = direct.filter((d) => d.test).concat(via);
    const users = direct.filter((d) => !d.test);
    if (users.length > 20 || tests.length > 20) clipped = true;
    rows.push({
      target,
      retired: retired.has(target),
      users: users.slice(0, 20).map((d) => d.p),
      tests: tests.slice(0, 20).map((d) => ({ p: d.p, via: d.via || null })),
    });
  }
  return { rows, read: sources.size, total: candidates.length, clipped };
}
module.exports = { stamp, links };
