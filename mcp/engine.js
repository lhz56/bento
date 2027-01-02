// Bento's reading of a public GitHub project, on a server, for the Bento MCP server (mcp/server.js): the same engine
// the browser version runs (electron/atlas-core.cjs reads the files, src/atlas/* reads the project), with no AI.
// Only public repos are read, by name; nobody's own code ever reaches it.
import * as coreNs from '../electron/atlas-core.cjs';
import { detectStack, guessRole, mainLanguage, projectParts } from '../src/atlas/analyze.js';
import { projectQuestion } from '../src/atlas/projectQuestion.js';
import { wholeOf } from './whole.js';
import {
  closeTo,
  family,
  familyOf,
  kindOfFile,
  namedIn,
  placesOf,
  usesOf,
  walkByName,
} from './ask.js';
import { STATIONS } from '../src/puzzles.js';
import * as eli5 from './eli5.js';
import { guideOf, lineAt } from './guides.js';
import { lineFor, withEntries } from '../src/atlas/questions.js';
import { dailyAt, dailyNo, TODAY_URL, shareUrl } from '../src/daily.js';
import { describe } from '../src/atlas/describe.js';
import { defLine, firstCode, guidedTour, overviewAnswer } from '../src/atlas/structure.js';
import { fillTree, partOnly } from '../src/atlas/bigTree.js';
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
const MAX_FILES = 400;
const MAX_FILE = 300_000;
const MAX_TOTAL = 6_000_000;
const AT_ONCE = 24;

// (an owner's name has no dot on GitHub, so gitlab.com/group isn't one)
export const REPO = /^[\w-]+\/(?!\.+$)[\w.-]+$/;

/** "https://github.com/a/b/tree/main", "git@github.com:a/b.git", "a/b" → "a/b", or null */
export function repoOf(text) {
  const s = String(text || '')
    .trim()
    .replace(/^[<"'`(]+|[>"'`),.]+$/g, '')
    .replace(/^(https?|ssh|git):\/\//, '')
    .replace(/^git@github\.com[:/]/, '')
    .replace(/^(www\.)?github\.com\//, '')
    .split(/[?#]/)[0];
  const [owner, name] = s.split('/').map((x) => x.replace(/\.git$/, ''));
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
const MAX_MS = 15_000;
const gh = (url) =>
  fetch(url, {
    signal: AbortSignal.timeout(MAX_MS),
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'bento-mcp',
      ...(token() ? { authorization: `Bearer ${token()}` } : {}),
    },
  });

const notFound = (full) =>
  `Couldn’t find ${full} on GitHub. Is the name right? Only public projects can be read.`;

/** the project's name, stars and words about itself (never fatal) */
async function metaOf(full) {
  const res = await gh(`${API}/${full}`).catch(() => null);
  if (!res?.ok) return { full };
  const r = await res.json();
  // (said the way GitHub says it: that a private project is there at all is its owner's to tell)
  if (r.private) throw new BentoError(notFound(full), '404');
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
    const { tree, truncated } = await res.json();
    if (truncated)
      return fillTree(
        tree,
        async (sha, deep) => {
          const r = await gh(`${API}/${full}/git/trees/${sha}${deep ? '?recursive=1' : ''}`).catch(
            () => null,
          );
          return r?.ok ? r.json() : null;
        },
        token() ? 30 : 6,
      );
    return new Map(tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.size || 0]));
  }
  if (res?.status === 404) throw new BentoError(notFound(full), '404');
  if (res?.status === 409) throw new BentoError(`${full} is empty.`, 'empty');
  const mirror = await fetch(`${LIST}/${full}@HEAD?structure=flat`, {
    signal: AbortSignal.timeout(8000), // (a name it hasn't seen can take it half a minute to refuse)
  }).catch(() => null);
  if (mirror?.ok) {
    const { files } = await mirror.json();
    return new Map(files.map((f) => [f.name.replace(/^\//, ''), f.size || 0]));
  }
  const saved = await fetch(`${SAVED}/${full.toLowerCase().replace('/', '__')}.json`).catch(
    () => null,
  );
  if (saved?.ok) {
    const list = await saved.json().catch(() => null);
    if (Array.isArray(list?.files))
      return Object.assign(new Map(list.files), { cut: !!list.cut, part: !!list.part });
  }
  throw new BentoError('GitHub is busy right now. Try again in a few minutes.', 'rate');
}

/** a download's text, or null once it's bigger than anyone would read */
async function textWithin(res, max) {
  const parts = [];
  let size = 0;
  for await (const c of res.body) {
    size += c.length;
    if (size > max) return null; // (leaving the loop stops the download)
    parts.push(c);
  }
  return Buffer.concat(parts).toString('utf8');
}
async function fetchText(full, p) {
  // (a path only ever goes down: `../../other/repo` would read another project under this one's name)
  if (p.split('/').some((x) => x === '..' || x === '.')) return null;
  const enc = p.split('/').map(encodeURIComponent).join('/');
  const get = (url) => fetch(url, { signal: AbortSignal.timeout(MAX_MS) }).catch(() => null);
  let res = await get(`${RAW}/${full}/HEAD/${enc}`);
  if (res?.status === 404) return null;
  if (!res?.ok) res = await get(`${CDN}/${full}@HEAD/${enc}`);
  return res?.ok && res.body ? textWithin(res, 3_000_000).catch(() => null) : null;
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
    if (/** @type {any} */ (sizes).cut) facts.readOfMore = true;
    // (a project with a guide of its own says what it is and where it starts)
    if (/** @type {any} */ (sizes).part && !guideOf(full)) partOnly(facts);
    if (!facts.files.length)
      throw new BentoError(`There’s no code in ${full} that Bento can read.`, 'empty');
    const gem = all.some((p) => /^[^/]+\.gemspec$/.test(p));
    return { full: meta.full || full, meta, facts, texts, all: all.length, paths: all, gem };
  })();
  OPEN.set(key, { at: Date.now(), ready });
  // (each holds a project's text, a few megabytes: only the last few; its answers are kept as packs, below)
  while (OPEN.size > 8) OPEN.delete(OPEN.keys().next().value);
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

/** what a file is for, in a few words (analyze.js guessRole), or null when it can only guess its folder */
const roleOf = (file) => {
  if (file?.entry) return 'Where it starts';
  const r = file ? guessRole(file) : '';
  return r && !/^(Code|A file)\b/i.test(r) ? r : null;
};
const fileName = (p) => String(p).split('/').pop();

/** a project's walk: its reading guide (guides.js) if it has one whose places are all still there, else Bento's own reading */
async function walkOf(project) {
  const { facts, texts } = project;
  const guide = guideOf(project.full);
  if (guide) {
    const found = await Promise.all(
      guide.steps.map(async ([name, p, at, plain, real]) => {
        if (!texts.has(p)) {
          const text = await fetchText(project.full, p);
          if (text != null) texts.set(p, text);
        }
        const line = texts.has(p) ? lineAt(texts.get(p), at) : 0;
        return line ? { name, p, line, kind: 'guide', why: real, eli5: plain, role: null } : null;
      }),
    );
    const steps = found.filter(Boolean);
    if (steps.length >= 3)
      return { guide, steps: steps.map((s, i) => ({ n: i + 1, ...s })), kept: found };
  }
  const entry = (facts.entries || [])[0];
  // (a project kept in several languages is walked in its main one: BullMQ's Go copy isn't how BullMQ works)
  const lang = mainLanguage(facts, project.meta.language);
  const most = familyOf(lang?.name || lang || '');
  let tour = guidedTour(/** @type {any} */ (withEntries(facts))).filter(
    // (an empty __init__.py is a door with nothing behind it to show)
    (s) => (texts.get(s.p) ?? 'x').trim() && (!most || s.kind === 'caller' || family(s.p) === most),
  );
  // (nothing says where it starts, as in a Java or Ruby library: the names in its code do)
  // (a language whose names Bento can't read, like Zig: no walk beats one through its C helpers)
  const unread = !!lang && !most && facts.files.some((f) => f.lang === (lang.name || lang));
  if (tour.length < 3 && !unread) {
    const whole = await wholeOf(project.full);
    tour = whole ? walkByName(whole, project.full, entry) : [];
    for (const s of tour) if (!texts.has(s.p)) texts.set(s.p, whole.texts.get(s.p));
  }
  if (tour.length < 3) return { guide: null, steps: [], kept: [] };
  return {
    guide: null,
    kept: [],
    steps: tour.map((s, i) => {
      const file = facts.files.find((f) => f.p === s.p);
      return {
        n: i + 1,
        p: s.p,
        name: eli5.STEP_NAMES[s.kind] || null,
        kind: s.kind,
        line: s.line,
        find: s.find,
        why: s.why,
        role: s.kind === 'caller' ? null : roleOf(file),
        eli5: eli5.stepPicture(s, {
          from: s.kind === 'door' && entry && entry.p !== s.p ? fileName(entry.p) : null,
          used: file?.used,
          lines: file?.lines,
        }),
      };
    }),
  };
}

const PASSES_ON =
  /^\s*(export\s+(\*|\{|type\s+\{)|import\b|from\b|pub\s+(use|mod)\b|module\.exports)/;

/** one step of the walk, with its lines and what the line there makes, in both voices */
function stepOf(project, steps, i) {
  const { p, find, ...step } = steps[i];
  const text = project.texts.get(p);
  const file = project.facts.files.find((f) => f.p === p);
  const line =
    step.line || (text ? defLine(text, p, find || 'main') : null) || firstCode(text || '');
  const notes = text
    ? walkFile(text.slice(0, 400_000), file?.lang).filter((n) => n.label !== 'Brings in')
    : [];
  const near = (d) => notes.find((n) => n.from === line + d);
  // (a guide's words are about this very line; anything else says what the line makes)
  let note = step.kind === 'guide' ? null : near(0) || near(-1) || near(1) || near(-2) || near(2);
  const at = String(text || '').split('\n')[line - 1] || '';
  if (!note && step.kind === 'door' && PASSES_ON.test(at))
    note = {
      text: 'This file gathers what other files make and hands it on under one name.',
      simple:
        'A shop counter: the things on it are made in other files, and you pick them up here.',
    };
  // (the other things this file makes, for "what else is in here")
  const also = notes
    .filter((n) => n !== note && n.from !== line && /^Makes /.test(n.text))
    .slice(0, 4)
    .map((n) => ({ line: n.from, name: n.label }));
  return {
    ...step,
    p,
    of: steps.length,
    line,
    lang: file?.lang || null,
    lines: file?.lines || (text ? text.split('\n').length : null),
    used: file?.used || 0,
    note: note ? note.text : null,
    noteEli5: note ? note.simple || eli5.notePicture(note) : null,
    also,
    code: text ? excerptAt(text, line, step.kind === 'guide' ? 1 : 3, 10) : null,
    next: steps[i + 1]?.p || null,
    // (the file at the line, not "step n": Bento's own walk there can be another one)
    url: `${SITE}/try/?repo=${project.full}&file=${encodeURIComponent(p)}&line=${line}`,
  };
}

/** the project's layers (what you see, the front door, the brains, memory), each with its files, in both voices */
function layersOf(facts, walk) {
  const onWalk = (f) => walk.some((s) => s.p === f.p);
  const thin = (f) =>
    (f.lines || 0) < 15 ||
    /(^|\/)(__init__|__main__|utils?|helpers?|types?|constants?)\.\w+$|\.(h|hh|hpp|sql|css|d\.ts)$/.test(
      f.p,
    );
  const code = facts.files.filter(
    (f) => f.lang && !f.vendored && f.sub !== 'tests' && f.sub !== 'docs' && eli5.LAYERS[f.layer],
  );
  return Object.keys(eli5.LAYERS)
    .map((id) => {
      const files = code.filter((f) => f.layer === id);
      if (!files.length) return null;
      const top = [...files]
        .sort(
          (a, b) =>
            // (the walk's own files first; a list of exports or a drawer of helpers last)
            Number(onWalk(b)) - Number(onWalk(a)) ||
            Number(thin(a)) - Number(thin(b)) ||
            Number(!!b.entry) - Number(!!a.entry) ||
            (b.used || 0) - (a.used || 0) ||
            (b.lines || 0) - (a.lines || 0),
        )
        .slice(0, 3)
        .map((f) => f.p);
      const L = eli5.LAYERS[id];
      return {
        id,
        ...L,
        // (a shop only for an app; anything else keeps Bento's own names: the brains, memory…)
        eli5: facts.kind === 'app' ? L.eli5 : L.bento,
        files: files.length,
        lines: files.reduce((n, f) => n + (f.lines || 0), 0),
        top,
        steps: walk.filter((s) => files.some((f) => f.p === s.p)).map((s) => s.n),
      };
    })
    .filter(Boolean);
}

// (questions that only ask what a line looks like teach nothing about the project)
const DULL = /^(Where does .+ come from|What does this line do with)/;

/** a question about the project: its guide's, or one answered by reading its code (projectQuestion.js), or null */
function quizOf(project, walked) {
  const q = walked.guide?.quiz;
  const about = q && walked.kept[q[4] - 1];
  if (q && about) {
    const [ask, choices, correct, why] = q;
    return { ask, choices, correct, why, code: null, p: about.p, line: about.line };
  }
  try {
    const q = projectQuestion({ ...project.facts, texts: project.texts });
    if (!q?.ask || !Array.isArray(q.choices) || DULL.test(q.ask)) return null;
    return {
      ask: q.ask,
      choices: q.choices,
      correct: q.correct,
      why: q.why,
      code: q.code,
      p: q.p,
      line: q.line,
    };
  } catch {
    return null;
  }
}

// what a project is really built with: not itself, not what only tests, builds or hosts it, and something its own
// code or its own manifest names (a webpack test that packs React doesn't make webpack a React project)
const ASIDE =
  /(^|\/)(scripts?|tools?|deps|website|docs?|docs_src|[\w]+-docs|extras?|contrib|examples?|demos?|playgrounds?|fixtures?|tests?|__tests__|bench\w*|vendor|third_party|require|templates?|template-[\w-]+)\//i;
const bare = (n) => n.toLowerCase().replace(/(\.?js|[^a-z0-9])/g, '');
function toolsOf(project) {
  const self = project.full.split('/').map(bare);
  return detectStack(project.facts)
    .filter((t) => !t.workshop && t.cat !== 'host' && !self.includes(bare(t.name)))
    .filter((t) =>
      t.used.length
        ? t.used.some((i) => !ASIDE.test(project.facts.files[i]?.p || ''))
        : // (a Python requirement nothing imports is there for its tests or its website: uvicorn isn't built with Jinja)
          t.evidence.some((e) => !/\(dev\)|^Python requirements/.test(e) && !ASIDE.test(e)),
    )
    .slice(0, 8)
    .map((t) => t.name);
}

/** what a project is, a little surer than the reading alone: a gem others install, a server that keeps running */
function kindOfProject(project) {
  const { facts, meta, all } = project;
  const said = `${meta.description || facts.sig?.pkgDesc || ''}`;
  if (facts.kind === 'app' && project.gem) return 'lib';
  if (
    (facts.kind === 'cli' || facts.kind === 'app') &&
    all &&
    /\b(web|http|asgi|wsgi|database|cache|proxy|mail|file|media|game)[ -]?server\b|\bserver for\b/i.test(
      said,
    ) &&
    !/\b(framework|library|toolkit|client)\b/i.test(said)
  )
    return 'server';
  return facts.kind;
}

/** what a project is and how it fits together: the card for take_apart */
async function apartOf(project, walked) {
  const { meta } = project;
  const { guide, steps } = walked;
  const facts = { ...project.facts, kind: guide ? guide.is : kindOfProject(project) };
  const tools = toolsOf(project);
  const said = describe(meta.description || facts.sig?.pkgDesc);
  const over = overviewAnswer(facts, { ...meta, description: said }, tools);
  const lang = mainLanguage(facts, meta.language);
  // (a library whose only "start" is one of its examples starts where its walk does)
  const named = (facts.entries || [])[0];
  const top =
    named && named.score < 20 && steps.length && !steps.some((s) => s.p === named.p)
      ? { p: steps[0].p, line: steps[0].line, why: 'where its own code is best read from' }
      : named;
  const parts = projectParts(facts, 6, { top: true }).map((part) => ({
    area: part.area === '.' ? PART_WORDS['.'] : `${part.area}/`,
    files: part.files,
    lines: part.lines,
    top: part.top?.p,
    starts: !!top && part.top?.p === top.p,
  }));
  const walk = steps.map(({ n, name, p, why, role, eli5: plain }) => ({
    n,
    name,
    p,
    why,
    role,
    eli5: plain,
  }));
  const lines = facts.files.reduce((n, f) => n + (f.lines || 0), 0);
  // (laravel/framework is Laravel, not "Framework")
  const [owner, name] = project.full.split('/');
  const title = (
    /^(framework|core|app|main|server|sdk|monorepo|cli|web)$/i.test(name) ? owner : name
  ).replace(/^./, (c) => c.toUpperCase());
  return {
    kind: 'take_apart',
    repo: project.full,
    description: said,
    stars: meta.stars ?? null,
    avatar: meta.avatar || null,
    language: lang?.name || lang || meta.language || null,
    what: facts.kind || null,
    summary:
      facts.kind === 'server'
        ? over.a.replace(
            /(\*\*[^\n]*\*\*)?(\n\n)?(built with)?/,
            (_, a, b, c) => `${a || ''}${a ? '\n\n' : ''}It’s a server${c ? ', built with' : ''}`,
          )
        : over.a,
    picture:
      guide?.simple ||
      (facts.part
        ? `${title} is like a whole city. This is a look at a few of its streets, not a map of all of it.`
        : eli5.projectPicture(facts.kind, title)),
    files: facts.files.length,
    filesInRepo: project.all,
    lines,
    starts: guide
      ? { p: steps[0].p, why: 'where to start reading', line: steps[0].line }
      : top
        ? { p: top.p, why: top.why, line: top.line || null }
        : null,
    guided: !!guide,
    layers: layersOf(facts, walk),
    parts,
    tools,
    walk,
    quiz: quizOf(project, walked),
    next: [
      walk[1] && `Walk me through step 2 of ${project.full}`,
      `Quiz me on ${project.full}`,
      facts.kind === 'app'
        ? `In ${project.full}, where would I change the main page?`
        : `In ${project.full}, where is the main logic?`,
    ].filter(Boolean),
    url: `${SITE}/try/?repo=${project.full}`,
    note: guide
      ? 'Every file and line is read from the project’s code. The reading order is a guide written for this project.'
      : `Read from the code itself (${plural(facts.files.length, 'file')} of ${facts.readOfMore ? 'more than ' : ''}${plural(project.all, 'file')}), with no AI.`,
  };
}

// ---------------------------------------------------------------- packs: everything the card can show of a project
// A project's answers are worked out once and kept as a pack: the overview, each step of its walk and the files its
// layers open. The card carries the steps and files with it, so moving through a project asks the server nothing.
//   1. this copy's memory  2. the ones saved with the site (packs.mjs, for the projects people try first)
//   3. the CDN, a day at a time: /pack/owner/name (server.js) works one out when it has none
// Raise PACK when what's in a pack changes, so an old saved one isn't used.
export const PACK = 3;
const DAY = 86400e3;
const SAVED_PACKS = 'https://takeitapart.app/try/packs';
export const packName = (full) => `${full.toLowerCase().replace('/', '__')}.json`;
// (this server's own address, set when it's built for hosting: build.mjs)
const SELF = () => process.env.BENTO_SELF || '';

/** work a project's pack out from its code @param {string} full */
export async function makePack(full) {
  const project = await readProject(full);
  const walked = await walkOf(project);
  const apart = await apartOf(project, walked);
  const steps = walked.steps.map((_, i) => stepOf(project, walked.steps, i));
  const files = {};
  for (const p of new Set(apart.layers.flatMap((l) => l.top)))
    if (project.texts.has(p)) files[p] = explain(project, p, project.texts.get(p), 0, 3);
  // (GitHub's hourly limit was used up, so its stars and words are missing: worth asking again sooner)
  return { v: PACK, at: Date.now(), thin: apart.stars == null, apart, steps, files };
}

const PACKS = new Map();
// (one saved with the site is a version behind until the site is next published: still a good answer)
const good = (p, age, since = PACK) =>
  p?.v >= since && p.apart && Array.isArray(p.steps) && Date.now() - p.at < age;
const getJson = async (url, ms) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) }).catch(() => null);
  return res ? { status: res.status, body: await res.json().catch(() => null) } : null;
};

/** a project's pack, from the nearest place that has it @param {string} full */
export async function packOf(full) {
  const key = full.toLowerCase();
  const had = PACKS.get(key);
  if (had && Date.now() - had.at < TTL) return had.ready;
  const ready = (async () => {
    if (SELF()) {
      if (guideOf(full)) {
        const saved = await getJson(`${SAVED_PACKS}/${packName(full)}`, 3000);
        if (good(saved?.body, 10 * DAY, 2)) return saved.body;
      }
      const kept = await getJson(`${SELF()}/pack/${key}?v=${PACK}`, 50_000);
      if (good(kept?.body, 8 * DAY)) return kept.body;
      if (kept?.body?.why) throw new BentoError(kept.body.message, kept.body.why);
    }
    return makePack(full);
  })();
  PACKS.set(key, { at: Date.now(), ready });
  while (PACKS.size > 300) PACKS.delete(PACKS.keys().next().value);
  ready.catch(() => PACKS.delete(key));
  return ready;
}

/** what a project is: its overview, and (for the card only) every step and file it can open */
export async function takeApart(full) {
  const { apart, steps, files } = await packOf(full);
  return { answer: { ...apart, first: steps[0] || null }, carry: { steps, files } };
}

/** step n of the walk (1 is the first) */
export async function walkStep(full, n) {
  const { apart, steps, files } = await packOf(full);
  if (!steps.length)
    throw new BentoError(`${full} is too small or too scattered for a walk.`, 'nowalk');
  const i = Math.max(0, Math.min(steps.length - 1, (Math.floor(Number(n)) || 1) - 1));
  return {
    answer: {
      kind: 'walk_step',
      repo: apart.repo,
      guided: apart.guided,
      walk: apart.walk,
      step: steps[i],
    },
    carry: { steps, files },
  };
}

const NAMED_FN = /^(\s*)(?:[\w$]+\.)+([\w$]+)\s*=\s*(async\s+)?function\s*\*?\s*[\w$]*\s*\(/;

/** the notes on the lines from `at` on, about as many as a card shows, with the comment just above them */
function notesHere(text, at, lang) {
  const lines = String(text || '').split('\n');
  let top = at - 1;
  while (top > 0 && at - top < 30 && /^\s*(\/\/|\/?\*|#)/.test(lines[top - 1])) top--;
  // (`res.cookie = function (…)` makes cookie, said the way a plain function is)
  const part = lines
    .slice(top, at + 14)
    .map((l) => l.replace(NAMED_FN, (_, sp, name, wait) => `${sp}${wait || ''}function ${name}(`));
  return walkFile(part.join('\n'), lang)
    .filter((n) => n.label !== 'Brings in' && n.from + top >= at)
    .map((n) => ({ ...n, from: n.from + top, ...(n.to ? { to: n.to + top } : {}) }));
}

/** a file, at a line or where its main thing is defined, with notes read from its code (`most`: only the nearest) */
function explain(project, p, text, line, most = 40) {
  const file = project.facts.files.find((f) => f.p === p);
  const at = line || defLine(text, p, 'main') || firstCode(text);
  const lang = file?.lang || core.langOf?.(p);
  // (a file's notes name each kind of thing once, where it first shows up, so the part being looked at is
  // read for itself too, and its notes come before the rest)
  const here = notesHere(text, at, lang);
  let notes = [
    ...here,
    ...walkFile(text.slice(0, 400_000), lang).filter((n) => !here.some((x) => x.from === n.from)),
  ]
    .slice(0, 40)
    .sort((a, b) => a.from - b.from);
  if (notes.length > most)
    notes = [...notes]
      .sort((a, b) => Math.abs(a.from - at) - Math.abs(b.from - at))
      .slice(0, most)
      .sort((a, b) => a.from - b.from);
  return {
    kind: 'explain_file',
    repo: project.full,
    p,
    lang: file?.lang || null,
    lines: String(text).split('\n').length,
    used: file?.used || 0,
    line: at,
    code: excerptAt(text, at, 4, 14),
    role: roleOf(file),
    notes: notes.map((n) => ({
      from: n.from,
      to: n.to,
      label: n.label,
      text: n.text,
      eli5: eli5.notePicture(n),
    })),
    url: `${SITE}/try/?repo=${project.full}&file=${encodeURIComponent(p)}&line=${at}`,
  };
}

/** what was meant by a path: "./lib/a.js", "lib/a.js:36", "lib/a.js#L36", or the file's address on GitHub */
export function pathOf(said, line) {
  const raw = typeof said === 'string' ? said.trim().replace(/^[`'"]+|[`'"]+$/g, '') : '';
  const [, p, at] = /^(.*?)(?:(?::|#L)(\d+)(?:[:-]L?\d+)?)?$/s.exec(raw);
  return {
    p: p
      .replace(/^https?:\/\/github\.com\/[^/]+\/[^/]+\/(?:blob|raw)\/[^/]+\//, '')
      .replace(/^(?:\.?\/)+/, ''),
    line: Math.floor(Number(line)) || Number(at) || 0,
  };
}

/** one file of a project, at a line */
export async function explainFile(full, path, askedLine) {
  const { p: asked, line } = pathOf(path, askedLine);
  if (!asked)
    throw new BentoError(
      'This needs a file’s path in the project, e.g. "lib/response.js".',
      'nofile',
    );
  const project = await readProject(full);
  let p = asked;
  let text = project.texts.get(p) ?? (await fetchText(project.full, p));
  if (text == null) {
    // (the same path in other letters is the file they meant; the same name elsewhere is worth offering)
    const low = p.toLowerCase();
    const name = low.split('/').pop();
    const same = project.paths.filter((x) => x.toLowerCase() === low);
    if (same.length === 1) {
      p = same[0];
      text = project.texts.get(p) ?? (await fetchText(project.full, p));
    }
    if (text == null) {
      const inside = project.paths.filter((x) =>
        x.toLowerCase().startsWith(`${low.replace(/\/$/, '')}/`),
      );
      const near = inside.length
        ? inside
        : project.paths.filter((x) => x.toLowerCase().split('/').pop() === name);
      const list = near
        .slice(0, 5)
        .map((x) => `\`${x}\``)
        .join(', ');
      throw new BentoError(
        inside.length
          ? `${p} is a folder in ${project.full}. Some of its files: ${list}.`
          : `Couldn’t read ${p} in ${project.full}.${near.length ? ` Did you mean ${list}?` : ''}`,
        'nofile',
      );
    }
  }
  if (text.slice(0, 4000).includes('\0'))
    throw new BentoError(
      `${p} isn’t text (a picture, say), so there’s no code in it to read.`,
      'nofile',
    );
  const last = text.split('\n').length;
  return explain(project, p, text, line >= 1 ? Math.min(line, last) : 0);
}

// (words for things on a screen: those are followed from what's shown to the code behind it)
const ON_SCREEN =
  /\b(button|page|screen|menu|link|form|label|text|icon|colou?rs?|title|heading|header|footer|sidebar|tab|modal|dialog|popup|banner|logo|font|image|dark mode|homepage)\b/i;

/** a place in the code, shown from its own line, with the line inside it that says most about the question */
function placeIn(whole, u) {
  const text = whole.texts.get(u.p);
  const code = excerptAt(text, u.line, 0, 7);
  const shown = u.proof && u.proof.line < code.from + code.lines.length;
  return {
    p: u.p,
    line: u.line,
    name: u.in && u.in !== u.name ? `${u.in}.${u.name}` : u.name,
    code,
    ...(u.proof && !shown ? { proof: u.proof } : {}),
  };
}

/** every use of a name, as an answer: how many, where it's made, the project's own uses first */
function usesAnswer(whole, full, question, named) {
  const { name, made } = named;
  const { list, docs } = usesOf(whole, name);
  const makes = list.filter((x) => x.what === 'makes');
  const uses = list.filter((x) => x.what !== 'makes');
  const own = uses.filter((x) => kindOfFile(x.p) === 'own');
  const top = made[0] || null;
  return {
    status: uses.length ? 'uses' : 'none',
    subject: name,
    uses: {
      name,
      total: list.length,
      used: uses.length,
      files: new Set(uses.map((x) => x.p)).size,
      own: own.length,
      tests: uses.filter((x) => kindOfFile(x.p) === 'tests').length,
      docs,
      made: top ? { p: top.p, line: top.line } : null,
      madeIn: makes.length,
      list: uses.slice(0, 40).map((x) => ({ ...x, kind: kindOfFile(x.p) })),
    },
    // (the card shows the first few with their code)
    found: (own.length ? own : uses)
      .filter((x) => x.what !== 'import' && x.what !== 'comment')
      .slice(0, 3)
      .map((x) => ({ p: x.p, line: x.line, code: excerptAt(whole.texts.get(x.p), x.line, 2, 3) })),
    close: list.length
      ? []
      : closeTo(whole, name).map((u) => ({ name: u.name, p: u.p, line: u.line })),
    url: top
      ? `${SITE}/try/?repo=${full}&file=${encodeURIComponent(top.p)}&line=${top.line}`
      : `${SITE}/try/?repo=${full}`,
  };
}

/** "where is … handled?", "who uses …?": looked up in all of the project's code (ask.js) */
export async function whereToChangeIn(full, question) {
  const base = {
    kind: 'where_to_change',
    repo: full,
    question,
    steps: [],
    change: null,
    matches: [],
    found: [],
  };
  const whole = await wholeOf(full);
  // (GitHub wouldn't hand the whole project over: the files the overview reads, and it says so)
  if (!whole) return { ...(await onScreen(full, question)), read: { part: true } };
  const read = { files: whole.texts.size, part: whole.cut };
  const picture = eli5.wherePicture(phraseOf(question) || question);
  const named = namedIn(whole, question);
  if (named?.uses) return { ...base, picture, read, ...usesAnswer(whole, full, question, named) };
  if (!named && ON_SCREEN.test(question)) {
    const seen = await onScreen(full, question).catch(() => null);
    if (seen?.steps.length) return { ...seen, read: { part: false } };
  }
  const best = named?.made.length ? named.made.slice(0, 8) : placesOf(whole, question);
  const top = best[0];
  return {
    ...base,
    picture,
    read,
    subject: named?.made.length ? named.name : phraseOf(question),
    status: !top
      ? 'none'
      : named?.made.length
        ? 'named'
        : top.cover < 0.4 || top.named < 0.2 || (best.missing?.length && top.named < 0.5)
          ? 'unsure'
          : best[1]?.score > top.score * 0.8
            ? 'close'
            : 'found',
    missing: best.missing || [],
    found: best.slice(0, 3).map((u) => placeIn(whole, u)),
    also: best.slice(3).map((u) => ({ p: u.p, line: u.line, name: u.name })),
    close:
      named && !top
        ? closeTo(whole, named.name).map((u) => ({ name: u.name, p: u.p, line: u.line }))
        : [],
    url: top
      ? `${SITE}/try/?repo=${full}&file=${encodeURIComponent(top.p)}&line=${top.line}`
      : `${SITE}/try/?repo=${full}`,
  };
}

/** from the words on screen to the code behind them (an app), in the files the overview reads */
async function onScreen(full, question) {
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
    picture: eli5.wherePicture(phraseOf(question) || plan.subject),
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

// "where would I change the Sign In button?" → "the Sign In button" (the engine's subject can be one word of it)
const phraseOf = (q) =>
  String(q || '')
    .replace(
      /^\s*(in [\w./-]+,?\s*)?(where|how)\s+(would|could|do|does|can|should)\s+(i|we|you)\s+(change|edit|find|fix|update)\s+/i,
      '',
    )
    .replace(/^\s*where\s+(is|are)\s+/i, '')
    .replace(/\?+\s*$/, '')
    .trim()
    .slice(0, 60);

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
  const today = dailyAt().n;
  // (a day further on, for someone east of this server, where it's tomorrow already)
  if (day.n > today + 1)
    throw new BentoError(`Puzzle #${day.n} isn’t out yet: today’s is #${today}.`, 'nopuzzle');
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
    picture: eli5.puzzlePicture(STATIONS.find((s) => s.id === pz.st)),
    station: STATIONS.find((s) => s.id === pz.st)?.name || null,
    url: n ? shareUrl(day.n) : TODAY_URL,
  };
}
