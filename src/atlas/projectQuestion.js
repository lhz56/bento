// Choose one question from the short source excerpts already on the project map.
// No file reads, model calls or execution. Keep the answer beside the exact line
// that earned it. A map without a usable excerpt simply has no question.
import { questionFor } from './changeQuestions.js';
import { testPath } from './reviewEvidence.js';
import { credential, exposes, guardChange, held } from './reviewPrivacy.js';
import { hiddenRows } from './reviewSource.js';

const script = (file) => ['JavaScript', 'TypeScript'].includes(file.lang);
const base = (path) => path.split('/').pop();
const plain = (s) =>
  s.length <= 110 && !/[^\t -~]|\w{35}|\d{7}|\/\/|\/\*|\*\/|`/.test(s) && !credential(s, true);

// Keep line numbers and spaces. The last line of a clipped head can look
// complete while leaving out an operator, a call or part of a longer name.
function excerpts(facts) {
  const files = new Map(facts.files.map((f) => [f.p, f]));
  const parts = [];
  for (const { p, head } of (facts.heads || []).slice(0, 14)) {
    const source = files.get(p);
    if (!source || typeof head !== 'string' || !head) continue;
    const lines = head.slice(0, 3200).split('\n').slice(0, 70);
    if (head.length >= 3200) lines.pop();
    const rows = lines.map((text, i) => ({
      text: text.replace(/\r$/, ''),
      now: i + 1,
      // In semicolon-free JavaScript a following operator can change a
      // return value. Model a single expression only at an actual boundary.
      closed:
        !script(source) ||
        /[;{}]\s*$/.test(text) ||
        /^\s*}/.test(lines[i + 1] || '') ||
        (i + 1 === source.lines && i === lines.length - 1),
    }));
    // Use short-lived keys so the privacy pass cannot mark the map itself.
    parts.push({ file: { p, lang: source.lang }, source, rows });
  }
  guardChange(
    parts.map((part) => part.file),
    parts.map(({ rows }) => [{ rows }]),
  );
  return parts;
}

// A tiny, closed arithmetic example. The two operands must be exactly the two
// parameters in order. Only these operations on the numbers 3 and 2 are modeled.
function arithmetic(file, row) {
  if (!script(file)) return null;
  const m =
    /^(?:export\s+)?const\s+([a-zA-Z_$][\w$]*)\s*=\s*\(\s*([a-zA-Z_$][\w$]*)\s*,\s*([a-zA-Z_$][\w$]*)\s*\)\s*=>\s*\2\s*([+*-])\s*\3\s*;?$/.exec(
      row.text.trim(),
    );
  if (!m || m[2] === m[3]) return null;
  const [, fn, a, b, op] = m;
  const answer = op === '+' ? 5 : op === '-' ? 1 : 6;
  return {
    kind: 'predict',
    ask: `What does ${fn}(3, 2) return?`,
    choices: op === '-' ? ['1', '5'] : ['5', '6'],
    correct: op === '*' ? 1 : 0,
    why: `With ${a} = 3 and ${b} = 2, you get 3 ${op} 2 = ${answer}.`,
    row,
    code: row.text.trim(),
    priority: 6,
  };
}

// Model one complete conditional include or definition, never the platform
// it will run on or the effect of the included file.
function directive(file, rows) {
  if (!['C', 'C++'].includes(file.lang)) return null;
  for (const [i, row] of rows.entries()) {
    const open = /^#\s*if(n?)def\s+(\w+)$/.exec(row.text.trim());
    const body = rows[i + 1],
      end = rows[i + 2];
    if (!open || end?.now !== row.now + 2 || !/^#\s*endif$/.test(end.text.trim())) continue;
    const action =
      /^#\s*(?:include\s+(<[\w./-]+>|"[\w./-]+")|define\s+(\w+)(?:\s+\d+[UL]*)?)$/.exec(
        body.text.trim(),
      );
    if (!action) continue;
    const name = open[2],
      negated = !!open[1];
    const verb = action[1] ? `include ${action[1]}` : `define ${action[2]}`;
    return {
      kind: 'predict',
      priority: 5,
      row,
      code: [row, body, end]
        .map((r) => r.text)
        .join('\n')
        .trim(),
      ask: `If ${name} is missing, does this block ${verb}?`,
      choices: ['Yes', 'No'],
      correct: negated ? 0 : 1,
      why: `#if${open[1]}def keeps the block only when ${name} is ${negated ? 'not ' : ''}defined.`,
    };
  }
  return null;
}

// These are ordinary lines, not a patch. Require the entire statement in
// view, including the body and closing brace of a multi-line guard.
function prediction(file, rows) {
  const code = rows.filter(({ text, closed }) => closed && !/['"#]/.test(text));
  const q = questionFor(file, code, []);
  if (q) {
    const { row, quiz, play, priority } = q;
    const end = quiz.evidence ? quiz.evidence + 1 : row.now;
    const lines = code.filter((r) => r.now >= row.now && r.now <= end);
    if (lines.length === end - row.now + 1 && quiz.ask.length <= 130)
      return {
        kind: 'predict',
        row,
        priority,
        play,
        ask: quiz.ask.replace('does the new check pass?', 'does this check pass?'),
        why: quiz.why,
        choices: quiz.choices,
        correct: quiz.correct,
        code: lines
          .map((r) => r.text)
          .join('\n')
          .trim(),
      };
  }
  for (const row of code) {
    const q = arithmetic(file, row);
    if (q) return q;
  }
  return null;
}

// Trace a named import. Both alternatives are modules used by this same file.
// Never guess which path a package alias resolves to, or invent a second one.
function binding(file, row) {
  // A nested Python import may be inside TYPE_CHECKING or an optional
  // dependency branch. Ask only about complete, top-level imports.
  if (/^\s/.test(row.text) || row.text.length > 76) return null;
  const s = row.text.trim();
  if (script(file)) {
    const es = /^import\s+(.+?)\s+from\s*(['"])([@\w./:-]+)\2;?$/.exec(s);
    const common =
      /^(?:const|let|var)\s+(.+?)\s*=\s*require\s*\(\s*(['"])([@\w./:-]+)\2\s*\);?$/.exec(s);
    const match = es || common;
    if (!match) return null;
    const names = match[1];
    const first = /^\{\s*([\w$]+)(?:\s*,\s*[\w$]+)*\s*,?\s*\}$/.exec(names);
    const name = first?.[1] || (/^[\w$]+$/.test(names) ? names : null);
    if (name) return { row, name, path: match[3], from: es ? 'from' : 'require' };
  }
  if (file.lang === 'Python') {
    const py = /^from\s+([.\w]+)\s+import\s+(\w+)(?:\s*,\s*\w+)*$/.exec(s);
    if (py && py[1] !== '__future__') return { row, name: py[2], path: py[1], from: 'from' };
  }
  if (file.lang === 'Rust') {
    const rust = /^(?:pub\s+)?use\s+(\w+(?:::\w+)*)::(\w+);$/.exec(s);
    if (rust) return { row, name: rust[2], path: rust[1], from: 'use' };
  }
  return null;
}

function trace(file, rows) {
  const items = rows
    .map((row) => binding(file, row))
    .filter(
      (item) =>
        item && item.path.length <= 44 && item.name.length <= 28 && !/^\.+$/.test(item.path),
    );
  let best = null;
  for (const { row, name, path, from } of items) {
    if (items.some((b) => b.name === name && b.path !== path)) continue;
    const other = items.find(
      (b) => b.path !== path && b.name !== name && !b.row.text.split(/[^\w$]+/).includes(name),
    );
    if (!other) continue;
    const local = path.startsWith('.') || path.startsWith('@/') || path.startsWith('crate::');
    // Favor a project import with a short, readable name over an internal alias.
    const priority =
      (local ? 4 : 3) + (/^[_$]/.test(name) ? 0 : 0.25) + (name.length <= 18 ? 0.25 : 0);
    if (best?.priority >= priority) continue;
    const choices = [path, other.path].sort();
    const code = row.text.trim();
    best = {
      kind: 'import',
      priority,
      row,
      code,
      other: { line: other.row.now, code: other.row.text.trim() },
      ask: `Where does ${name} come from?`,
      choices,
      correct: choices.indexOf(path),
      why:
        from === 'use'
          ? `Read the path up to the last :: to find the module that supplies ${name}.`
          : from === 'require'
            ? `Follow ${name} across the equals sign to the path inside require().`
            : `Find ${name} on the line, then read the path after “from”.`,
    };
  }
  return best;
}

// For one-file projects a signature can be more useful than an import.
// Distinguish the definition from a call using only the visible keyword.
function declaration(file, rows) {
  if (['C', 'C++'].includes(file.lang)) {
    for (const row of rows) {
      const code = row.text.trim();
      const fn = /^(?:static\s+)?(void|int)\s+([a-zA-Z_]\w*)\s*\([\w*,\s]*\)\s*[;{]$/.exec(code);
      if (!fn) continue;
      const [, type, name] = fn;
      return {
        kind: 'declaration',
        priority: 1,
        row,
        code,
        ask: `What type of value does ${name} return?`,
        choices: ['No value', 'An integer'],
        correct: type === 'void' ? 0 : 1,
        why: `The word before the function name is its return type. ${type} means ${type === 'void' ? 'no value' : 'an integer'}.`,
      };
    }
    return null;
  }
  const keyword = script(file) ? 'function' : { Python: 'def', Go: 'func', Rust: 'fn' }[file.lang];
  if (!keyword) return null;
  for (const row of rows) {
    const code = row.text.trim();
    if (/['"#;=]/.test(code) || (keyword === 'def' && !code.endsWith(':'))) continue;
    const match =
      /^(?:(?:export|default|pub|async)\s+)*(function|def|fn|func)\s+(?:\([^()]+\)\s*)?([a-zA-Z_$][\w$]*)\s*\([^()]*\)[^{}]*[{:]\s*$/.exec(
        code,
      );
    if (!match || match[1] !== keyword) continue;
    const name = match[2];
    return {
      kind: 'declaration',
      priority: name === 'main' ? 0.5 : 1,
      row,
      code,
      ask: `What does this line do with ${name}?`,
      choices: ['Calls it', 'Defines it'],
      correct: 1,
      why: `The ${keyword} keyword starts the definition of ${name}. A call would use the name without that keyword.`,
    };
  }
  return null;
}

// Acorn and the Python reader track comments and strings. In other languages
// skip whole block comments and stop at unsupported multi-line constructs.
function safeRows(file, rows) {
  const hidden = hiddenRows(file, { rows });
  let block = false,
    uncertain = false;
  return rows.filter((row) => {
    const t = row.text.trim();
    if (!script(file) && file.lang !== 'Python') {
      if (block) {
        if (t.endsWith('*/')) block = false;
        return false;
      }
      if (t.startsWith('/*')) {
        block = !t.endsWith('*/');
        return false;
      }
      if (t.startsWith('//')) return false;
      if (/\/\*|`|"""|'''|\\$/.test(t)) uncertain = true;
    }
    return !uncertain && !!t && !held(row) && !hidden.has(row) && plain(row.text);
  });
}

export function projectQuestion(facts) {
  if (!Array.isArray(facts?.files) || !Array.isArray(facts.heads)) return null;
  let best = null;
  for (const { file, source, rows } of excerpts(facts)) {
    if (
      !file.lang ||
      source.layer === 'support' ||
      source.vendored ||
      testPath(file.p) ||
      !plain(file.p) ||
      !/^[\w@./+-]+$/.test(file.p) ||
      file.p.split('/').some((segment) => !segment || segment === '.' || segment === '..') ||
      base(file.p).length > 42 ||
      /(?:^|\/)(?:fixtures?|__mocks__|dist|vendor|node_modules|bench(?:marks?)?|coverage|extra|examples?|scripts?|tests?|demos?|gen-[\w-]+)\//i.test(
        file.p,
      ) ||
      /\.(?:min|generated|d)\./.test(file.p)
    )
      continue;
    const safe = safeRows(file, rows);
    const q =
      prediction(file, safe) ||
      directive(file, safe) ||
      trace(file, safe) ||
      declaration(file, safe);
    if (q && (!best || q.priority > best.priority)) {
      const { row, ...rest } = q;
      const item = { ...rest, p: file.p, line: row.now };
      if (!exposes(item, file)) best = item;
    }
  }
  return best;
}
