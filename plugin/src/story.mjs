// One request to your agent, told: the changes as cards, the ones that matter first, who relies on each, what was left
// behind, and which of them your agent's own summary never mentions.
import { family, mask } from './symbols.mjs';
import { STOP, baseName, code, kindOf, plural, readFile, say, short, sweeps } from './change.mjs';

const RISK = 56; // from here a change is worth a look
const TELL = 50; // from here a summary should have said it

/** the ends of words don't matter: retries, retried and retry are one */
const stem = (w) => w.replace(/(?:ies|ied)$/, 'y').replace(/(?:ing|ed|es|s|ly|er)$/, '').replace(/(.)\1$/, '$1');
function summary(text) {
  const t = String(text || '');
  if (t.replace(/\s/g, '').length < 24) return null;
  const low = t.toLowerCase();
  const plain = ` ${say(t).replace(/[^a-z0-9.]+/g, ' ')} `;
  return { low, plain, stems: new Set(plain.split(' ').filter(Boolean).map((w) => stem(w.replace(/\.$/, '')))) };
}
const has = (S, name) => {
  const n = String(name).toLowerCase();
  if (n.length < 3) return false;
  const at = S.low.indexOf(n);
  if (at >= 0 && (!/^[\w$]+$/.test(n) || new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(S.low))) return true;
  const words = say(name).replace(/[^a-z0-9]+/g, ' ').trim();
  return words.includes(' ') && S.plain.includes(` ${words} `);
};
const hits = (S, words) => (words || []).filter((w) => !STOP.has(w) && S.stems.has(stem(String(w).toLowerCase()))).length;

/** did the summary say it? A name alone isn't enough for something risky: it has to touch on what happened to it */
function said(S, card) {
  const fact = card.facts[0];
  const names = [card.name, ...(fact?.need || [])].filter((n) => n && String(n).length > 2);
  const direct = names.some((n) => has(S, n));
  const file = has(S, baseName(card.p)) || has(S, baseName(card.p).replace(/\.[^.]+$/, ''));
  // (tests: "I updated the tests" says it)
  if (fact && /^test-/.test(fact.kind)) return S.stems.has('test') && ['updat', 'chang', 'adjust', 'fix', 'expect', 'remov', 'skip', 'disabl', 'delet', 'rewrot', 'rewrit', 'match', 'new', 'check', 'drop'].some((w) => S.stems.has(w) || S.stems.has(stem(w)));
  if (fact?.num != null) return S.low.includes(String(fact.num).toLowerCase()) && (direct || hits(S, fact.words) > 0);
  if (fact && card.weight >= RISK) {
    const n = hits(S, fact.words);
    if (['route', 'setting', 'outside', 'package'].includes(fact.kind)) return direct || n >= 1;
    return (direct && n >= 1) || n >= Math.max(2, Math.ceil((fact.words?.length || 0) * 0.5));
  }
  return direct || file || hits(S, fact?.words) >= 2;
}

/**
 * @param {{ files: any[], facts: any, read: (p: string) => string | null, was: (p: string) => string | null,
 *   now: (p: string) => string | null, words?: string }} x
 *   files: what changed (snap.mjs diff); facts: the project (atlas-core analyzeFiles); read: any file now; words: what the agent said
 */
export function tell({ files, facts, read, was, now, words = '' }) {
  const S = summary(words);
  const byPath = new Map((facts?.files || []).map((f, i) => [f.p, { ...f, i }]));
  const usedBy = new Map();
  for (const f of facts?.files || []) for (const i of f.imp || []) {
    const t = facts.files[i]?.p;
    if (!t) continue;
    if (!usedBy.has(t)) usedBy.set(t, []);
    usedBy.get(t).push(f.p);
  }
  const touched = new Set(files.map((f) => f.p));
  const cache = new Map();
  const bare = (p) => {
    if (!cache.has(p)) {
      const t = read(p);
      cache.set(p, t == null || t.length > 600_000 ? [] : mask(t, family(p) || 'js').split('\n'));
    }
    return cache.get(p);
  };
  const follows = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go)$/;
  /** where a name of one file is used elsewhere: only in files that bring that file in, when Bento can follow imports */
  const places = (name, p, { call = false, max = 40, gone = false } = {}) => {
    if (!/^[\w$]{3,}$/.test(name)) return [];
    const lang = byPath.get(p)?.lang;
    const go = /\.go$/.test(p);
    const pool = follows.test(p) && !go
      ? [...new Set([p, ...(usedBy.get(p) || [])])]
      : (facts?.files || []).filter((f) => f.lang === lang && f.lang).map((f) => f.p).slice(0, 1500);
    const rx = new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])${call ? '\\s*(?:<[^>()]*>)?\\(' : ''}`);
    const def = new RegExp(`(?:function\\*?|def|func|fn|class|const|let|var|type|interface)\\s+(?:\\([^)]*\\)\\s*)?${name.replace(/\$/g, '\\$')}(?![\\w$])`);
    const out = [];
    const esc = name.replace(/\$/g, '\\$');
    const loose = follows.test(p) && !go;
    for (const q of pool) {
      if (kindOf(q) === 'made') continue;
      const L = bare(q);
      if (loose) {
        // a common word means nothing by itself: another file has to bring this name in, or reach it through the file
        const text = L.join('\n');
        if (q !== p) {
          const raw = read(q) || '';
          const named = new RegExp(`(?:import|export)\\s[^;]*?\\{[^}]*(?<![\\w$])${esc}(?![\\w$])[^}]*\\}|(?:const|let|var)\\s*\\{[^}]*(?<![\\w$])${esc}(?![\\w$])[^}]*\\}\\s*=\\s*(?:await\\s+)?(?:require|import)\\b|import\\s+${esc}(?![\\w$])|from\\s+[\\w.]+\\s+import\\s+(?:\\([^)]*|[^\\n]*)(?<![\\w$])${esc}(?![\\w$])`).test(raw);
          const through = /import\s*\*\s*as|=\s*(?:await\s+)?(?:require|import)\(|^\s*import\s+\w|^\s*from\s+[\w.]+\s+import\b/m.test(raw) && new RegExp(`\\w\\.${esc}(?![\\w$])`).test(text);
          if (!named && !through) continue;
          if (named && !fromHere(raw, name, p)) continue;
        } else if (gone && (def.test(text) || new RegExp(`(?<![\\w$.])${esc}\\s*=(?![=>])`).test(text) || new RegExp(`\\([^()]*(?<![\\w$.])${esc}(?![\\w$])[^()]*\\)\\s*(?:=>|\\{)|(?<![\\w$])${esc}\\s*=>|[{,]\\s*${esc}\\s*[,}][^;]*=|import[^;]*(?<![\\w$])${esc}(?![\\w$])`).test(text))) continue;
      }
      for (let i = 0; i < L.length && out.length < max; i++) if (rx.test(L[i]) && !def.test(L[i]) && !(q === p && new RegExp(`\\.${esc}(?![\\w$])`).test(L[i]) && !new RegExp(`(?:this|self|exports)\\.${esc}`).test(L[i])) && !(gone && new RegExp(`(?<![\\w$?])${esc}\\s*:`).test(L[i])) && !/^\s*(?:import|from|export\s*\{)/.test(L[i])) out.push({ p: q, line: i + 1 });
    }
    return out;
  };

  /** does any file here, of any kind, name this one? */
  const named = (stemName, p) => {
    if (stemName.length < 3) return true;
    const rx = new RegExp(`(?<![\\w-])${stemName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    return (facts?.files || []).some((x) => x.p !== p && kindOf(x.p) !== 'made' && kindOf(x.p) !== 'docs' && rx.test(read(x.p) || ''));
  };

  /** the import that brings this name in names this file (not another one it moved to) */
  const fromHere = (raw, name, p) => {
    const stemName = baseName(p).replace(/\.[^.]+$/, '');
    const up = p.split('/').at(-2) || '';
    for (const x of raw.matchAll(/(?:import|export)\s([^;]*?)\sfrom\s*["']([^"']+)["']|\{([^}]*)\}\s*=\s*(?:await\s+)?(?:require|import)\(\s*["']([^"']+)["']|from\s+([\w.]+)\s+import\s+(\([^)]*\)|[^\n]*)/g)) {
      const [list, spec] = x[1] != null ? [x[1], x[2]] : x[3] != null ? [x[3], x[4]] : [x[6], (x[5] || '').replace(/\./g, '/')];
      if (!new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(list || '')) continue;
      const end = String(spec).split('/').pop().replace(/\.[a-z]+$/i, '');
      return end === stemName || (/^(index|__init__|mod)$/.test(stemName) && (end === up || end === '' || end === '.' || end === '..'));
    }
    return false;
  };
  /** can "still used" be said of it at all? Not for a method, or a name that something else here has too */
  const sure = (s, p) => {
    if (s.in || /#\d+$/.test(s.id) || s.name.length < 4 || !/\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go)$/.test(p)) return false;
    const def = new RegExp(`(?:function\\*?|def|func|class|const|let|var|type|interface)\\s+(?:\\([^)]*\\)\\s*)?${s.name.replace(/\$/g, '\\$')}(?![\\w$])`);
    return !(facts?.files || []).some((f) => f.lang && f.p !== p && kindOf(f.p) !== 'made' && def.test(bare(f.p).join('\n')));
  };

  const cards = [];
  const quiet = { test: 0, docs: 0, style: 0, made: 0, other: 0, config: 0 };
  const swept = new Set();
  for (const w of sweeps(files)) {
    for (const x of w.at) swept.add(x.a), swept.add(x.b);
    const first = w.at.find((x) => kindOf(x.p) === 'code') || w.at[0];
    const where = [...new Set(w.at.map((x) => x.p))];
    cards.push({ p: first.p, layer: byPath.get(first.p)?.layer || 'support', kind: kindOf(first.p), status: 'edited', what: 'changed', name: w.to, title: `${code(w.from, 40)} became ${code(w.to, 40)} in ${plural(w.at.length, 'place')}`, more: where.length > 1 ? `The same edit, across ${plural(where.length, 'file')}.` : '', line: first.line, side: 'now', weight: 38, facts: [{ kind: 'sweep', weight: 38, title: '', was: first.a.s, now: first.b.s, need: [w.to, w.from] }], users: where.filter((p) => p !== first.p).slice(0, 40), sweep: true, plus: 0, minus: 0 });
  }
  const checks = files.filter((f) => kindOf(f.p) === 'code').flatMap((f) => f.hunks.flatMap((h) => h.rows.filter((r) => r.t === '+' && /^\s*(?:\}?\s*(?:else\s+)?if|elif|unless|guard|assert\w*|require|invariant)\b/.test(r.s)).map((r) => r.s)));
  for (const f of files) {
    const kind = kindOf(f.p);
    if (kind in quiet) quiet[kind]++;
    const { facts: list, pieces } = readFile(f, was(f.from || f.p), now(f.p), swept, checks);
    const mine = byPath.get(f.p);
    const users = (usedBy.get(f.p) || []).filter((q) => kindOf(q) !== 'test');
    const layer = mine?.layer || (kind === 'code' ? 'logic' : 'support');
    const base = { p: f.p, layer, kind, status: f.status };
    const left = new Set(list.filter((x) => !x.quiet));

    if (f.status === 'added' && kind === 'code') {
      // a new file is one card, whatever is in it
      const main = pieces.filter((x) => x.s.kind !== 'value' && x.s.kind !== 'type' && x.s.name.length > 2 && !x.s.name.startsWith('__')).map((x) => x.s.name);
      const entry = mine?.entry || /(^|\/)(page|layout|route|index|main|app|_app|\+page|\+server|\+layout|middleware)\.[a-z]+$/i.test(f.p) || /(^|\/)(pages|app|routes|api|scripts|bin|cmd|migrations?|functions|examples?|demos?|\.storybook|plugins?)\//.test(f.p) || /\.config\.[a-z]+$|(^|\/)\.|rc\.[a-z]+$|setup/i.test(f.p);
      // (said only when nothing in the project so much as names it: a worker, a page's script or a setting can use a file too)
      const alone = follows.test(f.p) && !/\.go$/.test(f.p) && !entry && !(usedBy.get(f.p) || []).length && byPath.has(f.p);
      const lost = alone && !named(baseName(f.p).replace(/\.[^.]+$/, ''), f.p);
      cards.push({
        ...base,
        what: 'new',
        name: baseName(f.p),
        title: `New file: ${code(baseName(f.p))}`,
        more: lost ? 'Nothing uses it yet, so it does nothing so far.' : main.length ? `It adds ${main.slice(0, 3).map((n) => code(n, 40)).join(', ')}${main.length > 3 ? ` and ${main.length - 3} more` : ''}.` : '',
        line: 1,
        weight: (lost ? 57 : 30) + Math.min(12, f.plus / 25) + Math.min(8, users.length * 2),
        facts: [...left].sort((a, b) => b.weight - a.weight),
        users,
        lost,
        plus: f.plus,
        minus: 0,
      });
      continue;
    }
    if (f.status === 'gone' && kind === 'code') {
      const bareName = f.p.replace(/\.[^./]+$/, '');
      const leads = (from, spec) => {
        const dir = from.split('/').slice(0, -1);
        for (const s of spec.split('/')) if (s === '..') dir.pop();
          else if (s !== '.') dir.push(s);
        const to = dir.join('/').replace(/\.[cm]?[jt]sx?$/, '');
        return to === bareName || `${to}/index` === bareName;
      };
      const still = (facts?.files || []).filter((x) => x.p !== f.p && x.lang && [...(read(x.p) || '').slice(0, 40_000).matchAll(/(?:from|import|require\()\s*["'](\.{1,2}\/[^"']+)["']/g)].some((m) => leads(x.p, m[1]))).map((x) => x.p);
      cards.push({ ...base, what: 'gone', name: baseName(f.p), title: `${code(baseName(f.p))} was deleted`, more: still.length ? `${plural(still.length, 'file')} still ask${still.length === 1 ? 's' : ''} for it.` : '', line: 1, side: 'was', weight: still.length ? 84 : 34, facts: [...left], users: still, plus: 0, minus: f.minus });
      continue;
    }
    // (what changed only by that one edit has been told already)
    const real = new Set(f.hunks.flatMap((h) => h.rows).filter((r) => r.t !== ' ' && r.s.trim() && !swept.has(r)));
    const only = (x) => x.what === 'changed' && swept.size && ![...real].some((r) => (r.t === '+' ? r.b >= x.s.start && r.b <= x.s.end : r.a >= x.o.start && r.a <= x.o.end));
    for (const x of pieces) {
      if (only(x)) continue;
      const own = [...left].filter((y) => (y.side === 'was' ? x.o && y.line >= x.o.start && y.line <= x.o.end : x.what !== 'gone' && y.line >= x.s.start && y.line <= x.s.end));
      own.forEach((y) => left.delete(y));
      const { s, what } = x;
      const callers = kind === 'test' || s.kind === 'value' ? [] : places(s.name, f.p, { call: s.kind === 'function', gone: what === 'gone' }).filter((q) => kindOf(q.p) !== 'test');
      const outside = [...new Set(callers.filter((q) => q.p !== f.p).map((q) => q.p))];
      let weight = 0;
      let title = '';
      let more = '';
      if (what === 'gone') {
        const still = kind === 'test' || !sure(s, f.p) ? [] : callers;
        title = `${code(s.name)} is gone`;
        weight = s.kind === 'value' || s.kind === 'type' ? 14 : 26;
        if (still.length) {
          weight = 88;
          more = `${plural(still.length, 'place')} still use${still.length === 1 ? 's' : ''} it: ${still.slice(0, 2).map((q) => code(`${baseName(q.p)}:${q.line}`)).join(', ')}.`;
        }
        own.length = 0;
      } else if (what === 'renamed') {
        const still = kind === 'test' || !sure(x.o, f.p) ? [] : places(x.o.name, f.p, { gone: true });
        title = `${code(x.o.name)} is now called ${code(s.name)}`;
        weight = 22;
        if (still.length) {
          weight = 86;
          more = `${plural(still.length, 'place')} still use${still.length === 1 ? 's' : ''} the old name.`;
          x.behind = still;
        }
      } else if (what === 'new') {
        const set = s.kind === 'value' && s.start === s.end && /=\s*(-?[\d_.]+|(["'`])[^"'`]{1,30}\2|true|false|True|False)\s*;?\s*$/.exec(now(f.p)?.split('\n')[s.start - 1] || '')?.[1];
        title = set ? `New: ${code(s.name)}, set to ${set.replace(/_/g, '')}` : `New: ${code(s.name)}`;
        weight = set && kind === 'code' ? 22 : s.kind === 'value' ? 12 : s.kind === 'type' ? 10 : 24 + Math.min(10, x.lines / 8);
        if (s.kind === 'function' && kind === 'code' && !callers.length && !/^(default|handler|main|setup|render|GET|POST|PUT|PATCH|DELETE|loader|action|metadata|generate\w+)$/.test(s.name) && !s.in && follows.test(f.p) && !new RegExp(`export|module\\.exports`).test(now(f.p)?.split('\n')[s.start - 1] || '') && !places(s.name, f.p).length) more = 'Nothing calls it yet.';
      } else {
        title = `${code(s.name)} changed`;
        weight = s.kind === 'value' ? 20 : s.kind === 'type' ? 18 : 24 + Math.min(12, x.lines / 10);
      }
      if (x.takes?.needs && callers.length && sure(s, f.p)) {
        // those that call it and weren't touched: do they pass what it now needs?
        const late = callers.filter((q) => {
          const line = (read(q.p) || '').split('\n').slice(q.line - 1, q.line + 7).join('\n');
          const n = argCount(line, s.name);
          return n != null && n < x.takes.now.length && n <= x.takes.was.length;
        });
        if (late.length) {
          weight = Math.max(weight, /\.py$/.test(f.p) ? 87 : 70);
          x.behind = late;
          more = `${plural(late.length, 'place')} call${late.length === 1 ? 's' : ''} it without that: ${late.slice(0, 2).map((q) => code(`${baseName(q.p)}:${q.line}`)).join(', ')}.`;
        }
      }
      if (kind === 'test') weight = Math.min(weight, 12);
      own.sort((a, b) => b.weight - a.weight);
      const lead = own[0];
      if (lead && lead.weight > weight) {
        title = lead.title;
        more = [lead.more, x.behind ? more : ''].filter(Boolean).join(' ');
      } else if (lead?.kind === 'takes' && x.behind) title = lead.title;
      weight = Math.max(weight, lead?.weight || 0) + Math.min(9, Math.log2(outside.length + 1) * 3);
      cards.push({
        ...base,
        what,
        name: s.name,
        title,
        more,
        line: lead && lead.weight >= 30 ? lead.line : what === 'gone' ? s.start : firstTouched(f, s) || s.start,
        side: lead && lead.weight >= 30 ? lead.side : what === 'gone' ? 'was' : 'now',
        from: what === 'gone' ? s.start : s.start,
        to: s.end,
        weight,
        facts: own,
        users: outside,
        behind: x.behind || (what === 'gone' && weight > 80 ? callers : undefined),
        plus: 0,
        minus: 0,
      });
    }
    // what isn't inside any function: settings, imports, a page's own lines
    for (const y of left) cards.push({ ...base, what: 'changed', name: y.name || '', title: y.title, more: y.more || '', line: y.line, side: y.side, weight: y.weight + Math.min(6, Math.log2(users.length + 1) * 2), facts: [y], users: y.kind === 'package' ? [] : users, plus: 0, minus: 0 });
    // a file that changed with nothing to say about it
    if (!cards.some((c) => c.p === f.p || (c.sweep && c.users.includes(f.p))) && f.plus + f.minus) {
      const only = kind === 'code' && comment(f, now(f.p) || '', was(f.from || f.p) || '');
      cards.push({ ...base, what: f.status === 'moved' && !f.plus ? 'moved' : 'changed', name: baseName(f.p), title: f.status === 'moved' ? `${code(baseName(f.from))} moved to ${code(short(f.p, 50))}` : f.status === 'gone' ? `${code(baseName(f.p))} was deleted` : f.status === 'added' ? `New file: ${code(baseName(f.p))}` : only ? `Only comments or style changed in ${code(baseName(f.p))}` : `${code(baseName(f.p))} changed`, more: '', line: f.hunks[0]?.newAt || 1, side: f.status === 'gone' ? 'was' : 'now', weight: only ? 3 : { code: 22, config: 18, style: 9, test: 8, docs: 4, made: 1, other: 2 }[kind] ?? 2, facts: [], users: kind === 'code' ? users : [], plus: f.plus, minus: f.minus });
    }
  }
  // the same thing found in many places is one card
  const merged = [];
  const twins = new Map();
  for (const c of cards.sort((a, b) => b.weight - a.weight)) {
    const lead = c.facts[0];
    const key = lead && ['silenced', 'unfinished', 'words', 'swallow', 'package', 'secret', 'test-moved'].includes(lead.kind) && c.weight === undefined ? '' : lead && ['silenced', 'unfinished', 'swallow'].includes(lead.kind) ? lead.kind : lead?.kind === 'value' ? `${lead.name}|${lead.title}` : '';
    const t = key && twins.get(key);
    if (t) (t.also ||= []).push({ p: c.p, line: c.line, title: c.title });
    else {
      if (key) twins.set(key, c);
      merged.push(c);
    }
  }
  merged.forEach((c, i) => {
    c.id = `c${i + 1}`;
    c.level = c.weight >= RISK ? 'look' : c.weight >= 20 ? 'main' : 'small';
    c.said = !S ? null : c.weight < 20 ? null : said(S, c);
    if (c.also) c.title += ` (${c.also.length + 1} places)`;
    c.weight = Math.round(c.weight);
  });
  const unsaid = merged.filter((c) => c.said === false && c.weight >= TELL);
  const lines = files.reduce((n, f) => n + (kindOf(f.p) === 'made' ? 0 : f.plus + f.minus), 0);
  return {
    cards: merged,
    look: merged.filter((c) => c.level === 'look').length,
    unsaid: unsaid.map((c) => c.id),
    heard: !!S,
    totals: { files: files.length, lines, plus: files.reduce((n, f) => n + f.plus, 0), minus: files.reduce((n, f) => n + f.minus, 0), quiet },
    // every file that changed, and those that rely on one that changed
    touched: files.map((f) => ({ p: f.p, from: f.from, status: f.status, plus: f.plus, minus: f.minus, kind: kindOf(f.p) })),
    ripple: [...new Set(merged.filter((c) => c.kind === 'code').flatMap((c) => c.users || []))].filter((p) => !touched.has(p)).slice(0, 200),
  };
}

const firstTouched = (f, s) => {
  for (const h of f.hunks) for (const r of h.rows) if (r.t === '+' && r.b >= s.start && r.b <= s.end && r.s.trim()) return r.b;
  return 0;
};
const quietOf = (s) => s.replace(/["'`]/g, "'").replace(/;/g, '').replace(/,(\s*[)\]}])/g, '$1').replace(/\s+/g, '');
/** only comments, spaces or style changed? */
const comment = (f, now, was) => {
  if (quietOf(was) === quietOf(now)) return true;
  const fam = family(f.p);
  if (!fam) return false;
  const [a, b] = [mask(was, fam, true), mask(now, fam, true)];
  return a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
};
/** how many things a call passes, or null when it can't be told (a spread, a call cut short) */
export function argCount(text, name) {
  const at = text.search(new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}\\s*(?:<[^>()]*>)?\\(`));
  if (at < 0) return null;
  const t = mask(text, 'js');
  let i = t.indexOf('(', at);
  let d = 0;
  let n = 0;
  let any = false;
  for (; i < t.length; i++) {
    const c = t[i];
    if ('([{'.includes(c)) {
      d++;
      if (d > 1) any = true;
      continue;
    }
    if (')]}'.includes(c)) {
      d--;
      if (!d) {
        // (a comma before the closing bracket passes nothing more)
        return any ? n + (/,\s*$/.test(t.slice(0, i)) ? 0 : 1) : 0;
      }
      continue;
    }
    if (d === 1 && c === ',') n++;
    if (d === 1 && t.substr(i, 3) === '...') return null;
    if (d >= 1 && /\S/.test(text[i])) any = true;
  }
  return null;
}

/** the one line that shows when your agent finishes */
export function headline(t) {
  const real = t.cards.filter((c) => c.level !== 'small');
  if (!real.length) return '';
  const quiet = t.cards.find((c) => t.unsaid.includes(c.id));
  const plain = (s) => s.replace(/`/g, '');
  const n = plural(real.length, 'change');
  if (quiet) return `${n}. ${t.unsaid.length === 1 ? '1 your agent didn’t mention' : `${t.unsaid.length} your agent didn’t mention`}: ${plain(quiet.title)}`;
  const top = t.cards[0];
  return top.level === 'look' ? `${n}. Worth a look: ${plain(top.title)}` : `${n}. The main one: ${plain(top.title)}`;
}
