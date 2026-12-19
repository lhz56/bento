// A project not found under the name pasted: the one it most likely meant, from GitHub's answers (played here).
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const answers = new Map();
globalThis.fetch = async (url) => {
  const body = [...answers].find(([k]) => String(url).includes(k))?.[1];
  return body === undefined
    ? { ok: false, status: 404, json: async () => ({}) }
    : { ok: true, status: 200, json: async () => body };
};
const { nearby } = await import('../src/web/repo.js');
const repo = (full, stars = 10) => ({
  full_name: full,
  name: full.split('/')[1],
  stargazers_count: stars,
});

test('a typo in the name is found among the owner’s own projects', async () => {
  answers.clear();
  answers.set('/users/sindresorhus/repos', [repo('sindresorhus/got'), repo('sindresorhus/ky')]);
  assert.equal(await nearby('sindresorhus/kyy'), 'sindresorhus/ky');
  assert.equal(await nearby('Sindresorhus/KYY'), 'sindresorhus/ky');
});

test('a typo in the owner, or the same name under its known owner', async () => {
  answers.clear();
  answers.set('/search/repositories', {
    items: [repo('expressjs/express', 60000), repo('someone/express-thing', 5)],
  });
  assert.equal(await nearby('expresjs/express'), 'expressjs/express');
  assert.equal(await nearby('anyone/express'), 'expressjs/express');
});

test('nothing close, nothing well known, or GitHub unreachable: no guess', async () => {
  answers.clear();
  answers.set('/search/repositories', { items: [repo('a/utils', 3), repo('b/utilsx', 900)] });
  assert.equal(await nearby('someone/utils'), null);
  answers.clear();
  assert.equal(await nearby('x/y'), null);
});
