// Real-change questions, verified references, and anonymous web return windows.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {
  changeById,
  changeFor,
  changes,
  challengePath,
  evidence,
  forProjects,
  keyOf,
  pickChange,
  withChallenge,
} from '../src/atlas/changeChallenges.js';
import { startAt, walkthrough } from '../src/atlas/pullWalk.js';
import { pullOpening } from '../src/atlas/pullOpening.js';
import { parsePull } from '../src/atlas/githubLinks.js';
import {
  reportingDay,
  recordCheckout,
  recordMerge,
  recordVisit,
  pullVisit,
} from '../src/web/changeReturns.js';

const named = changeById('react-exit');
const pr = { ...named, state: 'Merged', private: false };
const patch =
  '@@ -411,2 +411,3 @@ function main() {\n jest.on("close", code => {\n-  if (code === 1) process.exit(1);\n+  // Forward the status.\n+  process.exitCode = code ?? 1;';
const walk = walkthrough([
  { p: named.path, patch, plus: 2, minus: 1, lang: 'JavaScript', layer: 'logic' },
]);

test('each reviewed merge has one stable public link, evidence and social image', () => {
  assert.equal(new Set(changes.map(keyOf)).size, changes.length);
  assert.equal(new Set(changes.map(challengePath)).size, changes.length);
  for (const item of changes) {
    assert.match(item.id, /^[a-z0-9-]+$/);
    assert.equal(changeFor(keyOf(item).toUpperCase()), item);
    assert.equal(changeById(item.id), item);
    assert.equal(parsePull(keyOf(item)).number, item.number);
    assert.match(item.head, /^[a-f0-9]{40}$/);
    assert(item.path && item.line > 0 && item.part > 0);
    if (item.id !== 'bento-tests') {
      assert(item.code && item.why && item.hint);
      assert(item.choices.length >= 2 && item.choices[item.correct]);
      assert.equal(new Set(item.choices).size, item.choices.length);
    }
    const png = fs.readFileSync(
      new URL(`../site/media/challenges/${item.id}.png`, import.meta.url),
    );
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
  }
  assert.equal(changeById('__proto__'), undefined);
  assert.equal(changeFor('private/demo/pull/38279'), undefined);
});

test('a reviewed question is attached only to the matching public merge, revision, file, part and actual edit', () => {
  assert.equal(evidence(pr, walk.steps).item, named);
  const shown = withChallenge(pr, walk);
  assert.equal(shown.steps[0].note.line, 413);
  assert.equal(shown.steps[0].note.quiz.ask, named.prompt);
  assert.deepEqual(pullOpening(pr, shown), { at: 0, lines: named.code.split('\n'), test: false });
  assert.equal(pullOpening(pr, shown, { fromChallenge: true }), null);
  assert.notEqual(walk.steps[0].note.quiz?.ask, named.prompt);
  for (const patch of [
    { private: true },
    { private: undefined },
    { state: 'Open' },
    { head: 'a'.repeat(40) },
    { number: 7 },
    { full: 'another/repo' },
  ])
    assert.equal(evidence({ ...pr, ...patch }, walk.steps), null);
  for (const stale of [
    { file: { p: 'other.js' } },
    { part: 2 },
    { hunk: { rows: [{ now: 413, sign: ' ', text: named.code }] } },
    { hunk: { rows: [{ now: 413, sign: '+', text: 'process.exitCode = 0;' }] } },
  ])
    assert.equal(evidence(pr, [{ ...walk.steps[0], ...stale }]), null);
  const version = walkthrough([
    {
      p: 'core.js',
      plus: 1,
      minus: 1,
      patch: '@@ -1 +1 @@\n-const ANALYSIS_VERSION = 7;\n+const ANALYSIS_VERSION = 8;',
    },
  ]);
  assert.equal(version.steps[0].note.quiz, null);
  const saved = JSON.parse(
    fs.readFileSync(new URL('../src/web/pull-example.json', import.meta.url)),
  );
  assert.equal(evidence(saved, walkthrough(saved.files).steps).item.id, 'bento-tests');
  assert.equal(pullOpening(saved, withChallenge(saved, walkthrough(saved.files))), null);
});

const addition = (p, lines, extra = {}) => ({
  p,
  plus: lines.length,
  minus: 0,
  layer: 'logic',
  lang: 'JavaScript',
  patch: '@@ -0,0 +1,' + lines.length + ' @@\n' + lines.map((s) => '+' + s).join('\n'),
  ...extra,
});
const receipt = { title: 'Send a receipt after checkout', private: false };
const guard = ['if (enableReceipts && settings != null) {', '  sendReceipt(order);', '}'];
const delivery = addition('src/delivery.js', guard);
const setup = addition(
  'src/init.js',
  Array.from({ length: 8 }, (_, i) => 'register(item' + i + ');'),
);
const check = (start, p = 'test/receipt.test.js') =>
  addition(p, [start + '() => {', '  expect(notices).toHaveLength(2);', '});'], {
    layer: 'support',
    sub: 'tests',
  });

test('a cited prediction can lead from a later file without moving shared links or the start of the walk', () => {
  const review = walkthrough([setup, delivery, check('afterEach(')]);
  const before = JSON.stringify(review);
  const opening = pullOpening(receipt, review);
  assert.equal(opening.at, 1);
  assert.equal(opening.test, false);
  assert.deepEqual(opening.lines, guard);
  const { note } = review.steps[opening.at];
  assert.equal(note.line, 1);
  assert.equal(note.quiz.evidence, 2);
  assert.match(note.quiz.ask, /enableReceipts.*sendReceipt/);
  assert.equal(note.quiz.choices[note.quiz.correct], 'No');
  assert.equal(startAt(review.steps, null, 'head').index, 0);
  const target = { path: delivery.p, part: 1, rev: 'head' };
  assert.equal(startAt(review.steps, target, 'head').index, opening.at);
  for (const focus of [target, { ...target, rev: 'old' }, { quiz: true }, { fromChallenge: true }])
    assert.equal(pullOpening(receipt, review, focus), null);
  for (const visibility of [true, undefined])
    assert.equal(pullOpening({ ...receipt, private: visibility }, review), null);
  assert.deepEqual(pullOpening(receipt, review, { fromCheckout: true }), opening);
  assert.equal(JSON.stringify(review), before);
  // A PR-only question must not replace the local review's own citations.
  assert.equal(walkthrough([delivery], { local: true }).steps[0].note.quiz, null);
});

test('only a complete, newly added block can ask about the call inside it', () => {
  for (const lines of [
    [guard[0]],
    guard.slice(0, 2),
    [guard[0].replace('&&', '||'), guard[1], '}'],
    [guard[0], '  sendReceipt?.(order);', '}'],
    [guard[0], '  log();', guard[1], '}'],
    [guard[0], guard[1], '} else {'],
    ['/*', ...guard, '*/'],
    ['const text = `', ...guard, '`;'],
  ]) {
    const review = walkthrough([addition(delivery.p, lines)]);
    assert.equal(pullOpening(receipt, review), null, lines.join('\n'));
  }
  const gap = {
    ...delivery,
    patch: '@@ -1 +1,4 @@\n+' + guard[0] + '\n   other();\n+' + guard[1] + '\n+}',
  };
  assert.equal(pullOpening(receipt, walkthrough([gap])), null);
  const changed = {
    ...delivery,
    patch: '@@ -1 +1 @@\n-if (late || !ready) return;\n+if (!ready) return;',
    plus: 1,
    minus: 1,
  };
  assert.equal(pullOpening(receipt, walkthrough([changed])), null);
});

test('checkout thresholds use the actual return on both sides of the new boundary', () => {
  const adjusted = {
    ...delivery,
    plus: 1,
    minus: 1,
    patch:
      '@@ -6,4 +6,4 @@\n function shipping(total) {\n-  if (total >= 70) return 0;\n+  if (total >= 80) return 0;\n   return 5;\n }',
  };
  const review = walkthrough([setup, adjusted]);
  const top = pullOpening({ title: 'Raise the free shipping minimum', private: false }, review);
  assert.deepEqual(top.lines, ['if (total >= 80) return 0;', 'return 5;']);
  const { note } = review.steps[top.at];
  assert.equal(note.line, 7);
  assert.match(note.quiz.ask, /75/);
  assert.equal(note.quiz.choices[note.quiz.correct], '5');
  assert.deepEqual(note.trial.results(75), ['0', '5']);
});

test('setup, cleanup, unrelated or skipped assertions never introduce a public review', () => {
  for (const start of [
    'afterEach(',
    'beforeEach(',
    'afterAll(',
    'beforeAll(',
    "test.skip('receipts', ",
  ])
    assert.equal(pullOpening(receipt, walkthrough([check(start)])), null, start);
  const test = check("test('sends a receipt', ", 'test/delivery.test.js');
  const related = walkthrough([setup, test]);
  const top = pullOpening(receipt, related);
  assert.equal(top.test, true);
  assert.equal(top.label, 'sends a receipt');
  assert.deepEqual(top.lines, ['expect(notices).toHaveLength(2);']);
  const covered = walkthrough([test, addition(delivery.p, ["const password = 'receipt';"])]);
  assert.equal(pullOpening(receipt, covered).label, '');
  const unrelated = walkthrough([setup, check("test('other behavior', ")]);
  assert.equal(pullOpening(receipt, unrelated), null);
});

test('no automatic preview of partial, generated or credential-bearing rows, even across files', () => {
  for (const files of [
    [{ ...delivery, clipped: true }],
    [{ ...delivery, plus: 4 }],
    [{ ...delivery, p: 'src/fixtures/sample.js' }],
    [delivery, addition('src/config.js', ["const password = 'sendReceipt';"])],
    [addition(delivery.p, [guard[0], "  sendReceipt('ghp_FakeValue123456789');", '}'])],
  ])
    assert.equal(pullOpening(receipt, walkthrough(files)), null);
});

test('followed picks ignore casing and private names, prefer unsolved changes and never repeat the current one', () => {
  const items = forProjects([{ full: 'React/React' }, { full: 'someone/private' }]);
  assert(items.length >= 2 && items.every((x) => x.full === 'react/react'));
  assert.deepEqual(forProjects([{ full: 'other/repo' }]), []);
  const first = pickChange(items, [], null, new Date('2026-12-12T10:00:00'));
  const tomorrow = pickChange(items, [], null, new Date('2026-12-13T10:00:00'));
  assert.notEqual(first, tomorrow);
  assert.notEqual(pickChange(items, [], first), first);
  assert.equal(
    pickChange(
      items,
      items.filter((x) => x !== first).map((x) => x.id),
    ),
    first,
  );
  assert.notEqual(
    pickChange(
      items,
      items.map((x) => x.id),
      first,
    ),
    first,
  );
  assert.equal(pickChange([], []), null);
});

test('the report changes day at midnight New York time, including both daylight-saving transitions', () => {
  const day = (s) => reportingDay(new Date(s));
  assert.equal(day('2026-03-09T04:00:00Z') - day('2026-03-08T05:00:00Z'), 1);
  assert.equal(day('2026-11-02T05:00:00Z') - day('2026-11-01T04:00:00Z'), 1);
  assert.equal(day('2026-12-11T05:00:00Z'), day('2026-12-12T04:59:59Z'));
  assert.equal(day('2026-12-12T05:00:00Z') - day('2026-12-12T04:59:59Z'), 1);
});

test('new browsers returning the next day count once, excluding reloads and later arrivals', () => {
  for (const n of [1, 2, 7]) {
    const state = {},
      out = [];
    const visit = (day, first = false) => {
      const event = recordVisit(state, first, day);
      if (event) out.push(event);
    };
    visit(80);
    visit(90, true);
    visit(90, true);
    visit(89);
    visit(90);
    visit(90 + n);
    visit(90 + n);
    assert.deepEqual(out, n === 1 ? ['visit-first', 'visit-next-day'] : ['visit-first']);
  }
});

test('only a different merge on days 1 to 7 qualifies, once, under the original entry point', () => {
  for (const via of [true, false])
    for (const n of [1, 2, 7, 8]) {
      const state = {},
        out = [];
      const read = (day, pr, play = !via) => {
        const event = recordMerge(state, pr, play, day);
        if (event) out.push(event);
      };
      read(10, 'first-hash', via);
      read(10, 'first-hash');
      read(10, 'other');
      read(9, 'other');
      read(10 + n, 'first-hash');
      read(10 + n, 'new-hash');
      read(10 + n, 'third');
      read(28, 'other');
      const entry = via ? 'play' : 'walk';
      assert.deepEqual(out, [entry + '-first', ...(n <= 7 ? [entry + '-another-' + n] : [])]);
      assert.deepEqual(state, { merge: 'done' });
    }
});

test('checkout counts a successful handoff and one distinct later PR, independently of merged visits', () => {
  for (const age of [1, 2, 7, 8]) {
    const state = {};
    assert.equal(recordCheckout(state, 'other', false, 80), undefined);
    assert.deepEqual(state, {});
    assert.equal(recordMerge(state, 'first', false, 89), 'walk-first');
    assert.equal(recordCheckout(state, 'first', true, 90), 'checkout-first');
    assert.equal(recordCheckout(state, 'other', true, 90), undefined);
    assert.equal(recordCheckout(state, 'first', true, 91), undefined);
    assert.equal(recordMerge(state, 'other', false, 91), 'walk-another-2');
    assert.equal(
      recordCheckout(state, 'other', false, 90 + age),
      age <= 7 ? 'checkout-another-' + age : undefined,
    );
    assert.equal(recordCheckout(state, 'third', true, 92 + age), undefined);
    assert.deepEqual(state, { merge: 'done', checkout: 'done' });
  }
  const state = {};
  recordCheckout(state, 'first', true, 90);
  recordVisit(state, false, 98);
  assert.deepEqual(state, { checkout: 'done' });
  for (const visibility of [true, undefined]) {
    const secret = {
      private: visibility,
      get full() {
        return assert.fail('read a private name');
      },
    };
    assert.equal(pullVisit(secret, false, true, assert.fail), undefined);
  }
});

test('opening the app alone expires an old comparison and keeps the next-day counter independent', () => {
  const state = {};
  assert.equal(recordMerge(state, 'digest', true, 2), 'play-first');
  assert.equal(recordVisit(state, true, 8), 'visit-first');
  assert.equal(recordVisit(state, false, 9), 'visit-next-day');
  assert.equal(state.merge.first, 'digest');
  assert.equal(recordVisit(state, false, 10), undefined);
  assert.deepEqual(state, { merge: 'done' });
});
