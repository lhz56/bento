// Git comparisons use real, disposable repositories. No network, real checkout, clipboard or AI.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { readLastCommit, readLocalChanges, readReviewLinks } from '../electron/local-changes.cjs';
import { reviewPoints } from '../electron/review-point.cjs';
import { commitPair, snapshot } from '../electron/local-git.cjs';
import { walkthrough } from '../src/atlas/pullWalk.js';
import { quickReview } from '../src/atlas/quickReview.js';
import { reviewIndex } from '../src/atlas/reviewEvidence.js';
import { fixDraft, reviewAgain, snapshotOf } from '../src/atlas/reviewFix.js';
import { impactList } from '../src/atlas/reviewImpact.js';
// (git reads no settings from the computer it runs on; an empty file, since Windows' git can't read \\.\nul)
const EMPTY_GITCONFIG = path.join(os.tmpdir(), 'bento-test-empty.gitconfig');
fs.writeFileSync(EMPTY_GITCONFIG, '');
// (on Windows the temp folder is inside AppData, which Bento never opens as a project: test projects go in home)
const TEST_BASE = process.platform === 'win32' ? os.homedir() : os.tmpdir();

function project(t) {
  const temp = fs.realpathSync.native(fs.mkdtempSync(path.join(TEST_BASE, 'bento-diff-')));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 }));
  const root = path.join(temp, 'a project');
  fs.mkdirSync(root);
  const file = (p) => path.join(root, p);
  // (each write gets its own time, 2 s after the last: Git for Windows compares file times to the second, and a test
  // rewrites a file faster than any person, so a same-size edit could otherwise look untouched to Git)
  let tick = Math.floor(Date.now() / 1000) + 5;
  const write = (p, value) => {
    fs.mkdirSync(path.dirname(file(p)), { recursive: true });
    fs.writeFileSync(file(p), value);
    fs.utimesSync(file(p), tick, tick);
    tick += 2;
  };
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  );
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Bento Test', '-c', 'user.email=test@example.invalid', ...args],
      {
        cwd: root,
        stdio: 'pipe',
        encoding: 'utf8',
        env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: EMPTY_GITCONFIG },
      },
    ).trim();
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'fixture');
  };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const read = (where = root) => readLocalChanges(where, 'git');
  const last = (head = git('rev-parse', 'HEAD')) => readLastCommit(root, 'git', head);
  return { root, temp, file, write, git, commit, read, last };
}
const get = (files, p) => files.find((f) => f.p === p);
const list = (files) => files.map((f) => [f.p, f.status]).sort();

test('a clean checkout can review its first commit, then an empty commit', async (t) => {
  const { read, write, git, last } = project(t);
  assert.equal((await read()).commit, null);
  await assert.rejects(last(''), /no commits yet/);
  write('main.js', 'if (price >= 5) return;\n');
  git('add', '.');
  git('commit', '-qm', 'First 🎉\u202e version', '-m', 'private body');
  const d = await read();
  assert.deepEqual(d.commit, { subject: 'First 🎉  version', parent: null, merge: false });
  assert.deepEqual(d.all, []);
  const initial = await last();
  assert.equal(initial.head, d.head);
  assert.deepEqual(initial.commit, d.commit);
  assert.deepEqual(list(initial.files), [['main.js', 'added']]);
  assert.doesNotMatch(JSON.stringify(initial), /private body|test@example/);
  git('commit', '--allow-empty', '-qm', 'empty');
  const empty = await last();
  assert.equal(empty.commit.parent, initial.head);
  assert.deepEqual(empty.files, []);
});

test('last commit ignores later staged and working content, including untracked and sensitive files', async (t) => {
  const { file, write, git, commit, read, last } = project(t);
  write('a.js', 'if (price > 5) return;\n');
  write('before.js', 'renamed();\n');
  write('deleted', 'gone\n');
  commit();
  git('mv', 'before.js', 'after.js');
  git('rm', '-q', 'deleted');
  write('a.js', 'if (price >= 5) return;\n');
  write('.env', 'DONT_SHOW_THIS=1');
  write('pic.png', Buffer.from([0, 12, 13]));
  write('big.txt', 'A'.repeat(330000));
  if (process.platform !== 'win32') fs.symlinkSync('.env', file('link'));
  commit();
  const review = await last();
  assert.equal(review.excluded, process.platform === 'win32' ? 1 : 2);
  assert.deepEqual(list(review.files), [
    ['a.js', 'modified'],
    ['after.js', 'renamed'],
    ['big.txt', 'added'],
    ['deleted', 'removed'],
    ['pic.png', 'added'],
  ]);
  assert.equal(get(review.files, 'after.js').from, 'before.js');
  assert.match(get(review.files, 'big.txt').reason, /too large/);
  assert.match(get(review.files, 'pic.png').reason, /no readable text/);
  assert.doesNotMatch(JSON.stringify(review), /DONT_SHOW_THIS|\.env/);
  assert.match(get(review.files, 'a.js').patch, /-if \(price > 5\).*\n\+if \(price >= 5\)/);
  write('a.js', 'inIndex();\n');
  git('add', 'a.js');
  write('a.js', 'onDisk();\n');
  write('other.txt', 'new\n');
  const index = fs.readFileSync(file('.git/index'));
  const now = (await read()).all;
  assert.equal(now.length, 2, JSON.stringify(now.map((f) => [f.p, f.status, f.reason || ''])));
  assert.deepEqual(await last(), review);
  assert.deepEqual(fs.readFileSync(file('.git/index')), index);
  assert.equal(fs.readFileSync(file('a.js'), 'utf8'), 'onDisk();\n');
});

test('a detached merge compares against its first parent and detects a stale review', async (t) => {
  const { root, write, git, commit, read, last } = project(t);
  write('base', 'base');
  commit();
  git('checkout', '-qb', 'side');
  write('feature', 'feature');
  commit();
  git('checkout', '-q', 'main');
  write('main', 'already here');
  commit();
  const parent = git('rev-parse', 'HEAD');
  git('merge', '--no-ff', '-qm', 'bring in side', 'side');
  git('checkout', '-q', '--detach');
  const d = await read();
  assert.equal(d.branch, '');
  assert.deepEqual(d.commit, { subject: 'bring in side', merge: true, parent });
  assert.deepEqual(list((await last()).files), [['feature', 'added']]);
  await assert.rejects(last(parent), /project changed/);
  await assert.rejects(last('HEAD~1'), /project changed/);
  const pending = await commitPair(root, 'git', d.head);
  git('commit', '--allow-empty', '-qm', 'moved');
  await assert.rejects(pending.verify(), /project changed/);
  await assert.rejects(last(d.head), /project changed/);
});

test('a shallow boundary cannot make the whole checkout look newly added', async (t) => {
  const { root, temp, git, write, commit, read } = project(t);
  write('existing.txt', 'already there\n');
  commit();
  write('added.txt', 'new\n');
  commit();
  const shallow = path.join(temp, 'shallow');
  git('clone', '-q', '--depth=1', pathToFileURL(root).href, shallow);
  const data = await read(shallow);
  assert.equal(data.commit.parent, git('rev-parse', 'HEAD^'));
  await assert.rejects(readLastCommit(shallow, 'git', data.head), /previous commit is unavailable/);
});

test('the index, working folder and combined picture are separate, read-only diffs', async (t) => {
  const { file, write, git, commit, read } = project(t);
  write('app.js', 'const label = 1;\nif (total > 50) return;\n');
  write('gone', 'gone\n');
  write('.gitignore', 'ignore.txt\n');
  commit();
  assert.deepEqual((await read()).all, []);
  write('app.js', 'const label = 1;\nif (total >= 50) return;\n');
  git('add', 'app.js');
  git('rm', '-q', 'gone');
  write('app.js', 'const label = 1;\nif (total >= 51) return;\n');
  write('new folder/一 two.js', 'newLine();\n');
  write('ignore.txt', 'must stay hidden\n');
  const index = fs.readFileSync(file('.git/index'));
  const result = await read();
  assert.equal(result.branch, 'main');
  assert.equal(result.head, git('rev-parse', 'HEAD'));
  assert.deepEqual(list(result.staged), [
    ['app.js', 'modified'],
    ['gone', 'removed'],
  ]);
  assert.deepEqual(list(result.unstaged), [
    ['app.js', 'modified'],
    ['new folder/一 two.js', 'untracked'],
  ]);
  assert.equal(result.all.length, 3);
  assert.match(get(result.staged, 'app.js').patch, /-if \(total > 50\).*\n\+if \(total >= 50\)/);
  assert.match(get(result.unstaged, 'app.js').patch, /-if \(total >= 50\).*\n\+if \(total >= 51\)/);
  assert.match(get(result.all, 'app.js').patch, /-if \(total > 50\).*\n\+if \(total >= 51\)/);
  const step = walkthrough(result.staged).steps.find((s) => s.file.p === 'app.js');
  assert.equal(step.note.line, 2);
  assert.equal(step.note.quiz.correct, 0);
  assert.deepEqual(fs.readFileSync(file('.git/index')), index);
  assert.match(fs.readFileSync(file('app.js'), 'utf8'), />= 51/);
});

test('edits can cancel in the combined view while both sides remain reviewable', async (t) => {
  const { write, git, commit, read } = project(t);
  write('a.js', 'original\n');
  write('b.js', 'original\n');
  commit();
  write('a.js', 'staged\n');
  git('add', 'a.js');
  git('rm', '-q', 'b.js');
  write('a.js', 'original\n');
  write('b.js', 'original\n');
  const { all, staged, unstaged } = await read();
  assert.deepEqual(all, []);
  assert.deepEqual(list(staged), [
    ['a.js', 'modified'],
    ['b.js', 'removed'],
  ]);
  assert.deepEqual(list(unstaged), [
    ['a.js', 'modified'],
    ['b.js', 'untracked'],
  ]);
});

test('before a first commit, count new and staged files only in their own scopes', async (t) => {
  const { write, git, read } = project(t);
  write('src/start.js', 'start();\n');
  git('add', 'src/start.js');
  write('anything.md', '');
  const result = await read();
  assert.equal(result.head, '');
  assert.equal(result.branch, 'main');
  assert.deepEqual(list(result.staged), [['src/start.js', 'added']]);
  assert.deepEqual(list(result.unstaged), [['anything.md', 'untracked']]);
  assert.equal(get(result.all, 'src/start.js').plus, 1);
  assert.match(get(result.all, 'anything.md').reason, /empty/);
});

test('never walks up from a nested folder, works in a linked checkout, notices moving index', async (t) => {
  const { root, temp, file, write, git, commit, read } = project(t);
  write('src/test.js', 'hello\n');
  commit();
  await assert.rejects(read(file('src')), /top folder/);
  await assert.rejects(read(temp), /top folder/);
  const linked = path.join(temp, 'linked');
  git('worktree', 'add', '--detach', '-q', linked, 'HEAD');
  fs.writeFileSync(path.join(linked, 'src/test.js'), 'other\n');
  const alt = await read(linked);
  assert.equal(alt.branch, '');
  assert.match(alt.all[0].patch, /\+other/);
  const snap = await snapshot(root, 'git');
  write('src/test.js', 'race\n');
  git('add', 'src/test.js');
  await assert.rejects(snap.verify(), /changed while/);
  await assert.rejects(readLocalChanges(root, path.join(root, 'missing-git')), /needs Git/);
  if (process.platform !== 'win32') {
    const moved = path.join(temp, 'moved');
    fs.renameSync(root, moved);
    fs.symlinkSync(moved, root);
    await assert.rejects(read(), /Choose a project folder/);
  }
});

test('ignores untracked builds, credentials, links and local conversion programs', async (t) => {
  const { temp, file, write, git, commit, read } = project(t);
  write('ui.js', 'v1\n');
  write('src/content.js', 'old\n');
  write('.env', 'PRIVATE_ENV\n');
  commit();
  write('ui.js', 'v2\n');
  write('.env', 'PRIVATE_ENV_NEW\n');
  write('id_rsa', 'PRIVATE_KEY\n');
  write('dist/app.js', 'PRIVATE_BUILD\n');
  write('secret.pem', 'PRIVATE_PEM\n');
  write('.gitattributes', '*.js filter=local diff=local\n');
  git('config', 'filter.local.clean', 'echo invoked > marker; cat');
  git('config', 'diff.local.textconv', 'echo invoked > marker; cat');
  git('config', 'core.fsmonitor', 'echo invoked > marker');
  if (process.platform !== 'win32') {
    const outside = path.join(temp, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'content.js'), 'PRIVATE_OUTSIDE\n');
    fs.rmSync(file('src'), { recursive: true });
    fs.symlinkSync(outside, file('src'));
    fs.symlinkSync(path.join(outside, 'content.js'), file('link.js'));
  }
  const result = await read();
  assert.ok(!fs.existsSync(file('marker')));
  assert.ok(result.excluded >= 3);
  assert.deepEqual(list(result.all), [
    ['.gitattributes', 'untracked'],
    ['ui.js', 'modified'],
  ]);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|\.env|secret\.pem|id_rsa/);
});

test('binary, oversized, deleted and CRLF files never get made-up line counts', async (t) => {
  const { file, write, commit, read } = project(t);
  write('normal.txt', 'hello\n');
  write('bye.js', 'first\nlast');
  write('touched', Buffer.from([0, 2, 3]));
  commit();
  write('normal.txt', 'hello\r\n');
  write('touched', Buffer.from([0, 2, 3]));
  fs.unlinkSync(file('bye.js'));
  write('image.bin', Buffer.from([1, 2, 0, 4]));
  write('big.log', Buffer.alloc(321000, 97));
  const { all } = await read();
  assert.deepEqual(list(all), [
    ['big.log', 'untracked'],
    ['bye.js', 'removed'],
    ['image.bin', 'untracked'],
  ]);
  assert.match(get(all, 'big.log').reason, /too large/);
  assert.match(get(all, 'image.bin').reason, /no readable/);
  assert.equal(get(all, 'bye.js').minus, 2);
  const step = walkthrough(all).steps.find((s) => s.file.p === 'bye.js');
  assert.equal(step.note.side, 'before');
  assert.equal(step.note.line, 1);
});

test('unresolved merges are listed once without interpreting conflict markers as code', async (t) => {
  const { write, git, commit, read } = project(t);
  write('both.js', 'first\n');
  commit();
  git('checkout', '-qb', 'other');
  write('both.js', 'other\n');
  commit();
  git('checkout', '-q', 'main');
  write('both.js', 'main\n');
  commit();
  assert.throws(() => git('merge', 'other'));
  const result = await read();
  assert.deepEqual(list(result.all), [['both.js', 'conflict']]);
  assert.equal(result.all[0].patch, '');
  assert.equal(result.staged.length, 0);
  assert.equal(result.unstaged.length, 1);
});

test('intent to add has no staged contents or phantom empty file', async (t) => {
  const { write, git, read } = project(t);
  write('idea.js', 'const draft = true;\n');
  git('add', '--intent-to-add', 'idea.js');
  const result = await read();
  assert.deepEqual(list(result.all), [['idea.js', 'added']]);
  assert.deepEqual(result.all, result.unstaged);
  assert.equal(result.staged.length, 0);
  assert.equal(result.all[0].plus, 1);
});

test('same-name assertions must import the edited function in the selected Git view', async (t) => {
  const { write, git, commit, read, last } = project(t);
  const source = (n) =>
    'export function shipping(total) {\n  if (total >= ' + n + ') return 0;\n  return 5;\n}\n';
  const edit = (target, expected = null) =>
    write(
      'test/shipping.test.js',
      "import { shipping } from '../" +
        target +
        "';\n" +
        '// Keep this note out of the review.\n' +
        '\n'.repeat(7) +
        'assert.equal(shipping(60), 5);\n' +
        (expected == null ? '' : 'assert.equal(shipping(75), ' + expected + ');\n'),
    );
  const request = 'Make shipping free at $80 or more.';
  const check = (data, scope, before = null) => {
    const files = data[scope] || data.files;
    const { steps } = walkthrough(files, { local: true });
    const revision = { scope, head: data.head, branch: data.branch, stamp: data.stamps[scope] };
    const result = reviewAgain(reviewIndex(steps), request, revision, before);
    const risk = impactList(steps, null).find((item) => item.file.p === 'src/shipping.js');
    return {
      item: result.items[0],
      draft: fixDraft(result, request, steps),
      risk,
      snapshot: snapshotOf(result, revision),
    };
  };
  const unresolved = ({ item, draft, risk }) => {
    assert.equal(item.state, 'check');
    assert.equal(item.agreed, false);
    assert.equal(item.comparison, null);
    assert.equal(risk.mismatch, undefined);
    assert.match(item.detail, /import/i);
    assert.match(draft, /Make shipping free/);
    assert.doesNotMatch(draft, /shipping\.js|assert\.equal|legacy/);
  };
  write('src/shipping.js', source(70));
  write('legacy/shipping.js', source(70));
  edit('legacy/shipping.js');
  commit();
  write('src/shipping.js', source(80));
  edit('legacy/shipping.js', 0);
  const first = await read();
  assert.doesNotMatch(JSON.stringify(first), /legacy|Keep this note/);
  const stale = check(first, 'all');
  unresolved(stale);
  edit('legacy/shipping.js', 5);
  unresolved(check(await read(), 'all', stale.snapshot));
  edit('src/shipping.js', 0);
  git('add', '-A');
  edit('legacy/shipping.js', 5);
  const split = await read();
  unresolved(check(split, 'all'));
  const staged = check(split, 'staged');
  assert.equal(staged.item.state, 'disagree');
  assert.equal(staged.item.comparison.predicted, '5');
  assert.equal(staged.item.refs.at(-1).line, 11);
  git('commit', '-qm', 'stage the direct import');
  assert.equal(check(await last(), 'last').item.state, 'disagree');
  git('restore', 'test/shipping.test.js');
  write('src/shipping.js', source(85));
  edit('src/shipping.js', 5);
  const working = await read();
  assert.doesNotMatch(JSON.stringify(working), /Keep this note/);
  assert.equal(check(working, 'unstaged').risk.checks[0].agrees, true);
});

test('a saved multiline fee correction still reveals a second problem in the changed test', async (t) => {
  const { write, commit, read, last } = project(t);
  const fee = (n, value) =>
    write(
      'src/shipping.js',
      [
        'export function shipping(total) {',
        '  if (total >= ' + n + ') {',
        '    return ' + value + ';',
        '  }',
        '  return 5;',
        '}',
        'const unrelated = true;',
        '',
      ].join('\n'),
    );
  const testFee = (n) =>
    write(
      'test/shipping.test.js',
      "import { shipping } from '../src/shipping.js';\nassert.equal(shipping(60), 5);\n" +
        (n == null ? '' : 'assert.equal(shipping(75), ' + n + ');\n'),
    );
  const check = async (before = null) => {
    const { all, head, branch, stamps } = await read();
    const { steps } = walkthrough(all, { local: true });
    const revision = { scope: 'all', head, branch, stamp: stamps.all };
    const result = reviewAgain(
      reviewIndex(steps),
      'Make shipping free at $80 or more.',
      revision,
      before,
    );
    return { all, item: result.items[0], snapshot: snapshotOf(result, revision) };
  };
  fee(70, 0);
  testFee(null);
  commit();
  fee(80, 5);
  testFee(0);
  const wrong = await check();
  assert.equal(wrong.item.state, 'check');
  assert.equal(wrong.item.refs[1].line, 3);
  fee(80, 0);
  const stale = await check(wrong.snapshot);
  assert.equal(stale.item.state, 'disagree');
  assert.equal(stale.item.comparison.source.line, 5);
  assert.equal(stale.item.comparison.source.text.trim(), 'return 5;');
  testFee(5);
  const fixed = await check(stale.snapshot);
  assert.ok(fixed.item.agreed);
  const code = fixed.all.find((f) => f.p === 'src/shipping.js');
  assert.equal(code.plus, 1);
  assert.equal(code.minus, 1);
  assert.match(code.patch, /\n }\n$/);
  assert.doesNotMatch(code.patch, /unrelated/);
  commit();
  assert.deepEqual((await last()).files, fixed.all);
});

test('a short event handler keeps the unchanged action in sight, with exact evidence on both sides', async (t) => {
  const { write, commit, read, last } = project(t);
  const before = [
    'export function install() {',
    "  addEventListener('vite:preloadError', (e) => {",
    '    try {',
    "      if (sessionStorage.getItem('again')) return;",
    "      sessionStorage.setItem('again', 'yes');",
    '    } catch { return; }',
    '    e.preventDefault();',
    '    location.reload();',
    '  });',
    '}',
  ];
  const after = [
    before[0],
    '  let away = false;',
    "  addEventListener('pagehide', () => (away = true));",
    "  addEventListener('pageshow', () => (away = false));",
    before[1],
    '    if (away) return;',
    ...before.slice(2),
  ];
  write('handler.js', before.join('\n') + '\n');
  commit();
  write('handler.js', after.join('\n') + '\n');
  const work = await read();
  commit();
  const saved = await last();
  assert.deepEqual(saved.files, work.all);
  const {
    steps: [{ note, hunk, file }],
  } = walkthrough(saved.files, { local: true });
  assert.equal(file.plus, 4);
  assert.equal(file.minus, 0);
  assert.ok(!file.incomplete);
  for (const r of hunk.rows) {
    if (r.old) assert.equal(r.text, before[r.old - 1]);
    if (r.now) assert.equal(r.text, after[r.now - 1]);
  }
  assert.equal(note.line, 6);
  assert.match(note.what, /reload/);
  const quiz = [note.quiz, ...note.quiz.alternatives];
  assert.deepEqual(
    quiz.map((q) => [q.label, q.evidence, q.choices[q.correct]]),
    [
      ['Leaving', 3, 'No'],
      ['Staying', 2, 'Yes'],
      ['Back again', 4, 'Yes'],
    ],
  );
  assert.doesNotMatch(JSON.stringify(note), /is null/);
  assert.match(note.quiz.why, /pagehide sets away to true/);
});

test('an exact staged move remains one step, even when the new file is edited again', async (t) => {
  const { write, git, commit, read } = project(t);
  write('before.js', 'if (size > 1) return;\n');
  commit();
  git('mv', 'before.js', 'after.js');
  const moved = await read();
  assert.deepEqual(list(moved.all), [['after.js', 'renamed']]);
  assert.equal(moved.all[0].from, 'before.js');
  assert.equal(moved.staged[0].patch, '');
  assert.equal(moved.unstaged.length, 0);
  write('after.js', 'if (size >= 1) return;\n');
  const edits = await read();
  assert.deepEqual(list(edits.all), [['after.js', 'renamed']]);
  assert.equal(edits.all[0].from, 'before.js');
  assert.equal(edits.all[0].minus, 1);
  assert.equal(edits.all[0].plus, 1);
  assert.equal(edits.staged[0].patch, '');
  assert.deepEqual(list(edits.unstaged), [['after.js', 'modified']]);
  assert.equal(edits.unstaged[0].patch, edits.all[0].patch);
});

test('file order leads with a behavior question, keeps jumps stable and skips duplicate prompts', async (t) => {
  const { write, read } = project(t);
  write('z.js', "localStorage.setItem(PREFIX + id, '1');\n");
  write('long.js', 'console.log(true);\n'.repeat(60));
  write('price.js', 'if (total > 50) return 1;\n');
  write('duplicate.js', 'if (total > 50) return 1;\n');
  const walk = walkthrough((await read()).all, { local: true });
  assert.equal(walk.steps[0].file.p, 'z.js');
  assert.equal(walk.steps.filter((s) => s.note?.quiz).length, 2);
  for (const file of walk.files) assert.equal(walk.steps[file.start].file, file);
});

test('a brief review predicts the return at the changed boundary and keeps both lines of proof', async (t) => {
  const { write, commit, read, last } = project(t);
  const price = (limit, fallback = '5') =>
    write(
      'fee.js',
      `function fee(total) {\n  if (total >= ${limit}) return 0;\n  return ${fallback};\n}\n`,
    );
  price(70);
  commit();
  price(80);
  commit();
  price(90);
  for (const [files, value] of [
    [(await last()).files, 75],
    [(await read()).all, 85],
  ]) {
    const { steps } = walkthrough(files, { local: true });
    const { at, trial, proof } = quickReview(steps);
    const { note } = steps[at];
    assert.match(note.quiz.ask, new RegExp(`exactly ${value}`));
    assert.equal(note.quiz.choices[note.quiz.correct], '5');
    assert.deepEqual(
      proof.map((row) => [row.old, row.now]),
      [
        [2, null],
        [null, 2],
        [3, 3],
      ],
    );
    assert.equal(trial.initial, value);
    assert.deepEqual(trial.results(value), ['0', '5']);
    assert.deepEqual(trial.results(trial.min), ['5', '5']);
    assert.deepEqual(trial.results(trial.max), ['0', '0']);
  }
  price(90, 'readFee()');
  const { steps } = walkthrough((await read()).all, { local: true });
  assert.equal(quickReview(steps).trial, undefined);
  assert.equal(steps[0].note.quiz.evidence, undefined);
});

test('a short review selects an action before a visual guard and respects reversed button order', async (t) => {
  const { write, read } = project(t);
  write('label.jsx', 'return label && <span>{label}</span>;\n');
  const sample = async (buttons, guard, between = '') => {
    write(
      'dialog.js',
      [
        'async function show() {',
        '  const { response } = await dialog.showMessageBox(win, {',
        '    message: "Keep editing?",',
        `    buttons: ${buttons},`,
        '  });',
        between,
        guard,
        '}',
      ].join('\n'),
    );
    const { steps } = walkthrough((await read()).all, { local: true });
    const focus = quickReview(steps);
    return { ...focus, ...steps[focus.at] };
  };
  const buttons = '["Cancel", "Continue"]';
  const check = 'if (response !== 1) return null;';
  const { note, proof } = await sample(buttons, check);
  assert.equal(note.quiz.choices[note.quiz.correct], 'Continue');
  assert.deepEqual(
    proof.map((r) => r.now),
    [4, 7],
  );
  for (const invalid of [
    [buttons, check, 'other();'],
    [buttons, 'if (response !== 0 && ready) return;'],
    [buttons + ', ...options', check],
    [buttons + ', buttons: ["A","B"]', check],
    ['[label, "Cancel"]', check],
    ['["OK", "OK"]', check],
    ['["OK", "Cancel", "Other"]', check],
  ])
    assert.notEqual((await sample(...invalid)).note.concept, 'Confirmation dialogs');
});

test('only graded claims with visible evidence lead the overview, leaving discussion for the rest', async (t) => {
  const { write, read } = project(t);
  assert.equal(quickReview([]), null);
  write('blank.bin', Buffer.from([0, 1, 2, 0]));
  const review = async () => {
    const { steps } = walkthrough((await read()).all, { local: true });
    const focus = quickReview(steps);
    return focus && { ...focus, ...steps[focus.at] };
  };
  assert.equal(await review(), null);
  write('notes.md', '# Notes\n');
  const reflection = await review();
  assert.equal(reflection.note.quiz, null);
  assert.equal(reflection.proof[0].text, '# Notes');
  write('index.html', '<h1 class="intro">Read your change</h1>\n');
  assert.match((await review()).note.quiz.ask, /browser tab/);
  write('style.css', 'button {\n  border: 6px solid transparent;\n}\n');
  assert.match((await review()).note.quiz.ask, /transparent border/);
  // A guarded render that adds no words. One that adds a button, even on one
  // line, opens as new words on screen (see review-privacy.test.mjs).
  write('visible.jsx', 'return enabled && <Links items={callers} />;\n');
  write('dialog.js', 'if (!enabled || isBusy()) return;\n');
  const step = await review();
  assert.match(step.note.quiz.ask, /enabled counts as false.*call isBusy/);
  assert.equal(step.note.quiz.choices[step.note.quiz.correct], 'No');
  assert.equal(step.proof[0].text, 'if (!enabled || isBusy()) return;');
});

test('a page can compare its actual heading with a different tab title in the same patch', async (t) => {
  const { write, read } = project(t);
  const page = async (title, padding = 0) => {
    write(
      'index.html',
      `<html>\n<head>\n${title}\n</head>\n<body>\n${'<hr>\n'.repeat(padding)}<h1>City guide</h1>\n</body>\n</html>`,
    );
    const files = (await read()).all;
    const { steps } = walkthrough(files, { local: true });
    const review = quickReview(steps);
    const { note } = steps[review.at];
    assert.equal(walkthrough(files).steps[0].note.quiz, null);
    return { ...review, quiz: note.quiz };
  };
  const title = '<title>City guide · Food &amp; parks</title>';
  const { proof, quiz } = await page(title, 96);
  assert.deepEqual(quiz.choices, ['City guide', 'City guide · Food & parks']);
  assert.equal(quiz.choices[quiz.correct], 'City guide · Food & parks');
  assert.deepEqual(
    proof.map((r) => r.now),
    [3, 102],
  );
  for (const other of [
    '<title>City guide</title>',
    '<title>${name}</title>',
    '<title>City guide &#12345;</title>',
    '  <!--\n' + title + '\n  -->',
    title + '\n<title>Duplicate</title>',
    '<svg>\n' + title + '\n</svg>',
  ]) {
    const { quiz } = await page(other);
    assert.equal(quiz.evidence, undefined);
    assert.deepEqual(quiz.choices, ['Yes', 'No']);
  }
  assert.equal((await page(title, 270)).quiz.evidence, undefined);
});

test('review links find unchanged users, direct tests and one layer of indirect tests, without returning source', async (t) => {
  const { write, root, commit, read, file } = project(t);
  write('src/shipping.js', 'export function shipping(total){return 10;}');
  write(
    'src/cart.js',
    "import {shipping} from './shipping.js';\nexport const quote=shipping(10);\n// PRIVATE_DETAIL",
  );
  write('test/cart.test.js', "import {quote} from '../src/cart.js';");
  write('test/fees.spec.ts', "import {shipping} from '../src/shipping.js';");
  write('secret.js', "import './src/shipping.js';");
  write('src/unused.js', 'export const id=3;');
  fs.symlinkSync('cart.js', file('src/symlink.js'));
  commit();
  write('src/shipping.js', 'export function shipping(total){return 15;}');
  const { stamps } = await read();
  const scan = () => readReviewLinks(root, 'git', { scope: 'all', stamp: stamps.all });
  const result = await scan();
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_DETAIL|secret\.js|symlink|unused|export |import /,
  );
  assert.deepEqual(result.rows, [
    {
      target: 'src/shipping.js',
      retired: false,
      users: ['src/cart.js'],
      tests: [
        { p: 'test/fees.spec.ts', via: null },
        { p: 'test/cart.test.js', via: 'src/cart.js' },
      ],
    },
  ]);
  await assert.rejects(
    readReviewLinks(root, 'git', { scope: 'unstaged', stamp: stamps.all }),
    /project changed/,
  );
  write('src/shipping.js', 'export function shipping(total){return 11;}');
  await assert.rejects(scan(), /project changed/);
});
test('links are pinned to the selected commit, index or disk version, including stale imports after a rename', async (t) => {
  const { write, root, commit, read, git, last } = project(t);
  const link = (scope, data) => readReviewLinks(root, 'git', { scope, stamp: data.stamps[scope] });
  write('src/charge.ts', 'export const fee=1;');
  write('src/order.ts', 'export const order=true;');
  commit();
  write('src/charge.ts', 'export const fee=2;');
  write('src/order.ts', "import {fee} from './charge';");
  commit();
  const previous = await last();
  write('src/charge.ts', 'export const fee=3;');
  git('add', 'src/charge.ts');
  write('src/order.ts', 'export const order=1;');
  write('src/charge.ts', 'export const fee=4;');
  write('src/new.ts', "import {fee} from './charge';");
  const changes = await read();
  const users = async (scope, data) =>
    (await link(scope, data)).rows.find((x) => x.target === 'src/charge.ts')?.users;
  assert.deepEqual(await users('last', previous), ['src/order.ts']);
  assert.deepEqual(await users('staged', changes), ['src/order.ts']);
  assert.deepEqual(await users('unstaged', changes), ['src/new.ts']);
  assert.deepEqual(await users('all', changes), ['src/new.ts']);
  commit();
  git('mv', 'src/charge.ts', 'src/fee.ts');
  const result = await link('all', await read());
  assert.deepEqual(
    result.rows.find((r) => r.retired),
    { target: 'src/charge.ts', retired: true, users: ['src/new.ts'], tests: [] },
  );
});

test('an importer replaced with a link is absent from disk effects and kept in staged effects', async (t) => {
  if (process.platform === 'win32') return t.skip('symlink privilege');
  const { root, file, write, commit, git, read } = project(t);
  write('lib/fee.js', 'export const fee = 1;');
  write('lib/cart.js', "import { fee } from './fee.js';");
  commit();
  write('lib/fee.js', 'export const fee = 2;');
  git('add', 'lib/fee.js');
  fs.unlinkSync(file('lib/cart.js'));
  fs.symlinkSync('fee.js', file('lib/cart.js'));
  const { stamps } = await read();
  const links = (scope) => readReviewLinks(root, 'git', { scope, stamp: stamps[scope] });
  assert.equal((await links('all')).rows.length, 0);
  assert.deepEqual((await links('staged')).rows[0].users, ['lib/cart.js']);
});

function revisit(root, saved = null) {
  return readLocalChanges(root, 'git', null, { saved });
}

test('saving a review point is explicit, bounded, and contains no literal project data', async (t) => {
  const { root, temp, write, git, commit } = project(t);
  write('private/fee.js', 'export const fee = 1;\n');
  commit();
  write('private/fee.js', 'export const fee = 5; // local canary\n');
  write('.env', 'PASSWORD=must-not-appear');
  const profile = path.join(temp, 'profile');
  const store = reviewPoints(profile);
  const opened = store.offer(root, await revisit(root));
  assert.equal(opened.point, undefined);
  assert.equal(opened.reviewPoint.canSave, true);
  assert(!fs.existsSync(profile));
  const newer = store.offer(root, await revisit(root));
  await assert.rejects(store.change(root, opened.reviewPoint.token, 'save'), /out of date/);
  await assert.rejects(store.change(temp, newer.reviewPoint.token, 'save'), /out of date/);
  await assert.rejects(store.change(root, newer.reviewPoint.token, 'wipe'), /out of date/);
  const when = await store.change(root, newer.reviewPoint.token, 'save');
  const afterRestart = reviewPoints(profile);
  const saved = await afterRestart.read(root);
  assert.equal(saved.at, when);
  assert.equal(saved.files.length, 1);
  assert.deepEqual(Object.keys(saved).sort(), ['at', 'branch', 'files', 'head', 'salt']);
  assert.equal(await afterRestart.read(temp), null);
  const dir = path.join(profile, 'review-points');
  const [file] = fs.readdirSync(dir);
  const raw = file + fs.readFileSync(path.join(dir, file), 'utf8');
  for (const forbidden of [
    root,
    'a project',
    'private',
    'fee.js',
    'local canary',
    'main',
    git('rev-parse', 'HEAD'),
    '.env',
    'must-not-appear',
  ])
    assert(!raw.includes(forbidden), forbidden);
  assert(!JSON.stringify(newer).includes(saved.salt));
  const current = afterRestart.offer(root, await revisit(root, saved));
  assert.deepEqual(current.since, []);
  await afterRestart.change(root, current.reviewPoint.token, 'forget');
  assert.equal(await store.read(root), null);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('clearing points works for moved projects and leaves unrelated data alone', async (t) => {
  const { root, temp, write } = project(t);
  const store = reviewPoints(temp);
  const dir = path.join(temp, 'review-points');
  assert.equal(await store.count(), 0);
  await store.clear();
  assert(!fs.existsSync(dir));
  write('file.js', 'let amount = 8;\n');
  const data = await revisit(root);
  for (const folder of [root, path.join(temp, 'moved')]) {
    const { reviewPoint } = store.offer(folder, data);
    await store.change(folder, reviewPoint.token, 'save');
  }
  fs.renameSync(root, path.join(temp, 'elsewhere'));
  const keep = path.join(dir, 'notes.json');
  fs.writeFileSync(keep, 'keep');
  assert.equal(await store.count(), 2);
  await store.clear();
  assert.equal(await store.count(), 0);
  assert.equal(await store.read(root), null);
  assert.equal(fs.readFileSync(keep, 'utf8'), 'keep');
});

test('a linked review-points folder is never followed', async (t) => {
  const { root, temp, write } = project(t);
  const store = reviewPoints(temp);
  write('fee.js', 'const fee = 5;');
  const { reviewPoint } = store.offer(root, await revisit(root));
  const name = 'a'.repeat(64) + '.json';
  write(name, 'keep');
  fs.symlinkSync(root, path.join(temp, 'review-points'), 'junction');
  assert.deepEqual(await store.read(root), { unreadable: true });
  await assert.rejects(store.change(root, reviewPoint.token, 'save'), /unavailable/);
  await assert.rejects(store.change(root, reviewPoint.token, 'forget'), /unavailable/);
  await assert.rejects(store.clear(), /unavailable/);
  assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), 'keep');
});

test('return review combines several commits and new local edits, with a stable earlier side', async (t) => {
  const { root, write, commit, git } = project(t);
  write('fee.js', 'export function fee(total) {\n  if (total >= 70) return 0;\n  return 5;\n}\n');
  write('retired.js', 'export const retired = true;\n');
  write('account.pem', 'credential text\n');
  commit();
  const saved = (await revisit(root)).point;
  write('fee.js', 'export function fee(total) {\n  if (total >= 75) return 0;\n  return 5;\n}\n');
  write('account.pem', 'must not appear\n');
  commit();
  git('rm', '-q', 'retired.js');
  commit();
  write('fee.js', 'export function fee(total) {\n  if (total >= 80) return 0;\n  return 5;\n}\n');
  write(
    'fee.test.js',
    "import { fee } from './fee.js';\nimport assert from 'node:assert/strict';\nassert.equal(fee(75), 0);\n",
  );
  const current = await revisit(root, saved);
  assert.equal(current.sinceInfo.commits, 2);
  assert.equal(current.sinceInfo.earlierEdits, 0);
  assert.equal(current.sinceInfo.at, saved.at);
  assert.deepEqual(current.since.map((f) => f.p).sort(), ['fee.js', 'fee.test.js', 'retired.js']);
  const patch = current.since.find((f) => f.p === 'fee.js').patch;
  assert.match(patch, /-.*>= 70/);
  assert.match(patch, /\+.*>= 80/);
  assert(!patch.includes('>= 75'));
  assert(!JSON.stringify(current).includes('must not appear'));
  assert.equal(current.all.length, 2);
  assert.equal(current.since.find((f) => f.p === 'retired.js').status, 'removed');
  const { steps } = walkthrough(current.since, { local: true });
  assert(steps.length >= 3);
  const scan = { scope: 'since', stamp: current.stamps.since };
  assert(await readReviewLinks(root, 'git', scan, { saved }));
  await assert.rejects(readReviewLinks(root, 'git', scan), /changed/);
  write('fee.test.js', '// a later edit\n');
  await assert.rejects(readReviewLinks(root, 'git', scan, { saved }), /changed/);
});

test('a committed move counts once, unless the earlier draft had different contents', async (t) => {
  const { root, write, git, commit } = project(t);
  write('rules.js', 'export const fee = 5;\n');
  commit();
  const clean = (await revisit(root)).point;
  write('rules.js', 'export const fee = 8;\n');
  const dirty = (await revisit(root)).point;
  git('restore', 'rules.js');
  git('mv', 'rules.js', 'shipping.js');
  commit();
  const moved = await revisit(root, clean);
  // (says what it saw instead, so a platform difference can be read from the log)
  const seen = JSON.stringify(moved.since.map((f) => [f.p, f.status, f.from || null]));
  assert.equal(moved.since.length, 1, seen);
  assert.equal(moved.since[0].status, 'renamed');
  assert.equal(moved.since[0].from, 'rules.js');
  assert.equal(moved.since[0].p, 'shipping.js');
  const changed = await revisit(root, dirty);
  assert.equal(changed.sinceInfo.earlierEdits, 1);
  assert(!changed.since.some((f) => f.status === 'renamed'));
});

test('a committed move counts once even when the file\u2019s times no longer match Git\u2019s', async (t) => {
  // (Git for Windows keeps coarser file times, so a committed file on disk never matches its index times there)
  const { root, write, git, commit, file } = project(t);
  write('rules.js', 'export const fee = 5;\n');
  commit();
  const clean = (await revisit(root)).point;
  git('mv', 'rules.js', 'shipping.js');
  commit();
  const later = new Date(Date.now() + 60_000);
  fs.utimesSync(file('shipping.js'), later, later);
  const moved = await revisit(root, clean);
  const seen = JSON.stringify(moved.since.map((f) => [f.p, f.status, f.from || null]));
  assert.equal(moved.since.length, 1, seen);
  assert.equal(moved.since[0].status, 'renamed', seen);
  assert.equal(moved.since[0].from, 'rules.js');
});

test('the same local work is not new when staged or committed, and edits made twice are labelled', async (t) => {
  const { root, write, commit, git, file } = project(t);
  write('changed.js', 'old\n');
  write('gone.js', 'old\n');
  commit();
  write('changed.js', 'local\n');
  write('new.js', 'new\n');
  fs.unlinkSync(file('gone.js'));
  const saved = (await revisit(root)).point;
  assert.equal(saved.files.length, 3);
  git('add', '-A');
  assert.deepEqual((await revisit(root, saved)).since, []);
  commit();
  let current = await revisit(root, saved);
  assert.deepEqual(current.since, []);
  assert.equal(current.sinceInfo.unseen, 0);
  write('changed.js', 'twice\n');
  write('new.js', 'newer\n');
  current = await revisit(root, saved);
  assert.equal(current.sinceInfo.earlierEdits, 2);
  assert.equal(current.since.length, 2);
  assert.match(current.since.find((f) => f.p === 'changed.js').patch, /-old/);
  assert(!current.since.some((f) => f.patch.includes('-local')));
  write('changed.js', 'old\n');
  current = await revisit(root, saved);
  const reverted = current.since.find((f) => f.p === 'changed.js');
  assert.equal(reverted.patch, '');
  assert.match(reverted.reason, /now matches/);
});

test('an untracked file that disappears is counted without remembering its name', async (t) => {
  const { root, write, file } = project(t);
  write('temporary.js', 'test\n');
  const saved = (await revisit(root)).point;
  fs.unlinkSync(file('temporary.js'));
  const result = await revisit(root, saved);
  assert.deepEqual(result.since, []);
  assert.equal(result.sinceInfo.unseen, 1);
  assert(!JSON.stringify(result).includes('temporary.js'));
});

test('branch changes, rewritten history, and a damaged point never produce made-up changes', async (t) => {
  const { root, temp, write, commit, git } = project(t);
  write('a.js', 'old\n');
  commit();
  const saved = (await revisit(root)).point;
  git('switch', '-qc', 'another');
  write('a.js', 'new\n');
  const result = await revisit(root, saved);
  assert.equal(result.sinceInfo.issue, 'branch');
  assert.equal(result.since, undefined);
  assert.equal(result.all.length, 1);
  git('switch', '-q', 'main');
  git('add', 'a.js');
  git('commit', '--amend', '-qm', 'replace the root');
  assert.equal((await revisit(root, saved)).sinceInfo.issue, 'history');
  const store = reviewPoints(temp);
  const {
    reviewPoint: { token },
  } = store.offer(root, await revisit(root));
  await store.change(root, token, 'save');
  const dir = path.join(temp, 'review-points');
  fs.writeFileSync(path.join(dir, fs.readdirSync(dir)[0]), '{}');
  assert.equal((await revisit(root, await store.read(root))).sinceInfo.issue, 'unreadable');
});

test('an incomplete read cannot become a misleading clean starting point', async (t) => {
  const { root, write } = project(t);
  write('large.js', 'x'.repeat(330000));
  const result = await revisit(root);
  assert.equal(result.point, null);
  assert(result.all[0].reason);
});
