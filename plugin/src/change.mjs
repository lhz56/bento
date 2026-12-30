// What changed, and what mattered, in statements that are true because they were read from the code: a number that
// went from 3 to 10, a check that's gone, a function that now takes one more thing while four callers don't pass it.
// No AI, and nothing is run. Then: which of these did your agent's own summary mention?
import { family, mask, paramNames, symbols } from './symbols.mjs';

const TEST = /(^|\/)(__tests__|tests?|test-d|testutils?|specs?|e2e|cypress|__mocks__|fixtures?|testdata)\/|[._-](test|spec|e2e|stories)\.[a-z]+$|(^|\/)tests?\.[a-z]+$|(^|\/)scripts\/(?:smoke|test|check|bench)[-_.]|(^|\/)(test_[^/]*|conftest)\.py$|_test\.(go|py|rb|exs)$/i;
const DOCS = /\.(md|mdx|rst|txt|adoc)$|(^|\/)(docs?|LICENSE|CHANGELOG|AUTHORS)(\/|$)/i;
const LOCK = /(^|\/)([\w.-]*-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|uv\.lock|Cargo\.lock|Gemfile\.lock|composer\.lock|go\.sum|Podfile\.lock)$/;
const MADE = /(^|\/)(dist|build|out|vendor|third_party|generated|__generated__|\.next)\/|\.(min|bundle|generated)\.[a-z]+$|\.(map|snap)$|_pb2?\.\w+$/;
const STYLE = /\.(css|scss|sass|less)$/;
const DATA = /\.(json|ya?ml|toml|ini|cfg|csv|xml|lock|env\.example|svg)$/i;
export const kindOf = (p) =>
  LOCK.test(p) || MADE.test(p) ? 'made' : TEST.test(p) ? 'test' : DOCS.test(p) ? 'docs' : STYLE.test(p) ? 'style' : family(p) || /\.(html?|sql|sh|prisma|graphql)$/.test(p) ? 'code' : DATA.test(p) || /(^|\/)(Dockerfile|Makefile|Procfile)$/.test(p) ? 'config' : 'other';

const baseName = (p) => p.split('/').pop();
const say = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim();
const short = (s, n = 64) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const code = (s, n = 64) => `\`${short(String(s).trim().replace(/`/g, "'"), n)}\``;
const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith('s') ? w : `${w}s`}`;

// a value nobody should see on a screen or in a file of ours
const SECRET = /\bsk-(?:ant-|proj-|live-)?[A-Za-z0-9_-]{20,}|\b(?:sk|rk|pk)_live_[A-Za-z0-9]{16,}|\bgh[posur]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{40,}|\bxox[abpr]-[\w-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{35}\b|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}|\bglpat-[\w-]{20,}|\bwhsec_[\w+/=]{20,}|\bSG\.[\w-]{16,}\.[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
const SECRETISH = /\b(?:api[_-]?key|secret|token|passw(?:or)?d|private[_-]?key|credential)s?\b["']?\s*[:=]\s*["'`][^"'`\s${]{12,}["'`]/i;
export const holdsSecret = (s) => SECRET.test(s) || (SECRETISH.test(s) && !/example|placeholder|your[_-]|xxxx|test|dummy|changeme|<|process\.env/i.test(s));
export const hide = (s) => (holdsSecret(s) ? s.replace(/(["'`])[^"'`]{8,}\1/g, '$1••••••$1').replace(SECRET, '••••••') : s);

const LIT = /(["'`])((?:\\.|(?!\1).)*)\1|(?<![\w$.])-?\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b|\b(?:true|false|True|False)\b/g;
const literals = (s) => [...s.matchAll(LIT)].map((m) => ({ v: m[0], at: m.index, text: m[2] }));
const bones = (s) => s.replace(LIT, '§').replace(/\s+/g, '').replace(/[;,]$/, '');
/** what a value belongs to: the nearest name before it on its line, or the name of the thing it's in */
const nameBefore = (s, at) => {
  const b = s.slice(0, at);
  const m = /([\w$.]+)\s*(?:\?\?|\|\|)?\s*(?:===?|!==?|[<>]=?|[:=]|\+=|-=)\s*(?:[\w$.]+\s*\*\s*)?["'(]?$/.exec(b) || /([\w$]+)\(\s*$/.exec(b) || /([\w$.]+)[^\w$]*$/.exec(b);
  return m ? m[1].split('.').pop() : '';
};

const CHECK = /^\s*(?:\}?\s*(?:else\s+)?if|elif|unless|guard|assert\w*|require|invariant|ensure|when)\b/;
// (turning something away: an error, or leaving with nothing. Returning an answer isn't a check, it's the work)
const REFUSES = /\b(?:throw|raise|(?<!\.\s*)abort|reject|deny|forbidden|unauthori[sz]ed|redirect|panic!?|exit|assert\w*|invariant)\b|\b40[0-9]\b|\breturn\s*(?:;|$|\}|null\b|undefined\b|false\b|None\b|False\b|nil\b|err\b|''|""|\[\]|\{\s*\}|next\(\s*(?:new|err))/im;
const TURNS_AWAY = /\b(?:throw|raise|(?<!\.\s*)abort|reject|deny|forbidden|unauthori[sz]ed|redirect|panic!?|invariant)\b|\b40[0-9]\b|\breturn\s*(?:err\b|fmt\.Errorf|errors\.)/i;
const GUARD_WORD = /\b(?:auth\w*|permission\w*|is_?admin|role|owner\w*|sanitiz\w*|validat\w*|verif\w*|csrf|allowed|forbid\w*|signature)\b/i;
const UNFINISHED = /\b(?:TODO|FIXME|XXX|HACK)\b|not (?:yet )?implemented|\bplaceholder (?:implementation|data|for)\b|\bmock(?:ed)? (?:data|response)\b|\bstub(?:bed)?\b.*(?:for now|later)|for now,/i;
const SILENCED = /@ts-(?:ignore|nocheck|expect-error)|eslint-disable|# ?noqa|# ?type: ?ignore|#\[allow\(|@SuppressWarnings|\/\/ ?nolint|\bas any\b|biome-ignore|rubocop:disable/;
const SKIP = /\b(?:it|test|describe)\.skip\b|\b(?:xit|xtest|xdescribe)\(|@pytest\.mark\.skip|@unittest\.skip|\bt\.Skip\(|#\[ignore\]|@Disabled\b|@Ignore\b/;
const EXPECT = /\b(?:expect|assert\w*|should|require)\b\s*[.(]|^\s*assert\b|\.to(?:Be|Equal|Have|Match|Throw)\w*\(/;
const ROUTE = /\b(?:app|router|server|api|r|e|mux|route|blueprint|bp|fastify)\.(get|post|put|patch|delete|GET|POST|PUT|PATCH|DELETE|HandleFunc|Handle|route)\(\s*["'`](\/[^"'`]*)["'`]/;
const DECOR = /@(?:app|router|api|bp|blueprint)\.(get|post|put|patch|delete|route)\(\s*["'](\/[^"']*)["']/;
const ENVS = /(?:process\.env\.|import\.meta\.env\.|os\.environ(?:\.get)?[([]\s*["']|os\.getenv\(\s*["']|getenv\(\s*["']|Deno\.env\.get\(\s*["']|os\.Getenv\(\s*["']|env::var\(\s*["']|ENV\[["'])([A-Z][A-Z0-9_]{2,})/g;
const REACH_OUT = /\bfetch\(\s*["'`](https?:\/\/[^"'`/]+)|\baxios\.\w+\(\s*["'`](https?:\/\/[^"'`/]+)|requests\.\w+\(\s*f?["'](https?:\/\/[^"'/]+)/;
const DESTROY = /\b(?:DROP\s+(?:TABLE|COLUMN|DATABASE)|TRUNCATE\s+TABLE|DELETE\s+FROM\s+\w+\s*(?:;|$|["'`]))|\brm\s+-rf\b|\brmtree\(|\bunlinkSync\(|\brmSync\(|\.deleteMany\(\s*(?:\{\s*\})?\s*\)|\bshutil\.rmtree/i;
const JSX_TEXT = />\s*([^<>{}]*[A-Za-z][^<>{}]*?)\s*</;
const UI_ATTR = /\b(?:placeholder|title|label|aria-label|alt|heading|message|text|description)\s*[=:]\s*(?:\{\s*)?["'`]([^"'`]{2,})["'`]/;

/** @typedef {{ kind: string, weight: number, title: string, more?: string, p: string, line: number, side: 'now' | 'was',
 *   name?: string, was?: string, now?: string, words?: string[], need?: string[], where?: { p: string, line: number }[] }} Fact */

const same = (a, b) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '');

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
      facts.push({ kind: 'package', weight: real(n) ? 58 : 30, title: `Added a package: ${code(n)}`, more: real(n) ? 'Code from outside your project now runs in it.' : 'Used while building, not by the people using it.', p, line: line(n), side: 'now', name: n, need: [n], now: `"${n}": "${y[n]}"` });
    for (const n of Object.keys(x).filter((k) => !(k in y)).slice(0, 6))
      facts.push({ kind: 'package', weight: 34, title: `Removed a package: ${code(n)}`, p, line: 1, side: 'was', name: n, need: [n], was: `"${n}": "${x[n]}"` });
    for (const n of Object.keys(y).filter((k) => x[k] && x[k] !== y[k]).slice(0, 6)) {
      const big = (/\d+/.exec(x[n]) || [])[0] !== (/\d+/.exec(y[n]) || [])[0];
      facts.push({ kind: 'package', weight: big ? 44 : 14, title: `${code(n)} moved from ${x[n]} to ${y[n]}`, more: big ? 'A big jump: things may work differently.' : '', p, line: line(n), side: 'now', name: n, need: [n], was: `"${n}": "${x[n]}"`, now: `"${n}": "${y[n]}"` });
    }
    for (const n of Object.keys(b.scripts || {}).filter((k) => a.scripts?.[k] && a.scripts[k] !== b.scripts[k]).slice(0, 4))
      facts.push({ kind: 'config', weight: 26, title: `The ${code(n)} command does something else now`, p, line: line(n), side: 'now', name: n, need: [n], was: a.scripts[n], now: b.scripts[n] });
  } catch {}
  return facts;
}

/** what one line's own words say, for matching against a summary */
const wordsIn = (s) => [...new Set(say(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)))];
const STOP = new Set('the and for with from this that into its was are has have had not but you your our out now new old get set use used can will all any one two add added adds change changed changes update updated updates fix fixed file files code line lines function test tests const let var return true false null undefined string number value values name data type types app src lib index main util utils helper helpers component components'.split(' '));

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
  if (baseName(p) === 'package.json') return { facts: manifest(p, was, now), pieces: [] };
  const gone = f.hunks.flatMap((h) => h.rows.filter((r) => r.t === '-'));
  const come = f.hunks.flatMap((h) => h.rows.filter((r) => r.t === '+'));
  const goneSet = new Set(gone.map((r) => r.s.trim()));
  const comeSet = new Set(come.map((r) => r.s.trim()));
  // a line that only moved, or only changed its spaces, isn't news
  const lost = gone.filter((r) => r.s.trim() && !comeSet.has(r.s.trim()) && !swept.has(r));
  const fresh = come.filter((r) => r.s.trim() && !goneSet.has(r.s.trim()) && !swept.has(r));
  const isTest = kind === 'test';
  const add = (x) => facts.push({ p, side: 'now', ...x });

  for (const r of fresh) if (r.s.length < 2000 && holdsSecret(r.s)) add({ kind: 'secret', weight: 99, title: 'A secret looks to be written in the code', more: 'Anyone who can read the code can use it. Move it to a private setting and make a new one.', line: r.b, now: hide(r.s), words: ['secret', 'key', 'token'] });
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

  // ---- the things that came, went and changed
  const pieces = [];
  const Am = new Map(A.map((s) => [s.id, s]));
  const Bm = new Map(B.map((s) => [s.id, s]));
  const bodyOf = (lines, s) => lines.slice(s.start - 1, s.end).join('\n');
  const isReq = (lines, s) => s.kind === 'value' && /require\(|import\(/.test(lines[s.start - 1]);
  const goneThings = [];
  for (const s of B) {
    const o = Am.get(s.id);
    if (!o) {
      if (!isReq(mB, s)) pieces.push({ what: 'new', s, p, lines: s.end - s.start + 1 });
    } else if (!same(bodyOf(mA, o), bodyOf(mB, s))) pieces.push({ what: 'changed', s, o, p, lines: Math.max(s.end - s.start, o.end - o.start) + 1 });
  }
  for (const o of A) if (!Bm.has(o.id) && !isReq(mA, o)) goneThings.push(o);
  // one that left as another came, saying nearly the same: it was renamed
  for (const o of goneThings) {
    const body = bodyOf(mA, o).split(o.name).join('');
    const twin = pieces.find((x) => x.what === 'new' && !x.renamed && x.s.kind === o.kind && alike(body, bodyOf(mB, x.s).split(x.s.name).join('')) > 0.75);
    if (twin && twin.s.name === o.name) {
      // (the same thing in another place: it moved)
      twin.what = 'changed';
      twin.o = o;
      twin.renamed = twin.moved = true;
    } else if (twin) {
      twin.what = 'renamed';
      twin.o = o;
      twin.renamed = true;
    } else pieces.push({ what: 'gone', s: o, o, p, lines: o.end - o.start + 1 });
  }
  // a class counts through its methods
  const inner = new Set(pieces.filter((x) => x.s.in).map((x) => `${x.what === 'gone' ? 'a' : 'b'}${x.s.in}`));
  const fresh2 = new Set(pieces.filter((x) => x.what === 'new' && x.s.kind === 'class').map((x) => x.s.name));
  const shown = pieces.filter((x) => !(x.what === 'new' && fresh2.has(x.s.in)) && !(x.s.kind === 'class' && x.what === 'changed' && inner.has(`b${x.s.name}`)));

  for (const x of shown) {
    if (x.what === 'changed' && x.s.kind === 'function') {
      const [a, b] = [paramNames(x.o.sig), paramNames(x.s.sig)];
      const more = b.filter((n) => !a.includes(n));
      const less = a.filter((n) => !b.includes(n));
      if ((more.length || less.length) && a.join() !== b.join()) {
        x.takes = { was: a, now: b, more, less, needs: b.length > a.length && !/=|\?/.test(lastParam(x.s.sig)) };
        const t = more.length && less.length ? `${code(x.s.name)} takes different things now` : more.length ? `${code(x.s.name)} now takes ${more.slice(0, 3).map((n) => code(n, 40)).join(', ')}` : `${code(x.s.name)} no longer takes ${less.slice(0, 3).map((n) => code(n, 40)).join(', ')}`;
        add({ kind: 'takes', weight: isTest ? 12 : 46, title: t, line: x.s.start, name: x.s.name, was: am[x.o.start - 1], now: bm[x.s.start - 1], need: [x.s.name], words: more.concat(less) });
      }
    }
  }

  // ---- values, words on the screen, checks, and the rest, line by line
  const used = new Set();
  for (const h of f.hunks) {
    const minus = h.rows.filter((r) => r.t === '-' && r.s.trim() && !comeSet.has(r.s.trim()) && !swept.has(r));
    const plus = h.rows.filter((r) => r.t === '+' && r.s.trim() && !goneSet.has(r.s.trim()) && !swept.has(r));
    for (const a of minus) {
      if (!realA(a) && kind === 'code') continue;
      const b = plus.find((x) => !used.has(x) && bones(x.s) === bones(a.s) && bones(a.s).length > 1);
      if (!b) continue;
      const la = literals(a.s);
      const lb = literals(b.s);
      const diff = la.map((v, i) => [v, lb[i]]).filter(([x, y]) => y && x.v !== y.v);
      if (!diff.length || diff.length > 3) continue;
      if (/\b(?:from|import|require)\b/.test(a.s)) continue;
      // (in a test, only what it expects counts, not what it's called)
      if (isTest && (!EXPECT.test(b.s) || (diff.length > 1 && diff.every(([v]) => v.text != null)))) continue;
      used.add(b);
      a.paired = b.paired = true;
      const [x, y] = (isTest && diff.find(([v]) => v.text == null)) || diff[0];
      const home = inB(b.b);
      if (x.text != null && /\w+:"/.test(x.text)) continue; // (Go's notes on a field)
      const wordy = x.text != null && /[A-Za-z]{2,}\s|^[A-Z]/.test(x.text || y.text || '');
      const seen = JSX_TEXT.test(b.s) || UI_ATTR.test(b.s);
      if (x.text != null && (wordy || seen) && !isTest) {
        if (kind === 'code' || seen) add({ kind: 'words', weight: seen ? 40 : 28, title: `Words changed: “${short(x.text, 40)}” is now “${short(y.text, 40)}”`, line: b.b, was: a.s, now: b.s, words: wordsIn(y.text), need: [] });
        continue;
      }
      if (x.text != null && x.text.length > 60) continue;
      // a place in a list (row[1]) and a hash, a tag or a date made by a tool say nothing to a person
      if (/\[\s*$/.test(b.s.slice(0, y.at)) && /^\s*\]/.test(b.s.slice(y.at + y.v.length))) continue;
      const made = /\b(?=\w*\d)[a-f0-9]{7,}\b|[?&]v=|^\d{4}-\d\d-\d\d|integrity|sha\d+-/i.test(`${x.text ?? ''} ${y.text ?? ''}`);
      const nm = nameBefore(b.s, y.at) || home?.name || '';
      const css = kind === 'style';
      const asset = /^(?:href|src|srcset|poster)$/i.test(nm) || /\.(?:css|js|png|jpe?g|svg|webp|mp4|woff2?)(?:$|\?)/.test(y.text || '');
      const bump = /version|build|rev(?:ision)?$/i.test(nm);
      const weight = made ? 6 : isTest ? 16 : css ? 12 : asset ? 18 : bump ? 26 : kind === 'config' ? 38 : /limit|max|min|timeout|retr|ttl|expire|rate|price|cost|fee|tax|amount|size|count|threshold|delay|interval|days|hours|quota|port|model|temperature/i.test(nm + (home?.name || '')) ? 74 : 52;
      add({
        kind: 'value',
        more: home && home.name !== nm && kind === 'code' ? `In ${code(home.name)}.` : '',
        weight,
        title: nm ? `${code(nm)} went from ${lit(x.v)} to ${lit(y.v)}` : `${lit(x.v)} became ${lit(y.v)}`,
        line: b.b,
        name: nm,
        was: a.s,
        now: b.s,
        need: [nm].filter(Boolean),
        words: [strip(y.v), ...wordsIn(nm)],
        num: strip(y.v),
      });
    }
    // words between tags that changed with nothing else on the line
    if (kind === 'code' && !isTest)
      for (const a of minus) {
        if (a.paired) continue;
        const t = JSX_TEXT.exec(a.s)?.[1];
        const b = t && plus.find((x) => !x.paired && JSX_TEXT.test(x.s) && x.s.replace(JSX_TEXT, '><') === a.s.replace(JSX_TEXT, '><'));
        const n = b && JSX_TEXT.exec(b.s)[1];
        if (!n || n === t) continue;
        a.paired = b.paired = true;
        add({ kind: 'words', weight: 42, title: `Words on the screen changed: “${short(t, 40)}” is now “${short(n, 40)}”`, line: b.b, was: a.s, now: b.s, words: wordsIn(n), need: [] });
      }
  }

  const near = (rows, r, key) => (/\{\s*$|:\s*$|\)\s*$/.test(r.s) ? rows.filter((x) => x[key] >= r[key] && x[key] - r[key] <= 2) : [r]).map((x) => x.s).join('\n');
  if (kind === 'code') {
    for (const r of lost) {
      if (r.paired || !realA(r)) continue;
      const about = near(gone, r, 'a');
      const guard = GUARD_WORD.test(r.s);
      const firm = TURNS_AWAY.test(about);
      if (!CHECK.test(r.s) || !(REFUSES.test(about) || guard)) continue;
      // the same question asked again nearby, a little differently, is a check that changed, not one that's gone
      const twin = fresh.find((x) => CHECK.test(x.s) && !x.checked && alike(x.s, r.s) > 0.5);
      const home = inA(r.a);
      const whole = home && !Bm.has(home.id) && !pieces.some((x) => x.what === 'renamed' && x.o === home);
      if (whole) continue;
      if (twin) {
        twin.checked = true;
        if (twin.s.trim() !== r.s.trim()) add({ kind: 'check', weight: guard ? 76 : firm ? 58 : 36, title: `A check changed in ${code(home?.name || baseName(p))}`, more: 'It decides when this stops early.', line: twin.b, name: home?.name, was: r.s, now: twin.s, need: [home?.name].filter(Boolean), words: wordsIn(r.s) });
      } else if (movedTo(r.s, checks) || asks(r.s, home && Bm.get(home.id) ? bodyOf(cB, Bm.get(home.id)) : cB.join('\n'))) {
        // (the same thing is still asked, written another way round)
        add({ kind: 'check', weight: guard ? 58 : 34, title: `A check was rewritten${home ? ` in ${code(home.name)}` : ''}`, more: `It’s about ${code(condition(r.s), 70)}.`, line: Bm.get(home?.id)?.start || r.a, side: Bm.get(home?.id) ? 'now' : 'was', name: home?.name, was: r.s, need: [home?.name].filter(Boolean), words: wordsIn(condition(r.s)) });
      } else add({ kind: 'check-gone', weight: guard ? 92 : firm ? 74 : 48, title: `A check is gone from ${code(home?.name || baseName(p))}`, more: `It used to stop when ${code(condition(r.s), 70)}.`, line: r.a, side: 'was', name: home?.name, was: r.s, need: [home?.name].filter(Boolean), words: ['remove', 'removed', 'check', 'drop', 'dropped', ...wordsIn(condition(r.s))] });
    }
    for (const r of fresh) {
      const s = r.s;
      if (!realB(r)) {
        if (UNFINISHED.test(s)) add({ kind: 'unfinished', weight: 70, title: 'Something is left unfinished', more: `The code says: “${short(s.replace(/^[\s/*#<!-]+|[\s*/>-]+$/g, ''), 90)}”`, line: r.b, name: inB(r.b)?.name, now: s, words: ['todo', 'placeholder', 'stub', 'mock', 'unfinished', 'implemented', 'later'] });
        if (SILENCED.test(s)) add({ kind: 'silenced', weight: 48, title: 'A warning was switched off', more: 'The tool that checks the code was told to look away here.', line: r.b, now: s, words: ['ignore', 'disable', 'disabled', 'suppress', 'lint', 'silence'] });
        continue;
      }
      const home = inB(r.b);
      if (!r.checked && !isTest && CHECK.test(s) && REFUSES.test(near(come, r, 'b')) && home && Am.has(home.id))
        add({ kind: 'check-new', weight: GUARD_WORD.test(s) ? 50 : 36, title: `${code(home.name)} now checks something first`, more: `It stops when ${code(condition(s), 70)}.`, line: r.b, name: home.name, now: s, need: [home.name], words: wordsIn(condition(s)) });
      if (UNFINISHED.test(s) && !isTest) add({ kind: 'unfinished', weight: 70, title: 'Something is left unfinished', more: `The code says: ${code(s, 90)}`, line: r.b, name: home?.name, now: s, words: ['todo', 'placeholder', 'stub', 'mock', 'unfinished', 'implemented', 'later'] });
      if (/\bas any\b/.test(s) || SILENCED.test(s)) add({ kind: 'silenced', weight: 30, title: 'A warning was switched off', more: 'The tool that checks the code was told to look away here.', line: r.b, now: s, words: ['any', 'ignore', 'disable', 'suppress', 'cast'] });
      if (isTest) continue;
      if (/\bcatch\b[^{]*\{\s*\}|\bcatch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/.*)?$|^\s*except\b[^:]*:\s*(?:pass)?\s*$|\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*(?:\{\s*\}|null|undefined|\[\]|false)\s*\)/.test(s)) {
        // (the first thing it does that isn't a comment: nothing at all?)
        const next = mB.slice(r.b).find((l) => l.trim())?.trim() || '';
        const quietly = (t) => (t.match(/\.catch\(\s*\(?\s*\w*\s*\)?\s*=>|\bcatch\b[^{]*\{\s*\}|\bcatch\b/g) || []).length;
        if (quietly(mA.join('\n')) >= quietly(mB.join('\n'))) {
          // (as many as before: this one only moved)
        } else if (/\{\s*\}|pass\s*$|=>/.test(mB[r.b - 1]) || /^(?:\}|pass\b)/.test(next))
          add({ kind: 'swallow', weight: /cancel|close|release|abort|clean|dispose|unlink|destroy|storage|focus|scroll|revoke|unsubscribe/i.test(`${bm[r.b - 2] || ''} ${s}`) ? 36 : 60, title: `Errors are now ignored${home ? ` in ${code(home.name)}` : ''}`, more: 'If this fails, nobody is told.', line: r.b, name: home?.name, now: s, need: [home?.name].filter(Boolean), words: ['error', 'errors', 'catch', 'ignore', 'swallow', 'silently', 'fail'] });
      }
      const does = cB[r.b - 1] || '';
      const rt = ROUTE.exec(s) || DECOR.exec(s);
      if (rt && !lost.some((x) => (ROUTE.exec(x.s) || DECOR.exec(x.s))?.[2] === rt[2])) add({ kind: 'route', weight: 62, title: `A new address: ${code(`${/handle|route/i.test(rt[1]) ? '' : `${rt[1].toUpperCase()} `}${rt[2]}`)}`, more: 'Something outside can now call this.', line: r.b, now: s, need: [rt[2]], words: wordsIn(rt[2]) });
      for (const m of s.matchAll(ENVS)) if (!was.includes(m[1]) && !facts.some((x) => x.name === m[1])) add({ kind: 'setting', weight: 60, title: `Needs a new setting: ${code(m[1])}`, more: 'It won’t work until you set this, on your computer and wherever it runs.', line: r.b, name: m[1], now: s, need: [m[1]] });
      const out = REACH_OUT.exec(s);
      if (out) {
        const host = (out[1] || out[2] || out[3]).replace(/^https?:\/\//, '');
        if (!was.includes(host) && !/^(localhost|127\.|0\.0)/.test(host)) add({ kind: 'outside', weight: 64, title: `Now talks to ${code(host)}`, more: 'Your app sends something to another company’s computer here.', line: r.b, now: s, need: [host], words: wordsIn(host.replace(/^(api|www)\./, '').split('.')[0]) });
      }
      if (DESTROY.test(s) && !/^\s*[\[\/]/.test(does) && !/\bwhere\b/i.test(bm.slice(r.b - 1, r.b + 3).join(' '))) add({ kind: 'destroy', weight: 72, title: 'Something here deletes things for good', line: r.b, name: home?.name, now: s, words: ['delete', 'deletes', 'remove', 'drop', 'clean', 'cleanup'] });
    }
  }
  if (kind === 'config')
    for (const r of fresh) if (!r.paired && /\b(?:privileged|allow_all|0\.0\.0\.0|permissions?|public|cors|origin)\b/i.test(r.s) && facts.length < 12) add({ kind: 'config', weight: 34, title: 'Who can reach this may have changed', line: r.b, now: r.s, words: wordsIn(r.s) });
  if (isTest) {
    for (const r of fresh) if (SKIP.test(cB[r.b - 1] || '') && !/\?/.test(cB[r.b - 1])) add({ kind: 'test-off', weight: 82, title: 'A test was switched off', more: 'It no longer checks anything.', line: r.b, now: r.s, words: ['skip', 'skipped', 'disable', 'disabled'] });
    const [ea, eb] = [lost.filter((r) => EXPECT.test(r.s) && !r.paired).length, fresh.filter((r) => EXPECT.test(r.s) && !r.paired).length];
    if (f.status === 'gone') add({ kind: 'test-off', weight: 78, title: `A test file is gone: ${code(baseName(p))}`, line: 1, side: 'was', words: ['remove', 'removed', 'delete', 'deleted', 'test'], need: [baseName(p)] });
    else if (ea - eb >= 1 && ea > 0) add({ kind: 'test-less', weight: 64, title: `The tests check ${plural(ea - eb, 'thing')} fewer in ${code(baseName(p))}`, line: lost.find((r) => EXPECT.test(r.s)).a, side: 'was', was: lost.find((r) => EXPECT.test(r.s)).s, words: ['test', 'removed', 'assertion'] });
    const paired = facts.find((x) => x.kind === 'value');
    if (paired) {
      paired.kind = 'test-moved';
      paired.weight = 58;
      paired.title = `What a test expects changed in ${code(baseName(p))}`;
      paired.more = 'Was the code wrong, or was the test changed to agree with it?';
      paired.words = ['test', 'expect', 'expected', 'expectation', 'updated'];
      paired.need = [];
    }
  }
  if (fam === 'js' || fam === 'py') {
    const [a, b] = [packages(was, fam), packages(now, fam)];
    for (const [n, line] of b) if (!a.has(n) && f.status !== 'added') facts.push({ kind: 'uses', weight: 10, title: `Now uses ${code(n)}`, p, line, side: 'now', name: n, need: [n], quiet: true });
  }
  return { facts, pieces: shown };
}

const lastParam = (sig) => paramsRaw(sig).at(-1) || '';
const paramsRaw = (sig) => {
  const out = [];
  let d = 0;
  let c = '';
  for (const x of `${sig},`) {
    if ('([{<'.includes(x)) d++;
    if (')]}>'.includes(x)) d--;
    if (x === ',' && !d) {
      if (c.trim()) out.push(c);
      c = '';
    } else c += x;
  }
  return out;
};
const strip = (v) => String(v).replace(/^["'`]|["'`]$/g, '');
const lit = (v) => (/^["'`]/.test(v) ? `“${short(strip(v), 36)}”` : v.replace(/_/g, ''));
/** the question a check asks: "if (!user.isAdmin) return" → "!user.isAdmin" */
const condition = (s) => {
  const t = s.trim().replace(/^\}?\s*(?:else\s+)?(?:if|elif|unless|when|guard|assert\w*|require|invariant|ensure)\s*/, '');
  if (t.startsWith('(')) {
    let d = 0;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '(') d++;
      if (t[i] === ')' && !--d) return t.slice(1, i);
    }
    return `${t.slice(1).trim()} …`;
  }
  if (/\($/.test(t)) return `${t}…)`;
  return t.replace(/:\s*(?:return.*|raise.*)?$/, '').replace(/\s*\{.*$/, '').replace(/\s+else.*$/, '');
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
          while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
          const [o, n] = [x.slice(i, x.length - j), y.slice(i, y.length - j)];
          if (x.length - o.length < 2 || o.length > 7 || n.length > 7 || (!o.length && !n.length)) continue;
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
  return [...found.values()].filter((x) => x.at.length >= 4 && x.from && x.to).sort((a, b) => b.at.length - a.at.length).slice(0, 6);
}
/** a check that turns up again in another place, by the unusual names in it */
const movedTo = (check, checks) => {
  const names = (condition(check).match(/[A-Za-z_$][\w$]{5,}/g) || []).filter((n) => !/^(?:typeof|instanceof|number|string|object|undefined|request|response|options|length)$/.test(n));
  return names.length > 0 && checks.some((c) => names.some((n) => c.includes(n)) && alike(c, check) > 0.3);
};
/** does this code still ask about the same things a check did? @param {string} check @param {string} body */
const asks = (check, body) => {
  const names = (condition(check).replace(/(["'`]).*?\1/g, '').match(/[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*/g) || []).filter((n) => !/^(?:typeof|instanceof|in|not|and|or|is|null|undefined|true|false|None|True|False|nil|len|err|self|this)$/.test(n)).map((n) => n.replace(/\?\./g, '.'));
  if (!names.length) return false;
  return body.split('\n').some((l) => {
    const t = l.replace(/\?\./g, '.');
    return /\bif\b|\?|&&|\|\||\bunless\b|\bguard\b|\bwhile\b|\bassert|\bcase\b|\breturn\b.*[<>=!]=?/.test(t) && names.every((n) => new RegExp(`(?<![\\w$.])${n.replace(/[.$]/g, '\\$&')}(?![\\w$])`).test(t));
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
  for (const t of y) if (bag.get(t) > 0) {
    hit++;
    bag.set(t, bag.get(t) - 1);
  }
  return (2 * hit) / (x.length + y.length);
}
export { baseName, code, plural, say, short, wordsIn, STOP };
