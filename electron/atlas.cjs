// Atlas: bring any repo onto the Mac and take it apart.
// fetch  → shallow clone (gh for private repos, git for public) into userData/repos
// analyze → every file's language, size, layer, imports (resolved to files) and outside packages,
//           plus manifests, env keys, docker images and entry points. Pure static analysis, no model
//           (the reading itself is in atlas-core.cjs, shared with the web version).
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { analyzeFiles, searchFiles, skipName } = require('./atlas-core.cjs');

// --------------------------------------------------------------------------- fetch
function run(cmd, args, opts = {}, onErrLine) {
  return new Promise((resolve, reject) => {
    // git and gh are real programs on every system (git.exe, gh.exe on Windows): started directly, never through a shell
    const child = spawn(cmd, args, {
      ...opts,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let out = '',
      err = '';
    // decoded as one stream, so a name in any language split across two pieces stays whole
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      out += d;
      if (opts.maxOut && out.length > opts.maxOut) {
        child.kill();
        reject(new Error('too much history'));
      }
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      err += s;
      if (onErrLine) s.split(/[\r\n]+/).forEach((l) => l && onErrLine(l));
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(out)
        : reject(
            new Error(
              err
                .trim()
                .split('\n')
                .filter((l) => !/%/.test(l))
                .slice(-2)
                .join(' ') || `${cmd} failed (${code})`,
            ),
          ),
    );
  });
}

async function fetchRepo({ full, base, env, hasGh, onProgress }) {
  const dir = path.join(base, full.replace('/', '__'));
  if (fs.existsSync(path.join(dir, '.git'))) {
    onProgress?.({ phase: 'cached', pct: 100 });
    return dir;
  }
  fs.mkdirSync(base, { recursive: true });
  const tmp = `${dir}.part`;
  fs.rmSync(tmp, { recursive: true, force: true });
  const prog = (l) => {
    const m = /(Receiving objects|Resolving deltas|Counting objects|Updating files):\s+(\d+)%/.exec(
      l,
    );
    if (m) onProgress?.({ phase: m[1].split(' ')[0].toLowerCase(), pct: +m[2] });
  };
  const gitArgs = ['--depth', '1', '--single-branch', '--filter=blob:limit=3m', '--progress'];
  try {
    if (hasGh) await run('gh', ['repo', 'clone', full, tmp, '--', ...gitArgs], { env }, prog);
    else
      await run('git', ['clone', ...gitArgs, `https://github.com/${full}.git`, tmp], { env }, prog);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw new Error(downloadTrouble(full, e.message));
  }
  fs.renameSync(tmp, dir);
  return dir;
}

// what git or gh said when a download failed, as a sentence for people (never its raw output, with its temp paths)
function downloadTrouble(full, said) {
  const text = String(said || '');
  if (
    /Repository not found|not found|does not exist|Could not read from remote/i.test(text) &&
    !/resolve host/i.test(text)
  )
    return `Couldn’t find ${full} on GitHub. Is the name right, and is it public (or yours)?`;
  if (
    /resolve host|Failed to connect|unable to access|Could not connect|timed out|Network is unreachable|Connection refused|Connection reset|proxy|SSL|TLS|early EOF|RPC failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(
      text,
    )
  )
    return `Couldn’t reach GitHub to download ${full}. Check your internet connection, then try again.`;
  if (/No space left|ENOSPC/i.test(text))
    return `Your disk is full, so ${full} couldn’t be downloaded. Free up some space, then try again.`;
  if (/ENOENT|command not found|spawn git/i.test(text))
    return process.platform === 'win32'
      ? 'Downloading projects needs git, which isn’t on this PC yet. Install it from git-scm.com, then open Bento again.'
      : process.platform === 'darwin'
        ? 'Downloading projects needs git, which isn’t on this Mac yet. Install it with: xcode-select --install'
        : 'Downloading projects needs git. Install it with your package manager, then open Bento again.';
  if (/Authentication|could not read Username|terminal prompts disabled|403/i.test(text))
    return `GitHub wouldn’t let Bento download ${full}. If it’s private, sign in with gh auth login in Terminal.`;
  return `Couldn’t download ${full}. Try again in a moment.`;
}

// --------------------------------------------------------------------------- walk + classify
function walkAll(root) {
  const out = [];
  const go = (rel, depth) => {
    if (out.length > 40000 || depth > 12) return; // names only, so this stays fast; pickFiles chooses what to read
    let ents = [];
    try {
      ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of ents) {
      const name = entry.name;
      if (skipName(name)) continue;
      const relPath = rel ? `${rel}/${name}` : name;
      if (entry.isDirectory()) go(relPath, depth + 1);
      else if (entry.isFile()) out.push(relPath);
    }
  };
  go('', 0);
  return out;
}

function readText(root, filePath, max = 400_000) {
  try {
    const f = path.join(root, filePath);
    const st = fs.statSync(f);
    if (st.size > max) return null;
    return fs.readFileSync(f, 'utf8');
  } catch {
    return null;
  }
}
function analyze(root, meta = {}) {
  return analyzeFiles({
    all: walkAll(root),
    read: (p) => readText(root, p),
    size(p) {
      try {
        return fs.statSync(path.join(root, p)).size;
      } catch {
        return 0;
      }
    },
    root,
    name: meta.name || path.basename(root),
  });
}

// Watch it grow: the project's history (commits and folder trees only, no file contents), boiled down to
// ~90 snapshots of which files existed, plus the biggest moments. Mainline commits only (--first-parent).
async function history({ full, base, env, onProgress }) {
  const dir = path.join(base, '__history', `${full.replace('/', '__')}.git`);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const tmp = `${dir}.part`;
    fs.rmSync(tmp, { recursive: true, force: true });
    try {
      await run(
        'git',
        [
          'clone',
          '--bare',
          '--filter=blob:none',
          '--single-branch',
          '--progress',
          `https://github.com/${full}.git`,
          tmp,
        ],
        { env },
        (l) => {
          const m = /(Receiving objects|Resolving deltas):\s+(\d+)%/.exec(l);
          if (m) onProgress?.({ phase: m[1].split(' ')[0].toLowerCase(), pct: +m[2] });
        },
      );
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      throw new Error(downloadTrouble(full, e.message));
    }
    fs.renameSync(tmp, dir);
  }
  const count = +(
    await run('git', ['-C', dir, 'rev-list', '--count', '--first-parent', 'HEAD'], { env })
  ).trim();
  if (count > 40000)
    throw new Error(`This project has ${count.toLocaleString()} commits, too many to replay here.`);
  onProgress?.({ phase: 'reading', pct: 0, commits: count });
  const log = await run(
    'git',
    [
      '-C',
      dir,
      'log',
      '--first-parent',
      '--reverse',
      '--no-renames',
      '--name-status',
      '--format=%x1e%at%x1f%an%x1f%s%x1f%b%x1d',
    ],
    { env, maxOut: 400e6 },
  );
  const files = new Set();
  const people = new Set();
  /** @type {Array<{ n?: number, at: number, author: any, msg: string, add: number, del: number, total: number, people: number, snap: any, files?: any }>} */
  const commits = [];
  for (const chunk of log.split('\x1e')) {
    if (!chunk.trim()) continue;
    const cut = chunk.indexOf('\x1d');
    const [at, author, subject, body = ''] = chunk.slice(0, cut).split('\x1f');
    const rest = chunk.slice(cut + 1).split('\n');
    // "Merge pull request #12 from someone/branch" says little; the pull request's title is the body's first line
    const title = body
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    const msg = /^Merge pull request/.test(subject) && title ? title : subject;
    let add = 0,
      del = 0;
    for (const line of rest) {
      const match = /^([AMDT])\t(.+)$/.exec(line);
      if (!match) continue;
      if (match[1] === 'A') {
        if (!files.has(match[2])) add++;
        files.add(match[2]);
      } else if (match[1] === 'D') {
        if (files.delete(match[2])) del++;
      }
    }
    people.add(author);
    commits.push({
      at: +at * 1000,
      author,
      msg: String(msg || '').slice(0, 120),
      add,
      del,
      total: files.size,
      people: people.size,
      snap: null,
    });
    // keep a folder count for sampled commits only (cheap enough to recompute)
    commits[commits.length - 1].files =
      commits.length % Math.max(1, Math.floor(count / 90)) === 0 || commits.length === count
        ? [...files]
        : null;
  }
  const top = (p) => (p.includes('/') ? p.split('/')[0] : '(top level)');
  const frames = commits
    .filter((c) => c.files)
    .map((cycle) => {
      const dirs = {};
      for (const f of cycle.files) {
        const k = top(f);
        dirs[k] = (dirs[k] || 0) + 1;
      }
      return {
        at: cycle.at,
        author: cycle.author,
        msg: cycle.msg,
        total: cycle.total,
        people: cycle.people,
        n: commits.indexOf(cycle) + 1,
        dirs,
      };
    });
  if (commits.length && !frames.length)
    frames.push({
      at: commits[0].at,
      author: commits[0].author,
      msg: commits[0].msg,
      total: commits[0].total,
      people: 1,
      n: 1,
      dirs: {},
    });
  const moments = [
    commits[0] && { ...commits[0], n: 1, first: true },
    ...commits
      .map((c, i) => ({ ...c, n: i + 1 }))
      .slice(1)
      .sort((a, b) => b.add + b.del - (a.add + a.del))
      .slice(0, 6),
  ]
    .filter(Boolean)
    .map(({ files: _f, snap: _s, ...c }) => c)
    .sort((a, b) => a.n - b.n);
  return {
    full,
    commits: commits.length,
    people: people.size,
    from: commits[0]?.at,
    to: commits[commits.length - 1]?.at,
    frames,
    moments,
  };
}

// --------------------------------------------------------------------------- search, file lists, sizes
// Which files actually talk about this? (a plain word search, no AI: atlas-core.cjs)
const search = (root, ws) => searchFiles(walkAll(root), ws, (p) => readText(root, p, 2_000_000));

// a folder you opened: its code files (up to 600, six folders deep), for the file list
const FOLDER_SKIP = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  '.DS_Store',
  'Pods',
  '.turbo',
  'coverage',
  'target',
]);
const FOLDER_CODE =
  /\.(js|jsx|ts|tsx|mjs|cjs|py|rb|go|rs|java|kt|swift|c|cc|cpp|h|hpp|cs|php|html|css|scss|json|md|sql|sh|vue|svelte|toml|yaml|yml)$/i;
function codeFiles(root, rel = '', out = [], depth = 0) {
  if (out.length > 600 || depth > 6) return out;
  let ents = [];
  try {
    ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const d of ents) {
    if (FOLDER_SKIP.has(d.name) || d.name.startsWith('.')) continue;
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) codeFiles(root, r, out, depth + 1);
    else if (FOLDER_CODE.test(d.name)) out.push(r);
  }
  return out;
}

// bytes on disk under a folder (links counted as links, never followed)
function dirSize(dir) {
  let count = 0;
  const go = (dir) => {
    let es = [];
    try {
      es = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of es) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) go(full);
      else {
        try {
          count += fs.lstatSync(full).size;
        } catch {}
      }
    }
  };
  go(dir);
  return count;
}

module.exports = {
  fetchRepo,
  analyze,
  walkAll,
  history,
  search,
  codeFiles,
  dirSize,
  downloadTrouble,
  CODE_EXT: FOLDER_CODE,
  SKIP_DIRS: FOLDER_SKIP,
};
