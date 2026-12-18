// Pick a single teachable consequence without changing the order of the full tour.
// The most direct evidence of an effect comes first: a changed expectation, a
// test scenario or a stated expectation, visible text, a changed limit, then any
// other graded question. Tests describe intended behavior and never run here.
// A test leads only when it is tied to the changed code: it names an element a
// changed line defines, a function or message the change edits, or at least a
// distinctive word. A test tied by a word alone waits behind new words on screen.

import { testPath } from './testEvidence.js';
import { cleanName, isTest, matchingEdit, point, reviewIndex, wordsOf } from './reviewEvidence.js';
import { held } from './reviewPrivacy.js';
import { selectorsOf, selects } from './reviewFollowups.js';
import { tierOf } from './pullWalk.js';
import { sensitive } from './testStory.js';

const terms = (s) =>
  new Set(
    s
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.filter(
        (w) =>
          !/^(?:that|this|from|file|with|your|test|tests|when|have|make|check|change|changes|should|what|into|which|show|keep)$/.test(
            w,
          ),
      ),
  );

function relevance({ file, note }, subject, mixed) {
  if (!note) return -Infinity;
  let score = note.priority;
  if (note.quiz) score += 30;
  if (note.trial) score += 3;
  if (note.concept === 'Storage keys' || note.concept === 'Confirmation dialogs') score += 4;
  if (note.behavior && note.play && note.priority > 8) score += 3;
  if (note.behavior && note.symbol?.includes('.') && note.priority < 14) score -= 4;
  if (mixed && file.lang === 'CSS') score -= 6;
  if (subject.size) {
    const clues = terms(file.p + ' ' + note.what + ' ' + (note.quiz?.ask || ''));
    const hits = [...subject].filter((w) => clues.has(w)).length;
    score += Math.min(5, hits * 2);
  }
  if (note.quiz?.evidence && !note.trial) score += 4;
  if (note.concept === 'Conditional rendering') score -= 3;
  if (
    !note.behavior &&
    (file.area === 'tests' || file.area === 'setup' || /^scripts\//.test(file.p))
  )
    score -= 3;
  if (file.lock || file.area === 'docs') score -= 5;
  return score;
}

// What a test expectation is about, in words: its call, field, label or message.
function clues(note) {
  return [
    note.pair?.actual,
    note.pair?.message,
    note.story?.target.label,
    note.story?.target.name,
    note.story?.value,
    note.claim?.subject,
    note.claim?.message,
    note.symbol,
    note.inputText,
    ...(note.messages || []),
  ]
    .filter(Boolean)
    .join(' ');
}

// Words too common to tie a test to a change.
const COMMON = new Set(
  'value state error string result return option options item items data list index count number thing should element field input output event events props class style await async promise object array check checks first second click press type text page open close file files show shown'.split(
    ' ',
  ),
);
const story = (note) =>
  note.story
    ? [note.story.target, ...note.story.frames.map((f) => f.target)]
        .filter((t) => t?.label && t.how !== 'name')
        .map((t) => t.label)
    : [];

// How a test is tied to the program code in the same change: 'element' when a
// changed line names the element it uses, 'name' when the change edits the
// function or message it checks or the file named like the test, 'words' for
// a shared word that isn't a common one (or one in the commit's subject),
// 'loose' for a common word only and '' for none. 'only' means the change has
// no program code, so its tests are the change.
export function testLinks(steps, subject = '') {
  const code = new Set(wordsOf(subject));
  const index = reviewIndex(steps);
  let source = false;
  for (const entry of index.entries) {
    if (entry.test || !entry.code) continue;
    if (!/\.(?:css|scss|sass|less|html?)$/i.test(entry.ref.p)) source = true;
    for (const w of entry.words) code.add(w);
    for (const w of entry.context) code.add(w);
  }
  const program = steps.filter(
    (s) => s.hunk && !isTest(s.file) && !s.file.lock && !s.file.asset && s.file.area !== 'docs',
  );
  const rows = program.flatMap((s) => s.hunk.rows.filter((r) => r.now != null));
  const stem = (p) =>
    cleanName(p)
      .toLowerCase()
      .replace(/^test_|_test$/g, '');
  const stems = new Set(program.map((s) => stem(s.file.p)));
  return (note, file = null) => {
    if (!note?.behavior) return 'code';
    if (!source) return 'only';
    // The assertion imports another module. Its name cannot connect it to
    // a changed function in this view, even if the file names match.
    const binding = file?.bindings?.[note.line];
    if (binding && !binding.target) return '';
    for (const label of story(note))
      for (const token of selectorsOf(label)) {
        if (
          rows.some(
            (r) => selects(token, r.text) === 2 || (r.sign === '+' && selects(token, r.text)),
          )
        )
          return 'element';
      }
    if (matchingEdit(steps, note)) return 'name';
    if (file && stems.has(stem(file.p))) return 'name';
    const words = [...wordsOf(clues(note))].filter((w) => code.has(w));
    if (words.some((w) => !COMMON.has(w))) return 'words';
    return words.length ? 'loose' : '';
  };
}
// Kept for callers that only ask whether a test is tied to the change at all.
export function relatedTests(steps, subject = '') {
  const link = testLinks(steps, subject);
  return (note) => link(note) !== '';
}

// New words on screen lead when the commit's subject is about them, or when
// there is no subject. Otherwise they wait behind graded questions.
// Only the words a person reads count, not the file's name.
function screenTier(step, words) {
  if (!words.size) return 3;
  const seen = new Set(
    wordsOf(step.note.screen.items.map((i) => `${i.value} ${i.name || ''}`).join(' ')),
  );
  return [...words].some((w) => seen.has(w)) ? 3 : 5;
}

export function quickReview(steps, subject = '') {
  const words = terms(subject.slice(0, 240));
  const mixed = steps.some(
    (s) =>
      s.note?.quiz &&
      s.file.lang &&
      !['CSS', 'HTML'].includes(s.file.lang) &&
      (!testPath(s.file.p) || s.note.behavior),
  );
  // A test tied to the change by a word alone waits behind new words on
  // screen. One tied only by a common word waits behind every graded question
  // about the code, and one with no tie at all behind every part of the code:
  // it may be an unrelated cleanup in the same commit.
  const linkOf = testLinks(steps, subject.slice(0, 240));
  const plain = new Set(wordsOf(subject.slice(0, 240)));
  let at = -1;
  let best = -Infinity;
  let link = '';
  steps.forEach((step, i) => {
    if (!step.note) return;
    let tier = step.note.tier || tierOf(step.note);
    const tie = step.note.behavior ? linkOf(step.note, step.file) : 'code';
    if (tie === 'words') tier = Math.max(tier, 3.5);
    else if (tie === 'loose') tier = Math.max(tier, 5.5);
    else if (tie === '') tier = Math.max(tier, 6.5);
    if (step.note.kind === 'screen') tier = Math.max(tier, screenTier(step, plain));
    const score = (8 - tier) * 1000 + relevance(step, words, mixed);
    if (score > best) {
      best = score;
      at = i;
      link = tie;
    }
  });
  if (at === -1) return null;
  const {
    hunk: { rows },
    note,
  } = steps[at];
  const target = rows.find((r) => (note.side === 'before' ? r.old : r.now) === note.line);
  if (!target) return null;
  const anchor = rows.indexOf(target);
  const evidence = note.quiz?.evidence && rows.find((r) => r.now === note.quiz.evidence);
  // Only label lines as a replacement when they are an unambiguous pair.
  const prior =
    target.sign === '+' &&
    rows[anchor - 1]?.sign === '-' &&
    rows[anchor - 2]?.sign !== '-' &&
    rows[anchor + 1]?.sign !== '+'
      ? rows[anchor - 1]
      : null;
  const next = rows[anchor + 1];
  const trial = note.quiz && note.trial;
  // A line that may hold a password or key keeps its place in the proof
  // but not its text: it is cited by number and opens in the full diff.
  const proof = new Set();
  const covered = new Set();
  const show = (row) => row && (held(row) ? covered : proof).add(row);
  show(target);
  if (evidence) show(evidence);
  const extra = note.extra && rows.find((r) => r.now === note.extra);
  if (extra) show(extra);
  const before =
    note.priorLine != null && rows.find((r) => r.old === note.priorLine && r.sign === '-');
  if (before) show(before);
  const action = note.story?.frames.find((f) => f.role === 'act');
  if (action && proof.size + covered.size < 3) show(action.row);
  if (prior && (!evidence || trial) && !note.behavior) show(prior);
  if (!note.quiz && !prior && note.kind !== 'screen') {
    for (const neighbor of [rows[anchor - 1], next]) {
      if (
        neighbor?.text.trim() &&
        neighbor.sign === target.sign &&
        !sensitive(neighbor.text) &&
        !held(neighbor)
      )
        proof.add(neighbor);
    }
  }
  return {
    at,
    proof: rows.filter((r) => proof.has(r)),
    withheld: rows.filter((r) => covered.has(r)).map((r) => point(steps[at], at, r)),
    trial,
    pair: prior && !held(prior) ? prior : null,
    link,
  };
}
