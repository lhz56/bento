// Choose one question from the short source excerpts already on the project map:
// the first lines of its most telling files (heads) and, on newer maps, a few
// candidate statements from its main code (spots). No file reads, model calls or
// execution. Keep the answer beside the exact line that earned it. Prefer what the
// main code does over how a file is wired, and the project's own code over the
// scripts that test, measure or build it. A map without a usable excerpt simply
// has no question.
import { behavior } from './projectBehavior.js';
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
// In semicolon-free JavaScript a following operator can change a return value.
// Model a single expression only at an actual boundary.
const closedAt = (source, text, next, last) =>
  !script(source) || /[;{}]\s*$/.test(text) || /^\s*}/.test(next || '') || last;

function excerpts(facts) {
  const files = new Map(facts.files.map((f) => [f.p, f]));
  /** @type {{ file: { p: string, lang: string }, source: any, rows: any[], spot?: boolean }[]} */
  const parts = [];
  for (const { p, head } of (facts.heads || []).slice(0, 14)) {
    const source = files.get(p);
    if (!source || typeof head !== 'string' || !head) continue;
    const lines = head.slice(0, 3200).split('\n').slice(0, 70);
    if (head.length >= 3200) lines.pop();
    const rows = lines.map((text, i) => ({
      text: text.replace(/\r$/, ''),
      now: i + 1,
      closed: closedAt(
        source,
        text,
        lines[i + 1],
        i + 1 === source.lines && i === lines.length - 1,
      ),
    }));
    // Use short-lived keys so the privacy pass cannot mark the map itself.
    parts.push({ file: { p, lang: source.lang }, source, rows });
  }
  // Each run of consecutive lines in a spot began in plain code in the whole file.
  // Read every run on its own, so nothing carries from one run into the next.
  for (const spot of (Array.isArray(facts.spots) ? facts.spots : []).slice(0, 6)) {
    const source = files.get(spot?.p);
    if (!source || !Array.isArray(spot.rows)) continue;
    let run = [];
    let last = 0;
    const flush = () => {
      if (run.length)
        parts.push({
          file: { p: source.p, lang: source.lang },
          source,
          spot: true,
          rows: run.map(([now, text], i) => ({
            text,
            now,
            closed: closedAt(source, text, run[i + 1]?.[1], false),
          })),
        });
      run = [];
    };
    for (const row of spot.rows.slice(0, 80)) {
      const [now, text] = Array.isArray(row) ? row : [];
      if (!Number.isSafeInteger(now) || now < 1 || typeof text !== 'string' || text.length > 200)
        break;
      if (now <= last) break;
      if (run.length && now !== last + 1) flush();
      last = now;
      run.push([now, text.replace(/\r$/, '')]);
    }
    flush();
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
      // Settled when the program is built, not when it runs.
      pattern: 'directive',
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
function prediction(file, rows, all) {
  const code = rows.filter(({ text, closed }) => closed && !/['"#]/.test(text));
  /** @type {any} */
  let best = behavior(file, rows, all);
  const q = questionFor(file, code, []);
  // On a tie, keep the existing question unless it only asks whether a check
  // passes and the behavior question also says what happens next.
  const bare = /does the new check pass\?$/.test(q?.quiz.ask || '');
  if (q && (!best || q.priority > best.priority || (q.priority === best.priority && !bare))) {
    const { row, quiz, play, priority } = q;
    const end = quiz.evidence ? quiz.evidence + 1 : row.now;
    const lines = code.filter((r) => r.now >= row.now && r.now <= end);
    if (lines.length === end - row.now + 1 && quiz.ask.length <= 130)
      best = {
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
  if (best) return best;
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

// Where a question may come from, from the project's start outward. The start
// the map ranks first, the package's declared main file and commands are roots.
// Everything they import is main code, even in a folder whose name sounds like
// tooling. A file that only a package script runs (a benchmark, a release step),
// a test, or tooling nothing in the main code imports is left out.
const HELD_OUT =
  /(?:^|\/)(?:fixtures?|__mocks__|__snapshots__|dist|vendor|node_modules|coverage|examples?|demos?|docs?|website|gen-[\w-]+)\//i;
const TOOL_DIR =
  /(?:^|\/)(?:bench(?:marks?)?|perf|profiling|extras?|scripts?|tools?|tooling|devscripts|sandbox|playgrounds?|e2e|integration|\.github|build)\//i;
const TOOL_NAME =
  /^(?:bench(?:mark)?s?|perf|tests?|specs?|build|release|publish|setup|conftest|noxfile|fabfile|gulpfile|gruntfile|jakefile|rollup|webpack|vite|vitest|jest|karma|babel|eslint|prettier|tsup|esbuild|play(?:ground)?)(?:[._-][\w.-]*)?\.\w+$/i;
function relevance(facts) {
  const files = facts.files;
  const at = new Map(files.map((f, i) => [f.p, i]));
  const sig = facts.sig || {};
  const scripts = Object.values(sig.scripts || {}).map(String);
  const named = (p) =>
    scripts.some((s) => s.split(/[\s;&|"'=]+/).some((w) => w.replace(/^\.\//, '') === p));
  const first = facts.entries?.[0];
  const roots = [
    typeof first === 'string' ? first : first?.p,
    ...(sig.mains || []),
    ...(sig.bins || []),
  ].filter((p) => typeof p === 'string' && at.has(p) && !testPath(p) && !HELD_OUT.test(p));
  // Steps from a root, following imports (only within the same top folder when
  // a test is given, so a build script's own helpers are found, not the library
  // they package).
  const top = (p) => (p.includes('/') ? p.split('/')[0] : '');
  const walk = (starts, near = false) => {
    const depth = new Map(starts.map((i) => [i, 0]));
    let edge = [...depth.keys()];
    for (let d = 1; edge.length && d < 40; d++) {
      const next = [];
      for (const i of edge)
        for (const j of Array.isArray(files[i]?.imp) ? files[i].imp : [])
          if (
            Number.isInteger(j) &&
            files[j] &&
            !depth.has(j) &&
            (!near || (top(files[j].p) !== '' && top(files[j].p) === top(files[i].p)))
          ) {
            depth.set(j, d);
            next.push(j);
          }
      edge = next;
    }
    return depth;
  };
  const main = walk(roots.map((p) => at.get(p)));
  const tooling = (f) =>
    !!f.runBy ||
    (f.entry && named(f.p)) ||
    f.layer === 'support' ||
    TOOL_DIR.test(f.p) ||
    TOOL_NAME.test(base(f.p));
  // What only tooling imports is tooling too, such as a helper the build uses
  // in its own folder. Tests import the code they test, so they don't count,
  // and neither does a root-level script reaching a root-level file.
  const tools = walk(
    files.flatMap((f, i) => (!main.has(i) && f.lang && tooling(f) ? [i] : [])),
    true,
  );
  return (source) => {
    if (testPath(source.p) || HELD_OUT.test(source.p)) return 0;
    const i = at.get(source.p);
    const d = main.get(i);
    if (d != null) return [3, 2.5, 2][d] ?? 1.5;
    return tools.has(i) ? 0 : 1;
  };
}

// A runtime outcome. A build-time directive or a definition or import is not one.
const acts = (q) => q.kind === 'predict' && q.pattern !== 'directive';

export function projectQuestion(facts) {
  if (!Array.isArray(facts?.files) || !Array.isArray(facts.heads)) return null;
  const tier = relevance(facts);
  let best = null;
  for (const { file, source, rows, spot } of excerpts(facts)) {
    const rank = tier(source);
    if (
      !rank ||
      !file.lang ||
      source.vendored ||
      !plain(file.p) ||
      !/^[\w@./+-]+$/.test(file.p) ||
      file.p.split('/').some((segment) => !segment || segment === '.' || segment === '..') ||
      base(file.p).length > 42 ||
      /\.(?:min|generated|d)\./.test(file.p)
    )
      continue;
    const safe = safeRows(file, rows);
    // Spots only hold candidate statements: their imports and definitions are
    // partial, so ask only what they predict.
    const q = spot
      ? prediction(file, safe, rows)
      : prediction(file, safe, rows) ||
        directive(file, safe) ||
        trace(file, safe) ||
        declaration(file, safe);
    if (!q) continue;
    // The main code first; within it, what the code does before how it's wired.
    const score = rank * 10 + q.priority + (acts(q) ? 15 : 0);
    if (best && score <= best.score) continue;
    const { row, ...rest } = q;
    const item = { ...rest, p: file.p, line: row.now };
    if (!exposes(item, file)) best = { item, score };
  }
  return best?.item || null;
}
