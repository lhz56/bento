// The whole of it, as Claude Code runs it: a prompt, some edits, a stop, the page. In a folder of its own, with no
// browser and no AI. node plugin/build.mjs && node plugin/test/flow.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const B = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist/bento.mjs');
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bento-flow-')));
const env = {
  ...process.env,
  BENTO_HOME: path.join(base, 'home'),
  BENTO_NO_OPEN: '1',
  BENTO_PORT: '4811',
};
const app = path.join(base, 'my shop');
const put = (p, s) => {
  fs.mkdirSync(path.dirname(path.join(app, p)), { recursive: true });
  fs.writeFileSync(path.join(app, p), s);
};
const run = (args, input = '', cwd = app) =>
  execFileSync(process.execPath, [B, ...args], { env, input, cwd, encoding: 'utf8' });
const hook = (what, more) => {
  const out = run(['hook', what], JSON.stringify({ session_id: 's1', cwd: app, ...more }));
  return out ? JSON.parse(out) : null;
};
const get = (url, headers = {}, method = 'GET', body) =>
  new Promise((resolve, reject) => {
    const r = http.request(url, { headers, method, agent: false }, (res) => {
      let s = '';
      res.on('data', (c) => (s += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: s }));
    });
    r.on('error', reject);
    r.end(body);
  });
const urlIn = (s) => /http:\S+/.exec(s)[0];
after(() => {
  try {
    process.kill(JSON.parse(fs.readFileSync(path.join(base, 'home/server.json'), 'utf8')).pid);
  } catch {}
  // (Windows lets go of a stopped program's folder a moment later)
  try {
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  } catch (e) {
    if (process.platform !== 'win32') throw e;
  }
});

put('package.json', '{"name":"shop"}');
put(
  'src/pay.js',
  'export const MAX = 3;\nexport function charge(u, n) {\n  if (!u.ok) throw new Error("no");\n  return n;\n}\n',
);
put('src/cart.js', "import { charge } from './pay.js';\nexport const go = (u) => charge(u, 5);\n");
put('.env', 'KEY=very-private-value-123456\n');
execFileSync('git', ['init', '-q'], { cwd: app });
const gitBefore = () =>
  fs.readdirSync(path.join(app, '.git'), { recursive: true }).map(String).sort().join();
let first = '';
let url = '';
let cookie = '';

test('a new project is noticed once, and the project’s own Git isn’t touched', () => {
  first = gitBefore();
  assert.match(
    hook('prompt', { prompt: 'raise the limit' }).systemMessage,
    /Bento is on for my shop\. See what its last change really did: http/,
  );
  assert.equal(hook('prompt', { prompt: 'raise the limit' }), null);
  assert.equal(gitBefore(), first);
});
test('nothing changed: nothing said', () => {
  assert.equal(hook('stop', { last_assistant_message: 'Nothing to do.' }), null);
});
test('when the agent finishes, one line says what it left out', () => {
  hook('prompt', { prompt: 'raise the limit' });
  put('src/pay.js', 'export const MAX = 10;\nexport function charge(u, n) {\n  return n;\n}\n');
  const said = hook('stop', {
    last_assistant_message: 'Done. I raised MAX to 10 so payments are retried more often.',
  }).systemMessage;
  assert.match(
    said,
    /2 things changed · 1 your agent didn’t mention\n {2}● A check is gone from charge {2}src\/pay\.js:3/,
  );
  url = urlIn(said);
  assert.equal(gitBefore(), first);
});
test('the page opens with the link, and not without it', async () => {
  const bare = new URL(url);
  bare.search = '';
  assert.equal((await get(bare)).status, 403);
  assert.equal((await get(`${bare.origin}/api/projects`)).status, 403);
  const wrong = new URL(url);
  wrong.searchParams.set('k', 'abc-nope');
  assert.equal((await get(wrong)).status, 403);
  const r = await get(url);
  assert.equal(r.status, 302);
  assert.ok(!r.headers.location.includes('k='));
  assert.match(r.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  cookie = r.headers['set-cookie'][0].split(';')[0];
  assert.match((await get(bare, { cookie })).body, /<div id="app">/);
});
test('another website can’t reach it, under any name', async () => {
  const o = new URL(url).origin;
  assert.equal((await get(`${o}/api/projects`, { cookie, host: 'evil.example' })).status, 403);
  assert.equal(
    (await get(`${o}/api/projects`, { cookie, 'sec-fetch-site': 'cross-site' })).status,
    403,
  );
  const id = JSON.parse((await get(`${o}/api/projects`, { cookie })).body)[0].id;
  assert.equal((await get(`${o}/api/p/${id}/forget`, { cookie }, 'POST', '{}')).status, 403);
  assert.doesNotMatch((await get(`${o}/..%2f..%2f..%2f..%2fetc/passwd`, { cookie })).body, /root:/);
  assert.equal((await get(`${o}/../src/main.mjs`, { cookie })).status, 404);
  for (const p of [
    '../../../../../etc/passwd',
    '/etc/passwd',
    '../home/key',
    '.env',
    '.git/config',
  ])
    assert.equal(
      JSON.parse((await get(`${o}/api/p/${id}/file?p=${encodeURIComponent(p)}`, { cookie })).body)
        .text,
      null,
      p,
    );
});
test('secrets are never kept or shown', async () => {
  const o = new URL(url).origin;
  const p = JSON.parse((await get(`${o}/api/projects`, { cookie })).body)[0];
  const v = (await get(`${o}/api/p/${p.id}`, { cookie })).body;
  assert.ok(!v.includes('very-private-value'));
  const objects = execFileSync(
    'git',
    [
      `--git-dir=${path.join(base, 'home/projects', p.id, 'git')}`,
      'ls-tree',
      '-r',
      '--name-only',
      'refs/bento/b1',
    ],
    { encoding: 'utf8' },
  );
  assert.ok(!/\.env/.test(objects), objects);
  // (Windows has no such marks: there, what's in your own folder is yours alone already)
  if (process.platform !== 'win32')
    assert.equal(fs.statSync(path.join(base, 'home/key')).mode & 0o077, 0);
});
test('a note from the page goes with your next message, once', async () => {
  const o = new URL(url).origin;
  const id = JSON.parse((await get(`${o}/api/projects`, { cookie })).body)[0].id;
  await get(
    `${o}/api/p/${id}/tell`,
    { cookie, 'x-bento': '1' },
    'POST',
    JSON.stringify({ text: 'why is the check gone?' }),
  );
  assert.match(
    hook('prompt', { prompt: 'next' }).hookSpecificOutput.additionalContext,
    /why is the check gone/,
  );
  assert.equal(hook('prompt', { prompt: 'next' }), null);
});
test('one press keeps a rule: your agent knows it, and hears when it’s broken', async () => {
  const o = new URL(url).origin;
  const h = { cookie, 'x-bento': '1' };
  const id = JSON.parse((await get(`${o}/api/projects`, { cookie })).body)[0].id;
  const t = JSON.parse((await get(`${o}/api/p/${id}/t/1`, { cookie })).body);
  const c = t.cards.find((x) => /check is gone/.test(x.title));
  assert.deepEqual(
    c.keep.map((x) => [x.side, x.kind]),
    [['was', 'check']],
  );
  const body = JSON.stringify({ n: 1, card: c.id, side: 'was' });
  assert.equal((await get(`${o}/api/p/${id}/keep`, { cookie }, 'POST', body)).status, 403);
  const got = JSON.parse((await get(`${o}/api/p/${id}/keep`, h, 'POST', body)).body);
  assert.equal(got.rules[0].how, 'broken');
  assert.match(
    hook('prompt', { prompt: 'go on' }).hookSpecificOutput.additionalContext,
    /Keep this check in `charge`.*It’s gone now: put it back/,
  );
  assert.equal(hook('prompt', { prompt: 'go on' }), null);
  // (its history was cut short: it's told once more)
  hook('start', { source: 'compact' });
  assert.match(
    hook('prompt', { prompt: 'go on' }).hookSpecificOutput.additionalContext,
    /Keep this check/,
  );
  const story = JSON.parse((await get(`${o}/api/p/${id}/story?p=src/pay.js`, { cookie })).body);
  assert.ok(story.some((x) => /A check is gone/.test(x.what) && x.miss));
  const none = JSON.parse(
    (await get(`${o}/api/p/${id}/drop`, h, 'POST', JSON.stringify({ rule: got.rule }))).body,
  );
  assert.deepEqual(none.rules, []);
  assert.match(
    hook('prompt', { prompt: 'go on' }).hookSpecificOutput.additionalContext,
    /none now/,
  );
});
test('the tools answer an agent: what changed, against what it said', async () => {
  const c = spawn(process.execPath, [B, 'mcp'], { env, cwd: app });
  const got = new Map();
  let buf = '';
  c.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
      const m = JSON.parse(buf.slice(0, i));
      got.set(m.id, m.result);
    }
  });
  const ask = async (id, method, params) => {
    c.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    for (let i = 0; i < 200 && !got.has(id); i++) await new Promise((r) => setTimeout(r, 50));
    return got.get(id);
  };
  assert.equal((await ask(1, 'initialize', {})).serverInfo.name, 'bento');
  assert.equal((await ask(2, 'tools/list', {})).tools.length, 5);
  const t = (
    await ask(3, 'tools/call', {
      name: 'what_changed',
      arguments: { summary: 'I raised MAX to 10, and that is all I did here today.' },
    })
  ).content[0].text;
  assert.match(t, /A check is gone from charge.*\[not in the summary\]/);
  assert.match(t, /src\/pay\.js:3/);
  assert.match(t, /Where it sits[^\n]*\nc1\. .*src\/cart\.js.* → \[charge \(src\/pay\.js:\d+\)\]/);
  const note = (
    await ask(4, 'tools/call', {
      name: 'explain_changes',
      arguments: { turn: 1, notes: [{ id: 'c1', plain: 'Anyone can be charged now.' }] },
    })
  ).content[0].text;
  assert.match(note, /1 in plain words/);
  assert.match(
    (await ask(5, 'tools/call', { name: 'who_uses', arguments: { path: 'src/pay.js' } })).content[0]
      .text,
    /1 import it: src\/cart\.js/,
  );
  const past = (
    await ask(6, 'tools/call', { name: 'project_memory', arguments: { question: 'the cart' } })
  ).content[0].text;
  assert.match(past, /no rules here/);
  assert.match(past, /src\/cart\.js/);
  c.stdin.end();
});
test('stopped halfway, then asked again: nothing done in between is lost', () => {
  hook('prompt', { prompt: 'change the total' });
  put(
    'src/cart.js',
    "import { charge } from './pay.js';\nexport const go = (u) => charge(u, 50);\n",
  );
  // (no Stop: it was interrupted)
  hook('prompt', { prompt: 'and the limit' });
  put('src/pay.js', 'export const MAX = 20;\nexport function charge(u, n) {\n  return n;\n}\n');
  const c = hook('card', {
    last_assistant_message: 'Both are changed now, the total and the limit, as you asked.',
  });
  assert.equal(c.files, 2);
  assert.ok(c.rows.length);
});
test('a pull request: the whole branch, held against its description', async () => {
  const git = (...a) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...a], {
      cwd: app,
      encoding: 'utf8',
    });
  git('checkout', '-qb', 'main');
  git('add', '-A', ':!.env');
  git('commit', '-qm', 'start');
  git('checkout', '-qb', 'more-tries');
  put(
    'src/pay.js',
    'export const MAX = 40;\nexport function charge(u, n) {\n  if (n < 0) throw new Error("no");\n  return n;\n}\n',
  );
  git('commit', '-qam', 'more');
  put('src/pay.js', 'export const MAX = 40;\nexport function charge(u, n) {\n  return n * 2;\n}\n');
  put(
    'src/cart.js',
    "import { charge } from './pay.js';\nexport const LIMIT = 9;\nexport const go = (u) => charge(u, 5000);\n",
  );
  git('commit', '-qam', 'and this');
  // (not committed: so not in the pull request)
  put('src/later.js', 'export const LATER = 1;\n');
  hook('prompt', { prompt: 'open a pull request' });
  const pr = (more) =>
    hook('pr', {
      tool_name: 'mcp__github__create_pull_request',
      tool_input: {
        title: 'Try payments more often',
        body: 'Payments are tried up to 40 times now, as MAX says.',
        base: 'main',
      },
      ...more,
    });
  assert.equal(pr({ tool_response: 'error: not signed in' }), null);
  const note = pr({ tool_response: { url: 'https://github.com/a/b/pull/7' } }).hookSpecificOutput
    .additionalContext;
  assert.match(note, /compared this branch with main/);
  assert.match(note, /Not in the PR’s description:\n- /);
  assert.doesNotMatch(note, /later\.js/);
  // a description that has it all: the card says that, and the agent is told of nothing missing
  const whole = pr({
    tool_input: {
      title: 'Try payments more often',
      body: 'MAX is 40 now. There is a new LIMIT of 9. `charge` returns double, and `go` charges 5000 instead of 50.',
      base: 'main',
    },
    tool_response: { url: 'https://github.com/a/b/pull/7' },
  });
  assert.doesNotMatch(whole?.hookSpecificOutput.additionalContext || '', /Not in/);
  const calm = hook('card', { last_assistant_message: 'It is open.' });
  assert.equal(calm.miss, '');
  assert.equal(calm.all, 'all in its description');
  pr({ tool_response: { url: 'https://github.com/a/b/pull/7' } });
  const c = hook('card', { last_assistant_message: 'It is open.' });
  assert.equal(c.name, 'Pull request #7');
  assert.match(c.miss, /not in its description/);
  // /bento, right after the card, opens what the card was about
  {
    const at = new URL(url).origin;
    const me = JSON.parse((await get(`${at}/api/projects`, { cookie })).body)[0];
    const last = JSON.parse((await get(`${at}/api/p/${me.id}`, { cookie })).body).turns.at(-1);
    assert.equal(last.n, c.n);
    assert.equal(last.kind, 'branch');
  }
  assert.ok(!c.rows.some((r) => /later/.test(r.at)));
  // asked again, the same branch keeps its place
  assert.match(run(['pr']), /Pull request #7: \d things changed · \d not in its description/);
  const o = new URL(url).origin;
  const p = JSON.parse((await get(`${o}/api/projects`, { cookie })).body)[0];
  assert.equal(
    JSON.parse((await get(`${o}/api/p/${p.id}`, { cookie })).body).turns.filter(
      (t) => t.kind === 'branch',
    ).length,
    1,
  );
});
test('how you like to read a change is asked once, and kept for the page, the card and your agent', async () => {
  const o = new URL(url).origin;
  const id = new URL(url).pathname.split('/')[2];
  const h = { cookie, 'x-bento': '1', 'content-type': 'application/json' };
  const view = async () => JSON.parse((await get(`${o}/api/p/${id}`, { cookie })).body);
  assert.equal((await view()).read, '');
  assert.equal((await get(`${o}/api/read`, { cookie }, 'POST', '{"read":"code"}')).status, 403);
  assert.equal((await get(`${o}/api/read`, h, 'POST', '{"read":"loud"}')).status, 400);
  const last = (how) => {
    hook('prompt', { prompt: 'wait a little' });
    put('src/wait.js', `export const REQUEST_TIMEOUT = ${how === 'plain' ? 30 : 60};\n`);
    hook('stop', { last_assistant_message: '' });
    hook('prompt', { prompt: 'wait longer' });
    put('src/wait.js', `export const REQUEST_TIMEOUT = ${how === 'plain' ? 60 : 90};\n`);
    return hook('stop', { last_assistant_message: '' }).systemMessage;
  };
  await get(`${o}/api/read`, h, 'POST', '{"read":"plain"}');
  assert.equal((await view()).read, 'plain');
  const said = last('plain');
  assert.match(said, /It waits longer before giving up now\./);
  assert.doesNotMatch(said, /export const/);
  await get(`${o}/api/read`, h, 'POST', '{"read":"code"}');
  assert.match(
    last('code'),
    /- export const REQUEST_TIMEOUT = 60;\n {4}\+ export const REQUEST_TIMEOUT = 90;/,
  );
  fs.rmSync(path.join(app, 'src/wait.js'));
});
test('the folder Bento was first opened from is deleted: every other project still opens', async () => {
  const home = path.join(base, 'home2');
  const e = { ...env, BENTO_HOME: home, BENTO_PORT: '4851' };
  const at = (n) => {
    const d = path.join(base, n);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), `{"name":"${n}"}`);
    fs.writeFileSync(path.join(d, 'a.js'), 'export const A = 1;\n');
    return d;
  };
  const open = (cwd) =>
    urlIn(execFileSync(process.execPath, [B, 'open'], { env: e, cwd, encoding: 'utf8' }));
  const [one, two] = [at('one'), at('two')];
  open(one);
  fs.rmSync(one, { recursive: true });
  const link = new URL(open(two));
  const c = (await get(link)).headers['set-cookie'][0].split(';')[0];
  const r = await get(`${link.origin}/api${link.pathname}`, { cookie: c });
  process.kill(JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8')).pid);
  assert.equal(r.status, 200, r.body.slice(0, 200));
});
test('two page servers at once: the one that was replaced goes away', async () => {
  const e = { ...env, BENTO_HOME: path.join(base, 'home3'), BENTO_PORT: '4861' };
  const start = () => spawn(process.execPath, [B, 'serve'], { env: e, stdio: 'ignore' });
  const info = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(base, 'home3/server.json'), 'utf8'));
    } catch {
      return {};
    }
  };
  const until = async (ok) => {
    for (let i = 0; i < 150 && !ok(); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(ok());
  };
  const one = start();
  await until(() => info().pid === one.pid);
  const two = start();
  await until(() => info().pid === two.pid);
  await until(() => one.exitCode === 0);
  assert.equal(two.exitCode, null);
  two.kill();
});
test('your home folder, and places that aren’t projects, are left alone', () => {
  const out = execFileSync(process.execPath, [B, 'hook', 'prompt'], {
    env,
    cwd: os.homedir(),
    input: JSON.stringify({ cwd: os.homedir(), session_id: 'z', prompt: 'hi' }),
    encoding: 'utf8',
  });
  assert.equal(out, '');
});
test('bad input never gets in the way', () => {
  assert.equal(run(['hook', 'stop'], 'not json'), '');
  assert.equal(run(['hook', 'prompt'], '{"cwd":"/nowhere/at/all"}'), '');
});

// (Argo CD has 26 of them: one edit was told as 27. Windows needs a right to make one)
test(
  'a link in the project that nobody touched isn’t told as a change',
  {
    skip: process.platform === 'win32',
  },
  async () => {
    const dir = path.join(base, 'linked');
    fs.mkdirSync(dir);
    const git = (...a) =>
      execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...a], { cwd: dir });
    fs.writeFileSync(path.join(dir, 'pay.js'), 'export const MAX = 3;\n');
    fs.symlinkSync('pay.js', path.join(dir, 'link.js'));
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'start');
    fs.writeFileSync(path.join(dir, 'pay.js'), 'export const MAX = 9;\n');
    const e = { ...env, BENTO_HOME: path.join(base, 'home4'), BENTO_PORT: '4871' };
    const c = spawn(process.execPath, [B, 'mcp'], { env: e, cwd: dir });
    const params = { name: 'what_changed', arguments: { folder: dir, summary: 'Tidied up.' } };
    c.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params })}\n`);
    let out = '';
    for await (const d of c.stdout) if ((out += d).includes('\n')) break;
    c.kill();
    assert.match(out, /MAX/);
    assert.doesNotMatch(out, /link\.js/);
    assert.match(out, /1 file/);
    try {
      process.kill(JSON.parse(fs.readFileSync(path.join(e.BENTO_HOME, 'server.json'), 'utf8')).pid);
    } catch {}
  },
);
