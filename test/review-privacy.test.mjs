// What the first minute of a private review may show. A value that may be a
// password, key or token never appears in the automatic summary, while the
// patch stays exact for the full diff. A check that may not run is never
// graded or offered as verification. A comment, or text in a string, makes no
// claim about a screen. Patches come from made-up projects. Nothing runs.
import assert from 'node:assert/strict';
import test from 'node:test';
import core from '../electron/atlas-core.cjs';
import { hunksOf, walkthrough } from '../src/atlas/pullWalk.js';
import { quickReview } from '../src/atlas/quickReview.js';
import { storyOf } from '../src/atlas/reviewStory.js';
import { followUps } from '../src/atlas/reviewFollowups.js';
import { exampleFor } from '../src/atlas/reviewShare.js';
import { point, reviewIndex } from '../src/atlas/reviewEvidence.js';
import { comparePrompt } from '../src/atlas/reviewPrompt.js';
import {
  credential,
  exposes,
  guardFile,
  held,
  PRIVATE_LINE,
  shapes,
} from '../src/atlas/reviewPrivacy.js';
import { tileOf } from '../src/atlas/storySteps.js';

// A made-up value. Nothing in Bento knows it.
const SECRET = 'Orchid-Lantern-4471';

// A file whose patch replaces `before` with `after`, between optional
// context lines above and below.
function change(p, after, before = '', above = '', below = '') {
  const part = (s, sign) => (s ? s.split('\n').map((r) => sign + r) : []);
  const lines = [
    ...part(above, ' '),
    ...part(before, '-'),
    ...part(after, '+'),
    ...part(below, ' '),
  ];
  const left = lines.filter((l) => l[0] !== '+').length;
  const right = lines.filter((l) => l[0] !== '-').length;
  return {
    p,
    ...core.fileKind(p),
    status: !after ? 'removed' : !before && !above && !below ? 'added' : 'modified',
    minus: before ? before.split('\n').length : 0,
    plus: after ? after.split('\n').length : 0,
    patch: `@@ -1,${left} +1,${right} @@\n` + lines.join('\n'),
  };
}

// The opening exactly as the 60-second view gets it, and every word that view
// can put on screen before and after an answer: the chip and title, the
// picture, the question with its choices, hints and feedback, the proof lines,
// the effect, the try-it panel and every follow-up with its citations.
function opening(...files) {
  const { steps } = walkthrough(files, { local: true });
  const focus = quickReview(steps, '');
  const step = steps[focus.at];
  const { note } = step;
  const story = storyOf(steps, focus);
  const asks = followUps(steps, focus, story);
  const tiles = (story.frames || []).map((f) => [f.title, f.value, f.where, f.via, f.ref.text]);
  const shown = [
    story.status,
    story.title,
    story.quote,
    story.rule,
    story.effect,
    tiles,
    story.asides.map((a) => [a.code, a.ref.text]),
    story.screen?.items.map((i) => [i.value, i.name, i.ref.text]),
    story.compare && [
      story.compare.subject,
      story.compare.before.value,
      story.compare.after.value,
      story.compare.before.ref.text,
      story.compare.after.ref.text,
    ],
    note.check,
    note.lesson,
    note.quiz && [
      note.quiz.ask,
      note.quiz.choices,
      note.quiz.hint,
      note.quiz.why,
      ...(note.quiz.alternatives || []).map((q) => [q.ask, q.choices, q.hint, q.why]),
    ],
    note.play?.cases,
    note.play?.field,
    focus.proof.map((r) => r.text),
    focus.withheld.map((r) => r.text),
    asks.map((a) => [
      a.ask,
      a.text,
      a.list,
      (a.extra || []).map((x) => [x.code, x.ref.text]),
      a.refs.map((r) => [r.label, r.ref.text]),
    ]),
  ];
  return { steps, focus, step, note, story, asks, shown: JSON.stringify(shown) };
}
const ask = (o, id) => o.asks.find((a) => a.id === id);
const rowAt = (o, line) => o.step.hunk.rows.find((r) => r.now === line);

test('a value given to a password field, check or sign-in never reaches the first minute', () => {
  const cases = {
    'an alias named for the field': [
      "const pass = page.locator('#password');",
      `await pass.fill('${SECRET}');`,
      "await pass.press('Escape');",
      `await expect(pass).toHaveValue('${SECRET}');`,
    ],
    'an alias with an ordinary name': [
      "const box = page.locator('#password');",
      `await box.fill('${SECRET}');`,
      "await box.press('Escape');",
      `await expect(box).toHaveValue('${SECRET}');`,
    ],
    'a password check': [`assert.equal(validatePass('${SECRET}'), true);`],
    'a password function by another name': [`assert.equal(passwordCheck("${SECRET}"), true);`],
    'an authorization header in a message': [
      `must(reply === 'Bearer ${SECRET}', 'reply should match');`,
    ],
    'an authorization header as an argument': [`assert.equal(fee('Bearer ${SECRET}'), 2);`],
    'a skipped test': [
      "test.skip('later', () => {",
      `  assert.equal(fee('Bearer ${SECRET}'), 5);`,
      '});',
    ],
    'another field filled in a story': [
      "const draft = page.locator('#memo');",
      "await draft.fill('Milk');",
      `await page.locator('#password').fill('${SECRET}');`,
      "await draft.press('Escape');",
      "await expect(draft).toHaveValue('Milk');",
    ],
    'a page-level fill': [`await page.fill('input[type=password]', '${SECRET}');`],
    'a sign-in step': [`await login(page, 'robin', '${SECRET}');`],
    'a stored token': [`localStorage.setItem('token', '${SECRET}');`],
    'a wrapped expectation': ['await expect(passwordBox).toHaveValue(', `  '${SECRET}',`, ');'],
  };
  for (const [name, rows] of Object.entries(cases)) {
    for (const p of ['tests/editor.test.js', 'tests/editor.spec.ts']) {
      const o = opening(change(p, rows.join('\n')));
      assert.doesNotMatch(o.shown, new RegExp(SECRET), `${name} in ${p}`);
      assert.equal(o.note.quiz, null, name);
      // The patch itself is exact: the full diff still has every line.
      assert.ok(
        o.step.hunk.rows.some((r) => r.text.includes(SECRET)),
        name,
      );
      // Every line the opening cites exists, with its own number. A private
      // one is cited without its text.
      for (const ref of o.focus.withheld) {
        assert.equal(ref.withheld, true);
        assert.equal(ref.text, '');
        assert.ok(held(rowAt(o, ref.line)), name);
      }
      assert.ok(
        o.focus.proof.every((r) => !held(r)),
        name,
      );
      assert.ok(o.focus.proof.length + o.focus.withheld.length > 0, name);
    }
  }
  // When the only line holds the value, the opening says what changed in
  // plain words and cites that line by number.
  const only = opening(
    change('tests/vault.test.js', `assert.equal(validatePass('${SECRET}'), true);`),
  );
  assert.equal(only.story.title, 'Adds a test in vault.test.js.');
  assert.deepEqual(only.focus.proof, []);
  assert.deepEqual(
    only.focus.withheld.map((r) => [r.line, r.old, r.withheld]),
    [[1, false, true]],
  );
  assert.equal(ask(only, 'checks').refs[0].ref.withheld, true);
  assert.equal(ask(only, 'where').refs[0].ref.line, 1);
});

test('Python tests, keyword arguments, dictionaries and settings keep their secrets too', () => {
  for (const line of [
    `assert check_password("${SECRET}") is True`,
    `assert token == "Bearer ${SECRET}"`,
    `response = client.post("/login", data={"username": "robin", "password": "${SECRET}"})`,
    `user = make_user(name="robin", password="${SECRET}")`,
    `self.assertEqual(user.password, "${SECRET}")`,
    `os.environ["API_KEY"] = "${SECRET}"`,
  ]) {
    const o = opening(change('tests/test_vault.py', line));
    assert.doesNotMatch(o.shown, new RegExp(SECRET), line);
    assert.ok(held(rowAt(o, 1)), line);
  }
  for (const [p, line] of [
    ['config/app.yml', `password: ${SECRET}`],
    ['.env.example', `API_KEY=${SECRET}`],
    ['src/settings.js', `// token: ${SECRET}`],
    ['src/client.js', `const url = 'https://example.com/?access_token=${SECRET}';`],
  ]) {
    const o = opening(change(p, line));
    assert.doesNotMatch(o.shown, new RegExp(SECRET), p);
  }
});

test('a private value is followed to every other line of the change that repeats it', () => {
  const o = opening(
    change(
      'tests/vault.spec.js',
      [
        "test('opens the vault', async ({ page }) => {",
        "  const box = page.locator('#vault-password');",
        `  await box.fill('${SECRET}');`,
        "  await page.click('#open');",
        "  await expect(page.locator('#state')).toHaveText('Open');",
        '});',
      ].join('\n'),
    ),
    change(
      'src/vault.js',
      [
        'export function unlock(code) {',
        `  if (code === '${SECRET}') return 'Open';`,
        "  return 'Locked';",
        '}',
      ].join('\n'),
    ),
  );
  assert.doesNotMatch(o.shown, new RegExp(SECRET));
  const code = o.steps.find((s) => s.file.p === 'src/vault.js');
  assert.ok(held(code.hunk.rows[1]));
  assert.ok(!held(code.hunk.rows[2]));
  // Its citation keeps the place and drops the words.
  const cite = point(code, o.steps.indexOf(code), code.hunk.rows[1]);
  assert.deepEqual(
    [cite.p, cite.line, cite.old, cite.text, cite.withheld],
    ['src/vault.js', 2, false, '', true],
  );
});

test('ordinary values and checks that only name a password field stay on screen', () => {
  // A plain argument is not a secret, however private the project is.
  const plain = opening(change('test/fees.test.js', `assert.equal(fee('${SECRET}'), 9);`));
  assert.match(plain.shown, new RegExp(SECRET));
  assert.match(plain.note.quiz.ask, new RegExp(SECRET));
  // A field's selector, label or visibility names the field, not its value.
  const label = opening(
    change('tests/login.spec.js', "await expect(page.getByLabel('Password')).toBeVisible();"),
  );
  assert.deepEqual(label.focus.withheld, []);
  assert.deepEqual(
    label.focus.proof.map((r) => r.text),
    ["await expect(page.getByLabel('Password')).toBeVisible();"],
  );
  // A length rule on a password is still a question about the change.
  const rule = opening(
    change(
      'src/signup.js',
      "  if (password.length < 10) return 'Too short';",
      "  if (password.length < 8) return 'Too short';",
    ),
  );
  assert.ok(rule.note.quiz, 'the boundary question stays');
  assert.match(rule.shown, /password\.length/);
  // A draft story beside an unrelated, ordinary field still plays.
  const draft = opening(
    change(
      'tests/memo.spec.js',
      [
        "const draft = page.locator('#memo');",
        "await draft.fill('Milk and eggs');",
        "await draft.press('Escape');",
        "await expect(draft).toHaveValue('Milk and eggs');",
      ].join('\n'),
    ),
  );
  assert.equal(draft.note.kind, 'storyboard');
  // Names that only look like credentials: a tokenizer, a pinned note.
  for (const name of ['tokenize', '.note-pin', 'passCount', 'bypass', 'secretary'])
    assert.equal(credential(name), false, name);
  for (const name of ['validatePass', 'passwordCheck', '#password', 'API_KEY', 'userPin'])
    assert.equal(credential(name), true, name);
  // A commit in a link and a type check are not secrets.
  assert.deepEqual(
    shapes('https://github.com/a/b/blob/92fea05ad52f497056d9260cc0def5a5d6d082ea/src/x.js'),
    [],
  );
  assert.deepEqual(shapes('Authorization: `Bearer ${token}`'), []);
  assert.ok(shapes(`Bearer ${SECRET}`).length > 0);
  assert.ok(shapes('ghp_abcdefghijklmnop1234').length > 0);
  assert.ok(shapes('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJl').length > 0);
  const typed = change('src/web.js', "if (typeof token !== 'string') return null;");
  guardFile(typed, hunksOf(typed.patch));
  const [row] = hunksOf(typed.patch)[0].rows;
  assert.equal(held(row), false);
});

test('a check in a skipped, conditional or expected-to-fail test is never graded', () => {
  const was = '  assert.equal(fee(49), 3);';
  const now = '  assert.equal(fee(49), 7);';
  const around = {
    active: "test('fee', async () => {",
    skipped: "test.skip('fee', async () => {",
    conditional: 'if (process.env.SLOW) {',
    failing: "test.fail('known failure', async () => {",
    xit: "xit('fee', () => {",
  };
  const titles = {};
  for (const [name, top] of Object.entries(around)) {
    for (const p of ['test/fees.test.js', 'test/fees.test.ts']) {
      const o = opening(change(p, now, was, top, '});'));
      titles[name] = o.story.title;
      if (name === 'active') {
        assert.equal(o.note.kind, 'paired', p);
        assert.ok(o.note.quiz, p);
      } else {
        assert.equal(o.note.quiz, null, `${name} in ${p}`);
        assert.equal(o.note.behavior, undefined, `${name} in ${p}`);
        assert.doesNotMatch(o.story.status, /Test expectation/, name);
      }
    }
  }
  assert.deepEqual(titles, {
    active: 'Changes what the test expects from fee(49).',
    skipped: 'Changes a skipped test in fees.test.ts.',
    conditional: 'Changes a check that runs only in some cases in fees.test.ts.',
    failing: 'Changes a test marked to fail in fees.test.ts.',
    xit: 'Changes a skipped test in fees.test.ts.',
  });
  // A single new check inside a skipped block, the older reader's case.
  const single = opening(change('test/fees.test.js', now, '', around.skipped, '});'));
  assert.equal(single.note.quiz, null);
  assert.equal(single.story.title, 'Adds a skipped test in fees.test.js.');
  assert.match(ask(single, 'checks').text, /skipped test in fees\.test\.js, so it doesn’t run/);
  // Python: skipped, expected to fail and conditional.
  for (const [top, title] of [
    ['@pytest.mark.skip(reason="later")\ndef test_fee():', 'a skipped test'],
    ['@pytest.mark.xfail\ndef test_fee():', 'a test marked to fail'],
    ['def test_fee():\n    if SLOW:', 'a check that runs only in some cases'],
  ]) {
    const indent = top.includes('if SLOW') ? '        ' : '    ';
    const o = opening(
      change(
        'tests/test_fees.py',
        `${indent}assert fee(49) == 7`,
        `${indent}assert fee(49) == 3`,
        top,
      ),
    );
    assert.equal(o.note.quiz, null, top);
    assert.equal(o.story.title, `Changes ${title} in test_fees.py.`);
  }
  const python = opening(
    change(
      'tests/test_fees.py',
      '    assert fee(49) == 7',
      '    assert fee(49) == 3',
      'def test_fee():',
    ),
  );
  assert.equal(python.note.kind, 'paired');
});

test('what checks a change never offers a test that may not run as the answer', () => {
  const code = change(
    'src/fees.js',
    'export const fee = (total) => (total >= 50 ? 0 : 7);',
    'export const fee = (total) => (total >= 60 ? 0 : 7);',
  );
  const skipped = change(
    'test/fees.test.js',
    ["test.skip('fee', () => {", '  assert.equal(fee(55), 0);', '});'].join('\n'),
  );
  const o = opening(code, skipped);
  assert.equal(o.step.file.p, 'src/fees.js');
  const checks = ask(o, 'checks');
  assert.equal(
    checks.text,
    'Only test lines that may not run mention fee. They are skipped, marked to fail or inside a condition.',
  );
  assert.deepEqual(
    checks.refs.map((r) => [r.ref.p, r.ref.line]),
    [
      ['test/fees.test.js', 1],
      ['test/fees.test.js', 2],
    ],
  );
  assert.equal(checks.uncertain, true);
  // A test that always runs is the answer, with its line.
  const active = change(
    'test/fees.test.js',
    ["test('fee', () => {", '  expect(fee(55)).toBeDefined();', '});'].join('\n'),
  );
  const answer = ask(opening(code, active), 'checks');
  assert.match(answer.text, /^2 changed test lines mention fee\. Bento didn’t run them\.$/);
  assert.deepEqual(
    answer.refs.map((r) => [r.ref.p, r.ref.line, r.ref.text]),
    [
      ['test/fees.test.js', 1, "test('fee', () => {"],
      ['test/fees.test.js', 2, '  expect(fee(55)).toBeDefined();'],
    ],
  );
});

test('What checks it counts only the lines that name this function, even in a matching file', () => {
  const code = change(
    'src/fees.js',
    '  if (total >= 80) return 0;',
    '  if (total >= 70) return 0;',
    'export function delivery(total) {',
    '}',
  );
  const related = (lines) => change('test/fees.test.js', lines.join('\n'));
  const others = ["test('orders', () => {", '  const calls = [];', '  deliveryDate(88);'];
  const checks = (lines) => ask(opening(code, related([...lines, '});'])), 'checks');
  const active = checks([...others, '  assert.equal(delivery(75), 5);']);
  assert.equal(active.text, 'A changed test line mentions delivery. Bento didn’t run it.');
  assert.deepEqual(
    active.refs.map((r) => r.ref.line),
    [4],
  );
  const many = checks([...others, ...[60, 70, 75, 80].map((n) => `  delivery(${n});`)]);
  assert.match(many.text, /Showing 3 of 4 changed test lines that mention delivery/);
  assert.deepEqual(
    many.refs.map((r) => r.ref.line),
    [4, 5, 6],
  );
  const byFile = checks(others);
  assert.equal(byFile.uncertain, true);
  assert.match(byFile.text, /file names.*can’t tell.*delivery/i);
  assert.deepEqual(
    byFile.refs.map((r) => r.label),
    ['Similar file name'],
  );
  const skipped = checks([...others, "  test.skip('late', () => {", '    delivery(75);', '  });']);
  assert.equal(skipped.uncertain, true);
  assert.match(skipped.text, /may not run mention delivery/);
  assert.deepEqual(
    skipped.refs.map((r) => r.ref.line),
    [5],
  );
});

test('What checks it cites a single screen label at a time, including skipped mentions', () => {
  const screen = change(
    'src/Plan.jsx',
    'return <section><h1>Review charges</h1><button>Review plan</button></section>;',
  );
  const checks = (lines) =>
    ask(opening(screen, change('test/plan.test.js', lines.join('\n'))), 'checks');
  const active = checks([
    "page.getByText('Review planets');",
    "page.getByText('Review plan');",
    "page.getByText('Review charges');",
  ]);
  assert.equal(active.text, 'A changed test line mentions “Review plan”. Bento didn’t run it.');
  assert.deepEqual(
    active.refs.map((r) => r.ref.line),
    [2],
  );
  const skipped = checks([
    "test.skip('details', () => {",
    "  page.getByText('Review charges');",
    '});',
  ]);
  assert.equal(skipped.uncertain, true);
  assert.match(skipped.text, /may not run mention “Review charges”/);
  assert.deepEqual(
    skipped.refs.map((r) => r.ref.line),
    [2],
  );
});

test('a comment or text inside a string makes no claim about the screen', () => {
  const comment = opening(
    change('src/Dialog.jsx', '// <button>Save</button>', '// <button>Delete</button>'),
  );
  assert.equal(comment.story.title, 'Changes only comments in Dialog.jsx.');
  assert.equal(comment.story.status, 'Changed line');
  assert.equal(comment.story.screen, null);
  // The lines are quoted as written. Nothing Bento says about them claims a screen.
  const said = JSON.stringify([
    comment.story.title,
    comment.note.check,
    comment.note.lesson,
    comment.asks.map((a) => [a.text, a.list]),
  ]);
  assert.doesNotMatch(said, /interface|on screen|button|removes part/i);
  for (const [p, after, before] of [
    ['src/Dialog.jsx', '{/* <button>Save</button> */}', '{/* <button>Delete</button> */}'],
    ['src/page.css', '/* old buttons */', '/* buttons */'],
    ['public/index.html', '<!-- <h1>Welcome</h1> -->', '<!-- <h1>Hello</h1> -->'],
    ['app/views.py', '# show the welcome banner', '# show the banner'],
  ]) {
    const o = opening(change(p, after, before));
    assert.match(o.story.title, /^Changes only comments in /, p);
    assert.equal(o.note.quiz, null, p);
  }
  // A string's words are data until code shows them.
  const text = opening(
    change(
      'src/copy.js',
      '  Save your work before you go.',
      '  Save your work.',
      'export const notice = `',
      '`;',
    ),
  );
  assert.equal(text.story.title, 'Changes only text inside strings in copy.js.');
  // When a patch starts inside a template, Bento can't tell text from code.
  const unsure = opening(
    change('src/copy.js', '  await save();', '  await store();', 'Last line of a template.`;'),
  );
  assert.equal(unsure.story.title, 'Adds 1 line and removes 1 line in copy.js.');
});

test('new words on screen read one-line markup, never markup in quotes or comments', () => {
  const tag =
    'return <section><h1>Review charges</h1><button onClick={onReview}>Review plan</button></section>;';
  const multi = [
    'return (',
    '  <section>',
    '    <h1>Review charges</h1>',
    '    <button onClick={onReview}>Review plan</button>',
    '  </section>',
    ');',
  ].join('\n');
  for (const body of [tag, multi]) {
    const o = opening(
      change('src/Home.jsx', `export function BillingModal({ onReview }) {\n  ${body}\n}`),
    );
    assert.equal(o.note.kind, 'screen');
    assert.equal(o.story.title, 'New on screen: “Review charges” and the “Review plan” button');
    assert.deepEqual(
      o.story.screen.items.map((i) => [i.role, i.value]),
      [
        ['heading', 'Review charges'],
        ['button', 'Review plan'],
      ],
    );
  }
  for (const line of [
    "const label = '<button>Review plan</button>';",
    'const html = `<button>Review plan</button>`;',
    '// return <button>Review plan</button>;',
    '{/* <button>Review plan</button> */}',
    'if (count <limit) return null;',
  ]) {
    const o = opening(change('src/Home.jsx', `export function Home() {\n  ${line}\n}`));
    assert.notEqual(o.note.kind, 'screen', line);
  }
});

test('words in hidden or unrendered markup are not new on screen', () => {
  const screen = (body) =>
    opening(
      change('src/Beta.jsx', `export function Beta({ open }) {\n  return (\n${body}\n  );\n}`),
    );
  for (const body of [
    '<section hidden>\n  <h2>Coming soon</h2>\n  <button>Join the beta</button>\n</section>',
    '<section hidden={true}><h2>Coming soon</h2><button>Join the beta</button></section>',
    '<section\nhidden\nclassName="beta"\n>\n<h2>Coming soon</h2>\n<button>Join the beta</button>\n</section>',
    '<section aria-hidden="true"><h2>Coming soon</h2><button aria-label="Join the beta" /></section>',
    "<section style={{ display: 'none' }}><h2>Coming soon</h2><button>Join the beta</button></section>",
    '<template><h2>Coming soon</h2><button>Join the beta</button></template>',
  ])
    assert.notEqual(screen(body).note.kind, 'screen', body);
  // A condition can show them, and an icon hidden inside a button is only
  // decoration: the button's words still count.
  for (const body of [
    '<section hidden={!open}><h2>Coming soon</h2><button>Join the beta</button></section>',
    '<section data-hidden="x"><h2>Coming soon</h2><button>Join the beta</button></section>',
  ])
    assert.equal(
      screen(body).story.title,
      'New on screen: “Coming soon” and the “Join the beta” button',
    );
  assert.equal(
    screen('<button><span aria-hidden="true">×</span> Close the beta</button>').story.title,
    'New on screen: the “Close the beta” button',
  );
});

test('the opened views cite a private line without its text and never quote it as a rule', () => {
  const pin = change(
    'src/vault.js',
    'export const VAULT_PIN = 4471;',
    'export const VAULT_PIN = 1203;',
  );
  const limit = change(
    'src/shipping.js',
    '  if (total >= 80) return 0;',
    '  if (total >= 70) return 0;',
    'export function shipping(total) {',
    '  return 5;\n}',
  );
  const { steps } = walkthrough([pin, limit], { local: true });
  const index = reviewIndex(steps);
  const vault = index.entries.find((e) => e.ref.p === 'src/vault.js');
  assert.equal(vault.ref.withheld, true);
  assert.equal(vault.ref.text, '');
  // Bento's answer and citations, not the request the person typed.
  const answer = comparePrompt(index, 'Set the vault pin to 4471.').items;
  assert.doesNotMatch(JSON.stringify(answer.map((i) => [i.detail, i.refs])), /4471|1203/);
  // An ordinary limit is still compared with the request.
  const [free] = comparePrompt(index, 'Make shipping free on orders of $90 or more.').items;
  assert.equal(free.state, 'conflict');
  assert.match(free.detail, /total >= 80/);
});

test('the last check catches any generated words that would repeat a private value', () => {
  const file = change('tests/vault.test.js', `assert.equal(validatePass('${SECRET}'), true);`);
  guardFile(file, hunksOf(file.patch));
  assert.equal(exposes({ what: `Checks ${SECRET}.` }, file), true);
  assert.equal(exposes({ quiz: { choices: ['A', `the ${SECRET} one`] } }, file), true);
  assert.equal(exposes({ what: 'Adds a test in vault.test.js.' }, file), false);
  assert.equal(exposes({ what: 'Sends ghp_abcdefghijklmnop1234 along.' }, file), true);
  // Rows themselves are kept out of the check: the full diff stays exact.
  assert.equal(exposes({ row: { text: SECRET } }, file), false);
  // A private opening offers no example made from it, and every example is
  // fixed content anyway.
  assert.equal(exampleFor(opening(file).note), null);
  assert.equal(PRIVATE_LINE, 'Hidden here: may hold a password or key');
  assert.equal(typeof tileOf, 'function');
});
