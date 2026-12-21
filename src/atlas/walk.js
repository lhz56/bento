// "Explain it line by line" with no AI (the web version before one is connected): notes pinned to a file's lines,
// read from the code itself. What it brings in, each function or class it makes (in its author's own words when
// there's a comment above it), and the well-known patterns Bento can already explain (constructs.js). Nothing here
// guesses what the code is for: an AI does that.
import { spotConstructs } from '../constructs.js';

const MAX = 24;

/** the name a language goes by here: 'python', 'javascript', or another one's own name */
const kindOf = (lang) => {
  const l = String(lang || '').toLowerCase();
  if (l === 'python') return 'python';
  if (/^(javascript|typescript|jsx|tsx)$/.test(l)) return 'javascript';
  return l;
};

// where a file brings in code from elsewhere: [pattern, which group is the module]
const IMPORTS = {
  python: [/^\s*from\s+([\w.]+)\s+import\b/, /^\s*import\s+([\w.]+)/],
  javascript: [
    /^\s*import\b[^'"]*['"]([^'"]+)['"]/,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/,
    /^\s*export\s+[^'"]*\bfrom\s+['"]([^'"]+)['"]/,
  ],
  go: [/^\s*import\s+(?:\w+\s+)?"([^"]+)"/, /^\s+(?:\w+\s+)?"([^"]+)"\s*$/],
  rust: [/^\s*use\s+([\w:]+)/],
  ruby: [/^\s*require(?:_relative)?\s+['"]([^'"]+)['"]/],
  java: [/^\s*import\s+([\w.]+)/],
  kotlin: [/^\s*import\s+([\w.]+)/],
  'c#': [/^\s*using\s+([\w.]+)\s*;/],
  php: [/^\s*use\s+([\w\\]+)/, /\brequire(?:_once)?\s*\(?\s*['"]([^'"]+)['"]/],
  c: [/^\s*#include\s+[<"]([^>"]+)[>"]/],
  'c++': [/^\s*#include\s+[<"]([^>"]+)[>"]/],
};

// what a file makes: [pattern, what it is]. The name is the first group.
const DEFS = {
  python: [
    [/^(\s*)class\s+(\w+)/, 'class'],
    [/^(\s*)(?:async\s+)?def\s+(\w+)\s*\(([^)]*)/, 'function'],
  ],
  javascript: [
    [/^(\s*)(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+(\w+)/, 'class'],
    [
      /^(\s*)(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*(\w+)\s*(?:<[^>]*>)?\(([^)]*)/,
      'function',
    ],
    [
      /^(\s*)(?:export\s+)?(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b[^(]*\(([^)]*)|\(([^)]*)\)\s*(?::[^=]+)?=>|(\w+)\s*=>)/,
      'function',
    ],
    [/^(\s*)(?:export\s+)?(?:interface|type)\s+(\w+)/, 'type'],
  ],
  go: [
    [/^()func\s+(?:\([^)]*\)\s*)?(\w+)\s*\(([^)]*)/, 'function'],
    [/^()type\s+(\w+)\s+struct\b/, 'type'],
    [/^()type\s+(\w+)\s+interface\b/, 'type'],
  ],
  rust: [
    [/^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(\w+)\s*(?:<[^>]*>)?\(([^)]*)/, 'function'],
    [/^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+(\w+)/, 'type'],
  ],
  ruby: [
    [/^(\s*)class\s+(\w+)/, 'class'],
    [/^(\s*)def\s+(?:self\.)?(\w+[?!]?)\s*\(?([^)]*)/, 'function'],
  ],
  java: [
    [
      /^(\s*)(?:public|private|protected|abstract|final|static|\s)*(?:class|interface|enum|record)\s+(\w+)/,
      'class',
    ],
    [
      /^(\s*)(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?[\w<>[\],\s]+\s+(\w+)\s*\(([^)]*)\)\s*(?:throws[^{]*)?\{/,
      'function',
    ],
  ],
  php: [
    [/^(\s*)(?:abstract\s+|final\s+)?class\s+(\w+)/, 'class'],
    [
      /^(\s*)(?:public\s+|private\s+|protected\s+)?(?:static\s+)?function\s+(\w+)\s*\(([^)]*)/,
      'function',
    ],
  ],
};
DEFS.kotlin = [
  [/^(\s*)(?:data\s+|sealed\s+|abstract\s+|open\s+)?class\s+(\w+)/, 'class'],
  [
    /^(\s*)(?:private\s+|public\s+|internal\s+)?(?:suspend\s+)?fun\s+(?:<[^>]*>\s*)?(\w+)\s*\(([^)]*)/,
    'function',
  ],
];
DEFS['c#'] = DEFS.java;

// the comment just above a line (or, in Python, the docstring just below it), as plain words
function commentNear(lines, i, python) {
  if (python) {
    const next = (lines[i + 1] || '').trim();
    const m = /^(?:[rbu]?)("""|''')(.*)$/.exec(next);
    if (m) {
      const one = m[2].split(m[1])[0].trim();
      if (one) return one;
      const after = (lines[i + 2] || '').trim();
      if (after && !after.startsWith(m[1])) return after;
    }
  }
  const out = [];
  // (inside a block comment, read from its end upward: a line there needn't start with *)
  let block = false;
  for (let j = i - 1; j >= 0 && out.length < 6; j--) {
    const l = lines[j].trim();
    if (!l) break;
    if (!block && /^(@\w|#\[)/.test(l)) continue; // a decorator or attribute between the comment and the line
    if (!block && l.endsWith('*/') && !l.includes('/*') && !l.startsWith('*')) block = true;
    if (l === '*/') {
      block = true;
      continue;
    }
    if (block && /^\/\*/.test(l)) block = false;
    const m = block
      ? /^\*?\s?(.*?)(?:\s*\*\/)?$/.exec(l)
      : /^(?:\/\/\/?|#(?!include|!)|--|\*(?!\/)|\/\*\*?)\s?(.*?)(?:\s*\*\/)?$/.exec(l);
    if (!m) break;
    // (a divider with a heading names a section of the file, not the line under it)
    if (/[─━═\-=*#~_]{3,}/.test(m[1])) return '';
    out.unshift(m[1]);
  }
  const text = out
    .filter((x) => x && !/^@(param|returns?|type|typedef|template|throws|example)\b/.test(x))
    .join(' ')
    .replace(/\s@(param|returns?|type|typedef|template|throws|example)\b.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 220 ? `${text.slice(0, 217)}…` : text;
}

const nextFilled = (lines, n) => {
  let i = n;
  while (i < lines.length && !lines[i - 1]?.trim()) i++;
  return i;
};

// what a function takes when its brackets run over several lines: everything up to the one that closes them (null when
// they aren't found, so a note never says "takes nothing" about brackets it couldn't read)
function paramsOver(lines, i, name) {
  const text = lines.slice(i, i + 24).join('\n');
  const at = text.indexOf('(', text.indexOf(name) + name.length);
  if (at < 0) return null;
  let depth = 0;
  for (let j = at; j < text.length; j++) {
    if ('([{'.includes(text[j])) depth++;
    else if (')]}'.includes(text[j]) && --depth === 0) return text.slice(at + 1, j);
  }
  return null;
}
// (split on the commas between what it takes, not the ones inside a type: cb: (a, b) => void is one thing)
const eachParam = (params) => {
  const out = [''];
  let depth = 0;
  for (const c of params) {
    if ('([{<'.includes(c)) depth++;
    else if (')]}>'.includes(c)) depth = Math.max(0, depth - 1);
    if (c === ',' && !depth) out.push('');
    else out[out.length - 1] += c;
  }
  return out;
};

const takes = (params) => {
  if (params == null) return '';
  const names = eachParam(
    params
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(\/\/|#).*$/gm, '')
      .trim(),
  )
    // (a thing taken apart as it comes in, { children }: Props, is its own names)
    .flatMap((p) => {
      const apart = /^\s*(?:\.\.\.)?[{[]([^{}[\]]*)[}\]]/.exec(p);
      return apart ? apart[1].split(',') : [p];
    })
    .map((p) =>
      p
        .trim()
        .replace(/^(self|cls|this)$/, '')
        .replace(/[:=].*$/, '')
        .replace(/^[*&.\s]+|\s+.*$/, '')
        .replace(/[^\w$]/g, ''),
    )
    .filter(Boolean);
  if (!names.length)
    return /[\w$]/.test(params.replace(/\b(self|cls|this)\b/g, '')) ? '' : 'takes nothing';
  const shown = names.slice(0, 4).map((n) => `\`${n}\``);
  const list = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0];
  return `takes ${list}${names.length > 4 ? ' and more' : ''}`;
};

const WHAT = {
  class: (name) => `Makes **${name}**, a class: a blueprint for objects that keep their own data.`,
  type: (name) => `Describes the shape of **${name}**: which fields it has. It doesn't run.`,
  function: (name, params) => {
    const what = takes(params);
    return `Makes **${name}**, a function${what ? ` that ${what}` : ''}.`;
  },
};

/**
 * Notes for the lines of one file, read from the code alone.
 * @param {string} text the file @param {string} lang its language as the map names it ('JavaScript', 'Python'…)
 * @returns {Array<{ from: number, label: string, text: string }>}
 */
export function walkFile(text, lang) {
  const kind = kindOf(lang);
  const lines = String(text || '').split('\n');
  const notes = [];
  // what it brings in: one note on the first such line
  const imp = IMPORTS[kind] || [];
  const brought = [];
  let first = 0;
  for (let i = 0; i < Math.min(lines.length, 400); i++)
    for (const rx of imp) {
      const m = rx.exec(lines[i]);
      if (m) {
        if (!first) first = i + 1;
        if (!brought.includes(m[1])) brought.push(m[1]);
        break;
      }
    }
  if (brought.length) {
    const local = brought.filter((b) => /^[./]/.test(b));
    const outside = brought.filter((b) => !/^[./]/.test(b));
    const say = (xs) =>
      xs
        .slice(0, 5)
        .map((x) => `\`${x}\``)
        .join(', ') + (xs.length > 5 ? ` and ${xs.length - 5} more` : '');
    notes.push({
      from: first,
      label: 'Brings in',
      text: [
        local.length ? `From this project: ${say(local)}.` : '',
        outside.length ? `From outside: ${say(outside)}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
    });
  }
  // what it makes, top level first (a method inside a class only when there's room)
  const defs = [];
  for (const [rx, what] of DEFS[kind] || [])
    lines.forEach((l, i) => {
      const m = rx.exec(l);
      if (!m) return;
      const name = m[2];
      if (!name || /^(if|for|while|switch|return|catch|function)$/.test(name)) return;
      const got = m[3] ?? m[4] ?? m[5] ?? '';
      // (nothing read on its line, or brackets that go on past it: read them whole)
      const params =
        what === 'function' &&
        m[5] == null &&
        (!got.trim() || !/\)/.test(l.slice(l.indexOf('(') + 1)) || /[{[<(]/.test(got))
          ? paramsOver(lines, i, name)
          : got;
      const said = commentNear(lines, i, kind === 'python');
      defs.push({
        from: i + 1,
        depth: (m[1] || '').length,
        label: name,
        text: [WHAT[what](name, params), said ? `Its author says: “${said}”` : '']
          .filter(Boolean)
          .join(' '),
      });
    });
  defs.sort((a, b) => a.depth - b.depth || a.from - b.from);
  // the patterns Bento knows (JavaScript and Python only), each where it first appears
  const known =
    kind === 'python' || kind === 'javascript'
      ? spotConstructs(text, kind).map((c) => ({
          // (a pattern can start with the line break before it: the line it's on is the next one with something on it)
          from: nextFilled(lines, c.line),
          label: c.name,
          text: `${c.plain} ${c.like}`,
        }))
      : [];
  const room = MAX - notes.length;
  const picked = [
    ...defs.slice(0, Math.max(room - Math.min(known.length, 6), 0)),
    ...known.slice(0, 6),
  ];
  // one note per line: a function's note says more than a pattern on the same line
  const at = new Set(notes.map((n) => n.from));
  for (const n of picked)
    if (!at.has(n.from)) {
      at.add(n.from);
      notes.push({ from: n.from, label: n.label, text: n.text });
    }
  return notes
    .sort((a, b) => a.from - b.from)
    .slice(0, MAX)
    .map((n) => ({ ...n, text: n.text.replace(/\*\*|`/g, '') })); // (a note shows plain text)
}
