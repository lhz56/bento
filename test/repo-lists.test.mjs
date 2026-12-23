// GitHub's hourly limit used up and jsDelivr refusing a big project: its file list saved with the site is read
// instead (scripts/repo-lists.mjs), and the files still come from GitHub (played here).
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
let lists = new Map();
const asked = [];
const reply = (status, body, headers = {}) => ({
  ok: status === 200,
  status,
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => String(body),
});
globalThis.fetch = async (url) => {
  const u = String(url);
  asked.push(u);
  // GitHub's API: the hour's limit is used up, lifting in 20 minutes
  if (u.includes('api.github.com'))
    return reply(403, {}, { 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 1200) });
  // jsDelivr: over its 50 MB limit
  if (u.includes('data.jsdelivr.com')) return reply(403, {});
  if (u.startsWith('./lists/')) {
    const list = lists.get(u.slice('./lists/'.length));
    return list ? reply(200, list) : reply(404, {});
  }
  if (u.includes('raw.githubusercontent.com'))
    return u.endsWith('/index.js')
      ? reply(200, "const lib = require('./lib/app');\nmodule.exports = lib;\n")
      : u.endsWith('/lib/app.js')
        ? reply(200, 'module.exports = function app() { return 1; };\n')
        : u.endsWith('/package.json')
          ? reply(200, '{"name":"big"}')
          : reply(404, '');
  return reply(404, {});
};
const { fetchRepo, analyze } = await import('../src/web/repo.js');

test('a big project the site links to opens from its saved file list, any capitals', async () => {
  lists = new Map([
    [
      'big__project.json',
      {
        full: 'big/project',
        files: [
          ['package.json', 20],
          ['index.js', 60],
          ['lib/app.js', 50],
        ],
      },
    ],
  ]);
  const src = await fetchRepo('Big/Project');
  assert.equal(src.fromList, true);
  assert.ok(asked.includes('./lists/big__project.json'));
  const facts = await analyze(src.root, 'project');
  assert.ok(facts.files.some((f) => f.p === 'lib/app.js'));
});

test('a list GitHub cut short is filled in with the project’s main folders', async () => {
  const { fillTree } = await import('../src/atlas/bigTree.js');
  const asked = [];
  const blob = (path) => ({ path, type: 'blob', size: 5 });
  const top = ['agents', 'base', 'chrome', 'content', 'docs', 'zlib'].map((path) => ({
    path,
    type: 'tree',
    sha: `sha-${path}`,
  }));
  const sizes = await fillTree(
    [blob('agents/a.py'), blob('base/half.cc')],
    async (sha, deep) => {
      asked.push(sha);
      return { tree: deep ? [blob('main.cc')] : [...top, blob('README.md')] };
    },
    3,
  );
  // (agents came whole; base was where the list stopped, so it's asked for again)
  assert.deepEqual(asked, ['HEAD', 'sha-base', 'sha-chrome', 'sha-content']);
  assert.deepEqual([...sizes.keys()].sort(), [
    'README.md',
    'agents/a.py',
    'base/half.cc',
    'base/main.cc',
    'chrome/main.cc',
    'content/main.cc',
  ]);
  // (zlib is still missing: the project's own code, so what it is can't be told)
  assert.deepEqual([sizes.cut, sizes.part], [true, true]);
  // with every folder that matters in, it's a whole project again, and only its count is "at least"
  const enough = await fillTree(
    [blob('agents/a.py'), blob('base/half.cc')],
    async (sha, deep) => ({
      tree: deep ? [blob('main.cc')] : top,
      truncated: sha === 'sha-docs',
    }),
    12,
  );
  assert.deepEqual([enough.cut, enough.part], [true, false]);
  // GitHub not answering the second time: what came is still there
  assert.equal((await fillTree([blob('a/b.js')], async () => null)).size, 1);
});

test('links that aren’t a GitHub project say so, or show whose projects they are', async () => {
  const { otherHost, parseOwner } = await import('../src/atlas/githubLinks.js');
  assert.match(otherHost('https://gitlab.com/gitlab-org/gitlab'), /GitLab/);
  assert.match(otherHost('codeberg.org/forgejo/forgejo'), /Codeberg/);
  for (const s of ['https://github.com/a/b', 'https://stripe.com', 'gitlab.com', 'how git works'])
    assert.equal(otherHost(s), null, s);
  assert.equal(parseOwner('https://github.com/lhz56'), 'lhz56');
  assert.equal(parseOwner('github.com/orgs/vercel/repositories'), 'vercel');
  assert.equal(parseOwner('https://github.com/lhz56?tab=repositories'), 'lhz56');
  for (const s of ['https://github.com/a/b', 'github.com/trending', 'lhz56', 'github.com'])
    assert.equal(parseOwner(s), null, s);
});

test('one with no saved list still says when GitHub will let it try again', async () => {
  lists = new Map();
  await assert.rejects(
    fetchRepo('someone/else'),
    (e) => e.why === 'rate' && e.retryAt > Date.now(),
  );
});
