// Predict a consequence only when the entire relevant expression is understood. Parse
// source as data, never run a patch. Both local changes and GitHub use these rules.
import { parse } from 'acorn';

function statement(text) {
  try {
    const { body } = parse(text, {
      ecmaVersion: 2024,
      allowReturnOutsideFunction: true,
      sourceType: 'module',
    });
    return body.length === 1 ? body[0] : null;
  } catch {
    return null; // An incomplete hunk or another language is fine.
  }
}
const expressionOf = (item) => (item?.type === 'ExpressionStatement' ? item.expression : null);

// Accept named values, dotted paths and optional reads. A call, index, literal,
// arithmetic expression or fragment such as ".length" cannot stand in for a name.
function name(node) {
  if (node?.type === 'Identifier' && !['undefined', 'Infinity', 'NaN'].includes(node.name))
    return node.name;
  if (node?.type === 'ChainExpression') return name(node.expression);
  if (node?.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
    const target = name(node.object);
    if (target) return target + '.' + node.property.name;
  }
  return '';
}

const outcome = (
  concept,
  what,
  check,
  lesson,
  ask,
  choices,
  correct,
  hint,
  why,
  priority = 6,
  play = null,
) => ({
  concept,
  what,
  check,
  lesson,
  priority,
  quiz: { ask, choices, correct, hint, why },
  play,
});
const yesNo = ['Yes', 'No'];
// The exact source the question is about. If every part of it also appears on
// a removed line, the question asks about something the edit left alone.
const withTerm = (q, term) => (q ? { ...q, term: term.filter(Boolean) } : q);
const source = (text, node) => (node ? text.slice(node.start, node.end) : '');

// Only the values below and the comparison functions in this module drive the controls.
// No expression from the patch is evaluated, even when it includes a function call.
const options = (field, cases) => ({ field, cases });
const range = (field, min, max, initial, show) => ({ field, min, max, initial, show });
const toggle = (field, off, on) =>
  options(field, [
    ['False', off],
    ['True', on],
  ]);

// Keep the language-specific delimiters. A subexpression of "x > 0 && ready"
// can't predict an entire branch. Both sides of a changed test use the same input.
const parens = /^if\s*\(\s*([a-zA-Z_$][\w$.]*)\s*(>=|<=|<|>)\s*(-?\d+(?:\.\d+)?)\s*\)/;
const colon = /^(?:if|elif)\s+([a-zA-Z_][\w.]*)\s*(>=|<=|<|>)\s*(-?\d+(?:\.\d+)?)\s*:/;
const brace = /^if\s+([a-zA-Z_][\w.]*)\s*(>=|<=|<|>)\s*(-?\d+(?:\.\d+)?)\s*\{/;
const comparisons = {
  '>': (x, n) => x > n,
  '<': (x, n) => x < n,
  '>=': (x, n) => x >= n,
  '<=': (x, n) => x <= n,
};
const readTest = (pattern, text) => {
  const result = pattern.exec(text);
  if (!result) return null;
  const [whole, field, op, limit] = result;
  if (
    field.length > 42 ||
    limit.length > 14 ||
    /\.(?![a-zA-Z_$])/.test(field) ||
    /^-?0\d/.test(limit) ||
    /^(?:true|false|null|undefined|NaN|Infinity|True|False|None)$/.test(field)
  )
    return null;
  return {
    field,
    op,
    limit,
    tail: text.slice(whole.length),
    passes: (input) => comparisons[op](Number(input), Number(limit)),
  };
};

// Let the learner move one integer through both versions of an isolated check.
// When two consecutive literal returns are visible, show the actual value too.
export function boundaryTrial(file, previous, current, next) {
  const pattern = boundaryPattern(file);
  if (
    !pattern ||
    !previous ||
    !current ||
    previous.text.length >= 512 ||
    current.text.length >= 512
  )
    return;
  const before = readTest(pattern, previous.text.trim());
  const after = readTest(pattern, current.text.trim());
  if (!before || !after || before.field !== after.field) return;
  const low = Math.min(+before.limit, +after.limit);
  const high = Math.max(+before.limit, +after.limit);
  if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || high - low > 10000) return;
  const padding = Math.max(3, Math.ceil((high - low) / 2));
  const min = Math.max(/\.(?:length|count|size)$/.test(after.field) ? 0 : -Infinity, low - padding);
  const max = high + padding;
  const initial = [
    Math.floor((low + high) / 2),
    low,
    high,
    low + 1,
    high - 1,
    low - 1,
    high + 1,
  ].find((n) => n >= min && n <= max && before.passes(n) !== after.passes(n));
  if (initial == null) return;
  const literal = /^\s*return\s+(0|[1-9]\d{0,7}|true|false|null);\s*$/;
  const yes = literal.exec(after.tail)?.[1];
  const no = next?.sign === ' ' && next.text.length < 512 && literal.exec(next.text)?.[1];
  const returns =
    ['JavaScript', 'TypeScript'].includes(file.lang) &&
    yes &&
    no &&
    yes !== no &&
    literal.exec(before.tail)?.[1] === yes;
  const format = (passes) => (returns ? (passes ? yes : no) : passes ? 'Passes' : 'Fails');
  const bound =
    before.op === after.op && (after.op === '>=' ? 'minimum' : after.op === '<=' ? 'maximum' : '');
  const pass = after.passes(initial);
  return {
    field: after.field,
    threshold: +after.limit,
    min,
    max,
    initial,
    returns: !!returns,
    results: (n) => [format(before.passes(n)), format(after.passes(n))],
    what: bound && `Changes the ${bound} ${after.field} from ${before.limit} to ${after.limit}.`,
    quiz: returns && {
      ask: `When ${after.field} is exactly ${initial}, what does the new code return?`,
      choices: [yes, no],
      correct: pass ? 0 : 1,
      hint: `Try ${initial} ${after.op} ${after.limit}. A failed check takes you to the next line.`,
      why: `Before, ${initial} ${before.op} ${before.limit} was ${!pass}, so the result was ${format(!pass)}. Now ${initial} ${after.op} ${after.limit} is ${pass}, so it returns ${format(pass)}.`,
      evidence: next.now,
    },
  };
}

function boundary(text, prior, pattern) {
  const after = readTest(pattern, text);
  if (!after) return;
  const { field, op, limit } = after;
  const before = readTest(pattern, prior);
  const changed = before && before.field === field && (before.op !== op || before.limit !== limit);
  // Prefer a value that actually changes sides. E.g. >= 50 → >= 60:
  // 60 passes both. 50 demonstrates the new behavior.
  const valid = (n) => !/\.(?:length|size|count)$/.test(field) || (Number.isInteger(+n) && +n >= 0);
  const candidates = changed
    ? [
        limit,
        before.limit,
        String(Math.floor(+before.limit) + 1),
        String(Math.ceil(+before.limit) - 1),
      ]
    : [limit];
  const input =
    candidates.find((n) => valid(n) && (!changed || before.passes(n) !== after.passes(n))) ??
    candidates.find(valid);
  if (input == null) return;
  const passes = after.passes(input);
  const result = /^\s*return\s+((?:['"][\w ]{1,18}['"]|true|false|null|\d{1,8}));?\s*$/.exec(
    after.tail,
  );
  const action =
    result && !changed ? `does this line return ${result[1]}?` : 'does the new check pass?';
  const why = changed
    ? `Before, ${input} ${before.op} ${before.limit} was ${before.passes(input)}. Now ${input} ${op} ${limit} is ${passes}.`
    : `${input} ${op} ${limit} is ${passes}. The check ${passes ? 'includes' : 'excludes'} ${limit}.`;
  return withTerm(
    outcome(
      'Boundary conditions',
      changed
        ? `Changes the check on ${field} from “${before.op} ${before.limit}” to “${op} ${limit}”.`
        : `Checks whether ${field} is ${op} ${limit}.`,
      `What happens when ${field} is exactly ${input}?`,
      'Try the value at the boundary, then one on each side. An equals sign changes which side gets the boundary itself.',
      `When ${field} is exactly ${input}, ${action}`,
      yesNo,
      passes ? 0 : 1,
      `Substitute ${input} on the left of the new comparison.`,
      why,
      changed ? 9 : 7,
      Number.isSafeInteger(+limit) && Math.abs(+limit) < 1e9
        ? range(
            field,
            Math.max(/\.(?:length|size|count)$/.test(field) ? 0 : -Infinity, +limit - 3),
            +limit + 3,
            +limit,
            (n) =>
              after.passes(n)
                ? result
                  ? `Returns ${result[1]}`
                  : 'Check passes'
                : result
                  ? 'Skips this return'
                  : 'Check fails',
          )
        : null,
    ),
    [`${field} ${op} ${limit}`],
  );
}

function pythonValue(text) {
  const get =
    /^(?:return\s+|[a-zA-Z_]\w*\s*=\s*)([a-zA-Z_]\w*)\.get\(('[\w-]{1,28}'|"[\w-]{1,28}"),\s*([1-9]\d{0,6})\)$/.exec(
      text,
    );
  if (get) {
    const [, dict, key, backup] = get;
    return withTerm(
      outcome(
        'Dictionary defaults',
        `Reads ${key} from ${dict} with a default value.`,
        'What happens when the key exists but its value is zero?',
        'A Python dictionary uses the second argument to get only when the key is absent.',
        `If the dictionary ${dict} contains ${key} with the value 0, what does get return?`,
        [backup, '0'],
        1,
        'Is the key missing, or is it present with a value?',
        `The key exists, so get returns its value, 0. The default ${backup} is only for an absent key.`,
        8,
        options(key, [
          ['Missing', backup],
          ['0', '0'],
          ['2', '2'],
        ]),
      ),
      [`${dict}.get(${key}, ${backup})`],
    );
  }
  const loop = /^for\s+[a-zA-Z_]\w*\s+in\s+range\(([1-9]\d{0,5})\)\s*:$/.exec(text);
  if (loop) {
    const n = Number(loop[1]);
    return withTerm(
      outcome(
        'Loop boundaries',
        'Uses range to choose the loop values.',
        'Which number is left out of the range?',
        'A single argument to range sets the stopping point. Counting starts at zero.',
        `What is the last number in range(${n})?`,
        [String(n - 1), String(n)],
        0,
        'Count up from 0 and stop before the limit.',
        `The stopping point is excluded. The final number is ${n - 1}.`,
        6,
        range('Loop index', 0, n + 1, n, (i) => (i < n ? 'Inside the range' : 'Outside the range')),
      ),
      [`range(${n})`],
    );
  }
}

function renderGuard(text) {
  const m = /^(?:\{\s*|return\s+)(.{1,110}?)\s*&&\s*<([A-Za-z][\w$]{0,40})(?=[\s/>]|$)/.exec(text);
  if (!m) return;
  const [, test, tag] = m;
  const component = /^[a-z]/.test(tag) ? `the <${tag}> element` : tag;
  const expr = expressionOf(statement('(' + test + ')'));
  if (!expr) return;
  const guard = (field, when, allowed, why, play = null) =>
    withTerm(
      outcome(
        'Conditional rendering',
        `Checks ${field} before showing ${component}.`,
        `What needs to be true to reach ${component}?`,
        'JavaScript checks the left side of && first. It reaches the next part only if that value counts as true.',
        `If ${when}, will this line show ${component}?`,
        yesNo,
        allowed ? 0 : 1,
        test.includes('.length')
          ? 'An empty list has length 0. Work through the checks from the left.'
          : 'Read the expression before && first. An undefined value counts as false.',
        why + ` The check ${allowed ? 'reaches' : 'stops before'} ${component}.`,
        8,
        play,
      ),
      [test],
    );
  const negated = (node) => node?.type === 'UnaryExpression' && node.operator === '!';
  // Both conditions matter, for example a selected tab AND its lesson data.
  // State a concrete way to pass the first check before testing the second one.
  if (expr.type === 'LogicalExpression' && expr.operator === '&&' && name(expr.right)) {
    const { left } = expr;
    const exact =
      left.type === 'BinaryExpression' &&
      left.operator === '===' &&
      left.right.type === 'Literal' &&
      ['string', 'number', 'boolean'].includes(typeof left.right.value) &&
      left.right.raw.length <= 20;
    const first = name(exact ? left.left : left);
    const second = name(expr.right);
    if (
      !first ||
      first.split('.')[0] === second.split('.')[0] ||
      first.length + second.length > 45 ||
      second.endsWith('.length')
    )
      return;
    return guard(
      `${first} and ${second}`,
      `${first} is ${exact ? left.right.raw : 'true'} and ${second} is undefined`,
      false,
      `The first check passes, but ${second} is missing.`,
      options(`${first} is ${exact ? left.right.raw : 'true'} · ${second}`, [
        ['Missing', `Skips ${component}`],
        ['True', `Reaches ${component}`],
      ]),
    );
  }
  // Handle a short pair of empty-state checks as a whole, including a filtered list.
  if (
    expr.type === 'LogicalExpression' &&
    expr.operator === '&&' &&
    negated(expr.left) &&
    negated(expr.right)
  ) {
    const first = name(expr.left.argument);
    const test = expr.right.argument;
    const call =
      test.type === 'MemberExpression' &&
      !test.computed &&
      test.property.name === 'length' &&
      test.object;
    const fn = call?.type === 'CallExpression' && name(call.callee);
    const arg = fn && call.arguments.length === 1 && name(call.arguments[0]);
    if (
      first &&
      fn &&
      arg &&
      first !== fn &&
      first !== arg &&
      first.length + fn.length + arg.length < 50
    ) {
      const list = `${fn}(${arg})`;
      return guard(
        `${first} and ${list}.length`,
        `${first} is empty text and ${list} returns an empty list`,
        true,
        `Both !${first} and !${list}.length are true because the text is empty and the list has length 0.`,
        range(`${first} is empty · ${list}.length`, 0, 5, 0, (n) =>
          n === 0 ? `Reaches ${component}` : `Skips ${component}`,
        ),
      );
    }
    return;
  }
  const gt = expr.type === 'BinaryExpression' && expr.operator === '>' && expr.right.value === 0;
  const negative = negated(expr);
  const field = name(gt ? expr.left : negative ? expr.argument : expr);
  if (!field || field.length > 46) return;
  if (field.endsWith('.length')) {
    const list = field.slice(0, -7);
    return guard(
      field,
      `${list} is an empty list`,
      negative,
      `${field} is 0. ${gt ? '0 > 0 is false.' : negative ? '!0 is true.' : '0 counts as false.'}`,
      range(field, 0, 5, 0, (n) =>
        n > 0 !== negative ? `Reaches ${component}` : `Skips ${component}`,
      ),
    );
  }
  if (gt) return;
  return guard(
    field,
    `${field} is undefined`,
    negative,
    `An undefined value counts as false.${negative ? ' The ! turns that into true.' : ''}`,
    options(field, [
      ['Missing', negative ? `Reaches ${component}` : `Skips ${component}`],
      ['True', negative ? `Skips ${component}` : `Reaches ${component}`],
    ]),
  );
}

function writeKey(key) {
  if (key?.type !== 'BinaryExpression' || key.operator !== '+') return;
  const prefix = name(key.left),
    id = name(key.right);
  if (!prefix || !id || prefix === id || prefix.length + id.length > 42) return;
  return outcome(
    'Storage keys',
    `Uses ${id} as part of the storage key.`,
    'Can two tabs overwrite each other’s entry?',
    'Tabs on the same site share local storage. Writing to an existing key replaces its value. A different key gets a separate entry.',
    `Two tabs use the same ${prefix} and different ${id} strings. If both writes succeed, which entries remain?`,
    ['Only the last one', 'Both entries'],
    1,
    'Compare the first argument to setItem for the two writes.',
    `Each ${id} makes a different key. The second write leaves the first entry alone.`,
    10,
    options(`Two writes with the same ${prefix}`, [
      [`Different ${id}`, 'Two saved entries'],
      [`Same ${id}`, 'The second write replaces the first'],
    ]),
  );
}

// The effect in plain words: the code either keeps going or stops here, and
// when it stops it may call a named function or give back a value first.
function earlyReturn(test, value) {
  const negative = test.type === 'UnaryExpression' && test.operator === '!';
  const equality =
    test.type === 'BinaryExpression' &&
    ['===', '!=='].includes(test.operator) &&
    test.right.type === 'Literal' &&
    ['number', 'boolean', 'string'].includes(typeof test.right.value) &&
    test.right.raw.length <= 22;
  const field = name(equality ? test.left : negative ? test.argument : test);
  if (!field || field.length > 40) return;
  const empty = !equality && field.endsWith('.length');
  const pass = equality ? test.operator === '===' : negative;
  const action = value?.type === 'CallExpression' && name(value.callee);
  const immediate =
    value?.type === 'Literal' && value.raw.length <= 22 && !value.regex && value.raw;
  const when = equality
    ? `${field} is ${test.right.raw}`
    : empty
      ? `${field} is 0`
      : `${field} counts as false`;
  // When the return runs, in words: the opposite of “when” for a plain check.
  const stops = equality
    ? `${field} ${test.operator === '===' ? 'is' : 'isn’t'} ${test.right.raw}`
    : empty
      ? `${field} is ${negative ? '0' : 'more than 0'}`
      : `${field} counts as ${negative ? 'false' : 'true'}`;
  const reason = equality
    ? `The two values are equal, so ${test.operator} gives ${pass}.`
    : `${empty ? 'A length of 0 counts as false.' : `The check treats ${field} as false.`}${negative ? ' The ! turns that into true.' : ''}`;
  const keep = 'Keeps going';
  const result = action
    ? `Calls ${action}, then stops`
    : immediate
      ? `Stops, gives back ${immediate}`
      : 'Stops here';
  return outcome(
    'Early returns',
    action
      ? `Calls ${action} and stops early when ${stops}.`
      : immediate
        ? `Gives back ${immediate} early when ${stops}.`
        : `Stops early when ${stops}.`,
    'Which input stops this function here?',
    'Once a return runs, the function skips the normal work that follows. First work out whether the condition lets that return run.',
    `If ${when}, what happens at this line?`,
    [keep, result],
    pass ? 1 : 0,
    equality
      ? `Compare both sides of ${test.operator}.`
      : 'Read the condition inside the parentheses first.',
    reason +
      (pass
        ? action
          ? ` So it calls ${action} and the function stops here.`
          : immediate
            ? ` So the function stops here and gives back ${immediate}.`
            : ' So the function stops here.'
        : ' So it keeps going to the next line.'),
    action || equality || empty ? 7 : 5,
    equality
      ? options(field, [
          [`Equals ${test.right.raw}`, pass ? result : keep],
          ['Different', pass ? keep : result],
        ])
      : empty
        ? range(field, 0, 5, 0, (n) => ((n === 0) === pass ? result : keep))
        : toggle(field, pass ? result : keep, pass ? keep : result),
  );
}

// A call that runs only when a check passes, as in if (round.starter) save().
// Ask only whether the call happens, never what the called function does.
function guardedCall(test, call) {
  const fn = call?.type === 'CallExpression' && !call.optional && name(call.callee);
  if (!fn || fn.length > 40) return;
  const negative = test.type === 'UnaryExpression' && test.operator === '!';
  const equality =
    test.type === 'BinaryExpression' &&
    ['===', '!=='].includes(test.operator) &&
    test.right.type === 'Literal' &&
    ['number', 'boolean', 'string'].includes(typeof test.right.value) &&
    test.right.raw.length <= 22;
  const field = name(equality ? test.left : negative ? test.argument : test);
  if (!field || field.length > 40 || field === fn) return;
  const when = equality ? `${field} is ${test.right.raw}` : `${field} counts as false`;
  const runs = equality ? test.operator === '===' : negative;
  const only = equality
    ? `${field} ${test.operator === '===' ? 'is' : 'isn’t'} ${test.right.raw}`
    : `${field} counts as ${negative ? 'false' : 'true'}`;
  const skip = `Skips ${fn}`;
  const call_ = `Calls ${fn}`;
  return outcome(
    'Branching',
    `Calls ${fn} only when ${only}.`,
    'Which input skips this call?',
    'A condition decides whether the line after it runs. Work out the condition first, then whether the call happens.',
    `If ${when}, what happens at this line?`,
    [skip, call_],
    runs ? 1 : 0,
    equality
      ? `Compare both sides of ${test.operator}.`
      : 'Read the condition inside the parentheses first.',
    (equality
      ? `The two values are equal, so ${test.operator} gives ${runs}.`
      : `The check treats ${field} as false.${negative ? ' The ! turns that into true.' : ''}`) +
      (runs ? ` So ${fn} runs.` : ` So ${fn} is skipped.`),
    6,
    equality
      ? options(field, [
          [`Equals ${test.right.raw}`, runs ? call_ : skip],
          ['Different', runs ? skip : call_],
        ])
      : toggle(field, runs ? call_ : skip, runs ? skip : call_),
  );
}

// A whole new guard and one call. Ask only about reaching that call, never
// what it does. With &&, a false first operand settles the question even if
// the second operand depends on state we can't see.
function blockQuestion(rows, i) {
  const guard = rows[i],
    body = rows[i + 1],
    end = rows[i + 2];
  if (
    !/^\s*if\s*\(.*\)\s*\{\s*$/.test(guard.text) ||
    body?.now !== guard.now + 1 ||
    end?.now !== guard.now + 2 ||
    end.text.trim() !== '}' ||
    body.text.length > 160
  )
    return;
  const text = [guard, body, end].map((r) => r.text).join('\n');
  const item = statement(text);
  if (
    item?.type !== 'IfStatement' ||
    item.alternate ||
    item.consequent.type !== 'BlockStatement' ||
    item.consequent.body.length !== 1
  )
    return;
  const call = expressionOf(item.consequent.body[0]);
  const fn = call?.type === 'CallExpression' && !call.optional && name(call.callee);
  if (!fn || fn.length > 44) return;
  const test = item.test;
  let question;
  if (test.type === 'LogicalExpression' && test.operator === '&&') {
    const flag = name(test.left);
    if (!flag || flag.length > 44 || flag === fn) return;
    question = outcome(
      'Branching',
      `Checks ${flag} before calling ${fn}.`,
      'When does this block skip the call?',
      'Both sides of && must count as true for the block to run. If the first check fails, the second one is skipped.',
      `If ${flag} is false, does this block call ${fn}?`,
      yesNo,
      1,
      'Start with the check on the left of &&.',
      `The first check is false, so the block skips ${fn} regardless of the second check.`,
      6,
    );
  } else question = guardedCall(test, call);
  if (!question) return;
  return withTerm({ ...question, quiz: { ...question.quiz, evidence: body.now } }, [
    source(text, test),
    source(text, call.callee),
  ]);
}

// A complete expression such as "unread: !read.includes(pr.number)," tells us how
// membership becomes a flag. Use a tiny example array, never a project's own data.
function membership(expr, label) {
  const invert = expr?.type === 'UnaryExpression' && expr.operator === '!';
  const check = invert ? expr.argument : expr;
  if (
    check?.type !== 'CallExpression' ||
    check.arguments.length !== 1 ||
    check.callee.type !== 'MemberExpression' ||
    check.callee.computed ||
    check.callee.property.name !== 'includes'
  )
    return;
  const list = name(check.callee.object),
    item = name(check.arguments[0]);
  if (!list || !item || list === item || list.length + item.length > 50 || label.length > 32)
    return;
  const output = (n) => String([3, 4].includes(n) !== invert);
  const unread = invert && /^unread$/i.test(label) && /(?:^|\.)read(?:Ids)?$/i.test(list);
  return outcome(
    'List membership',
    unread ? 'Which items still look unread?' : `Checks whether ${item} belongs to ${list}.`,
    'What happens to a new item that wasn’t in the list?',
    `includes checks for the exact value in the list.${invert ? ' The ! reverses that answer.' : ''}`,
    unread
      ? 'You read items 3 and 4. Item 5 arrives. Will it show as unread?'
      : `Suppose ${list} is [3, 4]. If ${item} is 5, what is ${label}?`,
    unread ? yesNo : ['true', 'false'],
    invert ? 0 : 1,
    `Is 5 already in [3, 4]?${invert ? ' Then apply the !.' : ''}`,
    `5 is missing, so includes gives false. ${invert ? 'The ! turns it into true.' : 'The flag stays false.'}`,
    10,
    unread
      ? range('Read 3 and 4 · Try item', 1, 6, 5, (n) =>
          output(n) === 'true' ? 'Unread · missing from the list' : 'Read · already in the list',
        )
      : range(`${list} = [3, 4] · ${item}`, 1, 6, 5, (n) => `${label} = ${output(n)}`),
  );
}

// Model a rejection only for a direct catch with a literal recovery value. In
// particular, synchronous throws, other callbacks and the original call are opaque.
function recovery(expr) {
  const call = expr?.type === 'AwaitExpression' ? expr.argument : expr;
  if (
    call?.type !== 'CallExpression' ||
    call.arguments.length !== 1 ||
    call.callee.type !== 'MemberExpression' ||
    call.callee.computed ||
    call.callee.property.name !== 'catch'
  )
    return;
  const fn = call.arguments[0];
  if (fn.type !== 'ArrowFunctionExpression' || fn.async || fn.params.length) return;
  const b = fn.body;
  const backup =
    b.type === 'ArrayExpression' && !b.elements.length
      ? '[]'
      : b.type === 'Literal' && !b.regex && !b.bigint && b.raw.length <= 22
        ? b.raw
        : '';
  if (!backup) return;
  return outcome(
    'Handling failures',
    'Gives a failed promise a fallback.',
    'What reaches the next step when the promise rejects?',
    'A catch handler can recover by returning a value. A successful promise skips the handler.',
    'If the input promise rejects, how does this catch settle?',
    ['It stays rejected', `It resolves to ${backup}`],
    1,
    'Read the value returned by the arrow after catch.',
    `The handler returns ${backup} without throwing, so the next step receives that value.`,
    9,
    options('Input promise', [
      ['Succeeds with 7', 'Resolves to 7'],
      ['Fails', `Resolves to ${backup}`],
    ]),
  );
}

function valueQuestion(expr) {
  if (
    expr?.type === 'ConditionalExpression' &&
    expr.consequent.type === 'Literal' &&
    expr.consequent.value === null &&
    expr.test.type === 'CallExpression' &&
    name(expr.test.callee) === 'document.querySelector' &&
    expr.test.arguments.length === 1
  ) {
    const selector = expr.test.arguments[0];
    if (
      selector.type === 'Literal' &&
      typeof selector.value === 'string' &&
      /^[.#]?[\w-]{1,35}$/.test(selector.value)
    ) {
      return outcome(
        'Conditional expressions',
        `Looks for ${selector.value} before choosing a result.`,
        'Which result wins when the page already has a match?',
        'The expression before ? selects one of two values. A matching element counts as true.',
        `If the page contains an element matching ${selector.value}, what happens after the lookup?`,
        ['It uses null', 'It evaluates the part after :'],
        0,
        'Look at the first value after the question mark.',
        'The lookup returns an element, so the expression picks null and skips the other branch.',
        8,
        options(selector.value, [
          ['Found', 'Uses null'],
          ['Missing', 'Evaluates the other branch'],
        ]),
      );
    }
  }
  if (expr?.type === 'LogicalExpression' && ['||', '??'].includes(expr.operator)) {
    const field = name(expr.left),
      other = expr.right;
    if (field && field.length < 42 && other.type === 'ArrayExpression' && !other.elements.length) {
      return outcome(
        'Fallback values',
        `Picks a list to use when ${field} is missing.`,
        'What can the next line use if there are no results?',
        'The expression can give the next line an empty array. Code that loops over it will run the loop body zero times.',
        `If ${field} is undefined, what does this expression give back?`,
        ['An empty array', 'undefined'],
        0,
        'Check the value on the right of the operator.',
        `An undefined value selects the right side of ${expr.operator}. The [] creates an empty array.`,
        7,
        options(field, [
          ['Missing', '[]'],
          ['One item', 'Keeps the list'],
        ]),
      );
    }
    if (
      !field ||
      field.length > 40 ||
      other.type !== 'Literal' ||
      !other.value ||
      other.raw.length > 24
    )
      return;
    const number = typeof other.value === 'number';
    if (!number && typeof other.value !== 'string') return;
    const input = number ? '0' : '""';
    const zero = number ? '0' : 'an empty string';
    const keep = expr.operator === '??';
    return outcome(
      'Fallback values',
      `Chooses a default for ${field}.`,
      `Does ${zero} count as missing here?`,
      'The ?? operator supplies a default only for null or undefined. The || operator also replaces zero, false and empty text.',
      `If ${field} is ${zero}, which value does ${expr.operator} give back?`,
      [input, other.raw],
      keep ? 0 : 1,
      'Compare the operator with the one you would use for a missing value.',
      keep
        ? `${input} is a value. Only null or undefined would select ${other.raw}.`
        : `${input} counts as false, so || selects ${other.raw}.`,
      8,
      options(field, [
        [input, keep ? input : other.raw],
        ['null', other.raw],
        ['undefined', other.raw],
        [number ? '7' : '"Hi"', number ? '7' : '"Hi"'],
      ]),
    );
  }
  if (expr?.type === 'ChainExpression') {
    const read = expr.expression;
    const field = name(read.object);
    if (read.type !== 'MemberExpression' || !read.optional || !field || !name(expr)) return;
    return outcome(
      'Optional chaining',
      `Reads ${read.property.name} only when ${field} is present.`,
      `What happens if ${field} is missing?`,
      'An optional lookup stops when the value just before ?. is null or undefined.',
      `If ${field} is null, what happens at this lookup?`,
      ['It throws an error', 'It gives undefined'],
      1,
      'Check the character before the dot.',
      'The ?. stops the lookup before it tries to read a property of null.',
      6,
      options(field, [
        ['null', 'undefined'],
        ['Empty object', 'undefined'],
        [`{ ${read.property.name}: 7 }`, '7'],
      ]),
    );
  }
  if (expr?.type !== 'CallExpression' || expr.callee.computed) return;
  const method = name(expr.callee);
  const [start, end] = expr.arguments;
  if (
    ['localStorage.setItem', 'window.localStorage.setItem'].includes(method) &&
    expr.arguments.length === 2
  )
    return writeKey(start);
  if (
    method.endsWith('.slice') &&
    expr.arguments.length === 2 &&
    start.value === 0 &&
    Number.isInteger(end.value) &&
    end.value > 0 &&
    end.value <= 1000
  ) {
    const n = end.value;
    const list = name(expr.callee.object);
    return outcome(
      'Taking part of a list',
      `Takes a slice from the start of ${list}.`,
      'Does the item at the end index make it in?',
      'The first number in slice is where to start. The second is the first position to leave out.',
      `If ${list} is an array with ${n + 1} items, how many does this slice keep?`,
      [String(n), String(n + 1)],
      0,
      'The first item is at position 0.',
      `The slice keeps positions 0 through ${n - 1}. It stops just before position ${n}.`,
      6,
      range(`Items in ${list}`, 0, n + 3, n + 1, (k) => `Keeps ${Math.min(n, k)}`),
    );
  }
}

// Read only direct expect(value).matcher(...) assertions. Describe what the
// test requires, never claim that the implementation passed it.
function expectation(actual, matcher, args, text) {
  const [expected] = args;
  const indexed =
    actual.type === 'MemberExpression' &&
    actual.computed &&
    name(actual.object) &&
    actual.property.type === 'Literal' &&
    Number.isSafeInteger(actual.property.value);
  const call =
    actual.type === 'CallExpression' &&
    name(actual.callee) &&
    actual.arguments.every((a) => a.type === 'Literal' && !a.regex);
  const target = call
    ? `the result of ${name(actual.callee)}`
    : indexed
      ? text.slice(actual.start, actual.end)
      : name(actual);
  if (!target || target.length > 48) return;
  const check = (what, ask, hint, why, correct = 1) =>
    outcome(
      'Regression tests',
      what,
      'Which result would make this test fail?',
      'An assertion describes a result the test requires. Run the test to check what the code actually does.',
      ask,
      yesNo,
      correct,
      hint,
      why,
    );
  if (matcher === 'toBeUndefined' && !args.length)
    return check(
      `Checks for undefined in ${target}.`,
      `If ${target} is null, does this assertion pass?`,
      'Check which missing value the matcher names.',
      'toBeUndefined accepts only undefined. JavaScript treats null as a separate value.',
    );
  if (args.length !== 1) return;
  if (
    ['toEqual', 'toStrictEqual'].includes(matcher) &&
    expected.type === 'ArrayExpression' &&
    !expected.elements.length
  )
    return check(
      `Expects ${target} to be an empty list.`,
      `If ${target} is ["ok"], does this assertion pass?`,
      'Count the entries between the brackets on the right.',
      `${matcher} compares the contents. A list with a string in it cannot match [].`,
    );
  if (expected.type !== 'Literal') return;
  const value = expected.value;
  if (matcher === 'toHaveLength' && Number.isSafeInteger(value) && value >= 0 && value <= 10000)
    return check(
      `Checks the length of ${target}.`,
      `If ${target} has ${value + 1} ${value ? 'items' : 'item'}, does this assertion pass?`,
      'Is the specified length a minimum or an exact count?',
      `toHaveLength requires exactly ${value}. A length of ${value + 1} is one too many.`,
    );
  if (matcher !== 'toBe') return;
  if (typeof value === 'string')
    return check(
      `Checks the exact text of ${target}.`,
      `Would this test catch an extra space at the end of the text?`,
      'Does toBe strip whitespace before comparing?',
      'toBe compares the entire string. Even one extra space makes the strings different.',
      0,
    );
  if (!call && typeof value === 'boolean')
    return check(
      `Checks that ${target} is ${value}.`,
      `Would the number ${Number(value)} pass this check for ${target}?`,
      'Compare the type of each value.',
      `toBe requires the boolean ${value}. It does not convert a number into a boolean.`,
    );
}

function testQuestion(expr, text) {
  if (expr?.type !== 'CallExpression') return;
  let actual, expected;
  if (['assert.equal', 'assert.strictEqual'].includes(name(expr.callee)))
    [actual, expected] = expr.arguments;
  else if (
    expr.callee.object?.type === 'CallExpression' &&
    expr.callee.object.arguments.length === 1 &&
    !expr.callee.computed &&
    name(expr.callee.object?.callee) === 'expect'
  ) {
    actual = expr.callee.object.arguments[0];
    const matcher = expr.callee.property.name;
    const exact = expectation(actual, matcher, expr.arguments, text);
    if (exact) return exact;
    if (matcher !== 'toBe' || expr.arguments.length !== 1) return;
    expected = expr.arguments[0];
  }
  if (
    actual?.type !== 'CallExpression' ||
    !name(actual.callee) ||
    !actual.arguments.every((a) => a.type === 'Literal') ||
    expected?.type !== 'Literal'
  )
    return;
  const call = text.slice(actual.start, actual.end);
  if (call.length > 46 || !['boolean', 'number'].includes(typeof expected.value)) return;
  const value = expected.value;
  const other = typeof value === 'boolean' ? !value : value + 1;
  if (String(other) === String(value) || String(value).length > 10) return;
  return outcome(
    'Regression tests',
    `Checks the result of ${call}.`,
    'Which result is the test written to protect?',
    'A test describes the behavior someone expects. You still need to run the test to learn what the code actually does.',
    `Which result does this test expect from ${call}?`,
    [String(other), String(value)],
    1,
    'Find the value the test compares the call against.',
    `The assertion compares ${call} with ${expected.raw}. That is the expected result.`,
  );
}

// A short circuit can stop a second check from running even when its value
// is unknowable. Ask only about evaluation, never what a called function does.
function shortCircuit(expr) {
  if (expr?.type !== 'LogicalExpression' || !['&&', '||'].includes(expr.operator)) return;
  const negated = expr.left.type === 'UnaryExpression' && expr.left.operator === '!';
  const left = name(negated ? expr.left.argument : expr.left);
  const call = expr.right.type === 'CallExpression';
  const right = name(call ? expr.right.callee : expr.right);
  if (!left || !right || left === right || left.length + right.length > 48) return;
  const either = expr.operator === '||';
  const condition = negated ? !either : either;
  return outcome(
    'Short circuits',
    `Checks ${left} before ${call ? 'calling' : 'reading'} ${right}.`,
    'Can the first check decide the whole expression?',
    'With ||, a true first check is enough. With &&, a false first check is enough. JavaScript skips the second check in either case.',
    `If ${left} counts as ${condition}, does this expression ${call ? 'call' : 'read'} ${right}?`,
    yesNo,
    1,
    `Find the value on the left of ${expr.operator}${negated ? ' after applying !' : ''}.`,
    `The left side counts as ${either}. That decides the result of ${expr.operator}, so JavaScript skips ${right}.`,
    7,
    options(
      left,
      [false, true].map((v) => [
        v ? 'True' : 'False',
        v === condition ? `Skips ${right}` : `${call ? 'Calls' : 'Reads'} ${right}`,
      ]),
    ),
  );
}

function script(text, tests, local) {
  if (!tests && local && text.includes('.includes(')) {
    const property = /^([$\w]+)\s*:\s*(.+),$/.exec(text);
    if (property && /^[$a-zA-Z_]/.test(property[1])) {
      const matched = membership(expressionOf(statement('(' + property[2] + ')')), property[1]);
      if (matched) return withTerm(matched, [property[2]]);
    }
  }
  if (!tests && text.includes('&&')) {
    const jsx = renderGuard(text);
    if (jsx) return jsx;
  }
  if (
    !/^(?:if\s*\(|(?:export\s+)?(?:const|let|var|return)\s+|(?:window\.)?localStorage\.setItem\(|assert\.|expect\(|[\w$.]+\s*=[^=>])/.test(
      text,
    )
  )
    return;
  const item = statement(text);
  if (!item) return;
  if (tests) return testQuestion(expressionOf(item), text);
  if (local && item.type === 'IfStatement') {
    const check = shortCircuit(item.test);
    if (check) return withTerm(check, [source(text, item.test)]);
  }
  if (item.type === 'IfStatement' && item.consequent.type === 'ReturnStatement')
    return withTerm(earlyReturn(item.test, item.consequent.argument), [
      source(text, item.test),
      source(text, item.consequent),
    ]);
  if (local && item.type === 'IfStatement' && !item.alternate) {
    const body = item.consequent;
    const only = body.type === 'BlockStatement' && body.body.length === 1 ? body.body[0] : body;
    const expr = only.type === 'ExpressionStatement' ? only.expression : null;
    const inner = expr?.type === 'AwaitExpression' ? expr.argument : expr;
    const call = inner?.type === 'CallExpression' ? inner : null;
    const guarded = call && guardedCall(item.test, call);
    if (guarded) return withTerm(guarded, [source(text, item.test), source(text, call.callee)]);
  }
  const decl = item.type === 'ExportNamedDeclaration' ? item.declaration : item;
  if (local) {
    const binding =
      decl?.type === 'VariableDeclaration' && decl.declarations.length === 1
        ? decl.declarations[0]
        : null;
    const expr =
      binding?.init || (item.type === 'ReturnStatement' ? item.argument : expressionOf(item));
    const play =
      recovery(expr) || (binding?.id?.type === 'Identifier' && membership(expr, binding.id.name));
    if (play) return withTerm(play, [source(text, expr)]);
  }
  if (decl?.type === 'VariableDeclaration' && decl.declarations.length === 1) {
    const init = decl.declarations[0].init;
    return withTerm(valueQuestion(init), [source(text, init)]);
  }
  if (item.type === 'ReturnStatement')
    return withTerm(valueQuestion(item.argument), [source(text, item.argument)]);
  const expr = expressionOf(item);
  const value = expr?.type === 'AssignmentExpression' && expr.operator === '=' ? expr.right : expr;
  return withTerm(valueQuestion(value), [source(text, value)]);
}

function media(text, local) {
  if (local && /^position:\s*relative\s*;$/i.test(text))
    return outcome(
      'Page layout',
      'Makes this box movable from its normal position.',
      'What happens to the space it started in?',
      'A relative offset moves the visible box while keeping its original space in the layout.',
      'If you move this box down 10 pixels with top, do the following boxes move down too?',
      yesNo,
      1,
      'Think about the original space the box occupies.',
      'The layout still uses the original position. The moved box can overlap the next one.',
      6,
      range('Move the box down (px)', 0, 30, 10, (n) => `Box moves ${n}px · Next box stays put`),
    );
  if (local && /^border:\s*[1-9]\d?px\s+solid\s+transparent\s*;$/i.test(text))
    return outcome(
      'Box size',
      'Gives this box a transparent border.',
      'How far does the clickable area reach?',
      'A border can take up space even when you cannot see it.',
      'On a clickable button with this rule, does a tap on the transparent border count?',
      yesNo,
      0,
      'The border is inside the edge of the button.',
      'The border is part of the button’s box. Transparency changes its appearance, and taps can still reach it.',
      6,
      options('Tap a plain button', [
        ['Inside', 'Hits the button'],
        ['On the border', 'Hits the button'],
        ['Outside', 'Misses the button'],
      ]),
    );
  if (/^pointer-events:\s*none\s*;$/i.test(text))
    return outcome(
      'Pointer events',
      'Changes how clicks reach elements underneath.',
      'Which element gets the click?',
      'An overlay can stay visible while the browser looks underneath it for a pointer target.',
      'A plain overlay with this rule covers a clickable button. Where does a click go?',
      ['The overlay', 'The button underneath'],
      1,
      'Think about what the value none disables.',
      'With pointer-events set to none, the overlay itself is skipped when the browser picks the target.',
      8,
      options('Click through a plain overlay', [
        ['Rule on', 'Button underneath gets the click'],
        ['Rule off', 'Overlay gets the click'],
      ]),
    );
  if (/^white-space:\s*nowrap\s*;$/i.test(text))
    return outcome(
      'Text wrapping',
      'Changes how text fits into a narrow space.',
      'What happens when the label runs out of room?',
      'Wrapping and clipping are separate decisions. A line can extend outside its box unless another rule hides the extra text.',
      'With this rule in effect, can a sentence wrap automatically at a space?',
      yesNo,
      1,
      'Look at the value of white-space.',
      'The nowrap value keeps the words on one line even when the box is narrow.',
      6,
      options('Text width compared with the box', [
        ['Fits', 'Stays on one line'],
        ['Too wide', 'Extends past the edge'],
      ]),
    );
  if (/^position:\s*absolute\s*;$/i.test(text))
    return outcome(
      'Page layout',
      'Changes where this element sits in the layout.',
      'Does the page leave room for this element?',
      'An absolutely positioned element can sit on top of nearby content.',
      'With this rule in effect, do the next elements in normal flow reserve room for this box?',
      yesNo,
      1,
      'Consider how a floating panel can overlap a page.',
      'Absolute positioning takes the box out of normal flow. Its neighbors lay out as if it occupied no space.',
      6,
      options('Position of the first box', [
        ['Absolute', 'Next box takes its place'],
        ['Static', 'Next box follows it'],
      ]),
    );
  const width = /^@media\s*\(\s*(max|min)-width\s*:\s*(\d{1,5})px\s*\)\s*\{/.exec(text);
  if (!width) return;
  const [, kind, n] = width;
  return outcome(
    'Responsive layouts',
    `Checks for a ${kind === 'max' ? 'maximum' : 'minimum'} width of ${n}px.`,
    'Which window sizes match this rule?',
    'The browser checks the width of the page in CSS pixels. The rules inside apply only while the media query matches.',
    `Does this media query match at exactly ${n} CSS pixels wide?`,
    yesNo,
    0,
    'Consider whether the limit itself is included.',
    `${kind}-width includes the boundary. A viewport exactly ${n}px wide qualifies.`,
    6,
    range('Window width (px)', Math.max(0, +n - 80), +n + 80, +n, (k) =>
      (kind === 'max' ? k <= +n : k >= +n) ? 'Rule applies' : 'Rule does not apply',
    ),
  );
}

function isScript(file) {
  return (
    ['JavaScript', 'TypeScript'].includes(file.lang) ||
    (!file.lang && /\.[cm]?[jt]sx?$/i.test(file.p))
  );
}

function boundaryPattern(file) {
  return file.lang === 'Python'
    ? colon
    : ['Go', 'Swift', 'Rust'].includes(file.lang)
      ? brace
      : isScript(file) || ['C', 'C++', 'C#', 'Java', 'PHP', 'Kotlin', 'Dart'].includes(file.lang)
        ? parens
        : null;
}

// Use exactly the same supported operators and language syntax in the
// request checklist and the interactive boundary exercise.
export function boundaryOf(file, text) {
  const pattern = boundaryPattern(file);
  return pattern && readTest(pattern, text);
}

export function questionFor(file, added, removed, local = false) {
  const js = isScript(file);
  const css = file.lang === 'CSS';
  const tests = file.area === 'tests';
  const python = file.lang === 'Python';
  const pattern = boundaryPattern(file);
  if ((!pattern && !css) || (tests && !js)) return null;
  const prior = removed.length === 1 && added.length === 1 ? removed[0].text.trim() : '';
  const before = new Set(removed.slice(0, 96).map((r) => r.text.trim()));
  let best = null;
  for (const [i, row] of added.slice(0, 96).entries()) {
    // Don't grade a prefix of a long line, a deletion, or a reindented copy.
    const text = row.text.trim();
    if (row.text.length >= 512 || before.has(text)) continue;
    let q = null;
    if (css) q = media(text, local);
    else if (!tests) q = boundary(text, prior, pattern) || (python && pythonValue(text));
    // The private review already selects a storyboard and its follow-ups.
    // A public prediction must never displace one of those citations.
    if (!q && js && !local && !tests) q = blockQuestion(added, i);
    if (
      !q &&
      js &&
      (/[?!<>=|]|\breturn\b|\.setItem\(|\.slice\(|\.includes\(|assert\.|expect\(/.test(text) ||
        (!local && /^if\s*\(/.test(text)))
    )
      q = script(text, tests, local);
    if (q && (!best || q.priority > best.priority)) best = { row, ...q };
  }
  return best;
}
