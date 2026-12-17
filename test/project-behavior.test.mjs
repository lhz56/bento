// Behavior questions from a project's own code: a counter against a limit, two
// values compared before an effect, and a type check that rejects a value. Every
// project here is text handed to the reader. Nothing is run, imported or fetched.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { projectQuestion } from '../src/atlas/projectQuestion.js';
import { sameLines } from '../src/atlas/sourceMatch.js';
import { guessRole } from '../src/atlas/analyze.js';

const require = createRequire(import.meta.url);
const core = require('../electron/atlas-core.cjs');

const lang = (p) =>
  /\.py$/.test(p)
    ? 'Python'
    : /\.go$/.test(p)
      ? 'Go'
      : /\.[ch]$/.test(p)
        ? 'C'
        : /\.tsx?$/.test(p)
          ? 'TypeScript'
          : 'JavaScript';
// One excerpt, the way a map's head holds it.
const head = (text, p = 'src/pool.js') =>
  projectQuestion({
    heads: [{ p, head: text }],
    files: [{ p, lang: lang(p), lines: text.split('\n').length, layer: 'logic', used: 1 }],
  });
// A whole project, read the way Bento reads one: analyzeFiles, then the question.
function project(files, name = 'me/app') {
  const all = Object.keys(files);
  const facts = core.analyzeFiles({
    all,
    read: (p) => files[p] ?? null,
    size: (p) => (files[p] || '').length,
    root: 'gh:' + name,
    name,
    max: 400,
  });
  return { facts, q: projectQuestion(JSON.parse(JSON.stringify(facts))) };
}
const answer = (q) => q.choices[q.correct];
const filler = (n) => Array.from({ length: n }, (_, i) => `const unused${i} = ${i};`).join('\n');
// Every quoted line is the source line at that number, apart from indentation.
function quotes(text, q) {
  assert.ok(sameLines(text, q.line, q.code), `${q.p}:${q.line} quotes its source`);
}

const POOL = [
  'export function makePool(max) {',
  '  let running = 0;',
  '  const waiting = [];',
  '  const next = () => {',
  '    if (running < max && waiting.length > 0) {',
  '      running++;',
  '      waiting.shift().start();',
  '    }',
  '  };',
  '  return next;',
  '}',
].join('\n');

test('a queue guarded by a limit asks whether a waiting job starts, and a higher limit shows how', () => {
  const q = head(POOL);
  assert.equal(q.kind, 'predict');
  assert.equal(q.pattern, 'capacity');
  assert.equal(q.line, 5);
  quotes(POOL, q);
  assert.equal(q.code.split('\n')[0], 'if (running < max && waiting.length > 0) {');
  assert.equal(
    q.ask,
    'Two jobs are running, the limit is two, and one is waiting. Does this block start the next job?',
  );
  assert.deepEqual(q.choices, ['Starts the next job', 'Leaves it waiting']);
  assert.equal(answer(q), 'Leaves it waiting');
  // The reason doesn't repeat the answer.
  assert.equal(q.why, 'running < max becomes 2 < 2, which is false, so the block is skipped.');
  const [asked, other] = q.cases;
  // Every assumption, the second check's included, is in both samples.
  assert.deepEqual(asked.values, [
    ['running', '2'],
    ['max', '2'],
    ['waiting.length', '1'],
  ]);
  assert.deepEqual(other.values, [
    ['running', '2'],
    ['max', '3'],
    ['waiting.length', '1'],
  ]);
  assert.deepEqual(q.change, { name: 'max', from: '2', to: '3' });
  assert.equal(asked.visual.type, 'slots');
  assert.deepEqual(asked.visual.queue, { name: 'waiting.length', count: 1, unit: 'job' });
  assert.equal(other.label, 'max 3');
  assert.equal(other.outcome, 'Starts the next job');
  // How the block takes the job, statement by statement, from the code alone.
  assert.deepEqual(
    other.steps.map((x) => [x.code, x.text]),
    [
      ['running < max', '2 < 3 is true'],
      ['waiting.length > 0', '1 > 0 is true'],
      ['running++', 'running goes from 2 to 3'],
      ['waiting.shift().start()', 'takes the waiting job from waiting and calls .start() on it'],
    ],
  );
  assert.deepEqual(asked.steps.at(-1), { code: null, text: 'the block is skipped' });
  // Same map, same question.
  assert.deepEqual(JSON.parse(JSON.stringify(head(POOL))), JSON.parse(JSON.stringify(q)));
});

test('a queue says "running" only when the counter says so, and "job" only when the block runs it', () => {
  const pool = (counter, take) =>
    POOL.replace(/running/g, counter).replace('waiting.shift().start();', take);
  // p-limit's shape: a size check on the queue and dequeue().run()
  const plimit = head(
    'const f = () => {\n\tif (activeCount < concurrency && queue.size > 0) {\n\t\tactiveCount++;\n\t\tqueue.dequeue().run();\n\t}\n};',
  );
  assert.equal(
    plimit.ask,
    'Two jobs are running, the limit is two, and one is waiting. Does this block start the next job?',
  );
  assert.equal(
    plimit.cases[1].steps.at(-1).text,
    'takes the waiting job from queue and calls .run() on it',
  );
  assert.equal(
    head(pool('started', 'waiting.shift()();')).ask,
    'Started is at two, the limit is two, and one job is waiting. Does this block start the next job?',
  );
  // Taken but not run: an item, not a job.
  const taken = head(pool('running', 'waiting.shift().close();'));
  assert.equal(taken.ask.endsWith('Does this block take the next item?'), true);
  assert.deepEqual(taken.choices, ['Takes the next item', 'Leaves it waiting']);
  // Taken from a different list than the one checked: a plain counter question.
  const other = head(pool('running', 'others.shift().start();'));
  assert.equal(other.ask, 'With running and max both at 2, can running go up here?');
  assert.deepEqual(other.choices, ['Goes up to 3', 'Stays at 2']);
});

test('the same capacity rule reads Python, Go and C, with varied names and a limit on the left', () => {
  const py = [
    'class Gate:',
    '    def enter(self):',
    '        if self.inside < self.capacity:',
    '            self.inside += 1',
    '        return self.inside',
  ].join('\n');
  const goSrc = [
    'func (b *Bucket) Take() bool {',
    '\tif b.limit > b.used {',
    '\t\tb.used++',
    '\t}',
    '\treturn true',
    '}',
  ].join('\n');
  const c = [
    'void take(void) {',
    '  if (open_slots < slot_limit) {',
    '    open_slots++;',
    '  }',
    '}',
  ].join('\n');
  for (const [text, p, counter, limit, ask] of [
    [
      py,
      'gate/gate.py',
      'self.inside',
      'self.capacity',
      'With inside and capacity both at 2, can inside go up here?',
    ],
    [
      goSrc,
      'bucket.go',
      'b.used',
      'b.limit',
      'With used and limit both at 2, can used go up here?',
    ],
    [
      c,
      'take.c',
      'open_slots',
      'slot_limit',
      'With open slots and slot limit both at 2, can open slots go up here?',
    ],
  ]) {
    const q = head(text, p);
    assert.equal(q?.pattern, 'capacity', p);
    quotes(text, q);
    assert.equal(q.ask, ask, p);
    assert.deepEqual(q.choices, ['Goes up to 3', 'Stays at 2'], p);
    assert.equal(answer(q), 'Stays at 2', p);
    assert.equal(q.cases[1].label, `${limit} 3`, p);
    assert.equal(q.cases[1].outcome, 'Goes up to 3', p);
    assert.deepEqual(q.cases[1].steps.at(-1).text, `${counter} goes from 2 to 3`, p);
    // The check is shown as written, even with the limit on the left.
    assert.equal(
      q.cases[1].steps[0].code,
      q.code.split('\n')[0].replace(/^if\s*\(?\s*|\s*\)?\s*[{:]$/g, ''),
      p,
    );
  }
});

test('near misses stay out: else, ||, constants, calls, other counters, nesting and open blocks', () => {
  for (const [why, text] of [
    ['else', POOL.replace('    }\n  };', '    } else {\n      stop();\n    }\n  };')],
    [
      'else on the next line',
      POOL.replace('    }\n  };', '    }\n    else {\n      stop();\n    }\n  };'),
    ],
    [
      'else after a blank line and a comment',
      POOL.replace('    }\n  };', '    }\n\n    // or\n    else stop();\n  };'),
    ],
    ['or', POOL.replace('&& waiting.length > 0', '|| waiting.length > 0')],
    ['constant', POOL.replace(/\bmax\b/g, 'MAX_RUNNING')],
    ['call', POOL.replace('running < max', 'running() < max')],
    ['other counter', POOL.replace('running++;', 'started++;')],
    ['nested', POOL.replace('waiting.shift().start();', 'if (ok) { go(); }')],
    ['equality', POOL.replace('running < max', 'running == max')],
    ['multi-line condition', POOL.replace('running < max && ', 'running < max &&\n      ')],
    ['two counters', POOL.replace('running++;', 'running++;\n      running++;')],
    // a call before the counter goes up could change it first
    [
      'call first',
      POOL.replace(
        '      running++;\n      waiting.shift().start();',
        '      waiting.shift().start();\n      running++;',
      ),
    ],
    // the second check is part of the counter
    ['alias', POOL.replace('waiting.length > 0', 'running.size > 0')],
  ])
    assert.notEqual(head(text)?.pattern, 'capacity', why);
  // The block, and the line after it, must be in view.
  assert.equal(head(POOL.split('\n').slice(0, 7).join('\n'))?.pattern, undefined);
  assert.equal(head(POOL.split('\n').slice(0, 8).join('\n'))?.pattern, undefined);
  // An else-if depends on earlier branches.
  assert.equal(head('} else if (running < max) {\n  running++;\n}'), null);
  // A counter that an else resets is not a counter that stays put.
  const reset =
    'function f() {\n  if (used < limit) {\n    used++;\n  }\n  else {\n    used = 0;\n  }\n}';
  assert.equal(head(reset)?.cases, undefined);
  const resetC = 'void f(void) {\n  if (used < limit)\n    used++;\n  else used = 0;\n}';
  assert.equal(head(resetC, 'f.c')?.cases, undefined);
  const resetOne = 'void f(void) {\n  if (used < limit) used++;\n  else used = 0;\n}';
  assert.equal(head(resetOne, 'f.c')?.cases, undefined);
});

test('comparisons before an effect ask in plain words, and the second sample changes one value', () => {
  const ids = [
    'function build(id, size) {',
    '  while (true) {',
    '    if (id.length >= size) return id',
    '  }',
    '}',
  ].join('\n');
  const q = head(ids);
  assert.equal(q.pattern, 'compare');
  assert.equal(q.line, 3);
  assert.equal(
    q.ask,
    'With the length of id and size both at 3, does this return id or keep going?',
  );
  assert.deepEqual(q.choices, ['Returns id', 'Keeps going']);
  assert.equal(answer(q), 'Returns id');
  assert.equal(q.why, 'id.length >= size becomes 3 >= 3, which is true.');
  assert.equal(q.cases[1].label, 'id.length 2');
  assert.deepEqual(q.cases[1].values, [
    ['id.length', '2'],
    ['size', '3'],
  ]);
  assert.equal(q.cases[1].outcome, 'Keeps going');
  quotes(ids, q);
  // A name that reads as a question keeps its code.
  assert.equal(
    head("if (typeof session.isDead !== 'boolean') throw new TypeError('x');\nx();").ask,
    'If session.isDead is the text "true", not the value true, does this check throw TypeError or let it pass?',
  );
  // A value set outside the sample keeps its code name too.
  assert.equal(
    head('if (minItems > 0) json.minItems = minItems;\nx();').ask,
    'With min items at 1, does this change json.minItems?',
  );
  // Names that would sound the same keep their code.
  const same = head('function f(a, b) {\n  if (a.count > b.count) return a;\n  return b;\n}');
  assert.equal(same.ask, 'With a.count and b.count both at 3, does this return a or keep going?');
  // A throw, a Go error, a Python raise, an early return and a call.
  const thrown = head('if (depth > maxDepth) {\n  throw new RangeError("too deep");\n}\nnext();');
  assert.equal(
    thrown.ask,
    'With depth and max depth both at 3, does this throw RangeError or keep going?',
  );
  assert.equal(answer(thrown), 'Keeps going');
  const goErr = head(
    'func check(workers int) error {\n\tif workers < 1 {\n\t\treturn errors.New("need one")\n\t}\n\treturn nil\n}',
    'run.go',
  );
  assert.equal(goErr.ask, 'With workers at 1, does this return an error or keep going?');
  assert.equal(goErr.cases.find((c) => c.pass).outcome, 'Returns an error');
  const py = head(
    'def size(n):\n    if n > limit:\n        raise ValueError("big")\n    return n',
    'size.py',
  );
  assert.equal(py.choices[0], 'Raises ValueError');
  const early = head(
    'void f(int level) {\n    if (level < server.verbosity) return;\n    x();\n}',
    's.c',
  );
  assert.equal(early.ask, 'With level and verbosity both at 3, does this stop here or keep going?');
  assert.deepEqual(early.choices, ['Stops here', 'Keeps going']);
  const call = head('if (index > -1) {\n  listeners.splice(index, 1)\n}\nreturn');
  assert.equal(call.ask, 'With index at -1, does this call listeners.splice()?');
  assert.deepEqual(call.choices, ['Calls it', 'Skips it']);
});

test('an assignment is asked where it changes the value, so the two answers never name the same number', () => {
  // At the boundary these would both mean 2: ask 1, and compare 3.
  const low = head('function f() {\n  if (count <= 2) count = 2;\n  return count;\n}');
  assert.equal(low.ask, 'With count at 1, does this change it?');
  assert.deepEqual(low.choices, ['Sets it to 2', 'Leaves it at 1']);
  assert.equal(answer(low), 'Sets it to 2');
  assert.equal(low.cases[1].label, 'count 3');
  assert.equal(low.cases[1].outcome, 'Leaves it at 3');
  // At equality these would both mean max: ask one above, and compare equality.
  const clamp = head('function f() {\n  if (tries > max) tries = max;\n  return tries;\n}');
  assert.equal(clamp.ask, 'With tries at 4 and max at 3, does this change tries?');
  assert.deepEqual(clamp.choices, ['Sets it to 3', 'Leaves it at 4']);
  assert.deepEqual(clamp.cases[1].values, [
    ['tries', '3'],
    ['max', '3'],
  ]);
  assert.equal(clamp.cases[1].outcome, 'Leaves it at 3');
  const go = head(
    'func (c *Command) x() {\n\tif c.SuggestionsMinimumDistance <= 0 {\n\t\tc.SuggestionsMinimumDistance = 2\n\t}\n}',
    'c.go',
  );
  assert.equal(go.ask, 'With suggestions minimum distance at 0, does this change it?');
  assert.deepEqual(go.choices, ['Sets it to 2', 'Leaves it at 0']);
  for (const q of [low, clamp, go]) {
    assert.notEqual(q.choices[0].match(/\d+$/)[0], q.choices[1].match(/\d+$/)[0]);
    assert.notEqual(q.cases[0].pass, q.cases[1].pass);
  }
  // Setting another value: the skipped side leaves it as it was.
  const flag = head(
    'function f() {\n  if (size > max) {\n    overflow = true;\n  }\n  return 1;\n}',
  );
  assert.deepEqual(flag.choices, ['Sets it to true', 'Leaves it as it was']);
  // Setting part of the compared value can't be sampled honestly.
  assert.equal(
    head('function f() {\n  if (list.length > max) {\n    list = rest;\n  }\n  return 1;\n}')
      ?.cases,
    undefined,
  );
});

test('a comparison that a sample cannot honestly model is left alone', () => {
  for (const text of [
    // nothing says these are numbers
    'if (a < b) return a;\nx();',
    // a constant has one value
    'if (count > MAX_COUNT) return;\nx();',
    'if (n > math.MaxInt8) { return n; }\nx();',
    // a semicolon-free return that the next line could continue
    'if (width > limit) return width\nfoo()',
    // a return value that needs evaluating
    'if (index > limit) return items.slice(0, limit);\nx();',
    // a call whose arguments hold text
    'if (index > limit) {\n  warn("too many");\n}\nx();',
    // a call that is really two
    'if (index > limit) {\n  stop(a) || start(b);\n}\nx();',
    // two statements after a return
    'if (index > limit) {\n  return index;\n  done();\n}\nx();',
    // a throw that is really an expression: which error would it be?
    'if (depth > maxDepth) throw new Error() && new TypeError();\nx();',
    'if (depth > maxDepth) {\n  throw new Error("a") || new TypeError("b");\n}\nx();',
    // 010 is eight in C, Go and old JavaScript
    'if (count > 010) return count;\nx();',
    'if (count > 00) return count;\nx();',
    'if (count > max) count = 010;\nx();',
    // nothing after the statement is in view
    'if (index > limit) return index;',
    // set when the code is built
    'if (__SAMPLE_RATE__ > 0) {\n  start();\n}\nx();',
  ])
    assert.equal(head(text)?.cases, undefined, text);
  for (const text of [
    'if (n > limit) count = 08;\nx();',
    'func f() {\n\tif n > 07 {\n\t\treturn n\n\t}\n}',
  ])
    assert.equal(head(text, text.startsWith('func') ? 'f.go' : 'f.c')?.cases, undefined, text);
  // Go: an error made by a call, not followed by another expression.
  assert.equal(
    head(
      'func f() error {\n\tif n < 1 {\n\t\treturn errors.New("a"), errors.New("b")\n\t}\n\treturn nil\n}',
      'f.go',
    )?.cases,
    undefined,
  );
});

test('Python: an else, an elif, an unfinished body or a continued line keeps the question out', () => {
  for (const text of [
    'def f(n):\n    if n > limit:\n        raise ValueError("big")\n    else:\n        pass\n',
    'def f(n):\n    if n > limit:\n        n = limit\n\n    elif n < 0:\n        n = 0\n',
    'def f(n):\n    if n > limit:\n        n = limit\n    # note\n    else:\n        n = 0\n',
    // the body may go on past what's in view
    'class A:\n    def f(self):\n        if self.n > limit:\n            self.n = limit',
    // more of the body after a blank line
    'def f(n):\n    if n > limit:\n        n = limit\n\n        n = 0\n    return n\n',
    // a raise whose arguments go on to the next line
    'def f(n):\n    if n > limit:\n        raise ValueError(\n            "big")\n    return n\n',
    'def f(n):\n    if n > limit: raise ValueError("big",\n        n)\n    return n\n',
  ])
    assert.equal(head(text, 'f.py')?.cases, undefined, text);
  // A return followed by a blank line and less-indented code is complete.
  const q = head(
    'class A:\n    def pop(self):\n        if self._push_count > 0:\n            return\n\n        x = 1\n',
    'a.py',
  );
  assert.equal(q.ask, 'With push count at 0, does this stop here or keep going?');
  assert.equal(answer(q), 'Keeps going');
});

test('type checks: the number 5 against the text "5", and passing this check is not the function finishing', () => {
  const js =
    "function use(path) {\n  if (typeof path !== 'string') {\n    throw new TypeError('path must be a string');\n  }\n}";
  const q = head(js);
  assert.equal(q.pattern, 'type');
  assert.equal(
    q.ask,
    'If path is the number 5, not the text "5", does this check throw TypeError or let it pass?',
  );
  assert.deepEqual(q.choices, ['Throws TypeError', 'Passes this check']);
  assert.equal(answer(q), 'Throws TypeError');
  assert.equal(q.why, 'typeof 5 is "number", not "string".');
  assert.equal(q.cases[1].values[0][1], '"5"');
  assert.equal(q.cases[1].outcome, 'Passes this check');
  assert.match(
    q.cases[1].why,
    /passes this check\. What happens next depends on the lines after it\.$/,
  );
  assert.deepEqual(q.change, { name: 'path', from: '5', to: '"5"' });
  quotes(js, q);
  // The text "true" is not a boolean.
  assert.equal(
    head("if (typeof flag !== 'boolean') throw new TypeError('x');\nx();").ask,
    'If flag is the text "true", not the value true, does this check throw TypeError or let it pass?',
  );
  const py = head(
    'def header(value):\n    if not isinstance(value, int):\n        raise TypeError("an int")\n    return value\n',
    'h.py',
  );
  assert.equal(
    py.ask,
    'If value is the text "5", not the number 5, does this check raise TypeError or let it pass?',
  );
  assert.equal(py.why, '"5" is a str, not an int.');
  for (const text of [
    // unsupported: null is also an object
    "if (typeof x !== 'object') { throw new TypeError('x'); }\nx();",
    // names every object inherits are not types
    "if (typeof x !== 'constructor') { throw new TypeError('x'); }\nx();",
    "if (typeof x !== 'toString') {\n  throw new TypeError('x');\n}\nx();",
    "if (typeof x !== '__proto__') {\n  throw new TypeError('x');\n}\nx();",
    "if (typeof x !== 'hasOwnProperty') {\n  throw new TypeError('x');\n}\nx();",
    // a positive check doesn't throw for the wrong type
    "if (typeof x === 'string') { throw new TypeError('x'); }\nx();",
    // a rethrow, not a new error
    "if (typeof x !== 'string') { throw err; }\nx();",
    // two statements
    "if (typeof x !== 'string') {\n  log(x);\n  throw new TypeError('x');\n}\nx();",
    // an expression, not one error
    "if (typeof x !== 'string') {\n  throw new TypeError('x') && new Error('y');\n}\nx();",
  ])
    assert.notEqual(head(text)?.pattern, 'type', text);
  for (const t of ['Thing', 'constructor', '__class__', 'toString'])
    assert.equal(
      head(
        `def f(value):\n    if not isinstance(value, ${t}):\n        raise TypeError("x")\n    return 1\n`,
        'h.py',
      )?.pattern,
      undefined,
      t,
    );
});

test('comments, strings, templates, docstrings and private values never become a question', () => {
  for (const text of [
    '/*\n' + POOL + '\n*/',
    'const doc = `\n' + POOL + '\n`;',
    POOL.replace('waiting.shift().start();', '// waiting.shift().start();'),
  ])
    assert.notEqual(head(text)?.pattern, 'capacity');
  assert.equal(
    head('"""\nif self.inside < self.capacity:\n    self.inside += 1\n"""', 'g.py')?.pattern,
    undefined,
  );
  // A credential's name, or a secret in a message, keeps the whole question out.
  assert.equal(
    head('if (passwordLength < minPasswordLength) {\n  throw new Error("short");\n}'),
    null,
  );
  assert.equal(
    head(
      "if (typeof key !== 'string') {\n  throw new TypeError('ghp_0123456789abcdefghijklmnop');\n}",
    ),
    null,
  );
});

test('main code wins over scripts, tests and benchmarks; what the main code imports stays main code', () => {
  const guard = (counter, limit) =>
    `export function run() {\n  if (${counter} < ${limit}) {\n    ${counter}++;\n  }\n}\n`;
  const files = {
    'package.json': JSON.stringify({
      name: 'app',
      main: 'index.js',
      scripts: { bench: 'node bench.js', release: 'node tools/release.js', test: 'node test.js' },
    }),
    'index.js':
      "import { size } from './lib/size.js';\nimport { helper } from './scripts/shared.js';\nexport default function main(list) {\n  if (typeof list !== 'object') {\n    return helper(size(list));\n  }\n}\n",
    'lib/size.js':
      "import { tidy } from '../scripts/shared.js';\nexport const size = (list) => tidy(list).length;\n",
    'scripts/shared.js':
      'export const tidy = (x) => x;\nexport const helper = (x) => x;\n' + guard('used', 'room'),
    'bench.js': "import main from './index.js';\n" + guard('active', 'concurrency'),
    'test.js': "import main from './index.js';\n" + guard('active', 'concurrency'),
    'tools/release.js': "import { bump } from './bump.js';\nbump();\n",
    'tools/bump.js': 'export function bump() {}\n' + guard('done', 'total'),
  };
  const { facts, q } = project(files);
  // shared.js lives in scripts/, yet the main code imports it: it is main code.
  assert.equal(q.p, 'scripts/shared.js');
  assert.equal(q.pattern, 'capacity');
  quotes(files[q.p], q);
  // The benchmark is named by a script, so the drawer says so instead of "starts here".
  const bench = facts.files.find((f) => f.p === 'bench.js');
  assert.equal(bench.runBy, 'bench');
  assert.equal(guessRole(bench), 'Run by the project’s “bench” script');
  assert.equal(guessRole(facts.files.find((f) => f.p === 'index.js')), 'Where the program starts');
  // Without the shared file, nothing in tooling is asked about.
  delete files['scripts/shared.js'];
  files['index.js'] = "import { size } from './lib/size.js';\nexport default size;\n";
  files['lib/size.js'] = 'export const size = (list) => list.length;\n';
  const rest = project(files).q;
  assert.ok(!rest || !/^(?:bench|test)\.js$|^tools\//.test(rest.p), rest?.p);
});

test('a guard far down the main file is found in its spots, at its real line', () => {
  const text = "import { log } from './log.js';\n" + filler(90) + '\n' + POOL + '\n';
  const files = {
    'package.json': JSON.stringify({ name: 'pool', main: 'index.js' }),
    'index.js': text,
    'log.js': 'export const log = () => {};\n',
  };
  const { facts, q } = project(files);
  assert.ok(facts.spots?.some((s) => s.p === 'index.js'));
  assert.equal(q.p, 'index.js');
  assert.equal(q.line, 96);
  quotes(text, q);
  // A map saved before spots still opens with a question from its heads, or none.
  const old = JSON.parse(JSON.stringify(facts));
  delete old.spots;
  assert.notEqual(projectQuestion(old)?.line, 96);
  // A spot outside the files, or with lines out of order, is ignored.
  assert.equal(
    projectQuestion({ ...old, spots: [{ p: 'nope.js', rows: [[96, 'if (a < max) {']] }] })?.p,
    projectQuestion(old)?.p,
  );
  const shuffled = {
    ...facts,
    spots: facts.spots.map((s) => ({ ...s, rows: [...s.rows].reverse() })),
  };
  assert.notEqual(projectQuestion(shuffled)?.line, 96);
});

test('spots begin only in plain code: not in templates, block comments or docstrings', () => {
  const later = (body) => filler(80) + '\n' + body;
  for (const [p, text] of [
    ['index.js', later('const page = `\n' + POOL + '\n`;\n')],
    ['index.js', later('/*\n' + POOL + '\n*/\n')],
    [
      'index.js',
      later("const quote = /'/;\n" + 'const t = `${(() => { return 1; })()}\n' + POOL + '`;\n'),
    ],
    [
      'main.py',
      'import os\n' +
        'x = 1\n'.repeat(80) +
        '"""\nif self.inside < self.capacity:\n    self.inside += 1\n"""\n',
    ],
  ]) {
    const files = { 'package.json': JSON.stringify({ name: 'x', main: p }), [p]: text };
    const { facts } = project(files);
    const rows = facts.spots?.flatMap((s) => s.rows) || [];
    assert.ok(!rows.some(([, t]) => /running < max|inside < self/.test(t)), p);
  }
  // A regex with a quote in it is not the start of a string.
  const ok = later("const quote = /'/;\n" + POOL + '\n');
  const { facts } = project({
    'package.json': JSON.stringify({ name: 'x', main: 'index.js' }),
    'index.js': ok,
  });
  assert.ok(facts.spots?.[0]?.rows.some(([, t]) => /running < max/.test(t)));
});

test('the source panel finds the same lines, and notices when they move', () => {
  const q = head(POOL);
  assert.ok(sameLines(POOL, q.line, q.code));
  assert.ok(sameLines(POOL.replace(/\n/g, '\r\n'), q.line, q.code));
  assert.ok(!sameLines('\n' + POOL, q.line, q.code));
  assert.ok(!sameLines(POOL.replace('running++', 'running += 2'), q.line, q.code));
  assert.ok(!sameLines(POOL.split('\n').slice(0, 6).join('\n'), q.line, q.code));
  assert.ok(!sameLines(null, q.line, q.code));
  // Python: indentation shared by every line may change, but not one line's.
  const py = 'def f(n):\n    if n > limit:\n        n = limit\n    return n\n';
  const pq = head(py, 'f.py');
  assert.equal(pq.code, 'if n > limit:\n    n = limit');
  assert.ok(sameLines(py, pq.line, pq.code));
  assert.ok(sameLines(py.replace(/^ {4}/gm, '        '), pq.line, pq.code));
  assert.ok(!sameLines(py.replace('        n = limit', '            n = limit'), pq.line, pq.code));
  assert.ok(!sameLines(py.replace('        n = limit', '    n = limit'), pq.line, pq.code));
  assert.ok(!sameLines(py.replace('    if n', '  if n'), pq.line, pq.code));
});

test('in a spot far down the main file, an else, an unfinished block or a secret still keeps the question out', () => {
  const at = (body, p = 'index.js') => {
    const text = "import { log } from './log.js';\n" + filler(90) + '\n' + body + '\n';
    return project({
      'package.json': JSON.stringify({ name: 'pool', main: p }),
      [p]: text,
      'log.js': 'export const log = () => {};\n',
    });
  };
  // The plain case is found past the head.
  assert.equal(at(POOL).q.line, 96);
  for (const [why, body] of [
    [
      'else on the next line',
      POOL.replace('    }\n  };', '    }\n    else {\n      reset();\n    }\n  };'),
    ],
    ['else after a blank line', POOL.replace('    }\n  };', '    }\n\n    else reset();\n  };')],
    ['body cut off at the end of the file', POOL.split('\n').slice(0, 7).join('\n')],
    [
      'a credential in the block',
      POOL.replace('waiting.shift().start();', 'waiting.shift().start(apiToken);'),
    ],
  ]) {
    const { facts, q } = at(body);
    assert.ok(facts.spots?.length, why);
    assert.notEqual(q?.line, 96, why);
    assert.doesNotMatch(JSON.stringify(q || {}), /apiToken/, why);
  }
  // Python spot: an elif after a blank line.
  const { q } = at(
    'def f(n):\n    if n > limit:\n        n = limit\n\n    elif n < 0:\n        n = 0\n    return n',
    'main.py',
  );
  assert.ok(!q?.cases, q?.ask);
});

test('the reader makes no network request and never runs what it reads', async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error('no network');
  };
  try {
    // A statement that would throw if it ran.
    const q = head('if (running < max) {\n  running++;\n  process.exit(1);\n}\nnext();');
    assert.equal(q.pattern, 'capacity');
    assert.deepEqual(q.cases[1].steps.at(-1), {
      code: 'process.exit(1)',
      text: 'calls process.exit()',
    });
  } finally {
    globalThis.fetch = saved;
  }
});

test('code a test imports is still the project, even with no declared start', () => {
  const files = {
    'shipping.js':
      'export function shipping(total) {\n  if (total >= 80) return 0;\n  return 5;\n}\n',
    'shipping.test.js':
      "import { shipping } from './shipping.js';\nimport assert from 'node:assert/strict';\nassert.equal(shipping(75), 0);\n",
    // a root-level benchmark reaching a root-level file doesn't make it tooling
    'package.json': JSON.stringify({ name: 'ship', scripts: { bench: 'node bench.js' } }),
    'bench.js': "import { shipping } from './shipping.js';\nshipping(1);\n",
  };
  const { q } = project(files);
  assert.equal(q?.p, 'shipping.js');
  assert.equal(q.line, 2);
});
