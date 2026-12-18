// Turn a GitHub patch into a reading order, exact before/after line numbers and a review question tied to the code.
// All inferences here are local. The author's description stays separate from what Bento can verify in the diff.
import { testEvidence } from './testEvidence.js';
import { bindTests } from '../../electron/review-bindings.cjs';
import { hiddenKind, hiddenRows } from './reviewSource.js';
import { exposes, guardChange, guardFile, held } from './reviewPrivacy.js';
import { boundaryTrial, questionFor } from './changeQuestions.js';
import { dialogQuestion, eventQuestion } from './changeEvents.js';
import {
  codeFinder,
  copyChange,
  declaration,
  headingQuestion,
  markupChange,
  screenOf,
} from './changeText.js';
import { inactive, sensitive } from './testStory.js';
import { testPath } from './testEvidence.js';

export const AREAS = {
  ui: ['Interface', 'screen', 'accent'],
  server: ['Server', 'door', 'sky'],
  desktop: ['Desktop', 'screen', 'sky'],
  logic: ['Logic', 'cog', 'violet'],
  data: ['Data', 'data', 'mint'],
  tests: ['Tests', 'check', 'mint'],
  docs: ['Docs', 'book', 'sky'],
  setup: ['Setup', 'sliders', 'butter'],
  assets: ['Assets', 'blocks', 'accent'],
};
export const STATUS = {
  added: 'Added',
  untracked: 'Untracked',
  conflict: 'Conflict',
  removed: 'Deleted',
  renamed: 'Renamed',
  copied: 'Copied',
  modified: 'Edited',
  changed: 'Edited',
};
export const area = (f) =>
  f.asset
    ? 'assets'
    : f.sub === 'tests' || f.sub === 'docs'
      ? f.sub
      : f.layer === 'support'
        ? 'setup'
        : f.p.startsWith('electron/')
          ? 'desktop'
          : f.layer;
const base = (p) => p.split('/').pop();
const num = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;
const change = (row) => row.sign === '+' || row.sign === '-';

// A hunk can be all deletions or all additions. A zero count (e.g. +0,0) never invents a line 0 or a row on the other side.
/** @param {string} patch */
export function hunksOf(patch) {
  const hunks = [];
  let h,
    before = 0,
    after = 0;
  for (const line of String(patch || '').split('\n')) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
    if (header) {
      before = +header[1];
      after = +header[3];
      h = {
        header: line,
        label: header[5].slice(0, 256).trim(),
        rows: [],
        plus: 0,
        minus: 0,
        oldEnd: before + Number(header[2] ?? 1),
        newEnd: after + Number(header[4] ?? 1),
      };
      hunks.push(h);
      continue;
    }
    if (!h || !/^[+ -]/.test(line)) continue; // includes "\ No newline at end of file"
    const sign = line[0];
    if ((sign !== '+' && before >= h.oldEnd) || (sign !== '-' && after >= h.newEnd)) continue;
    const old = sign === '+' ? null : before++;
    const now = sign === '-' ? null : after++;
    if (sign === '+') h.plus++;
    if (sign === '-') h.minus++;
    h.rows.push({ sign, old, now, text: line.slice(1) });
  }
  return hunks.filter((part) => part.plus || part.minus);
}

const source = (row) => {
  const text = row.text.trim();
  return text && !/^(?:\/\/|\/?\*|# |\{\/\*)/.test(text) && !text.endsWith('*/}');
};
const short = (s) => (s.length > 90 ? `${s.slice(0, 88)}…` : s);
const excerpt = (s) => short(s.trim().replace(/\s+/g, ' '));

// A question about a term that is identical on a removed line asks about
// something the edit left alone, e.g. the !ready in “if (late || !ready)”
// → “if (!ready)”. Describe the edited part instead.
const flat = (s) => s.replace(/\s+/g, '').replace(/;+$/, '');
function sameDetail(exact, removed) {
  const parts = (exact.term || []).map(flat).filter(Boolean);
  return (
    !!exact.quiz &&
    parts.length > 0 &&
    removed.some((r) => {
      const text = flat(r.text);
      return parts.every((part) => text.includes(part));
    })
  );
}
const openers = { '(': ')', '[': ']', '{': '}' };
const closers = { ')': '(', ']': '[', '}': '{' };
const unbalanced = (chars) => {
  const depth = { '(': 0, '[': 0, '{': 0 };
  for (const c of chars) {
    if (openers[c]) depth[c]++;
    else if (closers[c]) depth[closers[c]]--;
  }
  return Object.values(depth).some((n) => n !== 0);
};
// Describe the edited part of a line in the reader's terms: whole brackets,
// and an operator at the start, as in “!late ||” rather than “late || !”.
function difference(row, removed) {
  const now = [...row.text.trim()];
  let best = null;
  for (const r of removed) {
    const old = [...r.text.trim()];
    let a = 0;
    while (a < Math.min(old.length, now.length) && old[a] === now[a]) a++;
    let b = 0;
    while (b < Math.min(old.length, now.length) - a && old.at(-1 - b) === now.at(-1 - b)) b++;
    if (!best || a + b > best.a + best.b) best = { old, a, b };
  }
  if (!best || best.a + best.b < 4) return '';
  let { old, a, b } = best;
  const mid = (chars) => chars.slice(a, chars.length - b);
  const word = (c) => /[\p{L}\p{N}_$]/u.test(c || '');
  for (let n = 0; n < 40 && a > 0; n++) {
    const tail = [mid(old).at(-1), mid(now).at(-1)].filter(Boolean);
    const c = old[a - 1];
    if (!/[!&|+\-*/%^~<>=?:,.]/.test(c) || !tail.length || tail.some((t) => t !== c)) break;
    a--;
    b++;
  }
  // Grow both sides until each edited part has whole brackets.
  for (let n = 0; n < 40 && (unbalanced(mid(old)) || unbalanced(mid(now))); n++) {
    const before = old[a - 1];
    if (b > 0 && closers[old.at(-b)] && (unbalanced(mid(old)) || unbalanced(mid(now)))) b--;
    else if (a > 0 && openers[before]) a--;
    else return '';
  }
  while (a > 0 && word(old[a - 1]) && (word(old[a]) || word(now[a]))) a--;
  while (b > 0 && word(old.at(-b)) && (word(old.at(-b - 1)) || word(now.at(-b - 1)))) b--;
  const gone = mid(old).join('').trim();
  const added = mid(now).join('').trim();
  if ((!gone && !added) || gone.length > 44 || added.length > 44) return '';
  return !added
    ? `Removes “${gone}” from this line.`
    : !gone
      ? `Adds “${added}” to this line.`
      : `Changes “${gone}” to “${added}” in this line.`;
}
// The opening of a local review prefers the most direct evidence of an
// effect: 1 a changed expectation, 2 a scenario or stated expectation in a
// test, 3 visible text, 4 a changed limit, key or value, 5 any other graded
// question and 6 an open prompt.
export function tierOf(note) {
  if (!note) return 7;
  if (note.tier) return note.tier;
  if (!note.quiz) return 6;
  // Visible text counts when the patch shows both literals: a title and a
  // heading, or the old and new words. A general fact about headings doesn't.
  if (note.concept === 'Page structure')
    return note.quiz.evidence || /^Changes the /.test(note.what) ? 3 : 5;
  if (note.trial || (note.concept === 'Boundary conditions' && note.priority >= 9)) return 4;
  if (note.concept === 'Storage keys' || note.concept === 'Changing a value') return 4;
  return 5;
}

// Every removed line of a file, once, so a text that only moved isn't new.
const removedCache = new WeakMap();
const removedText = (hunks) => {
  if (!removedCache.has(hunks))
    removedCache.set(
      hunks,
      hunks.flatMap((h) => h.rows.filter((r) => r.sign === '-').map((r) => r.text)).join('\n'),
    );
  return removedCache.get(hunks);
};
// “the “Save” button”, but “a “The address…” field” reads as “the address field”.
const article = (v) => (/^(?:the|a|an|your|my|our|this)\b/i.test(v) ? '' : 'the ');
const ROLE_WORDS = {
  heading: (v) => `“${v}”`,
  text: (v) => `“${v}”`,
  button: (v) => `${article(v)}“${v}” button`,
  link: (v) => `${article(v)}“${v}” link`,
  field: (v) => `${article(v)}“${v}” field`,
  label: (v) => `the label “${v}”`,
};
const clipped = (s, n = 44) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
// Closing a dialog or going back says little about what a change adds.
const GENERIC =
  /^(?:(?:close|cancel|back|dismiss|skip)\b.*|ok|okay|done|not now|got it|no thanks|next|previous|×|x)$/i;
// New words on screen: a heading, a button or a field a person can find, with
// the exact line of each. It asks what a control should do and grades nothing:
// the patch can't say when the part appears or what it looked like before.
function screenNote(items, file, note) {
  // A control is named by its own words. One whose words come partly from
  // code (“Line …”) stays in the sketch but isn't named in the title.
  const readable = (i) => !i.name.includes('…');
  const control = (i) =>
    ['button', 'link', 'field'].includes(i.role) && !GENERIC.test(i.name) && readable(i);
  const lead =
    items.find((i) => i.role === 'heading') ||
    items.find(control) ||
    items.find((i) => i.role !== 'text' && readable(i)) ||
    items[0];
  // A button or link says more about what a person can do than a field.
  const act =
    items.find((i) => i !== lead && control(i) && i.role !== 'field') ||
    items.find((i) => i !== lead && control(i));
  const say = (i) => ROLE_WORDS[i.role](clipped(i.name));
  const press = items.find((i) => (i.role === 'button' || i.role === 'link') && control(i));
  // Up to six: the two the title names, then controls and headings, then
  // text, shown in the order they appear.
  const shown = [
    ...new Set([lead, act, ...items.filter((i) => i.role !== 'text'), ...items].filter(Boolean)),
  ]
    .slice(0, 6)
    .sort((a, b) => a.row.now - b.row.now);
  return {
    ...note(
      lead.row,
      `New on screen: ${say(lead)}${act ? ` and ${say(act)}` : ''}`,
      press
        ? `What do you expect “${clipped(press.name)}” to do?`
        : `Where would you expect to see “${clipped(lead.name)}”?`,
      'Interface text',
      'Bento read these words from the added lines. It didn’t run the app, so it can’t say when this part appears. Open the app, find the words and try the control.',
      7,
    ),
    kind: 'screen',
    screen: { items: shown, more: items.length - shown.length },
    extra: act && act.row !== lead.row ? act.row.now : null,
    tier: 3,
  };
}

// Files whose comment markers (//, /*, #, <!--) are comments, so a line
// that starts with one is not code.
const COMMENTED =
  /\.(?:[cm]?[jt]sx?|vue|svelte|astro|pyw?|rb|go|rs|java|kts?|swift|c|h|cc|cpp|hpp|cs|php|dart|scala|css|scss|sass|less|x?html?|xml|svg|sh|bash|zsh|ya?ml|toml)$/i;

// Lines wholly inside an HTML comment, on either side of the patch.
function markupComments(file, hunk) {
  const out = new Set();
  if (!/\.(?:x?html?|vue|svelte|astro|xml|svg)$/i.test(file.p)) return out;
  for (const side of ['old', 'now']) {
    let inside = false;
    for (const row of hunk.rows.filter((r) => r[side] != null)) {
      const s = row.text;
      let code = false;
      for (let i = 0; i < s.length;) {
        if (inside) {
          const end = s.indexOf('-->', i);
          if (end < 0) break;
          inside = false;
          i = end + 3;
          continue;
        }
        const start = s.indexOf('<!--', i);
        if (s.slice(i, start < 0 ? s.length : start).trim()) code = true;
        if (start < 0) break;
        inside = true;
        i = start + 4;
      }
      if (!code && s.trim()) out.add(row);
    }
  }
  return out;
}

const QUIET = {
  comment: ['comments', 'Do the comments still describe the lines around them?'],
  string: ['text inside strings', 'Where is this text used?'],
  both: ['comments and text inside strings', 'Where is this text used?'],
  blank: ['blank lines', 'Did anything besides spacing change?'],
};
const QUIET_LESSON = {
  comment:
    'Comments are notes for people reading the code. Check that they still match the lines around them.',
  string:
    'This text is inside a string, so it is data, not instructions. Find the code that uses it to see where it ends up.',
  blank: 'Blank lines only change how the code reads.',
};
QUIET_LESSON.both = QUIET_LESSON.string;

// Each note cites a real edit. Prefer a condition or result over imports and comments. Questions aren't findings.
// In a local review, no part of a note repeats a value that may be a password, key or token.
export function reviewOf(file, hunk, local = false, hunks = [hunk]) {
  if (local) guardFile(file, hunks);
  const note = readChange(file, hunk, local, hunks);
  if (!local || !note || !exposes(note, file)) return note;
  // A last check over every generated word: fall back to a plain description.
  const side = note.side === 'before' ? 'old' : 'now';
  const row = hunk.rows.find((r) => r[side] === note.line);
  return plainNote(file, hunk, row);
}

// A description that quotes nothing from the patch, for a part whose lines
// may hold a secret.
function plainNote(file, hunk, row) {
  const test = file.area === 'tests' || testPath(file.p);
  const verb = !hunk.minus ? 'Adds' : !hunk.plus ? 'Removes' : 'Changes';
  const lines = `${hunk.plus ? `Adds ${num(hunk.plus, 'line')}` : ''}${hunk.plus && hunk.minus ? ' and removes ' : hunk.minus ? 'Removes ' : ''}${hunk.minus ? num(hunk.minus, 'line') : ''} in ${base(file.p)}.`;
  return {
    line: row.now ?? row.old,
    side: row.now == null ? 'before' : 'after',
    what: test ? `${verb} a test in ${base(file.p)}.` : lines,
    check: test
      ? 'Would this test catch the old behavior?'
      : row.sign === '-'
        ? 'Does another file still depend on what was removed?'
        : 'Which input would show the difference?',
    concept: test ? 'Regression tests' : 'Reading a change',
    lesson: test
      ? 'A useful regression test fails on the old code and passes after the fix. Find the input and the expected result here.'
      : 'Start at a changed line. Follow its input and its result, then compare those with the earlier version.',
    priority: 1,
    quiz: null,
  };
}

const INACTIVE = {
  skip: [
    'a skipped test',
    'Will this check run?',
    'A skipped test doesn’t run, so it can’t catch a mistake until the skip is removed. Bento didn’t run it.',
  ],
  fail: [
    'a test marked to fail',
    'What does this test say is still broken?',
    'A test marked to fail is expected to fail. Its checks describe a known problem, not behavior the code already has. Bento didn’t run it.',
  ],
  branch: [
    'a check that runs only in some cases',
    'When does this check run?',
    'This check runs only when the condition or early exit above it lets it. Find that line to see when it applies. Bento didn’t run it.',
  ],
};

function readChange(file, hunk, local, hunks) {
  // Don't run language heuristics over a whole minified bundle. The diff still contains the original text.
  const hidden = hiddenRows(file, hunk);
  const markup = markupComments(file, hunk);
  const clip = (r) => (r.text.length > 512 ? { ...r, text: r.text.slice(0, 512) } : r);
  const all = hunk.rows.filter(change);
  // Code a person can read in the edit: not a comment, blank line or text
  // inside a string, and in a local review not a line that may hold a secret.
  const visible = (r) => !hidden.has(r) && !markup.has(r) && source(r);
  const open = (r) => visible(r) && !held(r);
  const edits = all.map(clip);
  const added = all.filter((r) => r.sign === '+' && open(r)).map(clip);
  const removed = all.filter((r) => r.sign === '-' && open(r)).map(clip);
  if (!added.length && !removed.length && !file.lock && !file.asset && file.area !== 'docs') {
    const secret = all.find((r) => visible(r) && held(r));
    if (secret) return plainNote(file, hunk, secret);
    // Only comments, blank lines or text inside strings changed. Nothing here
    // says what the program or the screen does. Where the patch starts inside
    // a template Bento can't tell text from code, so it only counts lines.
    const words = all.filter((r) => r.text.trim());
    const kinds = new Set(
      words.map((r) => (hidden.has(r) ? hiddenKind(r) || 'unsure' : 'comment')),
    );
    if (words.length && !COMMENTED.test(file.p)) return plainNote(file, hunk, words[0]);
    if (kinds.has('unsure')) return plainNote(file, hunk, words[0]);
    const kind = !words.length ? 'blank' : kinds.size > 1 ? 'both' : [...kinds][0];
    const anchor = words[0] || all[0];
    const signs = new Set((words.length ? words : all).map((r) => r.sign));
    const verb = signs.size > 1 ? 'Changes' : signs.has('+') ? 'Adds' : 'Removes';
    const [what, check] = QUIET[kind];
    return {
      line: anchor.now ?? anchor.old,
      side: anchor.now == null ? 'before' : 'after',
      what: `${verb} only ${what} in ${base(file.p)}.`,
      check,
      concept: 'Reading a change',
      lesson: QUIET_LESSON[kind],
      priority: 1,
      quiz: null,
      kind: 'quiet',
    };
  }
  const rows = added.length ? added : removed.length ? removed : edits;
  const first = rows.find((r) => r.text.trim()) || rows[0];
  const find = (rx) => rows.find((r) => rx.test(r.text));
  const note = (row, what, check, concept, lesson, priority = 2, quiz = null) => ({
    line: row.now ?? row.old,
    side: row.now == null ? 'before' : 'after',
    what,
    check,
    concept,
    lesson,
    priority,
    quiz,
  });
  const verb = first.sign === '-' ? 'Removes' : !hunk.minus ? 'Adds' : 'Changes';
  // A line with no removed counterpart is added, even inside an edited part.
  const close = (a, b) => {
    const x = a.trim();
    const y = b.trim();
    let n = 0;
    while (n < Math.min(x.length, y.length) && x[n] === y[n]) n++;
    let m = 0;
    while (m < Math.min(x.length, y.length) - n && x.at(-1 - m) === y.at(-1 - m)) m++;
    return n + m >= Math.min(x.length, y.length) * 0.5;
  };
  const verbOf = (row) =>
    row.sign === '-'
      ? 'Removes'
      : !hunk.minus || !removed.some((r) => close(r.text, row.text))
        ? 'Adds'
        : 'Changes';
  if (file.lang === 'HTML' || /\.x?html?$/i.test(file.p)) {
    const part = markupChange(rows, removed, verb, base(file.p));
    const quiz = local && headingQuestion(hunk, part.row);
    if (quiz)
      return {
        ...note(part.row, part.what, part.check, 'Page structure', part.lesson, 3, quiz),
        play: { page: quiz.evidence ? quiz.choices : ['My article', 'My site'] },
      };
    return note(part.row, part.what, part.check, 'Page structure', part.lesson);
  }
  if (local) {
    const test = testEvidence(file, hunk, hunks);
    if (test) return test;
    // Visible words changed and nothing else on the line did. The name of a
    // control leads a review. Other text waits behind questions about code.
    const copy = file.area !== 'tests' && !file.lock && copyChange(file, removed, added);
    if (copy && !sensitive(copy.before) && !sensitive(copy.after))
      return {
        ...note(
          copy.row,
          copy.label === 'text'
            ? 'Changes words people read on screen.'
            : `Changes the words on a ${copy.label}.`,
          'What will people read there now?',
          'Interface text',
          'Interface text is part of what a change does: it tells people what a control will do. Read the line marked + and compare it with the one marked −.',
          copy.label === 'text' ? 6 : 8,
          {
            ask: `Which words does this ${copy.label === 'text' ? 'line' : copy.label} show now?`,
            choices: [`“${copy.before}”`, `“${copy.after}”`],
            correct: 1,
            hint: 'The line marked + is the new version.',
            why: `Line ${copy.row.now} now reads “${copy.after}”. Before, line ${copy.prior.old} read “${copy.before}”.`,
          },
        ),
        copy: {
          label: copy.label,
          before: { line: copy.prior.old, value: `“${copy.before}”` },
          after: { line: copy.row.now, value: `“${copy.after}”` },
        },
        priorLine: copy.prior.old,
        tier: copy.label === 'text' ? 5 : 3,
      };
    // A new part of a screen: show what a person will find there.
    const screen =
      file.area !== 'tests' &&
      !file.lock &&
      !testPath(file.p) &&
      screenOf(file, hunk, new Set([...hidden, ...hunk.rows.filter(held)]), removedText(hunks));
    const safe = screen ? screen.filter((i) => !sensitive(i.value)) : null;
    if (safe?.some((i) => i.role !== 'text')) return screenNote(safe, file, note);
  }
  const events =
    !hidden.size &&
    !hunk.rows.some(held) &&
    ['JavaScript', 'TypeScript'].includes(file.lang) &&
    file.area !== 'tests' &&
    ((local && dialogQuestion(hunk)) || eventQuestion(hunk));
  // A check in a skipped, conditional or expected-to-fail test describes no
  // behavior, and in a private review neither does one that names a secret.
  // The older readers follow the same rule as testEvidence.
  const tests = file.area === 'tests';
  const current = tests ? hunk.rows.filter((r) => r.now != null) : [];
  const runs = (r) => !tests || (!inactive(current, r) && !(local && sensitive(r.text)));
  const graded = tests ? all.filter((r) => r.sign === '+' && open(r) && runs(r)).map(clip) : added;
  const exact =
    !file.lock && file.area !== 'docs' && (events || questionFor(file, graded, removed, local));
  const same = exact && sameDetail(exact, removed);
  const edit = same && difference(exact.row, removed);
  if (edit) {
    const shared = exact.term.join(' … ');
    return {
      ...note(
        exact.row,
        edit,
        'What does the edited part change?',
        'Reading a change',
        `“${shared}” is the same before and after this edit. Compare the words that were added or removed around it.`,
        2,
      ),
      unchanged: shared,
      tier: 6,
    };
  }
  if (exact && !same) {
    const result = {
      ...note(
        exact.row,
        exact.what,
        exact.check,
        exact.concept,
        exact.lesson,
        exact.priority,
        exact.quiz,
      ),
      play: exact.play,
    };
    // Compare values only for a one-line replacement, never two unrelated
    // tests in the same hunk or a partial expression.
    if (exact.concept !== 'Boundary conditions' || hunk.plus !== 1 || hunk.minus !== 1)
      return result;
    const i = hunk.rows.findIndex((r) => r.now === exact.row.now);
    if (hunk.rows[i - 1]?.sign !== '-') return result;
    if (hunk.rows.slice(i - 1, i + 2).some(held)) return result;
    const trial = boundaryTrial(file, hunk.rows[i - 1], hunk.rows[i], hunk.rows[i + 1]);
    return trial
      ? {
          ...result,
          trial,
          play: null,
          what: trial.what || result.what,
          quiz: trial.quiz || result.quiz,
        }
      : result;
  }
  if (file.area === 'tests') {
    const proof =
      find(/\b(?:it|test|check)\s*\(\s*['"`]/) ||
      find(/\b(?:assert\w*|expect|check|it|test)\s*[.(]/) ||
      first;
    const title = /\b(?:it|test|check)\s*\(\s*['"`]([^'"`]{3,90})/.exec(proof.text)?.[1];
    // A skipped, conditional or expected-to-fail check is described as one.
    // A loop runs its checks, so it keeps the usual description.
    const side = proof.sign === '-' ? 'old' : 'now';
    const original = hunk.rows.find((r) => r[side] === proof[side]);
    const off =
      original &&
      inactive(
        hunk.rows.filter((r) => r[side] != null),
        original,
      );
    if (INACTIVE[off]) {
      const [where, check, lesson] = INACTIVE[off];
      return {
        ...note(proof, `${verb} ${where} in ${base(file.p)}.`, check, 'Regression tests', lesson),
        inactive: off,
      };
    }
    return note(
      proof,
      title
        ? `${proof.sign === '-' ? 'Removes' : 'Checks'} “${title}”.`
        : `${verb} a test in ${base(file.p)}.`,
      'Would this test catch the old behavior?',
      'Regression tests',
      'A useful regression test fails on the old code and passes after the fix. Find the input and the expected result here.',
    );
  }
  if (file.area === 'docs')
    return note(
      first,
      `${verb} the text in ${base(file.p)}.`,
      'Does the wording still match what the project does?',
      'Documentation',
      'Look for a promise, example or command in this text. It should agree with the version of the code being described.',
    );
  if (file.lock)
    return note(
      first,
      'Updates the exact versions installed by the project.',
      'Does the dependency list explain these version changes?',
      'Lockfiles',
      'A lockfile records the exact packages an install picked, including the packages those packages need.',
    );
  const pair = added.length === 1 && removed.length === 1;
  const old = pair ? removed[0].text.trim() : '';
  const now = pair ? added[0].text.trim() : '';
  if (pair && old !== now) {
    const value = (s) =>
      /^(?:export\s+)?(?:(?:const|let|var)\s+)?["']?([\w.$@/-]+)["']?\s*[:=]\s*(["'][^"']{0,40}["']|-?\d+(?:\.\d+)?|true|false|null)[;,]?$/.exec(
        s,
      );
    const left = value(old),
      right = value(now);
    if (left && right && left[1] === right[1] && left[2] !== right[2])
      return note(
        first,
        `Changes ${left[1]} from ${left[2]} to ${right[2]}.`,
        `Who still expects ${left[2]}?`,
        'Changing a value',
        'Look for readers of this value. Follow one input through both versions to see whether it produces a different result.',
        3,
        /^(?:export\s+)?const\s+[\w$]+\s*=/.test(now) &&
          !/version/i.test(right[1]) &&
          [left[2], right[2]].every((n) => /^-?(?:0|[1-9]\d{0,8})$/.test(n)) &&
          Number(left[2]) !== Number(right[2])
          ? {
              ask: `A test checks ${right[1]} just after this assignment. Which expected value would pass?`,
              choices: [left[2], right[2]],
              correct: 1,
              hint: 'Follow the added line. The line marked − shows the previous value.',
              why: `The new assignment sets ${right[1]} to ${right[2]}. A test still expecting ${left[2]} would fail.`,
            }
          : null,
      );
  }
  const javascript = ['JavaScript', 'TypeScript', 'Vue', 'Svelte', 'Astro'].includes(file.lang);
  const code = codeFinder(file.lang, rows);
  const pattern = javascript && code(/\bnew RegExp\(|\.replace(?:All)?\(\//);
  if (pattern) {
    const replacement = code(/\.replace(?:All)?\(/);
    return note(
      replacement || pattern,
      replacement
        ? 'Changes which parts of a string get replaced.'
        : 'Changes the pattern used to match text.',
      'What similar-looking text should stay untouched?',
      'Pattern matching',
      'A regular expression describes a pattern in text. Compare one input that should match with one that looks similar but should be left alone.',
      5,
    );
  }
  // C#, Swift and Kotlin also use ?. but don't share JavaScript's undefined semantics.
  let row = javascript && code(/\?\.(?:\w|\[)|\?\?/);
  if (row) {
    const opt = row.text.includes('?.');
    const lookup = /(?:^|[^\w$.])([\w$.]{1,64}(?:\(\))?)\?\.([\w$]{1,60})\b/.exec(row.text);
    const what =
      lookup && row.sign === '+'
        ? `Reads ${lookup[2]} only when ${lookup[1]} is present.`
        : `${verbOf(row)} a check for a missing value.`;
    return note(
      row,
      what,
      lookup
        ? `What happens if ${lookup[1]} is missing?`
        : 'What happens if that value is missing or empty?',
      opt ? 'Optional chaining' : 'Fallback values',
      opt
        ? 'The ?. operator stops a lookup when the value on its left is null or undefined. The expression then gives undefined instead of throwing.'
        : 'The ?? operator uses the right side only for null or undefined. Values like zero and an empty string pass through.',
      5,
    );
  }
  row = code(/^\s*(?:}\s*else\s+)?(?:if|elif|unless|case|switch)\b|&&|\|\|/);
  if (row) {
    const condition = (
      /\b(?:if|elif|unless|switch)\s*\(([^{}:;]{1,65})\)\s*[:{]?\s*$/.exec(row.text)?.[1] ||
      // A closing parenthesis can belong to a call in an unwrapped condition.
      /\b(?:if|elif|unless|switch)\s+([^{}:;]{1,65}?)\s*[:{]\s*$/.exec(row.text)?.[1] ||
      // A one-line if with its own statement: if (round.starter) next();
      (javascript ? /^\s*if\s*\(([^(){};]{1,65})\)\s*[\w$]/.exec(row.text)?.[1] : undefined)
    )?.trim();
    return note(
      row,
      condition
        ? `${verbOf(row)} the check “${condition}”.`
        : `${verbOf(row)} a condition in ${base(file.p)}.`,
      'Which input takes a different path now?',
      'Branching',
      'A condition splits execution into paths. Pick one input that passes the check and one that fails it. Compare what each version does next.',
      5,
    );
  }
  row = code(/\b(?:catch|throw|except|raise|finally)\b/);
  if (row)
    return note(
      row,
      `${verbOf(row)} how a failure is handled.`,
      'What will the caller see when this fails?',
      'Error handling',
      'Trace the path taken after something goes wrong. Find where the error is caught or passed back, and what cleanup still takes place.',
      5,
    );
  row = code(/\b(?:await|Promise\.all|async)\b/);
  if (row)
    return note(
      row,
      `${verbOf(row)} work that can finish later.`,
      'What if two operations finish out of order?',
      'Asynchronous work',
      'An asynchronous operation can be unfinished while other code runs. Check what has to finish before this result is used.',
      4,
    );
  row = code(/\breturn\b/);
  if (row) {
    const value = (r) => /^\s*return\s+([^;]{1,38});?\s*$/.exec(r.text)?.[1];
    const prior = pair && value(removed[0]);
    const next = value(row);
    const what =
      prior && next && prior !== next
        ? `Returns “${next}” instead of “${prior}”.`
        : `${verbOf(row)} a return in ${base(file.p)}.`;
    return note(
      row,
      what,
      'Do the callers still get the result they expect?',
      'Return values',
      'A return ends this call and hands control back. Look at the next place the result is used and compare the two versions.',
      4,
    );
  }
  row = rows.find((r) => declaration(file.lang, r.text));
  if (row)
    return note(
      row,
      `${row.sign === '-' ? 'Removes a declaration for' : 'Defines'} ${declaration(file.lang, row.text)}.`,
      'Do existing uses still match this definition?',
      'Public interfaces',
      'A definition tells other code how to use it. Look for any change in the name, inputs or defaults that a caller relies on.',
      4,
    );
  row = code(/^\s*(?:import\b|from\s+\S+\s+import\b)|\brequire\(/);
  if (row) {
    const spec = /(?:from\s+|import\s+|require\(\s*)['"]([^'"]{1,75})/.exec(row.text)?.[1];
    return note(
      row,
      spec ? `${verb} an import from ${spec}.` : `${verb} what ${base(file.p)} imports.`,
      'Is the imported name available where this runs?',
      'Imports',
      'An import lets one file use something another file provides. Follow that link to see what the first file depends on.',
    );
  }
  if (file.area === 'ui')
    return note(
      first,
      `${verb} part of the interface in ${base(file.p)}.`,
      'How will this look on a narrow screen?',
      'Interface states',
      'Try the same screen with a long label, with no content and with a small window. The layout must handle each state.',
    );
  const name =
    javascript &&
    /^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]{1,60})\s*(?:=|:)/.exec(first.text)?.[1];
  const summary = name
    ? `${verb} code around ${name}.`
    : pair && old && now && old.length + now.length < 92 && old !== now
      ? `Replaces “${excerpt(old)}” with “${excerpt(now)}”.`
      : `${hunk.plus ? `Adds ${num(hunk.plus, 'line')}` : ''}${hunk.plus && hunk.minus ? ' and removes ' : hunk.minus ? 'Removes ' : ''}${hunk.minus ? num(hunk.minus, 'line') : ''} in ${base(file.p)}.`;
  return note(
    first,
    summary,
    first.sign === '-'
      ? 'Does another file still depend on what was removed?'
      : 'Which input would show the difference?',
    'Reading a change',
    'Start at a changed line. Follow its input and its result, then compare those with the earlier version.',
    1,
  );
}

/** A stable file order independent of when the network finishes tracing imports. */
export function orderFiles(files) {
  const rank = (f) =>
    !f.patch || f.lock
      ? 5
      : f.area === 'docs'
        ? 4
        : f.area === 'tests'
          ? 2
          : f.area === 'setup'
            ? 3
            : 1;
  return files
    .map((f) => ({ ...f, area: area(f) }))
    .sort((a, b) => rank(a) - rank(b) || b.plus + b.minus - a.plus - a.minus);
}

/** Named, directed links observed in the PR head. Imports are evidence of a dependency, not a claim about runtime coverage. */
export function relationships(impact, p) {
  const links = impact?.links || [];
  const me = links.find((f) => f.p === p);
  const users = links.filter((f) => f.imports.includes(p));
  const callers = users.filter((f) => f.sub !== 'tests').map((f) => f.p);
  const tests = users.filter((f) => f.sub === 'tests').map((f) => f.p);
  return {
    loaded: !!me?.loaded,
    callers,
    tests,
    imports: me?.imports || [],
    packages: me?.packages || [],
  };
}

/** One sentence based on the changed files, plus a concrete note for each step. */
export function overview(files) {
  if (!files.length) return 'There are no file changes to walk through.';
  const counts = new Map();
  for (const f of files) counts.set(f.area, (counts.get(f.area) || 0) + 1);
  const parts = [...counts].map(([id, n]) =>
    num(n, `${AREAS[id][0].toLowerCase().replace(/s$/, '')} file`),
  );
  const list = new Intl.ListFormat('en').format(parts);
  const verb = files.every((f) => f.status === 'added')
    ? 'Adds'
    : files.every((f) => f.status === 'removed')
      ? 'Deletes'
      : files.every((f) => f.status === 'renamed')
        ? 'Renames'
        : 'Changes';
  return `${verb} ${list}.`;
}

// Each edited region is one stop. Lead with the strongest review question in each file. The position in
// the original patch (part) stays stable for links even if the reading order changes.
export function walkthrough(raw, { local = false } = {}) {
  let files = orderFiles(raw);
  const groups = new Map();
  const steps = [];
  const parsed = files.map((file) => hunksOf(file.patch));
  // A value private in one file is private wherever the change repeats it.
  if (local) {
    // Local Git files already carry bindings (including an empty set for
    // unverified calls). The offline example supplies self-contained patches.
    const parts = new Map(files.map((f, i) => [f.p, parsed[i]]));
    files = bindTests(files, (p) => {
      const hunks = parts.get(p);
      if (hunks.length !== 1) return;
      const after = hunks[0].rows.filter((r) => r.now != null);
      if (after[0]?.now === 1 && after.length === hunks[0].newEnd - 1)
        return after.map((r) => r.text).join('\n');
    });
    guardChange(files, parsed);
  }
  const sections = files.map((file, k) => {
    const hunks = parsed[k];
    file.parts = hunks.length;
    file.incomplete =
      file.clipped ||
      (hunks.length > 0 &&
        (hunks.reduce((n, h) => n + h.plus, 0) !== file.plus ||
          hunks.reduce((n, h) => n + h.minus, 0) !== file.minus));
    const parts = hunks.map((h, i) => {
      const note = reviewOf(file, h, local, hunks);
      if (note && local) note.tier = tierOf(note);
      return { file, part: i + 1, hunk: h, note };
    });
    if (!parts.length) return [{ file, part: 1, hunk: null, note: null }];
    const score = (s) => s.note.priority + (local && s.note.quiz ? 10 : 0);
    const best = parts.reduce((a, b) => (score(b) > score(a) ? b : a));
    return [best, ...parts.filter((s) => s !== best)];
  });
  // Keep GitHub links in their existing order. A local review starts with the
  // most concrete prediction, even when a much larger lockfile also changed.
  if (local) {
    // Prefer a change someone will see over a supporting build script in the same commit.
    const rank = ([s]) =>
      s.note?.quiz
        ? Math.max(
            1,
            s.note.priority - (s.file.area === 'setup' || /^scripts\//.test(s.file.p) ? 7 : 0),
          )
        : 0;
    sections.sort((a, b) => rank(b) - rank(a));
  }
  const seen = new Set();
  for (const section of sections) {
    const { file } = section[0];
    if (!groups.has(file.area)) groups.set(file.area, []);
    groups.get(file.area).push(file);
    file.start = steps.length;
    for (const step of section) {
      const quiz = step.note?.quiz;
      if (local && quiz) {
        const key = JSON.stringify([quiz.ask, quiz.choices, quiz.correct]);
        if (seen.has(key)) step.note.quiz = null;
        else seen.add(key);
      }
      steps.push(step);
    }
  }
  return { files: sections.map(([s]) => s.file), groups: [...groups], steps };
}

// A shared link names the path and original hunk, never a numbered position in an evolving list.
export function startAt(steps, initial, head) {
  if (!initial?.path) return { index: 0, warning: '' };
  const stale = !!initial.rev && initial.rev !== head;
  const part = Number.isSafeInteger(initial.part) && initial.part > 0 ? initial.part : 1;
  const match = steps.findIndex((s) => s.file.p === initial.path && (stale || s.part === part));
  return {
    index: Math.max(0, match),
    warning: stale
      ? 'This pull request has changed since the link was made. Showing the latest revision.'
      : match < 0
        ? 'That change isn’t in this revision. Showing the first change.'
        : '',
  };
}

// Filter first. A long replacement can have hundreds of removed lines before its first addition.
// Slicing the mixed diff before choosing a side would incorrectly make Before look empty.
export function diffWindow(rows, note, mode, around) {
  const side = mode === 'Before' ? 'old' : mode === 'After' ? 'now' : null;
  const visible = side ? rows.filter((r) => r[side] != null) : rows;
  const pivot = rows.findIndex((r) => r[note.side === 'before' ? 'old' : 'now'] === note.line);
  let anchor = rows[pivot];
  if (side && anchor && anchor[side] == null) {
    let i = pivot;
    while (i > 0 && change(rows[i - 1])) i--;
    while (i < rows.length && rows[i][side] == null) i++;
    anchor = rows[i] || visible.at(-1);
  }
  const index = Math.max(0, visible.indexOf(anchor));
  const start = Math.max(0, index - 32 - around);
  const end = Math.min(visible.length, index + 48 + around);
  return { shown: visible.slice(start, end), earlier: start > 0, later: end < visible.length };
}

export function lessonFor(pr, step) {
  const { file, hunk, note } = step;
  const index = hunk.rows.findIndex((r) => (note.side === 'before' ? r.old : r.now) === note.line);
  const sample = hunk.rows.slice(Math.max(0, index - 12), index + 18);
  const code = sample.map((r) => r.sign + r.text.slice(0, 350)).join('\n');
  return {
    question: `Teach me this change in ${base(file.p)} (PR #${pr.number})`,
    options: {
      mode: 'code',
      lang: /\.py$/.test(file.p)
        ? 'python'
        : /\.[cm]?tsx?$/.test(file.p)
          ? 'typescript'
          : 'javascript',
      context: {
        repo: `${pr.full} #${pr.number}`,
        repoKey: `${pr.full}/pull/${pr.number}`,
        path: file.p,
        code,
        pull: {
          head: pr.head,
          part: step.part,
          language: file.lang || 'text',
          side: note.side,
          line: note.line,
          concept: note.concept,
        },
      },
    },
  };
}

// In a small replacement, show exactly which characters changed. Keep unpaired lines whole and leave the
// source untouched. Compare Unicode code points so a pair of emoji never splits into invalid halves.
export function highlights(rows) {
  const ranges = new Map();
  const mark = (row, letters, start, end) => {
    if (end > start)
      ranges.set(row, [
        letters.slice(0, start).join(''),
        letters.slice(start, end).join(''),
        letters.slice(end).join(''),
      ]);
  };
  for (let i = 0; i < rows.length;) {
    if (!change(rows[i])) {
      i++;
      continue;
    }
    const block = [];
    while (i < rows.length && change(rows[i])) block.push(rows[i++]);
    const old = block.filter((r) => r.sign === '-' && source(r));
    const after = block.filter((r) => r.sign === '+' && source(r));
    if (old.length !== after.length || old.length > 40) continue;
    old.forEach((r, j) => {
      const other = after[j];
      if (r.text.length + other.text.length > 1600) return;
      const a = [...r.text],
        b = [...other.text];
      let left = 0,
        right = 0;
      while (left < Math.min(a.length, b.length) && a[left] === b[left]) left++;
      while (
        right < Math.min(a.length, b.length) - left &&
        a[a.length - 1 - right] === b[b.length - 1 - right]
      )
        right++;
      if (left + right < 3) return;
      mark(r, a, left, a.length - right);
      mark(other, b, left, b.length - right);
    });
  }
  return ranges;
}
