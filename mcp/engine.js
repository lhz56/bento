// Bento's reading of a public GitHub project, on a server, for the Bento MCP server (mcp/server.js): the same engine
// the browser version runs (electron/atlas-core.cjs reads the files, src/atlas/* reads the project), with no AI.
// Only public repos are read, by name; nobody's own code ever reaches it.
import * as coreNs from '../electron/atlas-core.cjs';
import { detectStack, mainLanguage, projectParts } from '../src/atlas/analyze.js';
import { lineFor, withEntries } from '../src/atlas/questions.js';
import { dailyAt, dailyNo, TODAY_URL, shareUrl } from '../src/daily.js';
import { defLine, guidedTour, overviewAnswer } from '../src/atlas/structure.js';
import { walkFile } from '../src/atlas/walk.js';

// (bundled, its names are on the namespace; in Node, on its default)
const core = /** @type {any} */ (coreNs).default?.analyzeFiles
  ? /** @type {any} */ (coreNs).default
  : coreNs;

const RAW = 'https://raw.githubusercontent.com';
const API = 'https://api.github.com/repos';
const LIST = 'https://data.jsdelivr.com/v1/packages/gh';
const CDN = 'https://cdn.jsdelivr.net/gh';
const SAVED = 'https://takeitapart.app/try/lists';
export const SITE = 'https://takeitapart.app';

// a server reads less of a project than a laptop would: enough for its shape, quickly
const MAX_FILES = 220;
const MAX_FILE = 300_000;
const MAX_TOTAL = 6_000_000;
const AT_ONCE = 24;

export const REPO = /^(?!\.+\/)[\w.-]+\/(?!\.+$)[\w.-]+$/;

/** "https://github.com/a/b/tree/main", "github.com/a/b", "a/b" → "a/b", or null */
export function repoOf(text) {
  const s = String(text || '')
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/^(www\.)?github\.com\//, '')
    .replace(/\.git$/, '')
    .split(/[?#]/)[0];
  const [owner, name] = s.split('/');
  const full = owner && name ? `${owner}/${name}` : '';
  return REPO.test(full) ? full : null;
}

export class BentoError extends Error {
  /** @param {string} message @param {string} why */
  constructor(message, why) {
    super(message);
    this.why = why;
  }
}

const token = () => process.env.GITHUB_TOKEN || '';
const gh = (url) =>
  fetch(url, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'bento-mcp',
      ...(token() ? { authorization: `Bearer ${token()}` } : {}),
    },
  });

/** the project's name, stars and words about itself (never fatal) */
async function metaOf(full) {
  const res = await gh(`${API}/${full}`).catch(() => null);
  if (!res?.ok) return { full };
  const r = await res.json();
  if (r.private)
    throw new BentoError(`${full} is private: Bento only reads public projects.`, 'private');
  return {
    full: r.full_name,
    description: r.description || '',
    stars: r.stargazers_count,
    language: r.language,
    avatar: r.owner?.avatar_url,
    pushed: r.pushed_at,
  };
}

/** every file's path and size: GitHub, then jsDelivr, then the lists saved with the site */
async function listFiles(full) {
  const res = await gh(`${API}/${full}/git/trees/HEAD?recursive=1`).catch(() => null);
  if (res?.ok) {
    const { tree } = await res.json();
    return new Map(tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.size || 0]));
  }
  if (res?.status === 404)
    throw new BentoError(
      `Couldn’t find ${full} on GitHub. Is the name right? Only public projects can be read.`,
      '404',
    );
  if (res?.status === 409) throw new BentoError(`${full} is empty.`, 'empty');
  const mirror = await fetch(`${LIST}/${full}@HEAD?structure=flat`).catch(() => null);
  if (mirror?.ok) {
    const { files } = await mirror.json();
    return new Map(files.map((f) => [f.name.replace(/^\//, ''), f.size || 0]));
  }
  const saved = await fetch(`${SAVED}/${full.toLowerCase().replace('/', '__')}.json`).catch(
    () => null,
  );
  if (saved?.ok) {
    const list = await saved.json().catch(() => null);
    if (Array.isArray(list?.files)) return new Map(list.files);
  }
  throw new BentoError('GitHub is busy right now. Try again in a few minutes.', 'rate');
}

async function fetchText(full, p) {
  const enc = p.split('/').map(encodeURIComponent).join('/');
  const raw = await fetch(`${RAW}/${full}/HEAD/${enc}`).catch(() => null);
  if (raw?.ok) return raw.text();
  if (raw?.status === 404) return null;
  const mirror = await fetch(`${CDN}/${full}@HEAD/${enc}`).catch(() => null);
  return mirror?.ok ? mirror.text() : null;
}

// what this copy of the server has read lately (a project is read once, then answered from here)
const OPEN = new Map();
const TTL = 6 * 3600e3;

/** a project read: its facts, the text of the files read, and its name and stars @param {string} full */
export async function readProject(full) {
  const key = full.toLowerCase();
  const had = OPEN.get(key);
  if (had && Date.now() - had.at < TTL) return had.ready;
  const ready = (async () => {
    const [meta, sizes] = await Promise.all([metaOf(full), listFiles(full)]);
    const all = [...sizes.keys()].filter((p) => {
      const parts = p.split('/');
      return parts.length <= 13 && !parts.some(core.skipName);
    });
    const { texts } = await core.gatherFiles({
      all,
      sizes,
      get: (p) => fetchText(full, p),
      max: MAX_FILES,
      maxFile: MAX_FILE,
      maxTotal: MAX_TOTAL,
      atOnce: AT_ONCE,
    });
    const name = (meta.full || full).split('/')[1];
    const facts = core.analyzeFiles({
      all,
      read: (p) => texts.get(p) ?? null,
      size: (p) => sizes.get(p) || 0,
      root: `gh:${full}`,
      name,
      max: MAX_FILES,
    });
    if (!facts.files.length)
      throw new BentoError(`There’s no code in ${full} that Bento can read.`, 'empty');
    return { full: meta.full || full, meta, facts, texts, all: all.length };
  })();
  OPEN.set(key, { at: Date.now(), ready });
  while (OPEN.size > 24) OPEN.delete(OPEN.keys().next().value);
  ready.catch(() => OPEN.delete(key));
  return ready;
}

const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const PART_WORDS = {
  '.': 'top folder',
};

/** a few lines of a file around a line, numbered @returns {{ from: number, lines: string[], at: number }} */
export function excerptAt(text, line, before = 3, after = 8) {
  const all = String(text || '').split('\n');
  const at = Math.max(1, Math.min(all.length, line || 1));
  const from = Math.max(1, at - before);
  return {
    from,
    at,
    lines: all.slice(from - 1, Math.min(all.length, at + after)).map((l) => l.slice(0, 160)),
  };
}

/** one step of the walk, with its lines and what the line there makes */
function stepOf(project, step, i, steps) {
  const text = project.texts.get(step.p);
  const line = step.line || (text ? defLine(text, step.p, step.find || 'main') : null) || 1;
  const file = project.facts.files.find((f) => f.p === step.p);
  const notes = text
    ? walkFile(text.slice(0, 60000), file?.lang).filter((n) => n.label !== 'Brings in')
    : [];
  const near = (d) => notes.find((n) => n.from === line + d);
  const note = near(0) || near(-1) || near(1) || near(-2) || near(2) || null;
  return {
    n: i + 1,
    of: steps.length,
    p: step.p,
    kind: step.kind,
    why: step.why,
    line,
    lang: file?.lang || null,
    note: note ? note.text : null,
    code: text ? excerptAt(text, line) : null,
    next: steps[i + 1]?.p || null,
    url: `${SITE}/try/?repo=${project.full}&step=${i + 1}`,
  };
}

/** what a project is and how it fits together: the card for take_apart */
export async function takeApart(full) {
  const project = await readProject(full);
  const { facts, meta } = project;
  const stack = detectStack(facts);
  const tools = stack.slice(0, 8).map((t) => t.name);
  const over = overviewAnswer(facts, meta, tools);
  const lang = mainLanguage(facts, meta.language);
  const top = (facts.entries || [])[0];
  const parts = projectParts(facts, 6, { top: true }).map((part) => ({
    area: part.area === '.' ? PART_WORDS['.'] : `${part.area}/`,
    files: part.files,
    lines: part.lines,
    top: part.top?.p,
    starts: !!top && part.top?.p === top.p,
  }));
  const tour = guidedTour(/** @type {any} */ (withEntries(facts)));
  const lines = facts.files.reduce((n, f) => n + (f.lines || 0), 0);
  return {
    kind: 'take_apart',
    repo: project.full,
    description: meta.description || '',
    stars: meta.stars ?? null,
    avatar: meta.avatar || null,
    language: lang?.name || lang || meta.language || null,
    what: facts.kind || null,
    summary: over.a,
    files: facts.files.length,
    filesInRepo: project.all,
    lines,
    starts: top ? { p: top.p, why: top.why, line: top.line || null } : null,
    parts,
    tools,
    walk: tour.map((s, i) => ({ n: i + 1, p: s.p, kind: s.kind, why: s.why })),
    first: tour.length ? stepOf(project, tour[0], 0, tour) : null,
    url: `${SITE}/try/?repo=${project.full}`,
    note: `Read from the code itself (${plural(facts.files.length, 'file')} of ${plural(project.all, 'file')}), with no AI.`,
  };
}

/** step n of the walk (1 is the first) */
export async function walkStep(full, n) {
  const project = await readProject(full);
  const tour = guidedTour(/** @type {any} */ (withEntries(project.facts)));
  if (!tour.length)
    throw new BentoError(`${full} is too small or too scattered for a walk.`, 'nowalk');
  const i = Math.max(0, Math.min(tour.length - 1, Math.floor(n || 1) - 1));
  return {
    kind: 'walk_step',
    repo: project.full,
    walk: tour.map((s, j) => ({ n: j + 1, p: s.p, kind: s.kind, why: s.why })),
    step: stepOf(project, tour[i], i, tour),
  };
}

/** a file, at a line or where its main thing is defined, with notes read from its code */
export async function explainFile(full, path, line) {
  const project = await readProject(full);
  const p = String(path || '').replace(/^\/+/, '');
  let text = project.texts.get(p);
  if (text == null) {
    text = await fetchText(project.full, p);
    if (text == null) throw new BentoError(`Couldn’t find ${p} in ${project.full}.`, 'nofile');
  }
  const file = project.facts.files.find((f) => f.p === p);
  const at = line || defLine(text, p, 'main') || 1;
  const notes = walkFile(text.slice(0, 60000), file?.lang).slice(0, 40);
  return {
    kind: 'explain_file',
    repo: project.full,
    p,
    lang: file?.lang || null,
    lines: String(text).split('\n').length,
    used: file?.used || 0,
    line: at,
    code: excerptAt(text, at, 4, 14),
    notes: notes.map((n) => ({ from: n.from, to: n.to, label: n.label, text: n.text })),
    url: `${SITE}/try/?repo=${project.full}&file=${encodeURIComponent(p)}&line=${at}`,
  };
}

/** "where would I change …?": from the words on screen to the code behind them */
export async function whereToChangeIn(full, question) {
  const project = await readProject(full);
  const { whereToChange } = await import('../src/atlas/whereToChange.js');
  const readFile = async (p) => project.texts.get(p) ?? (await fetchText(project.full, p)) ?? '';
  const search = async (words) =>
    core.searchFiles([...project.texts.keys()], words, (p) => project.texts.get(p));
  const plan = await whereToChange({ facts: project.facts, question, search, readFile });
  const best = plan.options[0] || null;
  return {
    kind: 'where_to_change',
    repo: project.full,
    question,
    subject: plan.subject,
    status: plan.status,
    steps: (best?.steps || []).slice(0, 6).map((s, i) => ({
      n: i + 1,
      title: s.title || s.label || '',
      p: s.p,
      line: s.line || null,
      code: s.proof?.code || s.code || null,
    })),
    change: best?.change ? { p: best.change.p, line: best.change.line } : null,
    matches: (plan.matches || []).slice(0, 5).map((m) => ({ p: m.p, line: m.line, code: m.code })),
    // (nothing on screen to follow, as in a library: where its words are in the code)
    found:
      best || plan.matches?.length
        ? []
        : await search(wordsOf(plan.subject || question)).then((hits) =>
            placesFor(project, hits, wordsOf(plan.subject || question)),
          ),
    url: `${SITE}/try/?repo=${project.full}`,
  };
}

// the words of a question worth looking for in code: not the asking ("where would I change how…"), a plural as its
// singular too (cookies → cookie), and a number that names something (404)
const ASKING = new Set(
  'where would could should can change changes changed how what which when who why is are was the a an do does done did set sets make makes made in on at to of for from with by and or i we you it its this that there here code file files find edit put add happen happens work works page thing things'.split(
    ' ',
  ),
);
const wordsOf = (text) =>
  [
    ...new Set(
      (
        String(text)
          .toLowerCase()
          .match(/[a-z0-9_]+/g) || []
      )
        .filter((w) => (!ASKING.has(w) && w.length >= 3) || /^\d{3}$/.test(w))
        .flatMap((w) => [w, w.replace(/(?<=[a-z]{3})s$/, '')]),
    ),
  ].slice(0, 8);

// the line that makes the thing the words name (`res.cookie = function`, `def cookie(`, `class Cookie`), if one does
const DEFINES =
  /\b(function|def|class|fn|func|const|let|var|export)\b|=\s*(async\s+)?(function|\()|^\s*[\w.]+\s*\(.*\)\s*\{/;
function defines(text, words) {
  const lines = String(text).split('\n');
  const makes = (has) =>
    lines.findIndex(
      (l) => DEFINES.test(l) && !/\b(require|import)\b/.test(l) && words.some((w) => has(l, w)),
    );
  // (the word itself first: `res.cookie`, not `res.clearCookie`)
  const whole = makes((l, w) => new RegExp(`\\b${w}\\b`, 'i').test(l));
  const i = whole >= 0 ? whole : makes((l, w) => l.toLowerCase().includes(w));
  return i >= 0 ? i + 1 : null;
}

/** the files a search found, each at the line its words are on */
function placesFor(project, hits, words) {
  return (hits || []).slice(0, 4).map((h) => {
    const text = project.texts.get(h.p) || '';
    const line = defines(text, words) || lineFor(text, words)?.line || 1;
    return { p: h.p, line, code: excerptAt(text, line, 1, 5) };
  });
}

/** today's puzzle (or puzzle n), the same one for everyone */
export function dailyPuzzle(n) {
  const day = n ? dailyNo(n) : dailyAt();
  if (!day) throw new BentoError('There’s no daily puzzle with that number.', 'nopuzzle');
  const pz = day.puzzle;
  // its starting code, with each line's plain words (the `#>` notes) kept apart
  const start = String(pz.start || '')
    .replace(/^\n/, '')
    .split('\n')
    .map((l) => {
      const [code, plain] = l.split('#>');
      return { code: code.replace(/\s+$/, ''), plain: (plain || '').trim() };
    });
  // (each test is [arguments, the answer it should give])
  const tests = (pz.tests || []).slice(0, 3).map(([args, want]) => ({
    call: `${pz.fn}(${(args || []).map((a) => JSON.stringify(a)).join(', ')})`,
    want: JSON.stringify(want),
  }));
  return {
    kind: 'daily_puzzle',
    n: day.n,
    id: pz.id,
    title: pz.title,
    tier: pz.tier,
    hook: pz.hook,
    task: pz.md,
    why: pz.fun,
    fn: pz.fn,
    start,
    tests,
    hints: (pz.hints || []).slice(0, 3),
    url: n ? shareUrl(day.n) : TODAY_URL,
  };
}
