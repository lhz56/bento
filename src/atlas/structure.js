// The questions about a project that its structure answers, with no AI and no keyword search: where it starts (the
// ranked entries electron/atlas-core.cjs finds), which files to read first, who calls on whom, and what it is. Each
// answer is a few files, each with the reason it was picked, never a paragraph. Facts in, an answer out: the project
// page (questions.js answerFromCode) and the offline benchmark (test/bench.test.mjs) call the same functions.
import { areaOf, projectParts, READS_IMPORTS } from './analyze.js';

/**
 * @typedef {{ p: string, lang?: string | null, lines?: number, used?: number, entry?: boolean, layer?: string,
 *   sub?: string, vendored?: boolean, imp?: number[] }} FileFact
 * @typedef {{ p: string, score: number, tier: string, why: string, whys?: string[], line?: number, fn?: string,
 *   then?: string }} Entry
 * @typedef {{ files: FileFact[], entries?: Entry[], entryConf?: 'sure' | 'likely' | 'unsure', kind?: string,
 *   mainPart?: string, family?: string[], parts?: { dir: string, name: string, kind: string }[], langs?: Record<string, number>,
 *   readOf?: number, readme?: string, sig?: any }} Facts
 * @typedef {{ p: string, why?: string, line?: number, then?: string, note?: string, step?: number }} Found
 * @typedef {'start' | 'first' | 'flow' | 'overview' | 'search'} Intent
 */

// what a question is asking, before any search: the suggested chips send the id itself, typed questions are read
const FIRST =
  /\b(read (it )?first|start reading|begin reading|first files?|files? (to|should i) read|which files? should i (read|open|look at)|where (do|should|can) i (start|begin) (reading|learning|looking)|read in (what|which) order|reading order)\b/i;
const START =
  /\b(where (does|do|is|are) (it|this|that|the)? ?(app|program|project|code|tool|server|library|repo|cli)? ?(start|starts|begin|begins|boot|boots|launch|launches|run|runs|kick)|entry ?points?|main (file|function|entry)|starting point|what runs first|where (is|are) (the )?main|first file (that )?runs|start(s)? (from|with)|where execution)\b/i;
const FLOW =
  /\b(data flow|flow(s)? (through|in)|how does (data|a request|information|it|everything) (flow|move|travel|go)|how (do|does) (the )?(parts|files|pieces|modules|it|they|everything) (fit|connect|work|talk|link) (together|to each other)?|who calls (who|whom)|calls? on|call graph|import graph|dependency graph|what calls what)\b/i;
const OVERVIEW =
  /\b(what (is|does) (this|it|the (project|repo|app|library|tool))|how (does|do) (it|this|the (project|repo|app|library|tool|code)) work|overview|big picture|architecture|how (is|was) (it|this) (built|structured|organi[sz]ed|put together)|tell me about (it|this)|explain (it|this|the project)|summar(y|ise|ize))\b/i;

/** @param {string} question @param {Intent} [intent] @returns {Intent} */
export function intentOf(question, intent) {
  if (intent && ['start', 'first', 'flow', 'overview', 'search'].includes(intent)) return intent;
  const q = String(question || '');
  if (FIRST.test(q)) return 'first';
  if (START.test(q)) return 'start';
  if (FLOW.test(q)) return 'flow';
  if (OVERVIEW.test(q) && !/\b(where|which file|function|line|bug|error)\b/i.test(q))
    return 'overview';
  return 'search';
}

/** the project's own code: not docs, tests, settings or copied-in code @param {FileFact} f */
const own = (f) =>
  !!f.lang && f.sub !== 'docs' && f.sub !== 'tests' && f.layer !== 'support' && !f.vendored;
// (a file that only passes things on, or a drawer of helpers, says less than the files that do the work: flow.js)
const HELPER =
  /^(index|main|mod|lib|utils?|_utils|helpers?|constants?|types?|typings?|errors?|exceptions?|globals?|compat|_compat|version|__version__|__init__|_types|_utils|_compat|internal|shared|polyfills?|env)$/;
const baseOf = (p) => (p.split('/').pop() || '').replace(/\.[^.]+$/, '').toLowerCase();
/** how much a file is the project's real work: used by many, big, not a helper @param {FileFact} f */
// (and the small building blocks a design system or icon set gives every screen: used everywhere, says little)
const ATOM = /(^|\/)(components\/ui|ui\/primitives|primitives|icons?)\/|(^|\/)icons?\.[jt]sx?$/i;
const weight = (f) => {
  if ((f.lines || 0) < 25) return f.lines || 0;
  const w = (f.used || 0) * 1000 + Math.min(f.lines || 0, 3000);
  return HELPER.test(baseOf(f.p)) || ATOM.test(f.p) || /\.d\.ts$/.test(f.p) ? w / 12 : w;
};
/** the project's own files a file leads to through its imports (itself included) @param {FileFact[]} files */
const reachFrom = (files, start) => {
  const at = files.findIndex((f) => f.p === start);
  if (at < 0) return new Set();
  const seen = new Set([at]);
  const queue = [at];
  while (queue.length)
    for (const j of files[queue.pop()].imp || [])
      if (!seen.has(j) && own(files[j])) (seen.add(j), queue.push(j));
  return new Set([...seen].map((j) => files[j].p));
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "3 files use it", "1 file uses it" @param {number} n */
const usedBy = (n) => `${plural(n, 'file')} ${n === 1 ? 'uses' : 'use'} it`;
// folders that hold a project's tooling, examples or copies of other projects, never its own first read
const ASIDE_AREA =
  /^(examples?|samples?|demos?|playgrounds?|sandbox|benchmarks?|bench|benchsuite|perf|profiling|e2e|integration|docs?|website|site|scripts?|devscripts|tools?|tooling|extras?|shell|contrib|deps|vendor|third[-_]?party|fuzz|tests?|test[-_]\w+|testing|fixtures?|templates?|ci|hack|misc|utils?|bin|bundle|packaging|release|install|build|dist)$/i;
const asideArea = (area) => area.split('/').some((seg) => ASIDE_AREA.test(seg));
/**
 * The files a project's own build, test and release scripts run (package.json's scripts other than start and dev),
 * and what those import: its tooling, which a reader can leave for later.
 * @param {Facts} facts @returns {Set<string>}
 */
function toolingOf(facts) {
  const out = new Set();
  const scripts = facts.sig?.scripts || {};
  for (const [key, run] of Object.entries(scripts)) {
    if (/^(start|dev|serve|server|start:server|prepare|postinstall)$/.test(key)) continue;
    // (a file a script runs, named with or without its ending: node lib/main/build-site)
    for (const m of String(run).matchAll(
      /(?:^|\s)(?:node|tsx|ts-node|bun|deno run|python3?)\s+(?:-\S+\s+)*([\w./@-]+)|([\w./@-]+\.(?:[cm]?[jt]s|py))\b/g,
    )) {
      const tok = (m[1] || m[2] || '').replace(/^\.\//, '');
      const p = [tok, `${tok}.js`, `${tok}.mjs`, `${tok}.ts`, `${tok}.py`].find((x) =>
        facts.files.some((f) => f.p === x),
      );
      if (!p) continue;
      for (const q of reachFrom(facts.files, p)) out.add(q);
      // (and the files beside it: a folder of build scripts)
      const dir = p.split('/').slice(0, -1).join('/');
      if (dir)
        for (const f of facts.files)
          if (f.p.startsWith(`${dir}/`) && !f.p.slice(dir.length + 1).includes('/')) out.add(f.p);
    }
  }
  // (never what the project itself starts from: a playground script that imports the whole library)
  for (const e of entriesOf(facts).slice(0, 3))
    for (const q of reachFrom(facts.files, e.p)) out.delete(q);
  return out;
}

/** where it starts, ranked; for a monorepo, the main part's first @param {Facts} facts @returns {Entry[]} */
const entriesOf = (facts) => (facts.entries || []).filter((e) => e && e.p);

/**
 * Where does it start? The top one to three files, each with why, the line, and where the real work is.
 * @param {Facts} facts
 * @returns {{ intent: 'start', conf: 'sure' | 'likely' | 'unsure', found: Found[], a: string }}
 */
export function startAnswer(facts) {
  const entries = entriesOf(facts);
  const conf = facts.entryConf || (entries.length ? 'likely' : 'unsure');
  if (!entries.length)
    return {
      intent: 'start',
      conf: 'unsure',
      found: [],
      a: 'Bento couldn’t tell where this one starts: nothing in it says so.',
    };
  // sure: the one file (and the doors of other parts of a monorepo); otherwise up to three possible doors
  const top = entries[0];
  const others = entries.slice(1).filter((e) => e.p !== top.then && e.score >= top.score * 0.45);
  const shown =
    conf === 'sure'
      ? [top]
      : conf === 'likely'
        ? [top, ...others.slice(0, 2)]
        : [
            top,
            ...entries.slice(1).filter((e) => e.p !== top.then && e.score >= top.score * 0.3),
          ].slice(0, 3);
  const found = shown.map((e) => ({
    p: e.p,
    why: e.why,
    ...(e.line ? { line: e.line } : {}),
    ...(e.then ? { then: e.then } : {}),
  }));
  const a =
    conf === 'unsure'
      ? found.length > 1
        ? `**${plural(found.length, 'possible door')}.** Nothing here says for sure where it starts.`
        : '**Maybe here.** Nothing here says for sure where it starts.'
      : found.length > 1
        ? `It starts in **${plural(found.length, 'place')}**.`
        : `It starts **here**${top.then ? ', and the real work is in the next file' : ''}.`;
  return { intent: 'start', conf, found, a };
}

/** the files in the project's main part, or all of them @param {Facts} facts */
const mainFiles = (facts) => {
  const files = facts.files.filter(own);
  const dirs = facts.mainPart ? [facts.mainPart, ...(facts.family || [])] : [];
  const inPart = files.filter((f) => dirs.some((d) => f.p.startsWith(`${d}/`)));
  return inPart.length >= 3 ? inPart : files;
};

/**
 * Which files to read first: where it starts (or where that hands over to), the file the rest leans on most, and
 * the main file of its biggest part.
 * @param {Facts} facts @returns {{ intent: 'first', conf: string, found: Found[], a: string }}
 */
export function firstAnswer(facts) {
  const entries = entriesOf(facts);
  const tooling = toolingOf(facts);
  // (a build script or a stylesheet is never where to start reading a project written in something else)
  const lang = main(facts);
  const files = mainFiles(facts).filter(
    (f) =>
      !tooling.has(f.p) &&
      !asideArea(areaOf(f.p)) &&
      (!lang || !['HTML', 'CSS', 'Shell', 'SQL'].includes(f.lang || '')),
  );
  const byPath = new Map(facts.files.map((f) => [f.p, f]));
  /** @type {Found[]} */
  const found = [];
  const has = (p) => found.some((f) => f.p === p);
  const top = entries[0];
  const start = top ? (top.then && byPath.has(top.then) ? top.then : top.p) : null;
  if (top && start)
    found.push({ p: start, why: start === top.p ? 'where it starts' : 'where its work starts' });
  // the file the most others lean on that isn't a drawer of helpers: among what the start leads to, when it leads
  // to enough of the project to say
  const reach = start ? reachFrom(facts.files, start) : new Set();
  // (what the start leads to comes first among equals)
  const hubs = [...files].sort(
    (a, b) => weight(b) * (reach.has(b.p) ? 1.5 : 1) - weight(a) * (reach.has(a.p) ? 1.5 : 1),
  );
  const hub = hubs.find((f) => !has(f.p) && !HELPER.test(baseOf(f.p)) && !ATOM.test(f.p));
  if (hub)
    found.push({
      p: hub.p,
      why: (hub.used || 0) > 1 ? usedBy(hub.used || 0) : 'the biggest piece of work',
    });
  // the biggest part not read yet: where it starts if it says (a package's own entry), else its main file
  // (a monorepo: its other packages, the ones it publishes or runs; one main package: the parts inside it)
  const mono = facts.kind === 'monorepo';
  const listed = new Set((facts.parts || []).map((x) => x.dir));
  const parts = projectParts({ ...facts, files: mono ? facts.files.filter(own) : files }, 6, {
    top: true,
  }).filter((part) => !mono || listed.has(part.area) || !listed.size);
  for (const part of parts) {
    if (found.length >= 3) break;
    if (part.files < 2 || asideArea(part.area) || found.some((f) => areaOf(f.p) === part.area))
      continue;
    const door = entries.find((e) => areaOf(e.p) === part.area && e.tier === 'A' && !has(e.p));
    const inPart = files.filter((f) => areaOf(f.p) === part.area && !has(f.p));
    const best =
      door ||
      inPart
        .filter((f) => !HELPER.test(baseOf(f.p)) && !ATOM.test(f.p))
        .sort((a, b) => weight(b) - weight(a))[0];
    if (best)
      found.push({
        p: best.p,
        why: door
          ? `where ${part.area}/ starts`
          : `the main file of ${part.area === '.' ? 'the top folder' : `${part.area}/`}`,
      });
  }
  for (const f of hubs) {
    if (found.length >= 3) break;
    if (!has(f.p) && weight(f) > 0 && !HELPER.test(baseOf(f.p)) && !ATOM.test(f.p))
      found.push({ p: f.p, why: usedBy(f.used || 0) });
  }
  return {
    intent: 'first',
    conf: facts.entryConf || 'likely',
    found: found.slice(0, 3),
    a: found.length ? 'Read these, in this order.' : 'There’s no code here Bento can put in order.',
  };
}

// the languages whose imports say who calls on whom (C's includes only point at headers: not a path to follow)
const TRACES = new Set([...READS_IMPORTS, 'Rust']);
const main = (facts) =>
  Object.entries(facts.langs || {})
    .filter(([l]) => !['HTML', 'CSS', 'Shell', 'SQL'].includes(l))
    .sort((a, b) => b[1] - a[1])[0]?.[0] || '';
const LAYER_ORDER = { server: 0, ui: 1, logic: 2, data: 3 };

/**
 * Who calls on whom: the strongest path of 3 to 5 files by imports, from where it starts through its doors, its
 * work and its data. When Bento can't read this language's imports, it says so and shows the parts instead.
 * @param {Facts} facts
 * @returns {{ intent: 'flow', conf: string, chain: string[], found: Found[], a: string }}
 */
export function flowAnswer(facts) {
  const files = facts.files;
  const entries = entriesOf(facts);
  const lang = main(facts);
  const parts = () =>
    projectParts(facts, 4, { top: true }).map((part) => ({
      p: part.top.p,
      why: `${part.area === '.' ? 'top folder' : `${part.area}/`} · ${plural(part.files, 'file')}`,
    }));
  if (!TRACES.has(lang) || !entries.length)
    return {
      intent: 'flow',
      conf: 'unsure',
      chain: [],
      found: parts(),
      a: TRACES.has(lang)
        ? 'Bento can’t tell where this starts, so it can’t trace who calls on whom. These are its main parts.'
        : `Bento can’t trace who calls on whom in ${lang || 'this language'} yet. These are its main parts.`,
    };
  const idx = new Map(files.map((f, i) => [f.p, i]));
  const tooling = toolingOf(facts);
  const fit = (j) =>
    own(files[j]) &&
    !tooling.has(files[j].p) &&
    !asideArea(areaOf(files[j].p)) &&
    !/\.(css|scss|json|d\.ts)$/.test(files[j].p);
  /** from one file, each step the file it imports that does the most work, going deeper into the layers */
  const walk = (from) => {
    let at = from;
    const chain = at == null ? [] : [at];
    const seen = new Set(chain);
    while (at != null && chain.length < 5) {
      const here = files[at];
      const next = (here.imp || [])
        .filter((j) => !seen.has(j) && fit(j))
        .map((j) => {
          const f = files[j];
          const deeper = (LAYER_ORDER[f.layer] ?? 2) >= (LAYER_ORDER[here.layer] ?? 2) ? 1.3 : 1;
          // (a file that imports more of the project leads further)
          const onward =
            1 + Math.min(1, (f.imp || []).filter((k) => !seen.has(k) && fit(k)).length / 4);
          return { j, w: (weight(f) + 50) * deeper * onward };
        })
        .sort((a, b) => b.w - a.w)[0];
      if (!next) break;
      chain.push(next.j);
      seen.add(next.j);
      at = next.j;
    }
    return chain;
  };
  // from where it starts (or where that hands over); if that leads nowhere (a Django manage.py, which names its
  // settings in a string), from the file nothing imports that leads to the most of the project
  const top = entries[0];
  let chain = walk(idx.get(top.p));
  if (chain.length < 3) {
    const roots = files
      .map((f, j) => j)
      .filter((j) => fit(j) && !(files[j].used || 0))
      .map((j) => ({ j, n: reachFrom(files, files[j].p).size }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5);
    for (const r of roots) {
      const c = walk(r.j);
      if (c.length > chain.length) chain = c;
      if (chain.length >= 4) break;
    }
  }
  if (chain.length < 3)
    return {
      intent: 'flow',
      conf: 'unsure',
      chain: [],
      found: parts(),
      a: 'Its files don’t import each other enough to trace who calls on whom. These are its main parts.',
    };
  const ps = chain.map((j) => files[j].p);
  const fromStart = ps[0] === top.p;
  return {
    intent: 'flow',
    conf: facts.entryConf === 'sure' ? 'likely' : facts.entryConf || 'likely',
    chain: ps,
    found: ps.map((p, i) => ({
      p,
      step: i + 1,
      why:
        i === 0
          ? fromStart
            ? 'starts here'
            : 'nothing imports it'
          : `${baseOf(ps[i - 1])} calls on it`,
    })),
    a: fromStart
      ? 'Who calls on whom, from where it starts. Each file imports the next.'
      : 'Who calls on whom. Each file imports the next.',
  };
}

/**
 * What is it? Its description, what it's built with, where it starts and its main parts.
 * @param {Facts} facts @param {{ description?: string | null }} [meta] @param {string[]} [tools] names
 * @returns {{ intent: 'overview', conf: string, found: Found[], a: string }}
 */
export function overviewAnswer(facts, meta = {}, tools = []) {
  const KIND = {
    app: 'an app',
    cli: 'a command-line tool',
    lib: 'a library',
    monorepo: 'several projects in one repo',
  };
  const said =
    meta?.description ||
    facts.sig?.pkgDesc ||
    String(facts.readme || '')
      .replace(/^[\s\S]*?\n(?=[A-Za-z])/, '')
      .split(/(?<=\.)\s/)[0]
      ?.slice(0, 160) ||
    '';
  const top = entriesOf(facts)[0];
  const parts = projectParts(facts, 4, { top: true }).filter((part) => part.top?.p !== top?.p);
  /** @type {Found[]} */
  const found = [
    ...(top ? [{ p: top.p, why: 'where it starts', ...(top.line ? { line: top.line } : {}) }] : []),
    ...parts.slice(0, 3).map((part) => ({
      p: part.top.p,
      why: `${part.area === '.' ? 'top folder' : `${part.area}/`} · ${plural(part.files, 'file')}`,
    })),
  ];
  const kind = KIND[facts.kind || ''];
  const lines = [
    said && `**${said.replace(/\s+/g, ' ').trim()}**`,
    [kind && `It’s ${kind}`, tools.length && `built with ${tools.slice(0, 3).join(', ')}`]
      .filter(Boolean)
      .join(', '),
  ].filter(Boolean);
  return {
    intent: 'overview',
    conf: facts.entryConf || 'likely',
    found,
    a: `${lines.join('\n\n')}${lines.length ? '.' : ''}`.replace(/\.\.$/, '.') || 'Its main parts:',
  };
}
