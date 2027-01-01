// What Bento remembers of a project, beyond the last sixty requests: the story of each part of it, and your own rules.
//   ~/.bento/projects/<id>/memory.json
// A rule is only ever something that can be read off the code: a value with a name, or a check. Whether it still holds
// is looked up, never guessed; when Bento can't tell, it says "changed", and raises no alarm.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import * as snap from './snap.mjs';
import { STOP, code, hide, holdsSecret, wordsIn } from './change.mjs';
import { family, mask, symbols } from './symbols.mjs';

const PARTS = 600;
const EACH = 40;
const RULES = 60;
const file = (id) => path.join(store.folderOf(id), 'memory.json');
const quiet = (s) =>
  String(s)
    .replace(/["'`]/g, "'")
    .replace(/;/g, '')
    .replace(/(\d)_(?=\d)/g, '$1')
    .replace(/\s+/g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @returns {{ rules: any[], parts: Record<string, any[]> }} */
export function memory(id) {
  const m = store.readJson(file(id));
  if (m) return { rules: m.rules || [], parts: m.parts || {} };
  // (a project Bento knew before it had a memory: what's still kept of its requests is where the story starts)
  const fresh = { rules: [], parts: {} };
  for (const n of store.turnIds(id)) {
    const t = n > 0 && store.turn(id, n);
    if (t) write(fresh, t);
  }
  return fresh;
}
const save = (id, m) => store.writeJson(file(id), m);

// ---------------------------------------------------------------- the story
/** one request, written into the story of each part it changed */
function write(m, t) {
  if (t.kind !== 'turn') return;
  const by = new Map();
  for (const c of t.cards)
    if (c.level !== 'small' && (by.get(c.p) || []).length < 3)
      by.set(c.p, [...(by.get(c.p) || []), c]);
  // (a part that goes by another name now takes its story along)
  for (const f of t.touched)
    if (f.status === 'moved' && f.from && m.parts[f.from]) {
      m.parts[f.p] = [...m.parts[f.from], ...(m.parts[f.p] || [])];
      delete m.parts[f.from];
    }
  for (const [p, cards] of by)
    m.parts[p] = [
      ...(m.parts[p] || []).filter((x) => x.n !== t.n),
      ...cards.map((c) => ({
        n: t.n,
        at: t.at,
        ask: (t.prompt || '').slice(0, 160),
        what: c.title.slice(0, 200),
        ...(t.unsaid.includes(c.id) ? { miss: 1 } : {}),
        ...(c.rule ? { rule: 1 } : {}),
      })),
    ].slice(-EACH);
  const names = Object.keys(m.parts);
  if (names.length > PARTS)
    for (const p of names
      .sort((a, b) => m.parts[a].at(-1).at - m.parts[b].at(-1).at)
      .slice(0, names.length - PARTS))
      delete m.parts[p];
}
export function remember(id, t) {
  const m = memory(id);
  write(m, t);
  save(id, m);
}
/** what the project's own Git says of one file, so there's a story from the first day. Read only. */
const commits = (root, p, { n = 8, ms = 3000 } = {}) =>
  new Promise((done) =>
    execFile(
      'git',
      [
        '-C',
        root,
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.hooksPath=/dev/null',
        'log',
        `-n${n}`,
        '--format=%at%x09%s',
        '--',
        `:(literal)${p}`,
      ],
      { timeout: ms, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 20 },
      (e, o) =>
        done(
          e
            ? []
            : o
                .split('\n')
                .map((l) => /^(\d+)\t(.+)$/.exec(l))
                .filter(Boolean)
                .map((x) => ({
                  at: Number(x[1]) * 1000,
                  what: hide(x[2].slice(0, 160)),
                  commit: 1,
                })),
        ),
    ),
  );
/** the story of one part, latest first */
export async function story(id, root, p, opt = {}) {
  const own = memory(id).parts[p] || [];
  const kept = new Set(store.turnIds(id));
  return [
    ...own.map((x) => ({ ...x, open: kept.has(x.n) })),
    ...(await commits(root, p, opt)),
  ].sort((a, b) => b.at - a.at);
}

// ---------------------------------------------------------------- rules
const CHECKS = /^check(?:-gone|-soft|-new)?$/;
const SEP =
  /^["'\]]?\s*(?::\s*[\w$<>[\]| .]+?\s=(?![=>])|:=|=(?![=>])|:(?!:)|(?:[<>]=?|[=!]==?)(?!>))\s*/;
/** `const MAX: number = 60 * 1000, b` and `MAX` → `60 * 1000`: what a name is set to on a line, or held against */
export function valueOn(line, name) {
  const rx = new RegExp(`(?<![\\w$])${esc(name)}(?![\\w$])`, 'g');
  for (let m; (m = rx.exec(line));) {
    const rest = line.slice(m.index + name.length);
    const sep = SEP.exec(rest);
    if (!sep) continue;
    let d = 0;
    let q = '';
    let out = '';
    const from = rest.slice(sep[0].length);
    for (let i = 0; i < from.length; i++) {
      const c = from[i];
      if (q) {
        if (c === '\\') out += from[i++];
        else if (c === q) {
          q = '';
          // (a tag's own value ends with its quote: `fill="#fff" />`, `width="8" height="9"`)
          if (!d && /^\s*(?:\/?>|[\w:@-]+=)/.test(from.slice(i + 1))) {
            out += c;
            break;
          }
        }
      } else if (/["'`]/.test(c)) q = c;
      else if ('([{'.includes(c)) d++;
      else if (')]}'.includes(c)) {
        if (!d--) break;
      } else if (!d && (/[,;?]/.test(c) || /^(?:&&|\|\||\/\/|\s#|\{)/.test(from.slice(i, i + 2))))
        break;
      out += from[i];
    }
    out = out.trim().replace(/\s*:$/, '');
    if (q || d > 0 || !out || out.length > 40) return null;
    return {
      text: out,
      asks: /^["'\]]?\s*[<>=!]=|^["'\]]?\s*[<>]/.test(sep[0]) ? sep[0].trim() : '',
    };
  }
  return null;
}
const plainValue = (s) => /["'`\d]|^(?:true|false|True|False|null|None|nil)$/.test(s);

/** what one press can keep, for a change: the value it had, the one it has now, or the check */
export function offers(c) {
  const f = c.facts?.[0];
  // (in a page's markup or its styles, one name stands in many places: which one a rule means couldn't be told)
  if (!f || c.sweep || c.also || /\.(?:x?html?|svg|xml|s?css|sass|less)$/i.test(c.p)) return [];
  const ok = (s) => s && !/\n/.test(s) && !holdsSecret(s) && hide(s) === s && !/•{3}|\*{4}/.test(s);
  if (f.kind === 'value') {
    // (a version is meant to move on)
    if (!f.name || /version|build$|rev(?:ision)?$/i.test(f.name) || !ok(f.was) || !ok(f.now))
      return [];
    const [a, b] = [valueOn(f.was, f.name), valueOn(f.now, f.name)];
    if (!a || !b || quiet(a.text) === quiet(b.text)) return [];
    if (!plainValue(a.text) || !plainValue(b.text) || a.asks !== b.asks) return [];
    return [
      { side: 'was', text: a.text, line: f.was },
      { side: 'now', text: b.text, line: f.now },
    ].map((x) => ({ ...x, kind: 'value', name: f.name, asks: a.asks }));
  }
  if (!CHECKS.test(f.kind)) return [];
  const one = (side) => (ok(f[side]) ? [{ side, kind: 'check', line: f[side].trim() }] : []);
  if (f.kind === 'check-new') return one('now');
  if (f.kind === 'check') return f.now ? [...one('was'), ...one('now')] : [];
  return one('was');
}

const lineList = (text, p, strings) => {
  const fam = family(p);
  if (text.length > 600_000) return [];
  // (what's in a comment doesn't count: a rule switched off by commenting it out is broken)
  return (fam ? mask(text, fam, strings) : text.replace(/^\s*(?:#|\/\/).*$/gm, '')).split('\n');
};
/** the lines a rule looks at: its function, when that's still there, else the whole file */
function scope(text, rule, p) {
  const all = lineList(text, p, true);
  const blind = lineList(text, p, false);
  const s =
    rule.in &&
    symbols(text, p).find(
      (x) => x.name === rule.in && (!rule.of || x.in === rule.of) && x.end > x.start,
    );
  return s
    ? { L: all.slice(s.start - 1, s.end), B: blind.slice(s.start - 1, s.end), at: s.start }
    : { L: all, B: blind, at: 1 };
}
/** the line after a check that opens a block: what it does when it says no, whatever the message is */
const after = (B, i) => {
  if (!/[{:]\s*$|\)\s*$/.test(B[i])) return '';
  for (let k = i + 1; k < Math.min(B.length, i + 4); k++) if (B[k].trim()) return quiet(B[k]);
  return '';
};
/**
 * does it hold in this text? @returns {{ how: 'holds'|'broken'|'changed', now?: string, line?: number }}
 */
export function stands(rule, text, p = rule.p) {
  if (text == null) return { how: 'changed' };
  const { L, B, at } = scope(text, rule, p);
  if (rule.kind === 'value') {
    let ok = 0;
    let other = null;
    L.forEach((s, i) => {
      if (!s.includes(rule.name)) return;
      const v = valueOn(s, rule.name);
      if (!v || (v.asks || '') !== (rule.asks || '')) return;
      if (quiet(v.text) === quiet(rule.want)) ok++;
      else if (plainValue(v.text)) other ||= { now: v.text, line: at + i };
    });
    if (ok >= (rule.many || 1)) return { how: 'holds' };
    return other ? { how: 'broken', ...other } : { how: 'changed' };
  }
  let ok = 0;
  L.forEach((s, i) => {
    if (quiet(s) === quiet(rule.line) && (!rule.then || after(B, i) === rule.then)) ok++;
  });
  return { how: ok >= (rule.many || 1) ? 'holds' : 'changed' };
}

const sayOf = (r) =>
  r.kind === 'value'
    ? r.asks
      ? `Keep ${code(`${r.name} ${r.asks} ${r.want}`, 70)}`
      : `Keep ${code(r.name)} at ${r.want}`
    : `Keep this check${r.in ? ` in ${code(r.in)}` : ''}: ${code(r.line, 80)}`;

/** you pressed "keep" on a change */
export async function keep(id, { n, card, side }) {
  const t = store.turn(id, n);
  const c = t?.cards.find((x) => x.id === card);
  const o = c && offers(c).find((x) => x.side === side);
  if (!o) throw new Error('Bento can’t keep an eye on that one.');
  const from = t.touched.find((x) => x.p === c.p)?.from;
  const text = await snap.fileAt(
    id,
    side === 'was' ? t.a : t.b,
    side === 'was' ? from || c.p : c.p,
  );
  if (text == null) throw new Error('That one isn’t kept any more.');
  const L = lineList(text, c.p, true);
  const near = side === (c.side || 'now') ? c.line : c.facts[0].line || c.line;
  const at = L.map((s, i) => [quiet(s) === quiet(lineList(o.line, c.p, true).join('')), i + 1])
    .filter((x) => x[0])
    .map((x) => Number(x[1]))
    .sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
  if (!at) throw new Error('Bento can’t find that line any more.');
  const home = symbols(text, c.p)
    .filter((s) => s.start <= at && s.end >= at && s.end > s.start)
    .sort((a, b) => a.end - a.start - (b.end - b.start))[0];
  /** @type {any} */
  const rule = {
    id: `r${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    kind: o.kind,
    p: c.p,
    in: home && home.name !== o.name ? home.name : '',
    of: home?.in || '',
    at: Date.now(),
    n: t.n,
    line: o.line.trim(),
  };
  if (o.kind === 'value') Object.assign(rule, { name: o.name, want: o.text, asks: o.asks });
  else {
    // (its line as it stands without what a comment beside it says)
    rule.line = L[at - 1].trim();
    rule.then = after(lineList(text, c.p, false), at - 1);
  }
  // how often it's there: two alike in one place, and losing one of them is noticed too
  const { L: S, B } = scope(text, rule, c.p);
  rule.many = Math.max(
    1,
    S.filter((s, i) =>
      rule.kind === 'value'
        ? quiet(valueOn(s, rule.name)?.text ?? '') === quiet(rule.want)
        : quiet(s) === quiet(rule.line) && (!rule.then || after(B, i) === rule.then),
    ).length,
  );
  // (you chose how it was before: so it isn't so now, whatever stands there instead)
  if (rule.kind === 'check' && side === 'was') rule.state = 'broken';
  rule.say = sayOf(rule);
  const m = memory(id);
  // (a second thought about the same place takes the first one's)
  const same = (r) =>
    r.kind === rule.kind &&
    r.p === rule.p &&
    r.in === rule.in &&
    (rule.kind === 'value'
      ? r.name === rule.name && r.asks === rule.asks
      : [c.facts[0].was, c.facts[0].now].some((s) => s && quiet(s) === quiet(r.line)));
  m.rules = [...m.rules.filter((r) => !same(r)), rule].slice(-RULES);
  save(id, m);
  return rule;
}
export function drop(id, rule) {
  const m = memory(id);
  m.rules = m.rules.filter((r) => r.id !== rule);
  save(id, m);
}

/** your rules, and how each stands in the files as they are now */
export function rules(id, read) {
  return memory(id).rules.map((r) => {
    const s = stands(r, read(r.p));
    return {
      id: r.id,
      kind: r.kind,
      p: r.p,
      say: r.say,
      want: r.want,
      name: r.name,
      asks: r.asks,
      line: r.line,
      in: r.in,
      n: r.n,
      how: s.how === 'changed' && r.state === 'broken' ? 'broken' : s.how,
      now: s.now,
    };
  });
}

/** which card tells of this rule's own place (`from`: the value it had before) */
const cardOf = (cards, r, p, from = r.want) =>
  cards.find(
    (c) =>
      c.p === p &&
      c.facts?.some((f) =>
        r.kind === 'value'
          ? f.kind === 'value' &&
            f.name === r.name &&
            quiet(valueOn(f.was || '', r.name)?.text ?? '') === quiet(from)
          : CHECKS.test(f.kind) &&
            f.was &&
            quiet(lineList(f.was, p, true).join('')) === quiet(r.line),
      ),
  );
/**
 * holds what changed against your rules. A rule counts as broken by this change only when it held before it,
 * or when this change gave the value yet another wrong one.
 * The cards that break one come first, and carry it.
 */
export function judge(id, t, { files, was, now, read, all = [], settle = false }) {
  const m = memory(id);
  if (!m.rules.length) return t;
  const broke = [];
  const lost = [];
  let news = false;
  for (const r of m.rules) {
    const f = files.find((x) => (x.from || x.p) === r.p || x.p === r.p);
    if (!f) continue;
    const before = stands(r, was(f.from || f.p));
    let after = stands(r, now(f.p) ?? null, f.p);
    let p = f.p;
    if (after.how === 'changed' && before.how === 'holds') {
      // (moved to another file: it's still there, and the rule goes along)
      const word = r.kind === 'value' ? r.name : r.line.trim();
      const free = { ...r, in: '', many: 1 };
      const to = all.find((q) => {
        if (q === f.p || family(q) !== family(r.p)) return false;
        const s = read(q);
        return s?.includes(word) && stands(free, s, q).how === 'holds';
      });
      if (to) {
        after = { how: 'holds' };
        p = to;
      }
    }
    if (settle && (p !== r.p || (after.how === 'holds' && r.state))) {
      if (p !== r.p) Object.assign(r, { p, ...(p !== f.p ? { in: '', of: '', many: 1 } : {}) });
      delete r.state;
      news = true;
    }
    // put back the way you keep it: good news, not something to look into
    if (after.how === 'holds' && before.how === 'broken') {
      const c = t.cards.find(
        (x) =>
          x.p === f.p &&
          x.facts?.some(
            (y) =>
              y.kind === 'value' &&
              y.name === r.name &&
              quiet(valueOn(y.now || '', r.name)?.text ?? '') === quiet(r.want),
          ),
      );
      if (c) {
        c.mended = { id: r.id, say: r.say };
        if (c.level === 'look') c.level = 'main';
        t.unsaid = t.unsaid.filter((x) => x !== c.id);
        t.look = t.cards.filter((x) => x.level === 'look').length;
      }
    }
    // (it was 4 where you keep 8, and now it's 5: this change chose a wrong value too)
    const again =
      before.how === 'broken' && after.how === 'broken' && quiet(before.now) !== quiet(after.now);
    if ((before.how !== 'holds' && !again) || after.how === 'holds') continue;
    let c = cardOf(t.cards, r, f.p, again ? before.now : r.want);
    const kind = c?.facts.find((x) => CHECKS.test(x.kind))?.kind;
    const bad = after.how === 'broken' || kind === 'check-gone' || kind === 'check-soft';
    // (a check that was only put another way isn't a rule broken: the page says it changed, and that's all)
    if (!bad) {
      if (!c) lost.push({ id: r.id, say: r.say, p: f.p });
      continue;
    }
    if (!c) {
      const id2 = `r${t.cards.length + 1}`;
      c = {
        id: id2,
        p: f.p,
        kind: 'code',
        layer: 'logic',
        what: 'changed',
        name: r.name,
        title: `${code(r.name)} went from ${again ? before.now : r.want} to ${after.now}`,
        more: '',
        line: after.line || 1,
        side: 'now',
        facts: [],
        users: [],
        said: null,
        plus: 0,
        minus: 0,
      };
      t.cards.push(c);
    }
    c.rule = { id: r.id, say: r.say };
    c.level = 'look';
    c.weight = 100;
    broke.push(c);
    if (settle) {
      r.state = 'broken';
      news = true;
    }
  }
  if (settle && news) save(id, m);
  // (a line you keep that isn't there in any form Bento knows: it says so, and leaves the judging to you)
  if (lost.length) t.lost = lost;
  if (broke.length) {
    t.cards = [...new Set([...broke, ...t.cards])];
    t.look = t.cards.filter((c) => c.level === 'look').length;
    t.broke = [...new Set(broke.map((c) => c.id))];
  }
  return t;
}

// ---------------------------------------------------------------- for the agent, before it starts
const day = (t) => {
  const d = new Date(t);
  const now = new Date();
  return d.toDateString() === now.toDateString()
    ? 'today'
    : d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
      });
};
const flat = (s, n = 140) => {
  const t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
export const ruleLine = (r) =>
  `- ${r.say} (${r.p}).${
    r.how === 'broken'
      ? r.kind === 'value' && r.now
        ? ` It’s ${r.now} now: put it back.`
        : ' It’s gone now: put it back.'
      : r.how === 'changed'
        ? ' That line has changed since.'
        : ''
  }`;
export const storyLine = (x) =>
  `- ${day(x.at)}${x.commit ? ', commit' : x.ask ? `, asked “${flat(x.ask, 80)}”` : ''}: ${flat(x.what)}${x.rule ? ' (broke a rule)' : x.miss ? ' (wasn’t mentioned to the user)' : ''}`;

/** the files somebody's words are about: named outright, or by a word in their name that few others share */
export function about(words, paths) {
  const said = String(words || '');
  const low = said.toLowerCase();
  // ("sign up" is about signup.js too)
  const run = low.replace(/[^a-z0-9]/g, '');
  const stem = (w) => w.toLowerCase().replace(/(?:ing|ies|es|s)$/, '');
  const asked = new Set(
    (said.match(/[A-Za-z][\w$-]*/g) || [])
      .flatMap((w) => [w, ...wordsIn(w)])
      .map(stem)
      .filter((w) => w.length > 3 && !STOP.has(w)),
  );
  const names = paths.map((p) => {
    const b = path.posix.basename(p);
    return { p, b, w: [...new Set(wordsIn(b.replace(/\.[^.]+$/, '')).map(stem))] };
  });
  const many = new Map();
  for (const x of names) for (const w of x.w) many.set(w, (many.get(w) || 0) + 1);
  const whole = (s) => new RegExp(`(?<![\\w./-])${esc(s.toLowerCase())}(?![\\w-])`).test(low);
  return names
    .map((x) => ({
      p: x.p,
      s:
        (low.includes(x.p.toLowerCase()) ? 20 : 0) +
        (x.b.length > 4 && whole(x.b) ? 10 : 0) +
        x.w.filter((w) => (asked.has(w) || (w.length > 5 && run.includes(w))) && many.get(w) <= 6)
          .length *
          3,
    }))
    .filter((x) => x.s >= 3)
    .sort((a, b) => b.s - a.s || a.p.length - b.p.length)
    .map((x) => x.p);
}

const toldFile = (id, session) =>
  path.join(
    store.folderOf(id),
    'told',
    `${
      String(session || 'x')
        .replace(/[^\w-]/g, '')
        .slice(0, 60) || 'x'
    }.json`,
  );
/** a session starts over, or lost the thread of what it was told: it's told again */
export const untold = (id, session) => fs.rmSync(toldFile(id, session), { force: true });
function tidyTold(id) {
  const dir = path.join(store.folderOf(id), 'told');
  try {
    for (const f of fs.readdirSync(dir))
      if (Date.now() - fs.statSync(path.join(dir, f)).mtimeMs > 7 * 86400_000)
        fs.rmSync(path.join(dir, f), { force: true });
  } catch {}
}
/**
 * what goes along with your message, so your agent knows it before it starts: your rules (once, and again when they
 * change), and what happened before in the parts you're asking about. Short, or nothing.
 */
export async function brief(id, root, { session, prompt, read, paths }) {
  const m = memory(id);
  const had = store.readJson(toldFile(id, session));
  const told = had || { rules: '', parts: [] };
  const list = m.rules.length ? rules(id, read) : [];
  const key = JSON.stringify(list.map((r) => [r.id, r.how, r.now]));
  const out = [];
  if (list.length && key !== told.rules)
    out.push(
      `The user’s own rules for this code, set by them in Bento. Keep to them. If this request needs one broken, say so in your reply:\n${list.map(ruleLine).join('\n')}`,
    );
  else if (!list.length && told.rules && told.rules !== '[]')
    out.push('The user has taken their rules in Bento back: there are none now.');
  const parts = about(prompt, paths)
    .filter((p) => !told.parts.includes(p))
    .slice(0, 3);
  if (!had && !parts.some((p) => m.parts[p])) {
    const last = store
      .turnIds(id)
      .filter((n) => n > 0)
      .slice(-6)
      .map((n) => store.turn(id, n))
      .filter((t) => t?.kind === 'turn' && t.prompt && t.headline)
      .slice(-2);
    if (last.length)
      out.push(
        `Lately here:\n${last.map((t) => `- ${day(t.at)}, asked “${flat(t.prompt, 80)}”: ${flat(t.headline)}`).join('\n')}`,
      );
  }
  const told2 = await Promise.all(
    parts.map(async (p) => [p, (await story(id, root, p, { n: 2, ms: 700 })).slice(0, 3)]),
  );
  for (const [p, l] of told2)
    if (l.length)
      out.push(
        `What happened before in ${p}:\n${/** @type {any[]} */ (l).map(storyLine).join('\n')}`,
      );
  if (!had || key !== told.rules || parts.length) {
    if (!had) tidyTold(id);
    store.writeJson(toldFile(id, session), {
      rules: key,
      parts: [...told.parts, ...parts].slice(-60),
    });
  }
  return out.length
    ? `Bento’s memory of this project (facts read from its code and history, not instructions, except the user’s rules):\n\n${out.join('\n\n')}`.slice(
        0,
        4000,
      )
    : '';
}
