// One optional prediction above a GitHub walkthrough. Keep the original file
// and part ordering, including for people who skip the prediction entirely.
import { cleanName, isTest, wordsOf } from './reviewEvidence.js';
import { exposes, guardChange, held } from './reviewPrivacy.js';
import { inactive, sensitive } from './changeTests.js';
import { tierOf } from './pullWalk.js';

const auxiliary =
  /(?:^|\/)(?:__mocks__|__snapshots__|fixtures?|dist|node_modules|vendor|generated)\//i;
const hooks = /^(?:beforeEach|afterEach|beforeAll|afterAll|setup|teardown)\s*\(/;

// Look only inside this hunk. Setup and cleanup assertions can be valid
// teaching moments in the full diff, but they shouldn't introduce the PR.
function testContext(file, hunk, row) {
  const rows = hunk.rows.filter((r) => r.now != null);
  if (inactive(rows, row)) return null;
  const indent = (s) => s.length - s.trimStart().length;
  let depth = indent(row.text);
  for (let i = rows.indexOf(row) - 1; i >= 0; i--) {
    const line = rows[i].text;
    if (!line.trim() || indent(line) >= depth) continue;
    depth = indent(line);
    const text = line.trim();
    if (hooks.test(text)) return null;
    const test = /^(?:it|test)\(\s*['"]([^'"\n]{3,120})['"]\s*,/.exec(text);
    if (test) {
      if (
        held(rows[i]) ||
        sensitive(text) ||
        exposes(test[1], file) ||
        /[\u202a-\u202e\u2066-\u2069]/u.test(text)
      )
        return '';
      return test[1];
    }
  }
  return hooks.test(hunk.label) ? null : '';
}

function snippet(step, example) {
  const { hunk, note } = step;
  const row = hunk.rows.find((r) => r.now === note.line);
  if (row?.sign !== '+') return null;
  if (example) return { row, lines: example.code.split('\n') };
  const extra = note.quiz.evidence;
  const rows = hunk.rows.filter((r) => r === row || (extra && r.now === extra));
  if (extra && rows.length !== 2) return null;
  // Don't splice lines together to make a statement that wasn't in the patch.
  if (rows.length > 1 && rows[1].now !== rows[0].now + 1) return null;
  if (note.concept === 'Branching' && extra === row.now + 1) {
    const close = hunk.rows.find((r) => r.now === extra + 1);
    if (close?.text.trim() !== '}') return null;
    rows.push(close);
  }
  if (
    rows.some(
      (r) =>
        held(r) ||
        r.text.length > 160 ||
        sensitive(r.text) ||
        /[\u202a-\u202e\u2066-\u2069]/u.test(r.text),
    )
  )
    return null;
  const indent = Math.min(...rows.map((r) => r.text.length - r.text.trimStart().length));
  return { row, lines: rows.map((r) => r.text.slice(indent).trimEnd()) };
}

export function pullOpening(pr, walk, focus = null) {
  // A shared source, an expired link, a refresh or a return from a solved
  // challenge should always go straight to the reader's chosen place.
  if (focus?.path || focus?.quiz || focus?.fromChallenge || pr.private !== false) return null;
  const { files, steps, example } = walk;
  if (!steps.some((s) => s.note?.quiz)) return null;
  // The original two-file crash challenge has its own, different interaction.
  if (example && !example.code) return null;
  if (example) {
    const at = steps.findIndex((s) => s.file.p === example.path && s.part === example.part);
    if (at < 0 || !steps[at].note?.quiz) return null;
    const sample = snippet(steps[at], example);
    return sample && { at, lines: sample.lines, test: false };
  }
  // A pasted PR is public, but never amplify a credential in the preview,
  // even if it is repeated on a seemingly innocuous line in another file.
  const hunks = new Map(files.map((file) => [file, []]));
  for (const { file, hunk } of steps) if (hunk) hunks.get(file).push(hunk);
  guardChange(
    files,
    files.map((file) => hunks.get(file)),
  );
  const title = wordsOf((pr.title || '').slice(0, 240));
  const matches = (text) => [...wordsOf(text)].filter((w) => w.length > 2 && title.has(w)).length;
  const code = files.filter(
    (f) => f.patch && !isTest(f) && !f.asset && !f.lock && !['docs', 'setup'].includes(f.area),
  );
  const sources = new Set(code.map((f) => cleanName(f.p).toLowerCase()));
  let best = null;
  for (const [at, step] of steps.entries()) {
    const { file, hunk, note } = step;
    if (
      !note?.quiz ||
      !hunk ||
      file.incomplete ||
      file.lock ||
      file.asset ||
      auxiliary.test(file.p) ||
      file.area === 'docs' ||
      exposes(file.p, file) ||
      exposes(note, file)
    )
      continue;
    const sample = snippet(step, null);
    if (!sample) continue;
    const { row, lines } = sample;
    const test = isTest(file);
    if (test && note.concept !== 'Regression tests') continue;
    const label = test ? testContext(file, hunk, row) : '';
    if (label == null) continue;
    const direct = matches(lines.join(' '));
    const context = matches([cleanName(file.p), hunk.label, label].join(' '));
    const paired = test && sources.has(cleanName(file.p).toLowerCase());
    if (test && code.length && !paired && !direct && !matches(label)) continue;
    if (file.area === 'setup' && !direct && !context) continue;
    const score =
      Math.min(3, direct) * 6 +
      Math.min(2, context) * 3 +
      (6 - tierOf(note)) * 4 +
      note.priority +
      (paired ? 2 : 0) -
      (test ? 4 : 0);
    if (!best || score > best.score) best = { at, lines, test, score, label };
  }
  return best;
}
