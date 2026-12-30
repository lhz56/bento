// The files of a project at one moment, kept in Bento's own small Git store (never in the project's .git): only what
// changed is stored, and nothing in the project is touched. The project's own Git settings, filters and hooks never
// run. Files its .gitignore leaves out are left out here, and so are secrets, whatever it says.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { folderOf } from './store.mjs';

const NEVER = `# what Bento never remembers
.env
.env.*
!.env.example
!.env.sample
*.pem
*.key
*.p12
*.pfx
*.keystore
id_rsa*
id_ed25519*
credentials*.json
service-account*.json
.netrc
.npmrc
.aws/
.ssh/
node_modules/
bower_components/
.venv/
venv/
__pycache__/
.next/
.nuxt/
.svelte-kit/
.turbo/
.cache/
.parcel-cache/
.gradle/
.idea/
Pods/
DerivedData/
target/debug/
target/release/
coverage/
*.png
*.jpg
*.jpeg
*.gif
*.webp
*.avif
*.ico
*.icns
*.mp4
*.mov
*.webm
*.mp3
*.wav
*.m4a
*.ogg
*.pdf
*.zip
*.gz
*.tgz
*.7z
*.dmg
*.exe
*.dll
*.dylib
*.so
*.o
*.a
*.class
*.jar
*.wasm
*.woff
*.woff2
*.ttf
*.otf
*.psd
*.sketch
*.fig
*.blend
*.glb
*.sqlite
*.sqlite3
*.db
*.parquet
*.safetensors
*.onnx
*.gguf
*.pt
*.bin
`;
// (Git knows this name on every system; Node's own for Windows, \\\\.\\nul, it can't open)
export const NUL = '/dev/null';
const gitDir = (id) => path.join(folderOf(id), 'git');
const env = () => ({
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  USERPROFILE: process.env.USERPROFILE,
  SystemRoot: process.env.SystemRoot,
  TMPDIR: process.env.TMPDIR,
  TEMP: process.env.TEMP,
  LC_ALL: 'C',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: NUL,
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'bento',
  GIT_AUTHOR_EMAIL: 'bento@localhost',
  GIT_COMMITTER_NAME: 'bento',
  GIT_COMMITTER_EMAIL: 'bento@localhost',
});
const base = (id, root) => [
  `--git-dir=${gitDir(id)}`,
  ...(root ? [`--work-tree=${root}`] : []),
  '-c',
  `core.hooksPath=${NUL}`,
  '-c',
  'core.autocrlf=false',
  '-c',
  'core.safecrlf=false',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.quotepath=false',
  '-c',
  'gc.auto=0',
  '-c',
  'advice.addEmbeddedRepo=false',
  '-c',
  'core.bigFileThreshold=1m',
];
const git = (id, root, args, { ms = 60_000, input } = {}) =>
  new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      [...base(id, root), ...args],
      {
        // (never wherever Bento was started: that folder may be gone by now)
        cwd: root || folderOf(id),
        env: env(),
        timeout: ms,
        maxBuffer: 96 << 20,
        windowsHide: true,
      },
      (e, out, err) =>
        e
          ? reject(
              Object.assign(new Error(String(err || e.message).split('\n')[0]), {
                killed: e.killed,
              }),
            )
          : resolve(out),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input || '');
  });

export const hasGit = () => {
  try {
    // (a Mac without Apple's tools has a git that only asks to install them: never let that window open)
    if (
      process.platform === 'darwin' &&
      execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8', timeout: 4000 }).trim() ===
        '/usr/bin/git'
    )
      execFileSync('/usr/bin/xcode-select', ['-p'], { stdio: 'ignore', timeout: 4000 });
    execFileSync('git', ['--version'], { stdio: 'ignore', timeout: 4000 });
    return true;
  } catch {
    return false;
  }
};
const made = (id) => fs.existsSync(path.join(gitDir(id), 'HEAD'));
/** has the first look at a project finished, or is it still going on? */
export const started = (id) => fs.existsSync(path.join(gitDir(id), 'index'));
export const looking = (id) => fs.existsSync(path.join(folderOf(id), 'busy'));

async function start(id, root) {
  if (!made(id)) {
    fs.mkdirSync(gitDir(id), { recursive: true, mode: 0o700 });
    await git(id, null, ['init', '-q', '--bare']);
  }
  // (your own list of what to leave out, which Git keeps beside the project's history)
  let own = '';
  try {
    own = fs.readFileSync(path.join(root, '.git', 'info', 'exclude'), 'utf8');
  } catch {}
  fs.mkdirSync(path.join(gitDir(id), 'info'), { recursive: true });
  fs.writeFileSync(path.join(gitDir(id), 'info', 'exclude'), `${own}\n${NEVER}`);
}

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** one at a time in a project, across every session and window @template T @param {() => Promise<T>} fn @returns {Promise<T>} */
async function alone(id, fn) {
  const lock = path.join(folderOf(id), 'busy');
  fs.mkdirSync(folderOf(id), { recursive: true, mode: 0o700 });
  for (let i = 0; ; i++) {
    try {
      fs.closeSync(fs.openSync(lock, 'wx'));
      break;
    } catch (e) {
      if (/** @type {any} */ (e).code !== 'EEXIST') throw e;
      try {
        // (left by one that was stopped halfway)
        if (Date.now() - fs.statSync(lock).mtimeMs > 90_000) {
          fs.rmSync(lock, { force: true });
          fs.rmSync(path.join(gitDir(id), 'index.lock'), { force: true });
        }
      } catch {}
      if (i > 600) throw new Error('Bento is busy with this project. Try again in a moment.');
      await nap(40);
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}
/** the project as it is now, as one id @returns {Promise<string>} */
export const snapshot = (id, root, { ms = 60_000 } = {}) =>
  alone(id, async () => {
    await start(id, root);
    fs.rmSync(path.join(gitDir(id), 'index.lock'), { force: true });
    await git(id, root, ['add', '-A', '--ignore-errors', '.'], { ms }).catch((e) => {
      if (e.killed || /index\.lock/.test(e.message)) throw e;
    });
    return (await git(id, root, ['write-tree'])).trim();
  });
// (a commit holds the files, so tidying up never takes them)
export const keep = async (id, name, tree) => {
  const c = (await git(id, null, ['commit-tree', tree, '-m', name])).trim();
  await git(id, null, ['update-ref', `refs/bento/${name}`, c]);
};
export async function tidy(id, names) {
  const live = new Set(names);
  const refs = (await git(id, null, ['for-each-ref', '--format=%(refname)', 'refs/bento']))
    .split('\n')
    .filter(Boolean);
  for (const r of refs)
    if (!live.has(r.replace('refs/bento/', ''))) await git(id, null, ['update-ref', '-d', r]);
  await git(id, null, ['gc', '-q', '--prune=1.day.ago'], { ms: 120_000 }).catch(() => {});
}

/** one file as it was @returns {Promise<string | null>} */
export const fileAt = (id, tree, p) => git(id, null, ['show', `${tree}:${p}`]).catch(() => null);
/** several at once: [tree, path][] → texts, in order */
export async function filesAt(id, list) {
  if (!list.length) return [];
  const out = await new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      [...base(id), 'cat-file', '--batch'],
      {
        cwd: folderOf(id),
        env: env(),
        timeout: 30_000,
        maxBuffer: 96 << 20,
        encoding: 'buffer',
        windowsHide: true,
      },
      (e, o) => (e ? reject(e) : resolve(o)),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(list.map(([t, p]) => `${t}:${p}\n`).join(''));
  });
  const texts = [];
  let at = 0;
  for (let i = 0; i < list.length; i++) {
    const nl = out.indexOf(10, at);
    const head = out.toString('utf8', at, nl);
    const size = / blob (\d+)$/.exec(head)?.[1];
    at = nl + 1;
    if (size == null) texts.push(null);
    else {
      const b = out.subarray(at, at + Number(size));
      texts.push(b.includes(0) ? null : b.toString('utf8'));
      at += Number(size) + 1;
    }
  }
  return texts;
}
export const listAt = async (id, tree) =>
  (await git(id, null, ['ls-tree', '-r', '-z', '--name-only', tree])).split('\0').filter(Boolean);

/**
 * What changed between two moments.
 * @returns {Promise<{ p: string, from?: string, status: 'added' | 'gone' | 'moved' | 'edited', binary: boolean,
 *   hunks: { oldAt: number, newAt: number, rows: { t: ' ' | '+' | '-', s: string, a?: number, b?: number }[] }[], plus: number, minus: number }[]>}
 */
export async function diff(id, a, b) {
  if (a === b) return [];
  return parseDiff(
    await git(id, null, [
      'diff-tree',
      '-r',
      '-p',
      '-M',
      '-U3',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--full-index',
      a,
      b,
    ]),
  );
}
/** Git's own diff, as files and lines @param {string} out */
export function parseDiff(out) {
  const files = [];
  let f = null;
  let h = null;
  let oldLine = 0;
  let newLine = 0;
  for (const line of out.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const m = /^diff --git "?a\/(.*?)"? "?b\/(.*?)"?$/.exec(line);
      f = { p: m ? m[2] : '', status: 'edited', binary: false, hunks: [], plus: 0, minus: 0 };
      h = null;
      files.push(f);
    } else if (!f) continue;
    else if (!h && line.startsWith('new file')) f.status = 'added';
    else if (!h && line.startsWith('deleted file')) f.status = 'gone';
    else if (!h && line.startsWith('rename from ')) {
      f.status = 'moved';
      f.from = line.slice(12);
    } else if (!h && line.startsWith('rename to ')) f.p = line.slice(10);
    else if (!h && line.startsWith('Binary files')) f.binary = true;
    else if (!h && line.startsWith('+++ b/')) f.p = line.slice(6).replace(/\t$/, '');
    else if (!h && line.startsWith('--- a/') && f.status === 'gone')
      f.p = line.slice(6).replace(/\t$/, '');
    else if (line.startsWith('@@ ')) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      oldLine = +m[1];
      newLine = +m[2];
      h = { oldAt: oldLine, newAt: newLine, rows: [] };
      f.hunks.push(h);
    } else if (h && (line[0] === '+' || line[0] === '-' || line[0] === ' ')) {
      const t = line[0];
      const s = line.slice(1);
      if (t === '+') {
        h.rows.push({ t, s, b: newLine++ });
        f.plus++;
      } else if (t === '-') {
        h.rows.push({ t, s, a: oldLine++ });
        f.minus++;
      } else h.rows.push({ t, s, a: oldLine++, b: newLine++ });
    }
  }
  return files;
}
