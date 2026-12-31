// The named pieces of a file (functions, classes, constants) and where each starts and ends, in most languages, by
// reading its shape: no compiler, nothing is run. Good enough to say "this function changed", and it says nothing
// about a file it can't read.

const EXT = {
  js: 'js',
  jsx: 'js',
  mjs: 'js',
  cjs: 'js',
  ts: 'js',
  tsx: 'js',
  mts: 'js',
  cts: 'js',
  vue: 'js',
  svelte: 'js',
  astro: 'js',
  py: 'py',
  rb: 'rb',
  ex: 'rb',
  exs: 'rb',
  go: 'go',
  rs: 'rs',
  java: 'java',
  kt: 'java',
  cs: 'java',
  swift: 'java',
  dart: 'java',
  scala: 'java',
  php: 'java',
  c: 'c',
  h: 'c',
  cc: 'c',
  cpp: 'c',
  cxx: 'c',
  hpp: 'c',
  m: 'c',
  zig: 'rs',
};
export const family = (p) => EXT[(/\.([a-z]+)$/i.exec(p)?.[1] || '').toLowerCase()] || null;

/** the text with comments (and, unless kept, what strings say) blanked out, every line and column where it was */
export function mask(text, fam, keepStrings = false) {
  const out = text.split('');
  const hash = fam === 'py' || fam === 'rb';
  const blank = (a, b) => {
    for (let i = a; i < b && i < out.length; i++) if (out[i] !== '\n') out[i] = ' ';
  };
  const n = text.length;
  let i = 0;
  // where a `${` of a template opened, to come back to the template after its `}`
  const back = [];
  let depth = 0;
  const template = (from) => {
    let j = from;
    while (j < n) {
      if (text[j] === '\\') j += 2;
      else if (text[j] === '`') return { end: j + 1, open: false };
      else if (text[j] === '$' && text[j + 1] === '{') return { end: j + 2, open: true };
      else j++;
    }
    return { end: n, open: false };
  };
  let last = ''; // the last thing that wasn't a space, to tell a pattern (/x/) from a division
  while (i < n) {
    const c = text[i];
    const two = text.substr(i, 2);
    if (hash ? c === '#' : two === '//') {
      let j = text.indexOf('\n', i);
      if (j < 0) j = n;
      blank(i, j);
      i = j;
    } else if (!hash && two === '/*') {
      let j = text.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      blank(i, j);
      i = j;
    } else if (hash && (text.substr(i, 3) === '"""' || text.substr(i, 3) === "'''")) {
      let j = text.indexOf(text.substr(i, 3), i + 3);
      j = j < 0 ? n : j + 3;
      // (one that stands by itself is a note about the code, as a comment is)
      if (!keepStrings || /(?:^|\n)[ \t]*[rRbBfFuU]?$/.test(text.slice(Math.max(0, i - 80), i)))
        blank(i, j);
      i = j;
      last = '"';
    } else if (c === '`' && fam !== 'py' && fam !== 'c' && fam !== 'rs') {
      const t = template(i + 1);
      if (!keepStrings) blank(i + 1, t.open ? t.end - 2 : t.end - 1);
      if (t.open) {
        blank(t.end - 2, t.end);
        back.push(depth);
      }
      i = t.end;
      last = '`';
    } else if (
      fam === 'rs' &&
      c === "'" &&
      /^'(?:\\(?:u\{[^}'\n]*\}|x..|.)|[^\\'\n])'/u.test(text.substr(i, 14))
    ) {
      // (one letter, `'"'` or `'{'`: it opens nothing. A lifetime, `'a`, never closes)
      const j = text.indexOf("'", i + (text[i + 1] === '\\' ? 3 : 2));
      if (!keepStrings) blank(i + 1, j);
      i = j + 1;
      last = '"';
    } else if (c === '"' || (c === "'" && fam !== 'rs')) {
      let j = i + 1;
      while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      // (an apostrophe in words on a page, "Don't", never closes on its line: it's no string)
      if (text[j] === c) {
        if (!keepStrings) blank(i + 1, j);
        i = j + 1;
      } else i++;
      last = '"';
    } else if (
      fam === 'js' &&
      c === '/' &&
      (/^[=(,:!&|?{};[+\-*%<>~^]?$/.test(last) ||
        /\b(?:return|typeof|case|in|of|do|else|void|await|yield)\s*$/.test(
          text.slice(Math.max(0, i - 12), i),
        )) &&
      text[i + 1] !== '>'
    ) {
      let j = i + 1;
      let set = false;
      while (j < n && text[j] !== '\n' && (set || text[j] !== '/')) {
        if (text[j] === '\\') j++;
        else if (text[j] === '[') set = true;
        else if (text[j] === ']') set = false;
        j++;
      }
      if (text[j] === '/') {
        // (what a pattern matches is as much part of the code as what a string says)
        if (!keepStrings) blank(i + 1, j);
        i = j + 1;
      } else i++;
      last = '/';
    } else {
      if (c === '{') depth++;
      if (c === '}') {
        if (back.length && back[back.length - 1] === depth) {
          back.pop();
          const t = template(i + 1);
          blank(i, i + 1);
          if (!keepStrings) blank(i + 1, t.open ? t.end - 2 : t.end - 1);
          if (t.open) {
            blank(t.end - 2, t.end);
            back.push(depth);
          }
          i = t.end;
          last = '`';
          continue;
        }
        depth--;
      }
      if (!/\s/.test(c)) last = c;
      i++;
    }
  }
  return out.join('');
}

const NOT =
  /^(if|for|while|switch|catch|return|function|else|do|try|with|new|await|typeof|throw|case|super|match|loop|sizeof|using|lock|when|guard|defer|elif|except|and|or|not|in|is|as|assert|del|yield|lambda|import|from|print)$/;
const RULES = {
  js: [
    [/^(\s*)(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/, 'function'],
    [/^(\s*)(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/, 'class'],
    [/^(\s*)(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+([\w$]+)/, 'type'],
    [
      /^(\s*)(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*(?=.*(?:=>|\bfunction\b))/,
      'function',
    ],
    [/^(\s*)(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=/, 'value'],
    [
      /^()(?:[\w$]+\.)+([\w$]+)\s*=\s*(?:[\w$.]+\s*=\s*)*(?=(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[\w$]+\s*=>|\([^)]*$))/,
      'function',
    ],
    [/^()(?:module\.)?(exports)\s*=\s*\{\s*$/, 'value'],
    [
      /^(\s+)(?:(?:public|private|protected|static|async|readonly|override|get|set)\s+)*(?:\*\s*)?(#?[\w$]+)\s*(?:<[^>(]*>)?\([^;]*$/,
      'method',
      /\{\s*$|\)\s*(?::[^{;]+)?\{/,
    ],
  ],
  py: [
    [/^(\s*)(?:async\s+)?def\s+(\w+)/, 'function'],
    [/^(\s*)class\s+(\w+)/, 'class'],
    [/^()([A-Za-z_]\w*)\s*(?::[^=]+)?=(?!=)/, 'value'],
  ],
  rb: [
    [/^(\s*)(?:def|defp|defmacro)\s+(?:self\.)?([\w?!]+)/, 'function'],
    [/^(\s*)(?:class|module|defmodule)\s+([\w.:]+)/, 'class'],
  ],
  go: [
    [/^()func\s+(?:\([^)]*\)\s*)?(\w+)/, 'function'],
    [/^()type\s+(\w+)/, 'type'],
    [/^()(?:var|const)\s+(\w+)/, 'value'],
  ],
  rs: [
    [
      /^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|const\s+|unsafe\s+|inline\s+|export\s+)*fn\s+(\w+)/,
      'function',
    ],
    [/^(\s*)(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|type|mod)\s+(\w+)/, 'type'],
    [/^(\s*)impl(?:<[^>]*>)?\s+(?:[\w:<>, ]+\s+for\s+)?(\w+)/, 'class'],
    [/^()(?:pub(?:\([^)]*\))?\s+)?(?:const|static|var)\s+(\w+)/, 'value'],
  ],
  java: [
    [
      /^(\s*)(?:[\w@()]+\s+)*(?:class|interface|enum|struct|object|extension|protocol|trait|record|mixin)\s+(\w+)/,
      'class',
    ],
    [
      /^(\s*)(?:[\w@]+\s+)*(?:fun|func|function|def)\s+(?:<[^>]*>\s*)?(?:[\w<>?.]+\.)?(\w+)/,
      'function',
    ],
    [
      /^(\s*)(?:(?:public|private|protected|internal|static|final|abstract|override|async|virtual|sealed|synchronized|suspend|external)\s+)+[\w<>[\],.? ]+\s+(\w+)\s*\(/,
      'function',
    ],
    [
      /^(\s*)(?:(?:public|private|protected|internal|static|final|const|readonly)\s+)+(?:[\w<>[\],.?]+\s+)?(\w+)\s*(?::[^=]+)?=/,
      'value',
    ],
    [
      /^()(?:[A-Z][\w<>?]*|void|int|double|bool|String|Future<[^>]*>)\s+(\w+)\s*\([^;]*$/,
      'function',
    ],
  ],
  c: [
    [
      /^()(?!return|else|typedef|#)(?:[\w*&:<>,]+\s+)+[*&]*((?:\w+::)?~?\w+)\s*\([^;]*$/,
      'function',
    ],
    [/^(\s*)(?:typedef\s+)?(?:struct|enum|union|class|namespace)\s+(\w+)[^;]*$/, 'class'],
    [/^()#define\s+(\w+)/, 'value'],
  ],
};

/**
 * @param {string} text @param {string} p
 * @returns {{ id: string, name: string, kind: string, start: number, end: number, sig: string, in: string }[]}
 *   lines count from 1; `in` is the class it sits in
 */
export function symbols(text, p) {
  const fam = family(p);
  if (!fam || text.length > 1_500_000) return [];
  const m = mask(text, fam).split('\n');
  const raw = text.split('\n');
  const found = [];
  const indentOf = (s) => /^\s*/.exec(s)[0].replace(/\t/g, '    ').length;
  const end = (at) => {
    const base = indentOf(m[at]);
    if (fam === 'py' || fam === 'rb') {
      let depth = 0;
      let last = at;
      for (let i = at; i < m.length; i++) {
        if (
          i > at &&
          depth <= 0 &&
          m[i].trim() &&
          indentOf(m[i]) <= base &&
          !/^\s*[)\]}]/.test(m[i])
        ) {
          if (fam === 'rb' && /^\s*end\b/.test(m[i])) last = i;
          break;
        }
        for (const c of m[i])
          if ('([{'.includes(c)) depth++;
          else if (')]}'.includes(c)) depth--;
        if (m[i].trim()) last = i;
      }
      return last;
    }
    let depth = 0;
    let opened = false;
    for (let i = at; i < m.length; i++) {
      // (kinds listed one to a line, `class Box<` … `> extends Base {`: it goes on where that list closes)
      if (depth === 0 && !opened && /[\w$]<\s*$/.test(m[i])) {
        let j = i + 1;
        while (j < m.length && j - i < 60 && (!m[j].trim() || indentOf(m[j]) > base)) j++;
        if (/^\s*>/.test(m[j] || '')) i = j;
      }
      for (const c of m[i]) {
        if ('([{'.includes(c)) {
          depth++;
          opened = true;
        } else if (')]}'.includes(c)) depth--;
      }
      if (depth < 0) return Math.max(at, i - 1);
      if (depth > 0) continue;
      if (/;\s*$/.test(m[i]) || (opened && /\}\s*[;,]?\s*$/.test(m[i]))) return i;
      let j = i + 1;
      while (j < m.length && !m[j].trim()) j++;
      if (j >= m.length) return i;
      // a line that carries the statement on: { on its own line, .then(…), ? … : …, a longer indent
      if (/^\s*(?:[{.?:&|+*)\]]|=>|=|where\b|extends\b|implements\b|throws\b)/.test(m[j])) continue;
      if (/(?:=>|[=(,&|+?:])\s*$/.test(m[i]) && indentOf(m[j]) > base) continue;
      return i;
    }
    return m.length - 1;
  };
  /** `name(` with what it takes on lines of its own, and then `) {`: written out, not only called or declared */
  const opensLater = (i) => {
    if (!/\(\s*$/.test(m[i])) return false;
    let j = i + 1;
    while (j < m.length && j - i < 60 && (!m[j].trim() || indentOf(m[j]) > indentOf(m[i]))) j++;
    return /^\s*\)\s*(?::.*)?\{\s*$/.test(m[j] || '');
  };
  const inClass = (i) => {
    for (let k = found.length - 1; k >= 0; k--) {
      const s = found[k];
      if (s.end - 1 >= i && s.start - 1 < i) return s;
    }
    return null;
  };
  for (let i = 0; i < m.length; i++) {
    const line = m[i];
    if (!line.trim()) continue;
    for (const [rx, kind, also] of RULES[fam]) {
      const hit = rx.exec(line);
      if (!hit || NOT.test(hit[2])) continue;
      if (also && !also.test(line) && !opensLater(i)) continue;
      const home = inClass(i);
      // a small thing inside a function is part of that function; a method belongs to its class
      // (an object that holds functions is a home for them, as a class is)
      const holds = home?.kind === 'value' && home.end - home.start > 6 && fam === 'js';
      if (home && home.kind !== 'class' && !(holds && kind === 'method')) {
        if (kind !== 'function' || home.end - home.start < 120) break;
      }
      if (kind === 'method' && home?.kind !== 'class' && !holds) break;
      if (kind === 'value' && (home || (hit[1].length && fam === 'js'))) break;
      const stop = end(i);
      // (a line or two inside a callback isn't a thing with a name of its own)
      if (!home && hit[1].length && fam === 'js' && stop - i < 4) break;
      // (some take sixty things, one to a line: cut short, it would seem to take none)
      const sig =
        kind === 'function' || kind === 'method'
          ? m
              .slice(i, Math.min(stop + 1, i + 240))
              .join(' ')
              .replace(/\s+/g, ' ')
          : '';
      const name = hit[2];
      found.push({
        id: home ? `${home.name}.${name}` : name,
        name,
        kind: kind === 'method' ? 'function' : kind,
        start: i + 1,
        end: stop + 1,
        sig: sig && params(sig, name),
        in:
          home?.kind === 'class' || (kind === 'method' && holds)
            ? home.name
            : fam === 'go' && /^\s*func\s*\(/.test(line)
              ? 'method'
              : '',
      });
      break;
    }
  }
  // two of one name (overloads, get and set): told apart by their order
  const seen = new Map();
  for (const s of found) {
    const n = (seen.get(s.id) || 0) + 1;
    seen.set(s.id, n);
    if (n > 1) s.id += `#${n}`;
  }
  void raw;
  return found;
}

/** what a function takes, as written, from the start of its first line */
function params(sig, name) {
  const at = sig.indexOf(name);
  let i = sig.indexOf('(', at);
  const arrow = /=\s*(?:async\s+)?([\w$]+)\s*=>/.exec(sig.slice(at));
  if (arrow && (i < 0 || at + arrow.index < i)) return arrow[1];
  // (made by calling something, `const x = memo((a) => …)`: what's in those brackets is what that takes, not x)
  if (
    /^[\w$]+\s*(?::[^=]+)?=\s*(?!(?:async|function)\b)(?:await\s+)?[\w$.]+\s*(?:<[^(]*>)?\(/.test(
      sig.slice(at),
    )
  )
    return '';
  if (i < 0) return '';
  // Go: func (s *Server) Name(…) already starts past the receiver, since we look after the name
  let depth = 0;
  const from = i + 1;
  for (; i < sig.length; i++) {
    if ('([{<'.includes(sig[i]) && !(sig[i] === '<' && sig[i + 1] === '=')) depth++;
    else if (')]}>'.includes(sig[i]) && !/[=-]/.test(sig[i] === '>' ? sig[i - 1] : '')) depth--;
    if (!depth) return sig.slice(from, i).trim();
  }
  return '';
}

/** the names of what a function takes: "a: string, { b, c } = {}" → ["a", "{ b, c }"]. In some languages the kind comes first
 * ("String name"): the file says which. @param {string} sig @param {string} [p] */
export function paramNames(sig, p = '') {
  const kindFirst = /\.(?:java|cs|php|dart|c|cc|cpp|cxx|h|hpp|m|mm|groovy)$/i.test(p);
  const out = [];
  let depth = 0;
  let cur = '';
  let before = '';
  for (const c of `${sig},`) {
    if ('([{<'.includes(c)) depth++;
    // (the > of => and -> closes nothing)
    if (')]}>'.includes(c) && !(c === '>' && /[=-]/.test(before))) depth--;
    before = c;
    if (c === ',' && depth === 0) {
      const t = cur
        .replace(/=(?!>).*$/s, '')
        .replace(/^\s*(?:\.\.\.|this\b.*|mut\s+)/, '')
        .replace(
          /^\s*(?:@[\w.]+(?:\([^)]*\))?\s+)*(?:(?:public|private|protected|internal|readonly|override)\s+(?=[\w$[{]))+/,
          '',
        )
        .replace(
          /\.(?:kts?|scala|swift)$/.test(p) ? /^\s*(?:(?:vararg|val|var|_)\s+(?=\w))+/ : /^$/,
          '',
        )
        .trim();
      const name =
        t.startsWith('{') || t.startsWith('[')
          ? t.replace(/:\s*[\w<>[\]| ]+$/, '')
          : kindFirst
            ? /([\w$]+)\s*(?:\[[^\]]*\]\s*)*$/.exec(t)?.[1]
            : /[\w$]+/.exec(t)?.[0];
      if (name && !/^(self|cls)$/.test(name)) out.push(name);
      cur = '';
    } else cur += c;
  }
  return out;
}
