// A question on the web with no AI connected: the lessons about its topic (a looser look when none is named for it),
// and the opening of Wikipedia's article on it (played here, never the real Wikipedia).
import assert from 'node:assert/strict';
import test from 'node:test';
import { looseBuiltins } from '../src/findProject.js';
import { topicOf, wikiSummary } from '../src/web/wiki.js';

const list = [
  { label: 'How Facebook stops a stampede on its cache', find: 'cache stampede lease memcache' },
  {
    label: 'The ring that lets Discord add servers without chaos',
    alt: 'Consistent hashing',
    find: 'hash ring servers',
  },
  { label: 'Why Uber maps the world in hexagons', find: 'hexagon map grid h3' },
  {
    label: 'How Chrome checked millions of bad links',
    alt: 'Bloom filter',
    find: 'bloom filter bit list of links',
  },
  { label: 'Joining tables', find: 'sql join rows tables' },
  { label: 'How etcd’s Raft works', find: 'raft leader election log' },
];
const loose = (q) => looseBuiltins(q, list).map((b) => b.label);

test('words match by their stem, and an everyday name stands for the lessons’ word', () => {
  assert.deepEqual(loose('what is caching'), ['How Facebook stops a stampede on its cache']);
  assert.deepEqual(loose('how do joins work'), ['Joining tables']);
  // "hash map" is about hashing, not about maps
  assert.deepEqual(loose('what is a hash map?'), [
    'The ring that lets Discord add servers without chaos',
  ]);
  assert.deepEqual(loose('how does consensus work'), ['How etcd’s Raft works']);
});

test('two words are one thing: a lesson with one in its name and the other somewhere else is not about it', () => {
  assert.deepEqual(loose('what is a linked list'), []);
});

test('a question about your own code is left for an AI', () => {
  assert.deepEqual(loose('why is my cache slow'), []);
  assert.equal(topicOf('why is my react app slow'), null);
  assert.equal(topicOf('how do I fix this error'), null);
});

test('the topic is what the question is about, never the whole question', () => {
  assert.equal(topicOf('What is a hash map?'), 'hash map');
  assert.equal(topicOf('how does DNS work'), 'DNS');
  assert.equal(topicOf('explain recursion'), 'recursion');
  assert.equal(topicOf('what is a closure in javascript'), 'closure');
  assert.equal(topicOf('const x = () => 1'), null);
  assert.equal(
    topicOf('how does the thing my team built on top of our queue handle retries'),
    null,
  );
});

const reply =
  (pages, redirects = []) =>
  async (url) => ({
    ok: true,
    json: async () => ({ query: { pages, redirects } }),
    url,
  });
const page = (title, extract, more = {}) => ({
  title,
  extract,
  fullurl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
  ...more,
});

test('the article named for the topic, through Wikipedia’s own redirect', async () => {
  const asked = [];
  const w = await wikiSummary('how does DNS work', {
    fetch: async (url, o) => {
      asked.push(String(url));
      return reply(
        [page('Domain Name System', 'The Domain Name System (DNS) is a naming system.')],
        [{ from: 'DNS', to: 'Domain Name System' }],
      )(url, o);
    },
  });
  assert.equal(w.title, 'Domain Name System');
  assert.match(w.url, /^https:\/\/en\.wikipedia\.org\/wiki\//);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /^https:\/\/en\.wikipedia\.org\/w\/api\.php\?/);
  assert.match(asked[0], /titles=DNS\+%28computing%29.*%7CDNS(&|$)/);
  // (only the topic goes: never the words around it)
  assert.doesNotMatch(asked[0], /work/);
});

test('a name with several meanings opens its computing article, asked for in the same request', async () => {
  const asked = [];
  const w = await wikiSummary('what is a queue', {
    fetch: async (url, o) => {
      asked.push(decodeURIComponent(String(url)));
      return reply([
        page('Queue', 'Queue may refer to:', { pageprops: { disambiguation: '' } }),
        page('Queue (abstract data type)', 'In computer science, a queue is a collection.'),
      ])(url, o);
    },
  });
  assert.equal(w.title, 'Queue (abstract data type)');
  assert.equal(asked.length, 1);
  assert.match(asked[0], /Queue\+\(abstract\+data\+type\)/);
});

test('with no article by that name, a search in computing, its computing meaning first', async () => {
  let n = 0;
  const w = await wikiSummary('what is a flurb', {
    fetch: async (url, o) =>
      n++ === 0
        ? reply([page('Flurb', 'Flurb may refer to:', { pageprops: { disambiguation: '' } })])(
            url,
            o,
          )
        : reply([
            page('Flurb theory', 'Flurb theory is the study of flurbs.', { index: 1 }),
            page('Flurb (computing)', 'In computing, a flurb is a thing.', { index: 2 }),
          ])(url, o),
  });
  assert.equal(n, 2);
  assert.equal(w.title, 'Flurb (computing)');
});

test('a list is never shown, and nothing when Wikipedia fails, is slow or sends a link elsewhere', async () => {
  const none = await wikiSummary('what is a flurbo', {
    fetch: reply([
      page('Flurbos (band)', 'Flurbos were a band.'),
      page('List of flurbos', 'This is a list.'),
    ]),
  });
  // ("flurbo" is in the band's name: but the list never shows, and the band is what Wikipedia has)
  assert.equal(none?.title ?? null, 'Flurbos (band)');
  assert.equal(await wikiSummary('what is a flurbo', { fetch: async () => ({ ok: false }) }), null);
  assert.equal(
    await wikiSummary('what is a flurbo', {
      fetch: async () => {
        throw new Error('offline');
      },
    }),
    null,
  );
  assert.equal(
    await wikiSummary('what is a flurbo', {
      wait: 20,
      fetch: (_u, o) =>
        new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('aborted')))),
    }),
    null,
  );
  assert.equal(
    await wikiSummary('what is a flurbo', {
      fetch: reply([page('Flurbo', 'x', { fullurl: 'https://evil.example/wiki/Flurbo' })]),
    }),
    null,
  );
});
