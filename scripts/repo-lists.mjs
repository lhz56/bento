// The file lists of the projects the site links to, saved with the site at /try/lists/ (pages.yml). When GitHub's
// hourly limit for a connection is used up, /try reads a project's file list from jsDelivr instead, but jsDelivr
// won't list a project over 50 MB (Node, Next.js, Django, TypeScript…): those come from here (src/web/repo.js).
// Only the list is saved; the files themselves still come from GitHub, which has no hourly limit for them.
//   node scripts/repo-lists.mjs <out dir>       (GITHUB_TOKEN, if set, is used for GitHub's API)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../electron/atlas-core.cjs');
const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/repo-lists.mjs <out dir>');

// every project a page on the site opens in /try
const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const repos = new Set();
for (const f of walk('site').filter((f) => f.endsWith('.html')))
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/try\/\?repo=([\w.-]+\/[\w.-]+)/g))
    repos.add(m[1]);

/** the name a list is saved under: the same for any capitals (src/web/repo.js listName) */
const listName = (full) => `${full.toLowerCase().replace('/', '__')}.json`;

fs.mkdirSync(out, { recursive: true });
const headers = {
  accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};
let saved = 0;
for (const full of [...repos].sort()) {
  const res = await fetch(`https://api.github.com/repos/${full}/git/trees/HEAD?recursive=1`, {
    headers,
  }).catch(() => null);
  if (!res?.ok) {
    console.warn(`${full}: ${res?.status || 'unreachable'}`);
    continue;
  }
  const { tree } = await res.json();
  // (what /try would keep of it anyway: no deeper than 13 folders, nothing it skips)
  const files = tree
    .filter((x) => x.type === 'blob')
    .filter((x) => {
      const parts = x.path.split('/');
      return parts.length <= 13 && !parts.some(core.skipName);
    })
    .map((x) => [x.path, x.size || 0]);
  fs.writeFileSync(path.join(out, listName(full)), JSON.stringify({ full, at: Date.now(), files }));
  saved++;
}
console.log(`${saved} of ${repos.size} file lists saved in ${out}`);
