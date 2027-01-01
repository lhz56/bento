// What changed, and what mattered, in statements that are true because they were read from the code: a number that
// went from 3 to 10, a check that's gone, a function that now takes one more thing while four callers don't pass it.
// No AI, and nothing is run. Then: which of these did your agent's own summary mention?
import { family, mask, paramNames, symbols } from './symbols.mjs';

const TEST =
  /(^|\/)(__tests__|tests?|test-d|testutils?|specs?|e2e|cypress|__mocks__|fixtures?|testdata)\/|[._-](test|spec|e2e|stories)\.[a-z]+$|(^|\/)tests?\.[a-z]+$|(^|\/)scripts\/(?:smoke|test|check|bench)[-_.]|(^|\/)(test_[^/]*|conftest)\.py$|_test\.(go|py|rb|exs)$/i;
const DOCS = /\.(md|mdx|rst|txt|adoc)$|(^|\/)(docs?|LICENSE|CHANGELOG|AUTHORS)(\/|$)/i;
const LOCK =
  /(^|\/)([\w.-]*-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|uv\.lock|Cargo\.lock|Gemfile\.lock|composer\.lock|go\.sum|Podfile\.lock)$/;
const MADE =
  /(^|\/)(dist|build|out|vendor|third_party|generated|__generated__|\.next)\/|\.(min|bundle|generated)\.[a-z]+$|\.(map|snap)$|_pb2?\.\w+$/;
const STYLE = /\.(css|scss|sass|less)$/;
const DATA = /\.(json|ya?ml|toml|ini|cfg|csv|xml|lock|env\.example|svg)$/i;
export const kindOf = (p) =>
  LOCK.test(p) || MADE.test(p)
    ? 'made'
    : TEST.test(p)
      ? 'test'
      : DOCS.test(p)
        ? 'docs'
        : STYLE.test(p)
          ? 'style'
          : family(p) || /\.(html?|sql|sh|prisma|graphql)$/.test(p)
            ? 'code'
            : DATA.test(p) || /(^|\/)(Dockerfile|Makefile|Procfile)$/.test(p)
              ? 'config'
              : 'other';

const baseName = (p) => p.split('/').pop();
const say = (s) =>
  String(s)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim();
const short = (s, n = 64) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
// (a ` inside one would end it: ˋ looks the same)
const code = (s, n = 64) => `\`${short(String(s).trim().replace(/`/g, 'ˋ'), n)}\``;
const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith('s') ? w : `${w}s`}`;

// a value nobody should see on a screen or in a file of ours
const SECRET =
  /\bsk-(?:ant-|proj-|live-)?[A-Za-z0-9_-]{20,}|\b(?:sk|rk|pk)_live_[A-Za-z0-9]{16,}|\bgh[posur]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{40,}|\bxox[abpr]-[\w-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{35}\b|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}|\bglpat-[\w-]{20,}|\bwhsec_[\w+/=]{20,}|\bSG\.[\w-]{16,}\.[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
const SECRETISH =
  /\b(?:api[_-]?key|secret|token|passw(?:or)?d|private[_-]?key|credential)s?\b["']?\s*[:=]\s*["'`][^"'`\s${]{12,}["'`]/i;
export const holdsSecret = (s) =>
  SECRET.test(s) ||
  (SECRETISH.test(s) &&
    !/example|placeholder|your[_-]|xxxx|test|dummy|changeme|<|process\.env/i.test(s));
export const hide = (s) =>
  holdsSecret(s) ? s.replace(/(["'`])[^"'`]{8,}\1/g, '$1••••••$1').replace(SECRET, '••••••') : s;

// (a number written as a sum is one value: 4 << 20, 7 * 24 * time.Hour, 5 * 60 * 1000)
const TERM = String.raw`(?:\d[\d_]*(?:\.\d+)?|time\.(?:Second|Minute|Hour|Millisecond|Microsecond|Nanosecond))\b`;
const LIT = new RegExp(
  String.raw`(["'\`])((?:\\.|(?!\1).)*)\1|(?<![\w$.])${TERM}(?:\s*(?:\*|<<)\s*${TERM})+|(?<![\w$.])-?\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b|\b(?:true|false|True|False)\b`,
  'g',
);
const literals = (s) =>
  [...s.matchAll(LIT)].map((m) => ({
    v: m[0],
    at: m.index,
    text: m[2],
    // (part of a longer sum: `5 * time.Second / 2` isn't five seconds)
    part:
      /[*/%+-]\s*$/.test(s.slice(0, m.index)) ||
      /^\s*(?:\/(?![/*])|[%*+-])/.test(s.slice(m.index + m[0].length)),
  }));
const bones = (s) => s.replace(LIT, '§').replace(/\s+/g, '').replace(/[;,]$/, '');
/** what a value belongs to: the nearest name before it on its line, or the name of the thing it's in */
const nameBefore = (s, at) => {
  const b = s.slice(0, at);
  // (what it's called comes before what it is: `timeout: int = 5` is timeout, not int)
  const typed =
    /(?:^\s*|[(,]\s*|\b(?:const|let|var|val|mut|static|readonly|private|public|protected|export)\s+)([\w$]+)[?!]?\s*:\s*(?:[^=(),:[\]<>{}]|\[[^\]]*\]|<[^<>]*>)+=\s*["'-]?$/.exec(
      b,
    )?.[1];
  if (typed && !/^(?:default|else|try|finally|case)$/.test(typed)) return typed;
  const m =
    /([\w$.]+)\s*(?:\?\?|\|\|)?\s*(?:===?|!==?|[<>]=?|[:=]|\+=|-=)\s*(?:[\w$.]+\s*\*\s*)?["'(]?$/.exec(
      b,
    ) ||
    /([\w$]+)\(\s*$/.exec(b) ||
    /([\w$.]+)[^\w$]*$/.exec(b);
  const name = m ? m[1].split('.').pop() : '';
  return /^(?:true|false|null|nil|undefined|None|True|False)$/.test(name) ? '' : name;
};

const CHECK =
  /^\s*(?:\}?\s*(?:else\s+)?if|elif|unless|guard|assert\w*|require|invariant|ensure|when)\b/;
// (turning something away: an error, or leaving with nothing. Returning an answer isn't a check, it's the work)
const REFUSES =
  /\b(?:throw|raise|(?<!\.\s*)abort|reject|deny|forbidden|unauthori[sz]ed|redirect|panic!?|exit|assert\w*|invariant)\b|\b40[0-9]\b|\breturn\s*(?:;|$|\}|null\b|undefined\b|false\b|None\b|False\b|nil\b|err\b|''|""|\[\]|\{\s*\}|next\(\s*(?:new|err))/im;
const TURNS_AWAY =
  /\b(?:throw|raise|(?<!\.\s*)abort|reject|deny|forbidden|unauthori[sz]ed|redirect|panic!?|invariant)\b|\b40[0-9]\b|\breturn\s*(?:err\b|fmt\.Errorf|errors\.)/i;
const GUARD_WORD =
  /\b(?:auth\w*|permission\w*|is_?admin|has_?role|owner_?id|is_?owner|sanitiz\w*|validate\w*|verify\w*|verified|csrf\w*|is_?allowed|allowed\(|forbid\w*|signature)\b/i;
const UNFINISHED =
  /\b(?:TODO|FIXME|XXX|HACK)\b|not (?:yet )?implemented|\bplaceholder (?:implementation|data|for)\b|\bmock(?:ed)? (?:data|response)\b|\bstub(?:bed)?\b.*(?:for now|later)|for now,/i;
// (says outright that it doesn't work yet)
const HALF =
  /not (?:yet )?implemented|\bplaceholder\b|\bmock(?:ed)? (?:data|response)\b|\bstub(?:bed)?\b|for now\b|hard-?coded|\bimplement (?:this|me|real|actual)|really |actual(?:ly)? (?:call|send|save)/i;
const CASE =
  /^\s*(?:(?:it|test|specify)(?:\.\w+)*\s*[(`]|(?:async\s+)?def\s+test_|func\s+(?:Test|Fuzz)\w*\(|#\[(?:\w+::)?test\]|@Test\b)/;
const SILENCED =
  /@ts-(?:ignore|nocheck|expect-error)|eslint-disable|# ?noqa|# ?type: ?ignore|#\[allow\(|@SuppressWarnings|\/\/ ?nolint|\bas any\b|biome-ignore|rubocop:disable/;
const SKIP =
  /\b(?:it|test|describe)\.skip\b|\b(?:xit|xtest|xdescribe)\(|@pytest\.mark\.skip\b(?!if)|@unittest\.skip|\bt\.Skip\(|#\[ignore\]|@Disabled\b|@Ignore\b|@(?:module|describe)?tag\s+:?skip\b/;
const EXPECT =
  /\b(?:expect|assert\w*|should)\b\s*[.(!]|\brequire\.[A-Z]\w*\(|^\s*assert\b|\.to(?:Be|Equal|Have|Match|Throw)\w*\(/;
const ROUTE =
  /\b(?:app|router|server|api|r|e|mux|route|blueprint|bp|fastify)\.(get|post|put|patch|delete|GET|POST|PUT|PATCH|DELETE|HandleFunc|Handle|route)\(\s*["'`](\/[^"'`]*)["'`]/;
const DECOR =
  /@(?:app|router|api|bp|blueprint)\.(get|post|put|patch|delete|route)\(\s*["'](\/[^"']*)["']/;
const ENVS =
  /(?:process\.env\.|import\.meta\.env\.|os\.environ(?:\.get)?[([]\s*["']|os\.getenv\(\s*["']|getenv\(\s*["']|Deno\.env\.get\(\s*["']|os\.Getenv\(\s*["']|env::var\(\s*["']|ENV\[["'])([A-Z][A-Z0-9_]{2,})/g;
const REACH_OUT =
  /\bfetch\(\s*["'`](https?:\/\/[^"'`/]+)|\baxios\.\w+\(\s*["'`](https?:\/\/[^"'`/]+)|requests\.\w+\(\s*f?["'](https?:\/\/[^"'/]+)/;
const DESTROY =
  /\b(?:DROP\s+(?:TABLE|COLUMN|DATABASE)|TRUNCATE\s+TABLE|DELETE\s+FROM\s+\w+\s*(?:;|$|["'`]))|\brm\s+-rf\b|\brmtree\(|\bunlinkSync\(|\brmSync\(|\.deleteMany\(\s*(?:\{\s*\})?\s*\)|\bshutil\.rmtree/i;
const JSX_TEXT = />\s*([^<>{}]*[A-Za-z][^<>{}]*?)\s*</;
const UI_ATTR =
  /\b(?:placeholder|title|label|aria-label|alt|heading|message|text|description)\s*[=:]\s*(?:\{\s*)?["'`]([^"'`]{2,})["'`]/;

/** @typedef {{ kind: string, weight: number, title: string, more?: string, p: string, line: number, side: 'now' | 'was',
 *   name?: string, was?: string, now?: string, words?: string[], need?: string[], where?: { p: string, line: number }[] }} Fact */

/** a line with its style taken out: a tool that tidies code changes quotes, semicolons, commas and spaces, not what it does */
const plainOf = (s) =>
  s
    .replace(/["'`]/g, "'")
    .replace(/[;,]\s*$/gm, '')
    .replace(/,(\s*[)\]}])/g, '$1')
    .replace(/\s+/g, '')
    .replace(/^\((.*)\)=>/, '$1=>');
const same = (a, b) => plainOf(a) === plainOf(b) || a.replace(/\s+/g, '') === b.replace(/\s+/g, '');

/** the names a file brings in from outside the project: package → line */
function packages(text, fam) {
  const out = new Map();
  text.split('\n').forEach((s, i) => {
    let m = null;
    if (fam === 'js') m = /(?:from|import|require\()\s*["']([^"'.][^"']*)["']/.exec(s);
    else if (fam === 'py') m = /^\s*(?:from\s+([A-Za-z_]\w*)|import\s+([A-Za-z_]\w*))/.exec(s);
    const v = m && (m[1] || m[2]);
    if (!v || /^(?:node:|@\/|~|#|\$|src\/|virtual:)/.test(v)) return;
    const name = v.startsWith('@') ? v.split('/').slice(0, 2).join('/') : v.split('/')[0];
    if (!out.has(name)) out.set(name, i + 1);
  });
  return out;
}

/** package.json, side by side */
function manifest(p, was, now) {
  const facts = [];
  const line = (key) => Math.max(1, now.split('\n').findIndex((s) => s.includes(`"${key}"`)) + 1);
  try {
    const a = JSON.parse(was || '{}');
    const b = JSON.parse(now || '{}');
    const deps = (j) => ({ ...j.devDependencies, ...j.dependencies });
    const [x, y] = [deps(a), deps(b)];
    const real = (n) => !!b.dependencies?.[n];
    const added = Object.keys(y).filter((n) => !(n in x));
    for (const n of added.slice(0, 6))
      facts.push({
        kind: 'package',
        weight: real(n) ? 58 : 30,
        title: `Added a package: ${code(n)}`,
        more: real(n)
          ? 'Code from outside your project now runs in it.'
          : 'Used while building, not by the people using it.',
        p,
        line: line(n),
        side: 'now',
        name: n,
        need: [n],
        now: `"${n}": "${y[n]}"`,
      });
    for (const n of Object.keys(x)
      .filter((k) => !(k in y))
      .slice(0, 6))
      facts.push({
        kind: 'package',
        weight: 34,
        title: `Removed a package: ${code(n)}`,
        p,
        line: 1,
        side: 'was',
        name: n,
        need: [n],
        was: `"${n}": "${x[n]}"`,
      });
    for (const n of Object.keys(y)
      .filter((k) => x[k] && x[k] !== y[k])
      .slice(0, 6)) {
      const big = (/\d+/.exec(x[n]) || [])[0] !== (/\d+/.exec(y[n]) || [])[0];
      facts.push({
        kind: 'package',
        weight: big ? 44 : 14,
        title: `${code(n)} moved from ${x[n]} to ${y[n]}`,
        more: big ? 'A big jump: things may work differently.' : '',
        p,
        line: line(n),
        side: 'now',
        name: n,
        need: [n],
        was: `"${n}": "${x[n]}"`,
        now: `"${n}": "${y[n]}"`,
      });
    }
    for (const n of Object.keys(b.scripts || {})
      .filter((k) => a.scripts?.[k] && a.scripts[k] !== b.scripts[k])
      .slice(0, 4))
      facts.push({
        kind: 'config',
        weight: 26,
        title: `The ${code(n)} command does something else now`,
        p,
        line: line(n),
        side: 'now',
        name: n,
        need: [n],
        was: a.scripts[n],
        now: b.scripts[n],
      });
  } catch {}
  return facts;
}

/** the unusual names on a line: a summary that uses one is talking about that line */
export const rareNames = (s) => [
  ...new Set(
    (String(s || '').match(/[A-Za-z_$][\w$]{6,}/g) || []).filter(
      (w) =>
        /[a-z][A-Z]|_/.test(w) &&
        !/^(?:undefined|instanceof|toString|hasOwnProperty|isinstance|addEventListener|querySelector)$/.test(
          w,
        ),
    ),
  ),
];
/** what one line's own words say, for matching against a summary */
const wordsIn = (s) => [
  ...new Set(
    say(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  ),
];
const STOP = new Set(
  'the and for with from this that into its was are has have had not but you your our out now new old get set use used can will all any one two add added adds change changed changes update updated updates fix fixed file files code line lines function test tests const let var return true false null undefined string number value values name data type types app src lib index main util utils helper helpers component components'.split(
    ' ',
  ),
);

/**
 * @param {{ p: string, from?: string, status: string, binary: boolean, hunks: any[], plus: number, minus: number }} f
 * @param {string | null} was @param {string | null} now
 * @returns {{ facts: Fact[], pieces: any[] }} pieces: each function or thing that changed, and how much
 */
export function readFile(f, was, now, swept = new Set(), checks = []) {
  /** @type {Fact[]} */
  const facts = [];
  const { p } = f;
  const kind = kindOf(p);
  const fam = family(p);
  was ??= '';
  now ??= '';
  if (kind === 'made' || kind === 'other' || f.binary) return { facts, pieces: [] };
  if (baseName(p) === 'package.json')
    return {
      facts: manifest(p, was, now).map((x) =>
        /(^|\/)(examples?|demos?|samples?|playgrounds?|benchmarks?|sandbox|tests?|e2e|fixtures?)\//.test(
          p,
        )
          ? { ...x, weight: Math.min(x.weight, 24) }
          : x,
      ),
      pieces: [],
    };
  const gone = f.hunks.flatMap((h) => h.rows.filter((r) => r.t === '-'));
  const come = f.hunks.flatMap((h) => h.rows.filter((r) => r.t === '+'));
  const goneSet = new Set(gone.map((r) => plainOf(r.s)));
  const comeSet = new Set(come.map((r) => plainOf(r.s)));
  // a line that only moved, or only changed its spaces, isn't news
  const lost = gone.filter((r) => r.s.trim() && !comeSet.has(plainOf(r.s)) && !swept.has(r));
  const fresh = come.filter((r) => r.s.trim() && !goneSet.has(plainOf(r.s)) && !swept.has(r));
  const isTest = kind === 'test';
  const add = (x) => facts.push({ p, side: 'now', ...x });

  for (const r of fresh)
    if (
      r.s.length < 2000 &&
      (isTest
        ? SECRET.test(r.s) && !/fake|dummy|test|example|xxxx|1234/i.test(r.s)
        : holdsSecret(r.s))
    )
      add({
        kind: 'secret',
        weight: 99,
        title: 'A secret looks to be written in the code',
        more: 'Anyone who can read the code can use it. Move it to a private setting and make a new one.',
        line: r.b,
        now: hide(r.s),
        words: ['secret', 'key', 'token'],
      });
  if (kind === 'docs') return { facts, pieces: [] };

  const A = was ? symbols(was, p) : [];
  const B = now ? symbols(now, p) : [];
  const am = was.split('\n');
  const bm = now.split('\n');
  const mA = fam ? mask(was, fam, true).split('\n') : am;
  const mB = fam ? mask(now, fam, true).split('\n') : bm;
  // (what a line does, with what its strings say left out: a test about test.skip isn't a skipped test)
  const cB = fam ? mask(now, fam).split('\n') : bm;
  const inA = (n) => [...A].reverse().find((s) => s.start <= n && s.end >= n);
  const inB = (n) => [...B].reverse().find((s) => s.start <= n && s.end >= n);
  // (a comment isn't behaviour: lines that are blank once comments are out don't count)
  const realA = (r) => mA[r.a - 1]?.trim();
  const realB = (r) => mB[r.b - 1]?.trim();

  // (Rust keeps its tests in the file they're about, mostly at its end. One line, or one function, can be marked for
  // tests anywhere in it too: only what's marked is left out, never what comes after)
  const forTests = (text) => {
    const L = /\.rs$/.test(p) && text.includes('cfg(test)') ? mask(text, 'rs').split('\n') : [];
    const out = [];
    for (let i = 0; i < L.length; i++) {
      if (!/^\s*#\[cfg\(test\)\]/.test(L[i])) continue;
      let j = i;
      while (j < L.length - 1 && /^\s*(?:#\[.*\]\s*)?$/.test(L[j])) j++;
      let depth = 0;
      let end = -1;
      for (; j < L.length && end < 0; j++)
        for (const c of L[j]) {
          if ('([{'.includes(c)) depth++;
          else if (')]}'.includes(c)) depth--;
          if (depth < 0 || (depth === 0 && /[;,}]/.test(c))) {
            end = j;
            break;
          }
        }
      out.push([i + 1, (end < 0 ? L.length - 1 : end) + 1]);
      i = out.at(-1)[1] - 1;
    }
    return (n) => out.some(([x, y]) => n >= x && n <= y);
  };
  const [testA, testB] = [forTests(was), forTests(now)];
  for (const [marked, list, key] of [
    [testA, lost, 'a'],
    [testB, fresh, 'b'],
  ])
    for (let i = list.length - 1; i >= 0; i--)
      if (marked(list[i][key])) swept.add(list.splice(i, 1)[0]);

  // ---- the things that came, went and changed
  const pieces = [];
  const Am = new Map(A.map((s) => [s.id, s]));
  const Bm = new Map(B.map((s) => [s.id, s]));
  const bodyOf = (lines, s) => lines.slice(s.start - 1, s.end).join('\n');
  const isReq = (lines, s) => s.kind === 'value' && /require\(|import\(/.test(lines[s.start - 1]);
  const goneThings = [];
  // (a small thing inside another isn't told by its name until it's a few lines long: one that grew, or shrank, past
  // that didn't come or go. The line that names it stands as it was.)
  const other = (s, to) => {
    const key = to === 'a' ? 'b' : 'a';
    // (one of several of that name: which of them this is can't be told)
    if (/#\d+$/.test(s.id) || (to === 'a' ? A : B).some((x) => x.name === s.name)) return null;
    const rows = f.hunks.flatMap((h) => h.rows);
    if (rows.some((r) => r.t === (key === 'b' ? '+' : '-') && r[key] === s.start)) return null;
    const at = (n) => {
      let d = 0;
      for (const r of rows)
        if (r.t === (key === 'b' ? '+' : '-') && r[key] <= n) d--;
        else if (r.t === (key === 'b' ? '-' : '+') && r[to] <= n + d) d++;
      return n + d;
    };
    const [x, y] = [at(s.start), at(s.end)];
    const [L, K] = key === 'b' ? [am, bm] : [bm, am];
    return y >= x && L[x - 1] === K[s.start - 1] ? { ...s, start: x, end: y } : null;
  };
  for (const s of B) {
    const o = Am.get(s.id) || other(s, 'a');
    if (!o) {
      // (Elixir writes one function as several, a case each: one more of them isn't a new function)
      const form = /\.exs?$/.test(p) && Am.has(s.id.replace(/#\d+$/, ''));
      if (!isReq(mB, s)) pieces.push({ what: 'new', s, p, form, lines: s.end - s.start + 1 });
    } else if (!same(bodyOf(mA, o), bodyOf(mB, s)))
      pieces.push({
        what: 'changed',
        s,
        o,
        p,
        lines: Math.max(s.end - s.start, o.end - o.start) + 1,
      });
  }
  for (const o of A) {
    if (Bm.has(o.id) || isReq(mA, o)) continue;
    const s = other(o, 'b');
    if (!s) goneThings.push(o);
    else if (!same(bodyOf(mA, o), bodyOf(mB, s)))
      pieces.push({ what: 'changed', s, o, p, lines: o.end - o.start + 1 });
  }
  // one that left as another came, saying nearly the same: it was renamed
  for (const o of goneThings) {
    const body = bodyOf(mA, o).split(o.name).join('');
    const twin = pieces.find(
      (x) =>
        x.what === 'new' &&
        !x.renamed &&
        x.s.kind === o.kind &&
        alike(body, bodyOf(mB, x.s).split(x.s.name).join('')) > 0.75,
    );
    if (twin && twin.s.name === o.name) {
      // (the same thing in another place: it moved)
      twin.what = 'changed';
      twin.o = o;
      twin.renamed = twin.moved = true;
    } else if (twin) {
      twin.what = 'renamed';
      twin.o = o;
      twin.renamed = true;
    } else
      pieces.push({
        what: 'gone',
        s: o,
        o,
        p,
        home: !o.in || B.some((x) => x.name === o.in),
        form: /\.exs?$/.test(p) && B.some((x) => x.name === o.name && x.in === o.in),
        lines: o.end - o.start + 1,
      });
  }
  // a class counts through its methods
  const inner = new Set(
    pieces.filter((x) => x.s.in).map((x) => `${x.what === 'gone' ? 'a' : 'b'}${x.s.in}`),
  );
  const fresh2 = new Set(
    pieces.filter((x) => x.what === 'new' && x.s.kind === 'class').map((x) => x.s.name),
  );
  // (an object that holds functions, told through them: unless something else in it changed too)
  const through = (x) =>
    x.s.kind === 'value' &&
    inner.has(`b${x.s.name}`) &&
    fresh
      .filter((r) => r.b >= x.s.start && r.b <= x.s.end)
      .every((r) =>
        pieces.some((y) => y.s.in === x.s.name && r.b >= y.s.start && r.b <= y.s.end),
      ) &&
    lost
      .filter((r) => r.a >= x.o.start && r.a <= x.o.end)
      .every((r) =>
        pieces.some((y) => y.s.in === x.s.name && y.o && r.a >= y.o.start && r.a <= y.o.end),
      );
  const shown = pieces.filter(
    (x) =>
      // (what's marked for tests is no part of what the file does)
      !(x.what === 'gone' ? testA(x.s.start) : testB(x.s.start)) &&
      !(x.what === 'changed' && through(x)) &&
      !(x.what === 'new' && fresh2.has(x.s.in)) &&
      !(x.s.kind === 'class' && x.what === 'changed' && inner.has(`b${x.s.name}`)),
  );

  for (const x of shown) {
    if (x.what === 'changed' && x.s.kind === 'function') {
      const [a, b] = [paramNames(x.o.sig, p), paramNames(x.s.sig, p)];
      const more = b.filter((n) => !a.includes(n));
      const less = a.filter((n) => !b.includes(n));
      // (as many as before, and only what one is called inside is different: it takes what it took)
      const bareName = (n) => n.replace(/^_+/, '');
      const only =
        a.length === b.length &&
        (/\.exs?$/.test(p) || a.every((n, i) => bareName(n) === bareName(b[i])));
      if ((more.length || less.length) && a.join() !== b.join() && !only) {
        x.takes = {
          was: a,
          now: b,
          more,
          less,
          // (two of one name: a call may mean the other one)
          needs:
            owed(x.s.sig) > owed(x.o.sig) &&
            !B.some((o) => o !== x.s && o.kind === 'function' && o.name === x.s.name),
          owed: owed(x.s.sig),
        };
        const called = code(goesBy(x.s));
        const t =
          more.length && less.length
            ? `${called} takes different things now`
            : more.length
              ? `${called} now takes ${more
                  .slice(0, 3)
                  .map((n) => code(n, 40))
                  .join(', ')}`
              : `${called} no longer takes ${less
                  .slice(0, 3)
                  .map((n) => code(n, 40))
                  .join(', ')}`;
        add({
          kind: 'takes',
          weight: isTest ? 12 : 46,
          title: t,
          line: x.s.start,
          name: x.s.name,
          was: am[x.o.start - 1],
          now: bm[x.s.start - 1],
          need: [x.s.name],
          words: more.concat(less),
        });
      }
    }
  }

  // ---- values, words on the screen, checks, and the rest, line by line
  const used = new Set();
  for (const h of f.hunks) {
    const minus = h.rows.filter(
      (r) => r.t === '-' && r.s.trim() && !comeSet.has(plainOf(r.s)) && !swept.has(r),
    );
    const plus = h.rows.filter(
      (r) => r.t === '+' && r.s.trim() && !goneSet.has(plainOf(r.s)) && !swept.has(r),
    );
    for (const a of minus) {
      if (!realA(a) && kind === 'code') continue;
      const b = plus.find(
        (x) => !used.has(x) && bones(x.s) === bones(a.s) && bones(a.s).length > 1,
      );
      if (!b) continue;
      const la = literals(a.s);
      const lb = literals(b.s);
      const diff = la
        .map((v, i) => [v, lb[i]])
        .filter(
          ([x, y]) =>
            y &&
            (x.text != null && y.text != null
              ? x.text !== y.text
              : x.v.replace(/\s+/g, '') !== y.v.replace(/\s+/g, '')) &&
            !(isTest && onlyTells(b.s, y)),
        );
      if (!diff.length || diff.length > 3) continue;
      if (/\b(?:from|import|require)\b/.test(a.s)) continue;
      // (in a test, only what it expects counts, not what it's called)
      if (isTest && (!EXPECT.test(b.s) || (diff.length > 1 && diff.every(([v]) => v.text != null))))
        continue;
      used.add(b);
      a.paired = b.paired = true;
      const [x, y] = (isTest && diff.find(([v]) => v.text == null)) || diff[0];
      const home = inB(b.b);
      if (x.text != null && /\w+:"/.test(x.text)) continue; // (Go's notes on a field)
      const wordy =
        x.text != null &&
        /[A-Za-z]{2,}\s|^[A-Z]/.test(x.text || y.text || '') &&
        !(/^[A-Z][A-Z0-9_]*$/.test(x.text) && /^[A-Z][A-Z0-9_]*$/.test(y.text || ''));
      // what a setting is when nobody sets it: os.getenv("LEVEL", "INFO")
      const env = [...b.s.slice(0, y.at).matchAll(ENVS)]
        .filter((m) =>
          /^["'\])!]*\s*(?:,|\?\?|\|\||or\b)\s*$/.test(b.s.slice(m.index + m[0].length, y.at)),
        )
        .map((m) => m[1])
        .find((n) => a.s.includes(n));
      const seen = JSX_TEXT.test(b.s) || UI_ATTR.test(b.s);
      if (x.text != null && (wordy || seen) && !isTest) {
        if (kind === 'code' || seen)
          add({
            kind: 'words',
            weight: seen ? 40 : 28,
            title: `Words changed: ${wordsApart(x.text, y.text)}`,
            line: b.b,
            was: a.s,
            now: b.s,
            words: wordsIn(y.text),
            need: [],
          });
        continue;
      }
      // a pattern that says what's let through: nobody reads one, so it's named, not quoted
      if (
        x.text != null &&
        [x, y].some((v) =>
          /\\[dwsbDWS.]|\[\^?[^\]]{2,}\]|\(\?|[)\]][*+?]|\{\d+,?\d*\}/.test(v.text || ''),
        ) &&
        kind === 'code' &&
        // (brackets and stars are in many a text: it has to be used as a pattern)
        /\b(?:re|regexp?|rx|pattern|match\w*|test|exec|search|sub|split|scan|replace\w*|valid\w*|compile|preg_\w+)\b|regex|pattern|\br["']/i.test(
          `${bm[b.b - 2] || ''} ${b.s.slice(0, y.at)} ${b.s.slice(y.at + y.v.length)}`,
        )
      ) {
        if (!isTest)
          add({
            kind: 'pattern',
            weight: 58,
            title: `A matching pattern changed in ${code(home?.name || baseName(p))}`,
            more: 'It matches different text now.',
            line: b.b,
            name: home?.name,
            was: a.s,
            now: b.s,
            need: [home?.name].filter(Boolean),
            words: [
              'regex',
              'regexp',
              'pattern',
              'match',
              'matching',
              'accept',
              'accepts',
              'reject',
              'allow',
              'allows',
              'valid',
              'validator',
              'validation',
              'loosen',
              'tighten',
            ],
          });
        continue;
      }
      if (x.text != null && x.text.length > 60) continue;
      // a place in a list (row[1]) and a hash, a tag or a date made by a tool say nothing to a person
      // (code that writes code, and a language's own tests beside the code, aren't settings)
      if (
        [x, y].some(
          (v) => v.text != null && /\$\{|=>|[;{}]\s*$|^\s*(?:if|else|return)\b/.test(v.text),
        ) ||
        /^(?:tests?|mod_tests|test_\w+)$/.test(home?.in || home?.name || '')
      )
        continue;
      if (/\[\s*$/.test(b.s.slice(0, y.at)) && /^\s*\]/.test(b.s.slice(y.at + y.v.length)))
        continue;
      const made = /\b(?=\w*\d)[a-f0-9]{7,}\b|[?&]v=|^\d{4}-\d\d-\d\d|integrity|sha\d+-/i.test(
        `${x.text ?? ''} ${y.text ?? ''}`,
      );
      const named = nameBefore(b.s, y.at);
      const prefix = /^(?:r|b|f|u|rb|br|fr)$/i.test(named);
      // (a text put together from other things, f"{name}: {n}", isn't a setting)
      if (prefix && /f/i.test(named) && [x, y].some((v) => /\{/.test(v.text || ''))) continue;
      // (a constant is its value; a function isn't: "`go` went from 3 to 5" would say nothing true)
      const nm = (prefix ? '' : named) || (home?.kind === 'value' ? home.name : '');
      const css = kind === 'style';
      const asset =
        /^(?:href|src|srcset|poster)$/i.test(nm) ||
        /\.(?:css|js|png|jpe?g|svg|webp|mp4|woff2?)(?:$|\?)/.test(y.text || '');
      const bump = /version|build|rev(?:ision)?$/i.test(nm);
      const weight = made
        ? 6
        : isTest
          ? 16
          : css
            ? 12
            : asset
              ? 18
              : bump
                ? 26
                : kind === 'config'
                  ? 38
                  : /limit|max|min|timeout|retr|ttl|expire|rate|price|cost|fee|tax|amount|size|count|threshold|delay|interval|days|hours|quota|bytes|port|model|temperature/i.test(
                        nm + (home?.name || ''),
                      )
                    ? 74
                    : 52;
      add({
        kind: 'value',
        more:
          env && kind === 'code'
            ? `That’s what it is when nobody sets ${code(env)}.`
            : home && home.name !== nm && kind === 'code'
              ? `In ${code(/^(?:__init__|constructor)$/.test(home.name) && home.in ? home.in : home.name)}.`
              : '',
        weight,
        title: nm
          ? `${code(nm)} went from ${lit(x.v, nm, x.part || y.part)} to ${lit(y.v, nm, x.part || y.part)}`
          : `${lit(x.v)} became ${lit(y.v)}`,
        line: b.b,
        name: nm || home?.name || '',
        was: a.s,
        now: b.s,
        need: [nm || home?.name].filter(Boolean),
        words: [strip(y.v), ...wordsIn(nm || home?.name || '')],
        num: strip(y.v),
        nums: y.text == null ? amounts(y.v) : undefined,
      });
    }
    // words between tags that changed with nothing else on the line
    if (kind === 'code' && !isTest)
      for (const a of minus) {
        if (a.paired) continue;
        const t = JSX_TEXT.exec(a.s)?.[1];
        const b =
          t &&
          plus.find(
            (x) =>
              !x.paired &&
              JSX_TEXT.test(x.s) &&
              x.s.replace(JSX_TEXT, '><') === a.s.replace(JSX_TEXT, '><'),
          );
        const n = b && JSX_TEXT.exec(b.s)[1];
        if (!n || n === t) continue;
        a.paired = b.paired = true;
        add({
          kind: 'words',
          weight: 42,
          title: `Words on the screen changed: ${wordsApart(t, n)}`,
          line: b.b,
          was: a.s,
          now: b.s,
          words: wordsIn(n),
          need: [],
        });
      }
  }

  // ---- one small sign that turns a line around: > for >=, && for ||, a ! that came or went, an await that's gone
  if (kind === 'code' && fam)
    for (const h of f.hunks) {
      const minus = h.rows.filter(
        (r) => r.t === '-' && !r.paired && r.s.trim() && !swept.has(r) && realA(r),
      );
      const plus = h.rows.filter(
        (r) => r.t === '+' && !r.paired && r.s.trim() && !swept.has(r) && realB(r),
      );
      for (const a of minus)
        for (const b of plus) {
          if (b.paired) continue;
          const d = signs(a.s, b.s);
          if (!d) continue;
          // (handed on, or handed back: whoever gets it waits for it)
          if (d[0] === 'await' && !d[1] && handedOn(a.s, b.s, cB, b.b, fam, inB(b.b))) continue;
          a.paired = b.paired = true;
          const home = inB(b.b);
          const [from, to] = d;
          const at = home?.name || baseName(p);
          const waits = from === 'await' && !to;
          const what = waits && /\bawait\s+(?:this\.|self\.)?([\w$.]+)\s*\(/.exec(a.s)?.[1];
          const title = waits
            ? `${code(at)} no longer waits for ${what ? code(what) : 'something'}`
            : from === '!' && !to
              ? `A “not” is gone in ${code(at)}`
              : to === '!' && !from
                ? `A “not” was added in ${code(at)}`
                : !from
                  ? `${code(to)} was added in ${code(at)}`
                  : !to
                    ? `${code(from)} is gone in ${code(at)}`
                    : `${code(from)} is now ${code(to)} in ${code(at)}`;
          const more = waits
            ? 'It carries on before that’s finished, and won’t see it fail.'
            : from === 'await' || to === 'await'
              ? ''
              : SIGNS[`${from} ${to}`] ||
                (opposite(from, to) ? 'That line asks the opposite now.' : '');
          add({
            kind: 'sign',
            weight:
              to === 'await' && !from
                ? 30
                : /^[<>]=?$/.test(from) && /^[<>]=?$/.test(to)
                  ? 64
                  : waits
                    ? 66
                    : 70,
            title,
            more,
            line: b.b,
            name: home?.name,
            was: a.s,
            now: b.s,
            need: [home?.name].filter(Boolean),
            // (what's not waited for, in its own words and the ones it was brought in under)
            waits: waits && what ? [...wordsIn(what), ...wordsIn(broughtAs(what, cB))] : null,
            words: waits
              ? ['await', 'wait', 'background', 'async']
              : [
                  'condition',
                  'comparison',
                  'boundary',
                  'include',
                  'inclusive',
                  'invert',
                  'flip',
                  'logic',
                  'operator',
                  'exactly',
                  ...wordsIn(b.s),
                ],
          });
          break;
        }
    }

  // ---- a question that asks one thing less: `a and not b` → `a`
  if (kind === 'code' && fam)
    for (const h of f.hunks) {
      const plus = h.rows.filter((r) => r.t === '+' && !r.paired && !swept.has(r) && realB(r));
      for (const a of h.rows) {
        if (a.t !== '-' || a.paired || swept.has(a) || !realA(a)) continue;
        const b = plus.find((x) => !x.paired && lessAsked(a.s, x.s));
        const what = b && lessAsked(a.s, b.s);
        // (only when that line is all that changed there: in a passage written anew, it may be asked another way; and
        // not when nothing it asked about is in the file any more: then the whole idea was taken out)
        const [i, j] = [h.rows.indexOf(a), h.rows.indexOf(b)];
        const beside = h.rows.slice(Math.max(0, Math.min(i, j) - 2), Math.max(i, j) + 3);
        if (
          !what ||
          beside.some((x) => x !== a && x !== b && x.t !== ' ' && x.s.trim()) ||
          !(what.match(/[A-Za-z_$][\w$]*/g) || []).some(
            (n) =>
              !/^(?:not|self|this|is|in|None|null|true|false|True|False|undefined)$/.test(n) &&
              new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(mB.join('\n')),
          )
        )
          continue;
        a.paired = b.paired = true;
        b.checked = true; // (it asked before too: not a new check)
        const home = inB(b.b);
        add({
          kind: 'check-gone',
          weight: 70,
          title: `${code(home?.name || baseName(p))} asks one thing less`,
          more: `It no longer needs ${code(what, 70)}.`,
          line: b.b,
          name: home?.name,
          was: a.s,
          now: b.s,
          need: [home?.name].filter(Boolean),
          words: ['condition', 'requirement', ...wordsIn(what)],
        });
      }
    }

  const near = (rows, r, key) =>
    (/\{\s*$|:\s*$|\)\s*$/.test(r.s)
      ? rows.filter((x) => x[key] >= r[key] && x[key] - r[key] <= 2)
      : [r]
    )
      .map((x) => x.s)
      .join('\n');
  if (kind === 'code') {
    /** does what's under a check (its lines, and the line after it) plainly carry on, where it used to stop? */
    const goesOn = (body, after, here, line = 0) => {
      // (what came next is in an `else` now, or waits for what this sets: it doesn't simply carry on)
      if (/^\s*\}?\s*(?:else|elif)\b/.test(after)) return false;
      const sets = body.map((l) => /^([\w$.]+)\s*:?=(?!=)/.exec(l)?.[1]).filter(Boolean);
      const own = fresh.filter((x) => x.b !== line && inB(x.b)?.id === here.id);
      if (
        own.some(
          (x) =>
            CHECK.test(x.s) &&
            sets.some((n) =>
              new RegExp(`(?<![\\w$.])${n.replace(/[$.]/g, '\\$&')}(?![\\w$])`).test(x.s),
            ),
        ) ||
        own.some((x) => TURNS_AWAY.test(x.s))
      )
        return false;
      // it sets something, or writes a line in a log, and nothing more
      const carries = body.every(
        (l) =>
          /^(?:pass|;|[)}\]]+[;,]?)$/.test(l) ||
          /^(?:console\.\w+|(?:self\.|this\.)?_?(?:log|logger|logging|slog|warnings)\.(?!fatal|panic)\w+)\(.*\)?;?$/i.test(
            l,
          ) ||
          (/^[\w$.[\]]+\s*:?=(?!=)/.test(l) &&
            !/[\w$]\s*\(/.test(
              l.replace(/\b(?:Math\.\w+|Number|String|int|float|str|max|min)\s*\(/g, '('),
            )),
      );
      // (one that notes what's wrong, to stop a little later, still stops)
      const notes = body.some((l) =>
        /^[\w$.]*(?:err|msg|message|fail|valid|ok|problem|reason|status|code|result|bad|abort|stop)\w*\s*:?=/i.test(
          l,
        ),
      );
      return carries && !notes;
    };
    /** the `if (bad)` of `if (bad) throw …`, when that's all on one line */
    const asksOnly = (r) => {
      const at = r.s.search(
        /\b(?:throw|raise)\b|\breturn\b.*\b(?:err|fmt\.Errorf\(|errors\.New\()/,
      );
      return at < 0
        ? ''
        : r.s
            .slice(0, at)
            .replace(/\{\s*$/, '')
            .trim();
    };
    /** `if (bad) throw …` on one line: the same question, and what it does now, when that no longer stops anything */
    const softened = (r, twin, here) => {
      const ask = asksOnly(r);
      if (!here) return null;
      const now = (cB[twin.b - 1] || '').trim();
      if (!ask || !now.startsWith(ask)) return null;
      const rest = now.slice(ask.length).trim();
      const into = (l) => /^\s*/.exec(l)[0].length;
      const deep = into(bm[twin.b - 1]);
      const open = /^\{?$/.test(rest);
      const body = open ? [] : [rest.replace(/^\{\s*|\s*\}$/g, '')];
      let i = twin.b;
      for (; i < here.end && (!bm[i].trim() || into(bm[i]) > deep); i++)
        if (open && cB[i]?.trim()) body.push(cB[i].trim());
      if (!body.length || !goesOn(body, bm[i] || '', here, twin.b)) return null;
      return { now: body[0] };
    };
    /** a question that's all on its line */
    const whole1 = (q) => !!q && level(q) && !/…$/.test(q);
    /** how a check stops, without its message: `throw new Refused(` */
    const does1 = (t) =>
      (/\b(?:throw|raise)\s+[^"'`(\n]*\(?/.exec(t)?.[0] || '').replace(/\s+/g, ' ').trim();
    for (const r of lost) {
      if (r.paired || !realA(r)) continue;
      const about = near(gone, r, 'a');
      const guard = GUARD_WORD.test(r.s);
      const firm = TURNS_AWAY.test(about);
      if (!CHECK.test(r.s) || !(REFUSES.test(about) || guard)) continue;
      // the same question asked again nearby, a little differently, is a check that changed, not one that's gone
      const ask = asksOnly(r);
      const twin =
        (ask && fresh.find((x) => !x.checked && x.s.trim().startsWith(ask))) ||
        fresh.find((x) => CHECK.test(x.s) && !x.checked && alike(x.s, r.s) > 0.5);
      const home = inA(r.a);
      const whole =
        home && !Bm.has(home.id) && !pieces.some((x) => x.what === 'renamed' && x.o === home);
      if (whole) continue;
      if (twin) {
        twin.checked = true;
        const soft = !isTest && home && softened(r, twin, Bm.get(home.id));
        const asked = condition(twin.s);
        const alikeAsk = whole1(asked) && plainOf(condition(r.s)) === plainOf(asked);
        const [x, y] = alikeAsk ? [does1(about), does1(near(come, twin, 'b'))] : [];
        if (soft) add(lets(home, condition(r.s), twin.b, r.s, soft.now));
        else if (alikeAsk && x && x === y)
          // (it asks what it asked, and stops as it did: only its message is different)
          add({
            kind: 'words',
            weight: 28,
            title: `What a check says changed in ${code(home?.name || baseName(p))}`,
            more: `It still asks ${code(asked, 70)}.`,
            line: twin.b,
            name: home?.name,
            was: r.s,
            now: twin.s,
            need: [home?.name].filter(Boolean),
            words: wordsIn(near(come, twin, 'b')),
          });
        else if (twin.s.trim() !== r.s.trim())
          add({
            kind: 'check',
            weight: guard ? 76 : firm ? 58 : 36,
            title: `A check changed in ${code(home?.name || baseName(p))}`,
            more: alikeAsk
              ? `It asks the same, ${code(asked, 70)}, but does something else then.`
              : `It asks ${code(asked, 70)} now.`,
            line: twin.b,
            name: home?.name,
            was: r.s,
            now: twin.s,
            need: [home?.name].filter(Boolean),
            words: wordsIn(r.s),
          });
      } else if (
        survives(gone, r, now, fresh) ||
        movedTo(r.s, checks) ||
        asks(
          r.s,
          fresh
            .filter(
              (x) =>
                !home ||
                !Bm.get(home.id) ||
                (x.b >= Bm.get(home.id).start && x.b <= Bm.get(home.id).end),
            )
            .map((x) => cB[x.b - 1])
            .join('\n'),
        )
      ) {
        // (only code that was written now can be the same check in other words: what stood there before proves nothing)
        // (the same thing is still asked, written another way round)
        add({
          kind: 'check',
          weight: guard ? 50 : 34,
          title: `A check was rewritten${home ? ` in ${code(home.name)}` : ''}`,
          more: `It’s about ${code(condition(r.s), 70)}.`,
          line: Bm.get(home?.id)?.start || r.a,
          side: Bm.get(home?.id) ? 'now' : 'was',
          name: home?.name,
          was: r.s,
          need: [home?.name].filter(Boolean),
          words: wordsIn(condition(r.s)),
        });
      } else
        add({
          kind: 'check-gone',
          weight: guard ? 92 : firm ? 74 : 48,
          title: `A check is gone from ${code(home?.name || baseName(p))}`,
          more: `It used to stop ${stopsAt(r.s)} ${code(condition(r.s), 70)}.`,
          line: r.a,
          side: 'was',
          name: home?.name,
          was: r.s,
          need: [home?.name].filter(Boolean),
          words: ['remove', 'removed', 'check', 'drop', 'dropped', ...wordsIn(condition(r.s))],
        });
    }
    /** where a line that stayed is now */
    const nowAt = (n) => {
      let d = 0;
      for (const h of f.hunks)
        for (const r of h.rows)
          if (r.t === '-' ? r.a < n : r.t === '+' && r.b <= n + d) d += r.t === '-' ? -1 : 1;
      return n + d;
    };
    // the check still stands, but what it did when it found something wrong is gone: it used to stop, now it carries on
    for (const r of lost) {
      if (r.paired || isTest || !realA(r)) continue;
      if (!/^\s*(?:throw|raise)\b|^\s*return\b.*\b(?:err|fmt\.Errorf\(|errors\.New\()/.test(r.s))
        continue;
      const home = inA(r.a);
      const here = home && Bm.get(home.id);
      if (!here) continue;
      // the question it stood under, still asked in the same words
      const into = (l) => /^\s*/.exec(l)[0].length;
      let ask = r.a - 2; // (counted from 0)
      while (
        ask >= home.start - 1 &&
        r.a - ask < 14 &&
        (!am[ask].trim() || into(am[ask]) >= into(r.s))
      )
        ask--;
      // (a question over several lines closes at the depth it opened: `) {`)
      let opens = ask;
      if (/^\s*\)/.test(am[ask] || ''))
        for (
          ask--;
          ask >= home.start - 1 && (!am[ask].trim() || into(am[ask]) > into(am[opens]));
          ask--
        );
      if (ask < home.start - 1 || r.a - ask >= 14 || !CHECK.test(mA[ask])) continue;
      const deep = into(am[ask]);
      const asked = am.slice(ask, opens + 1);
      const at = nowAt(ask + 1) - 1;
      if (asked.some((l, i) => bm[at + i] !== l)) continue;
      const body = [];
      let after = '';
      for (let i = at + asked.length; i < here.end; i++) {
        if (bm[i].trim() && into(bm[i]) <= deep) {
          after = bm[i];
          break;
        }
        if (cB[i]?.trim()) body.push(cB[i].trim());
      }
      if (!goesOn(body, after, here)) continue;
      r.paired = true;
      const asks = condition(asked.map((l) => l.trim()).join(' '));
      add(lets(home, asks, at + 1, r.s, body.find((l) => /\w/.test(l)) || ''));
    }
    // an error caught and then dropped, where it used to be passed on
    for (const r of lost) {
      if (
        r.paired ||
        isTest ||
        !/^\s*(?:throw\s+[\w$]+|raise(?:\s+\w+)?)\s*;?\s*$/.test(r.s) ||
        !realA(r)
      )
        continue;
      const above = mA.slice(Math.max(0, r.a - 9), r.a - 1).reverse();
      const at = above.findIndex((l) => /\bcatch\b|^\s*except\b/.test(l));
      const home = inA(r.a);
      if (
        at < 0 ||
        above.slice(0, at).some((l) => /^\s*(?:try|function|def)\b/.test(l)) ||
        !home ||
        !Bm.has(home.id)
      )
        continue;
      if (
        fresh.some((x) => /\b(?:throw|raise|reject|return)\b/.test(x.s) && inB(x.b)?.id === home.id)
      )
        continue;
      add({
        kind: 'swallow',
        weight: 66,
        title: `An error is no longer passed on in ${code(home.name)}`,
        more: 'If this fails, what called it isn’t told.',
        line: r.a,
        side: 'was',
        name: home.name,
        was: r.s,
        need: [home.name],
        words: ['error', 'errors', 'throw', 'raise', 'swallow', 'ignore', 'silently', 'fail'],
      });
    }
    /** `if (!date) return null`, where it said `return date ? … : null`: the same question, written another way */
    const askedBefore = (r, id) => {
      const [, not, n] = /^(!|not\s)?\s*([\w$]+(?:\.[\w$]+)*)$/.exec(condition(r.s)) || [];
      // (only leaving with a plain value is what a `? :` could do: an error, or a page turned away, is new)
      const under = come.filter(
        (x) => x.b >= r.b && x.b - r.b <= (/[{:)]$/.test(mB[r.b - 1].trimEnd()) ? 2 : 0),
      );
      const leaves = /\b(?:return|throw|raise|abort|reject|redirect|exit|panic)\b.*/.exec(
        under.map((x) => mB[x.b - 1]).join('\n'),
      )?.[0];
      if (!n || !new RegExp(`^return\\s*(?:${PLAIN})?\\s*;?\\s*\\}?\\s*$`).test(leaves || ''))
        return false;
      const stopsIf = !not === (stopsAt(r.s) === 'when');
      return lost.some((x) => inA(x.a)?.id === id && plainWhen(mA[x.a - 1], n, stopsIf));
    };
    /** inside a function handed to another (`lines.filter((l) => {`): stopping there stops only that */
    const inCallback = (line, home) => {
      const into = (l) => /^\s*/.exec(l)[0].length;
      let deep = into(bm[line - 1]);
      for (let i = line - 2; i >= home.start; i--) {
        if (!cB[i]?.trim() || into(bm[i]) >= deep) continue;
        deep = into(bm[i]);
        if (/[(,]\s*(?:async\s+)?(?:function\b.*|(?:\([^()]*\)|[\w$]+)\s*=>\s*)\{\s*$/.test(cB[i]))
          return true;
      }
      return false;
    };
    for (const r of fresh) {
      const s = r.s;
      if (!realB(r)) {
        if (UNFINISHED.test(s))
          add({
            kind: 'unfinished',
            weight: HALF.test(s) ? 70 : 44,
            title: HALF.test(s) ? 'Something is left unfinished' : 'A note for later',
            more: `The code says: “${short(s.replace(/^[\s/*#<!-]+|[\s*/>-]+$/g, ''), 90)}”`,
            line: r.b,
            name: inB(r.b)?.name,
            now: s,
            words: ['todo', 'placeholder', 'stub', 'mock', 'unfinished', 'implemented', 'later'],
          });
        if (SILENCED.test(s))
          add({
            kind: 'silenced',
            weight: 48,
            title: 'A warning was switched off',
            more: 'The tool that checks the code was told to look away here.',
            line: r.b,
            now: s,
            words: ['ignore', 'disable', 'disabled', 'suppress', 'lint', 'silence'],
          });
        continue;
      }
      const home = inB(r.b);
      let twin = null;
      if (
        !r.checked &&
        !isTest &&
        CHECK.test(s) &&
        REFUSES.test(near(come, r, 'b')) &&
        home &&
        Am.has(home.id) &&
        !(twin = lost.find(
          (x) =>
            !x.paired &&
            !x.asked &&
            CHECK.test(x.s) &&
            inA(x.a)?.id === home.id &&
            alike(x.s, s) > 0.5,
        )) &&
        !askedBefore(r, home.id)
      ) {
        const inside = inCallback(r.b, home);
        add({
          kind: 'check-new',
          weight: GUARD_WORD.test(s) ? 50 : 36,
          title: inside
            ? `A new check in ${code(home.name)}`
            : `${code(home.name)} now checks something first`,
          more: inside
            ? `It asks ${code(condition(s), 70)}.`
            : `It stops ${stopsAt(s)} ${code(condition(s), 70)}.`,
          inside,
          when: condition(s),
          at: stopsAt(s),
          line: r.b,
          name: home.name,
          now: s,
          need: [home.name],
          words: wordsIn(condition(s)),
        });
      }
      if (twin) {
        twin.asked = true;
        add({
          kind: 'check',
          weight: 36,
          title: `A check changed in ${code(home.name)}`,
          more: `It asks ${code(condition(s), 70)} now.`,
          line: r.b,
          name: home.name,
          was: twin.s,
          now: s,
          need: [home.name],
          words: wordsIn(condition(s)),
        });
      }
      if (UNFINISHED.test(s) && !isTest)
        add({
          kind: 'unfinished',
          weight: HALF.test(s) ? 70 : 44,
          title: HALF.test(s) ? 'Something is left unfinished' : 'A note for later',
          more: `The code says: ${code(s, 90)}`,
          line: r.b,
          name: home?.name,
          now: s,
          words: ['todo', 'placeholder', 'stub', 'mock', 'unfinished', 'implemented', 'later'],
        });
      if (/\bas any\b/.test(s) || SILENCED.test(s))
        add({
          kind: 'silenced',
          weight: 30,
          title: 'A warning was switched off',
          more: 'The tool that checks the code was told to look away here.',
          line: r.b,
          now: s,
          words: ['any', 'ignore', 'disable', 'suppress', 'cast'],
        });
      if (isTest) continue;
      if (
        /\bcatch\b[^{]*\{\s*\}|\bcatch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/.*)?$|^\s*except\b[^:]*:\s*(?:pass)?\s*$|\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*(?:\{\s*\}|null|undefined|\[\]|false)\s*\)/.test(
          s,
        )
      ) {
        // (the first thing it does that isn't a comment: nothing at all?)
        const next =
          mB
            .slice(r.b)
            .find((l) => l.trim())
            ?.trim() || '';
        const quietly = (t) =>
          (t.match(/\.catch\(\s*\(?\s*\w*\s*\)?\s*=>|\bcatch\b[^{]*\{\s*\}|\bcatch\b/g) || [])
            .length;
        if (quietly(mA.join('\n')) >= quietly(mB.join('\n'))) {
          // (as many as before: this one only moved)
        } else if (/\{\s*\}|pass\s*$|=>/.test(mB[r.b - 1]) || /^(?:\}|pass\b)/.test(next))
          add({
            kind: 'swallow',
            weight:
              /cancel|close|release|abort|clean|dispose|unlink|destroy|storage|focus|scroll|revoke|unsubscribe/i.test(
                `${bm[r.b - 2] || ''} ${s}`,
              )
                ? 36
                : 60,
            title: `Errors are now ignored${home ? ` in ${code(home.name)}` : ''}`,
            more: 'If this fails, nobody is told.',
            line: r.b,
            name: home?.name,
            now: s,
            need: [home?.name].filter(Boolean),
            words: ['error', 'errors', 'catch', 'ignore', 'swallow', 'silently', 'fail'],
          });
      }
      const does = cB[r.b - 1] || '';
      const rt = ROUTE.exec(s) || DECOR.exec(s);
      if (rt && !lost.some((x) => (ROUTE.exec(x.s) || DECOR.exec(x.s))?.[2] === rt[2]))
        add({
          kind: 'route',
          weight: 62,
          title: `A new address: ${code(`${/handle|route/i.test(rt[1]) ? '' : `${rt[1].toUpperCase()} `}${rt[2]}`)}`,
          more: 'Something outside can now call this.',
          line: r.b,
          now: s,
          need: [rt[2]],
          words: wordsIn(rt[2]),
        });
      for (const m of s.matchAll(ENVS))
        if (!was.includes(m[1]) && !facts.some((x) => x.name === m[1]))
          add({
            kind: 'setting',
            weight: /\|\||\?\?|get\([^)]*,|\bor\b|^\s*(?:if|elif)\b/.test(s) ? 42 : 60,
            title: `Reads a new setting: ${code(m[1])}`,
            more: /\|\||\?\?|get\([^)]*,|\bor\b|^\s*(?:if|elif)\b/.test(s)
              ? 'It has something to fall back on if you don’t set it.'
              : 'Set it on your computer, and wherever this runs.',
            line: r.b,
            name: m[1],
            now: s,
            need: [m[1]],
          });
      const out = REACH_OUT.exec(s);
      if (out) {
        const host = (out[1] || out[2] || out[3]).replace(/^https?:\/\//, '');
        if (!was.includes(host) && !/^(localhost|127\.|0\.0)/.test(host))
          add({
            kind: 'outside',
            weight: /(^|\/)(scripts?|tools|bin)\//.test(p) ? 44 : 64,
            title: `Now talks to ${code(host)}`,
            more: 'Your app sends something to another company’s computer here.',
            line: r.b,
            now: s,
            need: [host],
            words: wordsIn(host.replace(/^(api|www)\./, '').split('.')[0]),
          });
      }
      if (
        DESTROY.test(s) &&
        !/^\s*[[/]/.test(does) &&
        !/\bwhere\b/i.test(bm.slice(r.b - 1, r.b + 3).join(' '))
      )
        add({
          kind: 'destroy',
          weight: 72,
          title: 'Something here deletes things for good',
          line: r.b,
          name: home?.name,
          now: s,
          words: ['delete', 'deletes', 'remove', 'drop', 'clean', 'cleanup'],
        });
    }
  }
  if (kind === 'config')
    for (const r of fresh)
      if (
        !r.paired &&
        /\b(?:privileged|allow_all|0\.0\.0\.0|permissions?|public|cors|origin)\b/i.test(r.s) &&
        facts.length < 12
      )
        add({
          kind: 'config',
          weight: 34,
          title: 'Who can reach this may have changed',
          line: r.b,
          now: r.s,
          words: wordsIn(r.s),
        });
  if (isTest) {
    for (const r of fresh)
      if (
        SKIP.test(cB[r.b - 1] || '') &&
        !/\?/.test(cB[r.b - 1]) &&
        !(/\.Skip\(/.test(r.s) && /^\s*(?:if|case|\}?\s*else)\b/.test(cB[r.b - 2] || ''))
      )
        add({
          kind: 'test-off',
          weight: 82,
          title: 'A test was switched off',
          more: 'It no longer checks anything.',
          line: r.b,
          now: r.s,
          words: ['skip', 'skipped', 'disable', 'disabled'],
        });
    const [ea, eb] = [
      lost.filter((r) => EXPECT.test(r.s) && !r.paired).length,
      fresh.filter((r) => EXPECT.test(r.s) && !r.paired).length,
    ];
    if (f.status === 'gone' && EXPECT.test(was))
      add({
        kind: 'test-off',
        weight: 78,
        title: `A test file is gone: ${code(baseName(p))}`,
        line: 1,
        side: 'was',
        words: ['remove', 'removed', 'delete', 'deleted', 'test'],
        need: [baseName(p)],
      });
    else {
      const count = (rx, l) => l.filter((x) => rx.test(x)).length;
      const [ca, cb] = [count(CASE, mA), count(CASE, mB)];
      const [xa, xb] = [count(EXPECT, mA), count(EXPECT, mB)];
      const line = lost.find((r) => EXPECT.test(r.s)) || lost.find((r) => CASE.test(r.s));
      // the same tests, checking less: that's how a failing test is made to pass
      if (ca === cb && xb < xa && ea > eb && line)
        add({
          kind: 'test-less',
          weight: 72,
          title: `The same tests now check ${plural(xa - xb, 'thing')} fewer in ${code(baseName(p))}`,
          line: line.a,
          side: 'was',
          was: line.s,
          words: ['test', 'removed', 'assertion'],
        });
      else if (cb < ca && line)
        add({
          kind: 'test-less',
          weight: 46,
          title: `${plural(ca - cb, 'test')} fewer in ${code(baseName(p))}`,
          line: line.a,
          side: 'was',
          was: line.s,
          words: ['test', 'removed'],
        });
    }
    const paired = facts.find((x) => x.kind === 'value');
    if (paired) {
      paired.kind = 'test-moved';
      paired.weight = 50;
      paired.title = `What a test expects changed in ${code(baseName(p))}`;
      paired.more = 'Was the code wrong, or was the test changed to agree with it?';
      paired.words = ['test', 'expect', 'expected', 'expectation', 'updated'];
      paired.need = [];
    }
  }
  if (fam === 'js' || fam === 'py') {
    const [a, b] = [packages(was, fam), packages(now, fam)];
    for (const [n, line] of b)
      if (!a.has(n) && f.status !== 'added')
        facts.push({
          kind: 'uses',
          weight: 10,
          title: `Now uses ${code(n)}`,
          p,
          line,
          side: 'now',
          name: n,
          need: [n],
          quiet: true,
        });
  }
  // (an example or a demo isn't what people run)
  if (/(^|\/)(examples?|demos?|samples?|playgrounds?|benchmarks?|sandbox)\//.test(p))
    for (const x of facts) if (x.kind !== 'secret') x.weight = Math.min(x.weight, 34);
  return { facts, pieces: shown };
}

/** how many things a call has to pass: not one with a default, a `?`, or the rest of them (*args, ...more) */
const owed = (sig) => {
  const all = paramsRaw(sig.replace(/=>/g, '  '));
  return all.filter((x, i) => {
    let t = x;
    for (let was = ''; was !== t;) {
      was = t;
      t = t.replace(/\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}|<[^<>]*>/g, '()');
    }
    return (
      !/=|\.\.\.|^\s*[\w$]+\s*\?|^\s*[*/]/.test(t) &&
      !(i === 0 && /^\s*(?:self|cls|this)\b/.test(t))
    );
  }).length;
};
/** a check that still asks, but no longer stops anything */
const lets = (home, asks, line, was, now) => ({
  kind: 'check-soft',
  weight: 74,
  title: `A check no longer stops anything in ${code(goesBy(home))}`,
  more: `It still asks about ${code(asks, 70)}, but then carries on.`,
  line,
  name: home.name,
  was,
  now,
  need: [home.name],
  words: ['error', 'throw', 'raise', 'fallback', 'instead', 'warn', ...wordsIn(asks)],
});
/** what sets a class up goes by the class: `__init__` says nothing by itself */
export const goesBy = (s) =>
  /^(?:__init__|constructor|initialize)$/.test(s.name) && s.in ? s.in : s.name;
const paramsRaw = (sig) => {
  const out = [];
  let d = 0;
  let c = '';
  for (const x of `${sig},`) {
    if ('([{<'.includes(x)) d++;
    if (')]}>'.includes(x) && !(x === '>' && /[=-]$/.test(c))) d--;
    if (x === ',' && !d) {
      if (c.trim()) out.push(c);
      c = '';
    } else c += x;
  }
  return out;
};
/** a name that can only be about bytes: `maxBytes`, `bodyLimit`, never `maxItems`, `FLAG_LIMIT` or `memberLimit` */
const inBytes = (name) => {
  const w = name
    .replace(/([a-z\d])([A-Z])|([A-Z])(?=[A-Z][a-z])/g, '$1$3 $2')
    .toLowerCase()
    .split(/[^a-z]+/);
  return (
    (w.some((x) => /^(?:bytes?|buf|buffer|mem|memory|upload|body|payload)$/.test(x)) ||
      /\bfile ?size\b/.test(w.join(' '))) &&
    // (how many of them there are, or a size that's already in thousands)
    !w.some((x) =>
      /^(?:counts?|num|items?|entries|slots?|pages?|flags?|masks?|bits?|[kmg]i?b)$/.test(x),
    )
  );
};
const strip = (v) => String(v).replace(/^["'`]|["'`]$/g, '');
const lit = (v, name = '', part = false) => {
  if (/^["'`]/.test(v)) return `“${short(strip(v), 36)}”`;
  const t = v.replace(/_/g, '');
  const long = !part && lasts(t);
  if (long) return long;
  const [, n, by] = (!part && /^(\d+)\s*<<\s*([123]0)$/.exec(t)) || [];
  if (n && inBytes(name)) return `${n} ${{ 10: 'KB', 20: 'MB', 30: 'GB' }[by]}`;
  return /^-?\d+(?:\.\d+)?e\+?\d+$/.test(t) && Math.abs(+t) < 1e15 ? String(+t) : t;
};
const SPANS = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
  ['second', 1000],
  ['millisecond', 1],
];
/** Go's way of writing a time, `7 * 24 * time.Hour`, in thousandths of a second */
const timeOf = (v) => {
  if (!/time\.[A-Z]/.test(v) || /<</.test(v)) return 0;
  let n = 1;
  let units = 0;
  for (const t of v.split('*').map((x) => x.trim())) {
    const unit = /^time\.(\w+)$/.exec(t)?.[1].toLowerCase();
    if (unit) units++;
    n *= unit ? SPANS.find((x) => x[0] === unit)?.[1] || 0 : +t.replace(/_/g, '');
  }
  return units === 1 ? n : 0;
};
/** the same in words: "7 days" */
const lasts = (v) => {
  const n = timeOf(v);
  const [word, size] = (n && SPANS.find((x) => n % x[1] === 0)) || [];
  return word ? plural(n / size, word) : '';
};
/** the ways a summary may write a number that the code writes as a sum: 24 * time.Hour is 1 (day), 24 (hours)… */
const amounts = (v) => {
  const t = v.replace(/_/g, '');
  const ms = timeOf(t);
  if (ms) return SPANS.filter((x) => ms % x[1] === 0).map((x) => String(ms / x[1]));
  if (/^\d+\s*<</.test(t)) return [/^\d+/.exec(t)[0]];
  if (/\*/.test(t) && !/[a-z]/i.test(t)) {
    const all = t.split('*').map(Number);
    const n = all.reduce((a, b) => a * b, 1);
    return [...new Set([String(all[0]), String(n), String(n / 1000)])];
  }
  return /e/i.test(t) && Number.isFinite(+t) ? [String(+t)] : undefined;
};
/** is this text only what a test says when it fails, not what it expects? `assert(x === 2, 'two seconds')` */
const onlyTells = (s, v) => {
  if (v.text == null) return false;
  const before = s.slice(0, v.at);
  const after = s.slice(v.at + v.v.length);
  if (!/,\s*$/.test(before)) return false;
  if (/^\s*assert\s[^(]/.test(before)) return !after.trim();
  if (/\bexpect\([^()]*(?:\([^()]*\)[^()]*)*,\s*$/.test(before)) return /^\s*\)\s*\./.test(after);
  const call = /\b(assert(?:[\w!]*)(?:\.\w+)*)\s*\((.*)$/.exec(before);
  if (!call || !/^\s*,?\s*\)\s*;?\s*$/.test(after)) return false;
  let args = call[2];
  let n = 0;
  for (let one = firstOf(args); one !== args; one = firstOf(args)) {
    n++;
    args = args.slice(one.length + 1);
  }
  return (
    n >=
    (/^assert!?$|(?:\.|assert_?)(?:ok|is_?true|is_?false|true|false|exists|is_?none|is_?not_?none|is_?null|is_?not_?null)$/i.test(
      call[1],
    )
      ? 1
      : 2)
  );
};
/** two texts, each from a little before the first word that differs, so that what changed is never what's cut off */
const wordsApart = (a, b) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const at = Math.max(a.length, b.length) > 40 && i > 14 ? a.lastIndexOf(' ', i - 1) + 1 : 0;
  const from = (s) => `“${at ? '…' : ''}${short(s.slice(at), 40)}”`;
  return `${from(a)} is now ${from(b)}`;
};
/** an assert stops when what it says isn't so; an if, when what it asks is */
const stopsAt = (s) =>
  /^\s*(?:unless|guard|assert\w*|require|invariant|ensure)\b/.test(s) ? 'unless' : 'when';
/** `x > 0, "too small"` → `x > 0` */
const firstOf = (s) => {
  let d = 0;
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = '';
    } else if (/["'`]/.test(c)) q = c;
    else if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) d--;
    else if (c === ',' && !d) return s.slice(0, i);
  }
  return s;
};
/** the question a check asks: "if (!user.isAdmin) return" → "!user.isAdmin" */
const condition = (s) => {
  // (assert.equal(a, b) says what it asks only as a whole)
  const whole = /^\s*(assert\w*\.\w+\(.*\));?\s*$/.exec(s);
  if (whole) return whole[1];
  const t = s
    .trim()
    .replace(
      /^\}?\s*(?:else\s+)?(?:if|elif|unless|when|guard|assert\w*|require|invariant|ensure)\s*/,
      '',
    );
  const claims = stopsAt(s) === 'unless';
  if (t.startsWith('(')) {
    let d = 0;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '(') d++;
      // (`(a or b) and c:` opens with a bracket that isn't around all of it)
      if (t[i] === ')' && !--d) {
        if (/^\s*(?:and|or|&&|\|\||[=!<>]=?|[-+*/%]|is|in|not)(?![\w])/.test(t.slice(i + 1))) break;
        return claims ? firstOf(t.slice(1, i)) : t.slice(1, i);
      }
      if (i === t.length - 1) return `${t.slice(1).trim()} …`;
    }
  }
  if (/\($/.test(t)) return `${t}…)`;
  return (
    (claims ? firstOf(t) : t)
      .replace(/:\s*(?:return.*|raise.*)?$/, '')
      // (where the block opens, not a set written out: `not in {1, 2}`)
      .replace(/(?<!(?:\b(?:in|is|and|or|not)|[=<>(,&|])\s*)\s*\{.*$/, '')
      .replace(/\s+else.*$/, '')
  );
};
/**
 * One edit made in many places (a name changed everywhere): what it was, what it is, and the lines it touched, so it
 * can be told once. @param {any[]} files
 */
export function sweeps(files) {
  const found = new Map();
  const words = (s) => s.match(/[\w$]+|\s+|[^\w\s$]/g) || [];
  for (const f of files) {
    if (f.binary || kindOf(f.p) === 'made' || kindOf(f.p) === 'docs') continue;
    for (const h of f.hunks) {
      const plus = h.rows.filter((r) => r.t === '+' && r.s.trim());
      const taken = new Set();
      for (const a of h.rows) {
        if (a.t !== '-' || !a.s.trim() || a.s.length > 400) continue;
        for (const b of plus) {
          if (taken.has(b) || Math.abs(b.s.length - a.s.length) > 60) continue;
          const [x, y] = [words(a.s.trim()), words(b.s.trim())];
          let i = 0;
          while (i < x.length && x[i] === y[i]) i++;
          let j = 0;
          while (
            j < x.length - i &&
            j < y.length - i &&
            x[x.length - 1 - j] === y[y.length - 1 - j]
          )
            j++;
          const [o, n] = [x.slice(i, x.length - j), y.slice(i, y.length - j)];
          if (x.length - o.length < 2 || o.length > 7 || n.length > 7 || (!o.length && !n.length))
            continue;
          const [from, to] = [o.join('').trim(), n.join('').trim()];
          if (!/[A-Za-z]{2}/.test(from + to) || /^["'`\d]/.test(from || to)) continue;
          taken.add(b);
          const key = `${from}\u0000${to}`;
          if (!found.has(key)) found.set(key, { from, to, at: [] });
          found.get(key).at.push({ p: f.p, line: b.b, a, b });
          break;
        }
      }
    }
  }
  return [...found.values()]
    .filter((x) => x.at.length >= 4 && x.from && x.to)
    .sort((a, b) => b.at.length - a.at.length)
    .slice(0, 6);
}
const SIGN = /^(?:[<>]=?|[=!]==?|&&|\|\||\?\?|!|await|and|or|not|\+|-|\*|\/|%)$/;
/** `==` to `<=` asks something else, not the opposite */
const opposite = (a, b) =>
  /^(?:!|not)?$/.test(a || b) && a !== b
    ? !a || !b
    : ['== !=', '=== !==', '< >=', '> <='].some((x) => x === `${a} ${b}` || x === `${b} ${a}`);
const SIGNS = {
  '> >=': 'The value itself counts now too.',
  '< <=': 'The value itself counts now too.',
  '>= >': 'The value itself no longer counts.',
  '<= <': 'The value itself no longer counts.',
  '&& ||': 'One of them is enough now, where it needed both.',
  'and or': 'One of them is enough now, where it needed both.',
  '|| &&': 'It needs both now, where one was enough.',
  'or and': 'It needs both now, where one was enough.',
  '|| ??': 'Zero and empty text are kept now.',
  '?? ||': 'Zero and empty text now count as missing.',
};
/** the part of an "and" that one line had and the other, the same but for it, hasn't */
function lessAsked(a, b) {
  const [x, y] = [a.trim(), b.trim()];
  if (x.length <= y.length || x.length > 300 || /\|\||\bor\b|</.test(x)) return '';
  let i = 0;
  while (i < y.length && x[i] === y[i]) i++;
  let j = 0;
  while (j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  if (i + j < y.length) return '';
  // (`a and b)` → `a)`: what's missing may start at the sign, or end at it)
  for (let k = i; k >= 0 && k >= i - 6; k--) {
    const cut = x.slice(k, k + x.length - y.length);
    if (x.slice(0, k) + x.slice(k + cut.length) !== y) continue;
    const m =
      /^\s*(?:&&|and\b)\s*(\S.*?)\s*$/.exec(cut) || /^\s*(\S.*?)\s*(?:&&|\band)\s*$/.exec(cut);
    if (m && !/&&|\band\b/.test(m[1]) && level(m[1])) return m[1];
  }
  return '';
}
/** every bracket opened in it is closed in it */
const level = (s) => {
  let d = 0;
  for (const c of s) {
    if ('([{'.includes(c)) d++;
    if (')]}'.includes(c) && --d < 0) return false;
  }
  return !d && (s.match(/["'`]/g) || []).length % 2 === 0;
};
/** a value that says "nothing here": what a check may give back instead of an answer */
const PLAIN = String.raw`(?:null|undefined|None|nil|true|false|True|False|-?\d+(?:\.\d+)?|''|""|\[\s*\]|\{\s*\})`;
/** did `return n ? … : null` already give back a plain value when `n` is so (or, with `yes` false, when it isn't)? */
const plainWhen = (line, n, yes) => {
  // (one question only: with a second inside it, which answer belongs to which can't be read off the line)
  const s = String(line || '').replace(
    /(["'`])((?:\\.|(?!\1).)*)\1/g,
    (_, q, x) => q + (x && 'x') + q,
  );
  const from = /(?:^\s*\}?\s*return\b|=>)\s*(.*)$/.exec(s)?.[1];
  if (!from) return false;
  const name = String.raw`(!|not\s)?\s*${n.replace(/[.$]/g, '\\$&')}`;
  const end = String.raw`\s*[;,)}\]]*\s*$`;
  const js = new RegExp(String.raw`^\(?\s*${name}\s*\?(?![.?])([^?]*)$`).exec(
    from.replace(/\?\?|\?\./g, '  '),
  );
  const py = !js && new RegExp(String.raw`^(.*?)\s+if\s+${name}\s+else\s+(.*)$`).exec(from);
  if (!js && (!py || /\sif\s/.test(py[1] + py[3]))) return false;
  const first = yes === !(js ? js[1] : py[2]);
  if (js) return new RegExp(first ? `^\\s*${PLAIN}\\s*:` : `:\\s*${PLAIN}${end}`).test(js[2]);
  return new RegExp(`^\\(?\\s*${PLAIN}${end}`).test(first ? py[1] : py[3]);
};
/** Is line `line`, column `col` in a `try` of its own function (or its `catch`, when a `finally` follows)? Then what
 *  goes wrong is caught there only if it's waited for there. @param {string[]} L the file, strings and notes blanked */
function inTry(L, line, col, fam) {
  if (fam === 'py') {
    const into = (l) => /^\s*/.exec(l)[0].length;
    let deep = into(L[line - 1]);
    for (let i = line - 2; i >= 0 && deep; i--) {
      if (!L[i].trim() || into(L[i]) >= deep) continue;
      deep = into(L[i]);
      if (/^\s*(?:async\s+)?def\b|^\s*class\b/.test(L[i])) return false;
      if (/^\s*(?:try\s*:|with\b)/.test(L[i])) return true;
      if (/^\s*(?:except|else)\b/.test(L[i]))
        for (let j = i + 1; j < L.length; j++) {
          if (!L[j].trim() || into(L[j]) > deep) continue;
          if (into(L[j]) === deep && /^\s*finally\s*:/.test(L[j])) return true;
          if (into(L[j]) < deep || !/^\s*(?:except|else)\b/.test(L[j])) break;
        }
    }
    return false;
  }
  const text = L.join('\n');
  let at = L.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + col;
  let d = 0;
  while (--at >= 0) {
    if (text[at] === '}') d++;
    if (text[at] !== '{' || d-- > 0) continue;
    d = 0;
    const head = text.slice(Math.max(0, at - 600), at).trimEnd();
    if (/\btry$/.test(head)) return true;
    if (/\bcatch\s*(?:\([^()]*\))?$/.test(head)) {
      let [e, deep] = [at + 1, 1];
      for (; e < text.length && deep; e++) deep += text[e] === '{' ? 1 : text[e] === '}' ? -1 : 0;
      if (/^\s*finally\b/.test(text.slice(e, e + 200))) return true;
      continue;
    }
    if (/=>$|\bfunction\b[^{};]*$/.test(head)) return false;
    // `name(…) {`, or `name(…): Promise<void> {`: a function. `if (…) {` isn't
    const typed = /\)\s*:[^(){};=?]*$/.exec(head);
    let k = typed ? head.length - typed[0].length : head.length - 1;
    if (head[k] !== ')') continue;
    for (let p = 0; k >= 0; k--) {
      if (head[k] === ')') p++;
      if (head[k] === '(' && !--p) break;
    }
    const before = head.slice(0, Math.max(0, k));
    if (/\busing\s*$/.test(before)) return true;
    if (typed && /\bcase\b[^\n]*$/.test(before)) continue;
    if (!/(?:^|[^\w$.])(?:if|for|while|switch|with|await|lock|synchronized)\s*$/.test(before))
      return false;
  }
  return false;
}
/** `welcome`, from `import { email as welcome }`: the name it has where it comes from
 *  @param {string} called @param {string[]} L the file, strings and notes blanked */
function broughtAs(called, L) {
  const name = called.split('.')[0].replace(/\$/g, '\\$&');
  return new RegExp(`([\\w$]+) as ${name}(?![\\w$])`).exec(L.join('\n'))?.[1] || '';
}
/** An `await` that went from a line whose value goes to someone else: whoever gets it waits for it.
 *  @param {string} a the line before @param {string} b the line now @param {string[]} L the file now, strings and notes
 *  blanked @param {number} line @param {string} fam @param {{start: number} | undefined} home */
function handedOn(a, b, L, line, fam, home) {
  const times = (s, rx) => (s.match(rx) || []).length;
  const above =
    L.slice(Math.max(0, line - 5), line - 1)
      .filter((l) => l.trim())
      .at(-1)
      ?.trimEnd() || '';
  // handed back: `return await x()`. (`return f(await x())` hands back something else)
  const back = /\breturn\s+await\b/g;
  const opened = /\breturn\s*\($/.test(above);
  if (times(a, back) > times(b, back) || opened) {
    // (Python: what an `async def` gives back isn't waited for a second time)
    if (fam === 'py' && /^\s*async\b/.test(L[(home?.start || 0) - 1] || '')) return false;
    return !inTry(L, line, opened ? 0 : Math.max(0, L[line - 1].search(/\breturn\b/)), fam);
  }
  const arrow = /=>\s*await\b/g;
  if (times(a, arrow) > times(b, arrow) || /=>\s*\(?$/.test(above)) return true;
  // (these two only when the line opens with it: `x = await y()` in a list of arguments is still its own)
  if (!/^\s*await\b/.test(a)) return false;
  if (/[(,[]$/.test(above)) return !/\b(?:if|elif|while|switch|for|await)\s*\($/.test(above);
  // the second half of a `? :`, or an object's value. (A `:` also opens a block in Python, and ends `case 1:`)
  if (fam === 'py' || !/:$/.test(above) || /^\s*(?:case|default)\b/.test(above)) return false;
  return (
    /\?(?![.?:]).*:$/.test(above.replace(/\?\?/g, '  ')) ||
    (/^\s*(?:[\w$]+|(["'`]).*\1|\[.*\])\s*:$/.test(above) && !/;\s*$/.test(b))
  );
}
/** two lines the same but for one sign: which it was, and which it is */
function signs(a, b) {
  const words = (s) =>
    s.trim().match(/(["'`])(?:\\.|(?!\1).)*\1|[\w$]+|=>|[<>=!]=?=?|&&|\|\||\?\?|\?\.|[^\s\w]/g) ||
    [];
  const [x, y] = [words(a), words(b)];
  if (x.length < 3 || Math.abs(x.length - y.length) > 1) return null;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  let j = 0;
  while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
  const [o, n] = [x.slice(i, x.length - j), y.slice(i, y.length - j)];
  if (o.length > 1 || n.length > 1 || (!o.length && !n.length)) return null;
  if (![...o, ...n].every((w) => SIGN.test(w))) return null;
  // (one more or one fewer && is a line broken in another place; only these mean something alone)
  if ((!o.length || !n.length) && !/^(?:!|not|await)$/.test(o[0] || n[0])) return null;
  // (<div> to <div, or a type written another way, is no question)
  if (/^\s*<|^\s*import|=>\s*$/.test(a) && /[<>]/.test(`${o}${n}`)) return null;
  // (== and === mostly mean the same)
  if (/^[=!]==?$/.test(o[0] || '') && /^[=!]==?$/.test(n[0] || '') && o[0][0] === n[0][0])
    return null;
  return [o[0] || '', n[0] || ''];
}
/** what a check does when it refuses is still there, as often as before: then it was rewritten, not taken out */
const survives = (gone, r, now, fresh) => {
  const said = gone
    .filter((x) => x.a >= r.a && x.a - r.a <= 4)
    .flatMap((x) => [...x.s.matchAll(/(["'`])((?:\\.|(?!\1).){9,})\1/g)].map((m) => m[2]));
  if (!said.length || !fresh.length) return false;
  // the refusal is there still, with a question newly asked just above it
  const L = now.split('\n');
  return said.some((t) =>
    L.some(
      (l, i) =>
        l.includes(t) &&
        fresh.some(
          (x) =>
            x.b <= i + 1 &&
            i + 1 - x.b <= 7 &&
            /\b(?:if|unless|guard|when|assert\w*|case|else)\b|&&|\|\||[<>]|\?/.test(x.s),
        ),
    ),
  );
};
/** a check that turns up again in another place, by the unusual names in it */
const movedTo = (check, checks) => {
  const names = (condition(check).match(/[A-Za-z_$][\w$]{5,}/g) || []).filter(
    (n) =>
      !/^(?:typeof|instanceof|number|string|object|undefined|request|response|options|length)$/.test(
        n,
      ),
  );
  return (
    names.length > 0 &&
    checks.some((c) => names.some((n) => c.includes(n)) && alike(c, check) > 0.3)
  );
};
/** does this code still ask about the same things a check did? @param {string} check @param {string} body */
const asks = (check, body) => {
  const names = (
    condition(check)
      .replace(/(["'`]).*?\1/g, '')
      .match(/[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*/g) || []
  )
    .filter(
      (n) =>
        !/^(?:typeof|instanceof|in|not|and|or|is|null|undefined|true|false|None|True|False|nil|len|err|self|this)$/.test(
          n,
        ),
    )
    .map((n) => n.replace(/\?\./g, '.'));
  if (!names.length) return false;
  return body.split('\n').some((l) => {
    const t = l.replace(/\?\./g, '.');
    return (
      /\bif\b|\?|&&|\|\||\bunless\b|\bguard\b|\bwhile\b|\bassert|\bcase\b|\breturn\b.*[<>=!]=?/.test(
        t,
      ) &&
      names.every((n) => new RegExp(`(?<![\\w$.])${n.replace(/[.$]/g, '\\$&')}(?![\\w$])`).test(t))
    );
  });
};
/** how alike two pieces of code are, 0 to 1, by the words they share */
export function alike(a, b) {
  const w = (s) => s.match(/[\w$]+/g) || [];
  const [x, y] = [w(a), w(b)];
  if (!x.length || !y.length) return 0;
  const bag = new Map();
  for (const t of x) bag.set(t, (bag.get(t) || 0) + 1);
  let hit = 0;
  for (const t of y)
    if (bag.get(t) > 0) {
      hit++;
      bag.set(t, bag.get(t) - 1);
    }
  return (2 * hit) / (x.length + y.length);
}
export { baseName, code, plural, say, short, wordsIn, STOP };
