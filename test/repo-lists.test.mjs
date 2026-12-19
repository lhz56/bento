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

test('one with no saved list still says when GitHub will let it try again', async () => {
  lists = new Map();
  await assert.rejects(
    fetchRepo('someone/else'),
    (e) => e.why === 'rate' && e.retryAt > Date.now(),
  );
});
