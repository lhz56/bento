// Replay the original 100 Bento commits in a disposable Git directory. Only
// that directory's HEAD moves. No checkout, network, AI or project execution.
// Run with node scripts/bench-last-commit.mjs from a full clone. Pass
// --review to replay the next 14 commits used to evaluate behavior ranking,
// or --held-out for the 19 after those. Two of the 19 are named acceptance
// cases. Add --print to list each opening with its first question.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLastCommit } from '../electron/local-changes.cjs';
import { walkthrough } from '../src/atlas/pullWalk.js';
import { quickReview, testLinks } from '../src/atlas/quickReview.js';
import { reviewIndex, matchingEdit } from '../src/atlas/reviewEvidence.js';
import { comparePrompt } from '../src/atlas/reviewPrompt.js';
import { impactList } from '../src/atlas/reviewImpact.js';
import { storyOf } from '../src/atlas/reviewStory.js';
import { followUps } from '../src/atlas/reviewFollowups.js';
import { held } from '../src/atlas/reviewPrivacy.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const tip = 'ced36530cf069fdafdb1d71265398adc5c151909'; // v0.3.15
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (...args) =>
  execFileSync('git', ['--no-replace-objects', ...args], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...env,
      GIT_NO_LAZY_FETCH: '1',
      GIT_ALLOW_PROTOCOL: '',
      GIT_CONFIG_GLOBAL: os.devNull,
      GIT_CONFIG_NOSYSTEM: '1',
    },
    maxBuffer: 32 << 20,
  });
const review = process.argv.includes('--review');
const heldOut = process.argv.includes('--held-out');
const print = process.argv.includes('--print');
const after = '28ab3b2122e6e7e9818d37b7936ae8dee5c283c6';
const last = 'e0b9400000973275d84a6ce2b7ff8ed8b2454aa2';
const refs = git(
  'rev-list',
  '--first-parent',
  ...(heldOut ? [after + '..' + last] : review ? [tip + '..' + after] : ['--max-count=100', tip]),
)
  .trim()
  .split('\n');
assert.equal(
  refs.length,
  heldOut ? 19 : review ? 14 : 100,
  'Use a full clone of Bento with the sample history.',
);
const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bento-last-')));
const totals = {
  reviews: 0,
  paths: 0,
  rows: 0,
  anchors: 0,
  questions: 0,
  withQuestions: 0,
  shortReviews: 0,
  interactiveOpenings: 0,
  numericOpenings: 0,
  interactiveSteps: 0,
  testOpenings: 0,
  linkedEdits: 0,
  promptReferences: 0,
  impactReferences: 0,
  longWalks: 0,
  pictureOpenings: 0,
  storyboards: 0,
  pairedChecks: 0,
  statedChecks: 0,
  unchangedTerms: 0,
  storyReferences: 0,
  screenOpenings: 0,
  asWritten: 0,
  followUpReferences: 0,
  withheldReferences: 0,
  uncertainAnswers: 0,
  openingTiers: {},
};
const pages = new Map([
  ['cd3bd58', 'Websites and apps'],
  ['69013da', 'How Docker works'],
  ['8db9a07', 'How webpack works'],
  ['5024778', 'How PostgreSQL works'],
  ['6b1ea04', 'How Babel works'],
  ['8e4a340', 'How Bitcoin Core works'],
]);

try {
  // Borrow the original object database read-only. The throwaway repository
  // has its own metadata, no index, no user files and no project hooks.
  git('init', '-q', '--template=', folder);
  const objects = path.resolve(root, git('rev-parse', '--git-path', 'objects').trimEnd());
  fs.writeFileSync(path.join(folder, '.git/objects/info/alternates'), objects + '\n');
  for (const ref of refs) {
    fs.writeFileSync(path.join(folder, '.git/HEAD'), ref + '\n');
    const result = await readLastCommit(folder, 'git', ref);
    const parent = git('rev-parse', ref + '^1').trim();
    assert.equal(result.commit.parent, parent, ref);
    const paths = git('diff-tree', '-r', '--no-renames', '--name-only', '-z', parent, ref)
      .split('\0')
      .filter(Boolean);
    assert.deepEqual(
      result.files.flatMap((f) => (f.from ? [f.from, f.p] : [f.p])).sort(),
      paths.sort(),
      ref,
    );
    const { steps } = walkthrough(result.files, { local: true });
    assert.ok(steps.length, ref);
    if (steps.length >= 20) totals.longWalks++;
    const focus = quickReview(steps, result.commit.subject);
    totals.unchangedTerms += steps.filter((s) => s.note?.unchanged).length;
    if (steps.some((s) => s.note)) {
      const { hunk, note } = steps[focus.at];
      if (note.quiz && (note.play || note.trial)) {
        totals.interactiveOpenings++;
        if (note.trial || note.play?.show) totals.numericOpenings++;
      }
      // A line that may hold a secret is cited by number, without its text.
      const lines = focus.proof.length + focus.withheld.length;
      assert.ok(lines && lines <= 3, ref);
      assert.ok(
        focus.proof.every((r) => hunk.rows.includes(r) && !held(r)),
        ref,
      );
      assert.ok(
        focus.proof.some((r) => (note.side === 'before' ? r.old : r.now) === note.line) ||
          focus.withheld.some((w) => w.old === (note.side === 'before') && w.line === note.line),
        ref,
      );
      // A graded question leads whenever one exists, with two exceptions that
      // put relevance first: new words on a screen, which grade nothing, and
      // graded questions only about tests that aren't tied to the changed code.
      // A test with no tie at all never leads while program code changed.
      const tie = testLinks(steps, result.commit.subject);
      const graded = steps.filter(
        (s) => s.note?.quiz && !['', 'loose'].includes(tie(s.note, s.file)),
      );
      if (graded.length) assert.ok(note.quiz || note.kind === 'screen', ref);
      if (note.behavior) assert.ok(!['', 'loose'].includes(focus.link) || !graded.length, ref);
      if (note.behavior) assert.notEqual(focus.link, '', ref);
      if (note.quiz?.evidence)
        assert.ok(
          [
            ...focus.proof.map((r) => r.now),
            ...focus.withheld.map((w) => !w.old && w.line),
          ].includes(note.quiz.evidence),
          ref,
        );
      totals.shortReviews++;
    } else assert.equal(focus, null, ref);
    totals.paths += paths.length;
    totals.reviews++;
    const key = ref.slice(0, 7);
    if (key === '1513a83') {
      // The commit adds a whole screen for following projects. Its words and
      // controls lead; the unread question about the same feature follows.
      const opening = steps[focus.at].note;
      assert.equal(opening.kind, 'screen');
      assert.ok(opening.screen.items.some((i) => i.role === 'button' && i.value === 'Follow'));
      const { note } = steps.find((s) => /show as unread/.test(s.note?.quiz?.ask || ''));
      assert.match(note.play.show(4), /^Read/);
      assert.match(note.play.show(5), /^Unread/);
    }
    if (pages.has(key)) {
      assert.ok(steps[0].note?.what.includes(pages.get(key)), key);
      const { quiz } = steps[0].note;
      if (key !== 'cd3bd58') {
        assert.ok(quiz.choices[quiz.correct].startsWith(pages.get(key)), key);
        assert.ok(
          focus.proof.some((r) => r.now === quiz.evidence && /<title>/.test(r.text)),
          key,
        );
      }
      pages.delete(key);
    }
    if (key === 'f2a2098') {
      const q = steps[0].note.quiz;
      assert.deepEqual(
        [q, ...q.alternatives].map((s) => s.choices[s.correct]),
        ['No', 'Yes', 'Yes'],
      );
    }
    const source = new Map();
    const line = (version, p, n) => {
      const origin = version + ':' + p;
      if (!source.has(origin)) source.set(origin, git('cat-file', 'blob', origin).split(/\r?\n/));
      return source.get(origin)[n - 1];
    };
    // Independently check every additional reference against the right
    // version of the Git blob, including old paths on renamed files. A
    // reference without its text must point at a private row that matches Git.
    const verify = (point) => {
      const { file, hunk } = steps[point.at];
      assert.equal(file.p, point.p, key);
      const text = point.withheld
        ? hunk.rows.find(
            (r) => (point.old ? r.old : r.now) === point.line && (!point.old || r.sign === '-'),
          )?.text
        : point.text;
      if (point.withheld) {
        totals.withheldReferences++;
        assert.equal(point.text, '', key);
        assert.ok(
          hunk.rows.some((r) => (point.old ? r.old : r.now) === point.line && held(r)),
          key,
        );
      }
      assert.equal(
        text,
        point.old ? line(parent, file.from || file.p, point.line) : line(ref, file.p, point.line),
        key,
      );
      assert.ok(
        hunk.rows.some((r) => (point.old ? r.old : r.now) === point.line && r.text === text),
        key,
      );
    };
    const opening = steps[focus?.at]?.note;
    if (opening?.behavior) {
      totals.testOpenings++;
      const edit = matchingEdit(steps, opening);
      if (edit) {
        totals.linkedEdits++;
        verify(edit.ref);
      }
    }
    const goals = {
      '8fb40c2': [/first one/, 'Preserve my draft when switching modes. Add a test for drafts.'],
      '5068b90': [/both cases/, 'Only finish when both cases pass. Show “Both cases passed”.'],
      f5dd984: [/same day/, 'Practice missed questions tomorrow. Add tests for scheduling.'],
    };
    if (goals[key]) {
      assert.match(opening.quiz.ask, goals[key][0], key);
      assert.ok(matchingEdit(steps, opening), key);
    }
    const requests = comparePrompt(reviewIndex(steps), goals[key]?.[1] || result.commit.subject);
    for (const request of requests.items) {
      if (goals[key]) assert.ok(request.refs.length, key);
      request.refs.forEach(verify);
      totals.promptReferences += request.refs.length;
    }
    // Every frame, before and after cell and follow-up citation must name the
    // same side, path, line and text as Git.
    if (focus) {
      const step = steps[focus.at];
      const tier = step.note.tier || 0;
      totals.openingTiers[tier] = (totals.openingTiers[tier] || 0) + 1;
      if (step.note.kind === 'storyboard') totals.storyboards++;
      if (step.note.kind === 'paired') totals.pairedChecks++;
      if (step.note.kind === 'message') totals.statedChecks++;
      if (step.note.kind === 'screen') totals.screenOpenings++;
      const story = storyOf(steps, focus);
      if (story.frames || story.compare || story.screen) totals.pictureOpenings++;
      // Every tile, helper, line as written and screen text has its own line.
      for (const f of story.frames || []) assert.ok(f.ref, key);
      totals.asWritten += story.asides.length;
      const cited = [
        ...(story.frames || []).flatMap((f) => [f.ref, f.def]),
        ...story.asides.map((a) => a.ref),
        ...(story.screen?.items || []).map((i) => i.ref),
        story.compare?.before.ref,
        story.compare?.after.ref,
      ].filter(Boolean);
      cited.forEach(verify);
      totals.storyReferences += cited.length;
      if (story.frames) {
        const check = story.frames.at(-1);
        assert.ok(check.hidden && !step.note.quiz.ask.includes(check.value), key);
      }
      focus.withheld.forEach(verify);
      for (const answer of followUps(steps, focus, story)) {
        answer.refs.forEach((r) => verify(r.ref));
        (answer.extra || []).forEach((a) => verify(a.ref));
        totals.followUpReferences += answer.refs.length;
        if (answer.uncertain) totals.uncertainAnswers++;
      }
      if (print) {
        const { file, note } = step;
        console.log(
          `${key} ${file.p}:${note.line} · tier ${tier} · ${note.kind || note.concept}\n   ${note.what}\n   ${note.quiz ? note.quiz.ask + ' → ' + note.quiz.choices[note.quiz.correct] : note.check}`,
        );
      }
    }
    // The two held-out commits named in the review of the 19: a test's own
    // steps, and its stated expectation, lead instead of an unchanged term.
    if (key === 'dad9d9b') {
      const { file, note } = steps[focus.at];
      assert.equal(file.p, 'scripts/check-local-review.mjs');
      assert.equal(note.kind, 'storyboard');
      assert.deepEqual(
        note.story.frames.map((f) => f.row.now),
        [444, 445, 446, 447, 448, 449],
      );
      assert.equal(note.story.value, 'A follow-up in progress');
      assert.doesNotMatch(note.quiz.ask, /follow-up in progress/);
      const ask = steps.find((s) => s.file.p === 'src/ui/atlas/AskBar.jsx' && s.note?.unchanged);
      assert.equal(ask.note.line, 373);
      assert.equal(ask.note.quiz, null);
      assert.equal(ask.note.what, 'Removes “full ||” from this line.');
    }
    if (key === 'e0b9400') {
      const { file, note } = steps[focus.at];
      assert.equal(file.p, 'scripts/smoke-phone.mjs');
      assert.equal(note.line, 377);
      assert.equal(note.kind, 'message');
      assert.equal(note.claim.message, 'opening a file should share one download');
      assert.equal(note.quiz.choices[note.quiz.correct], 'No');
    }
    const effects = impactList(steps, focus);
    assert.equal(effects.length, new Set(steps.map((s) => s.file.p)).size, key);
    for (const item of effects) {
      const refs = [item.ref, item.mismatch?.ref, ...item.related].filter(Boolean);
      refs.forEach(verify);
      totals.impactReferences += refs.length;
    }
    let count = 0;
    for (const { file, hunk, note } of steps) {
      if (!note) continue;
      const origin = key + ':' + file.p;
      assert.doesNotMatch(note.what, /^Defines (for|has|that)\./, origin);
      for (const r of hunk.rows) {
        if (r.old != null) assert.equal(r.text, line(parent, file.from || file.p, r.old), origin);
        if (r.now != null) assert.equal(r.text, line(ref, file.p, r.now), origin);
        totals.rows++;
      }
      const old = note.side === 'before';
      assert.ok(
        hunk.rows.some((r) => r.sign === (old ? '-' : '+') && (old ? r.old : r.now) === note.line),
        origin,
      );
      totals.anchors++;
      if (!note.quiz) continue;
      if (note.play || note.trial) totals.interactiveSteps++;
      if (note.play?.cases) {
        assert.ok(
          note.play.cases.length >= 2 &&
            note.play.cases.every(([label, output]) => label && output),
          origin,
        );
      }
      if (note.play?.show) {
        const { min, max, initial, show } = note.play;
        assert.ok(initial >= min && initial <= max && min < max, origin);
        for (const n of [min, initial, max]) assert.ok(show(n), origin);
      }
      for (const q of [note.quiz, ...(note.quiz.alternatives || [])]) {
        assert.ok(q.choices[q.correct] && q.hint && q.why, origin);
        assert.equal(new Set(q.choices).size, q.choices.length, origin);
        if (q.evidence)
          assert.ok(
            hunk.rows.some((r) => r.now === q.evidence),
            origin,
          );
        count++;
      }
    }
    totals.questions += count;
    if (count) totals.withQuestions++;
  }
  if (!review && !heldOut) assert.equal(pages.size, 0);
  console.log(totals);
} finally {
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}
