// The featured projects' facts (src/atlas-featured.json), read again with today's engine and no AI: where each one
// starts, what kind of project it is, and everything else electron/atlas-core.cjs works out. Their narrations (what an
// AI once wrote about them) are kept as they are. Each repo's tarball is downloaded once from codeload.github.com at
// its default branch's latest commit (what the app reads its files from: raw.githubusercontent.com/…/HEAD/), into a
// cache folder, then the browser's own plan (gatherFiles: manifests, then where it starts, then the 400-file sample)
// picks what's read, exactly as src/web/repo.js would.
//
//   node scripts/featured-facts.mjs            every featured repo
//   node scripts/featured-facts.mjs --check    says which narration paths are no longer in the repo, changes nothing
//   FEATURED_CACHE=/somewhere node scripts/featured-facts.mjs   (where tarballs are kept; default: the system's temp)
//
// (scripts/featured-atlas.mjs makes a featured project from scratch, narration and all, through the real app and an
// AI. This one never asks an AI anything.)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const core = require('../electron/atlas-core.cjs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(root, 'src/atlas-featured.json');
const CACHE = process.env.FEATURED_CACHE || path.join(os.tmpdir(), 'bento-featured');
const check = process.argv.includes('--check');
// the browser's limits (src/web/repo.js)
const MAX_FILES = 400;
const MAX_FILE = 400_000;
const MAX_TOTAL = 12_000_000;

const featured = JSON.parse(fs.readFileSync(FILE, 'utf8'));
fs.mkdirSync(CACHE, { recursive: true });

/** every file under dir (no links), as [path, size] */
function walk(dir) {
  const out = [];
  const go = (rel) => {
    for (const ent of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) go(p);
      else if (ent.isFile()) out.push([p, fs.statSync(path.join(dir, p)).size]);
    }
  };
  go('');
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** the paths a narration names, to see that they're all still there */
const narrated = (narr = {}) =>
  [
    ...(narr.tour || []).map((t) => t.p),
    ...Object.keys(narr.roles || {}),
    ...(narr.flow?.nodes || []).flatMap((n) => n.files || []),
    ...(narr.hot || []).map((h) => h.p),
    ...(narr.journeys || []).flatMap((j) => (j.steps || []).map((s) => s.p)),
  ].filter((p) => p && !p.startsWith('stack:')); // (a journey's step can be an outside tool, not a file)

let changed = 0;
for (const [full, entry] of Object.entries(featured)) {
  const key = full.replace('/', '__');
  const tar = path.join(CACHE, `${key}.tar.gz`);
  const dir = path.join(CACHE, key);
  if (!fs.existsSync(tar)) {
    const url = `https://codeload.github.com/${full}/tar.gz/HEAD`;
    process.stdout.write(`downloading ${full}… `);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    fs.writeFileSync(tar, Buffer.from(await res.arrayBuffer()));
    console.log('done');
  }
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-xzf', tar, '-C', dir, '--strip-components', '1']);
  }
  // what GitHub lists, filtered the way the browser filters it (src/web/repo.js fetchRepo)
  const listed = walk(dir);
  const sizes = new Map(listed);
  const all = listed
    .map(([p]) => p)
    .filter((p) => {
      const parts = p.split('/');
      return parts.length <= 13 && !parts.some(core.skipName);
    });
  const { texts } = await core.gatherFiles({
    all,
    sizes,
    get: async (p) => {
      try {
        return fs.readFileSync(path.join(dir, p), 'utf8');
      } catch {
        return null;
      }
    },
    max: MAX_FILES,
    maxFile: MAX_FILE,
    maxTotal: MAX_TOTAL,
  });
  const facts = core.analyzeFiles({
    all,
    read: (p) => texts.get(p) ?? null,
    size: (p) => sizes.get(p) || 0,
    root: entry.facts ? entry.facts.root : `gh:${full}`, // (null: the app gives it one when it opens)
    name: entry.facts?.name || full,
    max: MAX_FILES,
  });
  const have = new Set(all);
  const gone = [...new Set(narrated(entry.narr))].filter((p) => !have.has(p));
  const top = facts.entries?.[0];
  console.log(
    `${full}: v${entry.facts?.v ?? '?'} → v${facts.v}, ${facts.kind}, starts at ${top?.p || '—'} (${facts.entryConf}), ${facts.files.length} files${gone.length ? `; the narration names ${gone.length} paths no longer there: ${gone.join(', ')}` : ''}`,
  );
  if (!check) {
    entry.facts = facts;
    changed++;
  }
}
if (!check) {
  fs.writeFileSync(FILE, JSON.stringify(featured));
  console.log(`\n${changed} featured projects read again, no AI asked. Narrations kept.`);
}
