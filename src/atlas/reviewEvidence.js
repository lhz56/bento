// Recognize test files and match words in a pull request to names and labels in its patch.
export const testPath = (p) =>
  /(?:^|\/)(?:__tests__|tests?|specs?|e2e|cypress|integration-tests)\/|(?:^|\/)(?:test_|spec_)|(?:[._-](?:test|spec|e2e)s?)\.[a-z]+$|(?:^|\/)scripts\/(?:check|smoke|test)[-.]/i.test(
    p,
  ) && !/(?:^|\/)(?:fixtures?|__mocks__|__snapshots__|node_modules|dist|vendor)\//i.test(p);

export const isTest = (file) => testPath(file.p) || file.area === 'tests';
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

export const cleanName = (p) =>
  p
    .split('/')
    .pop()
    .replace(/\.[^.]*$/, '')
    .replace(/\.(?:test|spec)$/, '');
