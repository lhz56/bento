// Out-of-sample projects, unrelated to Bento, as real disposable Git
// repositories: a TypeScript app with a browser test, a Python package, a Go
// service with no tests, and commits built to mislead. Each review is read
// from Git like the app does, and every line it cites is checked against Git.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readLastCommit } from '../electron/local-changes.cjs';
import { walkthrough } from '../src/atlas/pullWalk.js';
import { quickReview } from '../src/atlas/quickReview.js';
import { storyOf } from '../src/atlas/reviewStory.js';
import { followUps } from '../src/atlas/reviewFollowups.js';
import { held } from '../src/atlas/reviewPrivacy.js';
// (git reads no settings from the computer it runs on; an empty file, since Windows' git can't read \\.\nul)
const EMPTY_GITCONFIG = path.join(os.tmpdir(), 'bento-test-empty.gitconfig');
fs.writeFileSync(EMPTY_GITCONFIG, '');
// (on Windows the temp folder is inside AppData, which Bento never opens as a project: test projects go in home)
const TEST_BASE = process.platform === 'win32' ? os.homedir() : os.tmpdir();

function repo(t, name) {
  const temp = fs.realpathSync.native(fs.mkdtempSync(path.join(TEST_BASE, 'bento-fixture-')));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const root = path.join(temp, name);
  fs.mkdirSync(root);
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  );
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args],
      {
        cwd: root,
        stdio: 'pipe',
        encoding: 'utf8',
        env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: EMPTY_GITCONFIG },
      },
    );
  const files = (map) => {
    for (const [p, text] of Object.entries(map)) {
      const file = path.join(root, p);
      if (text === null) fs.rmSync(file);
      else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
      }
    }
  };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const commit = (subject, map) => {
    files(map);
    git('add', '-A');
    git('commit', '-qm', subject);
  };
  // Review the last commit, then hold every citation up against Git.
  const review = async () => {
    const result = await readLastCommit(root, 'git', git('rev-parse', 'HEAD').trim());
    const { steps } = walkthrough(result.files, { local: true });
    const focus = quickReview(steps, result.commit.subject);
    const story = focus && storyOf(steps, focus);
    const asks = focus ? followUps(steps, focus, story) : [];
    const blob = (rev, p) => git('show', `${rev}:${p}`).split('\n');
    // A line that may hold a secret is cited without its text. Its place is
    // still exact: the patch row there matches Git and is the private one.
    const check = (ref) => {
      const lines = blob(ref.old ? 'HEAD^' : 'HEAD', ref.p);
      if (!ref.withheld) return assert.equal(lines[ref.line - 1], ref.text, `${ref.p}:${ref.line}`);
      assert.equal(ref.text, '');
      const row = steps[ref.at].hunk.rows.find(
        (r) => (ref.old ? r.old : r.now) === ref.line && (!ref.old || r.sign === '-'),
      );
      assert.ok(row && held(row), `${ref.p}:${ref.line}`);
      assert.equal(lines[ref.line - 1], row.text, `${ref.p}:${ref.line}`);
    };
    for (const f of story?.frames || []) [f.ref, f.def].filter(Boolean).forEach(check);
    for (const a of story?.asides || []) check(a.ref);
    for (const i of story?.screen?.items || []) check(i.ref);
    if (story?.compare) [story.compare.before.ref, story.compare.after.ref].forEach(check);
    for (const a of asks) [...a.refs, ...(a.extra || [])].forEach((r) => check(r.ref));
    for (const ref of focus?.withheld || []) check(ref);
    const opening = focus && steps[focus.at];
    return { steps, focus, story, asks: Object.fromEntries(asks.map((a) => [a.id, a])), opening };
  };
  return { commit, review };
}

test('a TypeScript app: a browser test keeps a note draft, and the editor names the field', async (t) => {
  const { commit, review } = repo(t, 'notes-app');
  commit('Start the note editor', {
    'src/NoteEditor.tsx': [
      'export function NoteEditor({ onClose }: { onClose: () => void }) {',
      '  return <textarea placeholder="Write a note" />;',
      '}',
      '',
    ].join('\n'),
    'tests/editor.spec.ts': [
      "import { test, expect } from '@playwright/test';",
      "test('opens', async ({ page }) => {",
      "  await page.goto('/');",
      '});',
      '',
    ].join('\n'),
  });
  commit('Keep the note draft when the editor closes', {
    'src/NoteEditor.tsx': [
      'export function NoteEditor({ draft, setDraft, onClose }: Props) {',
      '  return (',
      '    <textarea',
      '      placeholder="Write a note"',
      '      value={draft}',
      '      onChange={(e) => setDraft(e.target.value)}',
      '    />',
      '  );',
      '}',
      '',
    ].join('\n'),
    'tests/editor.spec.ts': [
      "import { test, expect } from '@playwright/test';",
      "test('opens', async ({ page }) => {",
      "  await page.goto('/');",
      "  const editor = page.getByPlaceholder('Write a note');",
      "  await editor.fill('Call the plumber');",
      "  await editor.press('Escape');",
      "  await page.getByRole('button', { name: 'Notes' }).click();",
      "  await expect(editor).toHaveValue('Call the plumber');",
      '});',
      '',
    ].join('\n'),
  });
  const { opening, story, asks } = await review();
  assert.equal(opening.file.p, 'tests/editor.spec.ts');
  assert.equal(opening.note.kind, 'storyboard');
  assert.deepEqual(
    story.frames.map((f) => f.title),
    ['Type', 'Press', 'Click', 'Check'],
  );
  assert.equal(story.frames[2].value, 'the “Notes” button');
  assert.equal(opening.note.what, 'What happens to typed text after Escape?');
  assert.match(asks.where.text, /points at “Write a note”/);
  assert.equal(asks.where.refs[0].ref.p, 'src/NoteEditor.tsx');
  assert.match(asks.before.text, /earlier version/);
});

test('a Python package: the expected tax changes in the test and the rate in the code', async (t) => {
  const { commit, review } = repo(t, 'pricing');
  commit('Add tax', {
    'pricing/tax.py':
      'RATE = 0.08\n\n\ndef with_tax(amount):\n    return round(amount * (1 + RATE))\n',
    'tests/test_tax.py':
      'from pricing.tax import with_tax\n\n\ndef test_with_tax():\n    assert with_tax(100) == 108\n',
  });
  commit('Use the new regional tax rate', {
    'pricing/tax.py':
      'RATE = 0.10\n\n\ndef with_tax(amount):\n    return round(amount * (1 + RATE))\n',
    'tests/test_tax.py':
      'from pricing.tax import with_tax\n\n\ndef test_with_tax():\n    assert with_tax(100) == 110\n',
  });
  const { opening, story, asks } = await review();
  assert.equal(opening.note.kind, 'paired');
  assert.deepEqual(opening.note.quiz.choices, ['108', '110']);
  assert.equal(story.compare.before.ref.old, true);
  assert.equal(story.compare.before.ref.line, 5);
  assert.match(asks.before.text, /line 5 expected 108/);
  // No changed line names with_tax, so the answer points at the changed file and says so.
  assert.ok(asks.where.uncertain);
  assert.equal(asks.where.refs[0].ref.p, 'pricing/tax.py');
});

test('a Go service with no tests: the moved limit leads and the gaps are stated', async (t) => {
  const { commit, review } = repo(t, 'thermostat');
  commit('Start', {
    'fan.go':
      'package main\n\nfunc fanOn(temp int) bool {\n\tif temp > 30 {\n\t\treturn true\n\t}\n\treturn false\n}\n',
  });
  commit('Start the fan sooner', {
    'fan.go':
      'package main\n\nfunc fanOn(temp int) bool {\n\tif temp >= 28 {\n\t\treturn true\n\t}\n\treturn false\n}\n',
  });
  const { opening, story, asks } = await review();
  assert.equal(opening.note.concept, 'Boundary conditions');
  assert.ok(opening.note.quiz);
  assert.equal(story.kind, 'code');
  assert.match(asks.checks.text, /None of the changed tests mention fanOn/);
  assert.ok(asks.checks.uncertain);
  assert.match(asks.before.text, /read like this before/);
});

test('a JavaScript label change without tests shows both versions of the words', async (t) => {
  const { commit, review } = repo(t, 'shop-ui');
  commit('Start', { 'src/Save.jsx': 'export const Save = () => <button>Save</button>;\n' });
  commit('Say what Save does', {
    'src/Save.jsx': 'export const Save = () => <button>Save draft</button>;\n',
  });
  const { opening, story, asks } = await review();
  assert.equal(story.kind, 'text');
  assert.equal(opening.note.tier, 3);
  assert.deepEqual(opening.note.quiz.choices, ['“Save”', '“Save draft”']);
  assert.doesNotMatch(opening.note.what, /Save draft/);
  assert.equal(story.compare.after.hidden, true);
  assert.match(asks.before.text, /read “Save”/);
  assert.equal(asks.before.refs[0].ref.old, true);
});

test('misleading commits: an unrelated, skipped, deleted, failure-worded or secret test never leads', async (t) => {
  const { commit, review } = repo(t, 'cart');
  const cart = (n) =>
    `export function shipping(total) {\n  if (total >= ${n}) return 0;\n  return 5;\n}\n`;
  const story = (prefix, field, text) =>
    [
      `${prefix}('keeps the field', async ({ page }) => {`,
      `  const box = page.locator('${field}');`,
      `  await box.fill('${text}');`,
      "  await box.press('Escape');",
      `  assert.equal(await box.inputValue(), '${text}');`,
      '});',
      '',
    ].join('\n');
  commit('Start', {
    'src/cart.js': cart(50),
    'tests/old.spec.js': story('test', '#nickname', 'Robin'),
  });
  // An unrelated profile test arrives with a change to shipping.
  commit('Raise the free shipping minimum', {
    'src/cart.js': cart(60),
    'tests/profile.spec.js': story('test', '#nickname', 'Robin Hood'),
  });
  assert.equal((await review()).opening.note.concept, 'Boundary conditions');
  // A skipped story, a deleted test, a failure message and a password field.
  commit('Raise it again', {
    'src/cart.js': cart(70),
    'tests/old.spec.js': null,
    'tests/skip.spec.js': story('test.skip', '#shipping-note', 'Leave at door'),
    'tests/login.spec.js': story('test', '#password', 'hunter2 for shipping'),
    'tests/message.spec.js': "must(shipping(70) === 0, 'lost free shipping');\n",
  });
  const { opening, steps } = await review();
  assert.equal(opening.note.concept, 'Boundary conditions');
  for (const s of steps)
    assert.ok(!['storyboard', 'message', 'paired'].includes(s.note?.kind), s.file.p);
});

test('a new project without tests: its first commit adds a screen, shown word for word', async (t) => {
  const { commit, review } = repo(t, 'garden-planner');
  commit('Start a garden planner', {
    'src/Planner.jsx': [
      'export function Planner({ beds, onAdd }) {',
      '  return (',
      '    <main>',
      '      <h1>Plan your garden</h1>',
      '      <p>{beds.length} beds so far</p>',
      '      <input placeholder="Tomatoes" aria-label="What to plant" />',
      '      <button className="add" onClick={() => onAdd()}>',
      '        Add a bed',
      '      </button>',
      '    </main>',
      '  );',
      '}',
      '',
    ].join('\n'),
    'src/beds.js': 'export const spacing = (crop) => (crop === "squash" ? 90 : 45);\n',
  });
  const { opening, story, asks } = await review();
  assert.equal(opening.note.kind, 'screen');
  assert.equal(opening.note.what, 'New on screen: “Plan your garden” and the “Add a bed” button');
  assert.deepEqual(
    story.screen.items.map((i) => [i.role, i.value]),
    [
      ['heading', 'Plan your garden'],
      ['text', '… beds so far'],
      ['field', 'Tomatoes'],
      ['button', 'Add a bed'],
    ],
  );
  assert.match(asks.before.text, /Planner\.jsx is new in this change/);
  assert.deepEqual(asks.try.list, [
    'Open the part of the app that shows “Plan your garden”.',
    'Type something in the “What to plant” field.',
    'Press “Add a bed” and see what happens.',
  ]);
});

test('a new project with tests: a browser test that uses the new field leads', async (t) => {
  const { commit, review } = repo(t, 'recipe-box');
  commit('Start a recipe box that keeps notes', {
    'src/NoteForm.jsx': [
      'export function NoteForm({ note, setNote, save }) {',
      '  return (',
      '    <form onSubmit={save}>',
      '      <h1>Recipe notes</h1>',
      '      <textarea aria-label="Recipe note" value={note} onChange={(e) => setNote(e.target.value)} />',
      '      <button>Save note</button>',
      '    </form>',
      '  );',
      '}',
      '',
    ].join('\n'),
    'tests/note.spec.js': [
      "import { test, expect } from '@playwright/test';",
      "test('keeps a saved note', async ({ page }) => {",
      "  const note = page.getByLabel('Recipe note');",
      "  await note.fill('Two eggs, one lemon');",
      "  await page.getByRole('button', { name: 'Save note' }).click();",
      '  await page.reload();',
      "  await expect(note).toHaveValue('Two eggs, one lemon');",
      '});',
      '',
    ].join('\n'),
    'tests/format.test.js': "import { fmt } from '../src/fmt.js';\nassert.equal(fmt(2), '2.00');\n",
  });
  const { opening, story, asks } = await review();
  assert.equal(opening.file.p, 'tests/note.spec.js');
  assert.equal(opening.note.kind, 'storyboard');
  assert.equal(
    opening.note.what,
    'What happens to typed text after a click on the “Save note” button?',
  );
  assert.deepEqual(
    story.frames.map((f) => [f.title, f.value]),
    [
      ['Type', 'Two eggs, one lemon'],
      ['Click', 'the “Save note” button'],
      ['Reload', 'the page'],
      ['Check', 'Two eggs, one lemon'],
    ],
  );
  assert.equal(story.frames[0].where, 'the “Recipe note” field');
  assert.match(asks.where.text, /points at “Recipe note”/);
  assert.deepEqual(asks.try.list, [
    'Type “Two eggs, one lemon” in the “Recipe note” field.',
    'Click the “Save note” button.',
    'Reload the page.',
    'Check that the field still shows “Two eggs, one lemon”.',
  ]);
});

test('misleading commits: a spaced-out input, a skipped pair and a secret in a story', async (t) => {
  const { commit, review } = repo(t, 'lookup');
  const code = (n) => `export const lookup = (s) => s.split(' ').length * ${n};\n`;
  commit('Start', {
    'src/lookup.js': code(2),
    'test/lookup.test.js':
      "import { lookup } from '../src/lookup.js';\nassert.equal(lookup('A  B'), 5);\n",
    'test/skip.test.js':
      "describe.skip('later', () => {\n  test('x', () => {\n    assert.equal(lookup('C'), 1);\n  });\n});\n",
  });
  commit('Count words differently', {
    'src/lookup.js': code(3),
    'test/lookup.test.js':
      "import { lookup } from '../src/lookup.js';\nassert.equal(lookup('A B'), 6);\n",
    'test/skip.test.js':
      "describe.skip('later', () => {\n  test('x', () => {\n    assert.equal(lookup('C'), 2);\n  });\n});\n",
    'tests/memo.spec.js': [
      "test('keeps the memo', async ({ page }) => {",
      "  const memo = page.locator('#memo');",
      "  await memo.fill('Milk');",
      "  await page.locator('#password').fill('made-up-content');",
      "  await memo.press('Escape');",
      "  await expect(memo).toHaveValue('Milk');",
      '});',
      '',
    ].join('\n'),
  });
  const { steps, opening, story, asks } = await review();
  for (const s of steps) {
    assert.notEqual(s.note?.kind, 'paired', s.file.p);
    assert.notEqual(s.note?.kind, 'storyboard', s.file.p);
  }
  const shown = JSON.stringify([opening.note.what, opening.note.quiz, story, asks]);
  assert.doesNotMatch(shown, /made-up-content|password/i);
});

test('misleading commits: a password in a test, a value reused in code, a skipped check and a comment', async (t) => {
  const { commit, review } = repo(t, 'vault');
  const secret = 'Juniper-Kettle-5523';
  commit('Start', {
    'src/vault.js': "export const unlock = (code) => (code === 'none' ? 'Open' : 'Locked');\n",
    'src/Lock.jsx': 'export function Lock() {\n  // <button>Delete</button>\n  return null;\n}\n',
    'tests/fee.test.js': "test.skip('fee', () => {\n  assert.equal(fee(49), 3);\n});\n",
  });
  commit('Open the vault with its code', {
    'src/vault.js': `export const unlock = (code) => (code === '${secret}' ? 'Open' : 'Locked');\n`,
    'src/Lock.jsx': 'export function Lock() {\n  // <button>Save</button>\n  return null;\n}\n',
    'tests/fee.test.js': "test.skip('fee', () => {\n  assert.equal(fee(49), 7);\n});\n",
    'tests/vault.spec.js': [
      "test('opens the vault', async ({ page }) => {",
      "  const box = page.locator('#vault-password');",
      `  await box.fill('${secret}');`,
      "  await box.press('Enter');",
      `  await expect(box).toHaveValue('${secret}');`,
      '});',
      '',
    ].join('\n'),
  });
  const { steps, story, asks, focus, opening } = await review();
  const shown = JSON.stringify([
    opening.note,
    story,
    asks,
    focus.proof.map((r) => r.text),
    focus.withheld,
  ]);
  assert.doesNotMatch(shown, new RegExp(secret));
  // The exact lines are still in the patch, for the full diff.
  assert.ok(steps.some((s) => s.hunk?.rows.some((r) => r.text.includes(secret))));
  const fee = steps.find((s) => s.file.p === 'tests/fee.test.js');
  assert.equal(fee.note.quiz, null);
  assert.equal(fee.note.what, 'Changes a skipped test in fee.test.js.');
  const lock = steps.find((s) => s.file.p === 'src/Lock.jsx');
  assert.equal(lock.note.what, 'Changes only comments in Lock.jsx.');
  for (const s of steps) assert.notEqual(s.note?.kind, 'screen', s.file.p);
});
