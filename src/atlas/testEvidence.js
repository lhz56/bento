// Read concrete expectations from one side of a patch. An assertion describes a
// contract, never an observed result. No test code, expressions or selectors run.
import { parse, tokenizer } from 'acorn';
import { hiddenRows } from './reviewSource.js';
import { guardFile, held } from './reviewPrivacy.js';
import {
  aliasesOf,
  compare,
  enclosing,
  messageCheck,
  pairedCheck,
  probe,
  sensitive,
  showLiteral,
  storyboard,
} from './testStory.js';
import { keyLabel, whenOf } from './storySteps.js';

export { keyLabel };

export const testPath = (p) =>
  /(?:^|\/)(?:__tests__|tests?|specs?|e2e|cypress|integration-tests)\/|(?:^|\/)(?:test_|spec_)|(?:[._-](?:test|spec|e2e)s?)\.[a-z]+$|(?:^|\/)scripts\/(?:check|smoke|test)[-.]/i.test(
    p,
  ) && !/(?:^|\/)(?:fixtures?|__mocks__|__snapshots__|node_modules|dist|vendor)\//i.test(p);

/** @type {import('acorn').Options} */
const options = { ecmaVersion: 2024, sourceType: 'module', allowAwaitOutsideFunction: true };
const compact = (s) => s.length <= 64 && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(s);
const ref = (s) => s?.type === 'Identifier' && s.name.length <= 40 && s.name;
const literal = (node) =>
  node?.type === 'Literal' &&
  (node.value === null ||
    typeof node.value === 'boolean' ||
    (typeof node.value === 'number' && Number.isFinite(node.value)) ||
    (typeof node.value === 'string' && compact(node.value)));
const field = (expr) => {
  if (ref(expr)) return expr.name;
  if (expr?.type !== 'MemberExpression' || expr.computed || !ref(expr.property)) return '';
  return ref(expr.object) ? expr.object.name + '.' + expr.property.name : '';
};
const string = (node) => (literal(node) && typeof node.value === 'string' ? node.value : null);
const invocation = (node) =>
  node?.type === 'CallExpression' && !node.optional && field(node.callee);
const at = (row, test) => {
  const expr = row.expr;
  if (invocation(expr) === test && expr.arguments.length === 1) return string(expr.arguments[0]);
  return null;
};

// Skip lines inside block comments, template literals and multiline strings, even
// in a fragment whose surrounding test function is outside the diff.
function scriptRows(rows) {
  const tokens = new Set();
  let offset = 0;
  const source = rows.map((r) => r.text).join('\n');
  try {
    for (const token of tokenizer(source, options)) tokens.add(token.start);
  } catch {
    // A partial expression or TypeScript syntax can end the readable prefix.
  }
  return rows.map((row) => {
    const text = row.text.trim();
    const start = offset + row.text.length - row.text.trimStart().length;
    offset += row.text.length + 1;
    const entry = { row, text, expr: null, binding: '' };
    if (
      text.length > 420 ||
      !tokens.has(start) ||
      !/^(?:await |const |assert\.|expect\()/.test(text)
    )
      return entry;
    try {
      const { body } = parse(text, options);
      if (body.length !== 1) return entry;
      const stmt = body[0];
      if (stmt.type === 'ExpressionStatement') {
        const e = stmt.expression;
        entry.expr = e.type === 'AwaitExpression' ? e.argument : e;
      } else if (
        stmt.type === 'VariableDeclaration' &&
        stmt.kind === 'const' &&
        stmt.declarations.length === 1
      ) {
        const [decl] = stmt.declarations;
        if (decl.id.type === 'Identifier' && ref(decl.id)) {
          entry.binding = decl.id.name;
          entry.expr = decl.init;
        }
      }
    } catch {
      // Only complete, single-statement examples qualify.
    }
    return entry;
  });
}

function assertion(expr) {
  const name = invocation(expr);
  if (
    /^assert\.(?:strictEqual|equal|deepEqual|deepStrictEqual)$/.test(name) &&
    expr.arguments.length === 2
  )
    return expr.arguments;
  const member = expr?.callee;
  if (
    !member?.computed &&
    !expr?.optional &&
    invocation(member?.object) === 'expect' &&
    member.object.arguments.length === 1 &&
    /^(?:toBe|toEqual|toStrictEqual)$/.test(ref(member.property)) &&
    expr.arguments.length === 1
  )
    return [member.object.arguments[0], expr.arguments[0]];
  return [];
}

// Tiers order the opening of a local review: 1 is a before and after pair of
// expectations, 2 a complete scenario or a stated expectation, 5 a single
// literal check. Code questions use 3 to 6 (see pullWalk.js).
function example(row, what, quiz, priority, play = null, extra = null, tier = 5) {
  return {
    line: row.now,
    side: 'after',
    what,
    check: 'Which result is this test asking for?',
    concept: 'Regression tests',
    lesson:
      'This is the expectation written into the test. Check the code it exercises and run the test in your own environment to confirm it.',
    priority,
    behavior: true,
    quiz,
    play,
    extra,
    tier,
  };
}

// A UI test types into one field and another, then explicitly checks the
// original value. Both fills and the check must use literal, distinct targets.
function input(node, method) {
  if (node?.type === 'AwaitExpression') node = node.argument;
  const member = node?.callee;
  if (member?.computed || ref(member?.property) !== method || node.optional) return;
  const get = member.object;
  if (!/^(?:at|locator|(?:page|p)\.locator)$/.test(invocation(get)) || get.arguments.length !== 1)
    return;
  const key = string(get.arguments[0]);
  if (key && node.arguments.length === Number(method === 'fill'))
    return { key: invocation(get) + ':' + key, value: string(node.arguments[0]) };
}
function retained(rows, i, actual, wanted) {
  const target = input(actual, 'inputValue');
  const value = string(wanted);
  if (!target || !value) return;
  let other;
  for (let j = i - 1; j >= Math.max(0, i - 16); j--) {
    const entry = rows[j];
    if (!entry.text || entry.text.startsWith('//')) continue;
    if (!entry.expr || !/^(?:await |assert\.|expect\()/.test(entry.text)) break;
    // Another field's text is shown too, so a secret anywhere ends the example.
    if (sensitive(entry.text) || held(entry.row)) return;
    const fill = input(entry.expr, 'fill');
    if (!fill) continue;
    if (!fill.value) break;
    if (target.key !== fill.key) {
      other ||= { ...fill, line: entry.row.now };
      continue;
    }
    if (!other || value !== fill.value || value === other.value) break;
    const result = example(
      rows[i].row,
      'Switching fields without losing a draft',
      {
        ask: `You enter “${value}”, then type in another field. What does the test expect when you return to the first one?`,
        choices: ['The other field’s text', 'The original draft', 'An empty field'],
        correct: 1,
        hint: 'Compare the selector in inputValue() with the two fields above it.',
        why: `The first field is checked against “${value}” after the second edit. Losing that draft would fail the check.`,
        evidence: entry.row.now,
      },
      16,
      {
        field: 'If the first field contains…',
        cases: [
          ['Original draft', 'Matches the expected text'],
          ['Second entry', 'Would fail the check'],
          ['Nothing', 'Would fail the check'],
        ],
      },
      other.line,
      2,
    );
    return { ...result, inputText: value };
  }
}

// Read the two choices, the action and two distinct expected status messages
// together. A bare :has-text selector elsewhere is not a result.
function selection(entry, side) {
  const e = entry?.expr;
  const method = e?.callee;
  if (method?.computed || ref(method?.property) !== 'selectOption' || e.arguments.length !== 1)
    return;
  const target = method.object;
  const key = invocation(target);
  const option = string(e.arguments[0]);
  if (key && key.endsWith('.' + side) && !target.arguments.length && option)
    return { group: key.split('.')[0], option };
}
const status = (row) => /:has-text\("([^"\n]{1,48})"\)$/.exec(at(row, 'wait'))?.[1];
function feedback(rows, i) {
  if (i < 3 || i + 3 >= rows.length) return;
  if (rows.slice(i - 3, i + 4).some((e) => sensitive(e.text) || held(e.row))) return;
  const a = selection(rows[i - 3], 'first');
  const b = selection(rows[i - 2], 'last');
  const next = selection(rows[i + 1], 'first');
  if (
    !a ||
    a.group !== b?.group ||
    a.group !== next?.group ||
    a.option !== b.option ||
    a.option === next.option
  )
    return;
  const action = at(rows[i - 1], 'click');
  const result = status(rows[i]),
    later = status(rows[i + 3]);
  if (!action || action !== at(rows[i + 2], 'click') || !result || !later || result === later)
    return;
  const note = example(
    rows[i].row,
    'Two choices, two different outcomes',
    {
      ask: `Select “${a.option}” for both cases. Which message does the test look for first?`,
      choices: [later, result],
      correct: 1,
      hint: 'Read the first check after the click, before the selection changes.',
      why: `“${result}” comes first. Changing the first answer to “${next.option}” leads to the check for “${later}”.`,
      evidence: rows[i - 3].row.now,
    },
    16,
    {
      field: 'First choice · second stays “' + b.option + '”',
      cases: [
        [a.option, 'Expects “' + result + '”'],
        [next.option, 'Expects “' + later + '”'],
      ],
    },
    rows[i - 2].row.now,
    2,
  );
  return { ...note, messages: [result, later] };
}

// Some tests deliberately return a previously named object. Tie that value to
// the nearby setup, even when the object has no literal representation.
function sameValue(rows, i, actual, expected) {
  const output = ref(expected);
  const fn = invocation(actual);
  if (
    !fn ||
    !output ||
    !actual.arguments.some((a) => ref(a) === output) ||
    !actual.arguments.every((a) => literal(a) || ref(a)) ||
    actual.arguments.length > 4
  )
    return;
  for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
    const init = rows[j];
    if (!init.expr) break;
    if (init.binding !== output) continue;
    if (sensitive(init.text) || held(init.row)) return;
    if (!invocation(init.expr) || !init.expr.arguments.every(literal)) return;
    const call = rows[i].text.slice(actual.start, actual.end);
    const setup = init.text.slice(init.expr.start, init.expr.end);
    if (!compact(call) || !compact(setup)) return;
    // A relative date only makes sense in an actual scheduling test.
    const when =
      output.toLowerCase() === 'tomorrow' &&
      /(?:practice|review|recall|schedule)/i.test(fn) &&
      rows.slice(i + 1, i + 6).some((e) => /\bdue:\s*\d+/.test(e.text)) &&
      init.expr.arguments.some(
        (a) => typeof a.value === 'number' && actual.arguments.some((b) => b.value === a.value),
      ) &&
      actual.arguments.at(-1).value === true;
    const result = example(
      rows[i].row,
      when ? 'Trying again on the same day' : `Which value should ${fn} give back?`,
      {
        ask: when
          ? `The test schedules a review for ${output}, then tries again on the same day. What should happen to that schedule?`
          : `After ${setup}, what does the test expect ${call} to return?`,
        choices: when
          ? ['Clear the schedule', `Keep it for ${output}`]
          : [`The value named ${output}`, 'A missing value'],
        correct: when ? 1 : 0,
        evidence: init.row.now,
        why: `The assertion compares ${call} with ${output}, the value created on line ${init.row.now}.`,
        hint: 'Check the second argument of the assertion.',
      },
      when ? 15 : 9,
      when
        ? {
            field: 'If a retry…',
            cases: [
              ['Keeps the date', 'Matches the test’s expectation for tomorrow'],
              ['Clears the date', 'Loses the scheduled review'],
            ],
          }
        : null,
      null,
      when ? 2 : 5,
    );
    return { ...result, symbol: fn };
  }
}

const render = (value) => JSON.stringify(value);
function concrete(entry, actual, expected) {
  const fn = invocation(actual);
  if (
    !fn ||
    !actual.arguments.length ||
    !literal(expected) ||
    actual.arguments.length > 4 ||
    !actual.arguments.every(literal)
  )
    return;
  const call = entry.text.slice(actual.start, actual.end);
  if (
    !compact(call) ||
    /^(?:assert|expect|Number|String|Boolean|JSON|Object|Array|Math)\b/.test(fn)
  )
    return;
  const value = render(expected.value);
  return { row: entry.row, fn, call, value };
}
function pytest(rows, changed, hidden) {
  const items = [];
  let quoted = '';
  const arg = String.raw`(?:True|False|None|-?\d{1,9}|'[^'\\\n]{0,36}'|"[^"\\\n]{0,36}")`;
  const pattern = new RegExp(
    `^assert\\s+(([\\w.]+)\\(\\s*(?:${arg}(?:,\\s*${arg}){0,3})?\\s*\\))\\s*(?:==|is(?=\\s+(?:True|False|None)\\b))\\s*(${arg})\\s*$`,
  );
  for (const row of rows) {
    const s = row.text.trim();
    if (s.startsWith('#')) continue;
    if (quoted || /'''|"""/.test(s)) {
      for (const [q] of s.matchAll(/'''|"""/g)) quoted = !quoted ? q : quoted === q ? '' : quoted;
      continue;
    }
    const match = changed(row) && !hidden.has(row) && pattern.exec(s);
    if (
      match &&
      !sensitive(s) &&
      !enclosing(rows, row) &&
      /^[A-Za-z_]\w*(?:\.\w+)*$/.test(match[2]) &&
      compact(match[1]) &&
      compact(match[3])
    )
      items.push({ row, fn: match[2], call: match[1], value: match[3] });
  }
  return items;
}

function prediction(a, b) {
  const { call, fn, value, row } = a;
  const opposite = { true: 'false', false: 'true', True: 'False', False: 'True' };
  const other =
    b?.value ??
    (Object.hasOwn(opposite, value) ? opposite[value] : null) ??
    (/^-?\d{1,9}$/.test(value)
      ? String(+value + 1)
      : value === 'null' || value === 'None'
        ? '0'
        : value === '""' || value === "''"
          ? '“ok”'
          : 'An empty string');
  const choices = [other, value];
  const ask = `What result does this test expect for ${call}?`;
  const play = b
    ? {
        field: 'Expected results in the test',
        cases: [
          [call, value],
          [b.call, b.value],
        ],
      }
    : {
        field: 'Try a result for ' + call,
        cases: [
          [value, 'The value in this assertion'],
          [other, 'A different value'],
        ],
      };
  const result = example(
    row,
    b ? `How ${fn} handles two inputs` : `The expected result of ${fn}`,
    {
      ask,
      choices,
      correct: 1,
      why:
        `The test checks ${call} against ${value}.` +
        (b ? ` For ${b.call} it expects ${b.value}.` : ''),
      hint: 'Read the value on the other side of the comparison.',
      ...(b ? { evidence: b.row.now } : {}),
    },
    b ? 12 : 6,
    play,
    null,
    b ? 2 : 5,
  );
  return { ...result, symbol: fn };
}

// The same check with a new expected value. Both sides are real lines, so
// both choices come from the patch and neither is invented.
function pairedNote({ before, after }) {
  const was = showLiteral(before.expected);
  const now = showLiteral(after.expected);
  const note = example(
    after.row,
    `Changes what the test expects from ${after.actual}.`,
    {
      ask: `What does the test expect from ${after.actual} now?`,
      choices: [was, now],
      correct: 1,
      hint: 'Both lines run the same check. The line marked + holds the new expectation.',
      why: `Line ${after.row.now} now expects ${now}. Before this change, line ${before.row.old} expected ${was}.`,
    },
    30,
    null,
    null,
    1,
  );
  return {
    ...note,
    check: 'Which result does the test expect now?',
    lesson:
      'The check stayed the same and only its expected result changed, so the test now asks for a different behavior. Run it in your own environment to see the actual result.',
    kind: 'paired',
    pair: {
      actual: after.actual,
      before: { line: before.row.old, value: was },
      after: { line: after.row.now, value: now },
      message: after.message || null,
    },
    priorLine: before.row.old,
    symbol: /^([A-Za-z_$][\w$]*)\(/.exec(after.actual)?.[1],
  };
}

// A field gets text, other steps happen, the test reads the field. The title
// asks what the test predicts in plain words, from the first step a person
// takes. The last step stays hidden until a prediction, so the question
// doesn't answer itself.
function storyNote(story) {
  const [fill] = story.frames;
  const check = story.frames.at(-1);
  const typed = story.start === 'fill';
  const turn = whenOf(story.frames.find((f) => f.role === 'act'));
  const subject = typed ? 'typed text' : 'the text in the field';
  const note = example(
    check.row,
    `What happens to ${subject} ${turn}?`,
    {
      ask: `After these steps, is the ${typed ? 'typed ' : ''}text still there?`,
      choices: ['Yes, it’s still there', 'No, it’s gone'],
      correct: 0,
      hint: 'Open the last step. It reads the field and compares it with the text from the first step.',
      why: `Line ${check.row.now} expects the field to read “${story.value}”, the text ${typed ? 'typed' : 'checked'} on line ${fill.row.now}. Bento didn’t run the test.`,
    },
    typed ? 22 : 20,
    null,
    fill.row.now,
    2,
  );
  return {
    ...note,
    check: 'Is the typed text still there at the end?',
    lesson:
      'Each step is a line in the test. Lines Bento can’t put into words are listed as written under the steps. The last line states what the test expects to find.',
    kind: 'storyboard',
    effect: `The test expects ${subject} to stay ${turn}.`,
    story,
    inputText: story.value,
  };
}

// The author's own message states the expectation. The comparison next to it
// is what the check actually tests. Only the literal is used in the example.
function claimNote(claim) {
  const near = probe(claim);
  if (!near) return null;
  const met = compare[claim.op](near.value, claim.expected.value);
  const kept = compare[claim.op](claim.expected.value, claim.expected.value);
  const rule = `${claim.subject} ${claim.op} ${claim.expected.raw}`;
  const note = example(
    claim.row,
    `“${claim.message}”`,
    {
      ask: `If ${claim.subject} were ${near.raw} here, would this check be met?`,
      choices: ['Yes', 'No'],
      correct: met ? 0 : 1,
      hint: `Put ${near.raw} into ${rule}.`,
      why: `${near.raw} ${claim.op} ${claim.expected.raw} is ${met}, so the check is ${met ? 'met' : 'not met'}. The test describes this check as “${claim.message}”.`,
    },
    18,
    {
      field: `Try a value for ${claim.subject}`,
      cases: [
        [`${claim.expected.raw}`, kept ? 'Check met' : 'Check not met'],
        [`${near.raw}`, met ? 'Check met' : 'Check not met'],
      ],
    },
    null,
    2,
  );
  return {
    ...note,
    check: `Would ${near.raw} meet this check?`,
    lesson:
      'The message is the author’s description of what should happen. The comparison is what the test actually checks. Bento didn’t run it.',
    kind: 'message',
    claim: {
      subject: claim.subject,
      op: claim.op,
      expected: claim.expected.raw,
      message: claim.message,
      helper: claim.helper,
    },
    messages: [claim.message],
  };
}

// Names declared anywhere in the file's patch, never inside a comment,
// string or template.
const aliasCache = new WeakMap();
function aliasesFor(file, hunks) {
  if (!aliasCache.has(file)) {
    const hidden = new Set(hunks.flatMap((h) => [...hiddenRows(file, h)]));
    const rows = hunks.flatMap((h) => h.rows.filter((r) => r.now != null));
    aliasCache.set(file, aliasesOf(rows, hidden));
  }
  return aliasCache.get(file);
}

export function testEvidence(file, hunk, hunks = [hunk]) {
  if (!testPath(file.p) || file.lock || file.asset || !hunk.plus) return;
  // A line that holds a password, key or token never becomes evidence.
  guardFile(file, hunks);
  const rows = hunk.rows.filter((r) => r.now != null).slice(0, 600);
  const prior = new Set(hunk.rows.filter((r) => r.sign === '-').map((r) => r.text.trim()));
  const changed = (r) =>
    r.sign === '+' && r.text.length < 420 && !prior.has(r.text.trim()) && !held(r);
  const py = /\.pyw?$/i.test(file.p);
  if (!py && !/\.[cm]?[jt]sx?$/i.test(file.p)) return;
  const hidden = hiddenRows(file, hunk);
  const direct = py ? pytest(rows, changed, hidden) : [];
  const entries = py ? [] : scriptRows(rows);
  let best;
  const offer = (note) => {
    if (note && (!best || note.priority > best.priority)) best = note;
  };
  const pair = pairedCheck({ rows: hunk.rows.slice(0, 900) }, hidden, py);
  if (pair) offer(pairedNote(pair));
  if (!py) {
    const story = storyboard(rows, hidden, aliasesFor(file, hunks), changed);
    if (story) offer(storyNote(story));
    const claim = messageCheck(rows, hidden, changed);
    if (claim) offer(claimNote(claim));
  }
  for (const [i, entry] of entries.entries()) {
    if (!entry.expr || entry.binding || !changed(entry.row)) continue;
    // A check in a skipped, conditional or commented block, or one that shows
    // a secret, states nothing a review can lead with.
    if (hidden.has(entry.row) || sensitive(entry.text) || enclosing(rows, entry.row)) continue;
    if (invocation(entry.expr) === 'wait') offer(feedback(entries, i));
    const [actual, expected] = assertion(entry.expr);
    if (!actual || !expected) continue;
    offer(retained(entries, i, actual, expected));
    offer(sameValue(entries, i, actual, expected));
    const test = concrete(entry, actual, expected);
    if (test) direct.push(test);
  }
  for (const [i, a] of direct.entries()) {
    const b = direct[i + 1];
    // Two adjacent checks in the same block. Separate tests can set up very
    // different states even when they happen to call the same function.
    const pair =
      b && b.fn === a.fn && b.row.now === a.row.now + 1 && b.call !== a.call && a.value !== b.value;
    offer(prediction(a, pair ? b : null));
  }
  // The opening can only ask one question. The checklist must still see the
  // other active, changed assertions, including a changed expected value.
  if (best && direct.length) Object.assign(best, { examples: direct });
  return best;
}
