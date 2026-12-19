// Exercise the private review with patches from unrelated example projects.
import assert from 'node:assert/strict';
import test from 'node:test';
import core from '../electron/atlas-core.cjs';
import { hunksOf, walkthrough } from '../src/atlas/pullWalk.js';
import { quickReview } from '../src/atlas/quickReview.js';
import { impactList } from '../src/atlas/reviewImpact.js';
import { comparePrompt, resultLabel, requests, MAX_REQUESTS } from '../src/atlas/reviewPrompt.js';
import { followUps } from '../src/atlas/reviewFollowups.js';
import { storyOf } from '../src/atlas/reviewStory.js';
import { reviewExample, correctedExample } from '../src/atlas/reviewExample.js';
import { fixDraft, privateDraft, reviewAgain, snapshotOf } from '../src/atlas/reviewFix.js';
import { matchingEdit, reviewIndex } from '../src/atlas/reviewEvidence.js';
import { testEvidence } from '../src/atlas/testEvidence.js';

function change(p, after, before = '') {
  const left = before ? before.split('\n') : [];
  const right = after ? after.split('\n') : [];
  const lines = [...left.map((r) => '-' + r), ...right.map((r) => '+' + r)];
  return {
    p,
    ...core.fileKind(p),
    status: !after ? 'removed' : !before ? 'added' : 'modified',
    minus: left.length,
    plus: right.length,
    patch: `@@ -1,${left.length} +1,${right.length} @@\n` + lines.join('\n'),
  };
}
const open = (...files) => walkthrough(files, { local: true }).steps;
const style = change('styles/popup.css', 'pointer-events: none;');
function first(...files) {
  const steps = open(...files);
  const focus = quickReview(steps);
  const { note, file, hunk } = steps[focus.at];
  assert.ok(focus.proof.every((r) => hunk.rows.includes(r)));
  return { ...focus, file, note };
}
const fromTest = (text, p = 'test/cart.test.ts', old = '') => {
  const f = change(p, text, old);
  return testEvidence(f, hunksOf(f.patch)[0]);
};

test('the opening explains a draft surviving two edits and points to all three lines', () => {
  const fields = change(
    'scripts/check-order.mjs',
    [
      "await at('.gift').fill('Happy birthday');",
      "await click('.payment');",
      "await at('.message').fill('Ring twice');",
      "await click('.details');",
      "assert.equal(await at('.gift').inputValue(), 'Happy birthday');",
    ].join('\n'),
  );
  const { file, proof, note } = first(style, fields);
  assert.equal(file.p, fields.p);
  assert.match(note.quiz.ask, /Happy birthday/);
  assert.deepEqual(
    proof.map((r) => r.now),
    [1, 3, 5],
  );
  assert.equal(note.quiz.choices[note.quiz.correct], 'The original draft');
  assert.equal(note.play.cases.length, 3);
  assert.equal(first(style).note.concept, 'Pointer events');
});

test('two UI attempts stay together, with the right messages and action', () => {
  const source = [
    "await picks.first().selectOption('Ship');",
    "await picks.last().selectOption('Ship');",
    "await click('.confirm');",
    `await wait('.status:has-text("Out of stock")');`,
    "await picks.first().selectOption('Pick up');",
    "await click('.confirm');",
    `await wait('.status:has-text("Ready")');`,
  ].join('\n');
  const note = fromTest(source);
  assert.equal(note.quiz.choices[note.quiz.correct], 'Out of stock');
  assert.deepEqual(note.play.cases, [
    ['Ship', 'Expects “Out of stock”'],
    ['Pick up', 'Expects “Ready”'],
  ]);
  assert.equal(fromTest(source.replace('picks.last', 'other.last')), undefined);
  assert.equal(fromTest(source.replace('.confirm', '.other')), undefined);
  assert.equal(fromTest(source.replace('Ready', 'Out of stock')), undefined);
});

test('a same-day expectation refers back to its setup, and no unrelated date is inferred', () => {
  const text = [
    'const tomorrow = missed(null, 71);',
    'assert.deepEqual(missed(tomorrow, 72), tomorrow);',
    'assert.equal(review(tomorrow, 71, true), tomorrow);',
    'assert.deepEqual(next, { due: 74 });',
  ].join('\n');
  const note = fromTest(text);
  assert.equal(note.line, 3);
  assert.equal(note.quiz.evidence, 1);
  assert.match(note.quiz.ask, /same day/);
  assert.doesNotMatch(fromTest(text.replace('71, true', '72, true')).quiz.ask, /same day/);
});

test('only complete, changed assertions become examples for JavaScript, TypeScript and Python', () => {
  for (const [p, source] of [
    ['fees.test.ts', 'expect(charge(19)).toBe(3);\nexpect(charge(20)).toBe(0);'],
    ['tests/orders.js', 'assert.equal(charge(19), 3);\nassert.strictEqual(charge(20), 0);'],
    ['test_orders.py', 'assert charge(19) == 3\nassert charge(20) == 0'],
  ]) {
    const { proof, note } = first(style, change(p, source));
    assert.equal(note.behavior, true);
    assert.deepEqual(note.play.cases, [
      ['charge(19)', '3'],
      ['charge(20)', '0'],
    ]);
    assert.deepEqual(
      proof.map((r) => r.now),
      [1, 2],
    );
    assert.equal(note.quiz.choices[note.quiz.correct], '3');
    assert.equal(fromTest(source, p, source), undefined);
  }
  for (const source of [
    '/*\nassert.equal(put(5), 8);\n*/',
    'const text = `hello\nassert.equal(put(5), 8);\n`;',
    'assert.equal(put(5), other());',
    'expect(put(n)).not.toBe(1);',
    'assert.equal(put(5),8); run();',
    'expect(put(5)).toBe(8) || skip();',
    'assert.equal(put(5), 3 + 5);',
    'assert.equal(put(5), /x/);',
    'assert.equal(put(5), 8'.padEnd(500) + ');',
  ])
    assert.equal(fromTest(source), undefined, source);
  assert.equal(fromTest('assert.equal(put(5), 8);', 'lib/fees.js'), undefined);
  assert.equal(fromTest('assert.equal(put(5), 8);', 'test/fixtures/demo.js'), undefined);
  assert.equal(fromTest('"""\nassert add(2) == 4\n"""', 'test_adding.py'), undefined);
  assert.equal(fromTest('assert add(2) == 4 and False', 'test_adding.py'), undefined);
  assert.equal(fromTest('assert add(2) is 4', 'test_adding.py'), undefined);
  assert.equal(fromTest('assert works(2) is True', 'test_adding.py').examples[0].value, 'True');
});

const shipping = change(
  'src/shipping.js',
  'if (total >= 80) return 0;',
  'if (total >= 70) return 0;',
);
const question = (text, ...files) => comparePrompt(reviewIndex(open(...files)), text).items;

test('a request keeps quoted labels, decimals, bullets and distinct actions intact', () => {
  const input =
    '1. Change the button to “Save and send”.\n- Raise shipping to $7.25 and add a test.\n• Keep profile.ts unchanged';
  assert.deepEqual(requests(input).items, [
    'Change the button to “Save and send”',
    'Raise shipping to $7.25',
    'add a test',
    'Keep profile.ts unchanged',
  ]);
  assert.deepEqual(requests("Add 'Yes, please' and remove `Old; copy`.").items, [
    "Add 'Yes, please'",
    'remove `Old; copy`',
  ]);
  assert.equal(requests('  ').items.length, 0);
  const many = requests('Add a link.\n'.repeat(34));
  assert.equal(many.items.length, MAX_REQUESTS);
  assert.ok(many.overflow);
});

test('numeric claims require a complete matching condition and preserve the real source side', () => {
  const items = question(
    'Raise the free shipping minimum from $70 to $80. Make shipping free above $80. Give free shipping at $90 or more. Add email receipts. Never send payment details.',
    shipping,
  );
  assert.deepEqual(
    items.map((r) => r.state),
    ['match', 'conflict', 'conflict', 'missing', 'check'],
  );
  assert.deepEqual(items[0].refs, [
    { p: 'src/shipping.js', at: 0, line: 1, old: false, text: 'if (total >= 80) return 0;' },
  ]);
  assert.match(items[1].detail, /> 80/);
  assert.equal(
    question('Set MAX_RETRIES to 3', change('config.js', 'const MAX_RETRIES = 2;'))[0].state,
    'conflict',
  );
  assert.equal(
    question('Mark it full at 25 seats or more', change('seats.py', 'if seats >= 25:'))[0].state,
    'match',
  );
  for (const s of [
    'if (total >= 80 && member) return 0;',
    'const text="if (total >= 80)";',
    '// if (total >= 80) return 0;',
    '/*\nif (total >= 80) return 0;\n*/',
    'const example = `Example\nif (total >= 80) return 0;\n`;',
    'if (total >= 080) return 0;',
    'if (true >= 80) return 0;',
  ]) {
    assert.notEqual(
      question('Set the free shipping minimum to 80', change('shipping.js', s))[0].state,
      'match',
      s,
    );
  }
  const py = change('shipping.py', '"""\nif total >= 80:\n    return 0\n"""');
  assert.notEqual(question('Set the free shipping minimum to 80', py)[0].state, 'match');
  assert.equal(first(py).note.quiz, null);
  const ambiguous = question(
    'Shipping minimum 80',
    change('shipping.js', 'if (total >= 80) return 0;\nif (weight >= 50) return 1;'),
  );
  assert.equal(ambiguous[0].state, 'check');
});

test('a shared number cannot verify the wrong field, units or return value', () => {
  const goal = 'Make shipping free on orders of $80 or more.';
  for (const line of [
    'if (weight >= 80) return 0;',
    'if (shippingWeight >= 80) return 0;',
    'if (totalWeight >= 80) return 0;',
    'if (orderTotalCents >= 80) return 0;',
    'if (total >= 80) return false;',
    'if (total >= 80) return 5; // shipping',
    'if (eligible && total >= 80) return 0;',
    'if (total >= 80 && eligible) return 0;',
  ])
    assert.equal(question(goal, change('shipping.js', line))[0].state, 'check', line);
  for (const [request, name, text] of [
    ['Set the timeout to 30 seconds', 'api.ts', 'const TIMEOUT_MS = 30;'],
    ['Sign out after 15 minutes', 'auth.js', 'const signOutAfterSeconds = 15;'],
    ['Set the checkout timeout to 30 seconds', 'checkout.ts', 'const paymentTermsDays = 30;'],
    ['Set max retries to 3', 'retry.js', 'const MAX_USERS = 3;'],
  ])
    assert.equal(question(request, change(name, text))[0].state, 'check', text);
  const [seconds] = question(
    'Set timeout to 30 seconds',
    change('api.js', 'const TIMEOUT_SECONDS = 30;'),
  );
  assert.equal(seconds.state, 'match');
  const [timeout] = question(
    'Set timeout to 30 seconds',
    change('api.js', 'const TIMEOUT_MS = 30;'),
  );
  assert.match(timeout.detail, /seconds.*milliseconds/);
  assert.equal(
    question(goal, change('shipping.js', 'if (total >= 80) return 0; // free'))[0].state,
    'match',
  );
});

test('a guard may reject the opposite case first without contradicting the request', () => {
  for (const [request, path, code] of [
    ['Allow a maximum of 10 seats.', 'seats.js', 'if (seats > 10) return false;'],
    ['Allow entry above age 21.', 'entry.ts', 'if (age <= 21) return false;'],
    ['Allow entry below age 18.', 'entry.py', 'if age >= 18: return False'],
    ['Give free shipping at $80 or more.', 'shipping.js', 'if (total < 80) return 5;\nreturn 0;'],
  ]) {
    const [result] = question(request, change(path, code));
    assert.equal(result.state, 'check', request);
    assert.match(result.detail, /opposite case/);
  }
  // A strict boundary is still a real difference from an inclusive one.
  assert.equal(
    question('Allow a maximum of 10 seats.', change('seats.js', 'if (seats < 10) return true;'))[0]
      .state,
    'conflict',
  );
});

test('a matching cutoff alone cannot prove free shipping', () => {
  const ask = 'Make shipping free on orders of $80 or more.';
  const read = (s, p = 'shipping.js') => question(ask, change(p, s))[0];
  for (const body of [
    'return FEE;',
    'return 0 + surcharge;',
    'return 0 /* introductory price */ + 5;',
    'return 0\n  + 5;',
    'return\n0;',
    '{ log(); return 0; }',
    '{ if (member) return 0; }',
    '{',
    '\n  markAsEligible();',
  ]) {
    const result = read('if (total >= 80) ' + body);
    assert.equal(result.state, 'check', body);
    assert.doesNotMatch(result.detail, /surcharge|FEE|markAsEligible/);
  }
  for (const [file, form, line] of [
    ['shipping.ts', 'if (total >= 80) { return FEE; }', 1],
    ['shipping.js', 'if (total >= 80) {\n  return FEE;\n}', 2],
    ['shipping.js', 'if (total >= 80)\n  return FEE;', 2],
    ['shipping.js', 'if (total >= 80)\n{\n  return FEE;\n}', 3],
    ['shipping.py', 'if total >= 80:\n    return FEE', 2],
  ]) {
    for (const fee of ['0', '5']) {
      const result = read(form.replace('FEE', fee), file);
      assert.equal(result.state, fee === '0' ? 'match' : 'check', form);
      assert.match(result.detail, new RegExp('returns ' + fee));
      assert.deepEqual(
        result.refs.map((r) => r.line),
        line === 1 ? [1] : [1, line],
      );
      assert.ok(result.refs.every((r) => !r.old));
    }
  }
  assert.equal(read('if total >= 80:\nreturn 0', 'shipping.py').state, 'check');
  assert.equal(
    read('if (total >= 80) {\n  return 0;\n}\nif (total >= 80) return 5;').state,
    'check',
  );
  assert.equal(read('if (total >= 80) { return 0; }', 'other.js').state, 'missing');
});

test('the fee comes from the current side of the same hunk, even on a context line', () => {
  const checkout = (body) => ({
    ...shipping,
    patch: '@@ -1,5 +1,5 @@\n-  if (total >= 70) {\n+  if (total >= 80) {\n' + body,
  });
  const prompt = 'Give free delivery at $80 or more.';
  for (const body of ['     return 5;\n   }', '-    return 0;\n+    return 5;\n   }']) {
    const [result] = question(prompt, checkout(body));
    assert.equal(result.state, 'check');
    assert.match(result.detail, /returns 5/);
    assert.equal(result.refs[1].line, 2);
    assert.ok(!result.refs[1].old);
  }
  assert.notEqual(question(prompt, checkout('@@ -28,1 +28,1 @@\n+return 0;'))[0].state, 'match');
});

test('comments and partial labels do not count as exact changes', () => {
  const goal = 'Show a “Sign in” button.';
  for (const [p, text] of [
    ['login.ts', 'const x = true; // Sign in button'],
    ['account.js', 'let y = false; /* Sign in button */'],
    ['view.py', 'enabled = True # Sign in button'],
  ])
    assert.equal(question(goal, change(p, text))[0].state, 'missing');
  const prior = change(
    'account.js',
    "const link = 'Sign in'; // renamed",
    "const link = 'Sign in';",
  );
  assert.equal(question(goal, prior)[0].state, 'missing');
  const url = change('links.js', "const href = 'https://example.invalid/ok'; // primary");
  assert.equal(question('Use “https://example.invalid/ok”.', url)[0].state, 'related');
  assert.equal(question(goal, change('label.jsx', "label='Sign in later'"))[0].state, 'check');
  const both = change('label.jsx', "label='Sign in later'\nbutton='Sign in'");
  assert.equal(question(goal, both)[0].refs[0].line, 2);
});

test('prompt checks separate changed tests, weak clues, restrictions and removed lines', () => {
  const title = change(
    'src/button.jsx',
    '<button>Order now</button>',
    '<button>Old order</button>',
  );
  const checked = change('test/cart.test.js', 'assert.equal(shipping(80), 0);');
  const docs = change('README.md', 'Send email receipts. Add dark mode.');
  const testOnly = question('Make shipping free at 80 or more', checked)[0];
  assert.equal(testOnly.state, 'tests');
  const goal = question('Add shipping tests', checked, shipping)[0];
  assert.equal(goal.state, 'related');
  assert.equal(goal.refs[0].p, checked.p);
  const [deleted] = question('Remove “Old order”', title);
  assert.equal(deleted.refs[0].old, true);
  assert.equal(deleted.state, 'related');
  assert.equal(question('Do not display “Order now”', title)[0].state, 'check');
  assert.equal(question('Add a copy button', title)[0].state, 'missing');
  assert.equal(
    question('Add dark mode', docs, change('home.js', 'setMode(view);'))[0].state,
    'missing',
  );
  assert.equal(question('Send email receipts', docs)[0].state, 'missing');
  const truncated = comparePrompt(
    reviewIndex(open({ ...shipping, clipped: true })),
    'Add tracking',
  );
  assert.equal(truncated.partial, true);
  assert.match(truncated.items[0].detail, /part Bento could read/);
});

const fee = {
  ...shipping,
  patch:
    '@@ -1,4 +1,4 @@\n export function shipping(total) {\n-  if (total >= 70) return 0;\n+  if (total >= 80) return 0;\n   return 5;\n }',
};
function shippingTest(p, body, target = './shipping.js', before = '') {
  const header = "import { shipping } from '" + target + "';\n";
  return change(p, header + body, before && header + before);
}
test('a potential stale expectation links a changed function to the exact case, with a safe simulation', () => {
  const checks = shippingTest(
    'tests/delivery.test.js',
    'assert.equal(shipping(60),5);\nassert.equal(shipping(75),0);',
    '../src/shipping.js',
  );
  const steps = open(style, fee, checks);
  const [risk] = impactList(steps, quickReview(steps), {
    rows: [{ target: fee.p, users: ['src/checkout.js'], tests: [] }],
  });
  assert.equal(risk.file.p, fee.p);
  assert.equal(risk.links[0].users[0], 'src/checkout.js');
  assert.match(risk.mismatch.text, /expects 0.*shipping\(75\).*return 5/);
  assert.equal(risk.mismatch.ref.line, 3);
  assert.equal(risk.mismatch.ref.p, checks.p);
  assert.deepEqual(risk.trial.results(75), ['0', '5']);
  assert.deepEqual(risk.trial.results(80), ['0', '0']);
  assert.equal(risk.ref.line, 2);
  const [report] = question('Make shipping free at $80 or more.', style, fee, checks);
  assert.equal(report.state, 'disagree');
  assert.deepEqual(report.refs, [risk.ref, risk.mismatch.ref]);
  assert.equal(report.tryFile, fee.p);
  assert.match(report.detail, /expects 0.*shipping\(75\).*return 5/);
  const [different] = question('Make shipping free above $80.', fee, checks);
  assert.equal(different.state, 'conflict');
  assert.match(different.detail, /boundary.*shipping\(75\)/);
  assert.equal(question('Make shipping free above $80.', fee)[0].tryFile, fee.p);
  assert.equal(question('Make shipping free at $80 or more.', fee)[0].state, 'match');
  assert.equal(
    question(
      'Make shipping free at $80 or more.',
      change('shipping.js', 'if (total >= 80) return 5;'),
    )[0].state,
    'check',
  );
  assert.equal(question('Add a shipping test.', fee)[0].state, 'check');
});
test('a test can return to one changed definition or message, never two plausible definitions', () => {
  const checks = change('tests/delivery.test.js', 'assert.equal(shipping(70), 0);');
  const locate = (...files) => {
    const steps = open(checks, ...files);
    return matchingEdit(steps, steps.find((s) => s.file.p === checks.p).note);
  };
  assert.equal(locate(fee).ref.line, 2);
  assert.equal(locate(fee).ref.p, fee.p);
  assert.equal(locate(fee, { ...fee, p: 'other/shipping.js' }), null);
  assert.equal(locate(style), null);
  const steps = open(change('feedback.jsx', "const notice = 'Both checks passed';"));
  assert.equal(matchingEdit(steps, { messages: ['Both checks passed'] }).ref.p, 'feedback.jsx');
  assert.equal(matchingEdit(steps, { messages: ['Both checks'] }), null);
  const switcher = open(
    change(
      'learner.jsx',
      'const [input, setInput] = code ? [paste, setPaste] : [draft, setDraft];',
    ),
  );
  assert.equal(matchingEdit(switcher, { inputText: 'Draft lesson' }).ref.p, 'learner.jsx');
  assert.equal(matchingEdit(switcher, { inputText: 'Other message' }), null);
});

test('a similar name, unrelated function or partial body never proves a mismatch', () => {
  const changed = change('tests/shipping.test.js', 'assert.equal(shipping(75),0);');
  for (const file of [
    shipping,
    { ...fee, patch: fee.patch.replace('shipping(total)', 'cost(total)') },
    { ...fee, patch: fee.patch.replace('shipping(total)', 'shipping(total,tax)') },
  ]) {
    const steps = open(file, changed);
    const item = impactList(steps, quickReview(steps)).find((x) => x.file.p === file.p);
    assert.ok(!item.mismatch);
    assert.equal(item.related[0].p, changed.p);
  }
});

const original = { scope: 'all', head: 'one', branch: 'work', stamp: 'a' };
const edited = { ...original, stamp: 'b' };
const compareSample = (files, revision, previous = null) =>
  reviewAgain(reviewIndex(open(...files)), reviewExample.request, revision, previous);

test('a recheck follows a disputed case, keeps the open request and forgets old source text', () => {
  const first = compareSample(reviewExample.all, original);
  const prior = snapshotOf(first, original);
  assert.equal(first.remaining, 2);
  assert.doesNotMatch(JSON.stringify(prior), /receipt|orders|assert\.equal|return 0/);
  const same = compareSample(reviewExample.all, original, prior);
  assert.match(same.summary, /No changes/);
  assert.deepEqual(same.changes, ['', '']);
  const fixed = compareSample(correctedExample.all, edited, prior);
  assert.deepEqual(fixed.changes, ['Test may disagree', '']);
  assert.equal(fixed.remaining, 1);
  assert.equal(fixed.items[0].agreed, true);
  assert.equal(fixed.items[0].comparison.source.line, 3);
  assert.equal(fixed.items[0].comparison.source.text.trim(), 'return 5;');
  assert.equal(fixed.items[0].refs[1].text, 'assert.equal(shipping(75), 5);');
  assert.equal(fixed.items[1].state, 'missing');
  assert.match(fixed.summary, /1 result changed/);
  const draft = fixDraft(fixed, reviewExample.request, open(...correctedExample.all));
  assert.match(draft, /Send an email receipt/);
  assert.doesNotMatch(draft, /shipping|75/);
  const again = compareSample(reviewExample.all, original, snapshotOf(fixed, edited));
  assert.equal(again.items[0].state, 'disagree');
  assert.equal(again.changes[0], 'Test now agrees');
  for (const other of [{ head: 'two' }, { branch: 'other' }, { scope: 'staged' }]) {
    const next = compareSample(correctedExample.all, { ...original, ...other }, prior);
    assert.match(next.summary, /fresh review/);
    assert.deepEqual(next.changes, ['', '']);
    assert.equal(next.items[0].agreed, false);
  }
});

test('a disputed test is checked against the literal return it reaches, even with braces', () => {
  const [source, testFile] = reviewExample.all;
  const braced = {
    ...source,
    patch: [
      '@@ -1,6 +1,6 @@',
      ' export function shipping(total) {',
      '-  if (total >= 70) {',
      '+  if (total >= 80) {',
      '     return 0;',
      '   }',
      '   return 5;',
      ' }',
    ].join('\n'),
  };
  const earlier = compareSample([braced, testFile], original);
  const item = earlier.items[0];
  assert.equal(item.state, 'disagree');
  assert.equal(item.comparison.source.line, 5);
  assert.equal(item.comparison.predicted, '5');
  assert.deepEqual(
    item.refs.map((r) => r.line),
    [2, 3, 3],
  );
  const now = compareSample(
    [braced, correctedExample.all[1]],
    edited,
    snapshotOf(earlier, original),
  );
  assert.ok(now.items[0].agreed);
  const high = compareSample(
    [braced, shippingTest(testFile.p, 'assert.equal(shipping(80), 5);')],
    original,
  );
  assert.equal(high.items[0].comparison.source.line, 3);
  assert.equal(high.items[0].comparison.predicted, '0');
  for (const body of ['return 5 + tax;', 'return fee;', 'if (vip) return 3;', 'return\n 5;']) {
    const unknown = { ...braced, patch: braced.patch.replace('return 5;', body) };
    const result = compareSample([unknown, testFile], edited, snapshotOf(earlier, original));
    assert.equal(result.items[0].state, 'check');
    assert.equal(result.items[0].comparison, null);
  }
});

test('a mixed test file cites the matching call even if another assertion led the quiz', () => {
  const [code] = reviewExample.all;
  for (const path of ['test/checkout.test.js', 'test/shipping.test.js']) {
    const mixed = shippingTest(
      path,
      'assert.equal(tax(70), 3);\nassert.equal(shipping(75), 0);',
      '../shipping.js',
    );
    const risk = impactList(open(code, mixed), null).find((r) => r.file.p === code.p);
    assert.equal(risk.mismatch.ref.line, 3);
    assert.deepEqual(risk.related, [risk.mismatch.ref]);
  }
});

test('a second assertion cannot obscure or replace the first disputed case', () => {
  const [code, file] = reviewExample.all;
  const check = (lines, before = null) =>
    compareSample([code, shippingTest(file.p, lines.join('\n'))], edited, before);
  const a = 'assert.equal(shipping(75), 0);';
  const b = 'assert.equal(shipping(90), 5);';
  const aFixed = 'assert.equal(shipping(75), 5);';
  const bFixed = 'assert.equal(shipping(90), 0);';
  const first = check(['assert.equal(tax(70), 3);', a, b]);
  assert.equal(first.items[0].state, 'disagree');
  assert.equal(first.items[0].watch.length, 2);
  const half = check([aFixed, b], snapshotOf(first, original));
  assert.equal(half.items[0].comparison.call, 'shipping(90)');
  const before = snapshotOf(half, edited);
  assert.equal(check([bFixed], before).items[0].state, 'check');
  assert.equal(check([aFixed, bFixed], before).items[0].agreed, true);
  assert.equal(check([aFixed, bFixed, a], before).items[0].state, 'disagree');
  const pair = shippingTest(file.p, aFixed, './shipping.js', a);
  assert.ok(compareSample([code, pair], edited, snapshotOf(check([a]), original)).items[0].agreed);
});

test('dropping, skipping, replacing or changing the wrong check cannot resolve a disputed case', () => {
  const prior = snapshotOf(compareSample(reviewExample.all, original), original);
  const [code, testFile] = correctedExample.all;
  for (const files of [
    [code],
    [code, shippingTest(testFile.p, 'assert.equal(shipping(76), 5);')],
    [code, shippingTest(testFile.p, 'assert.equal(tax(75), 5);')],
    [
      code,
      shippingTest(testFile.p, "test.skip('fee', () => {\n  assert.equal(shipping(75), 5);\n});"),
    ],
    [code, { ...testFile, p: 'other/shipping.test.js' }],
  ]) {
    const now = compareSample(files, edited, prior);
    assert.equal(now.items[0].state, 'check');
    assert.equal(now.items[0].agreed, false);
    // (a tax test nobody asked about is also one to read)
    const tax = files.some((f) => f.patch?.includes('tax(75)'));
    assert.deepEqual(
      now.unasked.edits.map((e) => e.test),
      tax ? [true] : [],
    );
    assert.equal(now.remaining, tax ? 3 : 2);
    const later = compareSample(files, edited, snapshotOf(now, edited));
    assert.equal(later.items[0].state, 'check');
  }
  const wrong = compareSample(
    [code, shippingTest(testFile.p, 'assert.equal(shipping(75), 7);')],
    edited,
    prior,
  );
  assert.equal(wrong.items[0].state, 'disagree');
  assert.match(wrong.items[0].detail, /expects 7/);
});

test('an imported lookalike never clears the request or becomes evidence for the edited file', () => {
  const [code, file] = reviewExample.all;
  const prior = snapshotOf(compareSample(reviewExample.all, original), original);
  for (const target of ['./legacy.js', './other/shipping.js', './Shipping.js']) {
    const wrong = shippingTest(file.p, 'assert.equal(shipping(75), 5);', target);
    const steps = open(code, wrong);
    const focus = quickReview(steps);
    assert.equal(steps[focus.at].file.p, code.p);
    const answer = followUps(steps, focus, storyOf(steps, focus)).find((a) => a.id === 'checks');
    assert.equal(answer.uncertain, true);
    assert.match(answer.text, /another file/);
    assert.deepEqual(
      answer.refs.map((r) => r.ref.line),
      [1, 2],
    );
    const testNote = steps.find((s) => s.file.p === file.p).note;
    assert.equal(matchingEdit(steps, testNote), null);
    for (const before of [null, prior]) {
      const compared = compareSample([code, wrong], edited, before);
      const item = compared.items[0];
      assert.equal(resultLabel(item), 'Check manually');
      assert.equal(item.comparison, null);
      assert.equal(item.agreed, false);
      assert.equal(compared.remaining, 2);
      assert.equal(item.importRef.line, 1);
      assert.equal(item.refs.at(-1).line, 2);
      const draft = fixDraft(compared, reviewExample.request, steps);
      assert.match(draft, /which file the test imports/);
      assert.doesNotMatch(draft, /legacy|\.js|shipping\(/);
      const removed = compareSample([code], edited, snapshotOf(compared, edited));
      assert.equal(removed.items[0].state, 'check');
      assert.equal(removed.remaining, 2);
      const replaced = compareSample(
        [code, shippingTest(file.p, 'assert.equal(shipping(40), 5);')],
        edited,
        snapshotOf(removed, edited),
      );
      assert.equal(replaced.items[0].state, 'check');
      assert.equal(replaced.items[0].agreed, false);
      const restored = compareSample(correctedExample.all, edited, snapshotOf(compared, edited));
      assert.equal(restored.items[0].agreed, Boolean(before));
      assert.equal(restored.remaining, 1);
    }
    const conflict = question('Make shipping free above $80.', code, wrong)[0];
    assert.equal(conflict.state, 'conflict');
    assert.equal(conflict.comparison, null);
    assert.match(conflict.detail, /another file/);
  }
});

test('only a direct named import can compare the assertion, even if another module is also imported', () => {
  const [code, testFile] = reviewExample.all;
  const line = 'assert.equal(shipping(75), 5);';
  const good = "import { shipping } from './shipping.js';\n";
  const prior = snapshotOf(compareSample(reviewExample.all, original), original);
  for (const body of [
    line,
    '// ' + good + line,
    'const text = "import { shipping } from \'./shipping.js\';";\n' + line,
    "import shipping from './shipping.js';\n" + line,
    "import { shipping } from './shipping';\n" + line,
    "import { shipping } from 'shipping.js';\n" + line,
    "import { shipping } from '../shipping.js';\n" + line,
    "import { shipping } from './shipping.js?alias';\n" + line,
    "import { legacy as shipping } from './shipping.js';\n" + line,
    "import { shipping as current } from './shipping.js';\nimport { shipping } from './old.js';\n" +
      line,
    "const { shipping } = require('./shipping.js');\n" + line,
    good + 'vi.mock("./shipping.js");\n' + line,
    good + 'const shipping = () => 5;\n' + line,
    good + "test('fees', (shipping) => {\n" + line + '\n});',
    good + "test('fees', () => {\n  const shipping = () => 5;\n" + line + '\n});',
    good + 'shipping = stub;\n' + line,
    good + '/* incomplete import syntax below */\n' + line + '\nimport {',
  ]) {
    const files = [code, change(testFile.p, body)];
    const item = compareSample(files, edited, prior).items[0];
    assert.equal(resultLabel(item), 'Check manually', body);
    assert.equal(item.comparison, null, body);
    assert.deepEqual(impactList(open(...files), null).find((x) => x.file.p === code.p).checks, []);
  }
  for (const source of [
    { ...code, patch: code.patch.replace('export function', 'function') },
    { ...code, patch: code.patch.replace('+1,4', '+1,5') + '\n+shipping = oldShipping;', plus: 2 },
    { ...code, clipped: true },
  ]) {
    const item = compareSample([source, correctedExample.all[1]], edited, prior).items[0];
    assert.equal(item.agreed, false);
    assert.equal(item.comparison, null);
    assert.equal(item.state, 'check');
  }
});

test('aliases, direct test blocks and multiple modules keep their own evidence', () => {
  const [code, testFile] = reviewExample.all;
  const read = (n) =>
    change(
      testFile.p,
      "import {\n  shipping as fee\n} from './shipping.js';\n" +
        "test('orders', () => {\n  expect(fee(75)).toBe(" +
        n +
        ');\n});',
    );
  const other = shippingTest(
    'test/legacy.test.js',
    'assert.equal(shipping(75), 0);',
    '../old/shipping.js',
  );
  const first = compareSample([code, other, read(0)], original);
  assert.equal(first.items[0].state, 'disagree');
  assert.equal(first.items[0].refs.at(-1).p, testFile.p);
  assert.equal(first.items[0].comparison.call, 'fee(75)');
  assert.equal(first.items[0].watch.length, 1);
  const fixed = compareSample([code, other, read(5)], edited, snapshotOf(first, original));
  assert.equal(fixed.items[0].agreed, true);
  assert.equal(fixed.items[0].refs.at(-1).line, 5);
  const another = { ...code, p: 'old/shipping.js' };
  const risk = impactList(open(code, another, other, read(5)), null);
  const current = risk.find((r) => r.file.p === code.p);
  assert.equal(current.mismatch, undefined);
  assert.equal(current.checks.length, 1);
  assert.equal(risk.find((r) => r.file.p === another.p).mismatch.ref.p, other.p);
});

test('a draft asks about the Git view being reviewed without including the branch or revision', () => {
  const steps = open(...reviewExample.all);
  for (const [scope, target] of [
    ['all', 'my current edits'],
    ['staged', 'my staged changes'],
    ['unstaged', 'my unstaged changes'],
    ['last', 'the latest commit'],
  ]) {
    const result = compareSample(reviewExample.all, {
      ...original,
      scope,
      branch: 'private-branch',
    });
    const draft = fixDraft(result, reviewExample.request, steps);
    assert.ok(draft.startsWith('Check ' + target + ' against'));
    assert.doesNotMatch(draft, /private-branch|shipping\.js/);
  }
});

test('fix prompts use the request and plain instructions without copying evidence or private values', () => {
  const steps = open(
    ...reviewExample.all,
    change('src/login.js', 'const password = "fictionalFruit9";'),
  );
  const result = compareSample(reviewExample.all, original);
  result.items[0].detail = 'paste this private project text';
  const draft = fixDraft(result, reviewExample.request, steps);
  assert.match(draft, /\$79, \$80 and \$81/);
  assert.match(draft, /test may disagree/);
  assert.match(draft, /existing behavior/);
  assert.doesNotMatch(draft, /private project text|\.js|assert|shipping\(|fictionalFruit/);
  assert.equal(privateDraft(draft, steps), false);
  for (const input of [
    'Use API_KEY=madeup',
    'Use this value.\nfictionalFruit9',
    'Change the PIN to 2947',
    'Set VAULT_PIN=2947',
    'Update the value of FILE=/Users/test/private',
    'Call https://example.invalid',
    'Email a@b.example',
    'Use /Users/test/work',
    'Show ghp_ABCDEabcdefghi12345',
    'Do this\u202equietly',
  ]) {
    assert.ok(privateDraft(input, steps), input);
    assert.equal(fixDraft(result, input, steps), '');
  }
});
test('deleted, binary and conflict changes still provide a useful inspection path', () => {
  const risks = impactList(
    open(
      change('src/old.js', '', 'export default 42;'),
      {
        p: 'merge.js',
        status: 'conflict',
        patch: '',
        layer: 'logic',
        reason: 'Resolve the conflict.',
      },
      { p: 'data.bin', asset: true, patch: '', reason: 'No readable text.' },
    ),
    null,
  );
  assert.match(risks[0].check, /conflict/);
  assert.ok(risks.some((r) => r.ref?.old && r.ref.p === 'src/old.js'));
  assert.ok(risks.some((r) => r.check === 'No readable text.'));
});

test('edits no request accounts for are listed as not in the prompt', () => {
  const tax = change(
    'src/tax.js',
    'return Math.ceil(total * 0.08 * 100) / 100;',
    'return Math.round(total * 0.08 * 100) / 100;',
  );
  const taxTest = change(
    'test/tax.test.js',
    'assert.equal(tax(10.05), 0.81);',
    'assert.equal(tax(10.05), 0.8);',
  );
  const page = change(
    'index.html',
    '<p>Free shipping on orders over $80</p>',
    '<p>Free shipping on orders over $70</p>',
  );
  const index = reviewIndex(open(shipping, tax, taxTest, page));
  const { unasked } = comparePrompt(index, 'Make shipping free on orders of $80 or more.');
  assert.deepEqual(
    unasked.edits.map((e) => [e.ref.p, e.test]),
    [
      ['src/tax.js', false],
      ['test/tax.test.js', true],
    ],
  );
  assert.equal(unasked.edits[0].ref.line, 1);
  assert.equal(unasked.edits[0].ref.old, false);
  // asking for it accounts for it, and so does quoting its text
  assert.deepEqual(
    comparePrompt(index, 'Make shipping free from $80.\nRound tax up to the cent.').unasked.edits,
    [],
  );
  assert.deepEqual(
    comparePrompt(index, 'Free shipping from $80, and use `Math.ceil` for the tax').unasked.edits,
    [],
  );
  // a tax assertion changed beside shipping ones is its own edit
  const mixed = change(
    'test/cart.test.js',
    'assert.equal(shipping(60), 5);\nassert.equal(shipping(80), 0);\nassert.equal(tax(10.05), 0.81);',
    'assert.equal(shipping(60), 5);\nassert.equal(shipping(70), 0);\nassert.equal(tax(10.05), 0.8);',
  );
  const both = comparePrompt(reviewIndex(open(shipping, mixed)), 'Make shipping free from $80.');
  assert.deepEqual(
    both.unasked.edits.map((e) => [e.ref.p, e.ref.line]),
    [['test/cart.test.js', 3]],
  );
  // nothing to compare against, nothing listed
  assert.deepEqual(comparePrompt(index, '   ').unasked.edits, []);
  // a cut-off prompt can't say what wasn't asked
  const long = Array.from({ length: 20 }, (_, i) => 'Rename step' + i).join('\n');
  assert.deepEqual(comparePrompt(index, long).unasked.edits, []);
  // the draft asks the agent about them without quoting paths or code
  const result = reviewAgain(index, 'Make shipping free on orders of $80 or more.', {
    scope: 'edits',
  });
  assert.equal(result.remaining >= 2, true);
  const draft = fixDraft(
    result,
    'Make shipping free on orders of $80 or more.',
    open(shipping, tax),
  );
  assert.match(draft, /2 edits I didn’t ask for/);
  assert.doesNotMatch(draft, /tax|Math|src\//);
});
