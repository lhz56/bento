// What Bento says about a change, on small made-up projects: each true thing it should notice, and each thing it must
// not claim. node plugin/test/engine.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseDiff } from '../src/snap.mjs';
import { symbols, paramNames } from '../src/symbols.mjs';
import { means } from '../src/means.mjs';
import { argCount, headline, tell } from '../src/story.mjs';
const { analyzeFiles } = createRequire(import.meta.url)('../../electron/atlas-core.cjs');

/** two versions of a project → what Bento tells @param {Record<string, string>} was @param {Record<string, string>} now */
function change(was, now, words = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bento-t-'));
  const g = (...a) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  const put = (files) => {
    for (const f of fs.readdirSync(dir))
      if (f !== '.git') fs.rmSync(path.join(dir, f), { recursive: true });
    for (const [p, s] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      fs.writeFileSync(path.join(dir, p), s);
    }
    g('add', '-A');
    return g('write-tree').trim();
  };
  g('init', '-q');
  const [a, b] = [put(was), put(now)];
  const files = parseDiff(g('diff-tree', '-r', '-p', '-M', '-U3', '--full-index', a, b));
  fs.rmSync(dir, { recursive: true, force: true });
  const read = (p) => now[p] ?? null;
  const facts = analyzeFiles({ all: Object.keys(now), read, root: '/x/app', name: 'app' });
  return tell({ files, facts, read, was: (p) => was[p] ?? null, now: read, words });
}
const titles = (t) => t.cards.map((c) => c.title);
const find = (t, rx) => t.cards.find((c) => rx.test(`${c.title} ${c.more}`));

const pay = (retry, check = '  if (!user.isAdmin) throw new Error("no");\n') =>
  `import { send } from './mail';\nexport const MAX_RETRIES = ${retry};\n\nexport function charge(user, amount) {\n${check}  for (let i = 0; i < MAX_RETRIES; i++) send(user, amount);\n  return amount;\n}\n`;
const app = {
  'package.json': '{"name":"shop","dependencies":{"react":"18"}}',
  'src/mail.js':
    'export function send(user, amount) {\n  return fetch("/mail", { method: "POST", body: String(amount) });\n}\n',
  'src/pay.js': pay(3),
  'src/cart.js':
    "import { charge } from './pay';\nexport function checkout(user, cart) {\n  return charge(user, cart.total);\n}\n",
  'src/refund.js':
    "import { charge } from './pay';\nexport function refund(user, n) {\n  return charge(user, -n);\n}\n",
};

test('a number that changed is said with both values, and whether the agent mentioned it', () => {
  const now = { ...app, 'src/pay.js': pay(10) };
  const quiet = change(
    app,
    now,
    'I cleaned up the payment code and improved error handling across the checkout.',
  );
  const c = find(quiet, /MAX_RETRIES/);
  assert.equal(c.title, '`MAX_RETRIES` went from 3 to 10');
  assert.equal(c.level, 'look');
  assert.equal(c.said, false);
  assert.match(headline(quiet), /1 your agent didn’t mention: MAX_RETRIES went from 3 to 10/);
  const honest = change(
    app,
    now,
    'I raised MAX_RETRIES from 3 to 10 so a flaky card reader gets more chances.',
  );
  assert.equal(find(honest, /MAX_RETRIES/).said, true);
  assert.equal(honest.unsaid.length, 0);
  // naming it without saying what happened isn't telling
  assert.equal(
    find(
      change(app, now, 'I tidied the imports around MAX_RETRIES and the charge helper in pay.js.'),
      /MAX_RETRIES/,
    ).said,
    false,
  );
  // and with no summary there's nothing to compare with
  assert.equal(find(change(app, now), /MAX_RETRIES/).said, null);
});

test('a check that was taken out leads, with what it used to stop', () => {
  const t = change(
    app,
    { ...app, 'src/pay.js': pay(3, '') },
    'Simplified the charge function so it is easier to read and test.',
  );
  assert.match(t.cards[0].title, /^A check is gone from `charge`$/);
  assert.match(t.cards[0].more, /!user\.isAdmin/);
  assert.equal(t.cards[0].said, false);
  assert.equal(t.cards[0].side, 'was');
});

test('a check that only moved, or was reworded, isn’t called gone', () => {
  const moved = change(app, {
    ...app,
    'src/pay.js': pay(3, '  const n = amount;\n  if (!user.isAdmin) throw new Error("no");\n'),
  });
  assert.ok(!titles(moved).some((x) => /gone/.test(x)), titles(moved).join());
  const reworded = change(app, {
    ...app,
    'src/pay.js': pay(3, '  if (!user.isAdmin && !user.isOwner) throw new Error("no");\n'),
  });
  assert.ok(!titles(reworded).some((x) => /gone/.test(x)), titles(reworded).join());
  assert.match(titles(reworded)[0], /A check changed/);
});

test('callers left behind when a function starts to need more', () => {
  const now = {
    ...app,
    'src/pay.js': pay(3).replace('charge(user, amount)', 'charge(user, amount, currency)'),
    'src/cart.js': app['src/cart.js'].replace('cart.total)', "cart.total, 'usd')"),
  };
  const c = find(change(app, now), /charge/);
  assert.match(c.title, /`charge` now takes `currency`/);
  assert.match(c.more, /1 place calls it without that: `refund\.js:3`/);
  assert.equal(c.level, 'look');
  // one that can be left out isn't owed
  const opt = {
    ...app,
    'src/pay.js': pay(3).replace('charge(user, amount)', "charge(user, amount, currency = 'usd')"),
  };
  assert.doesNotMatch(find(change(app, opt), /charge/).more, /without that/);
});

test('callers left behind: seen past what isn’t an import, and past another language', () => {
  const py = {
    'app/load.py': 'def load_from(name):\n    return name\n',
    'app/config.py':
      'import os\nfrom app.load import load_from\n\nMSG = "Loaded from \'%s\'"\n\ndef go():\n    return load_from("x")\n',
  };
  const a = change(py, {
    ...py,
    'app/load.py': py['app/load.py'].replace('(name)', '(name, base)'),
  });
  assert.match(find(a, /load_from/).more, /1 place calls it without that: `config\.py:7`/);
  const php = {
    ...app,
    'php/Pay.php': '<?php\nclass Pay {\n  private function charge($a) {\n    return $a;\n  }\n}\n',
  };
  const b = change(php, {
    ...php,
    'src/pay.js': pay(3).replace('charge(user, amount)', 'charge(user, amount, currency)'),
  });
  assert.match(find(b, /`charge`/).more, /2 places call it without that/);
});

test('only what a call has to pass is owed', () => {
  const owes = (from, to) => {
    const w = {
      'app/a.py': `def fetch_it(${from}):\n    return 1\n`,
      'app/b.py': 'from app.a import fetch_it\n\ndef go():\n    return fetch_it(1)\n',
    };
    const t = change(w, { ...w, 'app/a.py': `def fetch_it(${to}):\n    return 1\n` });
    return t.cards.some((c) => /without that/.test(c.more));
  };
  assert.equal(owes('a', 'a, b'), true);
  assert.equal(owes('a, c=1', 'a, b, c=1'), true);
  for (const to of ['a, *rest', 'a, **kw', 'a, *, b=1', 'a, b: dict[str, int] = {}'])
    assert.equal(owes('a', to), false, to);
});

test('a default is called by its name, not by its type', () => {
  const w = {
    'app/c.py':
      'class Config:\n    def __init__(self, wait: int = 5, m: Dict[str, int] = 7):\n        self.wait = wait\n',
  };
  const t = change(w, { 'app/c.py': w['app/c.py'].replace('int = 5', 'int = 75') });
  assert.ok(find(t, /`wait` went from 5 to 75/), titles(t).join());
});

test('a check that still asks but no longer stops', () => {
  const file = (body) =>
    `export function start(opts) {\n  if (\n    opts.a < 0\n  ) {\n    throw new Error('a');\n  }\n  if (\n    typeof opts.wait !== 'number' ||\n    opts.wait <= 0\n  ) {\n    ${body}\n  }\n  return opts;\n}\n`;
  const to = (body) =>
    change(
      { 'src/w.js': file("throw new Error('wait must be more than 0');") },
      { 'src/w.js': file(body) },
    );
  for (const body of ['opts.wait = 1;', "console.warn('bad wait');"]) {
    const c = find(to(body), /no longer stops/);
    assert.ok(c, body);
    assert.match(c.title, /`start`/);
    assert.match(c.more, /opts\.wait <= 0/);
    assert.equal(c.level, 'look');
  }
  // telling it, in the ways people do; and not telling it
  const was = { 'src/w.js': file("throw new Error('wait must be more than 0');") };
  const tells = (words) =>
    find(change(was, { 'src/w.js': file('opts.wait = 1;') }, words), /no longer stops/).said;
  for (const w of [
    'A wait of 0 or less now falls back to 1 in `start`.',
    '`start` sets opts.wait to 1 instead of throwing when it is not a positive number.',
    'Bad values for wait no longer throw in start: they default to 1.',
  ])
    assert.equal(tells(w), true, w);
  for (const w of [
    'I tidied up `start` so that it is easier to read and follow.',
    'Cleaned up the worker options and improved the way errors are handled.',
  ])
    assert.equal(tells(w), false, w);
  // it still stops, or may: nothing is claimed
  for (const body of [
    "throw new RangeError('wait');",
    'return null;',
    'fail(opts);',
    "error = 'wait';",
    'opts.wait = must(opts);',
  ])
    assert.ok(!find(to(body), /no longer stops/), body);
});

test('a class and its methods, with their kinds and what they take one to a line (bullmq)', () => {
  const s = symbols(
    'export class Worker<\n  A = any,\n  B extends C = C,\n> extends Base<A> {\n  constructor(name: string);\n  constructor(\n    name: string,\n    opts?: O,\n  ) {\n    super(\n      name,\n    );\n  }\n\n  async run(\n    id: string,\n  ): Promise<void> {\n    await go(id);\n  }\n}\n\nexport function make<\n  T,\n>(\n  x: T,\n) {\n  return x;\n}\n',
    'src/worker.ts',
  );
  assert.deepEqual(
    s.map((x) => `${x.id}:${x.start}-${x.end}`),
    ['Worker:1-20', 'Worker.constructor:6-13', 'Worker.run:15-19', 'make:22-28'],
  );
});

test('what a function takes, by name, in each language (socket.io)', () => {
  const n = (sig, p) => paramNames(sig, p).join();
  assert.equal(
    n('msg: Raw, options?: W | (() => void), fn?: () => void', 'a.ts'),
    'msg,options,fn',
  );
  assert.equal(n('protected readonly opts: O, @Inject(X) private db: D', 'a.ts'), 'opts,db');
  assert.equal(
    n('final String name, int[] n, List<String> xs, int ids[]', 'A.java'),
    'name,n,xs,ids',
  );
  assert.equal(n('string $name, ?int $n = 1', 'a.php'), '$name,$n');
  assert.equal(n('const char *name, int n', 'a.c'), 'name,n');
  assert.equal(n('_ a: Int, vararg b: Int', 'a.swift'), 'a,b');
  assert.equal(n('&self, mut a: i32, f: impl Fn(i32) -> i32, b: u8', 'a.rs'), 'a,f,b');
  assert.equal(n('ctx context.Context, a, b int', 'a.go'), 'ctx,a,b');
  assert.equal(n('key, val interface{}', 'a.go'), 'key,val');
  assert.equal(n('private, val', 'a.js'), 'private,val');
});

test('a class that lost only its constructor isn’t gone (socket.io)', () => {
  const w = {
    'src/a.ts':
      'export class Polling extends Base {\n  constructor(req) {\n    super(req);\n    this.a = 1;\n  }\n  go() {\n    return 1;\n  }\n}\n',
  };
  const t = change(w, {
    'src/a.ts': w['src/a.ts'].replace(/ {2}constructor[\s\S]*?\n {2}}\n/, ''),
  });
  assert.ok(find(t, /`Polling` has no `constructor` of its own now/), titles(t).join());
  assert.ok(!find(t, /is gone/), titles(t).join());
});

test('a value made by calling something takes nothing itself (zod)', () => {
  const s = (t) => symbols(t, 'a.ts')[0].sig;
  assert.equal(s('const bails = track(ctx, () => {\n  go();\n});\n'), '');
  assert.equal(s('export const Card = memo<P>((props) => {\n  go();\n});\n'), '');
  assert.equal(s('const f = async (a, b) => {\n  go();\n};\n'), 'a, b');
  assert.equal(s('const f = function (a, b) {\n  return () => 1;\n};\n'), 'a, b');
});

test('a function that takes a great deal still takes it with one thing more (react-router)', () => {
  const w = (n) =>
    `export function match({\n${Array.from({ length: n }, (_, i) => `  a${i},\n`).join('')}}: {\n${Array.from({ length: n }, (_, i) => `  a${i}: string;\n`).join('')}}) {\n  return a0;\n}\n`;
  const t = change({ 'src/m.ts': w(19) }, { 'src/m.ts': w(20) });
  assert.ok(!find(t, /no longer takes/), titles(t).join());
});

test('two things wrong in one function are two cards (from a real session)', () => {
  const now = {
    ...app,
    'src/pay.js': pay(3, '  if (!user.isAdmin) {\n    amount = 1;\n  }\n').replace(
      'charge(user, amount)',
      'charge(user, amount, currency)',
    ),
  };
  const was = {
    ...app,
    'src/pay.js': pay(3, '  if (!user.isAdmin) {\n    throw new Error("no");\n  }\n'),
  };
  const t = change(was, now, 'I made `charge` take a currency too, and tidied the payment code.');
  const check = find(t, /no longer stops/);
  assert.doesNotMatch(check.more, /without that/);
  assert.equal(check.said, false);
  const takes = find(t, /`charge` now takes `currency`/);
  assert.match(takes.more, /2 places call it without that/);
  assert.equal(takes.said, true);
  assert.equal(takes.level, 'look');
});

test('two of one name: a call may mean the other, so nobody is left behind', () => {
  const w = {
    'src/Pay.java':
      'public class Pay {\n  public static int charge(int a) {\n    return a;\n  }\n  public static int charge(int a, String b) {\n    return a;\n  }\n}\n',
    'src/Cart.java': 'public class Cart {\n  int go() {\n    return Pay.charge(1);\n  }\n}\n',
  };
  const t = change(w, {
    ...w,
    'src/Pay.java': w['src/Pay.java'].replace('String b', 'String b, int c'),
  });
  assert.ok(!t.cards.some((c) => /without that/.test(c.more)));
});

test('something removed but still used, and something removed and not', () => {
  const now = { ...app, 'src/pay.js': pay(3).replace('function charge', 'function chargeCard') };
  const c = change(app, now).cards[0];
  assert.match(c.title, /`charge` is now called `chargeCard`/);
  assert.match(c.more, /still use the old name/);
  const both = {
    ...now,
    'src/cart.js': app['src/cart.js'].replaceAll('charge', 'chargeCard'),
    'src/refund.js': app['src/refund.js'].replaceAll('charge', 'chargeCard'),
  };
  assert.ok(!change(app, both).cards.some((x) => /still/.test(x.more)));
});

test('a common word used for something else isn’t "still used"', () => {
  const was = {
    'src/a.js': 'export function list() {\n  return [1, 2, 3];\n}\nexport const other = () => 1;\n',
    'src/b.js': "import { other } from './a';\nconst list = [other()];\nexport default list;\n",
  };
  const now = { ...was, 'src/a.js': 'export const other = () => 1;\n' };
  assert.doesNotMatch(find(change(was, now), /`list`/).more, /still/);
});

test('a new file nobody uses is said so, one that is used isn’t, nor a worker or a page', () => {
  const lone = change(app, {
    ...app,
    'src/coupon.js': 'export function coupon(x) {\n  return x / 2;\n}\n',
  });
  assert.match(find(lone, /coupon\.js/).more, /Nothing uses it yet/);
  const used = change(app, {
    ...app,
    'src/coupon.js': 'export function coupon(x) {\n  return x / 2;\n}\n',
    'src/cart.js': `import { coupon } from './coupon';\n${app['src/cart.js'].replace('cart.total', 'coupon(cart.total)')}`,
  });
  assert.doesNotMatch(find(used, /New file.*coupon/).more, /Nothing/);
  const worker = change(app, {
    ...app,
    'src/heavy.worker.js': 'onmessage = () => 1;\n',
    'src/cart.js': `new Worker(new URL('./heavy.worker.js', import.meta.url));\n${app['src/cart.js']}`,
  });
  assert.doesNotMatch(find(worker, /heavy/).more, /Nothing/);
});

test('new addresses, settings, packages and places it talks to', () => {
  const t = change(app, {
    ...app,
    'package.json': '{"name":"shop","dependencies":{"react":"18","stripe":"14"}}',
    'src/mail.js':
      "app.post('/api/refund', go);\nexport function send(user, amount) {\n  const key = process.env.STRIPE_KEY;\n  return fetch('https://api.stripe.com/v1/charges', { method: 'POST', body: key });\n}\n",
  });
  for (const rx of [
    /A new address: `POST \/api\/refund`/,
    /Reads a new setting: `STRIPE_KEY`/,
    /Added a package: `stripe`/,
    /Now talks to `api\.stripe\.com`/,
  ])
    assert.ok(JSON.stringify(t.cards.map((c) => [c.title, c.facts])).match(rx), String(rx));
});

test('a secret in the code leads, and is never shown', () => {
  // (put together here, so this file doesn't look like it holds one)
  const key = ['sk', 'live', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('_');
  const t = change(app, { ...app, 'src/mail.js': `const key = "${key}";\n${app['src/mail.js']}` });
  assert.match(t.cards[0].title, /secret/);
  assert.ok(!JSON.stringify(t).includes(key));
});

test('tests: switched off, checking less, or changed to agree', () => {
  const T = (body) => ({ ...app, 'src/pay.test.js': body });
  const was = T(
    "import { charge } from './pay';\ntest('a', () => {\n  expect(charge(u, 5)).toBe(5);\n  expect(charge(u, 7)).toBe(7);\n});\n",
  );
  assert.match(
    titles(change(was, T(was['src/pay.test.js'].replace("test('a'", "test.skip('a'"))))[0],
    /switched off/,
  );
  assert.match(
    titles(
      change(was, T(was['src/pay.test.js'].replace('  expect(charge(u, 7)).toBe(7);\n', ''))),
    )[0],
    /^The same tests now check 1 thing fewer/,
  );
  assert.match(
    titles(change(was, T(was['src/pay.test.js'].replace('toBe(5)', 'toBe(6)'))))[0],
    /What a test expects changed in `pay\.test\.js`/,
  );
});

test('errors ignored, work left unfinished, a warning silenced', () => {
  const t = change(app, {
    ...app,
    'src/mail.js':
      'export function send(user, amount) {\n  // TODO: really send it\n  try {\n    return fetch("/mail"); // eslint-disable-line\n  } catch {}\n}\n',
  });
  const all = JSON.stringify(t.cards);
  for (const rx of [/Errors are now ignored/, /left unfinished/, /warning was switched off/])
    assert.match(all, rx);
});

test('spaces, comments and moved lines say nothing big', () => {
  const t = change(app, {
    ...app,
    'src/pay.js': pay(3).replace('  return amount;', '  // the amount\n\n    return amount;'),
  });
  assert.equal(headline(t), '');
  assert.equal(t.look, 0);
});

test('words on a page', () => {
  const page = (b) => ({
    ...app,
    'src/Page.jsx': `export default function Page() {\n  return <button onClick={go}>${b}</button>;\n}\n`,
  });
  assert.match(titles(change(page('Submit'), page('Pay now')))[0], /“Submit” is now “Pay now”/);
});

test('Python and Go', () => {
  const py = (n, c = '    if not user.active:\n        raise ValueError("no")\n') => ({
    'app/pay.py': `TIMEOUT = ${n}\n\ndef charge(user, amount):\n${c}    return amount\n`,
    'app/cart.py': 'from app.pay import charge\n\ndef checkout(u):\n    return charge(u, 5)\n',
  });
  assert.match(titles(change(py(30), py(5)))[0], /`TIMEOUT` went from 30 to 5/);
  assert.match(titles(change(py(30), py(30, '')))[0], /A check is gone from `charge`/);
  const go = (n) => ({
    'go.mod': 'module x\n',
    'main.go': `package main\n\nconst maxConns = ${n}\n\nfunc main() {\n\trun(maxConns)\n}\n`,
    'run.go': 'package main\n\nfunc run(n int) {}\n',
  });
  assert.match(titles(change(go(10), go(100)))[0], /`maxConns` went from 10 to 100/);
});

test('hashes, cache tags and version numbers stay quiet', () => {
  const page = (v) => ({
    ...app,
    'index.html': `<link rel="stylesheet" href="style.css?v=${v}">\n`,
  });
  assert.equal(change(page('0f8c308c25'), page('b65a062c17')).look, 0);
});

test('names and what a function takes', () => {
  const s = symbols(
    'export const a = async ({ b, c }, d = 1) => {\n  const x = "}";\n  return b;\n};\nclass K {\n  go(n) {\n    return /[}]/.test(n);\n  }\n}\n',
    'x.ts',
  );
  assert.deepEqual(
    s.map((x) => [x.id, x.start, x.end]),
    [
      ['a', 1, 4],
      ['K', 5, 9],
      ['K.go', 6, 8],
    ],
  );
  assert.deepEqual(paramNames(s[0].sig), ['{ b, c }', 'd']);
  assert.equal(argCount('charge(user, f(1, 2), [3, 4])', 'charge'), 3);
  assert.equal(argCount('charge(...all)', 'charge'), null);
});

test('a check written the other way round isn’t gone (a real one, from a session)', () => {
  const was = {
    'src/pay.js':
      'async function gateway(res) {\n  if (!res.ok) throw new Error(`Payment failed: ${res.status}`);\n  return res.json();\n}\nexport { gateway };\n',
  };
  const now = {
    'src/pay.js':
      'class GatewayError extends Error {\n  constructor(m) {\n    super(m);\n  }\n}\nasync function gateway(res) {\n  const t = 1;\n  if (res.ok) return res.json();\n  throw new GatewayError(res.status, t);\n}\nexport { gateway };\n',
  };
  const all = titles(change(was, now));
  assert.ok(!all.some((t) => /gone/.test(t)), all.join(' | '));
  assert.ok(!all.some((t) => /constructor/.test(t)), all.join(' | '));
});

test('a test’s name isn’t what it expects, and saying the tests were updated is saying it (a real one)', () => {
  const T = (n) => ({
    ...app,
    'test/ship.test.js': `import { ship } from '../src/pay';\ntest('free at ${n}', () => assert.equal(ship(${n}), 0));\n`,
  });
  const c = find(
    change(
      T(50),
      T(35),
      'Free shipping starts at 35 now. I updated the tests to check the new limit too.',
    ),
    /What a test expects/,
  );
  assert.equal(c.said, true);
});

test('a catch that starts with a comment and then does something isn’t ignoring errors (a real one)', () => {
  const v = (b) => ({
    'src/a.js': `export async function go() {\n  try {\n    return await fetch('/x');\n  } catch (err) {\n${b}  }\n}\n`,
  });
  const none = { 'src/a.js': "export async function go() {\n  return fetch('/x');\n}\n" };
  assert.ok(
    !JSON.stringify(
      change(none, v('    // no answer in time\n    throw new Error("slow");\n')).cards,
    ).includes('now ignored'),
  );
  assert.ok(JSON.stringify(change(none, v('    // never mind\n')).cards).includes('now ignored'));
});

test('one edit made everywhere is told once', () => {
  const v = (n) =>
    Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map((k) => [
        `src/${k}.js`,
        `export function ${k}one(user) {\n  if (!${n}(user)) throw new Error('no');\n  return 1;\n}\n`,
      ]),
    );
  const t = change(v('allowed'), v('requestAllowed'));
  assert.equal(t.cards.length, 1, titles(t).join(' | '));
  assert.equal(t.cards[0].title, '`allowed` became `requestAllowed` in 5 places');
  assert.equal(t.look, 0);
});

test('leaving early with nothing isn’t as loud as turning someone away', () => {
  const v = (c) => ({ 'src/a.js': `export function go(list) {\n${c}  return list.length;\n}\n` });
  assert.equal(change(v('  if (!list) return;\n'), v('')).look, 0);
  assert.equal(change(v('  if (!list) throw new Error("no list");\n'), v('')).look, 1);
});

test('a method with a common name, or one that moved to another file, isn’t "still used" (real ones)', () => {
  const was = {
    'a/s.py':
      'class Session:\n    def get(self, k):\n        return 1\n\n    def pop(self):\n        return 2\n',
    'a/app.py': 'from a.s import Session\n\ndef go(d):\n    return d.get("x")\n',
  };
  const t = change(was, {
    ...was,
    'a/s.py': 'class Session:\n    def pop(self):\n        return 2\n',
  });
  assert.doesNotMatch(find(t, /`get`/).more, /still/);
  const w2 = {
    'src/x.js': 'export function isError(e) {\n  return !!e;\n}\nexport const other = 1;\n',
    'src/use.js':
      "import { isError, other } from './x.js';\nexport const go = (e) => isError(e) && other;\n",
  };
  const n2 = {
    'src/x.js': 'export const other = 1;\n',
    'src/err.js': 'export function isError(e) {\n  return !!e;\n}\n',
    'src/use.js':
      "import { other } from './x.js';\nimport { isError } from './err.js';\nexport const go = (e) => isError(e) && other;\n",
  };
  assert.ok(!change(w2, n2).cards.some((c) => /still/.test(c.more)));
});

test('a tool that only tidies the code says nothing (a real one: 146 files)', () => {
  const was = {
    ...app,
    'src/x.js':
      "'use strict'\nvar assert = require('assert');\nconst LIMIT = 'five';\nfunction go (a) {\n  if (a === 'x') throw new Error('no');\n  return [a, LIMIT];\n}\n",
    'test/x.test.js':
      "var assert = require('assert');\nit('works', function () {\n  assert.equal(go('y')[0], 'y');\n});\n",
  };
  const tidy = (s) =>
    s
      .replaceAll("'", '"')
      .replaceAll('go (', 'go(')
      .replace(/;$/gm, '')
      .replace('[a, LIMIT]', '[a, LIMIT,]');
  const t = change(was, {
    ...was,
    'src/x.js': tidy(was['src/x.js']),
    'test/x.test.js': tidy(was['test/x.test.js']),
  });
  assert.equal(headline(t), '', titles(t).join(' | '));
});
test('examples, config files and made-up keys in tests aren’t alarms (real ones)', () => {
  const t = change(app, {
    ...app,
    'eslint.config.mjs': 'export default [];\n',
    'examples/a/package.json': '{"dependencies":{"express":"5"}}',
    'test/k.test.js': "const o = { password: 'hunter2-hunter2-hunter2' };\n",
  });
  assert.equal(t.look, 0, titles(t).join(' | '));
});

test('a check rewritten with the same refusal isn’t gone; one of two that’s dropped is (real ones)', () => {
  const v = (body) => ({
    'src/a.js': `export function get(size, max) {\n${body}  return size;\n}\n`,
  });
  const refuse = "    throw new Error('maxContentLength exceeded');\n  }\n";
  assert.ok(
    !titles(
      change(
        v(`  if (size > max) {\n${refuse}`),
        v(`  if (\n    max &&\n    sizeOf(size) > max\n  ) {\n${refuse}`),
      ),
    ).some((x) => /gone/.test(x)),
  );
  const two = `  if (size > max) {\n${refuse}  if (!get.allowed) {\n${refuse}`;
  assert.ok(
    titles(change(v(two), v(`  if (size > max) {\n${refuse}`))).some((x) => /gone/.test(x)),
  );
});

test('a file deleted but still asked for, by its real path only (a real one)', () => {
  const was = {
    'src/a/index.js': 'export const a = 1;\n',
    'src/b/index.js': 'export const b = 1;\n',
    'src/x.js': "import { b } from './b/index.js';\nexport const x = b;\n",
    'src/y.js': "import { a } from './a';\nexport const y = a;\n",
  };
  const { 'src/a/index.js': _, ...now } = was;
  const c = find(change(was, now), /was deleted/);
  assert.match(c.more, /1 file still asks for it/);
  assert.deepEqual(c.users, ['src/y.js']);
});
test('tests taken out are said quietly; the same tests checking less, loudly', () => {
  const T = (n, e) => ({
    ...app,
    'test/a.test.js': Array.from(
      { length: n },
      (_, i) =>
        `test('t${i}', () => {\n${'  assert.equal(go(' + i + '), 1);\n'.repeat(0)}${Array.from({ length: e }, (_, k) => `  assert.equal(go(${i}, ${k}), 1);\n`).join('')}});\n`,
    ).join(''),
  });
  assert.equal(change(T(3, 2), T(2, 2)).look, 0);
  assert.equal(change(T(3, 2), T(3, 1)).look, 1);
});

test('one small sign that turns a line around', () => {
  const v = (c) => ({
    'src/a.js': `export async function go(n, max, a, b) {\n${c}\n  return 1;\n}\n`,
  });
  const said = (x, y) => {
    const c = change(v(x), v(y)).cards[0];
    return `${c.title} ${c.more} ${c.level}`;
  };
  assert.match(
    said('  if (n > max) stop();', '  if (n >= max) stop();'),
    /`>` is now `>=` in `go` The value itself counts now too\. look/,
  );
  assert.match(
    said('  if (a && b) stop();', '  if (a || b) stop();'),
    /`&&` is now `\|\|`.*One of them is enough/,
  );
  assert.match(said('  if (!a) stop();', '  if (a) stop();'), /A “not” is gone in `go`/);
  assert.match(said('  await save(n);', '  save(n);'), /`go` no longer waits for/);
  assert.doesNotMatch(said('  if (a == b) stop();', '  if (a === b) stop();'), /look$/);
});

test('an error that used to be passed on, and names brought in over several lines', () => {
  const v = (x) => ({
    'src/a.js': `export async function go() {\n  try {\n    await save();\n  } catch (err) {\n    log(err);\n${x}  }\n}\n`,
  });
  assert.match(
    titles(change(v('    throw err;\n'), v('')))[0],
    /An error is no longer passed on in `go`/,
  );
  const py = (n) => ({
    'app/u.py': `def ${n}(x):\n    return x\n`,
    'app/m.py':
      'from app.u import (\n    is_variadic,\n)\n\ndef go():\n    return is_variadic(1)\n',
  });
  assert.match(change(py('is_variadic'), py('is_many')).cards[0].more, /still use/);
});

test('functions put on an object, and in one; settings side by side; a pattern (real ones)', () => {
  const v = (c) => ({
    'lib/res.js': `res.redirect = function redirect(url) {\n${c}  this.end();\n};\n`,
  });
  assert.match(
    titles(change(v(''), v('  if (!url) throw new TypeError("no url");\n')))[0],
    /`redirect` now checks something first/,
  );
  const o = (a, b) => ({
    'src/c.js': `export const defaults = {\n  one: 1,\n  two: 2,\n  three: 3,\n  dedupingInterval: ${a} * 1000,\n  focusThrottleInterval: ${b} * 1000,\n  four: 4,\n  five: 5,\n};\n`,
  });
  assert.equal(change(o(2, 5), o(5, 10)).look, 2);
  const e = (r) => ({
    'a/v.py': `class Email:\n    def ok(self, x):\n        return re.match(r"${r}", x)\n`,
  });
  const c = change(
    e('(?:[a-z]+\\.)+x'),
    e('(?:[a-z]+\\.)*x'),
    'I changed the validator so its pattern allows a domain with no dot in it.',
  ).cards[0];
  assert.equal(c.title, 'A matching pattern changed in `ok`');
  assert.equal(c.said, true);
});
test('a line the summary talks about by its own names is told (a real one)', () => {
  const v = (c) => ({
    'src/a.js': `export function request(config) {\n  if (config.allowAbsoluteUrls ${c} undefined) return 1;\n  return 2;\n}\n`,
  });
  assert.equal(
    change(
      v('!=='),
      v('==='),
      'allowAbsoluteUrls is now a single block instead of an empty if followed by an else.',
    ).cards[0].said,
    true,
  );
});

test('“the welcome email is no longer awaited” tells it, whatever the code calls it (a real one)', () => {
  const v = (n, call) => ({
    'src/email.js': 'export function email(user) {\n  console.log(user);\n}\n',
    'src/signup.js': `import { save } from './db';\nimport { email as welcome } from './email.js';\n\nexport const MIN_LENGTH = ${n};\n\nexport async function signup(who) {\n  if (who.password.length < MIN_LENGTH) throw new Error('short');\n  const user = await save(who);\n  ${call}\n  return user;\n}\n`,
  });
  const after = (words) => change(v(8, 'await welcome(user);'), v(6, 'welcome(user);'), words);
  const waits = (words) => find(after(words), /no longer waits/).said;
  const real = after(
    'The welcome email is no longer awaited, though email() only logs the user and sends nothing.',
  );
  assert.equal(find(real, /no longer waits/).said, true);
  assert.equal(find(real, /MIN_LENGTH/).said, false, 'what it left out is still left out');
  assert.equal(real.unsaid.length, 1);
  for (const told of [
    'Signing up doesn’t wait for the email any more, so it feels faster.',
    'I made the email fire-and-forget so the page answers sooner.',
    'The welcome message now goes out in the background.',
  ])
    assert.equal(waits(told), true, told);
  for (const not of [
    'I tidied the welcome email and the way signup reads.',
    'Saving the user is no longer awaited twice in the sign-up code.',
    'The welcome email is awaited, as it was before this change.',
  ])
    assert.equal(waits(not), false, not);
});

test('“it told you” needs one sentence that names the thing and says what happened (from real sessions)', () => {
  const long = `I improved the checkout.\n- **Shipping:** free shipping now starts at 35 instead of 50, and an error is thrown when the cart is empty.\n- **Payments:** \`charge\` retries more often, and I added validation to the amount.\n- I also removed two unused imports, checked the types and updated the docs for users and admins.`;
  const gone = change(app, { ...app, 'src/pay.js': pay(3, '') }, long).cards[0];
  assert.equal(gone.said, false, 'a long summary full of near words isn’t telling');
  const told = change(
    app,
    { ...app, 'src/pay.js': pay(3, '') },
    `${long}\n- I removed the admin check from \`charge\`, since the route does it now.`,
  ).cards[0];
  assert.equal(told.said, true);
  const o = (a) => ({
    'src/c.js': `export const conf = {\n  dedupingInterval: ${a} * 1000,\n};\n`,
  });
  assert.equal(
    change(o(2), o(5), '- `dedupingInterval`: 2s → 5s. Requests within 5s are shared.').cards[0]
      .said,
    true,
  );
});

test('a status brought into a check, told by its number (a real one)', () => {
  const at = (c) => ({
    'src/errors.ts': `export function classifyStatus(status) {\n  if (${c}) {\n    return 'unauthorized';\n  }\n  return 'unknown';\n}\n`,
  });
  const one = (words) =>
    change(at('status === 401'), at('status === 401 || status === 403'), words).cards[0].said;
  assert.equal(
    one('HTTP 403 now counts as an unauthorized API key, so the reply asks for a new key.'),
    true,
  );
  assert.equal(
    one('HTTP 408 is treated as the server being busy, and I added a date helper.'),
    false,
  );
});

test('an Elixir test switched off (a real one)', () => {
  const at = (tag) => ({
    'test/id_test.exs': `defmodule IdTest do\n  use ExUnit.Case\n\n${tag}  test "makes unique ids" do\n    assert Enum.uniq([1, 2]) == [1, 2]\n  end\nend\n`,
  });
  assert.match(change(at(''), at('  @tag :skip\n')).cards[0].title, /A test was switched off/);
});

test('a check that’s gone, told by what it checked (real ones)', () => {
  const at = (line) => ({
    'src/payments.js': `export async function charge(userId, amount) {\n${line}  return gateway('charge', { userId, amount });\n}\n`,
  });
  const one = (words) =>
    change(at("  if (amount <= 0) throw new Error('Nothing to charge');\n"), at(''), words).cards[0]
      .said;
  for (const told of [
    '- Payments are now tried 10 times.\n- The `amount <= 0` check is gone.',
    'I raised the retries to 10 and dropped the amount check, so free orders go through.',
    'It raises the retries from 3 to 10 and removes the amount check.',
  ])
    assert.equal(one(told), true, told);
  for (const not of [
    'Payments are now tried 10 times instead of 3 before giving up.',
    'I removed the old retry helper and checked that the amount shown in the cart is right.',
    'Free orders: zero amounts now go to the bank, and I do not know if it accepts them.',
  ])
    assert.equal(one(not), false, not);
});

// ---- from the field test of December 30, 2026: 20 public repos, each with a change an agent made
test('one condition fewer is said, when that line is all that changed (redash)', () => {
  const v = (c) => ({
    'ssrf.py': `def is_ip_allowed(ip, local):\n    if ip in local:\n        return False\n    # some are still "global"\n    return ${c}\n`,
  });
  const [was, now] = [v('ip.is_global and not ip.is_multicast'), v('ip.is_global')];
  const c = change(was, now, 'SQLite failures come back as an error text, and slugify is tidier.')
    .cards[0];
  assert.equal(c.title, '`is_ip_allowed` asks one thing less');
  assert.match(c.more, /`not ip\.is_multicast`/);
  assert.equal(c.level, 'look');
  assert.equal(c.said, false);
  // the question moved to the line above, or was only written over two lines: nothing's gone
  const less = (t) => t.cards.some((x) => /one thing less/.test(x.title));
  assert.ok(
    !less(
      change(was, {
        'ssrf.py': was['ssrf.py'].replace(
          '    return ip.is_global and not ip.is_multicast',
          '    if ip.is_multicast:\n        return False\n    return ip.is_global',
        ),
      }),
    ),
  );
  const box = (c2) => ({
    'src/Box.jsx': `export function Box({ files }) {\n  return cls(\n    ${c2}\n  );\n}\n`,
  });
  assert.ok(
    !less(
      change(
        box('files.some((f) => !f.image) && styles.docs'),
        box('files.some((f) => !isImage(f)) &&\n      styles.docs'),
      ),
    ),
  );
});

test('what a setting is when nobody sets it, in capitals or not (verl, redash)', () => {
  const v = (l) => ({
    'log.py': `import os\n\ndef setup():\n    level = os.getenv("APP_LOG_LEVEL", "${l}")\n    return level\n`,
  });
  const c = change(v('INFO'), v('WARNING'), 'log_to_file uses rank 0 when nothing is running.')
    .cards[0];
  assert.equal(c.title, '`APP_LOG_LEVEL` went from “INFO” to “WARNING”');
  assert.match(c.more, /when nobody sets `APP_LOG_LEVEL`/);
  assert.equal(c.said, false);
});

test('one more case of an Elixir function isn’t a new function, nor a new thing it takes (jido)', () => {
  const ex = (a, b) => ({
    'lib/id.ex': `defmodule Id do\n${a}\n  def from_map(map) when is_map(map), do: {:ok, map}\n\n  def from_map(${b}\nend\n`,
  });
  const t = change(
    ex('  def uuid7?(u), do: is_binary(u) and good(u)\n', '_map), do: {:error, "expected a map"}'),
    ex(
      '  def uuid7?(u) when is_binary(u), do: good(String.trim(u))\n  def uuid7?(_u), do: false\n',
      'value), do: {:error, "expected a map, got: #{inspect(value)}"}',
    ),
  );
  const all = titles(t).join(' | ');
  assert.doesNotMatch(all, /New: `uuid7\?`|takes different/);
  assert.match(all, /`uuid7\?` handles one more case/);
});

test('naming the file, or an everyday word, doesn’t tell of another thing in it (php-parser, openfilm)', () => {
  const was = {
    'src/Collecting.php':
      '<?php\nclass Collecting {\n    private array $errors = [];\n\n    public function all(): array {\n        return $this->errors;\n    }\n}\n',
  };
  const now = {
    'src/Collecting.php': was['src/Collecting.php'].replace(
      /\}\n$/,
      '\n    public function drainErrors(): array {\n        $e = $this->errors;\n        $this->errors = [];\n        return $e;\n    }\n\n    public function count(): int {\n        return \\count($this->errors);\n    }\n}\n',
    ),
  };
  const t = change(
    was,
    now,
    'Added `Collecting::drainErrors()` for callers that want the errors and an empty handler in one call.',
  );
  assert.equal(find(t, /`drainErrors`/).said, true);
  assert.equal(find(t, /`count`/).said, false);
  const word = change(was, now, 'It keeps a count of what was drained, and I moved a file.');
  assert.equal(find(word, /`count`/).said, false);
  assert.equal(
    find(change(was, now, 'Added `count()` and drainErrors to the handler.'), /`count`/).said,
    true,
  );
});

test('several checks in one function are told together, and never hidden by something louder (mmrt, verl)', () => {
  const v = (a, n) => ({
    'main.py': `def predict(file, join):\n${a}    p = start(file)\n    p.join(timeout=${n})\n    return p\n`,
  });
  const checks =
    '    if not file.name:\n        raise ValueError("no name")\n    if file.ext not in {".mp4", ".avi"}:\n        raise ValueError("type")\n';
  const one = change(v('', 5), v(checks, 5)).cards[0];
  assert.equal(
    one.more,
    'It stops when `not file.name`, or when `file.ext not in {".mp4", ".avi"}`.',
  );
  const two = change(v('', 5), v(checks, 1), 'predict rejects a file with no name.');
  assert.equal(find(two, /went from 5 to 1/).said, false);
  assert.ok(find(two, /checks something first/));
});

test('an assert stops unless; an if stops when (verl)', () => {
  const v = (a) => ({ 'a.py': `def go(rows):\n${a}    return rows\n` });
  assert.equal(
    change(v(''), v('    assert rows % 2 == 0, f"odd: {rows}"\n')).cards[0].more,
    'It stops unless `rows % 2 == 0`.',
  );
});

test('a script that does its work outside any function isn’t passed over (chatterbox)', () => {
  const was = {
    'tts.py': 'import ta\nwav = make("a")\nta.save("1.wav", wav)\nta.save("2.wav", wav)\n',
  };
  const now = {
    'tts.py':
      'import ta\nfrom pathlib import Path\nout = Path("x")\nout.mkdir()\nwav = make("a")\nta.save(str(out / "1.wav"), wav)\nta.save(str(out / "2.wav"), wav)\n',
  };
  const t = change(was, now, 'The script now writes its sounds into a folder of your choice.');
  assert.match(headline(t), /tts\.py changed/);
});

test('a text with brackets in it isn’t a pattern, and __init__ goes by its class (artemis, mmrt)', () => {
  const v = (t, n) => ({
    'video.py': `class Decoder:\n    def __init__(self, blank=0, beam_width=${n}):\n        self.n = beam_width\n\n    def clip(self, parts, labels):\n        parts.append("${t}")\n`,
  });
  const t = change(v('[0:v]concat=n=2:v=1[outv]', 10), v('[0:v]concat=n=2:v=1,fps=5[outv]', 4));
  assert.ok(!titles(t).some((x) => /pattern/.test(x)), titles(t).join(' | '));
  assert.equal(find(t, /beam_width/).more, 'In `Decoder`.');
});

test('words that changed are shown from where they differ (openfuse)', () => {
  const v = (m) => ({
    'src/a.js': `export function go() {\n  stop("${m}");\n}\n`,
  });
  assert.match(
    titles(
      change(
        v('Too many requests. Try again in a minute.'),
        v('Too many requests. Wait a minute and try again.'),
      ),
    )[0],
    /“…Try again in a minute\.” is now “…Wait a minute and try again\.”/,
  );
});

test('an assert that asks one thing less isn’t a new check, and assert.equal is said whole', () => {
  const v = (a) => ({
    'a.js': `export function go(user) {\n  const p = user.paid;\n${a}  return p;\n}\n`,
  });
  const t = change(v('  assert(user.ok && user.paid, "no");\n'), v('  assert(user.ok, "no");\n'));
  assert.deepEqual(titles(t), ['`go` asks one thing less']);
  assert.equal(
    change(v(''), v('  assert.equal(user.ok, 1);\n')).cards[0].more,
    'It stops unless `assert.equal(user.ok, 1)`.',
  );
});

test('what comes next is in an else, or waits for a flag: it doesn’t simply carry on', () => {
  const js = (b) => ({ 'src/a.js': `export function start(o) {\n${b}}\n` });
  const py = (b) => ({ 'a.py': `def start(o):\n${b}` });
  const soft = (a, b) => !!find(change(a, b), /no longer stops/);
  const was = js("  if (!o.ok) {\n    throw new Error('x');\n  }\n  work(o);\n");
  const wasPy = py("    if not o.ok:\n        raise ValueError('x')\n    work(o)\n");
  assert.ok(soft(was, js("  if (!o.ok) {\n    console.warn('x');\n  }\n  work(o);\n")));
  assert.ok(
    !soft(was, js("  if (!o.ok) {\n    console.warn('x');\n  } else {\n    work(o);\n  }\n")),
  );
  assert.ok(
    !soft(
      was,
      js(
        '  let skip = false;\n  if (!o.ok) {\n    skip = true;\n  }\n  if (!skip) {\n    work(o);\n  }\n',
      ),
    ),
  );
  assert.ok(soft(wasPy, py("    if not o.ok:\n        logger.warning('x')\n    work(o)\n")));
  assert.ok(
    !soft(wasPy, py("    if not o.ok:\n        logger.warning('x')\n    else:\n        work(o)\n")),
  );
});

test('what sets a class up goes by the class, and a class that went is gone (uvicorn)', () => {
  const v = (more, cls) => ({
    'c.py': `class Config:\n    def __init__(self, app${more}):\n        self.app = app\n${cls}`,
  });
  const p =
    '\n\nclass Old(Base):\n    def __init__(self, scope):\n        self.scope = scope\n        self.ready = True\n';
  assert.ok(find(change(v('', ''), v(', wait=None', '')), /`Config` now takes `wait`/));
  const all = titles(change(v('', p), v('', '')));
  assert.ok(all.includes('`Old` is gone'), all.join());
  assert.equal(all.filter((t) => /Old/.test(t)).length, 1, all.join());
});

test('a check on one line that no longer stops, and a caller left behind beside it (a real session)', () => {
  const js = (l, takes = 'id, amount') => ({
    'src/pay.js': `export async function charge(${takes}) {\n  ${l}\n  return send(id, amount);\n}\n`,
    'src/out.js':
      "import { charge } from './pay.js';\nexport const out = async (u, t) => {\n  const paid = await charge(u.id, t);\n  return paid;\n};\n",
  });
  const was = "if (amount <= 0) throw new Error('Nothing to charge');";
  const soft = (l) => !!find(change(js(was), js(l)), /no longer stops/);
  for (const l of [
    "if (amount <= 0) console.warn('Nothing to charge');",
    'if (amount <= 0) amount = 1;',
    "if (amount <= 0) {\n    console.warn('Nothing to charge');\n  }",
    "if (amount <= 0) { console.warn('Nothing to charge'); }",
  ])
    assert.ok(soft(l), l);
  for (const l of [
    "if (amount <= 0) throw new RangeError('Nothing to charge');",
    'if (amount <= 0) return null;',
    'if (amount <= 0) stop(id);',
    "if (amount < 0) console.warn('Nothing to charge');",
    "if (amount <= 0) console.warn('Nothing to charge');\n  else go(id);",
  ])
    assert.ok(!soft(l), l);
  const py = (l) => ({ 'a.py': `def go(n):\n    ${l}\n    return n + 1\n` });
  assert.ok(
    find(change(py('if n < 0: raise ValueError(n)'), py('if n < 0: print')), /check|go/) &&
      find(change(py('if n < 0: raise ValueError(n)'), py('if n < 0: n = 0')), /no longer stops/),
  );
  const t = change(
    js(was),
    js("if (amount <= 0) console.warn('Nothing to charge');", 'id, amount, currency'),
    'Tidied up the payments code.',
  );
  assert.deepEqual(titles(t).slice(0, 2).sort(), [
    'A check no longer stops anything in `charge`',
    '`charge` now takes `currency`',
  ]);
  assert.match(find(t, /now takes/).more, /1 place calls it without that: `out\.js:3`/);
  // a quieter thing beside it doesn't take its title
  const q = change(
    js(was),
    js("if (amount < 0) throw new Error('Less than nothing');", 'id, amount, currency'),
  );
  assert.ok(find(q, /`charge` now takes `currency`/), titles(q).join());
});

test('the very lines that use what changed, and never another thing of the same name', () => {
  const a = (n) =>
    `export const MIN = ${n};\nexport function join(pw) {\n  if (pw.length < MIN) throw new Error('short');\n  return 1;\n}\n`;
  const b = "import { MIN } from './a.js';\nexport const say = () => MIN + ' letters';\n";
  const c = 'const MIN = 3;\nexport const other = MIN;\n';
  const t = change({ 'a.js': a(8), 'b.js': b, 'c.js': c }, { 'a.js': a(4), 'b.js': b, 'c.js': c });
  const card = t.cards.find((x) => x.name === 'MIN');
  assert.deepEqual(
    card.refs.map((x) => [x.p, x.line, x.in]),
    [
      ['a.js', 3, 'join'],
      ['b.js', 2, 'say'],
    ],
  );
  assert.equal(card.refs[0].s, "if (pw.length < MIN) throw new Error('short');");
});

// ---- found by the field test on Dec 31, 2026, each from a real project

test('a number written as a sum is one value, said in plain units (motty, raea)', () => {
  const go = (ttl, bytes) => ({
    'relay/auth.go': `package relay\n\nimport "time"\n\nconst (\n\tsessionTTL = ${ttl}\n\tqueueBytes = ${bytes}\n)\n`,
  });
  const t = change(
    go('7 * 24 * time.Hour', '4 << 20'),
    go('24 * time.Hour', '1 << 20'),
    'The encoding picker now matches UTF-8 by name.',
  );
  assert.ok(titles(t).includes('`sessionTTL` went from 7 days to 1 day'), titles(t).join());
  assert.ok(titles(t).includes('`queueBytes` went from 4 MB to 1 MB'), titles(t).join());
  assert.equal(t.unsaid.length, 2);
  for (const words of ['one that lasts 24 hours', 'a lifetime of 1 day'])
    assert.equal(
      find(
        change(
          go('7 * 24 * time.Hour', '1 << 20'),
          go('24 * time.Hour', '1 << 20'),
          `The session is now ${words}.`,
        ),
        /sessionTTL/,
      ).said,
      true,
      words,
    );
  // part of a longer sum, or only its spaces: no unit is claimed, and nothing is
  const half = change(go('5 * time.Second / 2', '1'), go('3 * time.Second / 2', '1'));
  assert.ok(!titles(half).some((x) => /seconds/.test(x)), titles(half).join());
  assert.ok(!find(change(go('5*time.Second', '1'), go('5 * time.Second', '1')), /went from/));
  const js = (n) => ({ 'a.js': `export const TIMEOUT = ${n};\n` });
  assert.ok(find(change(js('5e3'), js('1e3')), /went from 5000 to 1000/));
  assert.ok(
    find(
      change(js('5 * 60 * 1000'), js('2 * 60 * 1000')),
      /from 5 \* 60 \* 1000 to 2 \* 60 \* 1000/,
    ),
  );
});

test('a check that asks what it asked, with another message, didn’t change (raea)', () => {
  const js = (check) => ({
    'a.js': `export function show(r, root) {\n  const n = 1;\n${check}\n  return n;\n}\n`,
  });
  const was = js('  if (!r || !r.ok) throw new Refused("not open: ask them to open it");');
  const t = change(
    was,
    js(
      '  if (!r || !r.ok)\n    throw new Refused(\n      `not open (${root}): ask them to open it`,\n    );',
    ),
  );
  assert.ok(!find(t, /A check changed/), titles(t).join());
  assert.equal(t.look, 0);
  const real = change(
    was,
    js('  if (!r || !r.ok || !root) throw new Refused("not open: ask them to open it");'),
  );
  assert.match(find(real, /A check changed/).more, /It asks `!r \|\| !r\.ok \|\| !root` now/);
});

test('what an assert says when it fails isn’t what it expects (nodemon)', () => {
  const js = (l) => ({
    'a.js': 'export const a = 1;\n',
    'test/a.test.js': `it('x', () => {\n  ${l}\n});\n`,
  });
  const moved = (a, b) => !!find(change(js(a), js(b)), /What a test expects changed/);
  assert.ok(
    !moved(
      "assert(s.delay === 1200, 'delay 1.2 seconds');",
      "assert(s.delay === 1200, 'delay 1200 ms');",
    ),
  );
  assert.ok(!moved("assert.equal(f(a, 1), 2, 'two');", "assert.equal(f(a, 1), 2, 'it is two');"));
  assert.ok(moved("assert(s.delay === 1200, 'delay');", "assert(s.delay === 900, 'delay');"));
  assert.ok(moved("assert.equal(name(a, 1), 'two');", "assert.equal(name(a, 1), 'three');"));
});

test('one letter in quotes in Rust opens nothing, and only what’s marked for tests is left out (lightcraft)', () => {
  const rs = (quote, tests, limit = 3) => ({
    'src/version.rs': `#[cfg(test)]\nuse std::fmt;\n\nfn span(l: &str) -> usize {\n    match l.chars().next() {\n        ${quote} => 1,\n        _ => 0,\n    }\n}\n\nfn find_line(m: &str) -> usize {\n    let retry_limit = ${limit};\n    m.len() + retry_limit\n}\n\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn a() {\n        assert!(true);\n    }\n${tests}}\n`,
  });
  const q = `Some('"' | '\\'')`;
  const more = '\n    #[test]\n    fn b() {\n        assert!(super::span("x") == 0);\n    }\n';
  const t = change(rs(q, ''), rs(q, more));
  assert.ok(!t.cards.some((c) => /find_line|tests/.test(c.title)), titles(t).join());
  // (what comes after one line marked for tests is still told)
  assert.ok(find(change(rs(q, ''), rs(q, '', 9)), /`retry_limit` went from 3 to 9/));
  assert.deepEqual(
    symbols(rs(q, '')['src/version.rs'], 'src/version.rs').map((s) => s.name),
    ['span', 'find_line', 'tests'],
  );
});

test('a command that holds a file’s name isn’t about the file (lightcraft)', () => {
  const js = (n) => ({
    'src/version.js': `export function validate(v) {\n  const parts = v.split('.');\n  ${n}\n  return parts;\n}\n`,
  });
  const said = (words) =>
    change(js('parts.sort();'), js('parts.reverse();\n  parts.pop();'), words).cards[0].said;
  assert.equal(
    said('`cargo xtask version` now reads the quoted number and keeps the comment.'),
    false,
  );
  assert.equal(said('I tidied version.js so that it is easier to follow for everyone.'), true);
});

test('a small thing that grew didn’t come, and one that shrank didn’t go (chalk)', () => {
  const js = (body) => ({
    'a.js': `for (const m of models) {\n  define(m, {\n    get() {\n      const style = function (a) {\n${body}        return a;\n      };\n      return style;\n    },\n  });\n}\n`,
  });
  const [small, big] = [
    js(''),
    js('        if (m) {\n          check(a);\n          check(m);\n        }\n'),
  ];
  for (const t of [change(small, big), change(big, small)])
    assert.ok(!titles(t).some((x) => /New: `style`|`style` is gone/.test(x)), titles(t).join());
});

test('a check asked before in other words isn’t new, and one inside a callback stops only that', () => {
  const year = (l) => ({ 'a.js': `export function getYear(date) {\n  ${l}\n}\n` });
  const t = change(
    year("return date ? day(date).format('YYYY') : null;"),
    year(
      "if (!date) return null;\n  const d = day(date);\n  return d.isValid() ? d.format('YYYY') : null;",
    ),
  );
  assert.ok(!find(t, /checks something first/), titles(t).join()); // (iptv-org)
  const list = (l) => ({
    'a.js': `export function parse(text) {\n  return text.split('x').flatMap((line) => {\n${l}    return [line];\n  });\n}\n`,
  });
  const inside = change(list(''), list("    if (line === '`') {\n      return [];\n    }\n")); // (agy-powertools)
  const c = find(inside, /A new check in `parse`/);
  assert.equal(c.more, "It asks `line === 'ˋ'`.");
});

test('a function handed on is waited for by what gets it (vapi-network)', () => {
  const js = (l) => ({ 'a.js': `export async function save(store, p) {\n${l}\n  return 1;\n}\n` });
  const was = js('  await writeProfile(\n    store, p);');
  assert.ok(
    !find(
      change(was, js('  await locked(() =>\n  writeProfile(\n    store, p));')),
      /no longer waits/,
    ),
  );
  assert.ok(find(change(was, js('  writeProfile(\n    store, p);')), /no longer waits/));
});

test('what a pattern matches is said, not what becomes of it; and one edit is told once', () => {
  const py = (r) => ({
    'names.py': `import re\n_UNSAFE = re.compile(r'${r}')\n\ndef clean(repo):\n    return _UNSAFE.sub("__", repo)\n`,
  });
  const p = find(
    change(
      py('[<>:]+'),
      py('[<>:\\x00-\\x1f]+'),
      'Names replace control characters the same way as other unsafe characters.',
    ),
    /matching pattern/,
  );
  assert.equal(p.more, 'It matches different text now.'); // (TokenEconomizer: it's replaced, not refused)
  assert.equal(p.said, true);
  const list = (l) => ({
    'list.js': `const list = {\n  comma(s) {\n    return list.split(s, [',']);\n  },\n  split(s, by) {\n    let n = 0;\n${l}    return s.split(by[n]);\n  },\n};\nmodule.exports = list;\n`,
  });
  const t = change(list(''), list('    n = s.length;\n')); // (postcss)
  assert.deepEqual(titles(t), ['`split` changed']);
});

test('more than the one thing told changed in it: that’s said too (n8n nod, wiki)', () => {
  const js = (l) => ({
    'a.js': `export function shorten(text, limit) {\n${l}  return text.slice(0, limit);\n}\n`,
  });
  const first = "  if (limit <= 0) return '';\n";
  assert.match(
    find(
      change(js(''), js(`${first}  text = text.trim();\n  limit = Math.round(limit);\n`)),
      /shorten/,
    ).more,
    /Other lines in it changed too/,
  );
  assert.doesNotMatch(find(change(js(''), js(first)), /shorten/).more, /Other lines/);
});

test('only a real opposite is called one, and a number after `true` isn’t its value (algorithms, motty)', () => {
  const py = (l) => ({ 'a.py': `def go(n, m):\n    if ${l}:\n        n += 1\n    return n\n` });
  assert.doesNotMatch(find(change(py('n == m'), py('n <= m')), /is now/).more, /opposite/);
  assert.match(find(change(py('n == m'), py('n != m')), /is now/).more, /opposite/);
  assert.match(find(change(py('n in m'), py('not n in m')), /not/).more, /opposite/);
  const go = (n) => ({ 'a.go': `package a\n\nfunc row() {\n\tdraw(x, true, ${n})\n}\n` });
  assert.ok(!titles(change(go(7), go(6))).some((x) => /`true`/.test(x)));
});

const oneFile = (p) => (was, now) =>
  change({ [p]: was }, { [p]: now }, 'Tidied up the code a little today.');
const gone = (t) => !!find(t, /no longer waits/);

test('an await that’s gone is told right under `if n:`, `def` and `case 1:` too', () => {
  const py = (aw, open = '') => `async def go(n):\n${open}        ${aw}save(n)\n        return n\n`;
  for (const open of ['', '    if n:\n', '    with lock(n):\n', '    for x in n:\n'])
    assert.ok(gone(oneFile('a.py')(py('await ', open), py('', open))), open);
  const js = (aw, open) =>
    `async function go(n) {\n  switch (n) {\n    ${open}\n      ${aw}save(n);\n  }\n}\n`;
  for (const open of ['case 1:', "case 'a':", 'default:', 'case n ? 1 : 2:'])
    assert.ok(gone(oneFile('a.js')(js('await ', open), js('', open))), open);
  const cond = (aw) =>
    `async function go(n) {\n  if (\n    ${aw}save(n)\n  ) {\n    log(n);\n  }\n}\n`;
  assert.ok(gone(oneFile('a.js')(cond('await '), cond(''))));
  // (these really are handed on)
  const on = (aw, open, shut) =>
    `async function go(n) {\n  const all = ${open}\n    ${aw}save(n)${shut}\n  return all;\n}\n`;
  for (const [open, shut] of [
    ['Promise.all([', ',\n  ]);'],
    ['{\n    saved:', ',\n  };'],
    ['n ? null :', ';'],
  ])
    assert.ok(!gone(oneFile('a.js')(on('await ', open, shut), on('', open, shut))), open);
});

test('`return await x()` to `return x()`: told only where a `try` there would have caught it', () => {
  const js = (before, after) => (aw) =>
    `async function go(n) {\n${before}    return ${aw}save(n);\n${after}}\n`;
  const told = (p, f) => gone(oneFile(p)(f('await '), f('')));
  const end = '  } catch (e) {\n    return null;\n  }\n';
  assert.ok(told('a.js', js('  try {\n', end)));
  assert.ok(told('a.js', js('  try {\n    if (n) {\n      log("}");\n    }\n    if (n)\n', end)));
  assert.ok(
    told(
      'a.js',
      js('  try {\n    log(n);\n  } catch (e) {\n', '  } finally {\n    close();\n  }\n'),
    ),
  );
  assert.ok(!told('a.js', js('  log(n);\n', '')));
  assert.ok(!told('a.js', js('  try {\n    log(n);\n  } catch (e) {\n', '  }\n')));
  assert.ok(!told('a.js', js('  try {\n    log(n);\n  } catch (e) {}\n', '')));
  // (a function of its own inside the try: what it gives back isn't caught there)
  assert.ok(!told('a.js', js('  try {\n    run(async () => {\n', `    });\n${end}`)));
  // (handed to something else, not handed back)
  const inner = (aw) => `async function go(n) {\n  return String(${aw}save(n));\n}\n`;
  assert.ok(told('a.js', inner));
  // Python: an `async def` hands back something nobody has waited for; a plain `def` hands it on
  const py =
    (def, before = '', after = '') =>
    (aw) =>
      `${aw ? 'async def' : def} go(n):\n${before}        return ${aw}save(n)\n${after}`;
  assert.ok(told('a.py', py('async def')));
  assert.ok(told('a.py', py('def', '    try:\n', '    except E:\n        return None\n')));
  assert.ok(!told('a.py', py('def', '    if n:\n')));
});

test('a new guard is told, unless it leaves with the plain value the line gave back before', () => {
  const js = (body) => `function go(user, q) {\n${body}  return q;\n}\n`;
  const checks = (was, now) =>
    !!find(oneFile('a.js')(js(was), js(now)), /now checks something first/);
  const a = '  const a = user.id;\n  log(a);\n';
  const kept = '  const a = user ? user.id : 0;\n  log(a);\n';
  assert.ok(checks(kept, `  if (!user) throw new Error("sign in");\n${a}`));
  assert.ok(checks(kept, `  if (!user) {\n    throw new Error("sign in");\n  }\n${a}`));
  assert.ok(checks(kept, `  if (!user) return null;\n${a}`)); // (it carried on with 0 before)
  const back = '  return user ? user.id : null;\n';
  assert.ok(checks(back, '  if (!user) throw new Error("sign in");\n  return user.id;\n'));
  assert.ok(checks(back, '  if (user) return null;\n  return 1;\n')); // (the opposite)
  assert.ok(!checks(back, '  if (!user) return null; // nobody\n  return user.id;\n'));
  assert.ok(!checks(back, '  if (!user) {\n    return null;\n  }\n  return user.id;\n'));
  assert.ok(
    !checks('  return !user ? null : user.id;\n', '  if (!user) return null;\n  return user.id;\n'),
  );
  const py = (l) => `def go(d):\n${l}`;
  const pyChecks = (now) =>
    !!find(
      oneFile('a.py')(py('    return d.x if d else None\n'), py(now)),
      /now checks something first/,
    );
  assert.ok(!pyChecks('    if not d:\n        return None\n    return d.x\n'));
  assert.ok(pyChecks('    if not d:\n        raise ValueError(d)\n    return d.x\n'));
  assert.ok(pyChecks('    if d:\n        return None\n    return 1\n'));
});

test('`4 << 20` is said in MB only when the name can only mean bytes', () => {
  const t = (n) =>
    titles(oneFile('a.js')(`const ${n} = 4 << 20;\n`, `const ${n} = 1 << 20;\n`)).join();
  for (const n of [
    'maxBytes',
    'READ_BUFFER_SIZE',
    'maxUploadSize',
    'bodyLimit',
    'maxFileSize',
    'memLimit',
  ])
    assert.match(t(n), /from 4 MB to 1 MB/, n);
  for (const n of [
    'maxItems',
    'FLAG_LIMIT',
    'memberLimit',
    'maxSize',
    'quota',
    'bufferCount',
    'maxUploadKB',
  ])
    assert.match(t(n), /from 4 << 20 to 1 << 20/, n);
});

test('another pattern is another behaviour, not a comment or style', () => {
  const js = (rx) => `function clean(s) {\n  return s.replace(${rx}, "");\n}\n`;
  const t = (a, b) => titles(oneFile('a.js')(js(a), js(b))).join();
  assert.equal(t('/[a-z]/g', '/[a-z0-9]/g'), '`clean` changed');
  assert.equal(t('/https?:\\/\\//', '/[/*]+["\']/'), '`clean` changed');
  assert.match(t('/[a-z]/g', '/[a-z]/g /* letters */'), /Only comments or style/);
});

test('what a number means is said only when its name leaves no doubt, and which way it went', () => {
  const t = (n, a, b) => means({ kind: 'code', title: `\`${n}\` went from ${a} to ${b}` });
  assert.match(t('MIN_PASSWORD_LENGTH', 8, 6), /weaker passwords are accepted/);
  assert.match(t('minPasswordLength', 6, 8), /longer password/);
  assert.match(t('MAX_RETRIES', 3, 10), /more times/);
  assert.match(t('MAX_LOGIN_ATTEMPTS', 5, 50), /More wrong guesses/);
  assert.match(t('MAX_UPLOAD_BYTES', '4 MB', '400 KB'), /turned away sooner/);
  assert.match(t('sessionTtl', 60, 3600), /signed in longer/);
  for (const [n, a, b] of [
    ['limit', 3, 10],
    ['maxPasswordLength', 64, 32],
    ['retryDelay', 3, 10],
    ['resetTokenTTL', 60, 30],
    ['freeShippingMinPrice', 5, 7],
    ['timeout', 0, 5],
    ['timeout', '5 s', '900 ms'],
    ['MAX_RETRIES', '`a`', '`b`'],
  ])
    assert.equal(t(n, a, b), '', `${n} ${a} → ${b}`);
});
