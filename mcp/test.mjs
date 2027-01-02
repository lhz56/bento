// The Bento MCP server, checked the way a host uses it: the official MCP client connects over Streamable HTTP, lists
// the tools and the card, and calls every tool on a real repo. Run against this computer (node dev.mjs) or a deploy:
//   node test.mjs [http://localhost:8787/mcp]
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const url = new URL(process.argv[2] || 'http://localhost:8787/mcp');
const client = new Client({ name: 'bento-test', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(url));
const ok = (what) => console.log(`✓ ${what}`);
const t0 = Date.now();

const info = client.getServerVersion();
assert.equal(info?.name, 'bento');
assert.ok(client.getInstructions()?.includes('take_apart'));
ok(`connected to ${info.title} ${info.version}, with instructions`);

const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
assert.deepEqual(names, [
  'daily_puzzle',
  'explain_file',
  'take_apart',
  'walk_step',
  'where_to_change',
]);
for (const t of tools) {
  assert.equal(t._meta?.ui?.resourceUri, 'ui://bento/card.html', `${t.name} shows the card`);
  assert.equal(t.annotations?.readOnlyHint, true, `${t.name} is read-only`);
  assert.equal(typeof t.annotations?.openWorldHint, 'boolean');
  assert.equal(t.annotations?.destructiveHint, false);
}
ok('5 tools, each read-only and showing the card');

const { resources } = await client.listResources();
assert.equal(resources[0]?.uri, 'ui://bento/card.html');
const read = await client.readResource({ uri: 'ui://bento/card.html' });
const html = read.contents[0];
assert.equal(html.mimeType, 'text/html;profile=mcp-app');
assert.ok(String(html.text).startsWith('<!doctype html>') && html.text.includes('id="bento"'));
assert.ok(!/<script[^>]+src=/i.test(html.text), 'the card loads nothing from the network');
ok(`the card: ${Math.round(html.text.length / 1024)} KB, self-contained`);

const call = async (name, args) => {
  const res = await client.callTool({ name, arguments: args });
  assert.ok(!res.isError, `${name}: ${res.content?.[0]?.text}`);
  assert.ok(res.content?.[0]?.text?.length > 40, `${name} says something to the AI`);
  return res.structuredContent;
};

const apart = await call('take_apart', { repo: 'https://github.com/expressjs/express' });
assert.equal(apart.repo, 'expressjs/express');
assert.ok(apart.walk.length >= 3 && apart.first?.code?.lines.length);
ok(
  `take_apart expressjs/express: ${apart.files} files read, a walk of ${apart.walk.length}, step 1 at ${apart.first.p}:${apart.first.line}`,
);

assert.equal(apart.eli5, true, 'plain pictures are the default');
assert.match(apart.picture, /receptionist/, 'Express has a guide');
assert.ok(apart.guided && apart.walk.every((s) => s.name));
assert.ok(apart.layers.length && apart.layers.every((l) => l.top.length && l.eli5 && l.real));
assert.ok(apart.walk.every((s) => s.eli5));
ok(
  `…in plain words: “${apart.picture}”, ${apart.layers.length} layer(s), a quick check: ${apart.quiz ? 'yes' : 'none'}`,
);
const real = await client.callTool({
  name: 'take_apart',
  arguments: { repo: 'expressjs/express', eli5: false },
});
assert.equal(real.structuredContent.eli5, false);
assert.ok(
  real.content[0].text.indexOf('In plain words') >
    real.content[0].text.indexOf('Fast, unopinionated'),
);
// the card gets the whole walk and the files it can open, and the AI's side stays small
const carry = real._meta?.['bento/carry'];
assert.equal(carry?.steps.length, apart.walk.length);
assert.ok(apart.layers.flatMap((l) => l.top).every((p) => carry.files[p]?.code));
assert.ok(JSON.stringify(real.structuredContent).length < 9000);
ok(
  `the card has all ${carry.steps.length} steps and ${Object.keys(carry.files).length} files with it`,
);
const curl = await call('take_apart', { repo: 'curl/curl' });
assert.equal(curl.first.p, 'src/tool_main.c');
const fast = await call('take_apart', { repo: 'fastapi/fastapi' });
assert.equal(fast.what, 'lib');
ok('curl starts at tool_main.c, FastAPI is a library');
ok('eli5: false puts the real terms first');

const app = await call('take_apart', { repo: 'shadcn-ui/taxonomy' });
assert.deepEqual(
  app.layers.map((l) => l.eli5),
  ['The shop window', 'The front desk', 'The kitchen', 'The storeroom'],
);
ok('an app reads as a shop: window, front desk, kitchen, storeroom');

const step = await call('walk_step', { repo: 'expressjs/express', step: 2 });
assert.equal(step.step.n, 2);
ok(`walk_step 2: ${step.step.p}:${step.step.line}`);

const where = await call('where_to_change', {
  repo: 'shadcn-ui/taxonomy',
  question: 'the Sign In button',
});
assert.ok(where.steps.length >= 2 && where.steps.every((s) => s.p && s.line));
ok(
  `where_to_change “the Sign In button”: ${where.steps.length} steps, ending at ${where.steps.at(-1).p}:${where.steps.at(-1).line}`,
);

const cookie = await call('where_to_change', {
  repo: 'expressjs/express',
  question: 'how cookies are set',
});
assert.ok(cookie.found.some((f) => f.p === 'lib/response.js'));
ok(
  `where_to_change “how cookies are set” (a library): ${cookie.found.map((f) => `${f.p}:${f.line}`).join(', ')}`,
);

// who uses a name: every line of the code with it, checked against the project's own copy of the file it's made in
const who = await call('where_to_change', {
  repo: 'Kludex/uvicorn',
  question: 'who uses import_from_string?',
});
assert.equal(who.uses.made.p, 'uvicorn/importer.py');
assert.ok(who.uses.used >= 10 && who.uses.list.some((x) => x.p === 'uvicorn/config.py'));
assert.ok(who.uses.list.every((x) => x.code.includes('import_from_string')));
const none = await client.callTool({
  name: 'where_to_change',
  arguments: { repo: 'expressjs/express', question: 'how are payments refunded' },
});
assert.match(none.content[0].text, /isn’t sure|found nothing/);
ok(
  `who uses import_from_string: ${who.uses.used} lines, each naming it; it says when it isn’t sure`,
);

// (where it is today: Express moves its lines now and then)
const at = cookie.found.find((f) => f.p === 'lib/response.js').line;
const file = await call('explain_file', {
  repo: 'expressjs/express',
  path: 'lib/response.js',
  line: at,
});
assert.equal(file.line, at);
assert.ok(
  file.notes.some((n) => n.from === at && /^Makes cookie/.test(n.text)),
  'the line asked about has its own note',
);
ok(`explain_file lib/response.js:${at} with ${file.notes.length} notes`);

const pz = await call('daily_puzzle', {});
assert.ok(pz.title && pz.start.length && pz.url.includes('daily'));
ok(`daily_puzzle #${pz.n}: ${pz.title}`);

// a name that isn't a project is an answer the AI can pass on, not a broken server
const bad = await client.callTool({ name: 'take_apart', arguments: { repo: 'not a repo' } });
assert.equal(bad.isError, true);
const gone = await client.callTool({
  name: 'take_apart',
  arguments: { repo: 'lhz56/no-such-repo-at-all' },
});
assert.equal(gone.isError, true);
assert.match(gone.content[0].text, /Couldn’t find/);
ok('a bad name and a missing repo each come back as a plain answer');


// ---------------------------------------------------------------- what people and AIs really type
const X = 'expressjs/express';
const say = async (name, args) => {
  const res = await client.callTool({ name, arguments: args });
  return { bad: !!res.isError, text: res.content[0].text, data: res.structuredContent };
};
for (const repo of [
  'git@github.com:expressjs/express.git',
  '`expressjs/express`',
  'https://github.com/expressjs/express/tree/master/lib',
])
  assert.equal((await say('walk_step', { repo, step: 1 })).data.repo, X, repo);
assert.match((await say('take_apart', { repo: 'https://gitlab.com/a/b' })).text, /public GitHub/);
for (const [path, line, at] of [
  ['./lib/express.js', undefined, 36],
  ['lib/Express.js:30', undefined, 30],
  ['https://github.com/expressjs/express/blob/master/lib/express.js#L30', undefined, 30],
  ['lib/express.js', -4, 36],
]) {
  const r = await say('explain_file', { repo: X, path, line });
  assert.deepEqual([r.data.p, r.data.line], ['lib/express.js', at], path);
}
const past = await say('explain_file', { repo: X, path: 'lib/express.js', line: 99999 });
assert.equal(past.data.line, past.data.lines, 'a line past the end is the last one');
const other = await say('explain_file', {
  repo: X,
  path: '../../../lodash/lodash/HEAD/package.json',
});
assert.ok(other.bad && !/"name": "lodash"/.test(other.text), 'a path never leaves its project');
assert.match((await say('explain_file', { repo: X, path: 'lib' })).text, /is a folder/);
assert.match(
  (await say('explain_file', { repo: 'lhz56/bento', path: 'site/img/icon-96.png' })).text,
  /isn’t text/,
);
const md = (await say('explain_file', { repo: X, path: 'Readme.md', line: 60 })).text;
assert.match(md, /^````$/m, 'a file with ``` in it can’t end its own block');
assert.match((await say('daily_puzzle', { n: 99999 })).text, /isn’t out yet/);
ok('repos and files written many ways, and nothing outside the project');

const post = (body) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify(body),
  });
const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
assert.equal((await post([])).status, 400);
assert.equal((await post(Array(21).fill(ping))).status, 400);
assert.equal((await (await post([ping, ping])).json()).length, 2);
assert.equal((await post({ jsonrpc: '2.0', method: 'tools/list' })).status, 202);
ok('a batch has a limit, and a message nobody waits for does no work');

await client.close();
console.log(`\nThe Bento MCP server works (${((Date.now() - t0) / 1000).toFixed(1)} s).`);
