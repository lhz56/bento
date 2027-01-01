// Putting it together: the project as it is, and what one request changed.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import * as snap from './snap.mjs';
import * as mem from './memory.mjs';
import { headline, tell } from './story.mjs';
import { hide, holdsSecret, kindOf } from './change.mjs';
import * as coreNs from '../../electron/atlas-core.cjs';
import { guidedTour, defLine } from '../../src/atlas/structure.js';
import {
  detectStack,
  displayName,
  guessRole,
  langColor,
  mainLanguage,
  setDupes,
} from '../../src/atlas/analyze.js';

import { means } from './means.mjs';
import { journey, whereIn } from './journey.mjs';
import { ICONS } from '../../src/atlas/icons.js';

const core = /** @type {any} */ (coreNs).default?.analyzeFiles
  ? /** @type {any} */ (coreNs).default
  : coreNs;
const MAX = 400_000;

/** every file Bento would remember, by the project's own rules */
async function list(id, root) {
  const tree = await snap.snapshot(id, root);
  return {
    tree,
    all: (await snap.listAt(id, tree)).filter((p) => !p.split('/').some(core.skipName)),
  };
}
const readAt = (root) => (p) => {
  try {
    const f = path.join(root, p);
    const real = fs.realpathSync(f);
    // (only what's inside the project, wherever a path or a link points)
    if (!real.startsWith(fs.realpathSync(root) + path.sep)) return null;
    const st = fs.statSync(real);
    return st.isFile() && st.size <= MAX ? fs.readFileSync(real, 'utf8') : null;
  } catch {
    return null;
  }
};

/** the project, read: what's in it and how it hangs together. Kept until a file changes. */
const READ = new Map();
export async function read(id, root, at) {
  const { tree, all } = at || (await list(id, root));
  const have = READ.get(id);
  if (have?.tree === tree) return have;
  const saved = store.readJson(path.join(store.folderOf(id), 'read.json'));
  let facts = saved?.tree === tree && saved.v === core.ANALYSIS_VERSION ? saved.facts : null;
  if (!facts) {
    const get = readAt(root);
    facts = core.analyzeFiles({
      all,
      read: get,
      size: (p) => {
        try {
          return fs.statSync(path.join(root, p)).size;
        } catch {
          return 0;
        }
      },
      root,
      name: path.basename(root),
    });
    delete facts.heads;
    store.writeJson(path.join(store.folderOf(id), 'read.json'), {
      tree,
      v: core.ANALYSIS_VERSION,
      facts,
    });
  }
  const out = { tree, facts, all };
  READ.set(id, out);
  while (READ.size > 4) READ.delete(READ.keys().next().value);
  return out;
}

/** a project Bento hasn't seen: how it stands, and its last commit, so there's something to look at */
export async function meet(root) {
  const p = store.touch(root);
  await list(p.id, root);
  if (!store.turnIds(p.id).length) await sinceCommit({ cwd: root });
  return p;
}

/** you asked for something: the files as they are now, and your words */
export async function begin({ cwd, session, prompt = '', agent = 'claude' }) {
  const root = store.rootOf(cwd);
  if (!root) return null;
  const p = store.touch(root);
  const since = Date.now();
  const tree = await snap.snapshot(p.id, root);
  // (told late, by the plugin or the app, of something the other has already seen through)
  if (store.justDone(p.id, session)?.at >= since) return p;
  const was = store.peekOpen(p.id, session);
  const said = clean(prompt);
  // A second message while the first is still being worked on, or after you stopped it halfway, is part of the same
  // work: it's still compared with how things were before the first, so nothing done in between is lost.
  if (was?.tree && was.tree !== tree && Date.now() - (was.seen || was.at) < 3 * 3600_000) {
    // (the plugin and the app may both tell of the same request)
    const asked =
      !said || was.prompt?.endsWith(said)
        ? was.prompt
        : [was.prompt, said].filter(Boolean).join(' … ').slice(0, 600);
    store.openTurn(p.id, session, { ...was, seen: Date.now(), prompt: asked });
    return p;
  }
  store.openTurn(p.id, session, {
    at: Date.now(),
    tree,
    prompt: said || (was?.tree === tree ? was.prompt : ''),
    root,
    agent,
  });
  await snap.keep(p.id, openRef(session), tree);
  return p;
}
const openRef = (session) =>
  `open-${String(session || 'x')
    .replace(/[^\w-]/g, '')
    .slice(0, 40)}`;
const clean = (s) => {
  const t = String(s || '')
    .replace(
      /<(system-reminder|command-\w+|local-command-\w+|pasted_content)[^>]*>[\s\S]*?<\/\1[^>]*>/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
  return holdsSecret(t) ? hide(t) : t;
};

/** it finished: what changed since you asked @returns {Promise<null | { project: any, turn: any }>} */
export async function finish({ cwd, session, words = '' }) {
  const root = store.rootOf(cwd);
  if (!root) return null;
  const id = store.idOf(root);
  const open = store.takeOpen(id, session);
  if (!open?.tree) return null;
  const at = await list(id, root);
  if (at.tree === open.tree) return null;
  const n = store.nextTurn(id);
  const both = store.shared(id, session, open.at);
  // (when two agents were at work here at once, neither can be said to have left the other's changes out)
  const t = await compare({
    id,
    root,
    a: open.tree,
    at,
    words: both ? '' : words,
    prompt: open.prompt,
    n,
    started: open.at,
  });
  if (!t) return null;
  Object.assign(t, { session, agent: open.agent || 'claude', shared: both });
  if (both) t.words = hide(String(words || '').slice(0, 4000));
  if (store.turn(id, 0)?.kind === 'now') store.dropTurn(id, 0);
  store.saveTurn(id, t);
  mem.remember(id, t);
  await snap.keep(id, `a${n}`, open.tree);
  await snap.keep(id, `b${n}`, at.tree);
  const p = store.touch(root, { turns: n });
  if (store.prune(id) || n % 20 === 0)
    await snap.tidy(
      id,
      store.turnIds(id).flatMap((k) => [`a${k}`, `b${k}`]),
    );
  return { project: p, turn: t };
}

export async function compare({
  id,
  root,
  a,
  at,
  b = at.tree,
  words,
  prompt,
  n,
  started,
  kind = 'turn',
  told = kind === 'commit' ? 'commit' : 'turn',
}) {
  const files = (await snap.diff(id, a, b)).filter(
    (f) => !f.p.split('/').some(core.skipName) || /^\.(github|env\.example)/.test(f.p),
  );
  if (!files.length) return null;
  const { facts } = await read(id, root, at);
  const some = files.filter((f) => !f.binary && kindOf(f.p) !== 'made').slice(0, 400);
  const texts = await snap.filesAt(
    id,
    some.flatMap((f) => [
      [a, f.from || f.p],
      [b, f.p],
    ]),
  );
  const was = new Map(some.map((f, i) => [f.from || f.p, texts[i * 2]]));
  const now = new Map(some.map((f, i) => [f.p, texts[i * 2 + 1]]));
  const get = readAt(root);
  const story = tell({
    files,
    facts,
    read: (p) => now.get(p) ?? get(p),
    was: (p) => was.get(p) ?? null,
    now: (p) => now.get(p) ?? null,
    words,
  });
  // (held against your own rules: what breaks one comes before everything else)
  mem.judge(id, story, {
    files,
    was: (p) => was.get(p) ?? null,
    now: (p) => now.get(p) ?? null,
    read: (p) => now.get(p) ?? get(p),
    all: facts.files.filter((f) => f.lang).map((f) => f.p),
    settle: kind === 'turn' && n > 0,
  });
  for (const c of story.cards) {
    const say = means(c);
    if (say) c.means = say;
  }
  store.writeJson(path.join(store.folderOf(id), 'mark.json'), skyline(facts.files));
  return {
    n,
    kind,
    at: Date.now(),
    took: started ? Date.now() - started : 0,
    prompt: prompt || '',
    words: hide(String(words || '').slice(0, 4000)),
    a,
    b,
    told,
    headline: headline(story, told),
    sky: row(facts.files, files),
    ...story,
  };
}

/** the work in hand, while it's still going on: since you last asked, or the request that just finished */
export async function sofar({ root, words = '' }) {
  const id = store.idOf(root);
  const at = await list(id, root);
  const open = store.newestOpen(id);
  if (open && open.tree !== at.tree) {
    const had = store.turn(id, 0);
    if (!words && had?.kind === 'now' && had.a === open.tree && had.b === at.tree)
      return { project: store.project(id), turn: had, same: true };
    const t = await compare({
      id,
      root,
      a: open.tree,
      at,
      words,
      prompt: open.prompt,
      n: 0,
      started: open.at,
      kind: 'now',
    });
    if (t) {
      store.saveTurn(id, t);
      await snap.keep(id, 'a0', t.a);
      await snap.keep(id, 'b0', t.b);
      return { project: store.touch(root), turn: t };
    }
  }
  const last = store
    .turnIds(id)
    .filter((n) => n > 0)
    .reverse()
    .map((n) => store.turn(id, n))
    .find((t) => t && t.kind !== 'branch');
  if (last?.b !== at.tree) return null;
  if (!words) return { project: store.touch(root), turn: last };
  const t = await compare({
    id,
    root,
    a: last.a,
    at,
    words,
    prompt: last.prompt,
    n: last.n,
    kind: last.kind,
  });
  if (t) store.saveTurn(id, { ...t, at: last.at, took: last.took });
  return t && { project: store.touch(root), turn: t };
}

/** a command in the project's own Git, read only @returns {(args: string[]) => Promise<string | null>} */
const gitIn = (root) => (args) =>
  new Promise((r) =>
    execFile(
      'git',
      ['-C', root, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args],
      { maxBuffer: 256 << 20, timeout: 30_000, encoding: 'utf8', windowsHide: true },
      (e, o) => r(e ? null : o),
    ),
  );

/** the whole branch, as a pull request would show it: every commit since it left the branch it goes back to */
export async function branch({ cwd, base = '', words = '', pr = null }) {
  const root = store.rootOf(cwd);
  if (!root) return null;
  const g = gitIn(root);
  const head = (await g(['rev-parse', 'HEAD']))?.trim();
  if (!head) return null;
  const name = (await g(['rev-parse', '--abbrev-ref', 'HEAD']))?.trim() || 'HEAD';
  const trunk = (await g(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']))?.trim();
  // (never something Git would read as an option)
  const want = String(base || '').replace(/^refs\/heads\//, '');
  const tries = (
    /^[\w][\w./@-]*$/.test(want)
      ? [`origin/${want}`, `upstream/${want}`, want]
      : [trunk, 'origin/main', 'origin/master', 'main', 'master']
  ).filter((x) => x && x !== name);
  let from = '';
  let to = '';
  for (const t of tries) {
    from = (await g(['merge-base', `${t}^{commit}`, 'HEAD']))?.trim() || '';
    to = t.replace(/^(origin|upstream)\//, '');
    if (from) break;
  }
  if (!from || from === head) return null;
  const p = store.touch(root);
  const at = await list(p.id, root);
  const [a, b] = [await importTree(p.id, root, from), await importTree(p.id, root, head)];
  if (!a || !b) return null;
  const log = ((await g(['log', '--format=%B%x00', `${from}..${head}`])) || '')
    .split('\0')
    .map((s) => s.trim())
    .filter(Boolean);
  // one page for a branch, however often you ask about it
  const old = store
    .turnIds(p.id)
    .filter((n) => n > 0)
    .map((n) => store.turn(p.id, n))
    .find((t) => t?.kind === 'branch' && t.branch === name);
  const n = old?.n || store.nextTurn(p.id);
  // (its description, once known, still counts when you ask again without it)
  const about = String(words || '').trim() || (old?.told === 'branch' ? old.words : '');
  const t = await compare({
    id: p.id,
    root,
    a,
    at,
    b,
    words: about || log.join('\n\n'),
    n,
    kind: 'branch',
    told: about ? 'branch' : 'commits',
  });
  if (!t) return null;
  Object.assign(t, {
    branch: name,
    base: to,
    sha: head.slice(0, 8),
    commits: log.length,
    pr: pr || (old?.pr ?? null),
    subject: (
      pr?.title ||
      old?.pr?.title ||
      (log.length === 1 ? log[0].split('\n')[0] : name)
    ).slice(0, 200),
  });
  store.saveTurn(p.id, t);
  await snap.keep(p.id, `a${n}`, a);
  await snap.keep(p.id, `b${n}`, b);
  return { project: store.touch(root, { turns: Math.max(p.turns || 0, n) }), turn: t };
}

/** what's different from the last commit, or since a moment: for a project Bento has only just met */
export async function sinceCommit({ cwd, words = '' }) {
  const root = store.rootOf(cwd);
  if (!root) return null;
  const g = gitIn(root);
  const p = store.touch(root);
  const head = (await g(['rev-parse', 'HEAD']))?.trim();
  if (!head) return null;
  const at = await list(p.id, root);
  let a = await importTree(p.id, root, 'HEAD');
  let subject = '';
  let t = a && (await compare({ id: p.id, root, a, at, words, n: 0, kind: 'edits' }));
  if (!t) {
    // (nothing since the last commit: then the last commit itself)
    a = await importTree(p.id, root, 'HEAD^');
    subject = ((await g(['log', '-1', '--format=%B'])) || '').trim();
    t =
      a &&
      (await compare({
        id: p.id,
        root,
        a,
        at,
        words: words || subject,
        prompt: '',
        n: 0,
        kind: 'commit',
      }));
    if (t) t.subject = subject.split('\n')[0].slice(0, 200);
  }
  if (!t) return null;
  t.sha = head.slice(0, 8);
  store.saveTurn(p.id, t);
  await snap.keep(p.id, 'a0', t.a);
  await snap.keep(p.id, 'b0', t.b);
  return { project: p, turn: t };
}
/** a commit's files, brought into Bento's own store: read from the project's Git, which isn't changed */
async function importTree(id, root, rev) {
  const ls = await gitIn(root)(['ls-tree', '-r', '-z', rev]);
  if (ls == null) return null;
  const rows = ls
    .split('\0')
    .map((s) => /^(\d+) (\w+) (\w+)\t([\s\S]+)$/.exec(s))
    .filter((m) => m && m[2] === 'blob');
  // (a link is kept as a link, as the look at your folder keeps it: left out here, every one would seem new.
  // Windows has it as a small file instead)
  if (process.platform === 'win32') for (const m of rows) if (m[1] === '120000') m[1] = '100644';
  const dir = path.join(store.folderOf(id), 'git');
  const index = path.join(
    store.folderOf(id),
    `import-${process.pid}-${rev.replace(/\W/g, '').slice(0, 12)}`,
  );
  const run = (args, input, env = {}) =>
    new Promise((resolve, reject) => {
      const c = execFile(
        'git',
        args,
        {
          cwd: dir,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            LC_ALL: 'C',
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_CONFIG_GLOBAL: snap.NUL,
            ...env,
          },
          maxBuffer: 512 << 20,
          timeout: 60_000,
          encoding: 'buffer',
        },
        (e, o) => (e ? reject(Object.assign(e, { out: o })) : resolve(o)),
      );
      c.stdin.on('error', () => {});
      c.stdin.end(input || '');
    });
  const own = (args, input) => run([`--git-dir=${dir}`, ...args], input, { GIT_INDEX_FILE: index });
  try {
    // only what Bento itself would remember, so both sides follow one rule (exit 1: nothing is left out)
    const out = new Set(
      (
        await own(
          [`--work-tree=${root}`, 'check-ignore', '--no-index', '-z', '--stdin'],
          rows.map((m) => `${m[4]}\0`).join(''),
        ).catch((e) => e.out || Buffer.alloc(0))
      )
        .toString('utf8')
        .split('\0')
        .filter(Boolean),
    );
    const ok = rows.filter((m) => !out.has(m[4]));
    if (!ok.length) return null;
    const pack = await run(
      ['-C', root, '-c', 'core.hooksPath=/dev/null', 'pack-objects', '--stdout', '-q'],
      [...new Set(ok.map((m) => m[3]))].join('\n') + '\n',
    );
    await run([`--git-dir=${dir}`, 'index-pack', '--stdin'], pack);
    await own(['read-tree', '--empty']);
    await own(
      ['update-index', '-z', '--index-info'],
      ok.map((m) => `${m[1]} ${m[3]}\t${m[4]}\0`).join(''),
    );
    return (await own(['write-tree'])).toString().trim();
  } catch {
    return null;
  } finally {
    fs.rmSync(index, { force: true });
  }
}

/** its tallest files, for the list of projects */
export const skyline = (files) =>
  files
    .filter((f) => f.lang && f.layer !== 'support' && !f.vendored)
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 14)
    .map((f) => [f.layer, f.lines]);

/** a street of it, for a line in your terminal: its biggest files in the order they stand, and the ones that changed */
function row(files, changed) {
  const lit = new Set(changed.map((f) => f.p));
  const real = files.filter((f) => f.lang && f.layer !== 'support' && !f.vendored);
  const mine = real
    .filter((f) => lit.has(f.p))
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 6);
  const pick = new Set(mine);
  for (const f of real.sort((a, b) => b.lines - a.lines)) if (pick.size < 18) pick.add(f);
  return [...pick]
    .sort((a, b) => (a.p < b.p ? -1 : 1))
    .map((f) => [f.layer, f.lines, lit.has(f.p) ? 1 : 0]);
}

const PLAIN = {
  door: ['Where it starts', 'The first file to run.'],
  hub: ['What the rest relies on', 'More files use this one than any other.'],
  core: ['Where the work happens', 'The largest piece of the logic.'],
  end: ['Where things are kept', 'What it saves is read and written here.'],
  caller: ['Somebody using it', 'Code that calls this project, so you can see what it’s for.'],
};
/** everything the page needs to draw a project */
export async function view(id) {
  const p = store.project(id);
  if (!p) throw new Error('No such project.');
  const { facts, tree } = await read(id, p.root);
  setDupes(facts.files);
  const get = readAt(p.root);
  const files = facts.files.map((f, i) => ({
    i,
    p: f.p,
    lines: f.lines || 0,
    layer: f.layer,
    sub: f.sub,
    lang: f.lang,
    used: f.used || 0,
    imp: f.imp || [],
    entry: !!f.entry,
    vendored: !!f.vendored,
    name: displayName(f.p),
    role: guessRole(f) || '',
    color: f.lang ? langColor(f.lang) : '',
  }));
  const entries = facts.entries || [];
  const tour = guidedTour({ ...facts, entries }).map((s) => {
    const line = s.line || defLine(get(s.p) || '', s.p, s.find || 'main') || 1;
    return {
      p: s.p,
      line,
      kind: s.kind,
      name: PLAIN[s.kind]?.[0] || displayName(s.p),
      say: PLAIN[s.kind]?.[1] || '',
      why: s.why.replace(/^Start here: (.)/, (_, x) => x.toUpperCase()),
    };
  });
  const stack = detectStack(facts)
    .filter((x) => !x.workshop)
    .slice(0, 10)
    .map((x) => ({
      id: x.id,
      name: x.name,
      what: x.what,
      icon: ICONS[x.slug] || null,
      used: x.used || [],
    }));
  return {
    project: { id, name: p.name, copy: p.copy, root: p.root, at: p.at },
    now: working(id),
    tree,
    kind: facts.kind,
    language: mainLanguage(facts) || '',
    totals: facts.totals,
    about: about(facts),
    files,
    tour,
    stack,
    turns: turnsOf(id),
    rules: mem.rules(id, get),
  };
}
/** your rules, as they stand in the files now */
export const rulesOf = (id) => mem.rules(id, readAt(store.project(id).root));
/** the story of one part */
export const storyOf = async (id, p) => {
  const root = store.project(id)?.root;
  return root && (await read(id, root)).all.includes(p) ? mem.story(id, root, p) : [];
};
/** what your agent should know before it starts: your rules, and the story of what you're asking about */
export async function brief({ cwd, session, prompt }) {
  const root = store.rootOf(cwd);
  if (!root) return '';
  const id = store.idOf(root);
  // (only what was read already: nobody waits for a first look at their project here)
  const facts = store.readJson(path.join(store.folderOf(id), 'read.json'))?.facts;
  const paths = (facts?.files || []).filter((f) => f.lang && !f.vendored).map((f) => f.p);
  return mem.brief(id, root, { session, prompt: clean(prompt), read: readAt(root), paths });
}
/** the memory of one part, or of the whole project, for an agent that asks */
export async function recall({ root, p = '', question = '' }) {
  const id = store.idOf(root);
  const { facts } = await read(id, root);
  const paths = facts.files.filter((f) => f.lang && !f.vendored).map((f) => f.p);
  const list = rulesOf(id);
  const out = [
    list.length
      ? `The user’s own rules for this code:\n${list.map(mem.ruleLine).join('\n')}`
      : 'The user has set no rules here.',
  ];
  const which = p ? [p] : question ? mem.about(question, paths).slice(0, 4) : [];
  if (p && !facts.files.some((f) => f.p === p)) out.push(`${p} isn’t a file Bento read here.`);
  for (const q of which) {
    const l = await mem.story(id, root, q);
    if (l.length) out.push(`The story of ${q}:\n${l.slice(0, 12).map(mem.storyLine).join('\n')}`);
    else out.push(`Nothing is known of what happened in ${q} before.`);
  }
  if (!which.length) {
    const last = turnsOf(id)
      .filter((t) => t.kind === 'turn' && t.headline)
      .slice(-8)
      .reverse();
    if (last.length)
      out.push(
        `The last requests:\n${last.map((t) => mem.storyLine({ at: t.at, ask: t.prompt, what: t.headline })).join('\n')}`,
      );
    if (question) out.push('No file’s name matches those words: pass a path to read its story.');
  }
  return out.join('\n\n');
}
/** the project in its own words: the first real sentence of its readme, or what its manifest says */
function about(facts) {
  const d = facts.sig?.pkgDesc;
  if (d && d.length > 8) return d.slice(0, 180);
  for (const line of String(facts.readme || '').split('\n')) {
    const s = line
      .replace(/<[^>]*>/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]/g, '')
      .trim();
    if (s.length > 30 && !/^[#>|\-=\d[]/.test(s) && /\s/.test(s))
      return /^(.{20,170}?[.!?])(\s|$)/.exec(s)?.[1] || s.slice(0, 170);
  }
  return '';
}
/** what's being worked on in a project at this moment */
export const working = (id) => {
  const o = store.newestOpen(id);
  return o && Date.now() - (o.seen || o.at) < 45 * 60_000
    ? { prompt: o.prompt || '', at: o.at, agent: o.agent || 'claude' }
    : null;
};
export const turnsOf = (id) =>
  store
    .turnIds(id)
    .map((n) => store.turn(id, n))
    .filter(Boolean)
    .map((t) => ({
      n: t.n,
      kind: t.kind,
      at: t.at,
      prompt: t.prompt,
      subject: t.subject,
      told: t.told,
      agent: t.agent,
      shared: t.shared,
      headline: t.headline,
      look: t.look,
      unsaid: t.unsaid?.length || 0,
      broke: t.broke?.length || 0,
      heard: t.heard,
      files: t.totals.files,
      lines: t.totals.lines,
      touched: t.touched.slice(0, 60).map((x) => x.p),
    }))
    .sort((a, b) => a.at - b.at);

/** the lines around one place, before or now */
export async function lines(id, n, p, side) {
  const t = store.turn(id, n);
  if (!t) return null;
  const f = t.touched.find((x) => x.p === p);
  const text = await snap.fileAt(id, side === 'was' ? t.a : t.b, side === 'was' ? f?.from || p : p);
  return text == null
    ? null
    : text
        .split('\n')
        .map((s) => (holdsSecret(s) ? hide(s) : s))
        .join('\n');
}
/** the way through the code each change of a request sits on, for the ones Bento can follow */
const WAYS = new Map();
export async function ways(id, n) {
  const t = store.turn(id, n);
  const root = store.project(id)?.root;
  if (!t || !root) return {};
  const { facts, tree } = await read(id, root);
  const key = `${id}:${n}:${t.at}:${tree}`;
  if (WAYS.has(key)) return WAYS.get(key);
  const get = readAt(root);
  const out = {};
  const by = new Map();
  const first = (c) => (t.unsaid?.includes(c.id) ? 0 : c.level === 'look' ? 1 : 2);
  const until = Date.now() + 700;
  for (const c of t.cards
    .filter((x) => x.level !== 'small' && x.kind === 'code')
    .sort((a, b) => first(a) - first(b))
    .slice(0, 24)) {
    if (Date.now() > until) break;
    // (the code may have moved on since: the function is found where the change was seen, then looked up as it is now)
    const then = await lines(id, n, c.p, c.side === 'was' ? 'was' : 'now');
    const at = whereIn(then || '', c.p, c.facts?.[0]?.name || c.name || '', c.line);
    if (!at) continue;
    const k = `${c.p}:${at.of}:${at.name}`;
    if (!by.has(k))
      by.set(k, journey({ files: facts.files, read: get, p: c.p, name: at.name, of: at.of }));
    if (by.get(k)) out[c.id] = by.get(k);
  }
  WAYS.set(key, out);
  while (WAYS.size > 30) WAYS.delete(WAYS.keys().next().value);
  return out;
}
/** one file's change, as rows */
export async function patch(id, n, p) {
  const t = store.turn(id, n);
  if (!t) return null;
  const f = (await snap.diff(id, t.a, t.b)).find((x) => x.p === p);
  if (!f) return null;
  let left = 1500;
  f.hunks = f.hunks.filter((h) => (left -= h.rows.length) > 0);
  for (const h of f.hunks) for (const r of h.rows) if (holdsSecret(r.s)) r.s = hide(r.s);
  return f;
}
/** a file as it is now: only one Bento read, so nothing it leaves out (.env, keys) can be asked for */
export const fileNow = async (id, p) => {
  const root = store.project(id)?.root;
  if (!root || !(await read(id, root)).all.includes(p)) return null;
  const t = root && readAt(root)(p);
  return t == null
    ? null
    : t
        .split('\n')
        .map((s) => (holdsSecret(s) ? hide(s) : s))
        .join('\n');
};
