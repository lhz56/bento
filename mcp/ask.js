// Answers a question about a project's code by looking it up in all of it, with no AI: who uses a name (every line, not
// a guess), where a named thing is made, and where something is handled ("how are redirects followed?"). It reads the
// question's words, finds every function and class in the project, and ranks them by their name, their author's own
// comment above them, and what they do. When little of the question is found, it says it isn't sure.
import { isCode } from './whole.js';

// ------------------------------------------------------------------ what's in a file: its functions and classes
const EXT = (p) => p.slice(p.lastIndexOf('.') + 1).toLowerCase();
const FAMILY = {
  Python: ['py', 'pyi'],
  JavaScript: ['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'mts', 'cts', 'vue', 'svelte'],
  Go: ['go'],
  Rust: ['rs'],
  C: ['c', 'h', 'cc', 'cpp', 'cxx', 'hh', 'hpp'],
  'C#': ['cs'],
  Java: ['java', 'kt', 'kts', 'scala'],
  Ruby: ['rb', 'erb'],
  PHP: ['php'],
  Swift: ['swift'],
  Elixir: ['ex', 'exs'],
  Lua: ['lua'],
  Shell: ['sh'],
  Dart: ['dart'],
};
const FAM = Object.fromEntries(Object.entries(FAMILY).flatMap(([f, xs]) => xs.map((x) => [x, f])));
export const family = (p) => FAM[EXT(p)] || null;
/** GitHub's name for a language → the family its files are in (TypeScript and JavaScript are one) */
export const familyOf = (lang) =>
  FAMILY[lang]
    ? lang
    : ({
        TypeScript: 'JavaScript',
        Vue: 'JavaScript',
        Svelte: 'JavaScript',
        'C++': 'C',
        Kotlin: 'Java',
        Scala: 'Java',
      }[lang] ?? null);

const MODS =
  '(?:(?:export|default|declare|public|private|protected|internal|static|final|abstract|override|async|virtual|sealed|readonly|synchronized|native|suspend|open|inline|get|set|unsafe|extern|partial)\\s+)*';
const NOT_NAMES = new Set(
  'if for while switch catch return function else do try with match when unless until elsif await yield typeof new throw super constructor sizeof assert require import describe it test expect beforeEach afterEach before after foreach lock using'.split(
    ' ',
  ),
);
// each: [pattern, which kind it is]; the name is the group called n
const DEFS = {
  Python: [
    [/^(?<i>\s*)(?:async\s+)?def\s+(?<n>\w+)/, 'fn'],
    [/^(?<i>\s*)class\s+(?<n>\w+)/, 'class'],
    [/^(?<i>)(?<n>[A-Z][A-Z0-9_]{2,})\s*(?::[^=]+)?=/, 'value'],
  ],
  JavaScript: [
    [new RegExp(`^(?<i>\\s*)${MODS}function\\s*\\*?\\s*(?<n>[\\w$]+)`), 'fn'],
    [new RegExp(`^(?<i>\\s*)${MODS}class\\s+(?<n>[\\w$]+)`), 'class'],
    [
      /^(?<i>\s*)(?:export\s+)?(?:const|let|var)\s+(?<n>[\w$]+)\s*(?::[^=]+(?:=>[^=]+)?)?=\s*(?:async\s*)?(?:function\b|\(|<|[\w$]+\s*=>|(?:React\.)?(?:memo|forwardRef|useCallback|withRoute)\b)/,
      'fn',
    ],
    [/^(?<i>\s*)(?:export\s+)?const\s+(?<n>[\w$]+)\s*(?::[^=]+)?=/, 'value'],
    [
      /^(?<i>\s*)[\w$]+(?:\.[\w$]+)*\.(?<n>[\w$]+)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>)/,
      'fn',
    ],
    [
      /^(?<i>\s+)(?<n>[\w$]+)\s*[:=]\s*(?:async\s*)?(?:function\b|(?:\([^)]*\)|[\w$]+)\s*(?::[^=]+)?=>|\($)/,
      'fn',
    ],
    [
      new RegExp(
        `^(?<i>\\s+)${MODS}\\*?#?(?<n>[\\w$]+)\\s*(?:<[^>]*>)?\\((?:.*\\{\\s*$|\\s*$|[^;]*,\\s*$)`,
      ),
      'fn',
    ],
    [/^(?<i>\s*)(?:export\s+)?(?:interface|type|enum)\s+(?<n>[\w$]+)/, 'shape'],
  ],
  Go: [
    [/^(?<i>)func\s+(?:\([^)]*\)\s*)?(?<n>\w+)/, 'fn'],
    [/^(?<i>)type\s+(?<n>\w+)/, 'class'],
  ],
  Rust: [
    [
      /^(?<i>\s*)(?:pub(?:\([^)]*\))?\s+)?(?:const\s+|async\s+|unsafe\s+|extern\s+"C"\s+)*fn\s+(?<n>\w+)/,
      'fn',
    ],
    [/^(?<i>\s*)(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|union)\s+(?<n>\w+)/, 'class'],
    [/^(?<i>\s*)macro_rules!\s+(?<n>\w+)/, 'fn'],
  ],
  C: [
    [/^(?<i>)(?:[A-Za-z_][\w:<>,*&]*[\s*&]+)+(?:\w+::)*(?<n>~?\w+)\s*\([^;]*$/, 'fn'],
    [/^(?<i>\s*)(?:typedef\s+)?(?:struct|class|enum)\s+(?<n>\w+)\s*[^;]*\{/, 'class'],
  ],
  Java: [
    [
      new RegExp(
        `^(?<i>\\s*)${MODS}(?:data\\s+|case\\s+)?(?:class|interface|enum|record|object|trait)\\s+(?<n>\\w+)`,
      ),
      'class',
    ],
    [/^(?<i>\s*)(?:[\w@]+\s+)*(?:fun|def)\s+(?:<[^>]*>\s*)?(?:\w+\.)?(?<n>\w+)/, 'fn'],
    [
      new RegExp(
        `^(?<i>\\s+)${MODS}(?:<[^>]+>\\s*)?[\\w<>\\[\\],.? ]+\\s+(?<n>\\w+)\\s*\\([^;=]*$`,
      ),
      'fn',
    ],
  ],
  Ruby: [
    [/^(?<i>\s*)def\s+(?:self\.)?(?<n>\w+[!?=]?)/, 'fn'],
    [/^(?<i>\s*)(?:class|module)\s+(?:\w+::)*(?<n>\w+)/, 'class'],
  ],
  PHP: [
    [new RegExp(`^(?<i>\\s*)${MODS}function\\s+&?(?<n>\\w+)`), 'fn'],
    [/^(?<i>\s*)(?:abstract\s+|final\s+)*(?:class|interface|trait|enum)\s+(?<n>\w+)/, 'class'],
  ],
  Swift: [
    [new RegExp(`^(?<i>\\s*)${MODS}func\\s+(?<n>\\w+)`), 'fn'],
    [
      new RegExp(`^(?<i>\\s*)${MODS}(?:class|struct|enum|protocol|extension|actor)\\s+(?<n>\\w+)`),
      'class',
    ],
  ],
  Elixir: [
    [/^(?<i>\s*)defp?\s+(?<n>\w+[!?]?)/, 'fn'],
    [/^(?<i>\s*)defmodule\s+(?:\w+\.)*(?<n>\w+)/, 'class'],
  ],
  Lua: [[/^(?<i>\s*)(?:local\s+)?function\s+(?:[\w]+[.:])*(?<n>\w+)/, 'fn']],
  Shell: [[/^(?<i>\s*)(?:function\s+)?(?<n>[\w-]+)\s*\(\)\s*\{/, 'fn']],
  Dart: [[/^(?<i>\s*)(?:abstract\s+)?(?:class|mixin|enum)\s+(?<n>\w+)/, 'class']],
};
DEFS['C#'] = DEFS.Java;

const COMMENT = /^\s*(\/\/|\/?\*|#(?!include|define|if|endif|else)|--|<!--|"""|''')/;
const ABOVE = /^\s*(\/\/|\/?\*|#(?!include|define|if|endif|else)|--|@\w)/;
const FILE_UNITS = new WeakMap();

/** the functions and classes of a file, in order, each with where it ends and the comment above it */
function unitsOf(whole, p) {
  let kept = FILE_UNITS.get(whole);
  if (!kept) FILE_UNITS.set(whole, (kept = new Map()));
  if (kept.has(p)) return kept.get(p);
  const lines = whole.texts.get(p).split('\n');
  const fam = family(p);
  const out = [];
  const rules = DEFS[fam] || [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length > 400 || !l.trim() || COMMENT.test(l)) continue;
    for (const [re, kind] of rules) {
      const m = re.exec(l);
      if (!m) continue;
      const name = m.groups.n;
      if (NOT_NAMES.has(name)) continue;
      const indent = m.groups.i.length;
      // (a call spread over lines looks like a method: a method's brackets end by opening its body)
      if (
        kind === 'fn' &&
        (fam === 'JavaScript' || fam === 'C' || fam === 'Java' || fam === 'C#')
      ) {
        if (!/\bfunction\b|=>|\b(fun|def)\b/.test(l) && !opensBody(lines, i, fam)) continue;
      }
      out.push({ p, line: i + 1, name, kind, indent });
      break;
    }
  }
  const outer = [];
  out.forEach((u) => {
    while (outer.length && outer.at(-1).indent >= u.indent) outer.pop();
    u.in = outer.findLast((x) => x.kind === 'class')?.name || null;
    // (a helper inside another function is a part of that one; a line of a type only describes)
    u.within =
      outer.at(-1)?.kind === 'fn' ? 'fn' : outer.some((x) => x.kind === 'shape') ? 'shape' : null;
    if (u.kind !== 'value') outer.push(u);
  });
  out.forEach((u, i) => {
    let j = i + 1;
    while (j < out.length && out[j].indent > u.indent) j++;
    const next = out[j]?.line ? out[j].line - 1 : lines.length;
    u.end = Math.min(next, u.line + 400);
    // (a class is what it's called and what's said about it; its functions speak for themselves)
    u.bodyEnd = u.kind === 'class' && out[i + 1] ? Math.min(u.end, out[i + 1].line) : u.end;
    let top = u.line - 1;
    while (top > 0 && u.line - top < 25 && ABOVE.test(lines[top - 1])) top--;
    u.top = top;
  });
  const file = { lines, units: out };
  kept.set(p, file);
  return file;
}

function opensBody(lines, i, fam) {
  let depth = 0;
  for (let j = i; j < Math.min(lines.length, i + 30); j++) {
    const l = lines[j];
    for (let k = 0; k < l.length; k++) {
      const c = l[k];
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (depth === 0 && c === '{' && (j > i || k > 0)) return true;
      else if (depth === 0 && c === ';') return false;
      else if (depth === 0 && c === ',' && fam !== 'C') return false;
      if (depth < 0) return false;
    }
    if (depth === 0 && j > i && /^\s*\{/.test(lines[j + 1] || '')) return true;
    if (depth === 0 && !/[{(,]\s*$/.test(l) && !/^\s*(\{|throws|where|:)/.test(lines[j + 1] || ''))
      return false;
  }
  return false;
}

// ------------------------------------------------------------------ a question's words
const ASKING = new Set(
  'where would could should can change changes changed how what which when who why is are was were be been being the a an do does done did in on at to of for from with by and or i we you it its this that there here code file files find edit happen happens work works working page thing things handled handle handles handling used uses use using get gets got has have into about my your their turned turn turns worked out figured made make makes notice something someone defined define function method class part place project repo app applied apply'.split(
    ' ',
  ),
);
// words people use for the same thing (each group in one word's place, so any of them counts, a little less)
const SAME = [
  'login signin authenticate auth',
  'logout signout',
  'verify check validate compare',
  'retry backoff attempt',
  'cancel abort',
  'start launch run boot serve listen',
  'stop shutdown close exit terminate',
  'save store persist write',
  'load read',
  'delete remove destroy clear',
  'create make new build add insert generate',
  'add insert append push enqueue',
  'send emit dispatch broadcast publish',
  'error exception failure fail',
  'parse decode',
  'encode stringify serialize dump',
  'config configuration settings options',
  'limit throttle max',
  'hot hmr',
  'websocket ws',
  'route router routing',
  'permission permitted allowed authorize enforce rbac policy access',
  'log logger logging',
  'upload multipart',
  'default defaults fallback',
  'png image picture',
  'undo redo history',
  'encrypt cipher',
  'hash digest',
  'expire expiry ttl',
  'render draw paint template',
  'convert transform',
  'evict evicted eviction',
  'sync synchronize reconcile',
  'params parameters arguments args',
  'dev development',
  'resolve solve',
  'browser client',
  'database db sql',
  'folder directory dir walk',
].map((g) => g.split(' '));

/** a word without its ending, near enough to compare: registered, registers → regist */
function stem(w) {
  let s = w.toLowerCase();
  if (s.length <= 3) return s;
  s = s
    .replace(/'s$/, '')
    .replace(/ies$/, 'ie')
    .replace(/(ss|x|ch|sh)es$/, '$1')
    .replace(/([^s])s$/, '$1');
  if (s.length > 4) s = s.replace(/([a-z]{3})(?:ed|ing)$/, '$1');
  if (s.length > 5)
    s = s
      .replace(/(ization|isation)$/, 'iz')
      .replace(/(ation|ition)$/, '')
      .replace(/(ing|ed|er|or|ion)$/, '');
  if (s.length > 4) s = s.replace(/([^aeiouls])\1$/, '$1').replace(/(ie|y)$/, 'i');
  if (s.length > 3) s = s.replace(/e$/, '');
  return s;
}
const STEMS = new Map();
const stemOf = (w) => {
  let s = STEMS.get(w);
  if (s === undefined) {
    if (STEMS.size > 60_000) STEMS.clear();
    STEMS.set(w, (s = stem(w)));
  }
  return s;
};
/** a name or a line as its words: moveStalledJobs_v2 → move, stalled, jobs, v2 */
const wordsIn = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .match(/[A-Za-z]+|\d{2,}/g) || [];

// (words of the asking that also turn up in names: worth a little, to choose between two)
const LIGHT = new Set([
  'handle',
  'handled',
  'handles',
  'defined',
  'define',
  'registered',
  'applied',
  'used',
]);

function termsOf(question) {
  const clean = question
    .replace(/\bsign(ed|ing|s)?[ -]in\b/gi, 'login')
    .replace(/\blog(ged|ging|s)?[ -]in\b/gi, 'login')
    .replace(/\blog(ged|ging|s)?[ -]out\b/gi, 'logout')
    .replace(/\bshut(s|ting)?[ -]down\b/gi, 'shutdown')
    .replace(/\bweb[ -]sockets?\b/gi, 'websocket')
    .replace(/\blocal storage\b/gi, 'localstorage');
  const all = wordsIn(clean).map((w) => w.toLowerCase());
  let ws = all.filter((w) => !ASKING.has(w) && (w.length > 1 || /\d/.test(w)));
  if (!ws.length) ws = all.filter((w) => w.length > 3);
  if (ws.length < 3) ws.push(...all.filter((w) => LIGHT.has(w) && !ws.includes(w)));
  const seen = new Set();
  return ws
    .map((w) => ({ w, s: stemOf(w) }))
    .filter(({ s }) => !seen.has(s) && seen.add(s))
    .slice(0, 9)
    .map(({ w, s }) => {
      const like = new Set(
        SAME.filter((g) => g.some((x) => stemOf(x) === s))
          .flat()
          .map(stemOf),
      );
      like.delete(s);
      return { w, s, like, light: LIGHT.has(w) && ASKING.has(w), does: /(ed|ing|t|n)$/.test(w) };
    });
}
/** how well a word in the code is this term: 1 the same, a bit less for another word for it */
const isTerm = (t, s) =>
  s === t.s
    ? 1
    : t.like.has(s)
      ? 0.6
      : t.s.length >= 4 && s.length >= 4 && (s.startsWith(t.s) || t.s.startsWith(s))
        ? 0.75
        : 0;

// ------------------------------------------------------------------ which files are the project's own work
const TEST =
  /(^|\/)(tests?|__tests__|specs?|e2e|testing|testdata|fixtures?|mocks?|__mocks__|bench\w*|playground|runtime-tests|\w*TestHelpers?|testFixtures|internalClusterTest|cypress|integration)(\/|$)|[._-](test|spec|bench)s?\.\w+$|(^|\/)(test_[^/]*|conftest)\.py$|Tests?\.(java|php|cs|kt)$/i;
const ASIDE =
  /(^|\/)(docs?|docs?[_-]\w+|\w+-docs|examples?|samples?|demos?|website|scripts?|hack|tools|deps|vendor|third_party|templates?|extras?|stubs|dist|[\w-]*deprecated)(\/|$)|(^|[_-])examples?[_.]/i;
const MADE = /\.(pb|pb\.gw|gen|generated)\.\w+$|(^|\/|_)(generated|zz_generated)|_generated\./i;
// (org/springframework/samples/… is a Java project's own name, not a folder of samples)
const place = (p) => p.replace(/(^|\/)src\/main\/(java|kotlin|scala)\/.*\//, '$1src/main/');
export const kindOfFile = (path, p = place(path)) =>
  TEST.test(p) ? 'tests' : ASIDE.test(p) ? 'aside' : MADE.test(p) ? 'made' : 'own';

/** the language most of the project's own code is in */
function mainFamily(whole) {
  if (whole.main !== undefined) return whole.main;
  const n = {};
  for (const [p, t] of whole.texts) {
    const f = isCode(p) && kindOfFile(p) === 'own' ? family(p) : null;
    if (f) n[f] = (n[f] || 0) + t.length;
  }
  whole.main = Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return whole.main;
}

// ------------------------------------------------------------------ who uses it
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asName = (n) => new RegExp(`(?<![\\w])${esc(n)}(?![\\w])`);

/** every line of the code with a name on it, by what it does there */
export function usesOf(whole, name) {
  const re = asName(name);
  const list = [];
  let docs = 0;
  for (const [p, text] of whole.texts) {
    if (!text.includes(name)) continue;
    const code = isCode(p);
    const lines = text.split('\n');
    const made = code
      ? new Set(
          unitsOf(whole, p)
            .units.filter((u) => u.name === name)
            .map((u) => u.line),
        )
      : null;
    let importing = false;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*(import|from)\b[^;]*[({]\s*$|^\s*(pub\s+)?use\s[^;]*\{\s*$/.test(l))
        importing = true;
      if (re.test(l)) {
        if (!code) docs++;
        else {
          const what = made.has(i + 1)
            ? 'makes'
            : COMMENT.test(l)
              ? 'comment'
              : importing ||
                  /^\s*((import|from|use|pub use|require)\b|#include|export\s*[{*])/.test(l)
                ? 'import'
                : new RegExp(`${esc(name)}\\s*(<[^>]*>)?\\(`).test(l)
                  ? 'call'
                  : 'mention';
          list.push({
            p,
            line: i + 1,
            code: l.trim().slice(0, 160),
            what,
            in: insideOf(whole, p, i + 1),
          });
        }
      }
      if (importing && /[)}]/.test(l) && !/[({]\s*$/.test(l)) importing = false;
    }
  }
  const main = mainFamily(whole);
  const order = { own: 0, made: 2, aside: 3, tests: 4 };
  const rank = (x) => order[kindOfFile(x.p)] + (family(x.p) === main ? 0 : 1);
  const does = { makes: 0, call: 1, mention: 2, import: 3, comment: 4 };
  list.sort(
    (a, b) =>
      rank(a) - rank(b) || does[a.what] - does[b.what] || a.p.localeCompare(b.p) || a.line - b.line,
  );
  return { list, docs };
}

/** the function a line is in, if it's in one */
function insideOf(whole, p, line) {
  const u = unitsOf(whole, p).units.findLast(
    (x) => x.kind === 'fn' && x.line < line && x.end >= line,
  );
  return u ? u.name : null;
}

// ------------------------------------------------------------------ where it's handled
const ASIDE_HEAD = new Set(
  'is has get set can should on record remember with use new test mock fake example print format describe'.split(
    ' ',
  ),
);
const ASIDE_TAIL = new Set(
  'error errors exception options option props config params metric metrics attributes len length size count name names type types interface spec key id hint warning message stats info metadata'.split(
    ' ',
  ),
);
/** the project's functions and classes that best fit the words of a question, best first, each with how sure */
export function placesOf(whole, question) {
  const terms = termsOf(question);
  if (!terms.length) return Object.assign([], { missing: [] });
  const main = mainFamily(whole);
  // ("turn an object into json": a name that says toJson)
  const into = /\b(?:in)?to\s+(?:an?\s+|the\s+)?([a-z]+)\s*\??$/i.exec(question)?.[1];
  const asked = new Set(wordsIn(question).map((w) => stemOf(w.toLowerCase())));
  const wantsTests = /\btests?\b/i.test(question);
  // 1. the files with any of its words, and how common each word is
  const files = [];
  const inFiles = terms.map(() => 0);
  let total = 0;
  const find = terms.map((t) => {
    const all = [t.s, ...t.like].filter((x) => x.length > 1).map(esc);
    return new RegExp(all.join('|'), 'i');
  });
  for (const [p, text] of whole.texts) {
    if (!isCode(p)) continue;
    total++;
    const has = find.map((re) => re.test(text) || re.test(p));
    has.forEach((h, i) => h && inFiles[i]++);
    const n = has.filter(Boolean).length;
    if (n) files.push({ p, n });
  }
  const weight = inFiles.map(
    (n, i) => (Math.log(1 + (total + 1) / (n + 0.5)) + 0.3) * (terms[i].light ? 0.35 : 1),
  );
  const allWeight = weight.reduce((a, b) => a + b, 0);
  // (a big project: the files with most of its words, and those named after them)
  files.sort(
    (a, b) => b.n - a.n || Number(kindOfFile(b.p) === 'own') - Number(kindOfFile(a.p) === 'own'),
  );
  const out = [];
  for (const { p } of files.slice(0, 1500)) {
    const kind = kindOfFile(p);
    if (kind === 'tests' && !wantsTests) continue;
    const { lines, units } = unitsOf(whole, p);
    const pathWords = wordsIn(p.replace(/\.\w+$/, '')).map((w) => stemOf(w.toLowerCase()));
    const fileWords = wordsIn(
      p
        .split('/')
        .pop()
        .replace(/\.\w+$/, ''),
    ).map((w) => stemOf(w.toLowerCase()));
    const penalty =
      (kind === 'own' ? 1 : kind === 'tests' ? 0.8 : kind === 'made' ? 0.25 : 0.35) *
      (family(p) === main ? 1 : 0.4) *
      (/\.(h|hpp|hh|d\.ts|pyi)$/.test(p) ? 0.4 : 1);
    const score = terms.map(() => 0);
    // (a file with no functions of its own, a script say, is one thing itself)
    const list = units.length
      ? units
      : [
          {
            p,
            line: firstLine(lines),
            name: p
              .split('/')
              .pop()
              .replace(/\.\w+$/, ''),
            kind: 'file',
            top: 0,
            end: Math.min(lines.length, 300),
            bodyEnd: Math.min(lines.length, 300),
            in: null,
          },
        ];
    for (const u of list) {
      if (u.within === 'shape' || (u.within && u.kind === 'value')) continue;
      const nameWords = wordsIn(u.name).map((w) => stemOf(w.toLowerCase()));
      const inWords = u.in ? wordsIn(u.in).map((w) => stemOf(w.toLowerCase())) : [];
      const doc = lines.slice(u.top, u.line - 1).join(' ') + docstring(lines, u);
      const docWords = wordsIn(doc.slice(0, 1200)).map((w) => stemOf(w.toLowerCase()));
      const body = lines.slice(u.line - 1, u.bodyEnd);
      const bodyWords = wordsIn(body.join('\n').slice(0, 12_000)).map((w) =>
        stemOf(w.toLowerCase()),
      );
      const long = 1 + bodyWords.length / 250;
      let got = 0;
      let named = 0;
      terms.forEach((t, i) => {
        const best = (ws) => ws.reduce((m, s) => Math.max(m, isTerm(t, s)), 0);
        const inName = best(nameWords);
        const inDoc = best(docWords.slice(0, 40)) || best(docWords) * 0.6;
        const near = Math.max(best(inWords) * 0.8, best(fileWords) * 0.8, best(pathWords) * 0.45);
        let n = 0;
        for (const s of bodyWords) n += isTerm(t, s);
        const inBody = n / (n + 1.5 * long);
        const x = inName * 3 + inDoc * 1.3 + near * 1.3 + inBody * 1.2;
        score[i] = x;
        named += inName * weight[i];
        got +=
          weight[i] * Math.min(1, Math.max(inName, inDoc * 0.9, near * 0.9, Math.min(1, n) * 0.6));
      });
      const sum = score.reduce((a, x, i) => a + x * weight[i], 0) / allWeight;
      const cover = got / allWeight;
      if (cover < 0.25) continue;
      // (a name that says just this, and little else, is what was asked about)
      const tidy = nameWords.length
        ? nameWords.filter((s) => fileWords.includes(s) || terms.some((t) => isTerm(t, s))).length /
          nameWords.length
        : 0;
      // what it's called says what it's for: a check, a getter, an error or a list of options isn't where it happens
      const raw = wordsIn(u.name).map((w) => w.toLowerCase());
      const [head, tail] = [raw[0], raw.at(-1)];
      let part = u.within === 'fn' ? 0.6 : 1;
      if (raw.includes('is') && !asked.has('is')) part *= 0.65;
      if (ASIDE_HEAD.has(head) && !asked.has(stemOf(head))) part *= 0.65;
      if (raw.length > 1 && ASIDE_TAIL.has(tail) && !asked.has(stemOf(tail))) part *= 0.6;
      if (terms.some((t) => t.does && head && isTerm(t, stemOf(head)) >= 0.6)) part *= 1.2;
      if (into && raw.length > 1 && raw[0] === 'to' && raw[1] === into.toLowerCase()) part *= 2;
      // (only promised here, made elsewhere: a line in an interface)
      if (
        u.kind === 'fn' &&
        u.end - u.line < 12 &&
        /;\s*$/.test(lines[u.line - 1]) &&
        !/[{=]/.test(lines[u.line - 1])
      )
        part *= 0.3;
      const shape = { fn: 1, class: 0.9, value: 0.6, shape: 0.45, file: 0.7 }[u.kind];
      const size = u.end - u.line + 1;
      const tiny =
        u.kind !== 'fn' ? 1 : size < 5 ? 0.75 : 1 + 0.06 * Math.log2(Math.min(size, 80) / 5);
      out.push({
        ...u,
        score:
          sum *
          cover ** 1.3 *
          (0.6 + 0.9 * tidy * (named / allWeight)) *
          penalty *
          shape *
          tiny *
          part,
        cover,
        named: named / allWeight,
      });
    }
  }
  // (words of the question that no line of the code has: worth saying)
  const missing = terms.filter((t, i) => !t.light && !inFiles[i]).map((t) => t.w);
  out.sort((a, b) => b.score - a.score || a.line - b.line);
  // (what the rest of the project leans on is more likely the place than something nobody calls)
  const near = out.slice(0, 80);
  const calls = leanedOn(whole, new Set(near.map((u) => u.name)));
  for (const u of near) u.score *= 1 + 0.14 * Math.log2(1 + Math.min(60, calls.get(u.name) || 0));
  out.sort((a, b) => b.score - a.score || a.line - b.line);
  // (one of each: not every copy of a name, nor four from one file)
  const seen = new Map();
  const picked = [];
  for (const u of out) {
    const key = `${u.p} ${u.name}`;
    const inFile = seen.get(u.p) || 0;
    if (seen.has(key) || inFile >= 3) continue;
    seen.set(key, 1).set(u.p, inFile + 1);
    picked.push({ ...u, proof: proofLine(whole, u, terms) });
    if (picked.length >= 8) break;
  }
  return Object.assign(picked, { missing });
}

/** how many files of the project's own code name each of these (besides making it) */
function leanedOn(whole, names) {
  const n = new Map();
  const all = [...names].filter((x) => x.length > 2).sort((a, b) => b.length - a.length);
  if (!all.length) return n;
  const re = new RegExp(`(?<![\\w$])(?:${all.map(esc).join('|')})(?![\\w$])`, 'g');
  for (const [p, text] of whole.texts) {
    if (!isCode(p) || kindOfFile(p) !== 'own') continue;
    const here = new Set(text.match(re));
    for (const x of here) n.set(x, (n.get(x) || 0) + 1);
  }
  return n;
}

const firstLine = (lines) => {
  const i = lines.findIndex((l) => l.trim() && !COMMENT.test(l));
  return i < 0 ? 1 : i + 1;
};
function docstring(lines, u) {
  const at = lines.slice(u.line, u.line + 12).findIndex((l) => /^\s*[rub]*("""|''')/.test(l));
  return at < 0 ? '' : ` ${lines.slice(u.line + at, u.line + at + 6).join(' ')}`;
}
/** the line inside it that says most about the question, when it's further in than what's shown */
function proofLine(whole, u, terms) {
  const { lines } = unitsOf(whole, u.p);
  let best = null;
  for (let i = u.line; i < u.bodyEnd; i++) {
    const l = lines[i];
    if (!l || !l.trim() || COMMENT.test(l) || l.length > 300) continue;
    const ws = wordsIn(l).map((w) => stemOf(w.toLowerCase()));
    const n = terms.reduce((a, t) => a + Math.max(0, ...ws.map((s) => isTerm(t, s))), 0);
    if (n >= 1 && (!best || n > best.n)) best = { n, line: i + 1, code: l.trim().slice(0, 160) };
  }
  return best && { line: best.line, code: best.code };
}

// ------------------------------------------------------------------ what's being asked
const LOOKS_CODED = /^(?=.*[a-z])(?=.*[A-Z_.$])[A-Za-z_$][\w$]*(?:[.:]+[\w$]+)*[!?]?$/;
/** a name from the code that the question is about, and whether it asks who uses it */
export function namedIn(whole, question) {
  const q = question.trim();
  const uses =
    /\b(who|what|which|where|everywhere|everything|list|show|find|all)\b.*\b(uses?|using|calls?|calling|called|used|callers?|usages?|references?|depends? on|imports?|imported)\b/i.test(
      q,
    ) || /^(uses|usages|callers|references) (of|to)\b/i.test(q);
  const quoted = /[`'"“‘]([\w$.:!?]+?)(?:\(\))?[`'"”’]/.exec(q)?.[1];
  const words = q
    .replace(/[?,]+(\s|$)/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[`'"“‘(]+|(\(\))?[`'"”’).]*$/g, ''));
  let name =
    quoted ||
    words.find(
      (w, i) =>
        (LOOKS_CODED.test(w) && (i > 0 || words.length === 1) && !/^[A-Z][a-z]+$/.test(w)) ||
        /\w\(\)$/.test(q.split(/\s+/)[i] || ''),
    );
  if (!name && uses) {
    // ("who uses retry": a plain word, if something is really called that)
    const last =
      /\b(?:uses?|using|calls?|callers of|references to|usages of|depends? on|imports?)\s+(?:the\s+)?([\w$]+)/i.exec(
        q,
      )?.[1];
    if (last && !ASKING.has(last.toLowerCase())) name = last;
  }
  if (!name) return null;
  const short = name.split(/[.:]+/).pop();
  const plain = !LOOKS_CODED.test(name) && !quoted;
  const made = [];
  for (const [p, text] of whole.texts)
    if (isCode(p) && text.includes(short))
      for (const u of unitsOf(whole, p).units) if (u.name === short) made.push(u);
  if (plain && !made.length) return null;
  const main = mainFamily(whole);
  const order = { own: 0, made: 2, aside: 3, tests: 4 };
  const kinds = { fn: 0, class: 0, value: 1, shape: 2 };
  const owner = name.includes('.') ? name.split(/[.:]+/).at(-2).toLowerCase() : '';
  made.sort(
    (a, b) =>
      order[kindOfFile(a.p)] - order[kindOfFile(b.p)] ||
      Number(family(b.p) === main) - Number(family(a.p) === main) ||
      Number((b.in || '').toLowerCase() === owner) - Number((a.in || '').toLowerCase() === owner) ||
      kinds[a.kind] - kinds[b.kind] ||
      b.end - b.line - (a.end - a.line),
  );
  return { name: short, uses, made };
}

/** names in the code close to one that isn't there */
export function closeTo(whole, name) {
  const want = name.toLowerCase();
  const out = new Map();
  for (const [p, text] of whole.texts) {
    if (!isCode(p) || kindOfFile(p) !== 'own' || !text.toLowerCase().includes(want.slice(0, 5)))
      continue;
    for (const u of unitsOf(whole, p).units) {
      const n = u.name.toLowerCase();
      if (n.length > 4 && (n.includes(want) || want.includes(n))) out.set(u.name, u);
    }
    if (out.size > 20) break;
  }
  return [...out.values()].sort((a, b) => a.name.length - b.name.length).slice(0, 4);
}

// ------------------------------------------------------------------ a walk, from names alone
/**
 * For a project whose files don't say where it starts (a Java or Ruby library): the file named like the project, the
 * one most of its code leans on, and the biggest piece of work. The same kinds of step as the overview's own walk.
 */
const NOT_WALKED = /contrib|\.d\.[cm]?ts$|(^|\/)(evals?|public|Plugins|Examples|Tools|scripts)\//;
export function walkByName(whole, full, start = null) {
  const main = mainFamily(whole);
  const flat = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const files = [...whole.texts]
    .filter(
      ([p]) => isCode(p) && kindOfFile(p) === 'own' && family(p) === main && !NOT_WALKED.test(p),
    )
    .map(([p, text]) => {
      const { units, lines } = unitsOf(whole, p);
      const base = p
        .split('/')
        .pop()
        .replace(/\.\w+$/, '');
      const head =
        units.find((u) => u.kind === 'class' && flat(u.name) === flat(base)) ||
        units.find((u) => u.kind === 'class') ||
        units[0];
      return {
        p,
        text,
        base,
        head,
        lines: lines.length,
        fns: units.filter((u) => u.kind === 'fn').length,
      };
    });
  if (files.length < 3) return [];
  const uses = leanedOn(
    whole,
    new Set(files.filter((f) => f.head && f.head.name.length > 3).map((f) => f.head.name)),
  );
  const used = (f) => (f.head && uses.get(f.head.name)) || 0;
  // (swift-argument-parser is ArgumentParser in its own code)
  const named = full.split('/')[1];
  const repo = [
    named,
    named.replace(/^(swift|go|js|py|php|rb|java)[-_.]|[-_.](swift|go|js|py|php|rb|java|lib)$/i, ''),
  ].map(flat);
  const steps = [];
  const add = (f, kind, why, line) =>
    f &&
    !steps.some((s) => s.p === f.p) &&
    steps.push({ p: f.p, kind, why, line: line || f.head?.line || 1 });
  const door = files
    .filter((f) => repo.includes(flat(f.base)))
    .sort((a, b) => b.lines - a.lines || a.p.length - b.p.length)[0];
  // (nothing named after it: the file its own code says it starts in, or the one the rest leans on most)
  const first = !door && start && files.find((f) => f.p === start.p);
  const lean = !door && !first && [...files].sort((a, b) => used(b) - used(a))[0];
  // (a file of a few lines that only brings others in hands on to the biggest it names)
  const n = (x, w) => `${x.toLocaleString('en-US')} ${w}${x === 1 ? '' : 's'}`;
  if (door)
    add(
      door,
      'door',
      'Start here: it’s named after the project, so it’s where code that uses this comes in.',
    );
  else if (first) add(first, 'door', 'Start here: this is the file that runs first.', start.line);
  else if (lean && used(lean) >= 5)
    add(
      lean,
      'hub',
      `Start here: ${n(used(lean), 'file')} use what this one makes, more than any other.`,
    );
  else return [];
  const biggest = files.filter((f) => f.fns > 3).sort((a, b) => b.lines - a.lines);
  add(
    biggest.find((f) => f.p !== steps[0].p),
    'core',
    '',
  );
  const core = steps[1];
  if (core)
    core.why = `Most of the work is done here: ${n(files.find((f) => f.p === core.p).lines, 'line')}.`;
  const hub = [...files]
    .sort((a, b) => used(b) - used(a))
    .find((f) => used(f) >= 2 && !steps.some((s) => s.p === f.p));
  if (hub) add(hub, 'hub', `${n(used(hub), 'file')} use what this one makes.`);
  for (const f of biggest)
    if (steps.length < 3) add(f, 'core', `Another big piece of the work: ${n(f.lines, 'line')}.`);
  return steps;
}
