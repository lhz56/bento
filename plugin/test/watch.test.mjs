// Following sessions from their logs, as Claude Code and Codex write them: made-up sessions, in a folder of their own.
//   node plugin/test/watch.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bento-watch-')));
Object.assign(process.env, {
  BENTO_HOME: path.join(base, 'home'),
  BENTO_CLAUDE_LOGS: path.join(base, 'claude'),
  BENTO_CODEX_LOGS: path.join(base, 'codex'),
  BENTO_WATCH_ANY: '1',
});
const { projectAt, watch } = await import('../src/watch.mjs');
const store = await import('../src/store.mjs');
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

const make = (name) => {
  const root = path.join(base, name);
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), `{"name":"${name}"}`);
  fs.writeFileSync(
    path.join(root, 'src/pay.js'),
    'export const MAX = 3;\nexport function charge(u, n) {\n  if (!u.ok) throw new Error("no");\n  return n;\n}\n',
  );
  execFileSync('git', ['init', '-q'], { cwd: root });
  return { root, put: (p, s) => fs.writeFileSync(path.join(root, p), s) };
};
const shop = make('shop');
const other = make('other');
fs.mkdirSync(path.join(base, 'claude/-shop'), { recursive: true });
fs.mkdirSync(path.join(base, 'codex/2026/12/30'), { recursive: true });
const log = (file) => {
  const f = path.join(base, file);
  return (...rows) => fs.appendFileSync(f, rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
};
const got = [];
let w;
const wait = async (type, n = 1, ms = 9000) => {
  for (const end = Date.now() + ms; Date.now() < end; await nap(40))
    if (got.filter((e) => e.type === type).length >= n)
      return got.filter((e) => e.type === type).at(-1);
  throw new Error(`no ${type}: ${JSON.stringify(got.map((e) => e.type))}`);
};
after(() => {
  w?.stop();
  fs.rmSync(base, { recursive: true, force: true });
});
const user = (id, cwd, text, more) => ({
  type: 'user',
  sessionId: id,
  cwd,
  origin: { kind: 'human' },
  message: { role: 'user', content: text },
  ...more,
});
const says = (id, cwd, content, stop, more) => ({
  type: 'assistant',
  sessionId: id,
  cwd,
  message: { id: `m${Math.random()}`, role: 'assistant', content, stop_reason: stop },
  ...more,
});
const tool = (name, input) => ({ type: 'tool_use', id: `t${Math.random()}`, name, input });

test('Claude Code: what you asked, what changed, and what it didn’t say', async () => {
  w = watch({ on: (e) => got.push(e) });
  await nap(300);
  const say = log('claude/-shop/a.jsonl');
  say(user('a', shop.root, 'raise the limit'));
  await wait('work');
  // (what a helper of its does, and what Claude Code tells it, are no requests of yours)
  say(
    user('a', shop.root, 'look into it', { isSidechain: true }),
    user('a', shop.root, 'a note', { isMeta: true }),
  );
  say(
    says(
      'a',
      shop.root,
      [tool('Edit', { file_path: path.join(shop.root, 'src/pay.js') })],
      'tool_use',
    ),
  );
  shop.put(
    'src/pay.js',
    'export const MAX = 10;\nexport function charge(u, n) {\n  return n;\n}\n',
  );
  say(
    says(
      'a',
      shop.root,
      [{ type: 'text', text: 'Done. MAX is 10 now, so payments are tried more often.' }],
      'end_turn',
    ),
  );
  const d = await wait('done');
  assert.equal(d.card.miss, '1 your agent didn’t mention');
  assert.match(d.card.rows[0].text, /A check is gone from charge/);
  const t = store.turn(d.project.id, 1);
  assert.equal(t.prompt, 'raise the limit');
  assert.equal(t.agent, 'claude');
});
test('the work is followed to where it happens, not only where the session was opened', async () => {
  got.length = 0;
  const say = log('claude/-shop/b.jsonl');
  const nowhere = path.join(base, 'claude');
  say(
    user('b', nowhere, 'fix the other one'),
    says('b', nowhere, [tool('Bash', { command: `cd ${other.root} && ls` })], 'tool_use'),
  );
  await wait('work');
  other.put(
    'src/pay.js',
    'export const MAX = 50;\nexport function charge(u, n) {\n  if (!u.ok) throw new Error("no");\n  return n;\n}\n',
  );
  say(
    says(
      'b',
      nowhere,
      [{ type: 'text', text: 'The other one has a limit of 50 now, as you asked for.' }],
      'end_turn',
    ),
  );
  const d = await wait('done');
  assert.equal(d.project.name, 'other');
  assert.equal(d.card.miss, '');
});
test('with the plugin there too, a request is kept once and told once', async () => {
  got.length = 0;
  const work = await import('../src/work.mjs');
  const say = log('claude/-shop/p.jsonl');
  await work.begin({ cwd: shop.root, session: 'p', prompt: 'one more thing' });
  say(user('p', shop.root, 'one more thing'));
  await wait('work');
  shop.put('src/new.js', 'export const LATER = 12;\n');
  const n = store.turnIds(store.idOf(shop.root)).length;
  await work.finish({
    cwd: shop.root,
    session: 'p',
    words: 'I added LATER for the thing you asked.',
  });
  say(
    says(
      'p',
      shop.root,
      [{ type: 'text', text: 'I added LATER for the thing you asked.' }],
      'end_turn',
    ),
  );
  await wait('done');
  await nap(400);
  assert.equal(got.filter((e) => e.type === 'done').length, 1);
  assert.equal(store.turnIds(store.idOf(shop.root)).length, n + 1);
  assert.equal(store.turn(store.idOf(shop.root), n + 1).prompt, 'one more thing');
});
test('Codex, with what you asked arriving a moment after it began', async () => {
  got.length = 0;
  const say = log('codex/2026/12/30/c.jsonl');
  const ev = (type, payload) => ({ type, payload });
  say(
    ev('session_meta', { id: 'c', cwd: shop.root, source: 'vscode' }),
    ev('turn_context', { cwd: shop.root }),
    ev('event_msg', { type: 'task_started' }),
  );
  say(
    ev('response_item', {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '<environment_context>x</environment_context>' }],
    }),
    ev('response_item', {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: 'lower it again' }],
    }),
  );
  await wait('work');
  shop.put('src/pay.js', 'export const MAX = 4;\nexport function charge(u, n) {\n  return n;\n}\n');
  say(
    ev('event_msg', {
      type: 'task_complete',
      last_agent_message: 'MAX is 4 again, so it gives up sooner than before.',
    }),
  );
  const d = await wait('done');
  const t = store.turn(d.project.id, store.turnIds(d.project.id).at(-1));
  assert.equal(t.prompt, 'lower it again');
  assert.equal(t.agent, 'codex');
});
test('a helper Codex started isn’t a request of its own', async () => {
  got.length = 0;
  log('codex/2026/12/30/d.jsonl')(
    {
      type: 'session_meta',
      payload: { id: 'd', cwd: shop.root, source: { subagent: { thread_spawn: {} } } },
    },
    { type: 'event_msg', payload: { type: 'task_started' } },
  );
  await nap(700);
  assert.equal(got.length, 0);
});
test('two agents in one project at once: neither is blamed for the other’s work', async () => {
  got.length = 0;
  const [one, two] = [log('claude/-shop/e.jsonl'), log('claude/-shop/f.jsonl')];
  one(user('e', shop.root, 'first thing'));
  two(user('f', shop.root, 'second thing'));
  await wait('work', 2);
  shop.put(
    'src/pay.js',
    'export const MAX = 99;\nexport function charge(u, n) {\n  return n;\n}\n',
  );
  one(
    says(
      'e',
      shop.root,
      [{ type: 'text', text: 'I wrote the first thing down in the notes, nothing else.' }],
      'end_turn',
    ),
  );
  const d = await wait('done');
  assert.equal(d.card.miss, '');
  assert.equal(store.turn(d.project.id, d.card.n).shared, true);
  two(says('f', shop.root, [{ type: 'text', text: 'Nothing to do.' }], 'end_turn'));
  await nap(1300);
});
test('a session that was going before Bento opened is picked up in the middle', async () => {
  w.stop();
  got.length = 0;
  const say = log('claude/-shop/g.jsonl');
  say(
    user('g', shop.root, 'a long job'),
    says(
      'g',
      shop.root,
      [tool('Read', { file_path: path.join(shop.root, 'package.json') })],
      'tool_use',
    ),
  );
  w = watch({ on: (e) => got.push(e) });
  assert.ok(w.lately().includes(shop.root));
  await wait('work');
  shop.put('src/pay.js', 'export const MAX = 7;\nexport function charge(u, n) {\n  return n;\n}\n');
  say(
    says(
      'g',
      shop.root,
      [{ type: 'text', text: 'That long job is done and MAX is 7 in the end.' }],
      'end_turn',
    ),
  );
  assert.equal(
    store.turn((await wait('done')).project.id, store.turnIds(store.idOf(shop.root)).at(-1)).prompt,
    'a long job',
  );
});
test('a second copy of a project goes by the project’s name', () => {
  const g = (...a) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...a], { cwd: shop.root });
  g('add', '-A');
  g('commit', '-qm', 'x');
  g('worktree', 'add', '-q', path.join(base, 'blue-fox'));
  assert.deepEqual(store.nameOf(projectAt(path.join(base, 'blue-fox/src'))), {
    name: 'shop',
    copy: 'blue-fox',
  });
});
