// Questions about what a project's own code does with one small, labelled sample:
// a counter checked against a limit before it goes up (and, when the same block
// takes the next item off a queue, whether a waiting job starts), two values
// compared before a return, throw, call or assignment, and a type check that
// rejects a value. Each reads one complete if statement as text, models only that
// comparison and the visible statements it runs, and adds a second sample where
// exactly one value changes and the outcome flips. Nothing is evaluated, imported
// or run, and no claim goes past the lines on screen.
import { parse } from 'acorn';
import { credential } from './reviewPrivacy.js';

const SYNTAX = {
  JavaScript: 'js',
  TypeScript: 'js',
  C: 'c',
  'C++': 'c',
  Go: 'go',
  Python: 'py',
};

// A plain or dotted name such as activeCount, this.size or self.max_depth. Never a
// call, an index, a literal, a module constant or a name that holds a credential.
const NAME = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*){0,3}$/;
const RESERVED =
  /^(?:true|false|null|undefined|None|True|False|nil|NaN|Infinity|this|self|new|typeof|not|and|or|in|is|return)$/;
const MODULE = /^(?:Math|math|Number|sys|os|time|Integer|Long|Double|Float|Short|Byte|std|limits)$/;
function nameOk(s) {
  if (!s || s.length > 40 || !NAME.test(s) || credential(s, true)) return false;
  const parts = s.split('.');
  if (parts.some((p) => RESERVED.test(p) && !/^(?:this|self)$/.test(p))) return false;
  if (/^(?:this|self)$/.test(s) || MODULE.test(parts[0])) return false;
  // A constant has one real value, and __NAME__ is usually set when the code is
  // built. A sample would contradict either.
  return !parts.some((p) => {
    const core = p.replace(/^_+|_+$/g, '');
    return /^[A-Z][A-Z0-9_]+$/.test(core) && /[A-Z]{2}/.test(core);
  });
}
// Two names where one is part of the other (queue and queue.size) can't take
// independent sample values.
const related = (a, b) => a === b || a.startsWith(b + '.') || b.startsWith(a + '.');
// Counts and sizes can't go below zero. Keep the samples there too.
const COUNT = /(?:^|\.)(?:length|size|count|len)$|(?:Count|Length|Size|Len)$/;
// Order-comparing two names only makes a sample of numbers when one of them reads
// as a number: a count, a size, a limit, an index or a time.
const NUMERIC =
  /(?:^|[._])(?:length|size|count|len|n|i|j|k|num|number|total|max|min|limit|depth|level|index|idx|offset|pos|width|height|tries|retries|attempts|timeout|delay|interval|threshold|capacity|concurrency|lines|rows|cols|columns|bytes|port|score|percent|ratio|rate|speed|amount|quantity|duration|age|version|major|minor|budget|remaining|used|active|running|pending|queued|available|start|end)$|(?:Count|Length|Size|Len|Max|Min|Limit|Total|Depth|Level|Index|Offset|Width|Height|Timeout|Delay|Interval|Threshold|Capacity|Concurrency|Lines|Rows|Bytes|Score|Rate|Budget|Remaining|Used|Active|Running|Pending|Available)$|^(?:max|min)[A-Z_]/;
// A whole number written in decimal. 010 is eight in C, Go and old JavaScript,
// and an error in Python, so a leading zero is never read as ten.
const INT = /^-?(?:0|[1-9]\d{0,5})$/;
const VALUE =
  /^(?:-?(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?|true|false|null|undefined|None|True|False|nil)$/;

const OPS = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
};
const FLIP = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' };
const SHOW_OP = { '<': '<', '<=': '≤', '>': '>', '>=': '≥' };

// "x OP y" with names or one small integer on the right.
function comparison(text) {
  const m = /^([\w$.]+)\s*(<=|>=|<|>)\s*([\w$.]+|-?\d{1,6})$/.exec(text.trim());
  if (!m) return null;
  const [, left, op, right] = m;
  const literal = /^-?\d+$/.test(right);
  if (literal && !INT.test(right)) return null;
  if (!nameOk(left) || (!literal && (!nameOk(right) || related(left, right)))) return null;
  return { left, op, right, literal: literal ? Number(right) : null };
}

// A second check joined by && (or "and"): a flag, its negation or a comparison with
// a number. Choose a sample that makes it true, so only the first check decides.
// A count or size used as a flag is a number, never true or false.
function extra(text, py) {
  const t = text.trim();
  const not = py ? /^not\s+([\w.]+)$/.exec(t) : /^!\s*([\w$.]+)$/.exec(t);
  if (not && nameOk(not[1]))
    return COUNT.test(not[1])
      ? { name: not[1], value: '0', count: 0, text: t, say: `${not[1]} is 0` }
      : {
          name: not[1],
          value: py ? 'False' : 'false',
          text: t,
          say: `${not[1]} is ${py ? 'False' : 'false'}`,
        };
  if (nameOk(t))
    return COUNT.test(t)
      ? { name: t, value: '1', count: 1, text: t, say: `${t} is 1` }
      : { name: t, value: py ? 'True' : 'true', text: t, say: `${t} is ${py ? 'True' : 'true'}` };
  const c = comparison(t);
  if (!c || c.literal == null) return null;
  const n = c.literal;
  const value = { '>': n + 1, '>=': n, '<': n - 1, '<=': n }[c.op];
  if (COUNT.test(c.left) && value < 0) return null;
  return {
    name: c.left,
    value: String(value),
    count: COUNT.test(c.left) ? value : null,
    text: t,
    say: `${value} ${c.op} ${n} is true`,
  };
}

// Where a call's parentheses close, skipping quoted text. -1 if they never do, or
// if a template could hide anything.
function closing(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (ch === '`') return -1;
    if (ch === '"' || ch === "'") {
      for (i++; i < s.length && s[i] !== ch; i++) if (s[i] === '\\') i++;
      if (i >= s.length) return -1;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return -1;
}
// The text is exactly one call whose parentheses close at its end: f(a), not
// f(a) || g(b) or new Error() && new TypeError().
function oneCall(s, open) {
  return open >= 0 && s[open] === '(' && closing(s, open) === s.length - 1;
}

// The if line in each syntax, as the condition and whatever follows on that line.
function ifLine(syntax, text) {
  const t = text.trim();
  if (syntax === 'py') {
    const m = /^if\s+(.+?):\s*(.*)$/.exec(t);
    return m && { cond: m[1], rest: m[2] };
  }
  if (syntax === 'go') {
    const m = /^if\s+([^{};]+?)\s*\{$/.exec(t);
    return m && { cond: m[1], rest: '' };
  }
  // Find the parenthesis that closes the condition.
  if (!t.startsWith('if')) return null;
  const start = t.indexOf('(');
  if (start < 0 || t.slice(2, start).trim()) return null;
  const end = closing(t, start);
  if (end < 0) return null;
  const rest = t.slice(end + 1).trim();
  if (rest !== '{' && /[{}]/.test(rest)) return null;
  return { cond: t.slice(start + 1, end), rest: rest === '{' ? '' : rest };
}

const strip = (s, syntax) => (syntax === 'js' || syntax === 'c' ? s.replace(/;$/, '') : s).trim();
const literalValue = (s) => VALUE.test(s);

// Whether the arguments of a call close where the call does, with no text.
function balanced(args) {
  let depth = 0;
  for (const ch of args) {
    if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) return false;
  }
  return depth === 0 && !/["'`]/.test(args);
}
// A Python line the next line continues: a backslash, an open bracket or a comma.
function continued(t) {
  if (/[\\,]$/.test(t)) return true;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '"' || ch === "'") {
      for (i++; i < t.length && t[i] !== ch; i++) if (t[i] === '\\') i++;
      if (i >= t.length) return true;
    } else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
  }
  return depth !== 0;
}

// Words that take something off a queue, and calls that run what was taken.
const TAKE = /^(?:dequeue|shift|pop|popleft|poll|take)$/;
const RUN = /^(?:run|start|begin|execute|exec|call|invoke|resume|fire|trigger)$/;

// One simple statement and its visible effect. Anything else is left alone.
function effect(raw, syntax) {
  const s = strip(raw, syntax);
  const code = s.length > 44 ? s.replace(/\(.*\)$/, '(…)') : s;
  if (s === 'return') return { kind: 'stop', code };
  let m = /^return\s+(.+)$/.exec(s);
  if (m) {
    const v = m[1].trim();
    if (literalValue(v) || nameOk(v)) return { kind: 'return', value: v, code };
    // Go reports a failure by returning an error value made on the spot.
    m = /^(?:nil,\s*)?(?:errors\.New|fmt\.Errorf)\(/.exec(v);
    if (syntax === 'go' && m && oneCall(v, m[0].length - 1)) return { kind: 'error', code };
    // Go often returns two values, such as nil, err.
    if (
      syntax === 'go' &&
      /^[\w.]+(?:\s*,\s*[\w.]+){1,2}$/.test(v) &&
      v.split(/\s*,\s*/).every((x) => literalValue(x) || nameOk(x))
    )
      return { kind: 'return', value: v.replace(/\s*,\s*/g, ', '), code };
    return null;
  }
  if (syntax === 'js') {
    m = /^throw\s+new\s+([A-Z]\w{0,30})\(/.exec(s);
    if (m && oneCall(s, m[0].length - 1)) return { kind: 'throw', error: m[1], code };
    if (m) return null;
  }
  if (syntax === 'py') {
    m = /^raise\s+([A-Z]\w{0,30})(\()?/.exec(s);
    if (m && (m[2] ? oneCall(s, m[0].length - 1) : m[0].length === s.length))
      return { kind: 'raise', error: m[1], code };
    if (m) return null;
  }
  m =
    syntax === 'py'
      ? /^([\w.]+)\s*\+=\s*1$/.exec(s)
      : /^(?:([\w$.]+)\s*(?:\+\+|\+=\s*1)|\+\+\s*([\w$.]+))$/.exec(s);
  if (m) {
    const name = m[1] || m[2];
    return nameOk(name) ? { kind: 'add', name, code } : null;
  }
  m = /^([\w$.]+)\s*=\s*([\w$.]+|-?\d{1,9})$/.exec(s);
  if (m) {
    if (/^-?\d+$/.test(m[2]) && !INT.test(m[2])) return null;
    return nameOk(m[1]) && (literalValue(m[2]) || nameOk(m[2]))
      ? { kind: 'set', name: m[1], to: m[2], code }
      : null;
  }
  // A call statement: a name, then property reads and empty calls. Only its name is used.
  m = /^(?:await\s+)?([\w$]+(?:\.[\w$]+|\(\))*)\((.*)\)$/.exec(s);
  if (!m || m[1].length > 40 || !balanced(m[2])) return null;
  const callee = m[1];
  // In C an all-capitals name is usually a macro, which need not be a call.
  if (syntax === 'c' && /^[A-Z][A-Z0-9_]+$/.test(callee)) return null;
  if (
    credential(callee.replace(/\(\)/g, ''), true) ||
    /^(?:if|for|while|switch|print|super)$/.test(callee)
  )
    return null;
  // queue.dequeue().run() or pending.shift()(): take the next item, then run it.
  const took = /^([\w$.]+)\.([\w$]+)\(\)(?:\.([\w$]+)\(\)|(\(\)))?$/.exec(callee + '()');
  const take =
    took && TAKE.test(took[2]) && !m[2]
      ? {
          from: took[1],
          runs: !!took[4] || (!!took[3] && RUN.test(took[3])),
          then: took[3] || null,
        }
      : null;
  return { kind: 'call', name: `${callee}()`, take, code };
}

// The line that follows a statement decides whether it stands alone: else, elif
// and the like continue it. Skip blank and comment lines; nothing in view is
// never taken as nothing there.
function nextCode(syntax, all, last) {
  const at = all.indexOf(last);
  if (at < 0) return null;
  for (let j = at + 1; j < all.length; j++) {
    if (all[j].now !== all[j - 1].now + 1) return null;
    const t = all[j].text.trim();
    if (!t) continue;
    if (syntax === 'py' ? t.startsWith('#') : t.startsWith('//')) continue;
    if (syntax !== 'py' && /^\/\*.*\*\/$/.test(t) && !t.slice(2, -2).includes('*/')) continue;
    return all[j];
  }
  return null;
}
const continues = (syntax, t) =>
  syntax === 'py'
    ? /^(?:elif|else|except|finally)\b/.test(t)
    : /^(?:\}\s*)?else\b/.test(t) || (syntax === 'c' && t.startsWith('#'));

// The if statement in full: the condition, every statement it runs, its end and
// the line after it. Every line must be a safe row in view.
function block(syntax, rows, all, i) {
  const row = rows[i];
  const head = ifLine(syntax, row.text);
  if (!head) return null;
  const indent = row.text.length - row.text.trimStart().length;
  const finish = (body, used) => {
    const after = nextCode(syntax, all, used[used.length - 1]);
    if (!after || continues(syntax, after.text.trim())) return null;
    if (syntax === 'py' && after.text.length - after.text.trimStart().length > indent) return null;
    return { head, body, rows: used };
  };
  if (head.rest) {
    // One line, such as if (x >= y) return x;
    if (syntax === 'go') return null;
    if (syntax === 'js' && !row.closed) return null;
    if (syntax === 'c' && !/;$/.test(head.rest)) return null;
    if (syntax === 'py' && continued(head.rest)) return null;
    return finish([head.rest], [row]);
  }
  const body = [];
  const used = [row];
  let inner = -1;
  for (let j = i + 1; j < rows.length && j <= i + 4; j++) {
    const r = rows[j];
    // Python: a gap (a blank or set-aside line) ends the body here; the line
    // after it is checked below. Elsewhere the statement must be unbroken.
    if (r.now !== rows[j - 1].now + 1) {
      if (syntax === 'py') break;
      return null;
    }
    const t = r.text.trim();
    const depth = r.text.length - r.text.trimStart().length;
    if (syntax === 'py') {
      if (depth <= indent) break;
      if ((inner >= 0 && depth !== inner) || continued(t)) return null;
      inner = depth;
      body.push(t);
      used.push(r);
      continue;
    }
    if (t === '}') {
      if (depth !== indent || !body.length) return null;
      used.push(r);
      return finish(body, used);
    }
    if (/[{}]/.test(t) || depth <= indent) return null;
    if (syntax === 'js' && !r.closed) return null;
    body.push(t);
    used.push(r);
  }
  // Python: the body ends where the indentation does. That line, or the first
  // code line after a blank, must be in view and less indented.
  return syntax === 'py' && body.length ? finish(body, used) : null;
}

// JavaScript: the lines must parse on their own as one if, with no else.
function parses(syntax, rows) {
  if (syntax !== 'js') return true;
  try {
    const { body } = parse(rows.map((r) => r.text).join('\n'), {
      ecmaVersion: 2024,
      sourceType: 'module',
      allowReturnOutsideFunction: true,
    });
    return body.length === 1 && body[0].type === 'IfStatement' && !body[0].alternate;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- plain words
// A name read aloud: activeCount → "active count", id.length → "the length of id",
// engine.ReadHeaderTimeout → "read header timeout". The code keeps the exact name.
function split(s) {
  const w = s
    .replace(/\$/g, '')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .map((x) => (/^[A-Z][a-z]+$/.test(x) ? x.toLowerCase() : x))
    .join(' ')
    .trim();
  return w || s;
}
function spoken(name) {
  const parts = name.split('.').filter((p) => !/^(?:this|self)$/.test(p));
  const last = parts[parts.length - 1];
  const owner = parts[parts.length - 2];
  if (/^(?:length|size)$/.test(last) && owner) return `the ${last} of ${split(owner)}`;
  const said = split(last);
  // isDead read aloud ("is dead is …") stops making sense: keep the code name.
  return /^(?:is|has|have|should|can|did|was|were|will|does|do|use|allow)\b/i.test(said) &&
    said !== last
    ? name
    : said;
}
// Read two names aloud, or keep the code when they'd sound the same.
function voices(...names) {
  const said = names.map(spoken);
  return new Set(said).size === said.length ? said : names;
}
const NUMBERS = 'zero one two three four five six seven eight nine ten'.split(' ');
const num = (n) => NUMBERS[n] ?? String(n);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const an = (t) => (/^[aeiou]/.test(t) ? `an ${t}` : `a ${t}`);
// Counter names that say what they count is running right now.
const RUNNING =
  /\b(?:active|running|busy|inflight|in flight|concurrent|working|ongoing|outstanding)\b/i;

// ------------------------------------------------------------------- compare
// Compare two values, or one value and a small number, before simple effects.
// A counter compared with a limit and then increased is the capacity case.
function compare(syntax, rows, all, i) {
  const found = block(syntax, rows, all, i);
  if (!found || !parses(syntax, found.rows)) return null;
  const { head, body } = found;
  const parts = head.cond.split(syntax === 'py' ? /\s+and\s+/ : /\s*&&\s*/);
  if (parts.length > 2 || parts.some((x) => /\|\||\bor\b|[?!=]=|\(|\)/.test(x))) return null;
  const c = comparison(parts[0]);
  if (!c) return null;
  const more = parts[1] != null ? extra(parts[1], syntax === 'py') : null;
  if (parts[1] != null && !more) return null;
  const effects = body.map((b) => effect(b, syntax));
  if (!effects.length || effects.some((e) => !e)) return null;
  // A return, throw or raise ends the branch, so it must be the only statement.
  const ends = (e) => ['stop', 'return', 'error', 'throw', 'raise'].includes(e.kind);
  if (effects.length > 1 && effects.some(ends)) return null;
  if (effects.filter((e) => e.kind === 'add').length > 1) return null;
  // A counter that goes up after a check against a limit: the capacity case.
  let { left, op, right } = c;
  const grows = effects.find((e) => e.kind === 'add');
  if (grows && c.literal == null && grows.name === right)
    [left, right, op] = [right, left, FLIP[op]];
  const capacity = !!grows && c.literal == null && grows.name === left;
  if (grows && !capacity) return null;
  if (more && (!capacity || [left, right].some((n) => related(n, more.name)))) return null;
  const sampled = [left, ...(c.literal == null ? [right] : []), ...(more ? [more.name] : [])];
  // What the block changes: never the limit or the second check, never twice, and
  // never a part of a sampled name (x when the check reads x.length).
  const touched = effects.filter((e) => e.kind === 'set' || e.kind === 'add').map((e) => e.name);
  if (new Set(touched).size < touched.length) return null;
  for (const n of touched)
    if (sampled.some((s) => (s === left ? n !== left && related(n, s) : related(n, s))))
      return null;
  for (const e of effects)
    if (e.kind === 'set' && !literalValue(e.to) && touched.some((n) => related(n, e.to)))
      return null;
  if (c.literal == null && !capacity && !NUMERIC.test(left) && !NUMERIC.test(right)) return null;
  const counts = capacity || COUNT.test(left);
  // The effect the question is about: the counter for a capacity check, else the
  // first. Anything before it could change what it shows, so it must come first.
  const main = capacity ? grows : effects[0];
  if (effects.indexOf(main) !== 0) return null;
  // A queue: the second check says one is waiting in the same queue the block
  // takes from, and the block takes it after counting it.
  const take = capacity && more?.count >= 1 ? effects.find((e) => e.take) : null;
  const queue =
    take && related(take.take.from, more.name) && more.name.startsWith(take.take.from + '.')
      ? { from: take.take.from, waiting: more.count, runs: take.take.runs }
      : null;

  // Two samples that differ in one value. The first sits on the boundary; the
  // second moves one value by one step, which flips the outcome. A capacity
  // check moves the limit. An assignment is asked where it visibly changes the
  // value, so its two answers never describe the same number.
  const base = c.literal != null ? c.literal : capacity ? 2 : 3;
  if (counts && base < 0) return null;
  const at = (v) => {
    const m = new Map([[left, v]]);
    if (c.literal == null) m.set(right, base);
    return m;
  };
  let first = at(base);
  let second;
  if (capacity) {
    second = new Map(first);
    second.set(right, OPS[op](base, base) ? base - 1 : base + 1);
  } else {
    const step = OPS[op](base, base) === OPS[op](base + 1, base) ? -1 : 1;
    second = at(base + step);
    if (main.kind === 'set') {
      // Ask the sample that runs the assignment, and the nearest one that skips it.
      let yes = OPS[op](base, base) ? base : base + step;
      const no = OPS[op](base, base) ? base + step : base;
      const now = (m) => (m.has(main.to) ? m.get(main.to) : main.to);
      if (first.has(main.name) && String(now(at(yes))) === String(yes)) yes -= no - yes;
      [first, second] = [at(yes), at(no)];
      if (!OPS[op](yes, limitOf(first)) || OPS[op](no, limitOf(second))) return null;
      if (first.has(main.name) && String(now(first)) === String(first.get(main.name))) return null;
    }
  }
  function limitOf(values) {
    return c.literal != null ? c.literal : values.get(right);
  }
  if (counts && [...first.values(), ...second.values()].some((v) => v < 0)) return null;

  // Read the names aloud once, so the question and the steps agree.
  const [saidLeft, saidRight] = voices(left, c.literal == null ? right : '');
  const valuesOf = (values) => {
    const shown = [...values.entries()].map(([k, v]) => [k, String(v)]);
    if (more) shown.push([more.name, more.value]);
    return shown;
  };
  // The check as written, in its own order, so it can be read against the code.
  const condCode = `${c.left} ${c.op} ${c.right}`;
  const evaluated = (values) =>
    `${values.get(c.left)} ${c.op} ${c.literal != null ? c.literal : values.get(c.right)}`;
  const outcomeOf = (pass, values) => {
    if (queue)
      return pass
        ? queue.runs
          ? 'Starts the next job'
          : 'Takes the next item'
        : 'Leaves it waiting';
    if (capacity)
      return pass ? `Goes up to ${values.get(left) + 1}` : `Stays at ${values.get(left)}`;
    switch (main.kind) {
      case 'stop':
        return pass ? 'Stops here' : 'Keeps going';
      case 'return':
        return pass ? `Returns ${main.value}` : 'Keeps going';
      case 'error':
        return pass ? 'Returns an error' : 'Keeps going';
      case 'throw':
        return pass ? `Throws ${main.error}` : 'Keeps going';
      case 'raise':
        return pass ? `Raises ${main.error}` : 'Keeps going';
      case 'call':
        return pass ? 'Calls it' : 'Skips it';
      default: {
        const to = values.has(main.to) ? values.get(main.to) : main.to;
        if (pass) return `Sets it to ${to}`;
        return values.has(main.name)
          ? `Leaves it at ${values.get(main.name)}`
          : 'Leaves it as it was';
      }
    }
  };
  // What each statement does when the block runs, in order.
  const stepsOf = (values) => {
    const now = new Map(values);
    return effects.map((e) => {
      if (e.kind === 'add') {
        const from = now.get(e.name);
        now.set(e.name, from + 1);
        return { code: e.code, text: `${e.name} goes from ${from} to ${from + 1}` };
      }
      if (e.kind === 'set') {
        const to = now.has(e.to) ? now.get(e.to) : e.to;
        return { code: e.code, text: `${e.name} becomes ${to}` };
      }
      if (e.take && queue && e.take.from === queue.from)
        return {
          code: e.code,
          text: e.take.then
            ? `takes the waiting ${queue.runs ? 'job' : 'item'} from ${queue.from} and calls .${e.take.then}() on it`
            : `takes the waiting job from ${queue.from} and calls it`,
        };
      if (e.kind === 'call') return { code: e.code, text: `calls ${e.name}` };
      if (e.kind === 'stop') return { code: e.code, text: 'stops here' };
      if (e.kind === 'return') return { code: e.code, text: `returns ${e.value}` };
      if (e.kind === 'error') return { code: e.code, text: 'returns an error' };
      return { code: e.code, text: `${e.kind === 'throw' ? 'throws' : 'raises'} ${e.error}` };
    });
  };
  const sample = (values) => {
    const pass = OPS[op](values.get(left), limitOf(values));
    const checks = [{ code: condCode, text: `${evaluated(values)} is ${pass}` }];
    if (pass && more) checks.push({ code: more.text, text: more.say });
    const outcome = outcomeOf(pass, values);
    const why = pass
      ? `${condCode} becomes ${evaluated(values)}, which is true${more ? `, and ${more.text} is true too` : ''}.`
      : `${condCode} becomes ${evaluated(values)}, which is false, so the block is skipped.`;
    return {
      values: valuesOf(values),
      pass,
      outcome,
      why,
      steps: [
        ...checks,
        ...(pass ? stepsOf(values) : [{ code: null, text: 'the block is skipped' }]),
      ],
      visual: capacity
        ? {
            type: 'slots',
            name: left,
            limit: right,
            used: values.get(left),
            room: values.get(right),
            pass,
            ...(queue
              ? {
                  queue: {
                    name: more.name,
                    count: queue.waiting,
                    unit: queue.runs ? 'job' : 'item',
                  },
                }
              : {}),
          }
        : {
            type: 'compare',
            left: [left, String(values.get(left))],
            op: SHOW_OP[op],
            right: [c.literal != null ? String(c.literal) : right, String(limitOf(values))],
            pass,
          },
    };
  };
  const one = sample(first);
  const two = sample(second);
  if (one.pass === two.pass || one.outcome === two.outcome) return null;
  // Label the second sample by the one value that changed.
  const changed = capacity ? right : left;
  const change = {
    name: changed,
    from: String(first.get(changed)),
    to: String(second.get(changed)),
  };
  one.label = one.values.map(([k, v]) => `${k} ${v}`).join(' · ');
  two.label = `${changed} ${change.to}`;

  // The question, in plain words. The sample's code names stay beside it.
  let ask;
  const a = first.get(left);
  if (queue) {
    const unit = queue.runs ? 'job' : 'item';
    const head1 =
      queue.runs && RUNNING.test(spoken(left))
        ? `${cap(num(a))} ${a === 1 ? 'job is' : 'jobs are'} running`
        : `${cap(saidLeft)} is at ${num(a)}`;
    const wait = queue.waiting;
    ask =
      `${head1}, the limit is ${num(first.get(right))}, and ${num(wait)} ${queue.runs && RUNNING.test(spoken(left)) ? '' : unit + ' '}${wait === 1 ? 'is' : 'are'} waiting. ` +
      (queue.runs ? 'Does this block start the next job?' : 'Does this block take the next item?');
  } else if (capacity) {
    ask = `With ${saidLeft} and ${saidRight} both at ${a}, can ${saidLeft} go up here?`;
  } else {
    const b = limitOf(first);
    const pair =
      c.literal != null
        ? `${saidLeft} at ${a}`
        : a === b
          ? `${saidLeft} and ${saidRight} both at ${a}`
          : `${saidLeft} at ${a} and ${saidRight} at ${b}`;
    const question = {
      stop: () => 'does this stop here or keep going?',
      return: () => `does this return ${main.value} or keep going?`,
      error: () => 'does this return an error or keep going?',
      throw: () => `does this throw ${main.error} or keep going?`,
      raise: () => `does this raise ${main.error} or keep going?`,
      call: () => `does this call ${main.name}?`,
      // Only one value named: "it" is that value. A value outside the sample keeps
      // its code name, which can't be mistaken for one in the check.
      set: () =>
        `does this change ${main.name !== left ? main.name : c.literal != null ? 'it' : saidLeft}?`,
    }[main.kind]();
    ask = `With ${pair}, ${question}`;
  }
  // The answers, in the order the block reads: running it, then skipping it.
  const choices = one.pass
    ? [one.outcome, outcomeOf(false, first)]
    : [outcomeOf(true, first), one.outcome];
  if (choices[0] === choices[1]) return null;
  return {
    pattern: capacity ? 'capacity' : c.literal != null ? 'limit' : 'compare',
    // A number on the right and a plain return is the boundary question the
    // change reader already asks, with its own slider: leave that one to it.
    priority: capacity
      ? 10
      : ['throw', 'raise'].includes(main.kind)
        ? 9
        : c.literal != null && ['stop', 'return'].includes(main.kind)
          ? 7
          : 8,
    rows: found.rows,
    ask,
    choices,
    correct: one.pass ? 0 : 1,
    why: one.why,
    change,
    cases: [one, two],
  };
}

// --------------------------------------------------------------------- types
// typeof checks that throw (JavaScript) and isinstance checks that raise (Python).
// Each type has a wrong-type sample, its plain description, and a right one.
const JS_TYPES = new Map([
  [
    'boolean',
    {
      bad: '"true"',
      badSay: 'the text "true"',
      got: 'string',
      good: 'true',
      goodSay: 'the value true',
    },
  ],
  [
    'number',
    { bad: '"5"', badSay: 'the text "5"', got: 'string', good: '5', goodSay: 'the number 5' },
  ],
  [
    'string',
    { bad: '5', badSay: 'the number 5', got: 'number', good: '"5"', goodSay: 'the text "5"' },
  ],
  [
    'function',
    { bad: '5', badSay: 'the number 5', got: 'number', good: '() => {}', goodSay: 'a function' },
  ],
]);
const PY_TYPES = new Map([
  ['str', { bad: '5', badSay: 'the number 5', got: 'int', good: '"5"', goodSay: 'the text "5"' }],
  ['int', { bad: '"5"', badSay: 'the text "5"', got: 'str', good: '5', goodSay: 'the number 5' }],
  [
    'float',
    { bad: '"5"', badSay: 'the text "5"', got: 'str', good: '5.0', goodSay: 'the number 5.0' },
  ],
  [
    'bytes',
    { bad: '"5"', badSay: 'the text "5"', got: 'str', good: 'b"5"', goodSay: 'the bytes b"5"' },
  ],
  ['list', { bad: '"5"', badSay: 'the text "5"', got: 'str', good: '[5]', goodSay: 'a list' }],
  ['dict', { bad: '"5"', badSay: 'the text "5"', got: 'str', good: '{}', goodSay: 'a dict' }],
  ['tuple', { bad: '"5"', badSay: 'the text "5"', got: 'str', good: '(5,)', goodSay: 'a tuple' }],
]);
function typeCheck(syntax, rows, all, i) {
  if (syntax !== 'js' && syntax !== 'py') return null;
  const found = block(syntax, rows, all, i);
  if (!found || !parses(syntax, found.rows) || found.body.length !== 1) return null;
  const fx = effect(found.body[0], syntax);
  if (fx?.kind !== 'throw' && fx?.kind !== 'raise') return null;
  let name, want, info;
  if (syntax === 'js') {
    const m = /^typeof\s+([\w$.]+)\s*!==?\s*(['"])(\w+)\2$/.exec(found.head.cond.trim());
    if (!m) return null;
    [, name, , want] = m;
    info = JS_TYPES.get(want);
  } else {
    const m = /^not\s+isinstance\(\s*([\w.]+)\s*,\s*(\w+)\s*\)$/.exec(found.head.cond.trim());
    if (!m) return null;
    [, name, want] = m;
    info = PY_TYPES.get(want);
  }
  if (!info || !nameOk(name)) return null;
  const verb = fx.kind === 'throw' ? 'throw' : 'raise';
  const did = `${cap(verb)}s ${fx.error}`;
  const is = syntax === 'js' ? (v, t) => `typeof ${v} is "${t}"` : (v, t) => `${v} is ${an(t)}`;
  const not = syntax === 'js' ? `"${want}"` : an(want);
  const bad = {
    label: `${name} ${info.bad}`,
    values: [[name, info.bad]],
    outcome: did,
    pass: true,
    why: `${is(info.bad, info.got)}, not ${not}.`,
    steps: [
      {
        code: syntax === 'js' ? `typeof ${info.bad}` : `isinstance(${info.bad}, ${want})`,
        text: syntax === 'js' ? `is "${info.got}", not "${want}"` : 'is False',
      },
      { code: fx.code, text: `${verb}s ${fx.error}` },
    ],
    visual: { type: 'type', name, value: info.bad, got: info.got, want, pass: true },
  };
  const good = {
    label: `${name} ${info.good}`,
    values: [[name, info.good]],
    outcome: 'Passes this check',
    pass: false,
    why: `${is(info.good, want)}, so it passes this check. What happens next depends on the lines after it.`,
    steps: [
      {
        code: syntax === 'js' ? `typeof ${info.good}` : `isinstance(${info.good}, ${want})`,
        text: syntax === 'js' ? `is "${want}"` : 'is True',
      },
      {
        code: null,
        text: `the block is skipped, so nothing is ${verb === 'throw' ? 'thrown' : 'raised'} here`,
      },
    ],
    visual: { type: 'type', name, value: info.good, got: want, want, pass: false },
  };
  return {
    pattern: 'type',
    priority: 9,
    rows: found.rows,
    ask: `If ${spoken(name)} is ${info.badSay}, not ${info.goodSay}, does this check ${verb} ${fx.error} or let it pass?`,
    choices: [did, 'Passes this check'],
    correct: 0,
    why: bad.why,
    change: { name, from: info.bad, to: info.good },
    cases: [bad, good],
  };
}

/**
 * The strongest behavior question in a run of safe rows, or null. Rows must be
 * complete statements in view; a gap in line numbers ends a statement. `all` is
 * the same run before any row was set aside, so the line after a statement can
 * be checked for an else without ever being shown.
 * @param {{ p: string, lang: string }} file
 * @param {{ text: string, now: number, closed: boolean }[]} rows
 * @param {{ text: string, now: number }[]} [all]
 */
export function behavior(file, rows, all = rows) {
  const syntax = SYNTAX[file.lang];
  if (!syntax || /\.(?:jsx|tsx)$/.test(file.p)) return null;
  let best = null;
  for (let i = 0; i < rows.length; i++) {
    if (!/^\s*if\b/.test(rows[i].text)) continue;
    const q = typeCheck(syntax, rows, all, i) || compare(syntax, rows, all, i);
    if (!q || q.ask.length > 150 || q.choices.some((x) => x.length > 44)) continue;
    if (best && best.priority >= q.priority) continue;
    best = q;
  }
  if (!best) return null;
  const { rows: used, ...rest } = best;
  // Show the lines as they are, less the indentation they share.
  const pad = Math.min(...used.map((r) => r.text.length - r.text.trimStart().length));
  return {
    kind: 'predict',
    row: used[0],
    code: used.map((r) => r.text.slice(pad).trimEnd()).join('\n'),
    ...rest,
  };
}
