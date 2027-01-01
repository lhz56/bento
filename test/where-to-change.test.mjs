// “Where would I change…?” on disposable source strings and the offline project snapshots.
// Nothing here runs project code, calls an AI or touches the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import core from '../electron/atlas-core.cjs';
import { asksWhereToChange } from '../src/atlas/whereAsk.js';
import { changeSuggestions, maskSecrets, whereToChange } from '../src/atlas/whereToChange.js';
import { sameLines } from '../src/atlas/sourceMatch.js';
import FEATURED from '../src/atlas-featured.json' with { type: 'json' };

// The project as the app sees it: the real analyser's map, its word search and a file reader.
function project(files, { fail = new Set(), slow = 0 } = {}) {
  const all = Object.keys(files);
  const facts = core.analyzeFiles({ all, read: (p) => files[p], root: '/p', name: 'p' });
  const reads = [];
  const searched = [];
  return {
    facts,
    reads,
    searched,
    search: async (words) => {
      searched.push(words);
      return core.searchFiles(all, words, (p) => files[p]);
    },
    readFile: async (p) => {
      reads.push(p);
      if (slow) await new Promise((r) => setTimeout(r, slow));
      if (fail.has(p) || !(p in files)) throw new Error('unavailable');
      return files[p];
    },
  };
}
const ask = (files, question, opts) => whereToChange({ ...project(files, opts), question });
const at = (s) => `${s.p}:${s.line}`;
const lineOf = (text, needle, from = 1) => {
  const rows = text.split('\n');
  for (let i = from - 1; i < rows.length; i++) if (rows[i].includes(needle)) return i + 1;
  throw new Error('no line with ' + needle);
};
// every step's quoted lines are the file's lines at that number
function exact(files, result) {
  for (const option of result.options) {
    for (const s of option.steps) {
      assert.ok(sameLines(files[s.p], s.proof.line, s.proof.code), `${at(s)} ${s.title}`);
      assert.equal(s.proof.p, s.p);
    }
    if (option.wording)
      assert.ok(sameLines(files[option.wording.p], option.wording.line, option.wording.proof.code));
  }
}

const SIGNUP = {
  'package.json': '{"name":"app","dependencies":{"react":"18","express":"4","next-auth":"4"}}',
  'src/components/SignupForm.jsx': `import { useForm } from 'react-hook-form';
import { signIn } from 'next-auth/react';
import { createAccount } from '../api/client.js';

export function SignupForm() {
  const { handleSubmit } = useForm();
  // <button onClick={deleteEverything}>Create account</button> is only a comment
  async function onSubmit(values) {
    const label = "createAccount() is only a string";
    await createAccount(values);
  }
  return (
    <div>
      <form onSubmit={handleSubmit(onSubmit)}>
        <input name="email" placeholder="you@example.com" />
        <button type="submit">
          Create account
        </button>
      </form>
      <button type="button" onClick={() => signIn('google')}>
        Continue with Google
      </button>
    </div>
  );
}
`,
  'src/api/client.js': `export async function createAccount(user) {
  const res = await fetch('/api/users', { method: 'POST', body: JSON.stringify(user) });
  return res.json();
}
`,
  'server/routes.js': `import express from 'express';
import { addUser } from './users.js';
export const app = express();
app.get('/api/users', (req, res) => res.json([]));
app.post('/api/users', addUser);
`,
  'server/users.js': `import { db } from './db.js';
export async function addUser(req, res) {
  await db.users.insertOne(req.body);
  res.json({ ok: true });
}
`,
  'server/db.js': 'export const db = { users: { insertOne: async () => {} } };\n',
  // a test that mentions the button: never a step of the path
  'test/signup.test.js': `import { SignupForm } from '../src/components/SignupForm.jsx';
test('Create account', () => { render(<button onClick={fake}>Create account</button>) });
`,
};

test('a submit button leads through its form, the handler, the request, the server route and the database', async () => {
  const r = await ask(SIGNUP, 'Where do I change the Create account button?');
  assert.equal(r.status, 'path');
  const [o] = r.options;
  const form = SIGNUP['src/components/SignupForm.jsx'];
  assert.deepEqual(
    o.steps.map((s) => [s.role, at(s)]),
    [
      ['control', `src/components/SignupForm.jsx:${lineOf(form, '<button type="submit">')}`],
      ['link', `src/components/SignupForm.jsx:${lineOf(form, '<form onSubmit')}`],
      ['handler', `src/components/SignupForm.jsx:${lineOf(form, 'async function onSubmit')}`],
      ['step', 'src/api/client.js:1'],
      ['effect', 'src/api/client.js:2'],
      ['server', 'server/routes.js:5'],
      ['server', 'server/users.js:2'],
      ['effect', 'server/users.js:3'],
    ],
  );
  // the server route is matched by its address only, and says so
  assert.equal(o.steps[5].evidence, 'name');
  assert.equal(o.steps[1].evidence, 'form');
  assert.match(o.steps[4].title, /POST request to \/api\/users/);
  assert.match(o.steps[7].title, /adds a record/);
  // the words live on the caption's own line; the behavior in the handler
  assert.equal(o.wording.line, lineOf(form, 'Create account', 15));
  assert.equal(o.wording.text, 'Create account');
  assert.equal(o.steps[o.behavior].role, 'handler');
  // the comment and the string never become calls, and the test file is never a step
  assert.ok(!o.steps.some((s) => s.p.startsWith('test/')));
  assert.ok(!o.steps.some((s) => /deleteEverything|only a string/.test(s.code)));
  exact(SIGNUP, r);
  // checks are suggestions; nothing claims a test proves anything or that a change breaks
  for (const c of o.checks) assert.doesNotMatch(c, /\b(?:prove|proves|will break|breaks)\b/i);
  assert.ok(o.checks.some((c) => /request to \/api\/users/.test(c)));
});

test('a control that hands off to a package ends there and says so', async () => {
  const r = await ask(SIGNUP, 'Where would I change the "Continue with Google" button?');
  assert.equal(r.status, 'path');
  const [o] = r.options;
  assert.equal(o.steps[0].role, 'control');
  assert.equal(o.wording.text, 'Continue with Google');
  // the inline handler's own lines decide what it does
  const google = SIGNUP['src/components/SignupForm.jsx'];
  assert.equal(o.does.line, lineOf(google, "onClick={() => signIn('google')}"));
  assert.ok(sameLines(google, o.does.proof.line, o.does.proof.code));
  const handoff = o.steps.find((s) => s.kind === 'outside');
  assert.ok(!handoff, 'signIn is not part of a Google question, so it is a stop, not a step');
  assert.ok(
    o.stops.some((s) => /signIn comes from next-auth\/react, outside this project/.test(s.text)),
  );
});

test('a vague name offers every equally good control, and exact words pick one', async () => {
  const files = {
    'src/Auth.jsx': `import { signIn } from 'next-auth/react';
export function Auth({ submit }) {
  return <>
    <form onSubmit={submit}>
      <button>Sign in with email</button>
    </form>
    <button type="button" onClick={() => signIn('github')}>GitHub</button>
  </>;
}`,
  };
  const vague = await ask(files, 'Where do I change the login button?');
  assert.equal(vague.status, 'choices');
  assert.deepEqual(
    vague.options.map((o) => o.label),
    ['“Sign in with email”', '“GitHub”'],
  );
  const exactWords = await ask(files, 'Where do I change the “Sign in with email” button?');
  assert.equal(exactWords.status, 'path');
  assert.equal(exactWords.options[0].wording.line, 5);
  assert.ok(
    !exactWords.options[0].steps.some((s) => s.line === 7),
    'the GitHub button is separate',
  );
  // two buttons with the same words in different screens are both offered
  const save = await ask(
    {
      'src/Editor.jsx': `export function Editor(){ function onSave(){ fetch('/api/doc',{method:'PUT'}) }
  return <button onClick={onSave}>Save</button> }`,
      'src/Profile.jsx': `export function Profile(){ function keep(){ localStorage.setItem('name','x') }
  return <button onClick={keep}>Save</button> }`,
    },
    'Where would I change the save button?',
  );
  assert.equal(save.status, 'choices');
  assert.deepEqual(save.options.map((o) => o.where).sort(), ['src/Editor.jsx', 'src/Profile.jsx']);
});

test('a plain page: its button, the id a script looks up, the handler and a message to the server', async () => {
  const files = {
    'web/index.html': `<!doctype html>
<body>
  <!-- <button id="joinButton">Join</button> is an old version -->
  <button
    class="go"
    id="joinButton"
  >
    Join the game
  </button>
  <script src="app.js"></script>
</body>`,
    'web/app.js': `const socket = io();
const join = document.getElementById('joinButton');
join.addEventListener('click', joinGame);
function joinGame() {
  socket.emit('joinGame', 7);
}`,
    'server/server.js': `io.on('connection', (client) => {
  client.on('joinGame', handleJoin);
  function handleJoin(code) { rooms.add(code); }
});`,
  };
  const r = await ask(files, 'Where do I change the join the game button?');
  assert.equal(r.status, 'path');
  const [o] = r.options;
  assert.deepEqual(
    o.steps.map((s) => [s.role, at(s), s.evidence]),
    [
      ['control', 'web/index.html:4', 'syntax'],
      ['lookup', 'web/app.js:2', 'id'],
      ['link', 'web/app.js:3', 'id'],
      ['handler', 'web/app.js:4', 'syntax'],
      ['effect', 'web/app.js:5', 'syntax'],
      ['server', 'server/server.js:2', 'name'],
      ['server', 'server/server.js:3', 'syntax'],
    ],
  );
  assert.equal(o.wording.line, 8);
  exact(files, r);
  // with no word search (it failed, or there is none), the page's own script is still followed
  const blind = await whereToChange({
    ...project(files),
    search: undefined,
    question: 'Where do I change the join the game button?',
  });
  assert.deepEqual(
    blind.options[0].steps.map((s) => at(s)),
    o.steps.map((s) => at(s)),
  );
});

test('a framework file route answers a literal address; a filled-in address and a [segment] never match', async () => {
  const files = {
    'components/new-post.tsx': `export function NewPost() {
  async function onClick() {
    await fetch("/api/posts", { method: "POST" })
  }
  async function rename(id) {
    await fetch(\`/api/posts/\${id}\`, { method: "PATCH" })
  }
  return <><button onClick={onClick}>New post</button><button onClick={() => rename(1)}>Rename post</button></>
}`,
    'app/(site)/api/posts/route.ts': `import { db } from "@/lib/db"
export async function GET() { return db.post.findMany() }
export async function POST(req: Request) {
  return db.post.create({ data: {} })
}`,
    'app/api/posts/[id]/route.ts': `export async function PATCH() { return null }`,
    'lib/db.ts': 'export const db = {}',
  };
  const r = await ask(files, 'Where do I change the New post button?');
  const [o] = r.options;
  assert.deepEqual(
    o.steps.map((s) => [s.role, at(s)]),
    [
      ['control', 'components/new-post.tsx:8'],
      ['handler', 'components/new-post.tsx:2'],
      ['effect', 'components/new-post.tsx:3'],
      ['server', 'app/(site)/api/posts/route.ts:3'],
      ['effect', 'app/(site)/api/posts/route.ts:4'],
    ],
  );
  assert.match(o.steps[3].title, /server code for POST \/api\/posts/);
  const rename = await ask(files, 'Where do I change the "Rename post" button?');
  const steps = rename.options[0].steps;
  assert.ok(!steps.some((s) => s.p.includes('[id]')), 'a [segment] route is not matched');
  assert.ok(rename.options[0].stops.some((s) => /built while it runs/.test(s.text)));
});

test('evidence that is not a link stops the path instead of guessing', async () => {
  const files = {
    // same-named function elsewhere, never imported here
    'src/Pay.jsx': `export function Pay(){ return <button onClick={charge}>Pay now</button> }`,
    'src/billing.js': `export function charge(){ db.orders.insert() }`,
    // a prop that two parents fill in differently
    'src/Confirm.jsx': `export function Confirm({ onAccept }) {
  return <button onClick={onAccept}>Confirm order</button>
}`,
    'src/A.jsx': `import { Confirm } from './Confirm.jsx'
export const A = () => <Confirm onAccept={() => fetch('/a')} />`,
    'src/B.jsx': `import { Confirm } from './Confirm.jsx'
export const B = () => <Confirm onAccept={() => fetch('/b')} />`,
  };
  const pay = await ask(files, 'Where do I change the pay now button?');
  assert.equal(pay.status, 'path');
  assert.deepEqual(
    pay.options[0].steps.map((s) => s.p),
    ['src/Pay.jsx'],
  );
  assert.ok(
    pay.options[0].stops.some((s) => /Another file has a function called charge/.test(s.text)),
  );
  const confirm = await ask(files, 'Where do I change the confirm order button?');
  const stop = confirm.options[0].stops.find((s) => /2 places could supply onAccept/.test(s.text));
  assert.ok(stop);
  assert.deepEqual(stop.places.map((x) => x.p).sort(), ['src/A.jsx', 'src/B.jsx']);
  assert.ok(!confirm.options[0].steps.some((s) => /'\/[ab]'/.test(s.code)));
});

test('a mention that is not a control, and nothing at all, are said plainly', async () => {
  const files = {
    'src/util.js': `export const helpText = "Export your data";\nexport function exportCsv(rows){ return rows.join(',') }`,
    'src/main.go': 'package main\nfunc archiveAll() { archive() }',
  };
  const mention = await ask(files, 'Where do I change the archive all button?');
  assert.equal(mention.status, 'matches');
  assert.equal(mention.options.length, 0);
  assert.equal(mention.matches[0].p, 'src/main.go');
  const none = await ask(files, 'Where do I change the dark mode toggle?');
  assert.equal(none.status, 'none');
  assert.deepEqual(none.options, []);
});

test('values that look like secrets never appear in a step, a stop or a suggestion', async () => {
  const key = 'sk_live_9a8b7c6d5e4f3a2b1c0d';
  const files = {
    'src/Billing.jsx': `const STRIPE_SECRET_KEY = "${key}";
const password = "hunter2hunter2";
export function Billing(){
  async function upgrade(){ await fetch('/api/upgrade', { method: 'POST', headers: { Authorization: "Bearer ${key}" } }) }
  return <button onClick={upgrade}>Upgrade plan</button>
}`,
  };
  const r = await ask(files, 'Where do I change the upgrade plan button?');
  const text = JSON.stringify(
    r.options.map((o) => ({ ...o, steps: o.steps.map(({ proof, ...s }) => s) })),
  );
  assert.ok(!text.includes(key));
  assert.ok(!text.includes('hunter2'));
  assert.equal(
    maskSecrets(`const STRIPE_SECRET_KEY = "${key}";`),
    'const STRIPE_SECRET_KEY = "••••";',
  );
  assert.equal(
    maskSecrets('const passwordLabel = "Password";'),
    'const passwordLabel = "Password";',
  );
  assert.equal(maskSecrets('password: "hunter2hunter2"'), 'password: "••••"');
  // the drawer's own check still compares the real lines
  exact(files, r);
});

test('only clear where-to-change phrasings leave the ask box', () => {
  for (const q of [
    'Where do I change the login button?',
    'where would I edit the text of the New post button',
    'Which file do I change to rename the “Save” button?',
    'How do I change the Join Game button?',
    'Where can I change what the save button does?',
  ])
    assert.ok(asksWhereToChange(q), q);
  assert.equal(asksWhereToChange('Where do I change the login button?').subject, 'login');
  assert.equal(
    asksWhereToChange('Where do I change the “Sign In with Email” button?').quoted,
    true,
  );
  assert.equal(
    asksWhereToChange('where would I edit the text of the New post button').wording,
    true,
  );
  for (const q of [
    'What does this project do?',
    'Where is the entry point?',
    'How do I change directory in Python?',
    'How does payment work?',
    'Where are the tests?',
    'Explain the change in the last commit',
    'where do I change',
  ])
    assert.equal(asksWhereToChange(q), null, q);
});

test('suggestions are real captions from this project that lead somewhere', async () => {
  const p = project(SIGNUP);
  const rows = await changeSuggestions({ ...p, signal: new AbortController().signal });
  assert.deepEqual(rows, ['Create account', 'Continue with Google']);
  // the fake button in the test file is never suggested
  assert.ok(!p.reads.some((x) => x.startsWith('test/')));
});

test('bounded, cancellable, and honest about files it could not read', async () => {
  const many = Object.fromEntries(
    Array.from({ length: 200 }, (_, i) => [
      `src/s${i}.jsx`,
      `export function S${i}(){ return <button onClick={go${i}}>Go ${i}</button> }`,
    ]),
  );
  const p = project(many);
  await whereToChange({ ...p, question: 'Where do I change the go button?' });
  assert.ok(p.reads.length <= 25, `read ${p.reads.length} files`);
  await assert.rejects(
    whereToChange({
      ...project(SIGNUP),
      question: 'the Create account button',
      signal: AbortSignal.abort(),
    }),
    { name: 'AbortError' },
  );
  // aborted halfway: it stops reading and never resolves with a late answer
  const slow = project(SIGNUP, { slow: 20 });
  const job = new AbortController();
  const late = whereToChange({
    ...slow,
    question: 'Where do I change the Create account button?',
    signal: job.signal,
  });
  setTimeout(() => job.abort(), 5);
  await assert.rejects(late, { name: 'AbortError' });
  const gone = await ask(SIGNUP, 'Where do I change the Create account button?', {
    fail: new Set(Object.keys(SIGNUP)),
  });
  assert.equal(gone.status, 'unreadable');
  const partial = await ask(SIGNUP, 'Where do I change the Create account button?', {
    fail: new Set(['server/users.js']),
  });
  assert.equal(partial.partial, true);
  assert.equal(partial.status, 'path');
  assert.ok(!partial.options[0].steps.some((s) => s.p === 'server/users.js'));
});

test('a path stays in memory: nothing is fetched, stored, or sent beyond the project reader', async () => {
  const realFetch = globalThis.fetch;
  const touched = [];
  globalThis.fetch = async (...args) => {
    touched.push(String(args[0]));
    throw new Error('no network');
  };
  globalThis.localStorage = {
    setItem: (k) => touched.push('localStorage:' + k),
    getItem: () => null,
    removeItem: () => {},
  };
  try {
    const p = project(SIGNUP);
    const question = 'Where do I change the Create account button?';
    await whereToChange({ ...p, question });
    await changeSuggestions({ ...p, signal: new AbortController().signal });
    assert.deepEqual(touched, []);
    // the search gets words from the subject, never the whole question
    assert.ok(p.searched.length);
    for (const words of p.searched)
      assert.ok(!words.includes(question) && !words.some((w) => w.includes('where do i')));
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.localStorage;
  }
});

test('a line that moved after the search is caught by the drawer’s check', async () => {
  const r = await ask(SIGNUP, 'Where do I change the Create account button?');
  const step = r.options[0].steps[2];
  const edited = SIGNUP[step.p].replace('async function onSubmit', '\nasync function onSubmit');
  assert.ok(sameLines(SIGNUP[step.p], step.proof.line, step.proof.code));
  assert.ok(!sameLines(edited, step.proof.line, step.proof.code));
});

test('the built-in Snake example follows Join Game from its listener to the server, and says its page is missing', async () => {
  // The built-in map keeps each script's first lines, not the page: without the page, the
  // path starts where the script finds the button, and says the words weren't read.
  const snake = FEATURED['HungryTurtleCode/multiplayerSnake'].facts;
  const files = Object.fromEntries(snake.heads.map((h) => [h.p, h.head]));
  const p = { ...project(files), facts: snake };
  const r = await whereToChange({ ...p, question: 'Where do I change the Join Game button?' });
  assert.equal(r.status, 'path');
  const [o] = r.options;
  assert.deepEqual(
    o.steps.map((s) => [s.role, at(s), s.evidence]),
    [
      ['lookup', 'frontend/index.js:17', 'id'],
      ['control', 'frontend/index.js:22', 'syntax'],
      ['handler', 'frontend/index.js:30', 'syntax'],
      ['effect', 'frontend/index.js:32', 'syntax'],
      ['server', 'server/server.js:13', 'name'],
      ['server', 'server/server.js:15', 'syntax'],
    ],
  );
  assert.equal(o.wording, null);
  assert.match(o.steps[1].title, /listens for a click on “joinGameButton”/);
  assert.ok(o.stops.some((s) => /page that shows “joinGameButton” wasn’t read/.test(s.text)));
  for (const s of o.steps) assert.ok(sameLines(files[s.p], s.proof.line, s.proof.code), at(s));
});

test('Bento’s own “Mark all read” leads to its handler and browser storage', async () => {
  const files = Object.fromEntries(
    ['src/ui/Updates.jsx', 'src/hooks/useFollowing.js', 'src/atlas/following.js', 'src/web.js'].map(
      (p) => [p, fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')],
    ),
  );
  const r = await ask(files, 'Where do I change the “Mark all read” button?');
  assert.equal(r.status, 'path');
  const [o] = r.options;
  assert.equal(o.steps[0].role, 'control');
  assert.equal(o.wording.text, 'Mark all read');
  assert.ok(
    o.steps.some((s) => s.kind === 'store' && /localStorage\.setItem/.test(s.code)),
    JSON.stringify(o.steps.map((s) => [s.title, at(s)])),
  );
  exact(files, r);
});

test('on every offline snapshot, each step and suggestion quotes the real file', async () => {
  const root = new URL('./bench/snapshots/', import.meta.url);
  let paths = 0;
  for (const name of fs.readdirSync(root).filter((n) => n.endsWith('.json.gz'))) {
    const { all, texts, full } = JSON.parse(gunzipSync(fs.readFileSync(new URL(name, root))));
    const sizes = new Map(all);
    const facts = core.analyzeFiles({
      all: [...sizes.keys()],
      read: (p) => texts[p] ?? null,
      size: (p) => sizes.get(p) || 0,
      root: 'gh:' + full,
      name: full,
      max: 400,
    });
    const reader = {
      facts,
      search: async (words) => core.searchFiles(Object.keys(texts), words, (p) => texts[p]),
      readFile: async (p) => {
        if (texts[p] == null) throw new Error('not in snapshot');
        return texts[p];
      },
    };
    const ideas = await changeSuggestions({ ...reader, signal: new AbortController().signal });
    for (const q of [...ideas.map((x) => `“${x}”`), 'the save button', 'login']) {
      const r = await whereToChange({ ...reader, question: `Where do I change ${q}?` });
      assert.ok(['path', 'choices', 'matches', 'none', 'unreadable'].includes(r.status), full);
      for (const o of r.options) {
        paths++;
        for (const s of o.steps)
          assert.ok(sameLines(texts[s.p], s.proof.line, s.proof.code), `${full} ${at(s)}`);
      }
    }
  }
  assert.ok(paths >= 5, `only ${paths} paths across the snapshots`);
});

test('a function written onto something is found where it’s written, not where it’s called (Express’s res.sendFile)', async () => {
  const files = {
    'package.json': '{"name":"web","main":"lib/response.js"}',
    'lib/response.js': `const send = require('send');
const res = Object.create(null);
module.exports = res;

res.sendFile = function sendFile (path, done) {
  send(path).pipe(this);
  done();
};

res.download = function download (path, done) {
  return this.sendFile(path, done);
};

function plainCall () {
  return download('x');
}
button.onclick = function () { plainCall(); };
`,
  };
  const text = files['lib/response.js'];
  for (const q of ['sendFile', 'res.sendFile', 'Where would I change sendFile?']) {
    const r = await ask(files, q);
    assert.equal(r.status, 'path', q);
    assert.equal(at(r.options[0]).split(':')[1], String(lineOf(text, 'res.sendFile =')), q);
    assert.match(r.options[0].steps[0].title, /^sendFile decides/);
    assert.ok(r.options[0].impact.some((i) => i.line === lineOf(text, 'this.sendFile')));
    exact(files, r);
  }
  // a plain download() isn't res's own
  const plain = await ask(files, 'plainCall');
  assert.ok(
    plain.options.every((o) => o.steps.every((s) => s.line !== lineOf(text, 'res.download ='))),
  );
});
