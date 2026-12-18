// The opening of a private review: changed expectations, test storyboards,
// stated expectations, questions about unchanged details, follow-up answers and
// the illustrative example. Patches come from made-up projects. Nothing runs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import core from '../electron/atlas-core.cjs';
import { hunksOf, walkthrough } from '../src/atlas/pullWalk.js';
import { quickReview } from '../src/atlas/quickReview.js';
import { storyOf } from '../src/atlas/reviewStory.js';
import { followUps, selectorsOf, selects } from '../src/atlas/reviewFollowups.js';
import { EXAMPLE_IDS, exampleFor } from '../src/atlas/reviewShare.js';
import { testEvidence } from '../src/atlas/testEvidence.js';
import { keyOf, sensitive, statement } from '../src/atlas/testStory.js';

const require = createRequire(import.meta.url);
const examples = require('../electron/review-examples.cjs');

// A file whose patch replaces `before` with `after`, with optional context.
function change(p, after, before = '', context = '') {
  const left = before ? before.split('\n') : [];
  const right = after ? after.split('\n') : [];
  const around = context ? context.split('\n') : [];
  const lines = [
    ...around.map((r) => ' ' + r),
    ...left.map((r) => '-' + r),
    ...right.map((r) => '+' + r),
  ];
  const n = around.length;
  return {
    p,
    ...core.fileKind(p),
    status: !after ? 'removed' : !before && !n ? 'added' : 'modified',
    minus: left.length,
    plus: right.length,
    patch: `@@ -1,${n + left.length} +1,${n + right.length} @@\n` + lines.join('\n'),
  };
}
const open = (...files) => walkthrough(files, { local: true }).steps;
const evidence = (p, after, before = '', context = '') => {
  const f = change(p, after, before, context);
  const hunks = hunksOf(f.patch);
  return testEvidence(f, hunks[0], hunks);
};
function opening(subject, ...files) {
  const steps = open(...files);
  const focus = quickReview(steps, subject);
  const step = steps[focus.at];
  assert.ok(focus.proof.every((r) => step.hunk.rows.includes(r)));
  return { steps, focus, step, note: step.note, story: storyOf(steps, focus) };
}

const draft = [
  "const box = page.getByRole('textbox', { name: 'Message' });",
  "await box.fill('See you at six');",
  "await box.press('Escape');",
  'await reopen();',
  "await expect(box).toHaveValue('See you at six');",
].join('\n');

test('a field filled, left and read again becomes a storyboard with a hidden last step', () => {
  const note = evidence('tests/message.spec.js', draft);
  assert.equal(note.kind, 'storyboard');
  assert.equal(note.tier, 2);
  assert.equal(note.line, 5);
  assert.deepEqual(
    note.story.frames.map((f) => [f.kind, f.row.now]),
    [
      ['fill', 2],
      ['key', 3],
      ['code', 4],
      ['check', 5],
    ],
  );
  // The helper Bento can't read stays in the story, listed as written.
  assert.deepEqual(
    note.story.frames.map((f) => f.role),
    ['start', 'act', 'aside', 'check'],
  );
  assert.equal(note.story.target.label, 'textbox “Message”');
  // The question never names the answer, and the reason cites both lines.
  assert.doesNotMatch(note.quiz.ask, /See you at six/);
  assert.doesNotMatch(note.what, /See you at six/);
  assert.equal(note.quiz.choices[note.quiz.correct], 'Yes, it’s still there');
  assert.match(note.quiz.why, /Line 5 .*“See you at six”.*line 2/);
  // The title asks what the test predicts, in plain words.
  assert.equal(note.what, 'What happens to typed text after Escape?');
  assert.equal(note.effect, 'The test expects typed text to stay after Escape.');
});

test('leaving, returning to, pointing at or ticking is never called a click', () => {
  const memo = (...steps) =>
    evidence(
      'tests/memo.spec.js',
      [
        "const memo = page.locator('#memo');",
        "await memo.fill('Tea');",
        ...steps,
        "await expect(memo).toHaveValue('Tea');",
      ].join('\n'),
    );
  const blur = memo('await memo.blur();', 'await memo.focus();');
  assert.equal(blur.what, 'What happens to typed text when you leave the field?');
  assert.equal(blur.effect, 'The test expects typed text to stay when you leave the field.');
  const steps = opening(
    '',
    change(
      'tests/memo.spec.js',
      [
        "const memo = page.locator('#memo');",
        "await memo.fill('Tea');",
        'await memo.blur();',
        'await memo.focus();',
        "await expect(memo).toHaveValue('Tea');",
      ].join('\n'),
    ),
  );
  assert.deepEqual(
    steps.story.frames.map((f) => [f.title, f.value]),
    [
      ['Type', 'Tea'],
      ['Leave', 'the field'],
      ['Back to', 'the field'],
      ['Check', 'Tea'],
    ],
  );
  const asked = Object.fromEntries(
    followUps(steps.steps, steps.focus, steps.story).map((a) => [a.id, a]),
  );
  assert.deepEqual(asked.try.list, [
    'Type “Tea” in #memo.',
    'Leave the field: click outside it.',
    'Put the cursor back in the field.',
    'Check that the field still shows “Tea”.',
  ]);
  for (const text of [blur.what, blur.effect, ...asked.try.list])
    assert.doesNotMatch(text, /\bclick on\b|^Click #memo/);
  // “Back” only after a step that could take a person away from the field.
  const first = memo('await memo.focus();', "await memo.press('Escape');");
  assert.equal(first.what, 'What happens to typed text when the field gets focus?');
  assert.equal(first.story.frames[1].back, false);
  const named = "page.getByRole('checkbox', { name: 'Remember me' })";
  for (const [step, words] of [
    [`await ${named}.check();`, 'after you tick the “Remember me” checkbox'],
    [`await ${named}.uncheck();`, 'after you untick the “Remember me” checkbox'],
    [
      "await page.getByRole('button', { name: 'Help' }).hover();",
      'when you point at the “Help” button',
    ],
    ["await page.getByText('Notes').dblclick();", 'after a double-click on “Notes”'],
    ["await page.getByRole('tab', { name: 'Notes' }).click();", 'after a click on the “Notes” tab'],
    ['await page.reload();', 'after a reload'],
    ["await page.keyboard.press('Meta+z');", 'after ⌘Z'],
  ])
    assert.equal(memo(step).what, `What happens to typed text ${words}?`, step);
});

test('Playwright’s own focus and visibility checks show what the test sees, in order', () => {
  const steps = opening(
    '',
    change(
      'tests/draft.spec.js',
      [
        "const box = page.getByLabel('Reply');",
        "await box.fill('On my way');",
        "await box.press('Escape');",
        "await expect(page.getByRole('dialog')).toBeHidden();",
        "await page.keyboard.press('Meta+l');",
        'await expect(box).toBeFocused();',
        "await page.waitForSelector('#reply:focus');",
        'await page.waitForTimeout(200);',
        "await expect(box).toHaveValue('On my way');",
      ].join('\n'),
    ),
  );
  assert.equal(steps.note.what, 'What happens to typed text after Escape?');
  assert.deepEqual(
    steps.story.frames.map((f) => [f.title, f.value]),
    [
      ['Type', 'On my way'],
      ['Press', 'Escape'],
      ['Hides', 'the dialog'],
      ['Press', '⌘L'],
      ['Cursor in', 'the field'],
      ['Waits for', '#reply:focus'],
      ['Check', 'On my way'],
    ],
  );
  // A pause is shown as written; nothing is dropped.
  assert.deepEqual(
    steps.story.asides.map((a) => a.code),
    ['page.waitForTimeout(200)'],
  );
  const asked = Object.fromEntries(
    followUps(steps.steps, steps.focus, steps.story).map((a) => [a.id, a]),
  );
  assert.deepEqual(asked.try.list, [
    'Type “On my way” in the “Reply” field.',
    'Press Escape.',
    'The dialog goes away.',
    'Press ⌘L.',
    'The cursor is back in the field.',
    'Wait for #reply:focus.',
    'Check that the field still shows “On my way”.',
  ]);
});

test('steps Bento cannot put into words are listed as written, each with its own line', () => {
  // The helper focusAsk is defined in an earlier part of the file. wait() is not.
  const f = {
    p: 'scripts/check-ask.mjs',
    ...core.fileKind('scripts/check-ask.mjs'),
    status: 'modified',
    plus: 8,
    minus: 0,
    patch: [
      '@@ -10,0 +10,2 @@',
      "+  const input = p.locator('#ask');",
      "+  const focusAsk = () => p.keyboard.press(process.platform === 'darwin' ? 'Meta+l' : 'Control+l');",
      '@@ -40,0 +42,6 @@',
      "+  await input.fill('A follow-up in progress');",
      "+  await input.press('Escape');",
      "+  await wait('.pill:focus');",
      '+  await focusAsk();',
      "+  await wait('#ask:focus');",
      "+  assert.equal(await input.inputValue(), 'A follow-up in progress');",
    ].join('\n'),
  };
  const steps = open(f);
  const focus = quickReview(steps, '');
  const story = storyOf(steps, focus);
  const { note } = steps[focus.at];
  assert.equal(note.what, 'What happens to typed text after Escape?');
  assert.deepEqual(
    story.frames.map((t) => [t.title, t.value, t.via, t.ref.line]),
    [
      ['Type', 'A follow-up in progress', '', 42],
      ['Press', 'Escape', '', 43],
      ['Press', '⌘L or ⌃L', 'focusAsk()', 45],
      ['Check', 'A follow-up in progress', '', 47],
    ],
  );
  // The helper's own line, in the other part of the file, is cited too.
  assert.equal(story.frames[2].def.line, 11);
  assert.equal(steps[story.frames[2].def.at].hunk.rows.includes(note.story.frames[3].def), true);
  // Nothing is dropped: the unknown helper's calls are listed in order.
  assert.deepEqual(
    story.asides.map((a) => [a.code, a.ref.line]),
    [
      ["wait('.pill:focus')", 44],
      ["wait('#ask:focus')", 46],
    ],
  );
  const asked = Object.fromEntries(followUps(steps, focus, story).map((a) => [a.id, a]));
  assert.deepEqual(asked.try.list, [
    'Type “A follow-up in progress” in #ask.',
    'Press Escape.',
    'Press ⌘L or ⌃L.',
    'Check that the field still shows “A follow-up in progress”.',
  ]);
  assert.deepEqual(asked.try.extra, story.asides);
  // A helper with parameters, one declared twice or one inside a comment isn't read.
  const helper = (definition) =>
    evidence(
      'tests/ask.spec.js',
      [
        "const box = page.locator('#ask');",
        definition,
        "await box.fill('Hi');",
        "await box.press('Escape');",
        'await go();',
        "await expect(box).toHaveValue('Hi');",
      ].join('\n'),
    ).story.frames.find((x) => x.row.text.includes('go()'));
  assert.equal(helper("const go = () => page.keyboard.press('Tab');").kind, 'key');
  assert.equal(helper("const go = (k) => page.keyboard.press('Tab');").role, 'aside');
  assert.equal(helper("// const go = () => page.keyboard.press('Tab');").role, 'aside');
  assert.equal(helper('const go = () => { a(); b(); };').role, 'aside');
});

test('inline locators, page-level fills and aliases in an earlier hunk name the same field', () => {
  const inline = evidence(
    'e2e/notes.test.ts',
    [
      "await page.locator('#note').fill('Buy milk');",
      "await page.click('#save');",
      "assert.equal(await page.locator('#note').inputValue(), 'Buy milk');",
    ].join('\n'),
  );
  assert.equal(inline?.kind, 'storyboard');
  assert.equal(inline.story.frames[1].kind, 'click');
  const pageFill = evidence(
    'e2e/notes.test.ts',
    [
      "await page.fill('#note', 'Buy milk');",
      "await page.keyboard.press('Tab');",
      "expect(await page.locator('#note').inputValue()).toBe('Buy milk');",
    ].join('\n'),
  );
  assert.equal(pageFill?.kind, 'storyboard');
  // The alias is declared in the first hunk, the story is in the second.
  const f = {
    p: 'scripts/check-chat.mjs',
    ...core.fileKind('scripts/check-chat.mjs'),
    status: 'modified',
    plus: 5,
    minus: 0,
    patch: [
      '@@ -10,0 +10,1 @@',
      "+  const input = p.locator('#chat');",
      '@@ -40,0 +41,4 @@',
      "+  await input.fill('Half a thought');",
      "+  await input.press('Escape');",
      '+  await focusChat();',
      "+  assert.equal(await input.inputValue(), 'Half a thought');",
    ].join('\n'),
  };
  const hunks = hunksOf(f.patch);
  const note = testEvidence(f, hunks[1], hunks);
  assert.equal(note.kind, 'storyboard');
  assert.equal(note.story.target.label, '#chat');
  assert.equal(note.story.target.line, 10);
});

test('wrong targets, rebinding, refilling, typing and empty stories are not storyboards', () => {
  const story = (text) => evidence('tests/form.spec.js', text)?.kind;
  const base = draft.split('\n');
  const swap = (i, line) => base.map((l, j) => (j === i ? line : l)).join('\n');
  assert.equal(story(draft), 'storyboard');
  // A different field is read at the end.
  assert.notEqual(
    story(swap(4, "await expect(page.locator('#other')).toHaveValue('See you at six');")),
    'storyboard',
  );
  // The field is filled again with different text before the read.
  assert.notEqual(story(swap(3, "await box.fill('Something else');")), 'storyboard');
  // Typing at the keyboard could change whatever has focus.
  assert.notEqual(story(swap(3, "await page.keyboard.type(' later');")), 'storyboard');
  // A name that is assigned again is not a stable target.
  assert.notEqual(story(swap(3, "box = page.locator('#elsewhere');")), 'storyboard');
  assert.notEqual(
    story(
      [
        "let field = page.locator('#a');",
        "await field.fill('Hi');",
        "await field.press('Enter');",
        "field = page.locator('#b');",
        "assert.equal(await field.inputValue(), 'Hi');",
      ].join('\n'),
    ),
    'storyboard',
  );
  // Filling and reading with nothing in between shows nothing.
  assert.notEqual(
    story(
      [
        "await page.locator('#a').fill('Hi');",
        "assert.equal(await page.locator('#a').inputValue(), 'Hi');",
      ].join('\n'),
    ),
    'storyboard',
  );
});

test('deleted, commented, template, skipped, conditional and sensitive checks never open a review', () => {
  // Only removed lines.
  assert.equal(evidence('tests/form.spec.js', '', draft), undefined);
  const commented = draft
    .split('\n')
    .map((l) => '// ' + l)
    .join('\n');
  assert.equal(evidence('tests/form.spec.js', commented), undefined);
  assert.equal(evidence('tests/form.spec.js', '/*\n' + draft + '\n*/'), undefined);
  assert.equal(evidence('tests/form.spec.js', 'const fixture = `\n' + draft + '\n`;'), undefined);
  const indented = draft
    .split('\n')
    .map((l) => '  ' + l)
    .join('\n');
  assert.equal(
    evidence(
      'tests/form.spec.js',
      "test.skip('keeps a draft', async ({ page }) => {\n" + indented + '\n});',
    )?.kind,
    undefined,
  );
  assert.equal(
    evidence('tests/form.spec.js', 'if (process.env.SLOW) {\n' + indented + '\n}')?.kind,
    undefined,
  );
  assert.equal(
    evidence(
      'tests/form.spec.js',
      "test('keeps a draft', async ({ page }) => {\n" + indented + '\n});',
    )?.kind,
    'storyboard',
  );
  assert.equal(
    evidence('tests/login.spec.js', draft.replaceAll('Message', 'Password'))?.kind,
    undefined,
  );
  assert.equal(
    evidence('tests/login.spec.js', draft.replaceAll('See you at six', 'sk_live_51HxQk2abcDEF'))
      ?.kind,
    undefined,
  );
  assert.ok(sensitive('ghp_abcdefghijklmnop1234'));
  assert.ok(sensitive('#password'));
  assert.ok(!sensitive('See you at six'));
});

test('a changed expected value pairs two real lines, in JavaScript and Python', () => {
  for (const [p, before, after, was, now] of [
    ['test/fees.test.js', 'assert.equal(fee(49), 5);', 'assert.equal(fee(49), 0);', '5', '0'],
    [
      'src/fees.spec.ts',
      "expect(label(2)).toBe('two');",
      "expect(label(2)).toBe('a pair');",
      '“two”',
      '“a pair”',
    ],
    [
      'scripts/check-sync.mjs',
      "must(calls === 2, 'should retry once');",
      "must(calls === 1, 'should retry once');",
      '2',
      '1',
    ],
    [
      'tests/test_tax.py',
      'assert price_with_tax(100) == 108',
      'assert price_with_tax(100) == 110',
      '108',
      '110',
    ],
  ]) {
    const note = evidence(p, after, before);
    assert.equal(note?.kind, 'paired', p);
    assert.equal(note.tier, 1);
    assert.deepEqual(note.quiz.choices, [was, now]);
    assert.equal(note.quiz.correct, 1);
    assert.equal(note.pair.before.line, 1);
    assert.equal(note.pair.after.line, 1);
    assert.equal(note.priorLine, 1);
  }
  // The same value written differently, a different call, or two candidates.
  assert.notEqual(
    evidence('test/a.test.js', 'assert.equal(f(1), 1.0);', 'assert.equal(f(1), 1);')?.kind,
    'paired',
  );
  assert.notEqual(
    evidence('test/a.test.js', 'assert.equal(g(1), 2);', 'assert.equal(f(1), 1);')?.kind,
    'paired',
  );
  assert.notEqual(
    evidence(
      'test/a.test.js',
      'assert.equal(f(1), 2);\nassert.equal(f(1), 3);',
      'assert.equal(f(1), 1);',
    )?.kind,
    'paired',
  );
});

test('a check is the same check only with the same input, exactly as written', () => {
  // A double space inside a string is a different input, in both languages.
  for (const [p, before, after] of [
    ['test/lookup.test.js', "assert.equal(lookup('A  B'), 5);", "assert.equal(lookup('A B'), 6);"],
    ['tests/test_lookup.py', "assert lookup('A  B') == 5", "assert lookup('A B') == 6"],
  ]) {
    const note = evidence(p, after, before);
    assert.notEqual(note?.kind, 'paired', p);
    // Whatever is shown keeps the line's own spacing.
    for (const text of [note?.what, note?.quiz?.ask].filter(Boolean))
      assert.doesNotMatch(text, /A {2}B/, p);
  }
  // Spacing between tokens is not part of the input. Quote style isn't either.
  assert.equal(
    evidence('test/a.test.js', 'assert.equal(f( "x" ), 2);', "assert.equal(f('x'), 1);")?.kind,
    'paired',
  );
  assert.equal(
    evidence('tests/test_a.py', 'assert f( "x" ) == 2', "assert f('x') == 1")?.kind,
    'paired',
  );
  const key = (text) => keyOf(statement(text).expression.arguments[0]);
  assert.notEqual(key("assert.equal(lookup('A  B'), 5)"), key("assert.equal(lookup('A B'), 5)"));
  assert.equal(key('assert.equal(f(1, "a"), 5)'), key("assert.equal(f( 1,'a' ), 5)"));
  // Expected values that differ only in spacing can't be told apart on screen.
  assert.notEqual(
    evidence('test/a.test.js', "assert.equal(f(1), 'A B');", "assert.equal(f(1), 'A  B');")?.kind,
    'paired',
  );
  // The exact text of a pair is kept, spaces and all.
  const kept = evidence(
    'test/a.test.js',
    "assert.equal(norm('a  b'), 2);",
    "assert.equal(norm('a  b'), 1);",
  );
  assert.equal(kept.pair.actual, "norm('a  b')");
});

test('a pair needs both lines in one run of edits, in one block that always runs', () => {
  const body = (wrap, before, after) => {
    const lines = (v) => wrap.replace('CHECK', `assert.equal(fee(49), ${v});`).split('\n');
    const a = lines(before);
    const b = lines(after);
    const at = a.findIndex((l, i) => l !== b[i]);
    const context = a.slice(0, at).join('\n');
    return evidence('test/fees.test.js', b.slice(at, at + 1).join('\n'), a[at], context);
  };
  const always = "test('fee', () => {\n  CHECK\n});";
  assert.equal(body(always, 5, 0)?.kind, 'paired');
  for (const wrap of [
    "test.skip('fee', () => {\n  CHECK\n});",
    "xit('fee', () => {\n  CHECK\n});",
    "test.fail('fee', () => {\n  CHECK\n});",
    "describe.skip('fees', () => {\n  test('fee', () => {\n    CHECK\n  });\n});",
    'if (process.env.SLOW) {\n  CHECK\n}',
    "test('fee', () => {\n  if (!ready) return;\n  CHECK\n});",
    "test('fee', () => {\n  test.skip(process.platform === 'win32', 'no');\n  CHECK\n});",
  ])
    assert.notEqual(body(wrap, 5, 0)?.kind, 'paired', wrap);
  // Python: a skipped, expected-to-fail or conditional test states nothing.
  const py = (lines) =>
    evidence(
      'tests/test_fee.py',
      '    assert fee(49) == 0',
      '    assert fee(49) == 5',
      lines.join('\n'),
    );
  assert.equal(py(['def test_fee():']).kind, 'paired');
  for (const top of [
    ['@pytest.mark.skip(reason="later")', 'def test_fee():'],
    ['@pytest.mark.xfail', 'def test_fee():'],
    ['@unittest.skip("later")', 'def test_fee(self):'],
  ])
    assert.notEqual(py(top)?.kind, 'paired', top.join(' '));
  // Two tests in one hunk: a removed check in one and an added check in the other.
  const apart = evidence(
    'test/fees.test.js',
    "test('b', () => {\n  assert.equal(fee(49), 0);\n});",
    "test('a', () => {\n  assert.equal(fee(49), 5);\n});",
  );
  assert.notEqual(apart?.kind, 'paired');
  const split = {
    p: 'test/fees.test.js',
    ...core.fileKind('test/fees.test.js'),
    status: 'modified',
    plus: 1,
    minus: 1,
    patch: [
      '@@ -1,7 +1,7 @@',
      " test('a', () => {",
      '-  assert.equal(fee(49), 5);',
      ' });',
      " test('b', () => {",
      '   other();',
      '+  assert.equal(fee(49), 0);',
      ' });',
    ].join('\n'),
  };
  const hunks = hunksOf(split.patch);
  assert.notEqual(testEvidence(split, hunks[0], hunks)?.kind, 'paired');
  // The older single-check reading follows the same rule.
  assert.equal(
    evidence('test/fees.test.js', "test.skip('fee', () => {\n  assert.equal(fee(49), 0);\n});"),
    undefined,
  );
});

test('a secret anywhere in a story keeps the whole story, and its lines, off the screen', () => {
  const chain = (...middle) =>
    [
      "const draft = page.locator('#memo');",
      "await draft.fill('Milk');",
      ...middle,
      "await draft.press('Escape');",
      "await expect(draft).toHaveValue('Milk');",
    ].join('\n');
  for (const middle of [
    "await page.locator('#password').fill('made-up-content');",
    "await page.fill('input[type=password]', 'made-up-content');",
    "await page.getByLabel('Password').fill('made-up-content');",
    "await page.locator('#note').fill('sk_live_51HxQk2abcDEFghi');",
    'await other.fill(secretValue);',
    "await login(page, 'robin', 'made-up-content');",
    "await signIn('robin', 'made-up-content');",
  ]) {
    const files = [change('tests/memo.spec.js', chain(middle))];
    const { steps, focus, story, note } = opening('', ...files);
    assert.notEqual(note.kind, 'storyboard', middle);
    const shown = JSON.stringify([
      note.what,
      note.quiz,
      note.effect,
      story,
      focus.proof.map((r) => r.text),
      followUps(steps, focus, story).map((a) => [a.text, a.list, a.extra, a.refs]),
    ]);
    assert.doesNotMatch(shown, /made-up-content|sk_live|password|secretValue/i, middle);
  }
  // An alias, declared once, names a password field too.
  const alias = [
    "const draft = page.locator('#memo');",
    "const pw = page.locator('#password');",
    "await draft.fill('Milk');",
    "await pw.fill('made-up-content');",
    "await draft.press('Escape');",
    "await expect(draft).toHaveValue('Milk');",
  ].join('\n');
  assert.notEqual(evidence('tests/memo.spec.js', alias)?.kind, 'storyboard');
  // The older “switching fields” reading never shows another field's secret.
  const older = [
    "await page.locator('#memo').fill('Milk');",
    "await page.locator('#password').fill('made-up-content');",
    "assert.equal(await page.locator('#memo').inputValue(), 'Milk');",
  ].join('\n');
  const switched = evidence('tests/memo.spec.js', older);
  assert.ok(!switched || !/made-up-content|password/i.test(JSON.stringify(switched)));
  // A stated expectation never echoes a secret-looking expected value.
  for (const line of [
    "must(value === 'sk_live_51HxQk2abcDEFghi', 'the key should load');",
    "must(reply === 'ghp_abcdefghijklmnop1234', 'it should keep working');",
    "must(signIn(user) === true, 'the account should open');",
  ])
    assert.equal(evidence('scripts/smoke-keys.mjs', line)?.kind, undefined, line);
});

test('a stated expectation needs a simple check and a message that says what should happen', () => {
  const claim = (line) => evidence('scripts/smoke-files.mjs', line);
  const note = claim("must(downloads === 1, 'opening two files should share one download');");
  assert.equal(note.kind, 'message');
  assert.equal(note.what, '“opening two files should share one download”');
  assert.equal(note.quiz.ask, 'If downloads were 2 here, would this check be met?');
  assert.equal(note.quiz.choices[note.quiz.correct], 'No');
  assert.deepEqual(note.play.cases, [
    ['1', 'Check met'],
    ['2', 'Check not met'],
  ]);
  const boundary = claim("assert(items.length >= 3, 'the list should show at least three rows');");
  assert.equal(boundary.quiz.choices[boundary.quiz.correct], 'Yes');
  // A failure description, a computed value, a name first or a secret.
  assert.equal(claim("must(count === 1, 'no loading state in the file');")?.kind, undefined);
  assert.equal(
    claim("must(requests === (IPAD ? 2 : 1), 'should match the device');")?.kind,
    undefined,
  );
  assert.equal(claim("check('should open once', count === 1);")?.kind, undefined);
  assert.equal(
    claim("must(token === 'ghp_abcdefghijklmnop1234', 'should keep the token');")?.kind,
    undefined,
  );
});

test('a question about a term that is the same on both sides describes the edit instead', () => {
  const rule = (before, after) => open(change('src/ask.js', after, before))[0].note;
  const same = rule('if (full || !ready) return send(text);', 'if (!ready) return send(text);');
  assert.equal(same.quiz, null);
  assert.equal(same.what, 'Removes “full ||” from this line.');
  assert.equal(same.tier, 6);
  const tag = rule(
    '{item.via && <span>via {item.via}</span>}',
    '{item.via && <small title={item.via}>via {item.via}</small>}',
  );
  assert.equal(tag.quiz, null);
  // A changed limit or a changed result is the point of the edit.
  assert.ok(rule('if (total >= 70) return 0;', 'if (total >= 80) return 0;').quiz);
  assert.ok(rule('if (!ready) return send(text);', 'if (!ready) return queue(text);').quiz);
});

test('a guarded call asks whether the call happens, and a new line is never “changed”', () => {
  const rule = (after, before = '') => open(change('src/round.js', after, before))[0].note;
  const guard = rule('if (round.starter) setStarterRound((r) => r + 1);');
  assert.equal(guard.what, 'Calls setStarterRound only when round.starter counts as true.');
  assert.equal(guard.quiz.ask, 'If round.starter counts as false, what happens at this line?');
  assert.equal(guard.quiz.choices[guard.quiz.correct], 'Skips setStarterRound');
  const key = rule("if (event.key !== 'Escape') close();");
  assert.equal(key.what, "Calls close only when event.key isn’t 'Escape'.");
  assert.equal(key.quiz.choices[key.quiz.correct], 'Skips close');
  const awaited = rule('if (!saved) await save();');
  assert.equal(awaited.quiz.choices[awaited.quiz.correct], 'Calls save');
  // An else, two statements or a call on the checked value itself stay open questions.
  assert.equal(rule('if (ready) go(); else stop();').quiz, null);
  assert.equal(rule('if (list) list();').quiz, null);
  // A condition on a line with no removed counterpart is added, not changed.
  const added = rule('const a = 1;\nif (cart.items && cart.open) {', 'const a = 2;');
  assert.equal(added.what, 'Adds the check “cart.items && cart.open”.');
  const changed = rule('if (cart.items && cart.closed) {', 'if (cart.items && cart.open) {');
  assert.match(changed.what, /^Changes/);
});

test('the opening prefers a changed expectation, then a scenario, then changed code', () => {
  const code = change('src/fees.js', 'if (total >= 80) return 0;', 'if (total >= 70) return 0;');
  const paired = change(
    'test/fees.test.js',
    'assert.equal(fee(75), 5);',
    'assert.equal(fee(75), 0);',
  );
  assert.equal(opening('Raise the free shipping minimum', code, paired).note.kind, 'paired');
  assert.equal(
    opening('Raise the free shipping minimum', code).note.concept,
    'Boundary conditions',
  );
  const ui = change('src/Message.jsx', '<textarea id="message" aria-label=\'Message\' />');
  const story = change('tests/message.spec.js', draft);
  const guard = change('src/send.js', 'if (!ready) return;');
  assert.equal(opening('Keep the message draft', guard, ui, story).note.kind, 'storyboard');
  // A test with nothing in common with the changed code waits behind it.
  const unrelated = change(
    'tests/profile.spec.js',
    [
      "const nick = page.locator('#nickname');",
      "await nick.fill('Robin');",
      "await nick.press('Enter');",
      "assert.equal(await nick.inputValue(), 'Robin');",
    ].join('\n'),
  );
  assert.equal(
    opening('Charge shipping later', code, unrelated).note.concept,
    'Boundary conditions',
  );
  // With no other code, a test can still lead.
  assert.equal(opening('', unrelated).note.kind, 'storyboard');
});

const welcome = change(
  'src/ui/Onboarding.jsx',
  [
    'export function Welcome({ onPlan }) {',
    '  return (',
    '    <section className="welcome">',
    '      <h2>Welcome to your planner</h2>',
    '      <button className="go" onClick={() => onPlan(true)}>',
    '        Review plan <span aria-hidden="true">→</span>',
    '      </button>',
    '      <input placeholder="Plan name" aria-label="Name your plan" />',
    '    </section>',
    '  );',
    '}',
  ].join('\n'),
);
const fieldTest = (selector, text) =>
  [
    `const box = page.locator('${selector}');`,
    `await box.fill('${text}');`,
    "await box.press('Escape');",
    `await expect(box).toHaveValue('${text}');`,
  ].join('\n');

test('new words on screen lead over a test not tied to them, and make no claim about before', () => {
  const folder = change('tests/folder.spec.js', fieldTest('#folder', 'Notes'));
  for (const subject of ['', 'Add a welcome screen that offers a plan']) {
    const { note, story, steps, focus } = opening(subject, welcome, folder);
    assert.equal(note.kind, 'screen', subject);
    assert.equal(note.quiz, null);
    assert.equal(
      note.what,
      'New on screen: “Welcome to your planner” and the “Review plan” button',
    );
    assert.equal(note.check, 'What do you expect “Review plan” to do?');
    assert.equal(story.status, 'Visible text');
    assert.deepEqual(
      story.screen.items.map((i) => [i.role, i.value, i.ref.line]),
      [
        ['heading', 'Welcome to your planner', 4],
        ['button', 'Review plan', 6],
        ['field', 'Plan name', 8],
      ],
    );
    assert.ok(focus.proof.length && focus.proof.length <= 3);
    const asks = Object.fromEntries(followUps(steps, focus, story).map((a) => [a.id, a]));
    assert.match(asks.before.text, /no earlier version/);
    assert.deepEqual(asks.before.refs, []);
    assert.deepEqual(asks.try.list, [
      'Open the part of the app that shows “Welcome to your planner”.',
      'Type something in the “Name your plan” field.',
      'Press “Review plan” and see what happens.',
    ]);
    assert.ok(asks.checks.uncertain);
    assert.match(asks.checks.text, /None of the changed tests mention “Review plan”/);
    assert.equal(exampleFor(note), null);
  }
  // A test tied to the screen by a shared word alone waits behind it too.
  const loose = change('tests/plan.spec.js', fieldTest('#plan-notes', 'Buy milk'));
  assert.equal(opening('', welcome, loose).note.kind, 'screen');
  // A subject about something else lets a graded question about code lead.
  const code = change('src/fees.js', 'if (total >= 80) return 0;', 'if (total >= 70) return 0;');
  assert.equal(
    opening('Raise the free shipping minimum', welcome, code).note.concept,
    'Boundary conditions',
  );
  // A test that uses the new field leads: it shows what happens there.
  const tied = change(
    'tests/plan.spec.js',
    [
      "const name = page.getByLabel('Name your plan');",
      "await name.fill('Spring');",
      "await page.getByRole('button', { name: 'Review plan' }).click();",
      "await expect(name).toHaveValue('Spring');",
    ].join('\n'),
  );
  const lead = opening('', welcome, tied);
  assert.equal(lead.note.kind, 'storyboard');
  assert.equal(lead.focus.link, 'element');
  assert.equal(
    lead.note.what,
    'What happens to typed text after a click on the “Review plan” button?',
  );
});

test('only words a person will newly see count as new on screen', () => {
  const screen = (after, before = '') => open(change('src/Panel.jsx', after, before))[0].note;
  // Text that a removed line already shows only moved.
  const moved = screen(
    '<div>\n  <h2>Settings</h2>\n  <button>Save changes</button>\n</div>',
    '<section><h2>Settings</h2><button>Save changes</button></section>',
  );
  assert.notEqual(moved.kind, 'screen');
  // Code, comments, expressions alone and hidden decorations aren't words on screen.
  const noisy = screen(
    [
      '<div>',
      '  {/* <button>Old idea</button> */}',
      '  <span aria-hidden="true">→</span>',
      '  <p>{count}</p>',
      '  <button onClick={() => save(a > b)}>Save {count} items</button>',
      '</div>',
    ].join('\n'),
  );
  assert.equal(noisy.kind, 'screen');
  assert.deepEqual(
    noisy.screen.items.map((i) => [i.role, i.value]),
    [['button', 'Save … items']],
  );
  // A password field's words never lead a review.
  const secret = screen(
    '<label>Password</label>\n<input type="password" placeholder="Password" />',
  );
  assert.notEqual(secret.kind, 'screen');
  // A test file or a story file is never a screen.
  assert.notEqual(
    open(change('tests/Panel.test.jsx', '<button>Save</button>'))[0].note.kind,
    'screen',
  );
});

test('the story keeps every frame and value on its exact line and hides the answer', () => {
  const ui = change('src/Message.jsx', '<textarea id="message" aria-label=\'Message\' />');
  const { story, focus } = opening(
    'Keep the message draft',
    ui,
    change('tests/message.spec.js', draft),
  );
  assert.equal(story.kind, 'expectation');
  assert.equal(story.status, 'Test expectation · Not run');
  assert.deepEqual(
    story.frames.map((f) => [f.kind, f.title, f.ref.line, !!f.hidden]),
    [
      ['type', 'Type', 2, false],
      ['key', 'Press', 3, false],
      ['check', 'Check', 5, true],
    ],
  );
  assert.equal(story.frames[0].where, 'the “Message” box');
  assert.deepEqual(
    story.asides.map((a) => [a.code, a.ref.line]),
    [['reopen()', 4]],
  );
  assert.ok(story.added);
  assert.ok(focus.proof.length <= 3);
  const { story: pair } = opening(
    '',
    change('test/fees.test.js', 'assert.equal(fee(75), 5);', 'assert.equal(fee(75), 0);'),
  );
  assert.equal(pair.compare.before.value, '0');
  assert.equal(pair.compare.before.ref.old, true);
  assert.equal(pair.compare.after.value, '5');
  assert.equal(pair.compare.after.hidden, true);
  assert.equal(pair.added, false);
});

test('follow-up answers cite the patch, or say plainly what the patch cannot settle', () => {
  const ui = change(
    'src/Message.jsx',
    "export function Message() {\n  return <textarea aria-label='Message' />;\n}",
  );
  const spec = change('tests/message.spec.js', draft);
  const { steps, focus, story } = opening('Keep the message draft', ui, spec);
  const asks = Object.fromEntries(followUps(steps, focus, story).map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(asks), ['where', 'checks', 'before', 'try']);
  assert.match(asks.where.text, /points at “Message”/);
  assert.equal(asks.where.refs[0].ref.p, 'src/Message.jsx');
  assert.equal(asks.where.refs[0].ref.line, 2);
  assert.match(asks.checks.text, /Line 5 .*Bento didn’t run it/);
  assert.match(asks.before.text, /no earlier version/);
  assert.deepEqual(asks.try.list, [
    'Type “See you at six” in the “Message” box.',
    'Press Escape.',
    'Check that the field still shows “See you at six”.',
  ]);
  assert.deepEqual(
    asks.try.extra.map((a) => a.code),
    ['reopen()'],
  );
  // No shared name or element: the answer lists the changed code and says so.
  const lonely = opening(
    'Count downloads once',
    change('src/cache.js', 'export const keep = new Map();'),
    change(
      'scripts/smoke-files.mjs',
      "must(requests === 1, 'opening a file should share one download');",
    ),
  );
  const where = followUps(lonely.steps, lonely.focus, lonely.story)[0];
  assert.equal(lonely.note.kind, 'message');
  assert.ok(where.uncertain);
  assert.match(where.text, /couldn’t link this test to one changed line/);
  // Code: which tests mention it, or an honest gap.
  const code = opening(
    '',
    change('src/fees.js', 'if (total >= 80) return 0;', 'if (total >= 70) return 0;'),
  );
  const asked = followUps(code.steps, code.focus, code.story);
  assert.match(asked[1].text, /None of the changed tests mention fees/);
  assert.match(asked[2].text, /read like this before/);
  assert.equal(asked[2].refs[0].ref.old, true);
  assert.match(asked[3].text, /Try total at 79, 80 and 81/);
});

test('element selectors match where the same element is named, never a lookalike', () => {
  assert.deepEqual(selectorsOf('#atlas-ask'), [{ kind: 'id', value: 'atlas-ask' }]);
  assert.deepEqual(selectorsOf('button “Save”'), [{ kind: 'text', value: 'Save' }]);
  const id = { kind: 'id', value: 'atlas-ask' };
  assert.equal(selects(id, 'id="atlas-ask"'), 2);
  assert.equal(selects(id, "document.getElementById('atlas-ask')"), 1);
  assert.equal(selects(id, '.atlas-ask {'), 0);
  assert.equal(selects({ kind: 'class', value: 'pill' }, 'className="nav pill"'), 2);
  assert.equal(selects({ kind: 'class', value: 'pill' }, 'className="pillbox"'), 0);
  assert.equal(selects({ kind: 'text', value: 'Save' }, '<button>Save</button>'), 2);
  assert.equal(selects({ kind: 'text', value: 'Save' }, 'Saved'), 0);
});

test('a shareable example is fixed, offline content chosen only by the kind of change', () => {
  assert.deepEqual([...EXAMPLE_IDS].sort(), [...examples.IDS].sort());
  assert.equal(exampleFor({ kind: 'storyboard' }), 'draft');
  assert.equal(exampleFor({ kind: 'paired' }), 'expectation');
  assert.equal(exampleFor({ kind: 'message', claim: { op: '===', expected: '1' } }), 'once');
  assert.equal(exampleFor({ kind: 'message', claim: { op: '>=', expected: '3' } }), 'limit');
  assert.equal(exampleFor({ concept: 'Early returns', quiz: {} }), 'guard');
  assert.equal(exampleFor({ concept: 'Optional chaining', quiz: null }), 'missing');
  assert.equal(exampleFor({ concept: 'Conditional rendering', quiz: {} }), 'shown');
  // A kind with no matching example offers no example at all.
  assert.equal(exampleFor({ concept: 'Reading a change' }), null);
  assert.equal(exampleFor({ concept: 'Documentation' }), null);
  assert.equal(examples.exampleHtml.length, 1);
  for (const bad of ['constructor', '__proto__', 'toString', '', 'DRAFT', '../draft', null, 7])
    assert.throws(() => examples.exampleHtml(bad), /Unknown example/);
  for (const id of examples.IDS) {
    const html = examples.exampleHtml(id);
    assert.equal(html, examples.exampleHtml(id));
    assert.match(html, /Illustrative example · Not from a real project/);
    const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /connect-src 'none'/);
    assert.doesNotMatch(policy, /unsafe|https?:/);
    // No address, request, storage, inline handler, external file or frame.
    assert.doesNotMatch(
      html,
      /https?:\/\/|\bsrc=|\bhref=|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie|\bimport\(|<iframe|<img|<link|\son[a-z]+=/i,
    );
    assert.match(examples.fileName(id), /^Bento example – .+\.html$/);
  }
});

test('nothing from a private review can reach the example', () => {
  const secret = 'acme-internal-ledger';
  const files = [
    change(`src/${secret}/Message.jsx`, `<textarea id="${secret}" aria-label='Message' />`),
    change(
      `tests/${secret}.spec.js`,
      draft.replaceAll('See you at six', `Wire ${secret} totals`).replaceAll('Message', secret),
    ),
  ];
  const { note } = opening(`Ship ${secret}`, ...files);
  const id = exampleFor(note);
  const html = examples.exampleHtml(id);
  for (const word of [secret, 'Wire', 'totals', 'Message.jsx', '.spec.js'])
    assert.ok(!html.includes(word), word);
});
