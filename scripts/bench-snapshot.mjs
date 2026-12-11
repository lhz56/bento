// The offline benchmark's copies of real repos (test/bench.test.mjs): each repo in test/bench/labels.json, at its
// pinned commit, read the way the browser reads it. Its tarball is downloaded once from codeload.github.com (not
// GitHub's rate-limited API) into a cache folder, then the browser's own plan (gatherFiles in
// electron/atlas-core.cjs: manifests, then where it starts, then the 400-file sample) picks what's kept. The snapshot
// keeps every path and size, every manifest whole, and of each sampled code file only the lines a reading uses
// (imports, definitions, where a program starts, the first lines); the others stay as empty lines, so line numbers and
// counts are the real ones. Each is test/bench/snapshots/<owner>__<name>.json.gz.
//
//   node scripts/bench-snapshot.mjs                 every repo in labels.json
//   node scripts/bench-snapshot.mjs expressjs/express pallets/flask
//   BENCH_CACHE=/somewhere node scripts/bench-snapshot.mjs   (where tarballs are kept; default: the system's temp)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const core = require('../electron/atlas-core.cjs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LABELS = JSON.parse(fs.readFileSync(path.join(root, 'test/bench/labels.json'), 'utf8'));
const OUT = path.join(root, 'test/bench/snapshots');
const CACHE = process.env.BENCH_CACHE || path.join(os.tmpdir(), 'bento-bench');
// the browser's limits (src/web/repo.js)
const MAX_FILES = 400;
const MAX_FILE = 400_000;
const MAX_TOTAL = 12_000_000;

const want = process.argv.slice(2);
const repos = LABELS.repos.filter((r) => !want.length || want.includes(r.full));
fs.mkdirSync(OUT, { recursive: true });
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

// lines a reading uses: imports, top-level definitions, where a program starts, and (Go) names other files use
const KEEP =
  /^(import|export|from|package|module|use|mod|pub|fn|func|def|class|async |type|interface|struct|enum|impl|const|let|var|function|int|void|static|extern|char|bool|size_t|module\.exports|exports\.|@\w)|^\s*(#\s*(include|if|ifdef|ifndef|endif|else|elif)|(?:async\s+)?def |class |from |import |mod |pub (?:mod|use|fn|struct|enum|trait)|use )|require\(|import\(|\b(main|listen|createServer|createRoot|hydrateRoot|ReactDOM|mount|BrowserWindow|whenReady|Flask|FastAPI|app\.run|ListenAndServe|__name__)\b/;
// whole: what manifests say (package.json, pyproject.toml, Cargo.toml, go.mod, Dockerfile, index.html…)
const WHOLE =
  /(^|\/)(package\.json|tsconfig\.json|jsconfig\.json|go\.mod|go\.work|Cargo\.toml|pyproject\.toml|setup\.cfg|setup\.py|Procfile|Dockerfile|dockerfile|pnpm-workspace\.yaml|lerna\.json|manage\.py)$/;

/** @param {string} p @param {string} text @param {Set<string>} goNames */
function trim(p, text, goNames) {
  if (
    (WHOLE.test(p) && text.length < 60000) ||
    (core.fetchFirst([p]).length && text.length < 20000)
  )
    return text;
  const lines = text.split('\n');
  const go = p.endsWith('.go');
  const code = /\.(?:[cm]?[jt]sx?|py|go|rs|c|cc|cpp|h|hpp|vue|svelte|rb|php)$/.test(p);
  let inGoImports = false;
  return lines
    .map((line, i) => {
      if (i < 20) return line.slice(0, 300);
      if (!code) return '';
      if (go) {
        if (/^import\s*\(/.test(line)) inGoImports = true;
        if (inGoImports) {
          if (/^\)/.test(line)) inGoImports = false;
          return line;
        }
        // a name another file of the package uses ties the two together: keep any line naming one
        for (const m of line.matchAll(/[A-Za-z_]\w*/g))
          if (goNames.has(m[0])) return line.slice(0, 200);
      }
      return KEEP.test(line) ? line.slice(0, 200) : '';
    })
    .join('\n')
    .replace(/\n+$/, '\n'); // (the lines left out stay as empty lines: they keep the line numbers)
}

let bytes = 0;
for (const repo of repos) {
  const [owner, name] = repo.full.split('/');
  const key = `${owner}__${name}`;
  const tar = path.join(CACHE, `${key}-${repo.sha.slice(0, 12)}.tar.gz`);
  const dir = path.join(CACHE, `${key}-${repo.sha.slice(0, 12)}`);
  if (!fs.existsSync(tar)) {
    const url = `https://codeload.github.com/${repo.full}/tar.gz/${repo.sha}`;
    process.stdout.write(`downloading ${repo.full}@${repo.sha.slice(0, 7)}… `);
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
  // Go: the names each folder declares, so the lines that use them stay
  const goNames = new Map();
  for (const [p, t] of texts)
    if (p.endsWith('.go')) {
      const d = path.posix.dirname(p);
      if (!goNames.has(d)) goNames.set(d, new Set());
      for (const m of t.matchAll(/^(?:func|type|var|const)\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/gm))
        goNames.get(d).add(m[1]);
      for (const m of t.matchAll(/^\t([A-Z]\w*)\s/gm)) goNames.get(d).add(m[1]);
    }
  const kept = {};
  for (const [p, t] of [...texts].sort((a, b) => (a[0] < b[0] ? -1 : 1)))
    kept[p] = trim(p, t, goNames.get(path.posix.dirname(p)) || new Set());
  const snap = {
    full: repo.full,
    sha: repo.sha,
    all: all.map((p) => [p, sizes.get(p)]),
    texts: kept,
  };
  const gz = zlib.gzipSync(JSON.stringify(snap), { level: 9 });
  fs.writeFileSync(path.join(OUT, `${key}.json.gz`), gz);
  bytes += gz.length;
  console.log(
    `${repo.full}: ${all.length} files, ${texts.size} read, ${(gz.length / 1024).toFixed(0)} KB`,
  );
}
console.log(`\n${repos.length} snapshots, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
