// Index only the patch on the screen. Citations keep the hunk, side and line,
// so an edit to an unrelated line never borrows the step's teaching anchor.
import { testPath } from './testEvidence.js';
import { hiddenRows } from './reviewSource.js';
import { held } from './reviewPrivacy.js';

export const isTest = (file) => testPath(file.p) || file.area === 'tests';
const prose = (file) => file.area === 'docs' || /\.(?:mdx?|txt|rst)$/i.test(file.p);
// A citation names its side, file and line. A line that may hold a password
// or key is cited without its text; opening it shows the full diff.
export function point(step, at, row) {
  const ref = {
    at,
    p: step.file.p,
    old: row.now == null,
    line: row.now ?? row.old,
    text: row.text,
  };
  return held(row) ? { ...ref, text: '', withheld: true } : ref;
}
export function anchor(step, at) {
  if (!step?.note) return null;
  const { note, hunk } = step;
  const row = hunk.rows.find((r) => (note.side === 'before' ? r.old : r.now) === note.line);
  return row && point(step, at, row);
}

// Keep punctuation out of word matches but preserve original text for exact
// labels. A few common spellings connect plain requests to identifiers.
const groups = [
  ['sign in', 'log in', 'login', 'signin', 'authenticate', 'authentication'],
  ['sign up', 'signup', 'register', 'registration'],
  ['log out', 'sign out', 'logout', 'signout'],
  ['save', 'saves', 'saved', 'saving', 'setitem', 'persist', 'persists'],
  ['delete', 'deleted', 'deleting', 'remove', 'removes', 'removed', 'removeitem'],
  ['load', 'loads', 'loaded', 'loading', 'fetch', 'fetching'],
  ['fail', 'fails', 'failed', 'failure', 'error', 'errors', 'catch', 'reject', 'rejects'],
  ['retry', 'retries', 'retrying', 'try again'],
  ['limit', 'threshold', 'minimum', 'maximum', 'max', 'min', 'cap'],
  ['payment', 'payments', 'checkout', 'billing'],
  ['storage', 'localstorage', 'local storage', 'setitem', 'getitem'],
  ['ship', 'shipping', 'delivery'],
  ['fee', 'fees', 'charge', 'cost', 'price'],
  ['email', 'emails', 'mail'],
  ['notification', 'notifications', 'notify'],
  ['reminder', 'remind', 'reminders'],
  ['button', 'buttons', 'onclick', 'click', 'clicks'],
  ['search', 'searches', 'filter', 'filters'],
  ['draft', 'drafts'],
  ['finish', 'finished', 'complete', 'completed', 'completion'],
  ['schedule', 'schedules', 'scheduled', 'scheduling', 'due'],
  ['pass', 'passes', 'passed'],
  ['separate', 'separately', 'individually', 'individual'],
  ['switch', 'switching', 'switches'],
  ['practice', 'practiced', 'practise', 'practised'],
  ['miss', 'misses', 'missed'],
  ['test', 'tests', 'testing', 'spec', 'assert', 'expect', 'pytest'],
  ['colour', 'color', 'colours', 'colors'],
];
const aliases = new Map(groups.flatMap((list) => list.map((word) => [word, list[0]])));
const ignore = new Set(
  'a an the to and but or of with on for is are be been should would could can do does did me from this that our my it if then when how has have i want we you your please also make makes set use allow only at as in by after before all new existing user users people ensure add create show let get correctly handle update fix change changes enable support keep preserve more less than over above under below least most free value must need now any about put both needs sure return const function false true null string undefined export var js jsx ts tsx src lib default class type import tests using currently do not never dont'.split(
    ' ',
  ),
);
export function wordsOf(s) {
  const text = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .replace(/\b(sign in|log in|sign up|sign out|log out|local storage|try again)\b/g, (m) =>
      aliases.get(m).replace(/ /g, ''),
    );
  const set = new Set();
  for (const w of text.match(/[\p{L}][\p{L}\d]*/gu) || []) {
    if (w.length < 2 || ignore.has(w)) continue;
    const term = aliases.get(w) || (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
    if (term !== 'test') set.add(term);
  }
  return set;
}

const declaration =
  /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|def|class|func|fn)\s+([\w$]+)|^(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:function\b|\([^)]{0,120}\)\s*=>)/;
export const featureName = (s) => {
  const hit = declaration.exec(s.trim());
  return hit?.[1] || hit?.[2] || '';
};
export const cleanName = (p) =>
  p
    .split('/')
    .pop()
    .replace(/\.[^.]*$/, '')
    .replace(/\.(?:test|spec)$/, '');
export const readable = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ');
const supported =
  /\.(?:[cm]?[jt]sx?|pyw?|go|rs|java|swift|c|cpp|rb|php|cs|kt|svelte|vue|css|scss|html?)$/i;

// Ignore inline comments without cutting through quoted labels or URLs.
// A comment-only edit should not become evidence that a feature was added.
function codePart(s, file) {
  const python = file.lang === 'Python';
  if (s.length > 600 || !(python ? s.includes('#') : /\/\/|\/\*/.test(s))) return s;
  const parts = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/|\/\*|#/g;
  for (const match of s.matchAll(parts)) {
    const part = match[0];
    if (python ? part === '#' : part === '//' || part === '/*')
      return s.slice(0, match.index).trimEnd();
  }
  return s;
}

// Drop obvious non-code and comments. The index is for finding evidence, not
// interpreting arbitrary syntax. Only narrowly matched rules receive a verdict.
export function reviewIndex(steps, limited = false) {
  const entries = [];
  let partial = limited;

  for (const [at, step] of steps.entries()) {
    const { file, hunk } = step;
    if (file.incomplete || !hunk) partial = true;
    if (!hunk || file.lock || file.asset || prose(file)) continue;
    const test = isTest(file);
    const hidden = hiddenRows(file, hunk);
    const fileWords = wordsOf(cleanName(file.p));
    let name = featureName(hunk.label);
    const lines = hunk.rows.map((row) => ({ row, text: codePart(row.text.trim(), file) }));
    const side = (sign) =>
      new Set(lines.filter(({ row }) => row.sign === sign).map(({ text }) => text));
    const deleted = side('-');
    const added = side('+');
    const block = { before: false, after: false };
    for (const { row, text: s } of lines) {
      const raw = row.text.trim();
      const key = row.sign === '-' ? 'before' : 'after';
      const comment = block[key] || raw.startsWith('/*') || raw.startsWith('<!--');
      if (comment) block[key] = !raw.includes('*/') && !raw.includes('-->');
      if (row.sign === ' ') block.before = block.after;
      if (
        comment ||
        hidden.has(row) ||
        !s ||
        /^(?:\/\/|#|<!--|\* |import\b|from\s+\S+\s+import\s+|(?:const|let|var)\s+.+?=\s*require\()/.test(
          s,
        )
      )
        continue;
      if (row.sign !== '-') name = featureName(s) || name;
      if (row.sign === ' ' || (row.sign === '+' ? deleted : added).has(s) || !/[\p{L}\d]/u.test(s))
        continue;
      if (s.length > 600 || entries.length >= 18000) {
        partial = true;
        continue;
      }
      const words = wordsOf(s);
      if (/\b(?:localStorage|sessionStorage)\.setItem\(/.test(s)) {
        words.add('save');
        if (/\+\s*\w+\s*,/.test(s)) words.add('separate');
      }
      if (/\.every\(/.test(s)) words.add('every');
      if (/\buseState\(/.test(s)) words.add('state');
      const context = new Set([...fileWords, ...wordsOf(name)]);
      const ref = point(step, at, row);
      const entry = {
        ref,
        row,
        file,
        test,
        words,
        context,
        source: s,
        code: supported.test(file.p),
      };
      entries.push(entry);
    }
  }
  return { entries, partial, steps };
}

// An assertion is only half the story. After answering, let the reader
// inspect a single changed definition, matching UI message or field switch.
// Ambiguous matches and untouched files do not get a shortcut.
export function matchingEdit(steps, note) {
  if ((!note.symbol || note.symbol.includes('.')) && !note.messages && !note.inputText) return null;
  const index = reviewIndex(steps);
  const code = index.entries.filter((e) => e.code && !e.ref.old && !e.test);
  const unique = (label, match) => {
    const hits = code.filter(match);
    return hits.length === 1 ? { label, ref: hits[0].ref } : null;
  };
  if (note.symbol) {
    const binding = steps.find((s) => s.note === note)?.file.bindings?.[note.line];
    if (binding) {
      if (!binding.declaration) return null;
      return unique('Imported function', (e) => {
        if (e.file.p !== binding.target) return false;
        return (
          e.ref.line === binding.declaration ||
          (steps[e.ref.at].hunk.plus === 1 && e.ref.line === binding.declaration + 1)
        );
      });
    }
    return unique('Same name', (e) => {
      if (featureName(e.source) === note.symbol) return true;
      // A tiny edit can have a declaration visible in context only.
      const { hunk } = steps[e.ref.at];
      if (hunk.plus !== 1) return false;
      const previous = hunk.rows.find((r) => r.now === e.ref.line - 1);
      return previous && featureName(previous.text) === note.symbol;
    });
  }
  for (const message of note.messages || []) {
    if (message.length < 5) continue;
    const found = unique('Same message', (e) =>
      ["'", '"', '`'].some((quote) => e.source.includes(quote + message + quote)),
    );
    if (found) return found;
  }
  if (note.inputText) {
    const words = wordsOf(note.inputText);
    return unique('Field switch', (e) => {
      const pair = /\?\s*\[(\w+),\s*set\w+\]\s*:\s*\[(\w+),\s*set\w+\]/.exec(e.source);
      return (
        !!pair && pair[1] !== pair[2] && pair.slice(1).some((name) => words.has(name.toLowerCase()))
      );
    });
  }
  return null;
}
