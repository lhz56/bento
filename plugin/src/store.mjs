// Where Bento keeps what it remembers: one folder in your home, on this computer only.
//   ~/.bento/projects/<id>/project.json   the folder it's about
//   ~/.bento/projects/<id>/git            its own small history of the files (never the project's own .git)
//   ~/.bento/projects/<id>/turns/<n>.json one request to your agent: what you asked, what changed
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const HOME = process.env.BENTO_HOME || path.join(os.homedir(), '.bento');
const PROJECTS = path.join(HOME, 'projects');
/** a place that stays: what runs on for hours never stands in a folder of yours, which may be deleted under it */
export const settle = () => {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  try {
    process.chdir(HOME);
  } catch {}
  return HOME;
};

export const readJson = (file, or = null) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return or;
  }
};
/** written beside, then put in place: a reader never sees half a file */
export const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(tmp, file);
};

/** how you like to read a change: 'plain' words or 'code'. Empty until you've chosen, the first time Bento opens. */
const PREFS = path.join(HOME, 'prefs.json');
export const reading = () => {
  const r = readJson(PREFS)?.read;
  return r === 'plain' || r === 'code' ? r : '';
};
export const readAs = (read) =>
  writeJson(PREFS, { ...readJson(PREFS, {}), read: read === 'code' ? 'code' : 'plain' });

/** the project a folder is in: the closest one above it with a .git, a manifest, or itself. Never your whole home. */
export function rootOf(cwd) {
  let dir;
  try {
    dir = fs.realpathSync(cwd);
  } catch {
    return null;
  }
  const home = fs.realpathSync(os.homedir());
  const bad = (d) =>
    d === home ||
    d === path.dirname(home) ||
    d === path.parse(d).root ||
    d === os.tmpdir() ||
    d === '/tmp' ||
    d === '/private/tmp' ||
    (d.startsWith(`${home}${path.sep}.`) && !/worktrees?[\\/]/.test(d)) ||
    [
      'Desktop',
      'Documents',
      'Downloads',
      'Library',
      'Movies',
      'Music',
      'Pictures',
      'Projects',
      'Developer',
      'code',
      'dev',
      'src',
    ].some((n) => d === path.join(home, n));
  let at = dir;
  for (;;) {
    if (bad(at)) break;
    if (fs.existsSync(path.join(at, '.git'))) return at;
    const up = path.dirname(at);
    if (up === at) break;
    at = up;
  }
  at = dir;
  for (;;) {
    if (bad(at)) break;
    if (
      [
        'package.json',
        'pyproject.toml',
        'Cargo.toml',
        'go.mod',
        'requirements.txt',
        'index.html',
        'Gemfile',
        'composer.json',
        'pom.xml',
      ].some((f) => fs.existsSync(path.join(at, f)))
    )
      return at;
    const up = path.dirname(at);
    if (up === at) break;
    at = up;
  }
  return bad(dir) ? null : dir;
}

export const idOf = (root) =>
  `${
    path
      .basename(root)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'project'
  }-${crypto.createHash('sha256').update(root).digest('hex').slice(0, 8)}`;
export const folderOf = (id) => {
  if (!/^[a-z0-9-]{6,60}$/.test(id)) throw new Error('No such project.');
  return path.join(PROJECTS, id);
};

/** what to call it: a second copy of a project (a Git worktree) goes by the project's name, and says which copy it is */
export function nameOf(root) {
  const own = path.basename(root);
  try {
    const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/.exec(
      fs.readFileSync(path.join(root, '.git'), 'utf8'),
    );
    const main = m && path.basename(m[1]);
    if (main && main !== own) return { name: main, copy: own };
  } catch {}
  return { name: own };
}
/** remembers a project, or says when it was last used */
export function touch(root, more = {}) {
  const id = idOf(root);
  const file = path.join(folderOf(id), 'project.json');
  const was = readJson(file, { id, root, since: Date.now() });
  const now = { ...was, ...nameOf(root), ...more, at: Date.now() };
  writeJson(file, now);
  return now;
}
export const project = (id) => readJson(path.join(folderOf(id), 'project.json'));
export function projects() {
  let ids = [];
  try {
    ids = fs.readdirSync(PROJECTS);
  } catch {}
  return ids
    .map((id) => {
      try {
        return project(id);
      } catch {
        return null;
      }
    })
    .filter((p) => p?.root && fs.existsSync(p.root))
    .sort((a, b) => b.at - a.at);
}
export function forget(id) {
  fs.rmSync(folderOf(id), { recursive: true, force: true });
}

const turnsDir = (id) => path.join(folderOf(id), 'turns');
export const turnIds = (id) => {
  try {
    return fs
      .readdirSync(turnsDir(id))
      .map((f) => /^(\d+)\.json$/.exec(f)?.[1])
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
};
export const turn = (id, n) => readJson(path.join(turnsDir(id), `${Number(n)}.json`));
export const saveTurn = (id, t) => writeJson(path.join(turnsDir(id), `${t.n}.json`), t);
export const nextTurn = (id) => (turnIds(id).at(-1) || 0) + 1;
export const KEEP = 60;
export function prune(id) {
  const ids = turnIds(id);
  for (const n of ids.slice(0, -KEEP))
    fs.rmSync(path.join(turnsDir(id), `${n}.json`), { force: true });
  return ids.length > KEEP;
}

/** what a session is in the middle of: the files as they were when you asked, and what you asked */
const openFile = (id, session) =>
  path.join(
    folderOf(id),
    'open',
    `${
      String(session || 'x')
        .replace(/[^\w-]/g, '')
        .slice(0, 60) || 'x'
    }.json`,
  );
export const openTurn = (id, session, data) => writeJson(openFile(id, session), data);
export const takeOpen = (id, session) => {
  const f = openFile(id, session);
  // (moved aside first: when the plugin and the app both come for it, only one of them gets it)
  const mine = `${f}.${process.pid}.taken`;
  try {
    fs.renameSync(f, mine);
  } catch {
    return null;
  }
  const d = readJson(mine);
  fs.rmSync(mine, { force: true });
  return d;
};
/** what a session has just finished, whoever wrote it down */
export const justDone = (id, session) =>
  turnIds(id)
    .slice(-4)
    .reverse()
    .map((n) => turn(id, n))
    .find((t) => t?.kind === 'turn' && t.session === session && Date.now() - t.at < 20_000) || null;
/** what you asked, when it's only known a moment after the work began */
export function ask(id, session, prompt) {
  const o = peekOpen(id, session);
  if (o && !o.prompt)
    openTurn(id, session, { ...o, prompt: String(prompt).replace(/\s+/g, ' ').slice(0, 600) });
}
/** was anyone else at work here at the same time? Then what changed can't be put down to one of them */
export function shared(id, session, since) {
  const dir = path.join(folderOf(id), 'open');
  const me = path.basename(openFile(id, session));
  try {
    if (
      fs
        .readdirSync(dir)
        .some(
          (f) =>
            f !== me &&
            !/^(mcp|cli)\.json$/.test(f) &&
            ((d) => d?.tree && Date.now() - (d.seen || d.at) < 30 * 60_000)(
              readJson(path.join(dir, f)),
            ),
        )
    )
      return true;
  } catch {}
  return turnIds(id)
    .slice(-6)
    .some((n) =>
      ((t) =>
        n > 0 &&
        t &&
        t.kind === 'turn' &&
        t.session &&
        t.session !== session &&
        !/^(mcp|cli)$/.test(t.session) &&
        t.at > since)(turn(id, n)),
    );
}
export const dropTurn = (id, n) =>
  fs.rmSync(path.join(turnsDir(id), `${Number(n)}.json`), { force: true });
/** the request being worked on right now in a project, whoever's session it is */
export function newestOpen(id) {
  const dir = path.join(folderOf(id), 'open');
  try {
    return (
      fs
        .readdirSync(dir)
        .filter((f) => !/^(mcp|cli)\.json$/.test(f))
        .map((f) => readJson(path.join(dir, f)))
        .filter((d) => d?.tree && Date.now() - d.at < 12 * 3600_000)
        .sort((a, b) => b.at - a.at)[0] || null
    );
  } catch {
    return null;
  }
}
export const peekOpen = (id, session) => readJson(openFile(id, session));
