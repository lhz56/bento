// The way through the code that a change sits on, in the order it runs: what leads to it, the step that changed, and what
// it calls next. Every step is a real function that calls the next one, read from the code with no AI. Where Bento can't
// follow a call, the way simply ends there: a step is never guessed.
import path from 'node:path';
import { family, mask, symbols } from './symbols.mjs';
import { kindOf } from './change.mjs';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stem = (p) => path.posix.basename(p).replace(/\.\w+$/, '');
// (what writes a log line or joins class names is called everywhere, and is never a step on the way)
const AIDE =
  /^(log(ger|ging)?|debug|warn|info|error|trace|print|assert|invariant|cn|cx|clsx|t|i18n|noop|sleep|format\w*|\w*(uuid|nanoid)\w*|toast)$|(Error|Exception|Warning)$/i;

/** the names by which one file knows what's in another: local → its own name there ('*' for all of it, '' for its default) */
export function binds(text, from, to) {
  const out = new Map();
  const same = (spec) => {
    const s = spec.replace(/[?#].*$/, '').replace(/\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/, '');
    if (s.startsWith('.')) {
      const at = path.posix.normalize(path.posix.join(path.posix.dirname(from), s));
      const t = to.replace(/\.\w+$/, '');
      return at === t || `${at === '.' ? '' : `${at}/`}index` === t;
    }
    // (a short name for a folder, as in @/lib/pay: its last parts have to be the file's own)
    const tail = s.replace(/^[@~#][^/]*\//, '').replace(/^[~@#]/, '');
    const t = to.replace(/\.\w+$/, '');
    return tail.includes('/') || /^[@~#]/.test(s)
      ? t === tail || t.endsWith(`/${tail}`) || t.endsWith(`/${tail}/index`)
      : false;
  };
  const list = (inner, sep) => {
    for (const x of inner.split(',')) {
      const m = new RegExp(`^\\s*(?:type\\s+)?([\\w$]+)(?:\\s*${sep}\\s*([\\w$]+))?\\s*$`).exec(x);
      if (m) out.set(m[2] || m[1], m[1] === 'default' ? '' : m[1]);
    }
  };
  if (family(from) === 'js') {
    for (const m of text.matchAll(/import\s+(?!type\b)([^'"();]+?)\s+from\s*['"]([^'"\n]+)['"]/g)) {
      if (!same(m[2])) continue;
      const inner = /\{([^}]*)\}/.exec(m[1]);
      if (inner) list(inner[1], 'as');
      const all = /\*\s*as\s+([\w$]+)/.exec(m[1]);
      if (all) out.set(all[1], '*');
      const own = /^([\w$]+)\s*(?:,|$)/.exec(m[1].trim());
      if (own) out.set(own[1], '');
    }
    for (const m of text.matchAll(
      /(?:const|let|var)\s+(\{[^}]*\}|[\w$]+)\s*=\s*(?:await\s+import|require)\(\s*['"]([^'"\n]+)['"]\s*\)/g,
    )) {
      if (!same(m[2])) continue;
      if (m[1][0] === '{') list(m[1].slice(1, -1), ':');
      else out.set(m[1], '*');
    }
  } else if (family(from) === 'py') {
    const t = to
      .replace(/\.py$/, '')
      .replace(/\/__init__$/, '')
      .split('/');
    const pack = path.posix
      .dirname(from)
      .split('/')
      .filter((x) => x !== '.');
    const at = (spec) => {
      const dots = /^\.*/.exec(spec)[0].length;
      const rest = spec.slice(dots).split('.').filter(Boolean);
      return dots ? [...pack.slice(0, pack.length - dots + 1), ...rest] : rest;
    };
    const is = (q, exact) =>
      q.length > 0 &&
      (exact ? q.join('/') === t.join('/') : t.slice(-q.length).join('/') === q.join('/'));
    for (const m of text.matchAll(/^[ \t]*from\s+([\w.]+)\s+import\s+(\([^)]*\)|[^\n#]+)/gm)) {
      const q = at(m[1]);
      const exact = m[1][0] === '.';
      const inner = m[2].replace(/[()]/g, '').replace(/#[^\n]*/g, '');
      if (is(q, exact)) list(inner, '\\s+as\\s+');
      for (const x of inner.split(',')) {
        const n = /^\s*(\w+)(?:\s+as\s+(\w+))?\s*$/.exec(x);
        if (n && is([...q, n[1]], exact)) out.set(n[2] || n[1], '*');
      }
    }
    for (const m of text.matchAll(/^[ \t]*import\s+([\w.]+)(?:\s+as\s+(\w+))?/gm))
      if (is(at(m[1]))) out.set(m[2] || m[1], '*');
  }
  return out;
}

/** @param {{ files: any[], read: (p: string) => string | null, p: string, name?: string, line?: number, of?: string }} o
 * (`of`: the class it belongs to) */
export function journey({ files, read, p, name = '', line = 0, of = '' }) {
  const by = new Map(files.map((f) => [f.p, f]));
  const texts = new Map();
  const text = (q) => {
    if (!texts.has(q)) texts.set(q, read(q) || '');
    return texts.get(q);
  };
  const kept = new Map();
  /** a file's functions, its text without comments, and what it knows of others */
  const look = (q) => {
    if (!kept.has(q)) {
      kept.set(q, shape(text(q), q));
    }
    return kept.get(q);
  };
  const isTest = (q) => kindOf(q) === 'test' || by.get(q)?.layer === 'support';
  const inside = (q, n) => around(look(q), n);
  const step = (q, s) => ({
    p: q,
    name: s?.name || '',
    line: s?.start || 1,
    layer: by.get(q)?.layer || 'logic',
  });

  const f = by.get(p);
  if (!f || !['js', 'py'].includes(family(p)) || isTest(p)) return null;
  const here = look(p);
  const at = spot(here, { name, line, of });
  if (!at) return null;
  // (a class as a whole doesn't run from top to bottom: nothing is said of what it does next)
  const whole = isClass(at, here.bare);

  /** who calls a function of a file, each inside a function of its own (or where the file itself runs) */
  const callers = (q, s) => {
    const i = by.get(q).i ?? files.indexOf(by.get(q));
    const found = [];
    const own = look(q);
    // (from its own file first: a function there, or the same class)
    const near = new RegExp(
      s.in
        ? `\\b(?:this|self)\\.${esc(s.name)}\\s*\\(`
        : `(?<![\\w$.])(?:${esc(s.name)}\\s*\\(|<${esc(s.name)}[\\s/>])`,
    );
    for (let k = 0; k < own.bare.length; k++) {
      if (k + 1 >= s.start && k + 1 <= s.end) continue;
      if (!near.test(own.bare[k]) || /\b(?:function|def|class)\b/.test(own.bare[k])) continue;
      const by = around(own, k + 1);
      if (by && by !== s && (!s.in || by.in === s.in) && !isClass(by, own.bare)) {
        found.push({ q, s: by, line: k + 1 });
        break;
      }
    }
    const shown = s.in || s.name;
    for (const u of files) {
      if (!u.imp?.includes(i) || isTest(u.p) || u.vendored || !['js', 'py'].includes(family(u.p)))
        continue;
      const names = binds(text(u.p), u.p, q);
      const isDefault = own.out === shown;
      let words = [...names].flatMap(([local, name]) =>
        name === shown || (name === '' && isDefault)
          ? [esc(local)]
          : name === '*'
            ? [`${esc(local)}\\.${esc(shown)}`]
            : [],
      );
      if (!words.length) continue;
      const L = look(u.p);
      // (a part of a class is called on what was made from it)
      if (s.in) {
        const made = new RegExp(
          `([\\w$]+)\\s*(?::[^=\\n]+)?=\\s*(?:await\\s+)?(?:new\\s+)?(?:${words.join('|')})\\s*\\(`,
          'g',
        );
        words = [...words, ...[...L.bare.join('\n').matchAll(made)].map((m) => esc(m[1]))].map(
          (w) => `${w}\\.${esc(s.name)}`,
        );
      }
      // (called, put on the screen, or handed on to be called; a mere mention of a class isn't one)
      const rx = new RegExp(`(?<![\\w$.])(?:${words.join('|')})(?![\\w$])`);
      const n = L.bare.findIndex(
        (l, k) =>
          rx.test(l) &&
          !/\brequire\(|\bimport\(/.test(l) &&
          !/^\s*(?:import|from|export\s*\{|\}\s*from)\b/.test(l) &&
          !inImport(L.bare, k),
      );
      if (n < 0) continue;
      found.push({ q: u.p, s: inside(u.p, n + 1), line: n + 1 });
    }
    return found;
  };
  // back to where it begins: the nearest place a person, a request or a command comes in
  const worth = (q, s) =>
    (by.get(q).layer === 'ui' ? 40 : 0) +
    (by.get(q).entry ? 30 : 0) +
    (by.get(q).layer === 'server' ? 25 : 0) +
    (s ? 0 : 3);
  const line0 = [{ q: p, s: at, back: null, far: 0 }];
  const seen = new Set([`${p}:${at.in || ''}:${at.name}`]);
  let top = line0[0];
  let score = -Infinity;
  for (const x of line0) {
    if (x.back) {
      const w = worth(x.q, x.s) - x.far * 6;
      if (w > score) [score, top] = [w, x];
    }
    if (x.far >= 4 || line0.length > 120 || !x.s) continue;
    for (const c of callers(x.q, x.s)) {
      const key = `${c.q}:${c.s?.in || ''}:${c.s?.name || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      line0.push({ q: c.q, s: c.s, back: x, far: x.far + 1 });
    }
  }
  const before = [];
  for (let x = top; x?.back; x = x.back) before.push(step(x.q, x.s));
  // a screen that asks for the same address is one step further back
  if ((before[0] || step(p, at)).layer !== 'ui') {
    const from = screen(files, text, [...before, step(p, at)], isTest);
    if (from) before.unshift(from);
  }

  /** what a function calls in other files of the project, in the order it's written */
  const calls = (q, s) => {
    const L = look(q);
    const known = new Map();
    for (const i of by.get(q)?.imp || []) {
      const to = files[i]?.p;
      if (!to || isTest(to)) continue;
      for (const [local, own] of binds(text(q), q, to)) known.set(local, { to, own });
    }
    for (const y of L.fns)
      if (
        !y.in &&
        y.name !== s.name &&
        !known.has(y.name) &&
        !(y.start >= s.start && y.end <= s.end)
      )
        known.set(y.name, { to: q, own: y.name });
    if (!known.size) return [];
    const rx = new RegExp(
      `(?<![\\w$.])(<)?(${[...known.keys()].map(esc).join('|')})(?:\\.([\\w$]+))?\\s*(?=(\\()|[\\s/>])`,
      'g',
    );
    const out = [];
    for (let n = s.start; n <= s.end; n++)
      for (const m of (L.bare[n - 1] || '').matchAll(rx)) {
        // (only what's really called, or put on the screen)
        if (!m[4] && !m[1]) continue;
        const k = known.get(m[2]);
        const own = k.own === '*' ? m[3] : k.own === '' ? look(k.to).out || m[2] : k.own;
        if (!own || (k.own !== '*' && m[3]) || AIDE.test(own)) continue;
        const target = look(k.to).fns.find((y) => y.name === own && !y.in);
        if (!target || target === s || out.some((y) => y.q === k.to && y.s.name === own)) continue;
        out.push({ q: k.to, s: target, shown: !!m[1] });
      }
    return out;
  };
  // the ones that say the most are kept (what's saved, sent or worked out, before what draws it or helps everywhere),
  // in the order they run
  const many = Math.max(8, files.length / 5);
  const says = (x) =>
    ({ data: 3, server: 3, logic: 2, ui: 1 })[by.get(x.q)?.layer] * (x.q === p ? 0.3 : 1) -
    ((by.get(x.q)?.used || 0) > many ? 1.4 : 0);
  const pick = (list, n) => {
    const best = new Set([...list].sort((a, b) => says(b) - says(a)).slice(0, n));
    return list.filter((x) => best.has(x));
  };
  const been = new Set(line0.filter((x) => x === top || x.s === at).map((x) => x.s));
  for (let x = top; x; x = x.back) been.add(x.s);
  const next = whole ? [] : calls(p, at).filter((x) => !been.has(x.s));
  // (what a screen is drawn with isn't what happens next: it's told only when there's nothing else)
  const runs = next.filter((x) => !x.shown);
  const then = runs.length ? runs : before.length ? [] : next.slice(0, 2);
  const after = pick(then, 3).map((x) => step(x.q, x.s));
  if (then.length === 1) {
    const deep = pick(calls(then[0].q, then[0].s), 1)[0];
    if (deep && !been.has(deep.s) && deep.s !== then[0].s) after.push(step(deep.q, deep.s));
  }
  if (!before.length && !after.length) return null;
  return {
    steps: [
      ...before.slice(0, 1),
      ...before.slice(1).slice(-2),
      { ...step(p, at), on: true },
      ...after,
    ],
    skipped: Math.max(0, before.length - 3),
    more: Math.max(0, then.length - 3),
  };
}
/** a file's functions, its text without comments, and what it gives by default */
function shape(t, q) {
  const fam = family(q);
  const bare = fam ? mask(t, fam).split('\n') : [];
  return {
    bare,
    fns: (fam ? symbols(t, q) : []).filter((s) => does(s, bare)),
    out:
      bare
        .join('\n')
        .match(/export\s+default\s+(?:async\s+)?(?:function\*?\s+|class\s+)?([\w$]+)/)?.[1] || '',
  };
}
const isClass = (s, bare) =>
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\b/.test(bare[s.start - 1]) ||
  /^\s*class\b/.test(
    bare.slice(s.start - 1, s.end).find((l) => /\b(?:class|def|function)\b/.test(l)) || '',
  );
/** the function a line is in: the part of a class, not the whole of it; the whole function, not a helper within */
const around = (L, n) => {
  const all = L.fns.filter((s) => s.start <= n && s.end >= n);
  const out = all.filter((s) => !isClass(s, L.bare));
  return (out.length ? out : all).sort((a, b) => b.end - b.start - (a.end - a.start))[0] || null;
};
/** the function that changed: by its name, else the one around that line, else the first that uses the value */
function spot(L, { name = '', line = 0, of = '' }) {
  const named = L.fns.filter((s) => s.name === name && (!of || s.in === of));
  const hit =
    named.find((s) => s.start <= line && s.end >= line) || (named.length === 1 ? named[0] : null);
  if (hit)
    return (
      (line && isClass(hit, L.bare) && hit.start <= line && hit.end >= line && around(L, line)) ||
      hit
    );
  const near = line ? around(L, line) : null;
  if (near) return near;
  if (!name) return null;
  const rx = new RegExp(`(?<![\\w$.])${esc(name)}(?![\\w$])`);
  return (
    L.fns
      .filter((s) => !isClass(s, L.bare))
      .find((s) => L.bare.slice(s.start - 1, s.end).some((l) => rx.test(l))) || null
  );
}
/** the same, in a text of its own: how a function is called where a change was seen */
export const whereIn = (text, p, name, line) => {
  const s = ['js', 'py'].includes(family(p)) ? spot(shape(text, p), { name, line }) : null;
  return s ? { name: s.name, of: s.in || '' } : null;
};
/** is this symbol something that runs? */
const does = (s, bare) => {
  const head = bare.slice(s.start - 1, Math.min(s.end, s.start + 7)).join(' ');
  return (
    /\bfunction\b|=>|\b(?:async\s+)?def\b|\bclass\b/.test(head) ||
    /^\s*(?:(?:public|private|protected|static|async|get|set)\s+)*[\w$#]+\s*\([^)]*\)[^;=]*\{/.test(
      head,
    )
  );
};
/** is this line within an import that runs over several lines? */
const inImport = (bare, k) => {
  for (let i = k; i >= 0 && i > k - 30; i--) {
    if (/^\s*(?:import\b|from\b.*\bimport\s*\()/.test(bare[i]))
      return !bare
        .slice(i, k)
        .some((l) => /\bfrom\b\s*$|\bfrom\s|;\s*$|^\s*\)/.test(l) && !/^\s*from\b/.test(l));
    if (/[;{]\s*$/.test(bare[i]) && i < k && !/^\s*import\b/.test(bare[i])) return false;
  }
  return false;
};
/** the screen that asks for an address this way answers: only when both write the same address */
function screen(files, text, way, isTest) {
  const hit = (over, fixed, how) => {
    if (fixed.length < 4) return null;
    const rx = new RegExp(`['"\`][^'"\`\\s]*${esc(fixed)}(?=['"\`/?$])`);
    // (the same address may be asked in more than one way: only the way this answers)
    const asks = (rows, k) => {
      if (!rx.test(rows[k])) return false;
      if (!how) return true;
      // (the whole call, from the name it starts with to where it closes)
      let from = k;
      while (from > k - 4 && from > 0 && !/[\w$>]\s*\(/.test(rows[from])) from--;
      const text = rows.slice(from, k + 25).join('\n');
      const open = /(?:\.(get|post|put|patch|delete)|[\w$]+)\s*(?:<[^>()]*>)?\(/i.exec(text);
      if (!open) return false;
      let [z, depth] = [open.index + open[0].length, 1];
      for (; z < text.length && depth; z++) depth += text[z] === '(' ? 1 : text[z] === ')' ? -1 : 0;
      const call = text.slice(open.index, z);
      if (!rx.test(call)) return false;
      const said = /\bmethod:\s*['"`](\w+)/i.exec(call)?.[1] || open[1];
      return (said || 'get').toLowerCase() === how.toLowerCase();
    };
    let line = 0;
    const f = files.find((x) => {
      if (x.layer !== 'ui' || !x.lang || isTest(x.p) || !rx.test(text(x.p))) return false;
      const rows = text(x.p).split('\n');
      line = rows.findIndex((_, k) => asks(rows, k)) + 1;
      return line > 0;
    });
    if (!f) return null;
    const s = around(shape(text(f.p), f.p), line);
    return { p: f.p, name: s?.name || '', line, layer: 'ui', over };
  };
  for (const x of way) {
    // (where a folder is the address: app/api/pay/route.ts, pages/api/pay.ts)
    const own = /(?:^|\/)(?:app\/(.+)\/route|pages\/(api\/.+?)(?:\/index)?)\.[jt]sx?$/.exec(x.p);
    if (own) {
      const at = `/${(own[1] || own[2]).replace(/\([^)]*\)\/?/g, '')}`;
      const found = hit(
        at,
        at.split('/[')[0],
        /^(GET|POST|PUT|PATCH|DELETE)$/.test(x.name) ? x.name : '',
      );
      if (found) return found;
    }
    for (const m of text(x.p).matchAll(
      /(?:\.(get|post|put|patch|delete|all|route)|@\w+(?:\.\w+)*?(?:\.(get|post|put|patch|delete|route))?)\(\s*(['"`])(\/[\w\-/:[\]{}<>.]{2,})\3([^\n]*(?:\n[^\n]*){0,3})/g,
    )) {
      if (!way.some((y) => y.name && new RegExp(`(?<![\\w$])${esc(y.name)}(?![\\w$])`).test(m[5])))
        continue;
      const found = hit(
        m[4],
        m[4].split(/[:<[{]/)[0].replace(/\/$/, ''),
        /^(all|route|)$/.test(m[1] || m[2] || '') ? '' : m[1] || m[2],
      );
      if (found) return found;
    }
  }
  return null;
}
export { stem };
