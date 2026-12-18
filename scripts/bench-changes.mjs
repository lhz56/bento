// Replay a fixed public sample against the current walkthrough. Reads local Git objects
// only. No checkout, AI, network or execution of code from the sampled commits.
// node scripts/bench-changes.mjs [--questions]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import core from '../electron/atlas-core.cjs';
import { walkthrough } from '../src/atlas/pullWalk.js';

const tip = 'ced36530cf069fdafdb1d71265398adc5c151909'; // Bento v0.3.15
const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) =>
  execFileSync('git', ['--no-replace-objects', ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' },
    maxBuffer: 64 << 20,
  });
const refs = git('rev-list', '--first-parent', '--max-count=25', tip).trim().split('\n');
assert.equal(refs.length, 25, 'Use a checkout containing the full sample history.');
const totals = {
  commits: refs.length,
  files: 0,
  textFiles: 0,
  verifiedLines: 0,
  questions: 0,
  commitsWithQuestions: 0,
};
for (const ref of refs) {
  const base = ref + '^1';
  const diff = (...opts) =>
    git(
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '--no-color',
      '--diff-algorithm=myers',
      ...opts,
      base,
      ref,
      '--',
    );
  const stats = diff('--numstat', '-z').split('\0').filter(Boolean);
  const patches = diff('-U3', '--src-prefix=a/', '--dst-prefix=b/')
    .split(/^diff --git /m)
    .slice(1);
  assert.equal(patches.length, stats.length);
  const files = stats.map((row, i) => {
    const [plus, minus, p] = row.split('\t');
    const raw = patches[i];
    assert.ok(raw.startsWith(`a/${p} b/${p}\n`), p);
    const at = raw.search(/^@@ /m);
    const status = /^deleted file mode /m.test(raw)
      ? 'removed'
      : /^new file mode /m.test(raw)
        ? 'added'
        : 'modified';
    return {
      ...core.fileKind(p),
      p,
      plus: +plus || 0,
      minus: +minus || 0,
      status,
      patch: at < 0 ? '' : raw.slice(at),
    };
  });
  totals.files += files.length;
  totals.textFiles += files.filter((f) => f.patch).length;
  const source = new Map();
  let questions = 0;
  for (const { file, hunk, note } of walkthrough(files).steps) {
    if (!note) continue;
    const old = note.side === 'before';
    const origin = (old ? base : ref) + ':' + file.p;
    const row = hunk.rows.find(
      (r) => r.sign === (old ? '-' : '+') && (old ? r.old : r.now) === note.line,
    );
    assert.ok(row, origin);
    if (!source.has(origin)) source.set(origin, git('cat-file', 'blob', origin).split(/\r?\n/));
    assert.equal(row.text, source.get(origin)[note.line - 1], origin);
    totals.verifiedLines++;
    const q = note.quiz;
    if (!q) continue;
    assert.ok(q.choices[q.correct] && q.why, origin);
    assert.equal(new Set(q.choices).size, q.choices.length, origin);
    questions++;
    if (process.argv.includes('--questions'))
      console.log(origin, note.line, row.text.trim(), '\n', q.ask, q.choices[q.correct], q.why);
  }
  totals.questions += questions;
  if (questions) totals.commitsWithQuestions++;
}
console.log(totals);
