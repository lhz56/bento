// What Bento remembers: your rules, whether they hold, the story of each part, and what your agent is told before it
// starts. Every way a rule could cry wolf has a check here. node --test plugin/test/memory.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bento-mem-')));
process.env.BENTO_HOME = path.join(base, 'home');
const store = await import('../src/store.mjs');
const work = await import('../src/work.mjs');
const mem = await import('../src/memory.mjs');
const { card, asText } = await import('../src/card.mjs');
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }));

let k = 0;
/** a project of its own, and one request after another in it */
function project(files) {
  const root = path.join(base, `shop-${++k}`);
  const put = (p, s) => {
    if (s == null) return fs.rmSync(path.join(root, p));
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), s);
  };
  put('package.json', `{"name":"shop${k}"}`);
  for (const [p, s] of Object.entries(files)) put(p, s);
  const id = store.idOf(root);
  const ask = async (prompt, changes, words = 'All done, as you asked, and nothing else.') => {
    await work.begin({ cwd: root, session: 's', prompt });
    for (const [p, s] of Object.entries(changes)) put(p, s);
    return (await work.finish({ cwd: root, session: 's', words }))?.turn;
  };
  const how = () => work.rulesOf(id).map((r) => r.how);
  const brief = (prompt, session = 'new') => work.brief({ cwd: root, session, prompt });
  return { root, id, put, ask, how, brief };
}
const LOGIN = (n, more = '') =>
  `export const MIN_PASSWORD = ${n};\n${more}export function signup(pw) {\n  if (pw.length < MIN_PASSWORD) throw new Error('Too short');\n  return true;\n}\n`;
const keepValue = async (side = 'was') => {
  const p = project({ 'src/signup.js': LOGIN(8) });
  const t = await p.ask('make signing up easier', { 'src/signup.js': LOGIN(4) });
  const c = t.cards.find((x) => /MIN_PASSWORD/.test(x.title));
  const rule = await mem.keep(p.id, { n: t.n, card: c.id, side });
  return { ...p, rule };
};

test('the value a name has on a line, in the ways people write it', () => {
  const is = (line, name, want) => assert.equal(mem.valueOn(line, name)?.text ?? null, want, line);
  is('export const MAX = 8;', 'MAX', '8');
  is('const MAX: number = 60 * 1000;', 'MAX', '60 * 1000');
  is('MAX_TRIES = 3  # three', 'MAX_TRIES', '3');
  is('  "port": 3000,', 'port', '3000');
  is('  port: 3000', 'port', '3000');
  is("  mode: 'fast', size: 4", 'mode', "'fast'");
  is('call(limit=3, retries=5)', 'limit', '3');
  is('call(limit=3, retries=5)', 'retries', '5');
  is('max := 9', 'max', '9');
  is('def f(timeout: int = 5):', 'timeout', '5');
  is('const go = (x) => x', 'x', null);
  is('const list = [', 'list', null);
  is('<path fill="#fff" />', 'fill', '"#fff"');
  is('<img width="8" height="9">', 'width', '"8"');
  assert.equal(mem.valueOn('if (tries > 3) {', 'tries').asks, '>');
});

test('“keep it at 8”: noticed when it’s broken, whatever else changed', async () => {
  const p = await keepValue();
  assert.equal(p.rule.say, 'Keep `MIN_PASSWORD` at 8');
  assert.deepEqual(p.how(), ['broken']);
  // put back: it holds, and nothing is said against it
  const back = await p.ask('put it back', { 'src/signup.js': LOGIN(8) });
  assert.equal(back.broke, undefined);
  assert.match(back.headline, /Back to your rule: MIN_PASSWORD went from 4 to 8/);
  assert.equal(back.look, 0);
  assert.deepEqual(p.how(), ['holds']);
  // broken again, under a new line: the first thing said, and the first thing in your session
  const t = await p.ask('make it nicer', { 'src/signup.js': LOGIN(6, 'export const A = 1;\n') });
  assert.equal(t.broke.length, 1);
  assert.equal(t.cards[0].rule.say, 'Keep `MIN_PASSWORD` at 8');
  assert.match(t.headline, /This breaks your rule: MIN_PASSWORD went from 8 to 6/);
  const c = card({ project: store.project(p.id), turn: t });
  assert.equal(c.miss, 'breaks your rule');
  assert.equal(c.act, 'Put it back');
  assert.match(c.ask, /Keep MIN_PASSWORD at 8/);
  assert.match(asText(c, 'x'), /MIN_PASSWORD went from 8 to 6 .*← breaks your rule/);
  // still broken next time, but not by that request: not said again
  const next = await p.ask('something else', {
    'src/signup.js': LOGIN(6, 'export const A = 2;\n'),
  });
  assert.equal(next.broke, undefined);
  assert.deepEqual(p.how(), ['broken']);
  // given another wrong value: that request did choose it, so it's said (found with the real Claude)
  const worse = await p.ask('make it 5', { 'src/signup.js': LOGIN(5, 'export const A = 2;\n') });
  assert.equal(worse.broke.length, 1);
  assert.match(worse.headline, /This breaks your rule: MIN_PASSWORD went from 6 to 5/);
  assert.equal(worse.cards.filter((x) => /MIN_PASSWORD/.test(x.title)).length, 1, 'said once');
});

test('a rule never cries wolf: moved, written another way, or beside other changes', async () => {
  const p = await keepValue('was');
  await p.ask('back', { 'src/signup.js': LOGIN(8) });
  const same = await p.ask('tidy', {
    'src/signup.js': LOGIN(8).replace('= 8;', '=   8').replace('Too short', 'Too short, sorry'),
  });
  assert.equal(same.broke, undefined);
  // to a file of its own: the rule goes along
  const moved = await p.ask('split it up', {
    'src/signup.js':
      "import { MIN_PASSWORD } from './limits.js';\nexport function signup(pw) {\n  if (pw.length < MIN_PASSWORD) throw new Error('Too short');\n  return true;\n}\n",
    'src/limits.js': 'export const MIN_PASSWORD = 8;\n',
  });
  assert.equal(moved.broke, undefined);
  assert.equal(work.rulesOf(p.id)[0].p, 'src/limits.js');
  assert.deepEqual(p.how(), ['holds']);
  const t = await p.ask('and now', { 'src/limits.js': 'export const MIN_PASSWORD = 5;\n' });
  assert.equal(t.broke.length, 1);
});

test('commented out is gone, and a value Bento can’t read any more is only said to have changed', async () => {
  const p = await keepValue();
  await p.ask('back', { 'src/signup.js': LOGIN(8) });
  const t = await p.ask('from the settings', {
    'src/signup.js': LOGIN(8).replace(
      'export const MIN_PASSWORD = 8;',
      '// const MIN_PASSWORD = 8;\nexport const MIN_PASSWORD = settings.min;',
    ),
  });
  assert.equal(t.broke, undefined);
  assert.deepEqual(p.how(), ['changed']);
});

const PAY = (check) =>
  `export function charge(user, n) {\n${check}  return n;\n}\nexport function refund(user, n) {\n  if (!user.ok) throw new Error('no');\n  return -n;\n}\n`;
const CHECK = "  if (!user.ok) throw new Error('no');\n";
test('“always keep this check”: known by the function it’s in, even when another has the same line', async () => {
  const p = project({ 'src/pay.js': PAY(CHECK) });
  const gone = await p.ask('make it faster', { 'src/pay.js': PAY('') });
  const c = gone.cards.find((x) => /check is gone/i.test(x.title));
  assert.deepEqual(
    mem.offers(c).map((o) => o.side),
    ['was'],
  );
  await mem.keep(p.id, { n: gone.n, card: c.id, side: 'was' });
  assert.deepEqual(p.how(), ['broken']);
  assert.equal((await p.ask('back', { 'src/pay.js': PAY(CHECK) })).broke, undefined);
  assert.deepEqual(p.how(), ['holds']);
  const other = await p.ask('words', {
    'src/pay.js': PAY(CHECK).replace('return -n', 'return 0 - n'),
  });
  assert.equal(other?.broke, undefined);
  const t = await p.ask('faster again', { 'src/pay.js': PAY('') });
  assert.equal(
    t.cards[0].rule?.say,
    "Keep this check in `charge`: `if (!user.ok) throw new Error('no');`",
  );
  assert.deepEqual(p.how(), ['broken']);
  mem.drop(p.id, work.rulesOf(p.id)[0].id);
  assert.deepEqual(p.how(), []);
});
test('a second thought takes the first one’s place', async () => {
  const p = await keepValue('was');
  const t = store.turn(p.id, 1);
  await mem.keep(p.id, { n: 1, card: t.cards.find((x) => /MIN/.test(x.title)).id, side: 'now' });
  assert.deepEqual(
    work.rulesOf(p.id).map((r) => [r.want, r.how]),
    [['4', 'holds']],
  );
});
test('a secret can’t be kept, and nothing that isn’t there can', async () => {
  const p = project({ 'src/a.js': "export const API_KEY = 'aaaaaaaaaaaaaaaaaaaa1';\n" });
  const t = await p.ask('new key', {
    'src/a.js': "export const API_KEY = 'bbbbbbbbbbbbbbbbbbbb2';\n",
  });
  for (const c of t.cards) assert.deepEqual(mem.offers(c), []);
  await assert.rejects(mem.keep(p.id, { n: 1, card: 'c99', side: 'was' }));
  assert.doesNotMatch(
    fs.readFileSync(path.join(store.folderOf(p.id), 'memory.json'), 'utf8'),
    /aaaaaaaa|bbbbbbbb/,
  );
});

test('the story of a part outlives the requests themselves, and starts with the project’s own Git', async () => {
  const p = project({ 'src/signup.js': LOGIN(8) });
  const git = (...a) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...a], { cwd: p.root });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'Passwords need eight letters');
  await p.ask(
    'make signing up easier',
    { 'src/signup.js': LOGIN(4) },
    'I made the button bigger, that is all there is.',
  );
  store.dropTurn(p.id, 1);
  const s = await work.storyOf(p.id, 'src/signup.js');
  assert.equal(s.length, 2);
  assert.match(s[0].what, /MIN_PASSWORD.*8 to 4/);
  assert.equal(s[0].ask, 'make signing up easier');
  assert.equal(s[0].miss, 1);
  assert.equal(s[0].open, false);
  assert.equal(s[1].what, 'Passwords need eight letters');
  assert.deepEqual(await work.storyOf(p.id, '../../etc/passwd'), []);
});
test('a project from before there was a memory starts with what’s still kept', async () => {
  const p = await keepValue();
  fs.rmSync(path.join(store.folderOf(p.id), 'memory.json'));
  assert.match((await work.storyOf(p.id, 'src/signup.js'))[0].what, /8 to 4/);
});

test('your agent knows it before it starts: once, only what it’s about, and again when a rule changes', async () => {
  const p = await keepValue();
  const one = await p.brief('change the signup page');
  assert.match(
    one,
    /user’s own rules[\s\S]*Keep `MIN_PASSWORD` at 8 \(src\/signup\.js\)\. It’s 4 now: put it back\./,
  );
  assert.match(
    one,
    /What happened before in src\/signup\.js:\n- today, asked “make signing up easier”/,
  );
  assert.equal(await p.brief('change the signup page'), '');
  p.put('src/signup.js', LOGIN(8));
  assert.match(await p.brief('go on'), /Keep `MIN_PASSWORD` at 8 \(src\/signup\.js\)\.$/);
  assert.equal(await p.brief('go on'), '');
  mem.untold(p.id, 'new');
  assert.match(await p.brief('go on'), /Keep `MIN_PASSWORD`/);
  // (nothing to do with that file: no story of it)
  assert.doesNotMatch(await p.brief('write a poem', 'other'), /What happened before in/);
  mem.drop(p.id, p.rule.id);
  assert.match(await p.brief('go on'), /none now/);
});
test('a project with nothing to remember adds nothing to your message', async () => {
  const p = project({ 'src/a.js': 'export const A = 1;\n' });
  store.touch(p.root);
  assert.equal(await p.brief('hello there'), '');
});
test('which files a message is about', () => {
  const all = ['src/checkout.js', 'src/lib/tax.js', 'src/ui/Button.jsx', 'src/ui/Total.jsx'];
  assert.deepEqual(mem.about('speed up the checkout', all), ['src/checkout.js']);
  assert.deepEqual(mem.about('look at src/lib/tax.js', all), ['src/lib/tax.js']);
  assert.deepEqual(mem.about('make buttons rounder', all), ['src/ui/Button.jsx']);
  assert.deepEqual(mem.about('hello', all), []);
  assert.deepEqual(mem.about('sign up feels slow', ['src/signup.js', ...all]), ['src/signup.js']);
});
