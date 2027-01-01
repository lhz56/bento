// The way through the code: every step has to be a real call, in the order it runs, or not be there at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { binds, journey, whereIn } from '../src/journey.mjs';
const core = createRequire(import.meta.url)('../../electron/atlas-core.cjs');

/** a project from its files, and the way a function of it sits on, as `file:name` with [the one that changed] */
const way = (files, p, name, more = {}) => {
  const read = (q) => files[q] ?? null;
  const facts = core.analyzeFiles({
    all: Object.keys(files),
    read,
    size: (q) => files[q].length,
    root: '/x',
    name: 'x',
  });
  const w = journey({ files: facts.files, read, p, name, ...more });
  return w?.steps.map((s) => (s.on ? `[${s.name}]` : s.name || s.p)).join(' > ') ?? null;
};
const shop = {
  'package.json':
    '{"name":"shop","main":"src/server.js","dependencies":{"express":"4","react":"18"}}',
  'src/server.js':
    "import express from 'express';\nimport { accounts } from './api/accounts.js';\nconst app = express();\napp.post('/accounts', accounts);\napp.listen(3000);\n",
  'src/api/accounts.js':
    "import { signup } from '../lib/signup.js';\nimport { log } from '../lib/log.js';\nexport async function accounts(req) {\n  log('in');\n  return signup(req.body);\n}\n",
  'src/lib/signup.js':
    "import { saveUser } from '../db/users.js';\nimport { welcome } from './email.js';\n// saveUser(first) is only a note here\nexport async function signup(x) {\n  const user = await saveUser(x);\n  await welcome(user);\n  return user;\n}\n",
  'src/lib/email.js': 'export async function welcome(u) {\n  return u;\n}\n',
  'src/lib/log.js': 'export function log(x) {\n  return x;\n}\n',
  'src/db/users.js': 'export async function saveUser(u) {\n  return u;\n}\n',
  'src/pages/SignUp.jsx':
    "export function SignUp() {\n  const send = (f) => fetch('/accounts', { method: 'POST', body: f });\n  return <form onSubmit={send} />;\n}\n",
  'test/signup.test.js': "import { signup } from '../src/lib/signup.js';\nsignup({});\n",
};

test('from the screen, through the server, to what it saves and sends, in order', () => {
  assert.equal(
    way(shop, 'src/lib/signup.js', 'signup'),
    'SignUp > src/server.js > accounts > [signup] > saveUser > welcome',
  );
});
test('a screen that asks the same address another way isn’t on it', () => {
  const s = { ...shop };
  s['src/pages/SignUp.jsx'] = s['src/pages/SignUp.jsx'].replace("'POST'", "'DELETE'");
  assert.equal(
    way(s, 'src/lib/signup.js', 'signup'),
    'src/server.js > accounts > [signup] > saveUser > welcome',
  );
});
test('a folder is an address too, and the verb has to be the same', () => {
  const s = {
    'package.json': '{"name":"n","dependencies":{"next":"15","react":"19"}}',
    'app/(main)/api/vote/route.ts':
      "import { keepVote } from '@/lib/db/votes';\nexport async function GET() {\n  return 1;\n}\nexport async function PATCH(r: Request) {\n  await keepVote(r);\n}\n",
    'lib/db/votes.ts': 'export async function keepVote(r: unknown) {\n  return r;\n}\n',
    'components/Actions.tsx':
      "export function Actions() {\n  const a = useSWR('/api/vote');\n  const up = () =>\n    fetch('/api/vote', {\n      body: JSON.stringify({\n        a: 1,\n        b: (2),\n        c: 3,\n        d: 4,\n      }),\n      method: 'PATCH',\n    });\n  return <button onClick={up}>{a}</button>;\n}\n",
  };
  assert.equal(way(s, 'lib/db/votes.ts', 'keepVote'), 'Actions > PATCH > [keepVote]');
  const none = {
    ...s,
    'components/Actions.tsx': s['components/Actions.tsx'].replace('PATCH', 'PUT'),
  };
  assert.equal(way(none, 'lib/db/votes.ts', 'keepVote'), 'PATCH > [keepVote]');
});
test('what’s only written in a note, or only brought in, isn’t a step', () => {
  const s = {
    'a.js':
      "import { b } from './b.js';\n// b() later\nexport function a() {\n  return 'b()';\n}\n",
    'b.js': 'export function b() {\n  return 1;\n}\n',
  };
  assert.equal(way(s, 'a.js', 'a'), null);
  assert.equal(way(s, 'b.js', 'b'), null);
});
test('a function of the same name somewhere else isn’t taken for it', () => {
  const s = {
    'a.js': "import { save } from './disk.js';\nexport function a() {\n  return save();\n}\n",
    'disk.js': 'export function save() {\n  return 1;\n}\n',
    'cloud.js': 'export function save() {\n  return 2;\n}\n',
  };
  assert.equal(way(s, 'cloud.js', 'save'), null);
  assert.equal(way(s, 'disk.js', 'save'), 'a > [save]');
});
test('a class isn’t told as if it ran from top to bottom; its own part is', () => {
  const s = {
    'web.py':
      'from help import tidy, send\n\nclass Web:\n    def one(self):\n        return tidy()\n\n    def two(self):\n        return send()\n',
    'help.py': 'def tidy():\n    return 1\n\ndef send():\n    return 2\n',
    'main.py': 'from web import Web\n\ndef main():\n    w = Web()\n    w.two()\n',
  };
  assert.equal(way(s, 'web.py', 'two', { of: 'Web' }), 'main > [two] > send');
  assert.equal(way(s, 'web.py', 'one', { of: 'Web' }), '[one] > tidy');
  assert.deepEqual(whereIn(s['web.py'], 'web.py', 'Web', 8), { name: 'two', of: 'Web' });
});
test('a Python module brought in from its package is followed', () => {
  const s = {
    'app/__init__.py': '',
    'app/crud.py': 'def create_user(x):\n    return x\n',
    'app/users.py': 'from app import crud\n\ndef sign_up(x):\n    return crud.create_user(x)\n',
  };
  assert.equal(way(s, 'app/crud.py', 'create_user'), 'sign_up > [create_user]');
});
test('what a screen is drawn with isn’t told as what happens next', () => {
  const s = {
    'App.jsx':
      "import { Cart } from './Cart.jsx';\nexport function App() {\n  return <Cart />;\n}\n",
    'Cart.jsx':
      "import { Box } from './Box.jsx';\nexport function Cart() {\n  return <Box />;\n}\n",
    'Box.jsx': 'export function Box() {\n  return <div />;\n}\n',
  };
  assert.equal(way(s, 'Cart.jsx', 'Cart'), 'App > [Cart]');
});
test('what calls itself, and two that call each other, end', () => {
  const s = {
    'a.js':
      "import { b } from './b.js';\nexport function a(n) {\n  return n ? a(n - 1) : b(n);\n}\n",
    'b.js': "import { a } from './a.js';\nexport function b(n) {\n  return a(n);\n}\n",
  };
  assert.equal(way(s, 'a.js', 'a'), 'b > [a]');
});
test('a file it can’t follow has no way, rather than a guess', () => {
  assert.equal(
    way({ 'main.go': 'package main\nfunc main() { run() }\n' }, 'main.go', 'main'),
    null,
  );
  assert.equal(way(shop, 'test/signup.test.js', 'signup'), null);
  assert.equal(way(shop, 'nowhere.js', 'x'), null);
});
test('names are read from every kind of import', () => {
  const b = (t, from = 'src/a.ts', to = 'src/lib/pay.ts') => [...binds(t, from, to)];
  assert.deepEqual(b("import { charge as c, type T } from './lib/pay';"), [
    ['c', 'charge'],
    ['T', 'T'],
  ]);
  assert.deepEqual(b("import pay from '@/lib/pay';"), [['pay', '']]);
  assert.deepEqual(b("import * as pay from './lib/pay.js';"), [['pay', '*']]);
  assert.deepEqual(b("const { charge } = require('./lib/pay');"), [['charge', 'charge']]);
  assert.deepEqual(b("import { charge } from './other/pay';"), []);
  assert.deepEqual(b('from .lib.pay import charge as c\n', 'src/a.py', 'src/lib/pay.py'), [
    ['c', 'charge'],
  ]);
});
