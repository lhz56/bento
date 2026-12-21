// Read commit and index metadata and selected blobs. Never ask Git to diff, check out,
// refresh the index or convert working files. Those operations can run a project's filters.
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const { devNull } = require('node:os');
const path = require('node:path');

const MOVED = 'This project changed while Bento was reading it. Refresh to try again.';
const TOO_BIG = 'This Git project is too large to read in one pass.';
const NO_REPO = 'Choose the top folder of a Git project. This folder has no Git history.';
const NO_GIT = 'Bento needs Git to read changes. Install Git, then reopen Bento.';
const SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const stat = (file) => fs.lstat(file).catch(() => null);

// A regular checkout has a directory here. In a linked worktree, require the
// backlink to this exact folder instead of following an arbitrary gitdir pointer.
async function checkRoot(root) {
  const dot = path.join(root, '.git');
  const st = await stat(dot);
  if (st?.isDirectory()) return;
  if (!st?.isFile() || st.size > 8192) throw new Error(NO_REPO);
  const file = await fs.readFile(dot, 'utf8');
  const match = /^gitdir: ([^\n\r]+)\r?\n?$/.exec(file);
  const dir = match && path.resolve(root, match[1]);
  const back = dir && path.join(dir, 'gitdir');
  const item = back && (await stat(back));
  if (item?.isFile() && item.size < 8192) {
    const ref = (await fs.readFile(back, 'utf8')).trimEnd();
    const real = await fs.realpath(path.resolve(dir, ref)).catch(() => null);
    if (real === dot) return;
  }
  throw new Error('Choose a Git checkout or a linked worktree with its original Git folder.');
}

function commands(root, git) {
  // Drop inherited GIT_DIR, index overrides, tracing, helpers and any provider credentials.
  const { HOME, USERPROFILE, SystemRoot, PATH, TMPDIR, TEMP } = process.env;
  const env = {
    HOME,
    USERPROFILE,
    SystemRoot,
    PATH,
    TMPDIR,
    TEMP,
    LC_ALL: 'C',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: '',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
  const fixed = [
    '--no-pager',
    '--literal-pathspecs',
    '--git-dir=.git',
    '--work-tree=.',
    '-c',
    'core.fsmonitor=false',
    '-c',
    'core.untrackedCache=false',
    '-c',
    'core.hooksPath=' + devNull,
    '-c',
    'submodule.recurse=false',
  ];
  return (args, input = '', optional = false) =>
    new Promise((resolve, reject) => {
      const child = execFile(
        git,
        [...fixed, ...args],
        {
          cwd: root,
          env,
          windowsHide: true,
          encoding: 'buffer',
          timeout: 12000,
          maxBuffer: 32 << 20,
        },
        (error, out, err) => {
          if (!error) return resolve(out);
          if (optional && error.code === 1) return resolve(Buffer.alloc(0));
          const detail = String(err).slice(0, 4096);
          const reason =
            error.code === 'ENOENT' || /developer tools|developer path/i.test(detail)
              ? NO_GIT
              : error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
                ? TOO_BIG
                : error.killed
                  ? 'Git took too long to answer. Try refreshing.'
                  : /not a git repository/i.test(detail)
                    ? NO_REPO
                    : /dubious ownership/i.test(detail)
                      ? 'Git doesn’t trust this folder. Choose a project you own.'
                      : 'Git couldn’t read this checkout. Check that it opens in Git, then refresh.';
          reject(new Error(reason));
        },
      );
      child.stdin.on('error', () => {}); // An early exit is handled above.
      child.stdin.end(input);
    });
}

// -z preserves spaces, tabs and Unicode. Stat data is just a shortcut for clean
// files. Without it, compare bytes. Never interpret a filename as a revision.
function indexFiles(output) {
  const rows = output.toString('utf8').split('\0');
  const files = new Map();
  for (let i = 0; i < rows.length - 1; i++) {
    const fields = /(?:^|\n)([A-Z]) ([0-7]{6}) ([a-f0-9]+) ([0-3])\t([\s\S]+)$/.exec(rows[i]);
    if (!fields || !SHA.test(fields[3]))
      throw new Error('This version of Git returned an unreadable file list.');
    const [, tag, mode, oid, stage, p] = fields;
    const times = /^ {2}ctime: (\d+):(\d+)\r?\n {2}mtime: (\d+):(\d+)/.exec(rows[i + 1]);
    const size = /\n {2}size: (\d+)\tflags: ([a-fA-F0-9]+)/.exec(rows[i + 1]);
    const stamp = (n) => BigInt(times[n]) * 1000000000n + BigInt(times[n + 1]);
    files.set(p, {
      mode,
      oid,
      skip: tag === 'S',
      // "git add -N" reserves a path but stages no content (CE_INTENT_TO_ADD).
      intent: !!(size && Number.parseInt(size[2], 16) & 0x20000000),
      conflict: stage !== '0',
      stamp: times && size ? { ctime: stamp(1), mtime: stamp(3), size: BigInt(size[1]) } : null,
    });
  }
  return files;
}

function treeFiles(output) {
  const files = new Map();
  for (const row of output.toString('utf8').split('\0')) {
    if (!row) continue;
    const m = /^([0-7]{6}) (?:blob|commit) ([a-f0-9]+)\t([\s\S]+)$/.exec(row);
    if (!m || !SHA.test(m[2])) throw new Error('Git couldn’t list the previous files.');
    files.set(m[3], { mode: m[1], oid: m[2] });
  }
  return files;
}

// Check lengths before asking for bytes. An oversized, binary or unavailable
// object still gets a place in the file list. One batch instead of a process per file.
async function readBlobs(run, ids, maxBytes) {
  const unique = [...new Set(ids)].filter((id) => SHA.test(id));
  const result = new Map();
  if (!unique.length) return result;
  const send = (ids) => ids.join('\n') + '\n';
  const info = (await run(['cat-file', '--batch-check'], send(unique)))
    .toString()
    .trim()
    .split('\n');
  const want = [];
  let bytes = 0;
  for (const line of info) {
    const [id, type, n] = line.split(' ');
    if (type !== 'blob' || !Number.isSafeInteger(+n) || +n > maxBytes || bytes + +n > 16 << 20)
      continue;
    bytes += +n;
    want.push(id);
  }
  if (!want.length) return result;
  const batch = await run(['cat-file', '--batch'], send(want));
  let start = 0;
  for (const expected of want) {
    const end = batch.indexOf(10, start);
    if (end < start) throw new Error(MOVED);
    const [id, type, n] = batch.toString('ascii', start, end).split(' ');
    if (id !== expected || type !== 'blob' || !Number.isSafeInteger(+n) || +n > maxBytes)
      throw new Error(MOVED);
    result.set(id, batch.subarray(end + 1, end + 1 + +n));
    start = end + 2 + +n;
  }
  return result;
}

// Read the real parent IDs from the commit. A shallow checkout can make
// history commands present its oldest available commit as a root commit.
// Only the subject and comparison metadata leave the worker.
async function describeCommit(run, head) {
  if (!head) return null;
  const raw = (await run(['cat-file', 'commit', head])).toString('utf8');
  const split = raw.indexOf('\n\n');
  if (split < 0) throw new Error(MOVED);
  const parents = raw
    .slice(0, split)
    .split('\n')
    .filter((s) => s.startsWith('parent '))
    .map((s) => s.slice(7));
  if (parents.some((id) => !SHA.test(id))) throw new Error(MOVED);
  const subject = raw
    .slice(split + 2)
    .trimStart()
    .split(/\r?\n/, 1)[0]
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .trim();
  return {
    subject: subject.length > 180 ? subject.slice(0, 179) + '…' : subject,
    parent: parents[0] || null,
    merge: parents.length > 1,
  };
}

async function checkout(root, git) {
  await checkRoot(root);
  const run = commands(root, git);
  const revision = async () =>
    (await run(['rev-parse', '--verify', '--quiet', 'HEAD'], '', true)).toString().trim();
  const head = await revision();
  if (head && !SHA.test(head)) throw new Error(MOVED);
  return { run, head, revision, blobs: (ids, limit) => readBlobs(run, ids, limit) };
}

// Always compare HEAD with its own first parent. When switching from edits to
// the commit, a supplied hash checks for a stale screen, never selects a revision.
async function commitPair(root, git, expected) {
  const { run, head, revision, blobs } = await checkout(root, git);
  if (!head) throw new Error('This project has no commits yet.');
  if (expected !== undefined && head !== expected) throw new Error(MOVED);
  const commit = await describeCommit(run, head);
  const [branch, after, before] = await Promise.all([
    run(['symbolic-ref', '--short', '-q', 'HEAD'], '', true),
    run(['ls-tree', '-rz', head]),
    commit.parent
      ? run(['ls-tree', '-rz', commit.parent]).catch((err) => {
          if (err.message === TOO_BIG) throw err;
          throw new Error(
            'The previous commit is unavailable on this computer. A full checkout may have it.',
          );
        })
      : Buffer.alloc(0),
  ]);
  return {
    branch: branch.toString().trim(),
    head,
    commit,
    blobs,
    before: treeFiles(before),
    after: treeFiles(after),
    async verify() {
      if (head !== (await revision())) throw new Error(MOVED);
    },
  };
}

async function snapshot(root, git) {
  const { run, head, revision, blobs } = await checkout(root, git);
  const index = () => run(['ls-files', '-t', '--stage', '--debug', '-z']);
  const getBranch = () => run(['symbolic-ref', '--short', '-q', 'HEAD'], '', true);
  const [branch, tree, cache, other, fileMode, commit, indexPath] = await Promise.all([
    getBranch(),
    head ? run(['ls-tree', '-rz', head]) : Buffer.alloc(0),
    index(),
    run(['ls-files', '--others', '--exclude-standard', '-z']),
    run(['config', '--bool', '--get', 'core.filemode'], '', true),
    // An unreadable message must not block an otherwise valid working diff.
    describeCommit(run, head).catch(() => null),
    run(['rev-parse', '--git-path', 'index'], '', true).catch(() => null),
  ]);
  // When Git last wrote its index: a file written in that second or later may have changed without its time showing it
  // ("racily clean", local-changes.cjs diskVersions)
  const indexAt = indexPath?.length
    ? await fs
        .stat(path.resolve(root, indexPath.toString().trim()), { bigint: true })
        .then((st) => st.mtimeNs)
        .catch(() => null)
    : null;
  return {
    branch: branch.toString().trim(),
    fileMode: fileMode.toString().trim() !== 'false',
    head,
    commit,
    base: treeFiles(tree),
    index: indexFiles(cache),
    fresh: other.toString().split('\0').filter(Boolean),
    indexAt,
    blobs,
    // Only a matching ancestor in this checkout can become the comparison
    // tree. A stored fingerprint can never select an arbitrary Git object.
    async reviewedTree(matches) {
      if (matches(head)) return { tree: this.base, commits: 0 };
      if (!head) return null;
      if (matches('')) return { tree: new Map(), commits: null };
      const chain = (await run(['rev-list', '--first-parent', '--max-count=201', head]))
        .toString()
        .trim()
        .split('\n');
      const commits = chain.findIndex((id) => SHA.test(id) && matches(id));
      if (commits < 1) return null;
      return { tree: treeFiles(await run(['ls-tree', '-rz', chain[commits]])), commits };
    },
    async verify() {
      if (
        head !== (await revision()) ||
        !(await index()).equals(cache) ||
        !(await getBranch()).equals(branch)
      )
        throw new Error(MOVED);
    },
  };
}
module.exports = { snapshot, commitPair, MOVED, NO_GIT, TOO_BIG };
