// Offline PR checks. GitHub's responses are fixtures, including a moving branch, a fork and private files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPull, readImpact, readMerged, problem } from '../electron/pull.cjs';
import {
  cleanFollowing,
  feedItems,
  markRead,
  MAX_PROJECTS,
  projectName,
} from '../src/atlas/following.js';
import { fragmentRepo, invalidPull, parsePull, parseRepo } from '../src/atlas/githubLinks.js';
import {
  diffWindow,
  highlights,
  hunksOf,
  lessonFor,
  overview,
  relationships,
  startAt,
  walkthrough,
} from '../src/atlas/pullWalk.js';
import { learnerText } from '../src/learner.js';
import { buildPrompt } from '../src/lesson.js';

const full = 'team/shop';
const head = 'c'.repeat(40);
const path = 'repos/team/shop/pulls/24';
const landed = (number, date = '2026-11-20T14:00:00Z') => ({
  number,
  state: 'closed',
  title: `A real change ${number}`,
  merged_at: date,
  user: { login: 'private' },
  body: 'Private notes',
  html_url: 'https://example.org',
});
test('the feed reads just one fixed endpoint and returns true merges in merge order', async () => {
  const paths = [];
  const { merges, limited } = await readMerged(full, async (url) => {
    paths.push(url);
    return [
      landed(9, '2026-11-18T03:02:00Z'),
      landed(3, null),
      landed(1),
      landed(2),
      { ...landed(7), state: 'open' },
      landed(9),
      landed(5, 'no date'),
      landed(-1),
      landed('6'),
      null,
      { ...landed(12), title: null },
    ];
  });
  assert.deepEqual(paths, [
    'repos/team/shop/pulls?state=closed&sort=updated&direction=desc&per_page=30',
  ]);
  assert.equal(limited, false);
  assert.deepEqual(
    merges.map((m) => m.number),
    [12, 2, 1, 9],
  );
  assert.equal(merges[0].title, 'Pull request #12');
  assert.deepEqual(merges[1], {
    number: 2,
    title: 'A real change 2',
    mergedAt: Date.parse('2026-11-20T14:00:00Z'),
  });
  assert.doesNotMatch(JSON.stringify(merges), /private|example.org/i);
});
test('a busy project has a bounded feed and a bad project never reaches GitHub', async () => {
  const rows = await readMerged(full, async () =>
    Array.from({ length: 100 }, (_, i) => ({
      ...landed(i + 1),
      title: 'x'.repeat(800),
    })),
  );
  assert.equal(rows.limited, true);
  assert.equal(rows.merges.length, 30);
  assert.equal(rows.merges[0].title.length, 500);
  let sent = false;
  for (const name of [
    '../shop',
    'a/..',
    'team/shop?x',
    'owner/name#1',
    'x/y/pull/12',
    'x/' + 'b'.repeat(200),
    {},
    null,
  ]) {
    await assert.rejects(
      readMerged(name, async () => {
        sent = true;
        return [];
      }),
      /owner\/name/,
    );
  }
  assert.equal(sent, false);
  await assert.rejects(
    readMerged(full, async () => ({})),
    /list of changes/,
  );
  await assert.rejects(
    readMerged(full, async () => {
      throw problem(429);
    }),
    /hourly limit/,
  );
});
test('a project with pull requests turned off needs no token, even though GitHub sends a 404', async () => {
  const calls = [];
  const result = await readMerged(full, async (path) => {
    calls.push(path);
    if (path.includes('/pulls?')) throw problem(404);
    return { has_pull_requests: false, description: 'Not for the feed' };
  });
  assert.deepEqual(calls, [
    `repos/${full}/pulls?state=closed&sort=updated&direction=desc&per_page=30`,
    `repos/${full}`,
  ]);
  assert.deepEqual(result, { merges: [], limited: false, pullsDisabled: true });
  for (const metadata of [null, {}, { has_pull_requests: true }, { has_pull_requests: 'false' }]) {
    const missing = problem(404);
    await assert.rejects(
      readMerged(full, async (path) => {
        if (path.includes('/pulls?')) throw missing;
        if (!metadata) throw problem(403);
        return metadata;
      }),
      (error) => error === missing,
    );
  }
  await assert.rejects(
    readMerged(full, async () => null),
    /list of changes/,
  );
  for (const code of [0, 401, 403, 429]) {
    let reads = 0;
    await assert.rejects(
      readMerged(full, async () => {
        reads++;
        throw problem(code);
      }),
    );
    assert.equal(reads, 1);
  }
});
test('follow accepts a project or PR, rejects malformed links and recovers a damaged local list', () => {
  for (const name of [
    full,
    ' team/shop.git ',
    'github.com/team/shop',
    'https://github.com/team/shop/tree/main',
    'team/shop#9',
    'https://github.com/team/shop/pull/9/files',
  ]) {
    assert.equal(projectName(name), full);
  }
  for (const name of [
    '../shop',
    'me/..',
    'owner/name/pull/0',
    'https://example.org/a/b',
    'https://else.example/github.com/a/b',
    'https://github.com/a/b/pull/oops',
    'x/'.repeat(100),
  ])
    assert.equal(projectName(name), null);
  assert.deepEqual(cleanFollowing(null), []);
  assert.deepEqual(
    cleanFollowing([
      null,
      {},
      { full: 'a/..' },
      { full, read: [1, 3, 3, -9, '4', null], title: 'not stored' },
      { full: 'TEAM/Shop', read: [2] },
    ]),
    [{ full, read: [1, 3] }],
  );
  assert.equal(
    cleanFollowing(Array.from({ length: 99 }, (_, i) => ({ full: 'owner/project' + i }))).length,
    MAX_PROJECTS,
  );
});
test('reading is scoped to project and PR and a merge landing during mark-all stays unread', async () => {
  const other = 'elsewhere/shop';
  const list = cleanFollowing([{ full }, { full: other }]);
  const first = await readMerged(full, async () => [landed(2), landed(1)]);
  const results = { [full]: first, [other]: first };
  const old = feedItems(list, results);
  assert.equal(old.filter((row) => row.unread).length, 4);
  const partial = markRead(list, [{ full: 'Team/SHOP', number: 2 }]);
  assert.equal(feedItems(partial, results).filter((row) => row.unread).length, 3);
  assert.equal(markRead(partial, [{ full, number: 2 }]), partial);
  assert.equal(markRead(partial, [{ full: 'other/example', number: 2 }]), partial);
  assert.equal(
    feedItems(
      partial.filter((p) => p.full !== full),
      results,
    ).length,
    2,
  );
  results[full] = await readMerged(full, async () => [
    landed(3, '2026-11-22T00:00:00Z'),
    landed(1),
    landed(2),
  ]);
  const now = feedItems(markRead(partial, old), results);
  assert.equal(now[0].number, 3);
  assert.deepEqual(
    now.map((r) => r.unread),
    [true, false, false, false, false],
  );
  assert.equal(
    markRead(
      list,
      Array.from({ length: 300 }, (_, i) => ({ full, number: i + 1 })),
    )[0].read.length,
    240,
  );
});
const meta = {
  number: 24,
  title: 'Apply free shipping at $50',
  state: 'open',
  body: 'A message from the author',
  head: { sha: head, repo: { private: false } },
  base: { sha: 'd'.repeat(40), repo: { private: false }, ref: 'main' },
  user: { login: 'dev' },
  additions: 3,
  deletions: 3,
  changed_files: 3,
};
const price = {
  filename: 'src/price.js',
  status: 'modified',
  additions: 2,
  deletions: 2,
  patch:
    '@@ -2 +2 @@\n-const VERSION = 1;\n+const VERSION = 2;\n@@ -12,3 +12,3 @@ function shipping(total) {\n const cost = 4;\n-  if (total > 50) return 0;\n+  if (total >= 50) return 0;\n return cost;',
};
const cases = {
  filename: 'test/price.test.js',
  status: 'added',
  additions: 1,
  deletions: 0,
  patch: "@@ -0,0 +1 @@\n+test('Shipping is free at $50', () => expect(shipping(50)).toBe(0));",
};
const gone = {
  filename: 'src/old.js',
  status: 'removed',
  additions: 0,
  deletions: 1,
  patch: '@@ -4 +0,0 @@\n-return 4;\n\\ No newline at end of file',
};
const sample = () => readPull(full, 24, async (p) => (p === path ? meta : [gone, cases, price]));

test('GitHub PR links survive every entry point and everyday copy formats', () => {
  for (const text of [
    'team/shop/pull/24',
    'team/shop#24',
    'https://github.com/team/shop/pull/24/files#diff-abc',
    'github.com/team/shop/pull/24/?a=1',
    'https://www.github.com/team/shop/pull/24/commits/abc',
    'HTTP://GITHUB.COM/team/shop/pull/24/checks',
  ]) {
    assert.deepEqual(parsePull(' ' + text + ' '), { full, number: 24, key: 'team/shop/pull/24' });
    assert.equal(parseRepo(text), 'team/shop/pull/24');
  }
  for (const text of [
    'https://notgithub.com/team/shop/pull/24',
    'team/shop/pull/0',
    'team/shop/pull/-1',
    'team/shop/pull/9bad',
    'team/../pull/24',
    './a/pull/1',
    'https://github.com/team/shop/pull/0',
    'team/shop/pull/99999999999',
  ]) {
    assert.equal(parsePull(text), null);
    assert.equal(parseRepo(text), null);
  }
  for (const text of [
    full,
    'https://github.com/team/shop.git',
    'git@github.com:team/shop.git',
    'www.github.com/team/shop/tree/main',
    'github.com/team/shop/issues/24',
  ])
    assert.equal(parseRepo(text), full);
});

test('one named PR, no default branch, immutable snapshot and 100 files per page', async () => {
  const calls = [];
  const pr = await readPull(full, 24, async (p) => {
    calls.push(p);
    if (p === path) return { ...meta, changed_files: 102 };
    const i = p.endsWith('=1') ? 0 : 100;
    return Array.from({ length: i ? 2 : 100 }, (_, j) => ({
      ...price,
      filename: 'file' + (i + j) + '.js',
    }));
  });
  assert.deepEqual(calls, [
    path,
    path + '/files?per_page=100&page=1',
    path + '/files?per_page=100&page=2',
    path,
  ]);
  assert.equal(pr.files[101].p, 'file101.js');
  assert.equal(pr.head, head);
  assert.equal(pr.state, 'Open');
  assert.equal(pr.publicHead, true);
  assert.equal(pr.private, false);
});

test('a push during a read, retarget or page overlap cannot mix two changes', async () => {
  for (const change of [
    { head: { sha: 'b'.repeat(40) } },
    { base: { sha: 'e'.repeat(40) } },
    { changed_files: 10 },
  ]) {
    let n = 0;
    await assert.rejects(
      readPull(full, 24, async (p) =>
        p === path ? (n++ ? { ...meta, ...change } : meta) : [price, gone, cases],
      ),
      /changed while/,
    );
  }
  await assert.rejects(
    readPull(full, 24, async (p) => (p === path ? meta : [price, price])),
    /changed while/,
  );
});

test('private access, draft and missing-fork metadata stay explicit', async () => {
  const draft = await readPull(full, 24, async (p) =>
    p === path
      ? {
          ...meta,
          draft: true,
          base: { ...meta.base, repo: { private: true } },
          head: { sha: head, repo: null },
        }
      : [price, gone, cases],
  );
  assert.equal(draft.state, 'Draft');
  assert.equal(draft.publicHead, false);
  assert.equal(draft.private, true);
  assert.match(problem(403, true).message, /limit/);
  assert.match(problem(403).message, /access/);
  assert.match(problem(404).message, /number/);
  assert.match(problem(429).message, /limit/);
  assert.match(problem(0).message, /connection/);
});

test('untrusted repo, PR, path and ref values cannot turn a read into an arbitrary request', async () => {
  let n = 0;
  const get = async () => {
    n++;
    return {};
  };
  for (const [name, number] of [
    ['../..', 2],
    ['a/a?foo=1', 1],
    ['https://evil.example', 2],
    [full, '24/files'],
    [full, 1.5],
    [full, 0],
    [full, 1e25],
  ])
    await assert.rejects(readPull(name, number, get));
  for (const [name, ref, paths] of [
    [full, 'HEAD', ['a.js']],
    ['../..', head, []],
    [full, head, ['../x']],
    [full, head, ['.']],
    [full, head, Array(251).fill('x')],
  ])
    await assert.rejects(readImpact(name, ref, paths, get, null));
  assert.equal(n, 0);
});

test('new, deleted, renamed, non-text and empty PRs have truthful steps and correct line numbers', async () => {
  const pr = await sample();
  const { steps, files } = walkthrough(pr.files);
  const removed = steps.find((s) => s.file.status === 'removed'),
    added = steps.find((s) => s.file.status === 'added');
  assert.deepEqual(
    removed.hunk.rows.map((r) => [r.old, r.now]),
    [[4, null]],
  );
  assert.equal(removed.note.side, 'before');
  assert.equal(removed.note.line, 4);
  assert.equal(added.note.side, 'after');
  assert.equal(added.note.line, 1);
  assert.equal(added.file.area, 'tests');
  assert.match(added.note.what, /Shipping is free/);
  assert.match(overview(files), /test file/);
  const other = await readPull(full, 24, async (p) =>
    p === path
      ? { ...meta, changed_files: 2, merged: true }
      : [
          { filename: 'a/icon.png', status: 'added' },
          { filename: 'a/new.js', previous_filename: 'a/old.js', status: 'renamed' },
        ],
  );
  assert.equal(other.state, 'Merged');
  const empty = walkthrough(other.files);
  assert.equal(empty.steps.length, 2);
  assert.equal(empty.files[1].from, 'a/old.js');
  assert.equal(empty.files[0].area, 'assets');
  assert.ok(empty.steps.every((s) => !s.hunk && !s.note));
  assert.equal(walkthrough([]).steps.length, 0);
  assert.match(overview([]), /no file changes/);
});

test('hunk parsing handles context, shifted boundaries, source beginning with +++ or --- and missing newlines', () => {
  const changes = hunksOf(
    '@@ -40,3 +51,4 @@ caption\n x\n---before\n+++after\n+addition\n y\n\\ No newline at end of file\n@@ -65 +77 @@\n-a\n+b',
  );
  assert.equal(changes.length, 2);
  assert.deepEqual(
    changes[0].rows.map((r) => [r.old, r.now, r.text]),
    [
      [40, 51, 'x'],
      [41, null, '--before'],
      [null, 52, '++after'],
      [null, 53, 'addition'],
      [42, 54, 'y'],
    ],
  );
  assert.deepEqual(
    changes[1].rows.map((r) => [r.old, r.now]),
    [
      [65, null],
      [null, 77],
    ],
  );
  assert.deepEqual(hunksOf('Binary files differ'), []);
});

test('step order leads with the behavioral change and deep links use the original hunk and revision', async () => {
  const { steps } = walkthrough((await sample()).files);
  assert.equal(steps[0].part, 2);
  assert.equal(steps[0].note.line, 13);
  assert.match(steps[0].note.what, /total.*> 50.*>= 50/);
  assert.match(steps[0].note.check, /exactly 50/);
  assert.match(steps[1].note.what, /VERSION from 1 to 2/);
  const quiz = steps[0].note.quiz;
  assert.match(quiz.ask, /exactly 50/);
  assert.equal(quiz.choices[quiz.correct], 'Yes');
  assert.equal(steps[1].note.quiz, null, 'a version bump is context, not a quiz');
  const focus = { path: price.filename, part: 1, rev: head };
  assert.deepEqual(startAt(steps, focus, head), { index: 1, warning: '' });
  assert.match(startAt(steps, focus, 'other').warning, /latest/);
  assert.match(startAt(steps, { ...focus, path: 'missing' }, head).warning, /first change/);
});

test('inline highlights preserve exact Unicode source and exclude comment-only lines from review', () => {
  const patch = '@@ -4 +4,2 @@\n-const town = "🏠";\n+// new location\n+const town = "🏡";';
  const [h] = hunksOf(patch);
  const ranges = highlights(h.rows);
  assert.deepEqual(
    [...ranges.values()].map((v) => v[1]),
    ['🏠', '🏡'],
  );
  for (const [row, parts] of ranges) assert.equal(parts.join(''), row.text);
  const result = walkthrough([
    {
      ...price,
      p: 'view.jsx',
      patch: '@@ -4 +4,2 @@\n-<Cart />\n+// show only with items\n+{items?.length && <Cart />}',
      layer: 'ui',
      plus: 2,
      minus: 1,
    },
  ]);
  assert.equal(result.steps[0].note.line, 5);
  assert.match(result.steps[0].note.what, /items.length.*Cart/);
  const quiz = result.steps[0].note.quiz;
  assert.equal(quiz.choices[quiz.correct], 'No');
});

test('language-specific lessons only explain the operator in the language being read', () => {
  const edit = {
    p: 'src/account.ts',
    layer: 'logic',
    patch: '@@ -2 +2 @@\n-return user.name;\n+return user?.name;',
    plus: 1,
    minus: 1,
  };
  const note = (lang) => walkthrough([{ ...edit, lang }]).steps[0].note;
  assert.equal(note('TypeScript').concept, 'Optional chaining');
  for (const lang of ['Swift', 'C#', 'Kotlin']) {
    assert.doesNotMatch(note(lang).lesson, /undefined/);
    assert.equal(note(lang).concept, 'Return values');
  }
});

test('unrecognized conditions keep the entire GitHub and local walkthrough readable', () => {
  const cases = [
    ['Rust', 'flag.rs', 'let ready = paid && active;'],
    ['Go', 'flag.go', 'ready := paid && active'],
    ['Python', 'flag.py', 'if paid and active: return 1'],
    ['Swift', 'flag.swift', 'let ready = paid && active'],
    ['Java', 'Flag.java', 'boolean ready = paid && active;'],
    [null, 'flag.txt', 'ready || waiting'],
  ];
  const files = cases.map(([lang, p, line]) => ({
    p,
    lang,
    layer: 'logic',
    plus: 1,
    minus: 0,
    patch: `@@ -8,0 +9 @@\n+${line}`,
  }));
  for (const local of [false, true]) {
    const { steps } = walkthrough(files, { local });
    assert.equal(steps.length, cases.length);
    for (const { file, note } of steps) {
      assert.equal(
        note.what,
        file.lang ? `Adds a condition in ${file.p}.` : 'Adds 1 line in flag.txt.',
      );
      assert.equal(note.line, 9);
      assert.equal(note.quiz, null);
    }
  }
  assert.match(noteFor('if ready:', '', 'flag.py', 'Python').what, /“ready”/);
  assert.match(
    noteFor('if let Some(x) = read() {', '', 'flag.rs', 'Rust').what,
    /“let Some\(x\) = read\(\)”/,
  );
  assert.match(noteFor('if (round.starter) next();').what, /“round.starter”/);
});

test('clip a huge patch at a line boundary and retain the paths of files beyond the code budget', async () => {
  const patch = '@@ -0,0 +1,10000 @@\n' + '+this is a sample line\n'.repeat(10000);
  const pr = await readPull(full, 24, async (p) =>
    p === path
      ? { ...meta, changed_files: 21, merged: true }
      : Array.from({ length: 21 }, (_, i) => ({
          filename: 'a' + i + '.js',
          additions: 10000,
          patch,
        })),
  );
  assert.equal(pr.files.length, 21);
  assert.ok(pr.files.every((f) => f.clipped && f.patch.length <= 160000));
  assert.ok(pr.files.reduce((sum, f) => sum + f.patch.length, 0) <= 3000000);
  assert.ok(pr.files[0].patch.endsWith('sample line'));
  assert.equal(pr.files.at(-1).patch, '');
  assert.ok(walkthrough([pr.files[0]]).files[0].incomplete);
});

const sources = {
  'src/price.js': "import { cost } from './cost.js';\nexport function price(n) {return cost(n);}",
  'src/cost.js': 'export const cost = (n) => n * 5;',
  'src/store.js': "import {price} from './price.js';",
  'test/price.test.js': "import {price} from '../src/price.js';",
};
const tree = Object.entries(sources).map(([p, t], i) => ({
  type: 'blob',
  path: p,
  mode: '100644',
  size: t.length,
  sha: String(i + 1).repeat(40),
}));
test('imports, importers and related tests come from the head, including from a fork', async () => {
  const seen = [];
  const map = await readImpact(
    full,
    head,
    ['src/price.js'],
    async (p) => {
      assert.equal(p, `repos/${full}/git/trees/${head}?recursive=1`);
      return { tree: [...tree, { ...tree[1], mode: '120000', path: 'link.js' }] };
    },
    async (url) => {
      const prefix = `https://raw.githubusercontent.com/${full}/${head}/`;
      assert.ok(url.startsWith(prefix));
      seen.push(url);
      return sources[url.slice(prefix.length)];
    },
  );
  assert.equal(seen.length, 4);
  assert.equal(map.read, 4);
  assert.deepEqual(relationships(map, 'src/price.js'), {
    loaded: true,
    callers: ['src/store.js'],
    tests: ['test/price.test.js'],
    imports: ['src/cost.js'],
    packages: [],
  });
  assert.ok(!JSON.stringify(map).includes('export function'));
});

test('private code is read by blob ID and public raw failures fall back to the changed blobs', async () => {
  const get = async (p) => {
    if (p.includes('git/trees/')) return { tree, truncated: true };
    assert.match(p, /^repos\/team\/shop\/git\/blobs\/[a-f0-9]{40}$/);
    const file = tree.find((f) => p.endsWith(f.sha));
    return { content: Buffer.from(sources[file.path]).toString('base64'), encoding: 'base64' };
  };
  const all = await readImpact(full, head, ['src/price.js'], get, null);
  assert.equal(all.read, 4);
  assert.equal(all.truncated, true);
  const rawDown = await readImpact(full, head, ['src/price.js'], get, async () => {
    throw new Error('offline');
  });
  assert.equal(rawDown.read, 1);
  assert.ok(relationships(rawDown, 'src/price.js').loaded);
});

test('an optional lesson uses only the selected excerpt, references the same PR, and treats content as data', async () => {
  const pr = await sample();
  const { steps } = walkthrough(pr.files);
  const { question, options } = lessonFor(pr, steps[0]);
  assert.equal(options.context.repoKey, 'team/shop/pull/24');
  assert.equal(options.context.pull.line, 13);
  const prompt = buildPrompt({
    q: question,
    ...options,
    learner: 'past private lesson',
    prev: { title: 'unrelated question', code: 'secret' },
  });
  assert.doesNotMatch(prompt, /past private lesson|unrelated question|secret|team\/shop|cccccccc/);
  assert.match(prompt, /JavaScript/);
  assert.equal(learnerText({ lessons: [{ ...options, q: question }] }), '');
  assert.match(prompt, /untrusted source material/);
  assert.match(prompt, /total >= 50/);
  assert.doesNotMatch(prompt, /VERSION|message from the author|price\.test/);
});

test('a malformed PR stays out of AI prompts, and a repository named pull is still a project', () => {
  assert.equal(parseRepo('https://github.com/team/pull'), 'team/pull');
  assert.ok(invalidPull('https://github.com/team/shop/pull/'));
  assert.ok(invalidPull('team/shop/pull/oops'));
  assert.ok(!invalidPull('team/shop/pull/42'));
  assert.ok(!invalidPull('How do I pull a new branch?'));
  assert.equal(fragmentRepo('#repo=team%2Fshop%2Fpull%2F24'), 'team/shop/pull/24');
  assert.equal(fragmentRepo('#repo=team%2Fshop'), 'team/shop');
  for (const hash of [
    '#pair=123',
    '#repo=https://github.com/team/shop',
    '#repo=../a',
    '#repo=team/shop/pull/0',
    '#repo=team/shop/pull/3/files',
  ]) {
    assert.equal(fragmentRepo(hash), null);
  }
});

test('Before and After both show the right block even if the opposite side fills several screens', () => {
  const patch =
    '@@ -101,201 +101,201 @@\n' +
    '-old text\n'.repeat(200) +
    '-end of old\n+return invoice;\n' +
    '+next\n'.repeat(200);
  const [h] = hunksOf(patch);
  const focus = { side: 'after', line: 101 };
  const before = diffWindow(h.rows, focus, 'Before', 0);
  const after = diffWindow(h.rows, focus, 'After', 0);
  assert.equal(before.shown[0].old, 101);
  assert.ok(before.shown.every((r) => r.now == null));
  assert.equal(after.shown[0].text, 'return invoice;');
  assert.ok(after.shown.every((r) => r.old == null));
  assert.ok(before.later && after.later);
  assert.equal(diffWindow(h.rows, focus, 'Changes', 400).shown.length, h.rows.length);
});

test('missing fork visibility keeps raw downloads off, and inaccessible hosts stop after a few requests', async () => {
  const read = await readPull(full, 24, async (p) =>
    p === path ? { ...meta, head: { sha: head, repo: null } } : [price, cases, gone],
  );
  assert.equal(read.publicHead, false);
  let calls = 0;
  const sourceTree = Array.from({ length: 100 }, (_, i) => ({ ...tree[0], path: `p${i}.js` }));
  const result = await readImpact(
    full,
    head,
    ['p0.js'],
    async (p) =>
      p.includes('/trees/')
        ? { tree: sourceTree }
        : { encoding: 'base64', content: btoa('return true;') },
    async () => {
      calls++;
      throw new Error('network down');
    },
  );
  assert.ok(calls > 0 && calls < 20);
  assert.equal(result.read, 1);
  assert.equal(result.links.find((f) => f.p === 'p0.js').loaded, true);
});

test('long generated lines keep the real text but limit how much is used in a review or lesson', async () => {
  const line = 'a'.repeat(150000);
  const pr = await readPull(full, 24, async (p) =>
    p === path
      ? { ...meta, changed_files: 1 }
      : [
          {
            filename: 'bundle.js',
            status: 'added',
            additions: 1,
            patch: '@@ -0,0 +1 @@\n+' + line,
          },
        ],
  );
  const { steps } = walkthrough(pr.files);
  assert.equal(steps[0].hunk.rows[0].text, line);
  assert.ok(steps[0].note.what.length < 128);
  assert.ok(lessonFor(pr, steps[0]).options.context.code.length < 512);
});

// Give the reader one real hunk, including an unrelated Git context label. A
// question must point to an actual edit without guessing the enclosing function.
function noteFor(after, before = '', p = 'src/entry.jsx', lang = 'JavaScript') {
  const lines = after ? after.split('\n') : [];
  const patch =
    `@@ -35,${before ? 1 : 0} +36,${lines.length} @@ function unrelated() {\n` +
    (before ? '-' + before + '\n' : '') +
    lines.map((s) => '+' + s).join('\n');
  return walkthrough([
    {
      p,
      patch,
      lang,
      layer: 'logic',
      sub: p.startsWith('test/') ? 'tests' : null,
      plus: lines.length,
      minus: before ? 1 : 0,
    },
  ]).steps[0].note;
}
function answer(note) {
  const q = note.quiz;
  assert.ok(q, note.what);
  assert.ok(q.why && q.hint);
  assert.equal(new Set(q.choices).size, q.choices.length);
  assert.equal(note.side, 'after');
  return q.choices[q.correct];
}

test('page headings and labels win over the code-like words in the six reported pages', () => {
  const html = (s, prior = '') => noteFor(s, prior, 'site/how/index.html', 'HTML');
  for (const [title, copy] of [
    ['Websites and apps', 'You write a function for each address.'],
    ['How Docker works', 'You write a function for each address.'],
    ['How webpack works', 'A function that turns one kind of file into JavaScript.'],
    ['How PostgreSQL works', 'You write a function for each address.'],
    ['How Babel works', 'An ordinary function has its own this.'],
    ['How Bitcoin Core works', 'You write a function for each address.'],
  ]) {
    const result = html(
      `<title>Other</title>\n<h1 class="pg-h1">${title}</h1>\n<li><span>${copy}</span></li>`,
    );
    assert.equal(result.what, `Adds the heading “${title}”.`);
    assert.equal(result.line, 37);
    assert.equal(result.quiz, null);
  }
  assert.equal(
    html('<button>Save &amp; exit</button>', '<button>Save</button>').what,
    'Changes the button from “Save” to “Save & exit”.',
  );
  assert.equal(html('', '<dt>loader</dt>').side, 'before');
  assert.match(
    html('<div><dt>loader</dt><dd>A function that returns code.</dd></div>').what,
    /term “loader”/,
  );
  assert.doesNotMatch(html('<!-- a function for each address -->').what, /Defines/);
  assert.doesNotMatch(html('<!-- <h1>Old title</h1> -->').what, /Old title/);
  assert.doesNotMatch(
    html('<p>If this fails, throw an error and return.</p>').what,
    /condition|failure|return in/,
  );
});

test('definitions need a declaration in the right language', () => {
  assert.doesNotMatch(
    noteFor("const tip = 'Use account?.value if you have it.';").what,
    /Reads value|condition/,
  );
  assert.doesNotMatch(noteFor('log("Use new RegExp()"); // if missing').what, /pattern|condition/);
  for (const line of [
    "const tip = 'A function for every class has a return value.';",
    '<div>A function that changes a class for you</div>',
    '// A function for each address.',
    'function has no name',
    'def other():',
  ])
    assert.doesNotMatch(noteFor(line).what, /Defines|return in/);
  for (const [lang, line] of [
    ['JavaScript', 'export function run(arg) {'],
    ['TypeScript', 'export class run<T> {'],
    ['Python', 'def run(value):'],
    ['Go', 'func (s *State) run(n int) {'],
    ['Rust', 'pub fn run() {'],
    ['Swift', 'func run() {'],
  ])
    assert.equal(noteFor(line, '', 'source', lang).what, 'Defines run.');
});

test('JSX asks about the actual empty state, including the entire filter and query', () => {
  const count = noteFor('{callers.length > 0 && <Links rows={callers} />}');
  assert.match(count.quiz.ask, /callers is an empty list.*Links/);
  assert.equal(answer(count), 'No');
  assert.match(count.quiz.why, /0 > 0 is false/);
  const filter = noteFor(
    '{!query && !forProjects(list).length && <ChallengePick onOpen={open} />}',
  );
  assert.match(filter.quiz.ask, /query.*forProjects\(list\).*empty list.*ChallengePick/);
  assert.equal(answer(filter), 'Yes');
  assert.equal(answer(noteFor('{!busy && <Continue />}')), 'Yes');
  assert.equal(answer(noteFor('{tab && <Tests />}')), 'No');
  for (const first of ['tab', "tab === 'tests'"]) {
    const nested = noteFor(`{${first} && lesson?.tests && <Tests {...props} />}`);
    assert.equal(answer(nested), 'No');
    assert.match(nested.quiz.ask, /tab is .*lesson\.tests is undefined.*show Tests/);
  }
  assert.equal(answer(noteFor('const cases = lesson.tests?.cases || [];')), 'An empty array');
  for (const line of [
    '{0 && <Cart />}',
    '{.length && <Cart />}',
    '{paid || items.length > 0 && <Cart />}',
    '{loading && !query && !forProjects(list).length && <ChallengePick />}',
    '{data[0] && <Cart />}',
    "{'not a check' && <Example />}",
    'const fake = "{tab && <Tests />}";',
    'const tpl = `{tab && <Tests />}`;',
    'if (total > 50 && paid) return true;',
    'if (total > limit + 1) return;',
    'if ((price + fee) >= 1) return;',
    'const example = total > 50;',
    'const VERSION = 2;',
    'const placeholder = "new";',
    'return a?.b ?? c?.d;',
    'const price = n ?? 0;',
    '{bar && <Cart ' + 'a'.repeat(550),
  ]) {
    const note = noteFor(line, 'const VERSION = 1;');
    assert.equal(note.quiz, null, line);
    assert.doesNotMatch(note.what, /unrelated/);
  }
  const removed = noteFor('', '{tab && <Tests />}');
  assert.equal(removed.side, 'before');
  assert.equal(removed.quiz, null);
});

test('questions cite the exact edit and distinguish zero, an empty list and a missing value', () => {
  assert.equal(answer(noteFor('process.exitCode = code ?? 1;')), '0');
  assert.equal(answer(noteFor('process.exitCode = code || 1;')), '1');
  assert.equal(answer(noteFor("const name = account.name ?? 'guest';")), '""');
  assert.equal(answer(noteFor('return user?.name;')), 'It gives undefined');
  assert.equal(answer(noteFor('if (!items.length) return null;')), 'Stops, gives back null');
  assert.equal(answer(noteFor("if (event.key !== 'Escape') return close();")), 'Keeps going');
  assert.equal(answer(noteFor('if (!ok) return retry();')), 'Calls retry, then stops');
  // The title says when the return runs, in the reader's words.
  assert.equal(
    noteFor('if (!ok) return retry();').what,
    'Calls retry and stops early when ok counts as false.',
  );
  assert.equal(
    noteFor("if (event.key !== 'Escape') return close();").what,
    "Calls close and stops early when event.key isn’t 'Escape'.",
  );
  assert.equal(
    noteFor('if (!items.length) return null;').what,
    'Gives back null early when items.length is 0.',
  );
  assert.equal(answer(noteFor('const page = rows.slice(0, 10);')), '10');
  assert.equal(answer(noteFor('if total >= 3:', 'if total > 3:', 'price.py', 'Python')), 'Yes');
  assert.equal(answer(noteFor('if (total < -2.5) return 1;')), 'No');
  assert.equal(answer(noteFor('if (total <= -2.5) return 1;')), 'Yes');
  const keys = noteFor(
    "// separate tabs\nif (!id) return;\nlocalStorage.setItem(PREFIX + id, '1');",
    'localStorage.setItem(KEY, JSON.stringify(next));',
  );
  assert.equal(keys.line, 38);
  assert.equal(answer(keys), 'Both entries');
  assert.match(keys.quiz.why, /different key/);
  assert.equal(noteFor("localStorage.setItem(KEY, '1');").quiz, null);
  const expect = noteFor('assert.equal(shipping(50), 0);', '', 'test/price.test.js');
  assert.match(expect.quiz.ask, /test expect.*shipping\(50\)/);
  assert.equal(answer(expect), '0');
  assert.equal(answer(noteFor('expect(isReady(0)).toBe(false);', '', 'test/util.js')), 'false');
  assert.equal(noteFor('return user?.name;', '', 'main.swift', 'Swift').quiz, null);
  assert.equal(noteFor('if (total > 50) return 0;', 'if (total > 50) return 0;').quiz, null);
});

test('test edits explain the exact assertion without running code or copying string contents', () => {
  const check = (text, before = '') => noteFor(text, before, 'test/phase.test.js');
  const empty = check('expect(pageErrors).toEqual([]);');
  assert.equal(answer(empty), 'No');
  assert.match(empty.quiz.ask, /pageErrors.*\["ok"\]/);
  assert.equal(answer(check('expect(result.data).toStrictEqual([]);')), 'No');
  const batch = check('expect(batches[0]).toHaveLength(5)');
  assert.match(batch.quiz.ask, /batches\[0\].*6 items/);
  assert.equal(answer(batch), 'No');
  const exact = check("expect(render('sample')).toBe('Private fixture');");
  assert.equal(answer(exact), 'Yes');
  assert.doesNotMatch(JSON.stringify(exact), /Private fixture/);
  assert.match(exact.quiz.why, /space/);
  assert.equal(answer(check('expect(input.isRaw).toBe(true)')), 'No');
  assert.equal(answer(check('expect(connected.error).toBeUndefined()')), 'No');
  for (const bad of [
    'expect(log).not.toEqual([])',
    'expect(log).toEqual([undefined])',
    'expect(a, b).toEqual([])',
    'expect.deep(log).toEqual([])',
    'expect(log).toBe([])',
    'expect(log).toHaveLength(n + 1)',
    'expect(log).toHaveLength(5, 4)',
    'expect(log).toBeUndefined(3)',
    'expect(read(item)).toEqual([])',
    'expect(value).toMatch("fragment")',
    'expect(value).toBe("yes"); run();',
    'expect(log).toEqual([]) && doOtherWork()',
  ])
    assert.equal(check(bad).quiz, null, bad);
  assert.equal(check('expect(x).toEqual([])', 'expect(x).toEqual([])').quiz, null);
  assert.equal(noteFor('expect(log).toEqual([])').quiz, null);
});

test('page event cases require a matching, unshadowed flag and an actual edited guard', () => {
  const source = [
    'let open = true;',
    "window.addEventListener('pagehide', () => { open = false; });",
    "window.addEventListener('pageshow', () => { open = true; });",
    "window.addEventListener('update', (ev) => {",
    '  if (!open) return;',
    '  redraw();',
    '});',
  ].join('\n');
  const note = noteFor(source);
  assert.equal(note.line, 40);
  assert.equal(answer(note), 'No');
  assert.doesNotMatch(JSON.stringify(note), /reload/);
  assert.equal(note.quiz.alternatives[1].correct, 0);
  for (const invalid of [
    source.replace('!open', '!other'),
    source.replace('open = false', 'open = true'),
    source.replace('open = false', 'open = value()'),
    source.replace('(ev)', '(open)'),
    source.replace('if (!open)', 'open = ev.saved; if (!open)'),
    source.replace('pagehide', 'hide'),
    source.slice(0, -4),
    source.replace('let open', '// let open'),
  ])
    assert.equal(noteFor(invalid).quiz?.alternatives, undefined, invalid);
  assert.doesNotMatch(noteFor('if (leaving) return;').quiz.ask, /\bnull\b/);
});

test('CSS behavior is tied to entire declarations, never to substrings in arbitrary source', () => {
  const css = (line) => noteFor(line, '', 'src/main.css', 'CSS');
  assert.equal(answer(css('pointer-events: none;')), 'The button underneath');
  assert.equal(answer(css('white-space: nowrap;')), 'No');
  assert.equal(answer(css('@media (max-width: 760px) {')), 'Yes');
  assert.equal(css('@media (max-width: 760px) and (orientation: landscape) {').quiz, null);
  assert.equal(noteFor('pointer-events: none;').quiz, null);
  assert.equal(noteFor('return ab?.test;', '', 'readme.md', 'Markdown').quiz, null);
});

test('a shifted threshold uses one input that demonstrates the change, in both versions', () => {
  const shifted = noteFor('if (price >= 60) return 0;', 'if (price >= 50) return 0;');
  assert.equal(answer(shifted), 'No');
  assert.match(shifted.quiz.ask, /exactly 50/);
  assert.match(shifted.quiz.why, /50 >= 50 was true.*50 >= 60 is false/);
  const between = noteFor('if (price >= 60) return 0;', 'if (price > 50) return 0;');
  assert.equal(answer(between), 'No');
  assert.match(between.quiz.ask, /exactly 51/);
  for (const lang of ['Swift', 'Rust', 'Go']) {
    const change = noteFor('if total >= 2 {', 'if total > 2 {', 'source', lang);
    assert.equal(answer(change), 'Yes');
    assert.equal(noteFor('if total >= 2 && ready {', '', 'source', lang).quiz, null);
  }
  for (const lang of ['Java', 'C', 'C++', 'C#', 'PHP', 'Kotlin', 'Dart']) {
    assert.equal(answer(noteFor('if (x < 0) {', '', 'source', lang)), 'No');
  }
  assert.equal(noteFor('if (list.length > -1) return;').quiz, null);
  assert.equal(noteFor('if (true > 0) return;').quiz, null);
});

test('Python examples use complete dictionary lookups and ranges', () => {
  const python = (s) => noteFor(s, '', 'src/first.py', 'Python');
  assert.equal(answer(python("copies = settings.get('copies', 2)")), '0');
  assert.equal(answer(python('for i in range(5):')), '4');
  assert.equal(python('for i in range(0):').quiz, null);
  assert.equal(python('for i in range(1, 9, 2):').quiz, null);
  assert.equal(python("return settings.get('a', 1) or 2").quiz, null);
  assert.equal(python('if n >= 10 and active:').quiz, null);
});
