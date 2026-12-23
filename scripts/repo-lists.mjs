// The file lists of the projects the site links to, saved with the site at /try/lists/ (pages.yml). When GitHub's
// hourly limit for a connection is used up, /try reads a project's file list from jsDelivr instead, but jsDelivr
// won't list a project over 50 MB (Node, Next.js, Django, TypeScript…): those come from here (src/web/repo.js).
// Only the list is saved; the files themselves still come from GitHub, which has no hourly limit for them.
//   node scripts/repo-lists.mjs <out dir>       (GITHUB_TOKEN, if set, is used for GitHub's API)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import { fillTree } from '../src/atlas/bigTree.js';

const require = createRequire(import.meta.url);
const core = require('../electron/atlas-core.cjs');
const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/repo-lists.mjs <out dir>');

// projects people know that jsDelivr won't list (checked December 2026)
const BIG = [
  'PostHog/posthog',
  'angular/angular',
  'apache/spark',
  'appwrite/appwrite',
  'bevyengine/bevy',
  'blender/blender',
  'calcom/cal.com',
  'denoland/deno',
  'elastic/elasticsearch',
  'facebook/react-native',
  'flutter/flutter',
  'freeCodeCamp/freeCodeCamp',
  'getsentry/sentry',
  'ghostty-org/ghostty',
  'godotengine/godot',
  'golang/go',
  'google-gemini/gemini-cli',
  'grafana/grafana',
  'home-assistant/core',
  'huggingface/transformers',
  'immich-app/immich',
  'kubernetes/kubernetes',
  'langgenius/dify',
  'microsoft/vscode',
  'n8n-io/n8n',
  'neovim/neovim',
  'odoo/odoo',
  'opencv/opencv',
  'oven-sh/bun',
  'python/cpython',
  'pytorch/pytorch',
  'rust-lang/rust',
  'supabase/supabase',
  'tensorflow/tensorflow',
  'torvalds/linux',
  'twentyhq/twenty',
  'zed-industries/zed',
];

// every project a page on the site opens in /try
const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
const repos = new Set();
for (const f of walk('site').filter((f) => f.endsWith('.html')))
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/try\/\?repo=([\w.-]+\/[\w.-]+)/g))
    repos.add(m[1]);
// and the big ones people paste that no page links to (jsDelivr refuses each of these)
for (const full of BIG) repos.add(full);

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
  const { tree, truncated } = await res.json();
  // (GitHub stops short of the end of a long list: the folders it left out are asked for one by one)
  const all = truncated
    ? await fillTree(
        tree,
        async (sha, deep) => {
          const r = await fetch(
            `https://api.github.com/repos/${full}/git/trees/${sha}${deep ? '?recursive=1' : ''}`,
            { headers },
          ).catch(() => null);
          return r?.ok ? r.json() : null;
        },
        40,
      )
    : new Map(tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.size || 0]));
  const { cut, part } = /** @type {any} */ (all);
  // (what /try would keep of it anyway: no deeper than 13 folders, nothing it skips)
  const files = [...all].filter(([p]) => {
    const parts = p.split('/');
    return parts.length <= 13 && !parts.some(core.skipName);
  });
  if (cut)
    console.warn(`${full}: ${part ? 'only part of it' : 'all but some tests or docs'} listed`);
  const list = { full, at: Date.now(), files, ...(cut ? { cut } : {}), ...(part ? { part } : {}) };
  fs.writeFileSync(path.join(out, listName(full)), JSON.stringify(list));
  saved++;
}
console.log(`${saved} of ${repos.size} file lists saved in ${out}`);
