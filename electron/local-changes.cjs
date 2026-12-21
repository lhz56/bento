// A local, read-only comparison. HEAD → disk is the combined edit, HEAD → index is
// staged, and index → disk is unstaged. Only bounded patches and review metadata leave this worker.
const { constants, promises: fs } = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { structuredPatch } = require('diff');
const { fileKind, skipName } = require('./atlas-core.cjs');
const { snapshot, commitPair, MOVED, TOO_BIG } = require('./local-git.cjs');
const { stamp, links } = require('./review-links.cjs');
const { bindTests } = require('./review-bindings.cjs');
const { comparison, pointFor } = require('./review-point.cjs');
const { projectRootOk } = require('./roots.cjs');

const MAX_FILE = 320_000;
const MAX_FILES = 350;
const MAX_PATHS = 150_000;
const OMIT = 'This file is too large or unavailable in this checkout.';
const BINARY = 'This file has no readable text diff.';
const SECRET =
  /^(?:\.env(?:\..*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)(?:\..*)?|(?:credentials?|secrets?|service[-_]?account)(?:\..+)?|.*\.(?:pem|p12|pfx|key|keystore|jks|kdbx))$/i;
const regular = (item) => item?.mode === '100644' || item?.mode === '100755';
const same = (a, b) => a === b || (!a && !b) || !!(a?.oid && a.oid === b?.oid && a.mode === b.mode);

function allowed(p, fresh) {
  if (
    p.length > 4096 ||
    /[\p{Cc}\\\ufffd\u202a-\u202e\u2066-\u2069]/u.test(p) ||
    path.isAbsolute(p)
  )
    return false;
  return p
    .split('/')
    .every(
      (part) =>
        part &&
        part !== '.' &&
        part !== '..' &&
        !SECRET.test(part) &&
        !(process.platform === 'win32' && part.includes(':')) &&
        ((!part.startsWith('.') && !fresh) ||
          !skipName(part) ||
          part === '.gitignore' ||
          part === '.gitattributes'),
    );
}

async function inspect(abs) {
  try {
    return await fs.lstat(abs, { bigint: true });
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw new Error('Bento couldn’t read part of this folder. Check its permissions.');
  }
}

// Never traverse a link, including an intermediate folder replaced by one.
const SECOND = 1_000_000_000n;

function diskVersions(root, fileMode, indexAt = null) {
  const parents = new Map();
  return async (p, index) => {
    if (index?.skip) return index;
    let abs = root;
    for (const part of p.split('/').slice(0, -1)) {
      abs = path.join(abs, part);
      if (!parents.has(abs)) parents.set(abs, inspect(abs));
      const dir = await parents.get(abs);
      if (dir?.isSymbolicLink()) return { skip: true };
      if (!dir?.isDirectory()) return null;
    }
    const st = await inspect(path.join(root, p));
    if (!st || st.isDirectory()) return null;
    if (!st.isFile()) return { skip: true };
    const mode = !fileMode && index ? index.mode : st.mode & 0o100n ? '100755' : '100644';
    const stamp = index?.stamp;
    // Git for Windows keeps whole seconds (no nanoseconds) and its own idea of ctime. There, match as Git does:
    // the size and the second it was written. A file too big to read would otherwise always look edited.
    // Its ctime is when the file was created, not Node's last change, so on Windows it never takes part, even when Git
    // stored the times to the nanosecond.
    const coarse = !!stamp && stamp.mtime % SECOND === 0n && stamp.ctime % SECOND === 0n;
    const win = process.platform === 'win32';
    if (
      stamp &&
      index.mode === mode &&
      stamp.size === st.size &&
      (coarse || win
        ? stamp.mtime / SECOND === st.mtimeNs / SECOND
        : stamp.mtime === st.mtimeNs && stamp.ctime === st.ctimeNs)
    ) {
      // Written in the second Git wrote its index, or after, the time can't tell an edit that kept the size: then its
      // bytes, fingerprinted the way Git does, decide (any size, read in pieces)
      const racy = (coarse || win) && indexAt != null && st.mtimeNs / SECOND >= indexAt / SECOND;
      if (!racy || (await blobId(path.join(root, p), index.oid)) === index.oid) return index;
    }
    return { mode, st };
  };
}

/** a file's Git object id (SHA-1, or SHA-256 for a 64-character id), streamed, or null */
async function blobId(abs, like) {
  const fd = await fs.open(abs, constants.O_RDONLY | (constants.O_NOFOLLOW || 0)).catch(() => null);
  if (!fd) return null;
  try {
    const { size } = await fd.stat();
    const hash = createHash(String(like || '').length === 64 ? 'sha256' : 'sha1');
    hash.update(`blob ${size}\0`);
    const chunk = Buffer.alloc(1 << 20);
    for (let at = 0; at < size;) {
      const { bytesRead } = await fd.read(chunk, 0, chunk.length, at);
      if (!bytesRead) return null;
      hash.update(chunk.subarray(0, bytesRead));
      at += bytesRead;
    }
    return hash.digest('hex');
  } catch {
    return null;
  } finally {
    await fd.close();
  }
}

async function diskBytes(root, p, st) {
  const abs = path.join(root, p);
  const real = await fs.realpath(abs).catch(() => null);
  if (!real || path.relative(root, real).normalize() !== p.split('/').join(path.sep).normalize())
    return null;
  const fd = await fs
    .open(real, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0))
    .catch(() => null);
  if (!fd) return null;
  try {
    const now = await fd.stat({ bigint: true });
    if (
      !now.isFile() ||
      st.dev !== now.dev ||
      st.ino !== now.ino ||
      st.ctimeNs !== now.ctimeNs ||
      st.size !== now.size
    )
      throw new Error(MOVED);
    const data = Buffer.alloc(Number(st.size));
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await fd.read(data, offset, data.length - offset, offset);
      if (!bytesRead) throw new Error(MOVED);
      offset += bytesRead;
    }
    if ((await fd.stat({ bigint: true })).ctimeNs !== now.ctimeNs) throw new Error(MOVED);
    return data;
  } finally {
    await fd.close();
  }
}

function text(bytes) {
  if (!bytes || bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
      .decode(bytes)
      .replace(/\r\n/g, '\n');
  } catch {
    return null;
  }
}

// Keep an event handler's skipped action in view. A braced, two-return
// function can also end one line beyond the default context. Include its
// closing brace only if it is unchanged and outside the next patch.
function finishContext(hunks, left, right) {
  let before, after;
  for (const [i, h] of hunks.entries()) {
    if (h.lines.at(-1).startsWith('\\')) continue;
    const guard = h.lines.findIndex((s) => /^\+\s*if\s*\(\s*!?[\w$]+\s*\)\s*return\s*;/.test(s));
    const handler =
      guard >= 0 &&
      !h.lines.slice(guard).some((s) => /^[ +]\s*}\);\s*$/.test(s)) &&
      h.lines.some((s) => /^[ +]\s*(?:window\.)?addEventListener\(/.test(s));
    const boundary =
      /^ \s*return\s+(?:\d+|true|false|null);\s*$/.test(h.lines.at(-1)) &&
      h.lines.some((s) => /^\+\s*if\s*\(.*\)\s*\{\s*$/.test(s));
    if (!handler && !boundary) continue;
    before ??= left.split('\n');
    after ??= right.split('\n');
    const extra = [];
    const old = h.oldStart + h.oldLines;
    const now = h.newStart + h.newLines;
    const end = handler ? /^\s*}\);\s*$/ : /^\s*}\s*$/;
    const next = hunks[i + 1];
    for (let j = 0; j < (handler ? 10 : 1); j++) {
      if (next && (now + j >= next.newStart || old + j >= next.oldStart)) break;
      const line = after[now + j - 1];
      if (line == null || line.length > 512 || line !== before[old + j - 1]) break;
      extra.push(' ' + line);
      if (end.test(line)) {
        h.lines.push(...extra);
        if (now + j === after.length) h.lines.push('\\ No newline at end of file');
        h.oldLines += extra.length;
        h.newLines += extra.length;
        break;
      }
    }
  }
}

function change(p, before, after, blobs, disk, budget) {
  if (same(before, after)) return null;
  const status = !before ? 'added' : !after ? 'removed' : 'modified';
  const info = { p, status, plus: 0, minus: 0, patch: '', clipped: false, ...fileKind(p) };
  const bytes = (entry) => (!entry ? Buffer.alloc(0) : entry.st ? disk : blobs.get(entry.oid));
  const a = bytes(before),
    b = bytes(after);
  if (before && after && before.mode === after.mode && a && b && a.equals(b)) return null;
  const left = text(a),
    right = text(b);
  if (left !== null && left === right && status === 'modified') {
    if (before.mode === after.mode) return null;
    return {
      ...info,
      reason:
        after.mode === '100755'
          ? 'This file is now executable.'
          : 'This file is no longer executable.',
    };
  }
  if (!a || !b) return { ...info, reason: OMIT };
  if (left === null || right === null) return { ...info, reason: BINARY };
  if (left === right) return { ...info, reason: 'This is an empty file.' };
  if (budget.chars <= 0 || budget.lines <= 0 || Date.now() > budget.until)
    return { ...info, reason: OMIT };
  const result = structuredPatch(p, p, left, right, '', '', {
    context: 3,
    timeout: 120,
    maxEditLength: 4000,
  });
  if (!result) return { ...info, reason: 'This edit is too large to compare line by line.' };
  if (info.lang === 'JavaScript' || info.lang === 'TypeScript')
    finishContext(result.hunks, left, right);
  let patch = '',
    rows = 0;
  for (const h of result.hunks) {
    const chunk = `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${h.lines.join('\n')}\n`;
    if (
      chunk.length + patch.length > Math.min(160_000, budget.chars) ||
      rows + h.lines.length > Math.min(12000, budget.lines)
    ) {
      if (!patch) return { ...info, reason: OMIT };
      info.clipped = true;
      break;
    }
    for (const line of h.lines) {
      if (line[0] === '+') info.plus++;
      if (line[0] === '-') info.minus++;
    }
    patch += chunk;
    rows += h.lines.length;
  }
  budget.chars -= patch.length;
  budget.lines -= rows;
  return { ...info, patch };
}

// Match only unambiguous, byte-identical moves between two trees. Two empty files
// or many copies of one template aren't evidence of which file became which.
// A file read from disk has no Git ID when its times don't match the index (always so with Git for Windows, which
// keeps coarser times): name its bytes the way Git would, so a byte-identical move is still found.
function gitId(bytes, sha256) {
  return createHash(sha256 ? 'sha256' : 'sha1')
    .update('blob ' + bytes.length + '\0')
    .update(bytes)
    .digest('hex');
}

function exactMoves(candidates, blobs) {
  const removed = new Map(),
    added = new Map();
  const sha256 = candidates.some((c) => (c.base?.oid || c.index?.oid)?.length === 64);
  for (const candidate of candidates) {
    const { base, index, conflict } = candidate;
    if (conflict || !!base === !!index) continue;
    const side = base || index;
    const oid = side.oid || (side.bytes?.length ? gitId(side.bytes, sha256) : null);
    if (!oid || !(side.oid ? blobs.get(oid)?.length : side.bytes.length)) continue;
    const key = side.mode + oid;
    const paths = base ? removed : added;
    paths.set(key, paths.has(key) ? null : candidate);
  }
  const moves = new Map();
  for (const [key, to] of added) {
    const from = removed.get(key);
    if (!from || !to) continue;
    // If the old file was recreated or the new one deleted, apply the move
    // only to Staged. The net comparison must still describe the real disk.
    const combined = !from.disk && !!to.disk;
    moves.set(to.p, { from: from.p, combined });
    moves.set(from.p, { to: to.p, combined });
  }
  return moves;
}

function movedFile(p, move) {
  if (!move?.from) return null;
  return {
    p,
    from: move.from,
    ...fileKind(p),
    status: 'renamed',
    patch: '',
    plus: 0,
    minus: 0,
    reason: 'Only the path changed. Check that imports still point to the new name.',
  };
}

async function reviewRoot(folder) {
  const root = await fs.realpath(folder).catch(() => null);
  // The picker grants a canonical folder. Reject a replacement link even
  // if it appeared between IPC validation and the worker opening the folder.
  if (!root || root !== folder || !projectRootOk(root))
    throw new Error('Choose a project folder that Bento can read.');
  return root;
}

async function prepareDiff(repo, candidates) {
  const ids = candidates.flatMap((c) => [c.base?.oid, c.index?.oid]).filter(Boolean);
  const blobs = await repo.blobs(ids, MAX_FILE);
  const moves = exactMoves(candidates, blobs);
  const budget = { chars: 3_000_000, lines: 60_000, until: Date.now() + 5000 };
  return { blobs, moves, budget };
}

// Both versions come from Git objects. A later edit, even to the same file,
// must never appear in the explanation of a finished commit.
async function readLastCommit(folder, git, head, scan = null) {
  const repo = await commitPair(await reviewRoot(folder), git, head);
  const paths = new Set([...repo.before.keys(), ...repo.after.keys()]);
  if (paths.size > MAX_PATHS) throw new Error(TOO_BIG);
  const candidates = [];
  let excluded = 0,
    limited = 0;
  for (const p of paths) {
    const base = repo.before.get(p);
    const index = repo.after.get(p);
    if (same(base, index)) continue;
    if (!allowed(p, false) || (base && !regular(base)) || (index && !regular(index))) excluded++;
    else if (candidates.length < MAX_FILES) candidates.push({ p, base, index });
    else limited++;
  }
  const { blobs, moves, budget } = await prepareDiff(repo, candidates);
  const changes = [];
  for (const { p, base, index } of candidates) {
    const move = moves.get(p);
    if (move?.to) continue;
    const file = movedFile(p, move) || change(p, base, index, blobs, null, budget);
    if (file) changes.push(file);
  }
  const files = bindTests(changes, (p) => text(blobs.get(repo.after.get(p)?.oid)));
  const impact =
    scan &&
    (await links({
      repo,
      files,
      scope: 'last',
      expected: scan.stamp,
      entries: repo.after,
      allowed: readableSource,
      text,
    }));
  await repo.verify();
  return {
    branch: repo.branch,
    head: repo.head,
    commit: repo.commit,
    files,
    excluded,
    limited,
    stamps: { last: stamp(repo.head, 'last', files) },
    impact,
  };
}

const readableSource = (p, entry) => regular(entry) && allowed(p, true);

// Use the same file and patch limits as the ordinary review. Only paths whose
// on-disk version changed are included. Git supplies the actual earlier lines,
// so an uncommitted draft can never be mistaken for a saved copy of the code.
async function changesSince(point, repo, workingTree, omitted, conflicts) {
  if (point.unreadable) return { issue: 'unreadable' };
  const saved = comparison(point);
  if (!saved.matchesBranch(repo.branch)) return { issue: 'branch' };
  const previous = await repo.reviewedTree(saved.matchesHead);
  if (!previous) return { issue: 'history' };
  const paths = new Set([...previous.tree.keys(), ...workingTree.keys()]);
  if (paths.size > MAX_PATHS) throw new Error(TOO_BIG);
  const candidates = [];
  const revisited = new Set();
  let limited = 0;
  for (const p of paths) {
    if (omitted.has(p) || !allowed(p, false) || conflicts.has(p)) continue;
    const base = previous.tree.get(p);
    const index = workingTree.get(p);
    if ((index && !regular(index)) || (base && !regular(base))) continue;
    const local = saved.local(p, index, repo.head.length === 64);
    if (local === 'same' || (!local && same(base, index))) continue;
    if (candidates.length + conflicts.size >= MAX_FILES) {
      limited++;
      continue;
    }
    if (local) revisited.add(p);
    candidates.push({ p, base, index });
  }
  const { blobs, budget, moves } = await prepareDiff(repo, candidates);
  const files = [...conflicts.values()];
  for (const { p, base, index } of candidates) {
    // A byte-identical committed move is one change. If either name had an
    // uncommitted draft, the commit alone cannot prove it was only a move.
    const pair = moves.get(p);
    const move = pair && !revisited.has(p) && !revisited.has(pair.from || pair.to) ? pair : null;
    if (move?.to) continue;
    const file = movedFile(p, move) || change(p, base, index, blobs, index?.bytes, budget);
    if (file) files.push(file);
    else if (revisited.has(p)) {
      files.push({
        p,
        ...fileKind(p),
        status: 'modified',
        plus: 0,
        minus: 0,
        patch: '',
        reason:
          'This file changed again and now matches the saved commit. Bento did not keep the earlier edits.',
      });
    }
  }
  const contents = (p) => {
    const file = workingTree.get(p);
    return text(file?.st ? file.bytes : blobs.get(file?.oid));
  };
  return {
    files: bindTests(files, contents),
    commits: previous.commits,
    noCommit: saved.matchesHead(''),
    limited,
    earlierEdits: revisited.size,
    unseen: saved.unseen(),
    at: point.at,
  };
}

async function readLocalChanges(folder, git, scan = null, track = null) {
  const root = await reviewRoot(folder);
  const repo = await snapshot(root, git);
  const fresh = new Set(repo.fresh);
  const paths = [...new Set([...repo.index.keys(), ...repo.base.keys(), ...fresh])];
  if (paths.length > MAX_PATHS) throw new Error(TOO_BIG);
  const candidates = [];
  const onDisk = diskVersions(root, repo.fileMode, repo.indexAt);
  // Omitted or replaced files have no reliable on-disk counterpart. Never
  // fall back to their old index imports in a working-copy review.
  const workingTree =
    track?.saved || (scan && scan.scope !== 'staged') ? new Map(repo.index) : null;
  const edits = new Map();
  const omitted = new Set();
  const conflicts = new Map();
  let excluded = 0,
    limited = 0;
  for (let i = 0; i < paths.length; i += 48) {
    const batch = await Promise.all(
      paths.slice(i, i + 48).map(async (p) => {
        const base = repo.base.get(p);
        const entry = repo.index.get(p);
        const index = entry?.intent ? null : entry;
        if (
          !allowed(p, !base && !index) ||
          (base && !regular(base)) ||
          (index && !regular(index))
        ) {
          omitted.add(p);
          if (!same(base, index) || (!base && !index)) excluded++;
          return null;
        }
        if (index?.conflict) return { p, conflict: true };
        // A staged deletion can have an ignored replacement. Respect Git's ignore list.
        const disk = entry || fresh.has(p) ? await onDisk(p, index) : null;
        if (disk?.skip && disk !== index) {
          workingTree?.delete(p);
          omitted.add(p);
          excluded++;
          return null;
        }
        if (same(base, index) && same(index, disk)) return null;
        return { p, base, index, disk, intent: entry?.intent };
      }),
    );
    for (const item of batch)
      if (item) {
        if (candidates.length < MAX_FILES) candidates.push(item);
        else {
          workingTree?.delete(item.p);
          omitted.add(item.p);
          limited++;
        }
      }
  }
  const { blobs, moves, budget } = await prepareDiff(repo, candidates);
  const current = new Map();
  const all = [],
    staged = [],
    unstaged = [];
  // Imported files are read only on request. Keep the exact bytes we already
  // compared on disk, falling back to the index for unchanged files.
  let remaining = 16 << 20;
  for (const { p, base, index, disk, conflict, intent } of candidates) {
    if (conflict) {
      const item = {
        p,
        ...fileKind(p),
        status: 'conflict',
        plus: 0,
        minus: 0,
        patch: '',
        reason: 'Resolve this merge conflict in your editor, then refresh.',
      };
      conflicts.set(p, item);
      all.push(item);
      unstaged.push(item);
      continue;
    }
    const size = Number(disk?.st?.size);
    const bytes = size <= Math.min(remaining, MAX_FILE) ? await diskBytes(root, p, disk.st) : null;
    if (bytes) remaining -= bytes.length;
    const onDisk = disk?.st ? { mode: disk.mode, st: true, bytes } : disk;
    if (workingTree) {
      if (!disk) workingTree.delete(p);
      else workingTree.set(p, onDisk);
    }
    if (track) edits.set(p, onDisk);
    const move = moves.get(p);
    const moved = movedFile(p, move);
    const working = change(p, index, disk, blobs, bytes, budget);
    const ready = move?.to ? null : moved || change(p, base, index, blobs, bytes, budget);
    let combined;
    if (move?.combined) {
      if (moved) combined = working ? { ...working, from: move.from, status: 'renamed' } : moved;
    } else if (same(base, index)) combined = working;
    else if (same(index, disk) && !move) combined = ready;
    else combined = change(p, base, disk, blobs, bytes, budget);
    if (combined || working) current.set(p, disk?.st ? bytes : blobs.get(disk?.oid));
    if (combined)
      all.push(!index && !base && !intent ? { ...combined, status: 'untracked' } : combined);
    if (ready) staged.push(ready);
    if (working) unstaged.push(!index && !intent ? { ...working, status: 'untracked' } : working);
  }
  // Resolve only within each version's existing bytes. In particular, a
  // later working-tree import must never influence a staged comparison.
  const onDiskNow = (p) => text(current.get(p));
  const scopes = {
    all: bindTests(all, onDiskNow),
    staged: bindTests(staged, (p) => text(blobs.get(repo.index.get(p)?.oid))),
    unstaged: bindTests(unstaged, onDiskNow),
  };
  const point = track && pointFor(repo, edits, limited || conflicts.size);
  let sinceInfo;
  if (track?.saved) {
    const { files, ...info } = await changesSince(
      track.saved,
      repo,
      workingTree,
      omitted,
      conflicts,
    ).catch(() => ({ issue: 'unavailable', files: null }));
    sinceInfo = info;
    if (files) scopes.since = files;
  }
  if (scan && !scopes[scan.scope]) throw new Error(MOVED);
  const impact =
    scan &&
    (await links({
      repo,
      files: scopes[scan.scope],
      scope: scan.scope,
      expected: scan.stamp,
      entries: workingTree || repo.index,
      allowed: readableSource,
      text,
    }));
  await repo.verify();
  return {
    stamps: Object.fromEntries(
      Object.entries(scopes).map(([key, files]) => [key, stamp(repo.head, key, files)]),
    ),
    impact,
    branch: repo.branch,
    head: repo.head,
    commit: repo.commit,
    ...scopes,
    ...(track ? { point, sinceInfo } : {}),
    excluded,
    limited,
  };
}
async function readReviewLinks(folder, git, scan, track = null) {
  const data =
    scan.scope === 'last'
      ? await readLastCommit(folder, git, undefined, scan)
      : await readLocalChanges(folder, git, scan, track);
  return data.impact;
}
module.exports = { readLocalChanges, readLastCommit, readReviewLinks };
