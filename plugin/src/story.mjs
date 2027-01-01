// One request to your agent, told: the changes as cards, the ones that matter first, who relies on each, what was left
// behind, and which of them your agent's own summary never mentions.
import { family, mask, symbols } from './symbols.mjs';
import {
  STOP,
  baseName,
  code,
  hide,
  kindOf,
  plural,
  rareNames,
  readFile,
  say,
  goesBy,
  short,
  sweeps,
  wordsIn,
} from './change.mjs';

const RISK = 56; // from here a change is worth a look
const TELL = 50; // from here a summary should have said it

/** the ends of words don't matter: retries, retried and retry are one */
const stem = (w) =>
  w
    .replace(/(?:ies|ied)$/, 'y')
    .replace(/(?:ing|ed|es|s|ly|er)$/, '')
    .replace(/(.)\1$/, '$1');
const part = (s) => {
  const plain = ` ${say(s).replace(/[^a-z0-9.]+/g, ' ')} `;
  return {
    low: s.toLowerCase(),
    plain,
    stems: new Set(
      plain
        .split(' ')
        .filter(Boolean)
        .map((w) => stem(w.replace(/\.$/, ''))),
    ),
  };
};
/** what the agent said, whole and sentence by sentence (a point in a list with the heading it's under) */
function summary(text) {
  const t = String(text || '').slice(0, 20_000);
  if (t.replace(/\s/g, '').length < 24) return null;
  const parts = [];
  for (const line of t.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    // (a full stop inside a file's name, a number or `code` ends nothing)
    for (const one of s.split(/(?<=[a-z0-9)`*"'][.!?;])\s+(?=[A-Z*`"(\d-])/)) parts.push(part(one));
    if (/[.;]\s/.test(s) && s.length < 260) parts.push(part(s));
  }
  return { ...part(t), parts };
}
const has = (S, name) => {
  const n = String(name).toLowerCase();
  if (n.length < 3) return false;
  const at = S.low.indexOf(n);
  if (
    at >= 0 &&
    (!/^[\w$]+$/.test(n) ||
      new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(S.low))
  )
    return true;
  const words = say(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return words.includes(' ') && S.plain.includes(` ${words} `);
};
/** named as code is: `count`, count(), Collecting::count, count.ts. An everyday word ("a count of") names nothing */
const asCode = (S, name) => {
  const n = String(name).toLowerCase();
  if (!/^[a-z]+$/.test(String(name))) return has(S, name);
  return new RegExp(
    `(?:[.:#/]|->)${n}(?![\\w-])|(?<![\\w-])${n}(?:\\(|\\.[a-z]{1,5}(?![\\w]))|\`[^\`\\n]*(?<![\\w-])${n}(?![\\w-])[^\`\\n]*\``,
  ).test(S.low);
};
const hits = (S, words) =>
  new Set(
    (words || [])
      .map((w) => stem(String(w).toLowerCase()))
      .filter((w) => w.length > 1 && !STOP.has(w) && S.stems.has(w)),
  ).size;

// what a sentence has to be about before it counts as telling you this
const ABOUT = {
  'check-gone':
    /\b(?:remov|drop|delet|strip|skip|disabl|loosen|relax|bypass|gone|without|no longer|not? (?:check|need|requir)|instead of|replac|allow(?:s|ed)? (?:any|every|all)|anyone|everyone|turned off|took out|taken out|dead|unused|redundant|unreachable|unnecessary)/,
  'check-soft':
    /\b(?:instead|no longer|without|stop(?:s|ped)? (?:throw|rais|fail|error|reject)|rather than|fall(?:s|ing)? back|fallback|default|clamp|coerc|treat|warn|log|toler|lenient|ignor|remov|drop|replac|not? (?:throw|rais|fail|error|reject))/,
  check:
    /\b(?:check|guard|condition|validat|verif|permission|require|reject|refus|throw|allow|only|now|must|when|if|instead|unless|error|40\d)/,
  sign: /\b(?:condition|comparison|boundary|inclusive|exclusive|at least|at most|or more|or fewer|up to|invert|flip|revers|logic|operator|check|===?|!==?|>=|<=|&&|\|\||instead|await|wait|background|async|when|if|undefined|null|only)/,
  swallow:
    /\b(?:error|exception|fail|catch|ignor|swallow|silent|best[- ]effort|log|fallback|fall back)/,
  destroy: /\b(?:delet|remov|drop|clean|purg|wip|clear)/,
  secret: /\b(?:secret|key|token|password|credential|hard-?cod)/,
  unfinished:
    /\b(?:todo|placeholder|stub|mock|unfinish|not implement|later|for now|follow[- ]up|left|remaining|next)/,
  pattern: /\b(?:regex|regexp|pattern|match|valid|accept|reject|allow|pars|charact)/,
  takes:
    /\b(?:argument|param|option|takes?\b|taking|needs?\b|accept|pass|signature|now|new|optional|require|add)/,
  gone: /\b(?:remov|drop|delet|gone|no longer|replac|moved|renam|dead|unused|inlin|merg|extract|split)/,
};
/** @returns {boolean} did the summary say this? One sentence has to name the thing and say what happened to it. */
function said(S, card, beside = []) {
  const fact = card.facts[0];
  const bareFile = baseName(card.p).replace(/\.[^.]+$/, '');
  // (`cargo xtask version` is a command: it names no version.rs)
  const inFile = (P) =>
    has(P, baseName(card.p)) ||
    (/^[a-z]+$/.test(bareFile)
      ? new RegExp(`[\\w-]/${bareFile}(?![\\w-])|(?<![\\w-])${bareFile}\\(`).test(P.low)
      : asCode(P, bareFile));
  // (a sentence about the file that names another thing in it is about that one)
  const file = inFile(S) && !S.parts.some((P) => inFile(P) && beside.some((n) => asCode(P, n)));
  const names = [card.name, ...(fact?.need || [])].filter(
    (n) =>
      n && String(n).length > 2 && !/^(?:default|exports|constructor|__init__|main|index)$/.test(n),
  );
  // (tests: "I updated the tests" says it)
  if (fact && /^test-/.test(fact.kind))
    return (
      S.stems.has('test') &&
      /\btests?\b[^.]{0,80}\b(?:updat|chang|adjust|fix|expect|remov|skip|disabl|delet|rewr|match|new|drop)|\b(?:updat|chang|adjust|fix|remov|skip|disabl|delet|rewr|drop|expect)\w*\b[^.]{0,80}\btests?\b/.test(
        S.low,
      )
    );
  if (fact && ['route', 'setting', 'outside', 'package'].includes(fact.kind))
    return (
      names.some((n) => has(S, n)) ||
      S.parts.some((P) => hits(P, fact.words) >= Math.min(2, fact.words?.length || 9))
    );
  if (fact?.num != null) {
    const nums = (fact.nums || [fact.num]).map((n) => String(n).toLowerCase());
    const says = (P) => nums.some((num) => tells(P, num));
    const tells = (P, num) =>
      new RegExp(
        `(?<![\\w.])${num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\.0)?(?:ms|s|sec|secs|m|min|h|d|x|k|kb|mb|gb|px|%)?(?![\\w]|\\.\\d)`,
      ).test(P.low.replace(/(\d)[,_](?=\d{3})/g, '$1')) ||
      (/^\d+000$/.test(num) &&
        new RegExp(`(?<![\\w.])${num.slice(0, -3)}\\s*(?:s|k|sec)`).test(P.low));
    return (
      S.parts.some((P) => says(P) && (names.some((n) => has(P, n)) || hits(P, fact.words) > 0)) ||
      (says(S) && names.some((n) => has(S, n)))
    );
  }
  const kind = !fact || (card.weight < RISK && fact.weight < RISK) ? '' : fact.kind;
  const risky = card.weight >= RISK;
  const near = [
    ...(fact?.words || []),
    ...wordsIn(
      `${card.peek?.was || ''} ${card.peek?.now || ''} ${fact?.was || ''} ${fact?.now || ''}`,
    ),
  ];
  if (!risky)
    return (
      names.some(
        (n) =>
          asCode(S, n) ||
          S.parts.some(
            (P) =>
              has(P, n) &&
              hits(
                P,
                near.filter((w) => w !== n.toLowerCase()),
              ) > 0,
          ),
      ) ||
      file ||
      S.parts.some(
        (P) => hits(P, fact?.words) >= 2 || hits(P, say(card.name || '').split(' ')) >= 2,
      )
    );
  const need =
    ABOUT[kind] ||
    (card.what === 'gone' || card.what === 'renamed' || card.status === 'gone'
      ? ABOUT.gone
      : card.what === 'new'
        ? /./
        : /\b(?:chang|updat|now|caller|call|argument|param|add|new|remov|renam|mov|rewr|refactor|split|extract)/);
  const rare = [fact?.was, fact?.now].flatMap(rareNames).filter((n) => !names.includes(n));
  const own = [...new Set([...(fact?.words || []), ...say(card.name || '').split(' ')])].filter(
    (w) => w && !GENERIC.has(w),
  );
  // a number the change brought in (a status, a limit) that a sentence of the right sort names: that's telling it
  const numbers = (x) => new Set(String(x || '').match(/(?<![\w.])\d{3,}(?![\w.])/g) || []);
  // the condition itself, quoted: `amount <= 0`
  const bare = (x) =>
    String(x)
      .replace(/[\s`ˋ]/g, '')
      .toLowerCase();
  const quoted = /^(?:check|sign)/.test(kind)
    ? [...String(card.more || fact?.more || '').matchAll(/`([^`]+)`/g)]
        .map((m) => bare(m[1]))
        .filter((x) => x.length > 4 && /[^\w.$]/.test(x))
    : [];
  // "I dropped the amount check": taken out, a check, and what it was a check on
  const on = (fact?.words || []).filter((w) => !GENERIC.has(w));
  const TOOK =
    /\b(?:remov|drop|delet|took out|taken out|got rid|stop(?:s|ped)?|no longer|gone)[^.;]{0,60}\b(?:checks?|guards?|validation|limit|requirement|block)\b|\b(?:check|guard|validation|limit|requirement)\b[^.;]{0,60}\b(?:remov|drop|delet|gone|taken out|no longer)/;
  const old = numbers(fact?.was);
  const fresh = kind === 'check' ? [...numbers(fact.now)].filter((n) => !old.has(n)) : [];
  return S.parts.some((P) => {
    if (fresh.length && fresh.every((n) => new RegExp(`(?<![\\w.])${n}(?![\\w.])`).test(P.low)))
      return true;
    // "the welcome email is no longer awaited": what isn't waited for, and that it isn't
    if (fact?.waits && UNWAITED.test(P.low) && hits(P, fact.waits) >= 1) return true;
    if (!need.test(P.low)) return false;
    if (quoted.some((q) => bare(P.low).includes(q))) return true;
    if (kind === 'check-gone' && TOOK.test(P.low) && hits(P, on) >= 1) return true;
    // ("replaces control characters as it does other unsafe ones", of a pattern called UNSAFE)
    if (kind === 'pattern' && /\bcharacters?\b/.test(P.low) && hits(P, own) >= 1) return true;
    if (rare.some((n) => has(P, n)) || (kind === 'pattern' && hits(P, fact.words) >= 2))
      return true;
    const named = names.some((n) => has(P, n));
    const n = hits(P, own);
    // named, and about this very thing; or, in everyday words, enough of what's on that line
    return named
      ? n >= 1 || kind === 'check-gone' || kind === 'check-soft' || !own.length || !fact
      : n >= Math.max(2, Math.min(4, Math.ceil(own.length * 0.6)));
  });
}
const UNWAITED =
  /\b(?:no longer|not|never|without|stop(?:s|ped)?|instead of|rather than|(?:doesn|don|won|isn|aren)['’]t)\b[^.;]{0,30}\b(?:await|wait|block)|\b(?:remov|drop|delet|took out)[^.;]{0,20}\bawait|\bunawaited\b|\bin the background\b|\bfire[- ]and[- ]forget\b/;
const GENERIC = new Set(
  'remove removed check checks drop dropped error errors catch ignore swallow silently fail throw raise todo placeholder stub mock unfinished implemented later await wait background async condition comparison boundary include inclusive invert flip logic operator exactly delete deletes clean cleanup secret key token regex regexp pattern match matching accept accepts reject allow allows valid validator validation loosen tighten name length value'.split(
    ' ',
  ),
);

/**
 * @param {{ files: any[], facts: any, read: (p: string) => string | null, was: (p: string) => string | null,
 *   now: (p: string) => string | null, words?: string }} x
 *   files: what changed (snap.mjs diff); facts: the project (atlas-core analyzeFiles); read: any file now; words: what the agent said
 */
export function tell({ files, facts, read, was, now, words = '' }) {
  const S = summary(words);
  const byPath = new Map((facts?.files || []).map((f, i) => [f.p, { ...f, i }]));
  const usedBy = new Map();
  for (const f of facts?.files || [])
    for (const i of f.imp || []) {
      const t = facts.files[i]?.p;
      if (!t) continue;
      if (!usedBy.has(t)) usedBy.set(t, []);
      usedBy.get(t).push(f.p);
    }
  const touched = new Set(files.map((f) => f.p));
  // (each file is read once, and its comments taken out once: a big project is asked about for every change)
  const once = (make) => {
    const kept = new Map();
    return (p) => {
      if (!kept.has(p)) kept.set(p, make(p));
      return kept.get(p);
    };
  };
  const text = once((p) => read(p) || '');
  const flat = once((p) => (text(p).length > 600_000 ? '' : mask(text(p), family(p) || 'js')));
  const bare = once((p) => (flat(p) ? flat(p).split('\n') : []));
  const follows = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go)$/;
  /** where a name of one file is used elsewhere: only in files that bring that file in, when Bento can follow imports */
  const places = (name, p, { call = false, max = 40, gone = false } = {}) => {
    if (!/^[\w$]{3,}$/.test(name)) return [];
    const lang = byPath.get(p)?.lang;
    const go = /\.go$/.test(p);
    const pool =
      follows.test(p) && !go
        ? [...new Set([p, ...(usedBy.get(p) || [])])]
        : (facts?.files || [])
            .filter((f) => f.lang === lang && f.lang)
            .map((f) => f.p)
            .slice(0, 1500);
    const rx = new RegExp(
      `(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])${call ? '\\s*(?:<[^>()]*>)?\\(' : ''}`,
    );
    const def = new RegExp(
      `(?:function\\*?|def|func|fn|class|const|let|var|type|interface)\\s+(?:\\([^)]*\\)\\s*)?${name.replace(/\$/g, '\\$')}(?![\\w$])`,
    );
    const out = [];
    const esc = name.replace(/\$/g, '\\$');
    const loose = follows.test(p) && !go;
    for (const q of pool) {
      if (!text(q).includes(name) || kindOf(q) === 'made') continue;
      const L = bare(q);
      if (loose) {
        // a common word means nothing by itself: another file has to bring this name in, or reach it through the file
        const whole = flat(q);
        if (q !== p) {
          const raw = text(q);
          const named = new RegExp(
            `(?:import|export)\\s[^;]*?\\{[^}]*(?<![\\w$])${esc}(?![\\w$])[^}]*\\}|(?:const|let|var)\\s*\\{[^}]*(?<![\\w$])${esc}(?![\\w$])[^}]*\\}\\s*=\\s*(?:await\\s+)?(?:require|import)\\b|import\\s+${esc}(?![\\w$])|from\\s+[\\w.]+\\s+import\\s+(?:\\([^)]*|[^\\n]*)(?<![\\w$])${esc}(?![\\w$])`,
          ).test(raw);
          const through =
            /import\s*\*\s*as|=\s*(?:await\s+)?(?:require|import)\(|^\s*import\s+\w|^\s*from\s+[\w.]+\s+import\b/m.test(
              raw,
            ) && new RegExp(`\\w\\.${esc}(?![\\w$])`).test(whole);
          if (!named && !through) continue;
          if (named && !fromHere(raw, name, p)) continue;
        } else if (
          gone &&
          (def.test(whole) ||
            new RegExp(`(?<![\\w$.])${esc}\\s*=(?![=>])`).test(whole) ||
            new RegExp(
              `\\([^()]*(?<![\\w$.])${esc}(?![\\w$])[^()]*\\)\\s*(?:=>|\\{)|(?<![\\w$])${esc}\\s*=>|[{,]\\s*${esc}\\s*[,}][^;]*=|import[^;]*(?<![\\w$])${esc}(?![\\w$])`,
            ).test(whole))
        )
          continue;
      }
      for (let i = 0; i < L.length && out.length < max; i++)
        if (
          rx.test(L[i]) &&
          !def.test(L[i]) &&
          !(
            q === p &&
            new RegExp(`\\.${esc}(?![\\w$])`).test(L[i]) &&
            !new RegExp(`(?:this|self|exports)\\.${esc}`).test(L[i])
          ) &&
          !(gone && new RegExp(`(?<![\\w$?])${esc}\\s*:`).test(L[i])) &&
          !/^\s*(?:import|from|export\s*\{)/.test(L[i])
        )
          out.push({ p: q, line: i + 1 });
    }
    return out;
  };

  /** does any file here, of any kind, name this one? */
  const named = (stemName, p) => {
    if (stemName.length < 3) return true;
    const rx = new RegExp(
      `(?<![\\w-])${stemName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`,
    );
    return (facts?.files || []).some(
      (x) =>
        x.p !== p &&
        text(x.p).includes(stemName) &&
        kindOf(x.p) !== 'made' &&
        kindOf(x.p) !== 'docs' &&
        rx.test(text(x.p)),
    );
  };

  /** the import that brings this name in names this file (not another one it moved to) */
  const fromHere = (raw, name, p) => {
    const stemName = baseName(p).replace(/\.[^.]+$/, '');
    const up = p.split('/').at(-2) || '';
    // (each language by its own way of saying it: a message like "loaded from '%s'" in Python isn't an import)
    const rx = /\.py$/.test(p)
      ? /()()()()^[ \t]*from\s+([\w.]+)\s+import\s+(\([^)]*\)|[^\n]*)/gm
      : /(?:import|export)\s([^;]*?)\sfrom\s*["']([^"']+)["']|\{([^}]*)\}\s*=\s*(?:await\s+)?(?:require|import)\(\s*["']([^"']+)["']/g;
    for (const x of raw.matchAll(rx)) {
      const [list, spec] =
        x[5] != null
          ? [x[6], x[5].replace(/\./g, '/')]
          : x[1] != null
            ? [x[1], x[2]]
            : [x[3], x[4]];
      if (!new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(list || ''))
        continue;
      const end = String(spec)
        .split('/')
        .pop()
        .replace(/\.[a-z]+$/i, '');
      return (
        end === stemName ||
        (/^(index|__init__|mod)$/.test(stemName) &&
          (end === up || end === '' || end === '.' || end === '..'))
      );
    }
    return false;
  };
  /** could one of these files call the other? (a PHP function says nothing about a TypeScript one) */
  const speaks = (p) =>
    /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/i.test(p) ? 'js' : /\.(\w+)$/.exec(p)?.[1] || '';
  /** is something of this name defined in another file too? */
  const elsewhere = (name, p) => {
    const def = new RegExp(
      `(?:function\\*?|def|func|class|const|let|var|type|interface)\\s+(?:\\([^)]*\\)\\s*)?${name.replace(/\$/g, '\\$')}(?![\\w$])`,
    );
    return (facts?.files || []).some(
      (f) =>
        f.lang &&
        f.p !== p &&
        speaks(f.p) === speaks(p) &&
        text(f.p).includes(name) &&
        kindOf(f.p) !== 'made' &&
        def.test(flat(f.p)),
    );
  };
  /** can "still used" be said of it at all? Not for a method, or a name that something else here has too */
  const sure = (s, p) => {
    if (
      s.in ||
      /#\d+$/.test(s.id) ||
      s.name.length < 4 ||
      !/\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go)$/.test(p)
    )
      return false;
    return !elsewhere(s.name, p);
  };

  const cards = [];
  const quiet = { test: 0, docs: 0, style: 0, made: 0, other: 0, config: 0 };
  const swept = new Set();
  for (const w of sweeps(files)) {
    for (const x of w.at) (swept.add(x.a), swept.add(x.b));
    const first = w.at.find((x) => kindOf(x.p) === 'code') || w.at[0];
    const where = [...new Set(w.at.map((x) => x.p))];
    cards.push({
      p: first.p,
      layer: byPath.get(first.p)?.layer || 'support',
      kind: kindOf(first.p),
      status: 'edited',
      what: 'changed',
      name: w.to,
      title: `${code(w.from, 40)} became ${code(w.to, 40)} in ${plural(w.at.length, 'place')}`,
      more: where.length > 1 ? `The same edit, across ${plural(where.length, 'file')}.` : '',
      line: first.line,
      side: 'now',
      weight: 38,
      facts: [
        {
          kind: 'sweep',
          weight: 38,
          title: '',
          was: first.a.s,
          now: first.b.s,
          need: [w.to, w.from],
        },
      ],
      users: where.filter((p) => p !== first.p).slice(0, 40),
      sweep: true,
      plus: 0,
      minus: 0,
    });
  }
  const checks = files
    .filter((f) => kindOf(f.p) === 'code')
    .flatMap((f) =>
      f.hunks.flatMap((h) =>
        h.rows
          .filter(
            (r) =>
              r.t === '+' &&
              /^\s*(?:\}?\s*(?:else\s+)?if|elif|unless|guard|assert\w*|require|invariant)\b/.test(
                r.s,
              ),
          )
          .map((r) => r.s),
      ),
    );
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
      const main = pieces
        .filter(
          (x) =>
            x.s.kind !== 'value' &&
            x.s.kind !== 'type' &&
            x.s.name.length > 2 &&
            !x.s.name.startsWith('__'),
        )
        .map((x) => x.s.name);
      const entry =
        mine?.entry ||
        /(^|\/)(page|layout|route|index|main|app|_app|\+page|\+server|\+layout|middleware)\.[a-z]+$/i.test(
          f.p,
        ) ||
        /(^|\/)(pages|app|routes|api|scripts|bin|cmd|migrations?|functions|examples?|demos?|\.storybook|plugins?)\//.test(
          f.p,
        ) ||
        /\.config\.[a-z]+$|(^|\/)\.|rc\.[a-z]+$|setup/i.test(f.p);
      // (said only when nothing in the project so much as names it: a worker, a page's script or a setting can use a file too)
      const alone =
        follows.test(f.p) &&
        !/\.go$/.test(f.p) &&
        !entry &&
        !(usedBy.get(f.p) || []).length &&
        byPath.has(f.p);
      const lost = alone && !named(baseName(f.p).replace(/\.[^.]+$/, ''), f.p);
      cards.push({
        ...base,
        what: 'new',
        name: baseName(f.p),
        title: `New file: ${code(baseName(f.p))}`,
        more: lost
          ? 'Nothing uses it yet, so it does nothing so far.'
          : main.length
            ? `It adds ${main
                .slice(0, 3)
                .map((n) => code(n, 40))
                .join(', ')}${main.length > 3 ? ` and ${main.length - 3} more` : ''}.`
            : '',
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
        for (const s of spec.split('/'))
          if (s === '..') dir.pop();
          else if (s !== '.') dir.push(s);
        const to = dir.join('/').replace(/\.[cm]?[jt]sx?$/, '');
        return to === bareName || `${to}/index` === bareName;
      };
      const still = (facts?.files || [])
        .filter(
          (x) =>
            x.p !== f.p &&
            x.lang &&
            [
              ...(read(x.p) || '')
                .slice(0, 40_000)
                .matchAll(/(?:from|import|require\()\s*["'](\.{1,2}\/[^"']+)["']/g),
            ].some((m) => leads(x.p, m[1])),
        )
        .map((x) => x.p);
      cards.push({
        ...base,
        what: 'gone',
        name: baseName(f.p),
        title: `${code(baseName(f.p))} was deleted`,
        more: still.length
          ? `${plural(still.length, 'file')} still ask${still.length === 1 ? 's' : ''} for it.`
          : '',
        line: 1,
        side: 'was',
        weight: still.length ? 84 : 34,
        facts: [...left],
        users: still,
        plus: 0,
        minus: f.minus,
      });
      continue;
    }
    // (what changed only by that one edit has been told already)
    const real = new Set(
      f.hunks.flatMap((h) => h.rows).filter((r) => r.t !== ' ' && r.s.trim() && !swept.has(r)),
    );
    const only = (x) =>
      x.what === 'changed' &&
      swept.size &&
      ![...real].some((r) =>
        r.t === '+' ? r.b >= x.s.start && r.b <= x.s.end : r.a >= x.o.start && r.a <= x.o.end,
      );
    for (const x of pieces) {
      if (only(x)) continue;
      const own = [...left].filter((y) =>
        y.side === 'was'
          ? x.o && y.line >= x.o.start && y.line <= x.o.end
          : x.what !== 'gone' && y.line >= x.s.start && y.line <= x.s.end,
      );
      own.forEach((y) => left.delete(y));
      const { s, what } = x;
      const called = goesBy(s);
      // (the class went, and that's said already)
      if (
        what === 'gone' &&
        called !== s.name &&
        !x.home &&
        pieces.some((y) => y.what === 'gone' && y.s.name === s.in)
      )
        continue;
      const callers =
        kind === 'test' || s.kind === 'value'
          ? []
          : places(s.name, f.p, { call: s.kind === 'function', gone: what === 'gone' }).filter(
              (q) => kindOf(q.p) !== 'test',
            );
      const outside = [...new Set(callers.filter((q) => q.p !== f.p).map((q) => q.p))];
      let weight = 0;
      let title = '';
      let more = '';
      if (what === 'gone') {
        const still = kind === 'test' || !sure(s, f.p) ? [] : callers;
        title = x.form
          ? `${code(s.name)} handles one case fewer`
          : called === s.name || !x.home
            ? `${code(called)} is gone`
            : `${code(called)} has no ${code(s.name)} of its own now`;
        weight = s.kind === 'value' || s.kind === 'type' ? 14 : 26;
        if (still.length) {
          weight = 88;
          more = `${plural(still.length, 'place')} still use${still.length === 1 ? 's' : ''} it: ${still
            .slice(0, 2)
            .map((q) => code(`${baseName(q.p)}:${q.line}`))
            .join(', ')}.`;
        }
        own.length = 0;
      } else if (what === 'renamed') {
        const still =
          kind === 'test' || !sure(x.o, f.p) ? [] : places(x.o.name, f.p, { gone: true });
        title = `${code(x.o.name)} is now called ${code(s.name)}`;
        weight = 22;
        if (still.length) {
          weight = 86;
          more = `${plural(still.length, 'place')} still use${still.length === 1 ? 's' : ''} the old name.`;
          x.behind = still;
        }
      } else if (what === 'new') {
        const set =
          s.kind === 'value' &&
          s.start === s.end &&
          /=\s*(-?[\d_.]+|(["'`])[^"'`]{1,30}\2|true|false|True|False)\s*;?\s*$/.exec(
            now(f.p)?.split('\n')[s.start - 1] || '',
          )?.[1];
        title = set
          ? `New: ${code(s.name)}, set to ${set.replace(/_/g, '')}`
          : x.form
            ? `${code(s.name)} handles one more case`
            : `New: ${code(s.name)}`;
        weight =
          set && kind === 'code'
            ? 22
            : s.kind === 'value'
              ? 12
              : s.kind === 'type'
                ? 10
                : 24 + Math.min(10, x.lines / 8);
        if (
          s.kind === 'function' &&
          kind === 'code' &&
          !callers.length &&
          !/^(default|handler|main|setup|render|GET|POST|PUT|PATCH|DELETE|loader|action|metadata|generate\w+)$/.test(
            s.name,
          ) &&
          !s.in &&
          follows.test(f.p) &&
          !new RegExp(`export|module\\.exports`).test(now(f.p)?.split('\n')[s.start - 1] || '') &&
          !places(s.name, f.p).length
        )
          more = 'Nothing calls it yet.';
      } else {
        title = `${code(called)} changed`;
        weight = s.kind === 'value' ? 20 : s.kind === 'type' ? 18 : 24 + Math.min(12, x.lines / 10);
      }
      if (x.takes?.needs && callers.length && sure(s, f.p)) {
        // those that call it and weren't touched: do they pass what it now needs?
        const late = callers.filter((q) => {
          const line = (read(q.p) || '')
            .split('\n')
            .slice(q.line - 1, q.line + 7)
            .join('\n');
          const n = argCount(line, s.name);
          return n != null && n < x.takes.owed && n <= x.takes.was.length;
        });
        if (late.length) {
          weight = Math.max(weight, /\.py$/.test(f.p) ? 87 : 70);
          x.behind = late;
          more = `${plural(late.length, 'place')} call${late.length === 1 ? 's' : ''} it without that: ${late
            .slice(0, 2)
            .map((q) => code(`${baseName(q.p)}:${q.line}`))
            .join(', ')}.`;
        }
      }
      if (kind === 'test') weight = Math.min(weight, 12);
      own.sort((a, b) => b.weight - a.weight);
      // callers left behind, in a function where something else is louder: a card of its own, or "without that"
      // would seem to mean the other thing
      const wants = own.find((o) => o.kind === 'takes');
      if (x.behind && wants && own[0] !== wants && own[0].weight < RISK && own[0].weight <= weight)
        own.unshift(...own.splice(own.indexOf(wants), 1));
      if (x.behind && wants && own[0] !== wants) {
        own.splice(own.indexOf(wants), 1);
        cards.push({
          ...base,
          what: 'changed',
          of: s,
          name: s.name,
          title: wants.title,
          more,
          line: wants.line,
          side: wants.side,
          weight,
          facts: [wants],
          users: outside,
          behind: x.behind,
          plus: 0,
          minus: 0,
        });
        more = '';
        x.behind = undefined;
        weight = 0; // (that was for the callers: what's left goes by its own)
      }
      if (s.kind === 'value' && kind === 'code') {
        const each = own.filter((o) => o.kind === 'value' && o.weight >= 50 && o.name !== s.name);
        if (each.length > 1)
          for (const o of each.slice(1)) {
            own.splice(own.indexOf(o), 1);
            cards.push({
              ...base,
              what: 'changed',
              name: o.name,
              title: o.title,
              more: o.more || '',
              line: o.line,
              side: o.side,
              weight: o.weight,
              facts: [o],
              users: outside,
              plus: 0,
              minus: 0,
            });
          }
      }
      // a function where several things changed: each loud one is a card of its own, so that one the summary tells
      // never hides another it doesn't, and the checks are told together
      if (s.kind === 'function' && kind === 'code' && own.length > 1) {
        const lines = new Set([own[0].line]);
        for (const o of own.slice(1)) {
          const loud = o.weight >= RISK && !lines.has(o.line) && o.title !== own[0].title;
          const check = o.kind === 'check-new' && own[0].kind !== 'check-new';
          if (!loud && !check) continue;
          if (check && cards.some((c) => c.of === s && c.facts[0].kind === 'check-new')) continue;
          lines.add(o.line);
          own.splice(own.indexOf(o), 1);
          cards.push({
            ...base,
            what: 'changed',
            of: s,
            name: o.name || s.name,
            title: o.title,
            more:
              (check && stops([o, ...own.filter((y) => y.kind === 'check-new')])) || o.more || '',
            line: o.line,
            side: o.side,
            weight: o.weight,
            facts: [o],
            users: outside,
            plus: 0,
            minus: 0,
          });
        }
        if (own[0].kind === 'check-new')
          own[0].more = stops(own.filter((y) => y.kind === 'check-new')) || own[0].more;
      }
      const lead = own[0];
      if (lead && lead.weight > weight) {
        title = lead.title;
        more = [lead.more, x.behind ? more : ''].filter(Boolean).join(' ');
      } else if (lead?.kind === 'takes' && x.behind) title = lead.title;
      weight = Math.max(weight, lead?.weight || 0) + Math.min(9, Math.log2(outside.length + 1) * 3);
      // how much of it, and the first lines that show it
      const mine2 = f.hunks
        .flatMap((h) => h.rows)
        .filter(
          (r) =>
            r.s.trim() &&
            !swept.has(r) &&
            (r.t === '+'
              ? what !== 'gone' && r.b >= s.start && r.b <= s.end
              : r.t === '-' && x.o && r.a >= x.o.start && r.a <= x.o.end),
        );
      const [p1, m1] = [mine2.filter((r) => r.t === '+'), mine2.filter((r) => r.t === '-')];
      if (
        !more &&
        !(lead && title === lead.title) &&
        what === 'changed' &&
        (p1.length || m1.length)
      )
        more =
          p1.length && m1.length
            ? `${plural(p1.length, 'line')} new, ${m1.length} taken out.`
            : p1.length
              ? `${plural(p1.length, 'new line')}.`
              : `${plural(m1.length, 'line')} taken out.`;
      // (starting at the first line that wasn't there before in any form, not a bracket that moved)
      const old = was(f.from || f.p) || '';
      const k0 = Math.max(
        0,
        p1.findIndex((r) => r.s.trim().length > 3 && !old.includes(r.s.trim())),
      );
      const peek =
        lead?.was != null || lead?.now != null
          ? undefined
          : { was: what === 'new' ? '' : some(m1), now: some(p1.slice(k0)) };
      // one thing in it is told, and more than that changed: a check at the top isn't the whole of it
      if (
        what === 'changed' &&
        kind === 'code' &&
        s.kind === 'function' &&
        lead &&
        title === lead.title
      ) {
        const L = (now(f.p) || '').split('\n');
        const into = (l) => /^\s*/.exec(l || '')[0].length;
        const told = new Set();
        for (const y of [lead, ...cards.filter((c) => c.of === s).map((c) => c.facts[0]), ...own]) {
          if (y.side === 'was') continue;
          told.add(y.line);
          for (let i = y.line; i < s.end && (!L[i].trim() || into(L[i]) > into(L[y.line - 1])); i++)
            told.add(i + 1);
        }
        const real = mask(now(f.p) || '', family(f.p) || 'js', true).split('\n');
        const rest = p1.filter(
          (r) => !told.has(r.b) && !r.paired && /\w/.test(real[r.b - 1] || ''),
        );
        if (rest.length > 1) more = `${more ? `${more} ` : ''}Other lines in it changed too.`;
      }
      cards.push({
        ...base,
        what,
        peek,
        name: s.name,
        title,
        more,
        line:
          lead && lead.weight >= 30
            ? lead.line
            : what === 'gone'
              ? s.start
              : firstTouched(f, s) || s.start,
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
    for (const y of left)
      cards.push({
        ...base,
        what: 'changed',
        name: y.name || '',
        title: y.title,
        more: y.more || '',
        line: y.line,
        side: y.side,
        weight: y.weight + Math.min(6, Math.log2(users.length + 1) * 2),
        facts: [y],
        users: y.kind === 'package' ? [] : users,
        plus: 0,
        minus: 0,
      });
    // a script does its work outside any function: when nothing there was big enough to say, the file itself is said
    const loose =
      kind === 'code' && f.status === 'edited' && !cards.some((c) => c.p === f.p && c.weight >= 20)
        ? [...real].filter(
            (r) =>
              /\w/.test(r.s) &&
              !/^\s*(?:import|from|#|\/\/|\*|\/\*|export\s*[{*]|use\b|using\b|require|package\b|["'])/.test(
                r.s,
              ) &&
              !pieces.some((x) =>
                r.t === '+'
                  ? x.what !== 'gone' && r.b >= x.s.start && r.b <= x.s.end
                  : x.o && r.a >= x.o.start && r.a <= x.o.end,
              ),
          )
        : [];
    if (loose.length >= 4 && family(f.p) && !comment(f, now(f.p) || '', was(f.from || f.p) || ''))
      cards.push({
        ...base,
        what: 'changed',
        name: baseName(f.p),
        title: `${code(baseName(f.p))} changed`,
        more: `${plural(f.plus, 'line')} new, ${f.minus} taken out.`,
        peek: {
          was: some(loose.filter((r) => r.t === '-')),
          now: some(loose.filter((r) => r.t === '+')),
        },
        line: loose.find((r) => r.t === '+')?.b || f.hunks[0]?.newAt || 1,
        side: 'now',
        weight: 22,
        facts: [],
        users,
        plus: f.plus,
        minus: f.minus,
      });
    // a file that changed with nothing to say about it
    if (!cards.some((c) => c.p === f.p || (c.sweep && c.users.includes(f.p))) && f.plus + f.minus) {
      const only = kind === 'code' && comment(f, now(f.p) || '', was(f.from || f.p) || '');
      cards.push({
        ...base,
        what: f.status === 'moved' && !f.plus ? 'moved' : 'changed',
        name: baseName(f.p),
        title:
          f.status === 'moved'
            ? `${code(baseName(f.from))} moved to ${code(short(f.p, 50))}`
            : f.status === 'gone'
              ? `${code(baseName(f.p))} was deleted`
              : f.status === 'added'
                ? `New file: ${code(baseName(f.p))}`
                : only
                  ? `Only comments or style changed in ${code(baseName(f.p))}`
                  : `${code(baseName(f.p))} changed`,
        more:
          only || kind !== 'code' || f.status !== 'edited'
            ? ''
            : f.plus && f.minus
              ? `${plural(f.plus, 'line')} new, ${f.minus} taken out.`
              : f.plus
                ? `${plural(f.plus, 'new line')}.`
                : `${plural(f.minus, 'line')} taken out.`,
        peek:
          only || kind !== 'code'
            ? undefined
            : {
                was: some(f.hunks.flatMap((k) => k.rows).filter((r) => r.t === '-' && r.s.trim())),
                now: some(f.hunks.flatMap((k) => k.rows).filter((r) => r.t === '+' && r.s.trim())),
              },
        line: f.hunks[0]?.newAt || 1,
        side: f.status === 'gone' ? 'was' : 'now',
        weight: only
          ? 3
          : ({ code: 22, config: 18, style: 9, test: 8, docs: 4, made: 1, other: 2 }[kind] ?? 2),
        facts: [],
        users: kind === 'code' ? users : [],
        plus: f.plus,
        minus: f.minus,
      });
    }
  }
  // the same thing found in many places is one card
  const merged = [];
  const twins = new Map();
  for (const c of cards.sort((a, b) => b.weight - a.weight)) {
    const lead = c.facts[0];
    const key =
      lead &&
      ['silenced', 'unfinished', 'words', 'swallow', 'package', 'secret', 'test-moved'].includes(
        lead.kind,
      ) &&
      c.weight === undefined
        ? ''
        : lead && ['silenced', 'unfinished', 'swallow'].includes(lead.kind)
          ? lead.kind
          : lead?.kind === 'value'
            ? `${lead.name}|${lead.title}`
            : '';
    const t = key && twins.get(key);
    if (t) (t.also ||= []).push({ p: c.p, line: c.line, title: c.title });
    else {
      if (key) twins.set(key, c);
      merged.push(c);
    }
  }
  merged.forEach((c, i) => {
    delete c.of;
    c.id = `c${i + 1}`;
    c.level = c.weight >= RISK ? 'look' : c.weight >= 20 ? 'main' : 'small';
    c.said = !S
      ? null
      : c.weight < 20
        ? null
        : said(
            S,
            c,
            merged
              .filter((x) => x.p === c.p && x.name && x.name !== c.name && x.name.length > 2)
              .map((x) => x.name),
          );
    if (c.also) c.title += ` (${c.also.length + 1} places)`;
    c.weight = Math.round(c.weight);
  });
  // the very lines that use what changed: only for a name of the file's own, which can't be mistaken for another
  for (const c of merged.filter((x) => x.level !== 'small').slice(0, 24)) {
    const name = c.facts[0]?.name || c.name;
    const text0 = now(c.p);
    if (!name || !text0 || c.kind !== 'code' || !family(c.p)) continue;
    const own = symbols(text0, c.p).filter((x) => x.name === name);
    if (own.length !== 1 || own[0].in) continue;
    const refs = places(name, c.p, { max: 12 }).filter(
      (q) => q.p !== c.p || q.line < own[0].start || q.line > own[0].end,
    );
    if (refs.length)
      c.refs = refs.slice(0, 8).map((q) => {
        const t = text(q.p);
        const home = symbols(t, q.p)
          .filter((x) => x.start <= q.line && x.end >= q.line)
          .sort((x, y) => x.end - x.start - (y.end - y.start))[0];
        return {
          ...q,
          in: home?.name || '',
          s: hide((t.split('\n')[q.line - 1] || '').trim().slice(0, 160)),
        };
      });
  }
  const unsaid = merged.filter((c) => c.said === false && c.weight >= TELL);
  const lines = files.reduce((n, f) => n + (kindOf(f.p) === 'made' ? 0 : f.plus + f.minus), 0);
  return {
    cards: merged,
    look: merged.filter((c) => c.level === 'look').length,
    unsaid: unsaid.map((c) => c.id),
    heard: !!S,
    totals: {
      files: files.length,
      lines,
      plus: files.reduce((n, f) => n + f.plus, 0),
      minus: files.reduce((n, f) => n + f.minus, 0),
      quiet,
    },
    // every file that changed, and those that rely on one that changed
    touched: files.map((f) => ({
      p: f.p,
      from: f.from,
      status: f.status,
      plus: f.plus,
      minus: f.minus,
      kind: kindOf(f.p),
    })),
    ripple: [...new Set(merged.filter((c) => c.kind === 'code').flatMap((c) => c.users || []))]
      .filter((p) => !touched.has(p))
      .slice(0, 200),
  };
}

/** "It stops when `a`, or when `b`." */
const stops = (list) => {
  // (inside a function handed to another, it stops only that: said as a question, by itself)
  if (list.some((o) => o.inside)) return '';
  const all = [...new Map(list.map((o) => [o.when, o.at])).entries()];
  return `It stops ${all
    .slice(0, 3)
    .map(([w, at]) => `${at} ${code(w, all.length > 1 ? 50 : 70)}`)
    .join(', or ')}${all.length > 3 ? `, or ${all.length - 3} more` : ''}.`;
};
/** a few lines, as they stand, starting at the margin */
const some = (rows) => {
  const l = rows.slice(0, 5).map((r) => hide(r.s.slice(0, 160)));
  const pad = Math.min(...l.map((s) => /^\s*/.exec(s)[0].length));
  return l.length
    ? l.map((s) => s.slice(pad)).join('\n') + (rows.length > 5 ? `\n… ${rows.length - 5} more` : '')
    : '';
};
const firstTouched = (f, s) => {
  for (const h of f.hunks)
    for (const r of h.rows)
      if (r.t === '+' && r.b >= s.start && r.b <= s.end && r.s.trim()) return r.b;
  return 0;
};
const quietOf = (s) =>
  s
    .replace(/["'`]/g, "'")
    .replace(/;/g, '')
    .replace(/,(\s*[)\]}])/g, '$1')
    .replace(/\s+/g, '');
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
  const at = text.search(
    new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}\\s*(?:<[^>()]*>)?\\(`),
  );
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

/** what it's checked against, by what kind of change it is */
export const TOLD = {
  turn: 'your agent’s summary',
  commit: 'the commit message',
  branch: 'the PR’s description',
  commits: 'the commit messages',
};
/** the one line that shows when your agent finishes */
export function headline(t, told = 'turn') {
  const real = t.cards.filter((c) => c.level !== 'small');
  if (!real.length) return '';
  const quiet = t.cards.find((c) => t.unsaid.includes(c.id));
  const plain = (s) => s.replace(/`/g, '');
  const n = plural(real.length, 'change');
  const broke = real.find((c) => c.rule);
  if (broke) return `${n}. This breaks your rule: ${plain(broke.title)}`;
  if (quiet)
    return `${n}. ${t.unsaid.length} ${told === 'turn' ? 'your agent didn’t mention' : `not in ${TOLD[told]}`}: ${plain(quiet.title)}`;
  const top = t.cards[0];
  if (top.mended) return `${n}. Back to your rule: ${plain(top.title)}`;
  return top.level === 'look'
    ? `${n}. Worth a look: ${plain(top.title)}`
    : `${n}. The main one: ${plain(top.title)}`;
}
