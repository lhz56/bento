// Optional review starting points. Only the host sees the fingerprints. A
// folder choice is still required on every launch. Nothing goes into Git.
const { createHash, createHmac, randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const hex = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const tag = (salt, kind, value) =>
  createHmac('sha256', Buffer.from(salt, 'hex'))
    .update(kind + '\0' + value)
    .digest('hex');

// A changed file might have been committed since the last visit. Identify
// the same bytes in either place, without retaining a blob or its Git ID.
function version(file, sha256) {
  if (!file) return 'absent';
  let id = file.oid;
  if (!id) {
    if (!file.bytes) return null;
    id = createHash(sha256 ? 'sha256' : 'sha1')
      .update('blob ' + file.bytes.length + '\0')
      .update(file.bytes)
      .digest('hex');
  }
  return file.mode + ':' + id;
}

function pointFor(repo, edits, partial) {
  if (partial) return null;
  const salt = randomBytes(32).toString('hex');
  const files = [];
  for (const [name, file] of edits) {
    const id = version(file, repo.head.length === 64);
    if (!id || files.length >= 350) return null;
    // Ignore metadata-only touches and edits that cancel one another out.
    if (id !== version(repo.base.get(name), false))
      files.push([tag(salt, 'path', name), tag(salt, 'file', id)]);
  }
  return {
    salt,
    at: Date.now(),
    branch: tag(salt, 'branch', repo.branch),
    head: tag(salt, 'commit', repo.head),
    files,
  };
}

function comparison(point) {
  const { salt } = point;
  const earlier = new Map(point.files);
  const absent = tag(salt, 'file', 'absent');
  return {
    matchesBranch: (branch) => point.branch === tag(salt, 'branch', branch),
    matchesHead: (head) => point.head === tag(salt, 'commit', head),
    // The earlier edit itself is not on disk. When it differs, show the
    // patch against the saved commit and label that basis in the UI.
    local(name, file, sha256) {
      if (!earlier.size) return null;
      const key = tag(salt, 'path', name);
      const old = earlier.get(key);
      if (!old) return null;
      earlier.delete(key);
      const id = version(file, sha256);
      if (!id) return 'unreadable';
      return tag(salt, 'file', id) === old ? 'same' : 'different';
    },
    unseen: () => [...earlier.values()].filter((v) => v !== absent).length,
  };
}

function valid(p) {
  return (
    p &&
    Number.isSafeInteger(p.at) &&
    p.at > 0 &&
    Number.isFinite(new Date(p.at).getTime()) &&
    hex(p.salt) &&
    hex(p.head) &&
    hex(p.branch) &&
    Array.isArray(p.files) &&
    p.files.length <= 350 &&
    p.files.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(hex))
  );
}

// One bounded file per chosen folder, written atomically. The opaque token
// refers to a specific read, never a revision or path provided by a renderer.
function reviewPoints(profile) {
  const latest = new Map();
  const dir = path.join(profile, 'review-points');
  const fileFor = (root) =>
    path.join(
      dir,
      createHash('sha256')
        .update('bento:review\0' + root)
        .digest('hex') + '.json',
    );
  async function directory(create = false) {
    if (create) await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const st = await fs.lstat(dir).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!st) return false;
    if (!st.isDirectory()) throw new Error('Review point folder is unavailable.');
    return true;
  }
  // Can forget a moved or deleted project without storing its path or opening it.
  async function list() {
    if (!(await directory())) return [];
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.filter((f) => f.isFile() && /^[a-f0-9]{64}\.json$/.test(f.name));
  }
  async function read(root) {
    const file = fileFor(root);
    try {
      if (!(await directory())) return null;
      const st = await fs.lstat(file);
      if (st.isFile() && st.size <= 50000) {
        const point = JSON.parse(await fs.readFile(file, 'utf8'));
        if (valid(point)) return point;
      }
    } catch (error) {
      if (error.code === 'ENOENT') return null;
    }
    return { unreadable: true };
  }
  return {
    read,
    count: async () => (await list()).length,
    async clear() {
      for (const entry of await list()) await fs.rm(path.join(dir, entry.name), { force: true });
    },
    offer(root, data) {
      const { point, ...review } = data;
      const token = randomUUID();
      latest.set(root, { token, point });
      return { ...review, reviewPoint: { token, canSave: !!point } };
    },
    async change(root, token, action) {
      const entry = latest.get(root);
      if (!entry || entry.token !== token || !['save', 'forget'].includes(action))
        throw new Error('This review is out of date. Refresh and try again.');
      const file = fileFor(root);
      if (action === 'forget') {
        if (await directory()) await fs.rm(file, { force: true });
        return null;
      }
      if (!valid(entry.point)) throw new Error('Refresh with a complete review before saving.');
      const temp = file + '.' + randomUUID();
      await directory(true);
      try {
        await fs.writeFile(temp, JSON.stringify(entry.point), { mode: 0o600, flag: 'wx' });
        await fs.rename(temp, file);
      } finally {
        await fs.rm(temp, { force: true }).catch(() => {});
      }
      return entry.point.at;
    },
  };
}

module.exports = { reviewPoints, comparison, pointFor };
