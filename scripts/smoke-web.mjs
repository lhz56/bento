// takeitapart.app as it's published, end to end: the site from site/ and Bento in the browser at /try (dist-web/),
// served together the way .github/workflows/pages.yml puts them, then opened in Chromium on a computer and WebKit on
// an iPhone. It checks the site loads, /try's demo plays, every tab opens without an error, and a Python lesson
// runs in the page (Pyodide must load from /try/pyodide/, not the site's root). The visit counter is blocked, so
// nothing is counted. GitHub and the AI are played by this script.
//
//   npm run build:web && node scripts/smoke-web.mjs
// While working on one part, run just that part (names in SECTIONS below), in one browser if that's enough:
//   node scripts/smoke-web.mjs snake
//   SMOKE_ONLY=iPhone node scripts/smoke-web.mjs pulls follow
// WebKit comes from Playwright (npx playwright-core install webkit chromium); WK=/path/to/pw_run.sh picks another build.
import { chromium, devices, webkit } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { fakePrivatePull } from '../test/fixtures/private-pull.mjs';
import { checkCheckout } from './web-checkout.mjs';
import { checkEli5 } from './web-eli5.mjs';
import { checkHome } from './web-home.mjs';
import {
  basketFiles,
  checkBehaviorQuestion,
  checkSourceInView,
  checkProjectQuestion,
  limiterFiles,
  wrappedFiles,
} from './web-project-question.mjs';
import { checkQuizJourney } from './web-quiz-journey.mjs';
import { checkLateEditor, checkSnakeChallenge, snakeFiles } from './web-snake-challenge.mjs';
import { checkWhereToChange, signupFiles } from './web-where-to-change.mjs';

// The parts of the check, in the order they run. Named on the command line, only those run (after a short start that
// leaves the page as a returning visitor finds it), and always the two checks for page errors and missing files.
const SECTIONS = {
  tour: 'the first visit and the demo',
  links: 'puzzles, designs, explainer pages, the home page’s box',
  repo: 'taking a project apart, following it, GitHub’s hourly limit',
  ask: 'questions with no AI, signing in to one, a private repo',
  project: 'questions about a project, its walk and guide, coming back to it',
  eli5: 'a project as a story to play with (what everyone sees first)',
  pulls: 'pull requests',
  follow: 'following projects and the feed',
  home: 'the home page',
  quiz: 'the pull request challenges',
  question: 'a project’s own question, and lines that open in view',
  snake: 'the Snake puzzle, and the editor coming late',
  where: 'where to change something',
  checkout: 'the checkout challenge',
  tabs: 'every tab, and a Python lesson',
};
const only = process.argv.slice(2);
const unknown = only.filter((name) => !Object.hasOwn(SECTIONS, name));
if (unknown.length) {
  console.error(`No section called ${unknown.join(', ')}. The sections:`);
  for (const [name, what] of Object.entries(SECTIONS)) console.error(`  ${name.padEnd(9)} ${what}`);
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB_BUILD = path.join(root, 'dist-web');
const SITE = path.join(root, 'site');
if (!fs.existsSync(path.join(WEB_BUILD, 'index.html'))) {
  console.error('No web build: run `npm run build:web` first.');
  process.exit(1);
}

// Both browsers at the same time, each in a process of its own with its own server and pretend GitHub, so neither can
// touch the other's. Not on CI: GitHub's small machines are too slow for two, and WebKit's timed steps then fail.
// SMOKE_ONLY=iPhone (or computer) runs just that one, here.
if (!process.env.SMOKE_ONLY && !process.env.CI) {
  const children = new Set();
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, () => {
      for (const child of children) child.kill();
      process.exit(1);
    });
  const check = (word) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, process.argv.slice(1), {
        env: { ...process.env, SMOKE_ONLY: word },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      children.add(child);
      for (const out of [child.stdout, child.stderr])
        readline
          .createInterface({ input: out })
          .on('line', (line) => line && console.log(`${word.padEnd(8)} ${line}`));
      child.on('close', (code) => {
        children.delete(child);
        resolve(code === 0);
      });
    });
  const passed = await Promise.all(['computer', 'iPhone'].map(check));
  console.log(passed.every(Boolean) ? '\nBoth browsers passed.' : '\nThe site check failed.');
  process.exit(passed.every(Boolean) ? 0 : 1);
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
};

// a request the published site would answer with 404
const missing = [];
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const inTry = urlPath === '/try' || urlPath.startsWith('/try/');
  let file = inTry ? path.join(WEB_BUILD, urlPath.slice('/try'.length)) : path.join(SITE, urlPath);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file.startsWith(inTry ? WEB_BUILD : SITE) || !fs.existsSync(file)) {
    missing.push(urlPath);
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
// Where a page error came from. The main page collects errors for the whole run, so a check near the end can
// report one from much earlier. Each error and each failed load is noted with the step it came in and when, under a
// fixed name for what was asked for (never its address, what was sent, or what came back). Printed when a check of
// errors fails; SMOKE_TRAIL=1 prints it at the end of every browser.
const KINDS = [
  ['github-search', /api\.github\.com\/search\//],
  ['github-api', /api\.github\.com\//],
  ['py-worker', /\/try\/assets\/pyWorker-[^/\s]*\.js/],
  ['pyodide', /\/try\/pyodide\//],
  ['editor', /\/try\/assets\/Editor-[^/\s]*\.js/],
  ['try-asset', /\/try\/assets\//],
  ['jsdelivr', /(?:cdn|data)\.jsdelivr\.(?:net|com)\//],
  ['raw-github', /raw\.githubusercontent\.com\//],
  ['avatar', /avatars\.githubusercontent\.com\//],
  ['counter', /supabase\.co\b/],
  ['ai', /openrouter\.ai\//],
  ['try-page', /127\.0\.0\.1:\d+\/try\b/],
  ['site', /127\.0\.0\.1:\d+\//],
];
const kindOf = (text) => KINDS.find(([, re]) => re.test(String(text)))?.[0] || 'other';
const whyOf = (text) => {
  const t = String(text || '');
  if (/access control/i.test(t)) return 'access-control';
  if (/cancel/i.test(t)) return 'cancelled';
  if (/abort/i.test(t)) return 'aborted';
  if (/reset/i.test(t)) return 'reset';
  if (/time[ds]? ?out/i.test(t)) return 'timed-out';
  return t ? 'other' : 'none';
};
const trail = {
  at: 0,
  step: 'before the first step',
  prev: '',
  stepAt: 0,
  notes: [],
  dropped: 0,
  quiet: {},
  shown: false,
};
const TRAIL_MAX = 80;
// (the counter and avatars are refused on purpose, every time: counted, not listed)
const QUIET = new Set(['counter', 'avatar']);
function note(what, kind, why = '', page = 'main') {
  if (what === 'load failed' && QUIET.has(kind)) {
    trail.quiet[kind] = (trail.quiet[kind] || 0) + 1;
    return;
  }
  const now = Date.now();
  // (the same thing again in the same step is counted on its note)
  const same = trail.notes.findLast(
    (n) =>
      n.step === trail.step &&
      n.what === what &&
      n.kind === kind &&
      n.why === why &&
      n.page === page,
  );
  if (same) return void same.times++;
  if (trail.notes.length >= TRAIL_MAX) {
    // keep every page error: drop the oldest other note
    const i = trail.notes.findIndex((n) => n.what !== 'page error');
    if (i < 0) return void trail.dropped++;
    trail.notes.splice(i, 1);
    trail.dropped++;
  }
  trail.notes.push({
    t: now - trail.at,
    inStep: now - trail.stepAt,
    step: trail.step,
    after: trail.prev,
    times: 1,
    what,
    kind,
    why,
    page,
  });
}
function printTrail(title) {
  trail.shown = true;
  const s = (ms) => `${(ms / 1000).toFixed(1)}s`;
  console.log(`   ${title}`);
  for (const n of trail.notes)
    console.log(
      `   +${s(n.t)} [${n.page}] ${n.what}: ${n.kind}${n.why ? ` (${n.why})` : ''}${n.times > 1 ? ` ×${n.times}` : ''}, in “${n.step}” +${s(n.inStep)}${n.inStep < 2000 ? ` (after “${n.after}”)` : ''}`,
    );
  if (trail.dropped) console.log(`   (${trail.dropped} older notes not kept)`);
  const quiet = Object.entries(trail.quiet).map(([k, n]) => `${k} ×${n}`);
  if (quiet.length) console.log(`   refused on purpose: ${quiet.join(', ')}`);
}
let part = ''; // the section the next steps belong to ('' always runs)
const section = (/** @type {keyof typeof SECTIONS | ''} */ name) => (part = name);
async function step(name, run) {
  if (part && only.length && !only.includes(part)) return;
  trail.prev = trail.step;
  trail.step = name;
  trail.stepAt = Date.now();
  try {
    const detail = await run();
    console.log(`✓ ${name}${detail ? ` (${detail})` : ''}`);
  } catch (err) {
    failures++;
    // Include the locator and the first actionability check if the browser timed out.
    const reason = String(err.message || err)
      .split('\n')
      .slice(0, 5)
      .join('\n');
    console.log(`✗ ${name}: ${reason}`);
    // what the page was showing, to tell a slow computer from a real problem
    const seen = await current
      ?.evaluate(() => ({
        url: location.pathname + location.search,
        body: document.body.className,
        tour: document.querySelector('.guide-card .gc-h')?.textContent || '',
        main: (document.querySelector('#content, main')?.textContent || '')
          .replace(/\s+/g, ' ')
          .slice(0, 160),
      }))
      .catch((e) => String(e.message).slice(0, 80));
    if (seen) console.log('   the page:', JSON.stringify(seen));
  }
}
let current = null; // the page the steps are on

const webkitBuild =
  process.env.WK ||
  ['webkit-2388', 'webkit-2370', 'webkit-2336']
    .map((dir) => path.join(os.homedir(), 'Library/Caches/ms-playwright', dir, 'pw_run.sh'))
    .find((file) => fs.existsSync(file));

const browsers = [
  {
    label: 'a computer (Chromium)',
    type: chromium,
    device: { viewport: { width: 1400, height: 900 } },
  },
  {
    label: 'an iPhone (WebKit)',
    type: webkit,
    device: devices['iPhone 15 Pro'],
    launch: webkitBuild ? { executablePath: webkitBuild } : {},
  },
];

// (SMOKE_ONLY: just the browsers whose label has that word)
for (const { label, type, device, launch = {} } of browsers.filter(
  (b) => !process.env.SMOKE_ONLY || b.label.includes(process.env.SMOKE_ONLY),
)) {
  console.log(`\n${label}`);
  const browser = await type.launch(launch);
  // Everything here but web-eli5.mjs looks at the page with everything, so ELI5 is off until that check turns it on.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const made = await newContext(options);
    await made.addInitScript(() => {
      try {
        if (!localStorage.getItem('test.eli5') && !localStorage.getItem('bento.eli5'))
          localStorage.setItem('bento.eli5', 'false');
      } catch {}
    });
    return made;
  };
  const context = await browser.newContext(device);
  // nothing is counted, and the real clipboard is never touched
  // (what the counter would have been sent, kept here to check nothing a person typed is in it)
  const counted = [];
  await context.route(/supabase\.co/, (route) => {
    counted.push(route.request().postData() || '');
    return route.abort();
  });
  await context.addInitScript(() => {
    try {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.__copiedByTest = text;
          },
          readText: async () => '',
        },
        configurable: true,
      });
    } catch {}
  });
  // GitHub and the AI are played by this script: nothing is fetched from them, and no AI is asked
  const json = (body, status = 200) => ({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    body: JSON.stringify(body),
  });
  const FILES = {
    'package.json': '{"name":"tiny","dependencies":{"react":"18"}}',
    'src/index.js':
      "import { add } from './add.js';\nimport { start } from './app.js';\nimport { createRoot } from 'react-dom/client';\nadd(1, 2);\ncreateRoot(document.getElementById('root')).render(start());",
    'src/add.js': 'export const add = (a, b) => a + b;',
    'src/app.js': "import { load } from './store.js';\nexport const start = () => load();",
    'src/store.js': 'export const load = () => [];',
  };
  // a small shop: enough files for its 5-step walk (door → where the work starts → the hub → the work → its data)
  const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n');
  // a famous project, as small as its reading guide (atlas/guides.js) needs: one line of it sits deep in a long file
  const EXPRESS = {
    'package.json': '{"name":"express","main":"lib/express.js"}',
    'lib/express.js':
      "var app = require('./application');\nvar req = require('./request');\nvar res = require('./response');\n\nexports = module.exports = createApplication;\n\nfunction createApplication() {\n  return [app, req, res];\n}\n",
    'lib/application.js': `var app = exports = module.exports = {};\n${'// one more line of a long file, to push the next one far down\n'.repeat(1500)}app.use = function use(fn) {\n  return this;\n};\n`,
    'lib/request.js':
      'var req = module.exports = {};\n\nreq.get =\nreq.header = function header(name) {\n  return name;\n};\n',
    'lib/response.js':
      'var res = module.exports = {};\n\nres.send = function send(body) {\n  return this;\n};\n',
  };
  const SHOP = {
    'package.json':
      '{"name":"shop","main":"src/index.js","scripts":{"start":"node src/index.js"},"dependencies":{"express":"4"}}',
    'src/index.js': "import { app } from './server.js';\n\napp.listen(3000);",
    'src/server.js':
      "import express from 'express';\nimport { addToCart } from './cart.js';\nimport { checkout } from './checkout.js';\nimport { priceOf } from './prices.js';\n\nexport const app = express();\n\napp.get('/price/:id', (req, res) => res.json(priceOf(req.params.id)));\napp.post('/cart', (req, res) => res.json(addToCart(req.body)));\napp.post('/checkout', (req, res) => res.json(checkout(req.body)));",
    'src/prices.js':
      'export function priceOf(id) {\n  return { id, cents: 100 * id.length };\n}\nexport const total = (items) => items.reduce((s, i) => s + priceOf(i.id).cents, 0);',
    'src/cart.js':
      "import { priceOf, total } from './prices.js';\nimport { save, load } from './db.js';\n\nexport function addToCart(item) {\n  const cart = load('cart') || [];\n  cart.push({ ...item, price: priceOf(item.id) });\n  save('cart', cart);\n  return { cart, total: total(cart) };\n}\n" +
      lines(50, (i) => `export const rule${i} = (cart) => cart.length > ${i};`),
    'src/checkout.js':
      "import { total } from './prices.js';\nimport { load, save } from './db.js';\n\nexport function checkout() {\n  const cart = load('cart') || [];\n  save('cart', []);\n  return { paid: total(cart) };\n}",
    'src/db.js':
      'const rows = new Map();\nexport const save = (key, value) => rows.set(key, value);\nexport const load = (key) => rows.get(key);',
  };
  const basket = basketFiles();
  const limiter = limiterFiles();
  const wrapped = wrappedFiles();
  const snake = snakeFiles();
  const signup = signupFiles();
  const filesOf = (url) =>
    /\/HungryTurtleCode\/multiplayerSnake\b/.test(url)
      ? snake
      : /\/expressjs\/express\b/.test(url)
        ? EXPRESS
        : /\/pallets\/flask\b/.test(url)
          ? SHOP
          : /\bme\/signup\b/.test(url)
            ? signup
            : /\bme\/shop\b/.test(url)
              ? SHOP
              : /\bme\/basket\b/.test(url)
                ? basket
                : /\bme\/(?:limiter|vault)\b/.test(url)
                  ? limiter
                  : /\bme\/wrapped\b/.test(url)
                    ? wrapped
                    : FILES;
  const asked = [];
  let limited = false; // GitHub's hourly limit reached
  // a private repo of yours: GitHub answers only with your token, and only through its API
  const TOKEN = 'github_pat_TESTONLY0123456789abcdefghij';
  const SECRET = {
    'package.json': '{"name":"secret","dependencies":{"express":"4"}}',
    'src/app.js': "import { price } from './price.js';\nprice(3);",
    'src/price.js': 'export const price = (n) => n * 2;',
  };
  // A PR on a fork, first read without an AI. The default branch has no test and a different price.
  const prHead = 'b'.repeat(40);
  const prPaths = {
    ...SHOP,
    'src/prices.js': 'export function priceOf(id) {\n  return { id, cents: 200 * id.length };\n}',
    'test/prices.test.js':
      "import { priceOf } from '../src/prices.js';\ntest('Two dollars', () => expect(priceOf('a').cents).toBe(200));",
  };
  const prFiles = [
    {
      filename: 'src/prices.js',
      status: 'modified',
      additions: 1,
      deletions: 1,
      patch:
        '@@ -1,3 +1,3 @@\n export function priceOf(id) {\n-  return { id, cents: 100 * id.length };\n+  return { id, cents: 200 * id.length };\n }',
    },
    {
      filename: 'test/prices.test.js',
      status: 'added',
      additions: 2,
      deletions: 0,
      patch:
        "@@ -0,0 +1,2 @@\n+import { priceOf } from '../src/prices.js';\n+test('Two dollars', () => expect(priceOf('a').cents).toBe(200));",
    },
    {
      filename: 'src/old.js',
      status: 'removed',
      additions: 0,
      deletions: 1,
      patch: '@@ -9 +0,0 @@\n-return 100;',
    },
    { filename: 'assets/logo.png', status: 'added', additions: 0, deletions: 0 },
  ];
  const prMeta = {
    number: 17,
    title: 'Two dollars per letter',
    body: 'Private wording from the PR author',
    user: { login: 'someone' },
    head: { sha: prHead, repo: { private: false } },
    base: { sha: 'a'.repeat(40), ref: 'main', repo: { private: false } },
    state: 'open',
    changed_files: 4,
    additions: 3,
    deletions: 2,
  };
  const sentToken = []; // every address the token went to
  const privatePull = { net: { fetch: () => Promise.reject(new Error('Unexpected request')) } };
  fakePrivatePull(privatePull);
  const privateReads = [];
  let feedReads = 0;
  let nextMerge = false;
  let feedLimited = false;
  let pullError = 0;
  context.on('request', (r) => {
    if ((r.headers().authorization || '').includes(TOKEN)) sentToken.push(new URL(r.url()).host);
  });
  await context.route('https://api.github.com/**', (route) => {
    const url = route.request().url();
    if (pullError && /\/pulls\/\d+/.test(url)) return route.fulfill(json({}, pullError));
    if (url.includes('/repos/lhz56/bento/pulls?')) {
      feedReads++;
      if (feedLimited) return route.fulfill(json({}, 429));
      const row = (number, title, day) => ({
        number,
        title,
        state: 'closed',
        merged_at: day ? `2026-10-${day}T12:00:00Z` : null,
      });
      return route.fulfill(
        json([
          row(1, 'The first merge', 11),
          row(10, 'Closed without merging', null),
          row(3, 'A lesson without tests', 17),
          row(2, 'The second merge', 12),
          ...(nextMerge ? [row(7, 'A later fix', 20)] : []),
        ]),
      );
    }
    if (url.includes('/repos/quiet/project/pulls?')) return route.fulfill(json([]));
    if (url.includes('/repos/no/pulls-here/pulls?')) return route.fulfill(json({}, 404));
    if (url === 'https://api.github.com/repos/no/pulls-here')
      return route.fulfill(json({ has_pull_requests: false }));
    if (/\/repos\/lhz56\/bento\/pulls\/(3|7)(?:\/|$|\?)/.test(url)) {
      const number = Number(new URL(url).pathname.split('/')[5]);
      const range = number === 7 ? '-9999 +10000' : '-105 +107';
      const fix = {
        filename: 'src/ui/Stage.jsx',
        status: 'modified',
        additions: 1,
        deletions: 1,
        patch: `@@ ${range} @@\n-{tab && <Tests />}\n+{tab && lesson?.tests && <Tests />}`,
      };
      return route.fulfill(
        json(
          url.includes('/files?')
            ? [fix]
            : {
                ...prMeta,
                number,
                changed_files: 1,
                title: 'A lesson without tests',
                merged: true,
              },
        ),
      );
    }
    if (url.includes('/repos/lhz56/bento/git/trees/' + prHead))
      return route.fulfill(json({ tree: [] }));
    if (url.includes('/repos/bento-test/shop/')) {
      if (route.request().headers().authorization !== `Bearer ${TOKEN}`)
        return route.fulfill(json({}, 404));
      privateReads.push(url);
      return privatePull.net.fetch(url).then(async (res) => route.fulfill(json(await res.json())));
    }
    if (url.includes('/me/shop/pulls/17'))
      return route.fulfill(json(url.includes('/files?') ? prFiles : prMeta));
    if (url.includes('/me/shop/pulls/18')) return route.fulfill(json({}, 404));
    if (url.includes('/me/shop/pulls/20')) {
      const checkout = [
        {
          filename: 'src/init.js',
          status: 'added',
          additions: 3,
          deletions: 0,
          patch: '@@ -0,0 +1,3 @@\n+register(cart);\n+register(shop);\n+register(account);',
        },
        {
          filename: 'src/shipping.js',
          status: 'modified',
          additions: 1,
          deletions: 1,
          patch:
            '@@ -6,4 +6,4 @@\n function shipping(total) {\n-  if (total >= 70) return 0;\n+  if (total >= 80) return 0;\n   return 5;\n }',
        },
      ];
      return route.fulfill(
        json(
          url.includes('/files?')
            ? checkout
            : {
                ...prMeta,
                title: 'Raise the free shipping minimum',
                number: 20,
                changed_files: 2,
                additions: 4,
                deletions: 1,
              },
        ),
      );
    }
    if (url.includes('/me/shop/pulls/19')) {
      if (!url.includes('/files?'))
        return route.fulfill(json({ ...prMeta, number: 19, changed_files: 3000, merged: true }));
      const offset = 100 * (Number(new URL(url).searchParams.get('page')) - 1);
      return route.fulfill(
        json(
          Array.from({ length: 100 }, (_, i) => ({
            filename: `src/long-folder-name/component-with-a-long-name-${offset + i + 1}.js`,
            status: 'modified',
            additions: 1,
            deletions: 1,
            patch: '@@ -25 +25 @@\n-return false;\n+return true;',
          })),
        ),
      );
    }
    if (url.includes('/me/shop/git/trees/' + prHead))
      return route.fulfill(
        json({
          tree: Object.entries(prPaths).map(([path, text], i) => ({
            type: 'blob',
            path,
            size: text.length,
            sha: String(i + 1).padStart(40, '0'),
          })),
        }),
      );
    if (/\/repos\/me\/secret\b/.test(url)) {
      if (route.request().headers().authorization !== `Bearer ${TOKEN}`)
        return route.fulfill(json({ message: 'Not Found' }, 404));
      if (/\/git\/trees\//.test(url))
        return route.fulfill(
          json({
            tree: Object.entries(SECRET).map(([p, x]) => ({
              path: p,
              type: 'blob',
              size: x.length,
            })),
          }),
        );
      const file = decodeURIComponent(url.split('/contents/')[1] || '').split('?')[0];
      if (file)
        return SECRET[file]
          ? route.fulfill({ ...json(null), contentType: 'text/plain', body: SECRET[file] })
          : route.fulfill(json({ message: 'Not Found' }, 404));
      return route.fulfill(
        json({ full_name: 'me/secret', description: 'A private app', private: true, owner: {} }),
      );
    }
    if (limited) return route.fulfill(json({ message: 'rate limit' }, 403));
    if (/\/git\/trees\//.test(url))
      return route.fulfill(
        json({
          tree: Object.entries(filesOf(url)).map(([p, x]) => ({
            path: p,
            type: 'blob',
            size: x.length,
          })),
        }),
      );
    if (/\/commits\?since=/.test(url))
      return route.fulfill(
        json([
          { sha: 'c', commit: { message: 'Add subtract' }, parents: [{ sha: 'b' }] },
          { sha: 'b', commit: { message: 'Tidy add' }, parents: [{ sha: 'a' }] },
        ]),
      );
    if (/\/compare\/a\.\.\.HEAD/.test(url))
      return route.fulfill(
        json({
          files: [
            {
              filename: 'src/add.js',
              status: 'modified',
              additions: 2,
              deletions: 1,
              patch:
                '@@ -1 +1 @@\n-export const add = (a,b) => a+b;\n+export const add = (a, b) => a + b;',
            },
            {
              filename: 'src/index.js',
              status: 'modified',
              additions: 1,
              deletions: 1,
              patch:
                "@@ -2,3 +2,3 @@\n import { start } from './app.js';\n import { createRoot } from 'react-dom/client';\n-add(1, 1);\n+add(1, 2);",
            },
            { filename: 'src/store.js', status: 'modified', additions: 1, deletions: 0 },
            { filename: 'src/old.js', status: 'removed', additions: 0, deletions: 9 },
          ],
        }),
      );
    // (the same files in a private repo: asked, but never counted)
    if (/\/repos\/me\/vault\b/.test(url)) {
      const file = decodeURIComponent(url.split('/contents/')[1] || '').split('?')[0];
      if (file)
        return limiter[file]
          ? route.fulfill({ ...json(null), contentType: 'text/plain', body: limiter[file] })
          : route.fulfill(json({ message: 'Not Found' }, 404));
      return route.fulfill(
        json({ full_name: 'me/vault', description: 'A job queue', private: true, owner: {} }),
      );
    }
    if (/\/repos\/me\/wrapped\b/.test(url))
      return route.fulfill(
        json({ full_name: 'me/wrapped', description: 'A job queue', private: false, owner: {} }),
      );
    if (/\/repos\/me\/limiter\b/.test(url))
      return route.fulfill(
        json({ full_name: 'me/limiter', description: 'A job queue', private: false, owner: {} }),
      );
    if (/\/repos\/me\/signup\b/.test(url))
      return route.fulfill(
        json({ full_name: 'me/signup', description: 'A sign-up form', private: false, owner: {} }),
      );
    if (/\/repos\/me\/basket\b/.test(url))
      return route.fulfill(
        json({ full_name: 'me/basket', description: 'A small basket', private: false, owner: {} }),
      );
    if (/\/repos\/(expressjs\/express|pallets\/flask)\b/.test(url))
      return route.fulfill(
        json({
          full_name: /flask/.test(url) ? 'pallets/flask' : 'expressjs/express',
          description: 'A famous one',
          private: false,
          owner: {},
        }),
      );
    if (/\/repos\/me\/shop\b/.test(url))
      return route.fulfill(
        json({ full_name: 'me/shop', description: 'A small shop', stargazers_count: 5, owner: {} }),
      );
    if (/\/repos\//.test(url))
      return route.fulfill(
        json({ full_name: 'me/tiny', description: 'A tiny app', stargazers_count: 3, owner: {} }),
      );
    return route.fulfill(json({ items: [] }));
  });
  await context.route('https://data.jsdelivr.com/**', (route) =>
    route.fulfill(
      json({
        files: Object.entries(filesOf(route.request().url())).map(([p, x]) => ({
          name: `/${p}`,
          size: x.length,
        })),
      }),
    ),
  );
  await context.route('https://raw.githubusercontent.com/**', (route) => {
    const url = route.request().url();
    if (url.includes('/me/shop/' + prHead + '/')) {
      const p = url.split(prHead + '/')[1];
      return route.fulfill({ ...json(null), contentType: 'text/plain', body: prPaths[p] || '' });
    }
    const file = new URL(url).pathname.split('/HEAD/')[1];
    const files = filesOf(url);
    return files[file]
      ? route.fulfill({ ...json(null), contentType: 'text/plain', body: files[file] })
      : route.fulfill({ ...json(null), status: 404, body: '' });
  });
  await context.route('https://avatars.githubusercontent.com/**', (route) => route.abort());
  // Wikipedia, for a question no lesson is about: played here, never the real one. It knows one article ("hash
  // table", the name people ask for as "hash map"); anything else it has nothing on
  const wikiAsked = [];
  await context.route('https://en.wikipedia.org/**', (route) => {
    const url = new URL(route.request().url());
    wikiAsked.push(url.searchParams.get('titles') || url.searchParams.get('gsrsearch') || '');
    const known = /^hash map/i.test(wikiAsked.at(-1));
    return route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        query: {
          pages: known
            ? [
                {
                  title: 'Hash table',
                  extract:
                    'In computer science, a hash table is a data structure that maps keys to values.',
                  fullurl: 'https://en.wikipedia.org/wiki/Hash_table',
                },
              ]
            : [],
        },
      }),
    });
  });
  await context.route('https://openrouter.ai/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill(json({}));
    if (url.pathname === '/auth') {
      asked.push({ auth: url.searchParams });
      const back = new URL(url.searchParams.get('callback_url'));
      back.search = new URLSearchParams({ code: 'c0de', state: url.searchParams.get('state') });
      // (a page, not a redirect: WebKit doesn't follow a faked one)
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `<script>location.replace(${JSON.stringify(String(back))})</script>`,
      });
    }
    asked.push({ path: url.pathname, body: req.postDataJSON(), key: req.headers().authorization });
    if (url.pathname === '/api/v1/auth/keys') return route.fulfill(json({ key: 'test-key' }));
    const blocks = [
      { t: 'title', title: 'Made by the test', kicker: '', lang: 'javascript', concepts: [] },
      { t: 'p', md: 'It works.' },
      { t: 'code', file: 'a.js', code: 'show([1, 2])' },
      { t: 'pseudo', lines: ['show two bars'] },
    ];
    const text = blocks.map((b) => JSON.stringify(b)).join('\n');
    const sse = text
      .match(/[\s\S]{1,40}/g)
      .map((content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`)
      .join('');
    return route.fulfill({
      ...json(null),
      contentType: 'text/event-stream',
      body: `: OPENROUTER PROCESSING\n\n${sse}data: [DONE]\n\n`,
    });
  });
  const page = await context.newPage();
  current = page;
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(err.message);
    note('page error', kindOf(err.message), whyOf(err.message));
  });
  // every load that fails, on this page or another of this browser (a load cut short when a page is left counts)
  trail.at = Date.now();
  trail.notes.length = trail.dropped = 0;
  trail.quiet = {};
  trail.shown = false;
  trail.step = 'before the first step';
  context.on('requestfailed', (r) => {
    let tab = 'other';
    try {
      if (r.frame().page() === page) tab = 'main';
    } catch {} // (a worker's own load may have no frame)
    note('load failed', kindOf(r.url()), whyOf(r.failure()?.errorText), tab);
  });
  missing.length = 0;

  await step('the site loads', async () => {
    await page.goto(`${base}/`);
    const title = await page.title();
    if (!/Bento/.test(title)) throw new Error(`title is “${title}”`);
    return title;
  });

  const press = (sel) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => el.click());
  // Learn, where a link or a question goes in (/try itself opens on Explore)
  const learn = async () => {
    await page
      .getByRole('button', { name: 'Learn', exact: true })
      .first()
      .evaluate((el) => el.click());
    await page.locator('.wst-known button').first().waitFor();
  };
  const enter = async (text) => {
    if (!(await page.locator('.wst-box').count())) await learn();
    await page.locator('.wst-box input').fill(text);
    await page.locator('.wst-box').evaluate((form) => form.requestSubmit());
  };
  const noSheet = async () => {
    if (await page.locator('.web-sheet').count()) throw new Error('a sheet got in the way');
  };
  const square = (n) =>
    page
      .locator('.desk-stage .cgrid i')
      .nth(n)
      .evaluate((el) => el.click());
  // the tour's card says this, and what it lights can really be pressed: on screen, with nothing over it (the blur
  // has a hole there)
  const ringed = async (say, target) => {
    await page.locator('.guide-card', { hasText: say }).waitFor({ timeout: 25000 });
    // a slow computer is still sliding the drawer up: give it time to arrive
    let over = '';
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(400);
      over = await target.first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return el.contains(top) ? '' : `.${top?.className || 'nothing'}`;
      });
      if (!over) break;
    }
    if (over) throw new Error(`“${say}”: covered by ${over}`);
    await noSheet();
  };
  const next = async (say) => {
    await page.locator('.guide-card', { hasText: say }).waitFor({ timeout: 25000 });
    await press('.gc-next');
  };
  if (only.length && only[0] !== 'tour')
    await step('(start: a returning visitor)', async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.wst-box input').waitFor({ timeout: 20000 });
      await page.evaluate(() => localStorage.setItem('bento.web.seen', '1'));
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      await page.waitForLoadState('networkidle');
    });

  section('tour');
  await step(
    '/try’s first visit is the box to paste a project in, and the demo is one press away',
    async () => {
      await page.goto(`${base}/try/`);
      // a first visit lands where your own project goes in, with a few to open in one press: no demo playing
      await page.locator('.wst-box input').waitFor({ timeout: 20000 });
      if ((await page.locator('.wst-known button').count()) < 3) throw new Error('no examples');
      await page.waitForTimeout(800);
      if (await page.locator('.guide-card').count()) throw new Error('the demo started by itself');
      await press('.wst-again');
      if (!counted.some((b) => b.includes('try:first-choice-demo')))
        throw new Error('the first choice wasn’t counted');
      // the demo starts inside its own small app, and the first thing it asks for is a press
      await ringed(
        'This is a food delivery app',
        page.locator('.fnode, .vf-node, .fx-n').filter({ hasText: 'The route finder' }),
      );
    },
  );

  await step('pressing it opens its real code, and says what to ask', async () => {
    await page
      .locator('.fnode, .vf-node, .fx-n')
      .filter({ hasText: 'The route finder' })
      .first()
      .evaluate((el) => el.click());
    await page.locator('.guide-card', { hasText: 'Its real code' }).waitFor({ timeout: 25000 });
    await page.locator('.drawer[aria-label="File"] .cm-content').waitFor();
    const code = await page.locator('.drawer[aria-label="File"] .cm-content').innerText();
    if (!/function findWay/.test(code)) throw new Error('its code isn’t there');
    await page.locator('.gc-ask', { hasText: 'How does the route finder work?' }).waitFor();
  });

  await step('asking writes a lesson that runs', async () => {
    await press('.gc-ask');
    await next('A lesson, written for you');
    await ringed('Press an orange street', page.locator('.desk-stage .cgrid i').nth(16));
  });

  await step('closing a street changes the code, and it finds another way', async () => {
    const town = () =>
      page.locator('.desk-main .cm-content').evaluate((el) => el.textContent.slice(0, 160));
    const before = await town();
    await square(0); // the kitchen stays open
    await square(16);
    await page.locator('.guide-card', { hasText: 'found another way' }).waitFor({ timeout: 12000 });
    if ((await town()) === before) throw new Error('the code didn’t change');
    await noSheet();
  });

  await step('with every way closed it says so, and opening one helps', async () => {
    await square(1);
    await square(12);
    await page.locator('.guide-card', { hasText: 'No way through' }).waitFor({ timeout: 12000 });
    await square(12);
    await page.locator('.desk-stage').getByText('the way there').waitFor({ timeout: 12000 });
  });

  await step('it ends with a rundown, then Explore, and doesn’t play again', async () => {
    await press('.gc-next');
    await next('That’s Bento');
    await page.locator('.ex-start button').first().waitFor();
    if (await page.locator('body.guiding').count()) throw new Error('still showing');
    await noSheet();
    await page.goto(`${base}/try/`);
    await page.locator('.ex-start button').first().waitFor();
    await page.waitForTimeout(800);
    if (await page.locator('.guide-card').count()) throw new Error('it played again');
    if (await page.locator('.site-try').count())
      throw new Error('offers a website, which needs the Mac');
  });

  await step('it can be skipped, watched again, and found again if you wander off', async () => {
    await learn();
    await press('.wst-again');
    await page.locator('.guide-card', { hasText: 'a food delivery app' }).waitFor();
    await page.locator('.atlas').waitFor();
    // wander off: the project goes out of sight until the tour notices, however slow the machine is (a fixed five
    // seconds was too short on a busy runner, and the step timed out waiting for the way back)
    await page.evaluate(() => {
      /** @type {HTMLElement} */ (document.querySelector('.atlas')).style.display = 'none';
    });
    await page.locator('.guide-back').waitFor({ timeout: 30000 });
    await page.evaluate(() => {
      /** @type {HTMLElement} */ (document.querySelector('.atlas')).style.display = '';
    });
    await press('.guide-back');
    await page
      .locator('.guide-card', { hasText: 'a food delivery app' })
      .waitFor({ timeout: 8000 });
    await press('.gc-skip');
    await page.locator('.ex-start button').first().waitFor();
    if (await page.locator('body.showing').count()) throw new Error('still showing');
  });

  await step('a first visit goes straight to your own project, counted as a paste', async () => {
    await page.evaluate(() => localStorage.removeItem('bento.web.seen'));
    await page.goto(`${base}/try/`);
    await page.locator('.wst-box input').waitFor({ timeout: 20000 });
    await page.locator('.wst-box input').fill('https://github.com/me/tiny');
    await page.locator('.wst-box').evaluate((form) => form.requestSubmit());
    await page.locator('.plain-card').waitFor({ timeout: 15000 });
    if (await page.locator('.guide-card, body.showing').count()) throw new Error('the tour is up');
    if (!counted.some((b) => b.includes('try:first-choice-paste')))
      throw new Error('the first choice wasn’t counted');
    if (!(await page.evaluate(() => localStorage.getItem('bento.web.seen'))))
      throw new Error('the next visit would be a first one again');
  });

  section('links');
  await step(
    'today’s puzzle is on Explore, and a sent link opens it (or a design), not the demo',
    async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.dy .dy-week i.now').waitFor({ timeout: 15000 });
      await press('.dy .btn');
      await page.locator('.pz-card').waitFor({ timeout: 15000 });
      await page.evaluate(() => localStorage.removeItem('bento.web.seen'));
      await page.goto(`${base}/try/?daily=2`);
      await page.locator('.pz-card').waitFor({ timeout: 15000 });
      if (await page.locator('.guide-card').count()) throw new Error('the tour is in the way');
      if (/daily/.test(page.url())) throw new Error('the link’s ?daily stayed in the address');
      // a reminder's link names no day: it opens whichever puzzle is today's
      await page.goto(`${base}/try/?daily=today`);
      await page.locator('.pz-card').waitFor({ timeout: 15000 });
      if (/daily/.test(page.url())) throw new Error('the reminder’s ?daily stayed in the address');
      await page.goto(`${base}/try/?design=payments`);
      await page.locator('.ds-top').waitFor({ timeout: 15000 });
      // Escape closes it; the check waits for it to go, since Explore is already there underneath. (It listens for
      // Escape once it has drawn, and a slow computer can show it a moment before that: pressed again, as you would.)
      let closed = false;
      for (let i = 0; i < 6 && !closed; i++) {
        await page.keyboard.press('Escape');
        closed = await page
          .locator('.ds-top')
          .waitFor({ state: 'detached', timeout: 2500 })
          .then(() => true)
          .catch(() => false);
      }
      if (!closed) throw new Error('the design didn’t close');
      await page.locator('.dy').waitFor();
      await page.evaluate(() => localStorage.setItem('bento.web.seen', '1'));
    },
  );

  await step(
    'the whole loop: a story is timed and checked, and a job posting becomes a mock loop',
    async () => {
      await page.goto(`${base}/try/?design=payments`);
      await page.locator('.ds-top').waitFor({ timeout: 15000 });
      await page.keyboard.press('Escape');
      await press('.lp-card:has-text("Behavioral")');
      const boxes = page.locator('.lp-box textarea');
      await boxes.nth(0).fill('Last spring our team was shipping a new checkout.');
      await boxes.nth(1).fill('I owned the retry logic.');
      await boxes
        .nth(2)
        .fill(
          'I wrote a short doc with both options and I built a test that replayed it. '.repeat(12),
        );
      await boxes.nth(3).fill('Duplicate charges went from 14 a week to 0.');
      await page.locator('.lp-side.ok').waitFor();
      const takes = await page.locator('.lp-meter b').textContent();
      if (!/^[12]:\d\d$/.test(takes)) throw new Error(`the story takes ${takes} to say`);
      await press('.lpx .ds-top .ib');
      await press('.lp-card:has-text("From a job posting")');
      await page
        .locator('.lp-paste textarea')
        .fill(
          'We are hiring a backend engineer to build reliable distributed payment systems in Python, with partners across the company.',
        );
      await page.locator('.lp-row:has-text("Fault-Tolerant Work Queue")').waitFor();
      await press('.lp-side .rd2-big');
      await page.locator('.lp-track.big .now:has-text("Coding")').waitFor();
      await press('.lpx .ds-top .ib');
      await page.locator('.lp-card.main:has-text("in progress")').waitFor();
    },
  );

  await step(
    'the explainer pages open, and their buttons open the same thing in /try',
    async () => {
      for (const [url, h1] of [
        ['/how/', 'How popular projects work'],
        ['/how/react/', 'How React works'],
        ['/algorithms/', 'Algorithms, explained from the slow way up'],
        ['/algorithms/bloom-filter/', 'Bloom filter'],
        ['/system-design/payments/', 'Design a payments system'],
      ]) {
        await page.goto(base + url);
        const seen = await page.locator('h1').textContent();
        if (seen !== h1) throw new Error(`${url} is headed “${seen}”`);
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1))
          throw new Error(`${url} scrolls sideways`);
      }
      await page.goto(`${base}/algorithms/binary-search/`);
      await page.locator('.pg-more summary').last().waitFor();
      await press('.pg-last .btn:not(.ghost)');
      await page.locator('.pz-card').waitFor({ timeout: 20000 });
      if (/puzzle=/.test(page.url())) throw new Error('the link’s ?puzzle stayed in the address');
      if (await page.locator('.guide-card').count()) throw new Error('the tour is in the way');
      await page.goto(`${base}/try/?idea=bloom&from=page`);
      await page
        .getByText('How Chrome checked millions of bad links')
        .locator('visible=true')
        .first()
        .waitFor({ timeout: 20000 });
    },
  );

  await step('a shared link opens its project, not the demo', async () => {
    await page.evaluate(() => localStorage.removeItem('bento.web.seen'));
    await page.goto(`${base}/try/?repo=me/tiny`);
    await page.locator('.plain-card').waitFor({ timeout: 15000 });
    if (await page.locator('.guide-card').count()) throw new Error('the tour is in the way');
    await page.evaluate(() => localStorage.setItem('bento.web.seen', '1'));
    await page.goto(`${base}/try/`);
    // /try/ opens on Explore, whose first loads (a shelf's search, Python's worker) finish before the next step
    // leaves: WebKit reports a load cut short by leaving the page as an error of the page
    await page.locator('.ex-start button').first().waitFor();
    await page.waitForLoadState('networkidle');
  });

  await step('the home page’s box and examples open a project in /try, counted', async () => {
    await page.goto(`${base}/`);
    const box = page.locator('[data-paste] input[name="repo"]');
    // something that isn't a project says so, and goes nowhere
    await box.fill('hello there');
    await page.locator('[data-paste]').evaluate((form) => form.requestSubmit());
    await page.locator('[data-paste-bad]').waitFor({ timeout: 5000 });
    if (!/\/$/.test(new URL(page.url()).pathname)) throw new Error('it left the page');
    await box.fill('https://github.com/me/tiny');
    await page.locator('[data-paste]').evaluate((form) => form.requestSubmit());
    await page.locator('.plain-card').waitFor({ timeout: 20000 });
    if (!counted.some((b) => b.includes('home-paste'))) throw new Error('the paste wasn’t counted');
    if (counted.some((b) => /me\/tiny/.test(b))) throw new Error('what was pasted was sent');
    // nothing moves while the page settles: the box stays where it was drawn
    await page.goto(`${base}/`);
    const at = (await box.boundingBox())?.y;
    await page.waitForTimeout(1200);
    if (Math.abs(((await box.boundingBox())?.y ?? 0) - (at ?? 0)) > 1)
      throw new Error('the box moved as the page loaded');
    const example = page.locator('.examples a:visible').first();
    if (device.hasTouch) {
      // Keep the target clear of the bottom of WebKit's visual viewport and use a real tap.
      await example.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await example.tap();
    } else await example.click();
    // (a walkthrough opens at once, with nothing fetched; a phone's one example is a project)
    await page.locator('#root .fp .e5-go, .atlas').first().waitFor({ timeout: 20000 });
    if (!counted.some((b) => b.includes('home-example')))
      throw new Error('the example wasn’t counted');
    if (await page.locator('.guide-card').count()) throw new Error('the demo is in the way');
    // (nothing still downloading when the next step leaves the page: WebKit reports a download cut short as an error)
    await page.waitForLoadState('networkidle');
  });

  await step('editing code never brings up the sheet', async () => {
    // the page was just loaded: wait until the app has put its test hook there (it once wasn't, on a slow runner)
    await page.waitForFunction(() => typeof window.__openLesson === 'function', null, {
      timeout: 30000,
    });
    await page.evaluate(() =>
      window.__openLesson({
        id: 'web-edit',
        q: 'edit me',
        mode: 'explain',
        lang: 'javascript',
        level: 'student',
        status: 'done',
        title: 'Edit me',
        kicker: '',
        concepts: [],
        story: [{ t: 'p', md: '.' }],
        code: 'show([1, 2])\n// ' + 'longword'.repeat(160),
        file: 'a.js',
        pseudo: ['show two bars'],
        notes: [],
        steps: [],
        chat: [],
        createdAt: Date.now(),
        builtin: true,
      }),
    );
    await page.locator('.cm-content').first().waitFor({ state: 'attached' });
    await page.waitForFunction(() => {
      const scroller = document.querySelector('.cm-scroller');
      const line = scroller?.querySelector('.cm-line:last-child');
      const gutter = scroller?.querySelector('.cm-gutters');
      return (
        line?.textContent.includes('longword') &&
        gutter &&
        getComputedStyle(gutter).position !== 'sticky' &&
        line.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(line).lineHeight) &&
        scroller.scrollWidth <= scroller.clientWidth + 1
      );
    });
    await page.evaluate(() => {
      const el = document.querySelector('.cm-content');
      /** @type {any} */ (el).cmTile?.view?.dispatch?.({
        changes: { from: 0, insert: 'show([3])\n' },
      });
      /** @type {any} */ (el).cmView?.view?.dispatch?.({
        changes: { from: 0, insert: 'show([3])\n' },
      });
    });
    const text = await page
      .locator('.cm-content')
      .first()
      .evaluate((el) => el.textContent);
    if (!text.includes('show([3])')) throw new Error('the edit didn’t happen');
    await page.waitForTimeout(4500);
    await noSheet();
    await page.goto(`${base}/try/`);
    await page.locator('.ex-start button').first().waitFor();
  });

  section('repo');
  await step('any public repo is taken apart, with no AI', async () => {
    await enter('https://github.com/me/tiny');
    await page.locator('.plain-card').waitFor({ timeout: 15000 });
    const text = await page.locator('.atlas').innerText();
    if (!/A tiny app/.test(text) || !/React/.test(text)) throw new Error('its facts are missing');
    // counted: that it worked, and never which repo it was
    if (!counted.some((b) => b.includes('try:repo-ok'))) throw new Error('repo-ok wasn’t counted');
    if (counted.some((b) => /me\/tiny|tiny/.test(b))) throw new Error('the repo’s name was sent');
  });

  await step('on a phone, the project page’s own buttons are 44 points to a finger', async () => {
    if (!(await page.locator('.ph-get').count())) return 'not a phone';
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('.ph-get, .ph-round, .ab-nav button, .ab-more')]
        .map((el) => [el.className, el.getBoundingClientRect()])
        .filter(([, r]) => r.width && (Math.round(r.width) < 44 || Math.round(r.height) < 44))
        .map(([c, r]) => `${c} ${Math.round(r.width)}×${Math.round(r.height)}`),
    );
    if (small.length) throw new Error(`too small: ${small.join(', ')}`);
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/tap-${Date.now()}.png` });
  });

  await step('a project can be followed and unfollowed from its actions', async () => {
    const phone = /iPhone/.test(label);
    const button = page.locator('.ab-act .follow-project');
    for (const action of ['Follow', 'Unfollow']) {
      if (phone) await page.locator('.ph-round').tap();
      await button.waitFor();
      // On a phone the accessible name becomes the entire visible menu row. A long project
      // name here pushes the actual action out of view.
      if ((await button.getAttribute('aria-label')) !== `${action} in Bento`)
        throw new Error('unclear Follow action');
      if (phone) {
        if ((await button.evaluate((el) => el.clientHeight)) < 44)
          throw new Error('Follow is too small to tap');
        await button.tap();
      } else await button.click();
      await page.locator(`.follow-project[aria-pressed="${action === 'Follow'}"]`).waitFor({
        state: 'attached',
      });
    }
    if (await page.evaluate(() => localStorage.getItem('bento.following')))
      throw new Error('the last unfollowed project was kept');
  });

  await step('opened again, it comes from this browser', async () => {
    limited = true;
    await page.goto(`${base}/try/?repo=me/tiny`);
    await page.locator('.plain-card').waitFor({ timeout: 15000 });
    if (/[?&]repo=/.test(page.url())) throw new Error('the link is still in the address bar');
  });

  await step('GitHub’s hourly limit: the mirror answers instead', async () => {
    await page.goto(`${base}/try/?repo=you/other`);
    await page.locator('.plain-card').waitFor({ timeout: 15000 });
    limited = false;
  });

  section('ask');
  await step(
    'a finished day offers a reminder: a calendar file, or a Google Calendar link',
    async () => {
      // (written from a plain page of the same site, where the app isn't running to save its own copy over it)
      await page.goto(`${base}/robots.txt`);
      await page.evaluate(() => {
        const d = new Date();
        const two = (n) => String(n).padStart(2, '0');
        const key = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
        const progress = JSON.parse(localStorage.getItem('bento.progress') || '{}');
        progress.dailies = {
          ...progress.dailies,
          [key]: { s: [true, false, false], at: Date.now() },
        };
        localStorage.setItem('bento.progress', JSON.stringify(progress));
      });
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      await learn();
      await page.locator('.wst .dy.done').waitFor({ timeout: 15000 });
      await press('.wst .dy-remind');
      const google = await page.locator('.wst .dy-cal a').getAttribute('href');
      const u = new URL(google);
      if (
        u.hostname !== 'calendar.google.com' ||
        u.searchParams.get('recur') !== 'RRULE:FREQ=DAILY'
      )
        throw new Error(google);
      const [file] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        press('.wst .dy-cal button'),
      ]);
      if (!/\.ics$/.test(file.suggestedFilename())) throw new Error(file.suggestedFilename());
      await page.evaluate(() => {
        const progress = JSON.parse(localStorage.getItem('bento.progress') || '{}');
        delete progress.dailies;
        localStorage.setItem('bento.progress', JSON.stringify(progress));
      });
      return file.suggestedFilename();
    },
  );

  await step(
    'a question a ready-made lesson answers opens that lesson, and the exact question is one press away',
    async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      await enter('how does git work');
      await page.locator('.reopened:has-text("Ready-made")').waitFor({ timeout: 20000 });
      const title = await page.locator('.story-head h1:not(.sr-only)').first().innerText();
      if (!/git/i.test(title)) throw new Error(`opened “${title}”`);
      if (await page.locator('.web-sheet').count()) throw new Error('the sheet came up as well');
      // it ends with a reason to come back tomorrow: today's puzzle and a reminder
      await page.locator('.dy-back').waitFor({ timeout: 10000 });
      if (!(await page.locator('.dy-back a[href="?daily=today"]').count()))
        throw new Error('no link to today’s puzzle at the end');
      if (!(await page.locator('.dy-back .dy-remind').count())) throw new Error('no reminder');
      if (!counted.some((b) => b.includes('try:comeback-shown'))) throw new Error('not counted');
      await press('.reopened .link');
      await page.locator('.web-sheet h2:has-text("Ready now")').waitFor();
      const cards = await page.locator('.web-sheet .wst-opt.ready b').allInnerTexts();
      if (cards.length < 1 || cards.includes(title) || !cards.every((c) => /git/i.test(c)))
        throw new Error(cards.join('|'));
      await press('.web-sheet .wst-opt.ready >> nth=0');
      await page.locator('.web-sheet').waitFor({ state: 'detached' });
      await page.waitForFunction(
        (was) => document.querySelector('.story-head h1:not(.sr-only)')?.textContent !== was,
        title,
      );
      return `${title} → ${cards[0]}`;
    },
  );

  await step(
    'a question about a project the site explains offers that page, and it opens',
    async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      await enter('how does zustand work');
      await page.locator('.web-sheet h2:has-text("Ready now")').waitFor({ timeout: 15000 });
      const card = page.locator('.web-sheet .wst-opt.ready', { hasText: 'How Zustand works' });
      if (!(await card.count())) throw new Error('the page isn’t offered');
      const [tab] = await Promise.all([
        page.context().waitForEvent('page', { timeout: 15000 }),
        card.first().evaluate((el) => el.click()),
      ]);
      await tab.waitForLoadState();
      const said = await tab.locator('h1').first().innerText();
      await tab.close();
      if (!/\/how\/zustand\/$/.test(tab.url()) || !/Zustand/.test(said))
        throw new Error(`opened ${tab.url()}: ${said}`);
      return said;
    },
  );

  await step(
    'a question no lesson is named for shows the opening of Wikipedia’s article on it, only the topic sent',
    async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      wikiAsked.length = 0;
      await enter('What is a hash map?');
      await page.locator('.web-sheet .wst-wiki').waitFor({ timeout: 15000 });
      const head = await page.locator('.web-sheet h2').innerText();
      if (!/Ready now/.test(head)) throw new Error(`the sheet says: ${head}`);
      const card = await page.locator('.web-sheet .wst-wiki').innerText();
      if (!/Hash table/.test(card) || !/From Wikipedia/.test(card)) throw new Error(card);
      const href = await page.locator('.web-sheet .wst-wiki').getAttribute('href');
      if (href !== 'https://en.wikipedia.org/wiki/Hash_table') throw new Error(href);
      if (wikiAsked.some((q) => /what|\?/i.test(q)))
        throw new Error(`sent: ${wikiAsked.join(' | ')}`);
      if (!counted.some((b) => b.includes('try:wiki-shown'))) throw new Error('not counted');
      // an AI is still offered for the exact question
      if (!(await page.locator('.web-sheet .wst-opt', { hasText: 'Use a free one here' }).count()))
        throw new Error('no AI offered');
      await press('.wst-close');
      return card.split('\n').slice(0, 2).join(' · ');
    },
  );

  await step(
    'a question with no AI offers one, signs in, and comes back to the question',
    async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      await enter('zyxwv qponm lkjih');
      await page.locator('.web-sheet').waitFor();
      // the counter hears what kind of question it was, one word from a fixed list, and never the question
      if (!counted.some((b) => b.includes('try:q-other-noai')))
        throw new Error('the question’s topic wasn’t counted');
      if (counted.some((b) => /zyxwv|qponm|lkjih/.test(b)))
        throw new Error('the question itself was sent');
      // nothing Bento has is about that: under "bring an AI" there are still lessons to open
      if ((await page.locator('.web-sheet .wst-opt.ready').count()) < 2)
        throw new Error('nothing to open on the sheet');
      // one line says what an AI adds, for where the sheet was opened (here: a question)
      const adds = await page.locator('.web-sheet .wst-adds').innerText();
      if (!/lesson for your exact question/.test(adds)) throw new Error(`it says: ${adds}`);
      // it says what will happen before sending you to OpenRouter, ending with what you asked for
      const steps = await page.locator('.wst-opt.main .wst-steps').innerText();
      if (!/Sign in/.test(steps) || !/Authorize/.test(steps) || !/your answer opens/.test(steps))
        throw new Error(`the steps say: ${steps}`);
      await press('.wst-opt.main');
      await page.locator('#content').getByText('It works.').first().waitFor({ timeout: 20000 });
      const { auth } = asked.find((x) => x.auth);
      if (auth.get('code_challenge_method') !== 'S256') throw new Error('no PKCE');
      const swap = asked.find((x) => x.path === '/api/v1/auth/keys');
      if (!swap.body.code_verifier || /code=/.test(page.url())) throw new Error('code left behind');
      const chat = asked.find((x) => x.path === '/api/v1/chat/completions');
      if (chat.key !== 'Bearer test-key') throw new Error('the key wasn’t used');
      if (!chat.body.models.every((m) => /:free$|\/free$/.test(m))) throw new Error('not free');
      // each step on the way is counted, never who: the sheet, leaving for OpenRouter, connected
      for (const c of ['connect-sheet', 'connect', 'connected'])
        if (!counted.some((b) => new RegExp(`try:${c}\\b(?!-)`).test(b)))
          throw new Error(`${c} wasn’t counted`);
    },
  );

  await step('a sign-in this tab didn’t start is ignored', async () => {
    await page.evaluate(() => localStorage.removeItem('bento.web.ai'));
    await page.goto(`${base}/try/?code=stolen&state=x`);
    await page.waitForTimeout(1200);
    if (await page.evaluate(() => localStorage.getItem('bento.web.ai')))
      throw new Error('signed in');
    // (counted as one word, and the code isn't left in the address bar)
    if (!counted.some((b) => b.includes('try:connect-fail-lost')))
      throw new Error('connect-fail-lost wasn’t counted');
    if (/code=/.test(page.url())) throw new Error('the code was left in the address bar');
  });

  await step(
    'a sign-in that ends in another tab of this browser finishes there, back at the file it was asked from',
    async () => {
      // (an email's link to finish signing up opens a new tab: this one's sign-in isn't in its sessionStorage)
      const stray = (state) =>
        page.evaluate(
          (st) =>
            localStorage.setItem(
              'bento.web.signin.any',
              JSON.stringify({
                verifier: 'v',
                state: st,
                // (a project no other step opens: signed in, its map gets an AI's reading)
                then: { repo: 'me/elsewhere', file: 'src/add.js' },
                at: Date.now(),
              }),
            ),
          state,
        );
      await stray('s');
      await page.goto(`${base}/try/?code=c0de&state=other`);
      await page.waitForTimeout(1200);
      if (await page.evaluate(() => localStorage.getItem('bento.web.ai')))
        throw new Error('a sign-in that doesn’t match was finished');
      if (!counted.some((b) => b.includes('try:connect-fail-state')))
        throw new Error('connect-fail-state wasn’t counted');
      await stray('s');
      await page.goto(`${base}/try/?code=c0de&state=s`);
      await page
        .locator('.drawer .dr-path', { hasText: 'src/add.js' })
        .waitFor({ state: 'attached', timeout: 15000 });
      if ((await page.evaluate(() => localStorage.getItem('bento.web.ai'))) !== 'test-key')
        throw new Error('not signed in');
      if (await page.evaluate(() => localStorage.getItem('bento.web.signin.any')))
        throw new Error('the finished sign-in was kept');
      // The drawer opens before its file arrives. Navigating away mid-read makes WebKit report a CORS error.
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => localStorage.removeItem('bento.web.ai'));
    },
  );

  await step(
    'going to sign in and coming back without doing it puts you back in your project',
    async () => {
      await page.goto(`${base}/try/`);
      // Let this visit finish checking for a pending sign-in before staging one for the next visit.
      await page.locator('.ex-start button').first().waitFor();
      await page.waitForLoadState('networkidle');
      await page.evaluate(() =>
        sessionStorage.setItem(
          'bento.web.signin',
          JSON.stringify({ verifier: 'v', state: 's', then: { repo: 'me/tiny' } }),
        ),
      );
      await page.goto(`${base}/try/`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      if (await page.evaluate(() => sessionStorage.getItem('bento.web.signin')))
        throw new Error('the unfinished sign-in was kept');
      // from a question: back on the sheet with it, so it isn't lost
      await page.evaluate(() =>
        sessionStorage.setItem(
          'bento.web.signin',
          JSON.stringify({ verifier: 'v', state: 's', then: { q: 'zyxwv qponm lkjih' } }),
        ),
      );
      await page.goto(`${base}/try/`);
      await page.locator('.web-sheet .wst-opt.main').waitFor({ timeout: 15000 });
      if (!/your answer opens/.test(await page.locator('.web-sheet .wst-steps').innerText()))
        throw new Error('the sheet forgot the question');
      if (!counted.some((b) => b.includes('try:connect-back')))
        throw new Error('connect-back wasn’t counted');
      await press('.wst-close');
      await page.locator('.web-sheet').waitFor({ state: 'detached' });
    },
  );

  await step(
    'a private repo opens once you add a GitHub token, and the token goes only to GitHub',
    async () => {
      await page.goto(`${base}/try/`);
      await page.locator('.ex-start button').first().waitFor();
      await enter('https://github.com/me/secret');
      await page.locator('.story-err .ght input').waitFor({ timeout: 15000 });
      await page.locator('.story-err .ght input').fill(TOKEN);
      await page.locator('.story-err .ght').evaluate((form) => form.requestSubmit());
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      const text = await page.locator('.atlas').innerText();
      if (!/A private app/.test(text)) throw new Error('its facts are missing');
      if (/secret/.test(page.url())) throw new Error('a private project’s name is in the address');
      const where = [...new Set(sentToken)];
      if (!where.length || where.some((h) => h !== 'api.github.com'))
        throw new Error(`the token went to ${where.join(', ') || 'nowhere'}`);
      // (forgotten again, so the steps after this one run without it)
      await page.evaluate(() => localStorage.removeItem('bento.web.gh'));
      return where.join(', ');
    },
  );

  // A control can update before its counter request arrives. Listen before the action.
  const countedAction = (detail, action) =>
    Promise.all([
      page.waitForRequest(
        (r) =>
          r.method() === 'POST' &&
          r.url().endsWith('/rpc/bento_hit') &&
          r.postDataJSON()?.detail === detail,
        { timeout: 10000 },
      ),
      action(),
    ]);
  // The conversation slides into place and scrolls to its newest answer. Use a real tap or
  // click on the visible file in that answer, then wait for the file to open.
  const openAdd = async () => {
    const hit = page.locator('.aq-turn:not(.aq-folded) .aq-hit', { hasText: 'src/add.js' }).first();
    if (device.hasTouch) await hit.tap();
    else await hit.click();
    await page
      .locator('.drawer .dr-path', { hasText: 'src/add.js' })
      .waitFor({ state: 'attached' });
    if (device.hasTouch) {
      // A mounted drawer can still be zero-sized or behind the chat in WebKit.
      await page.waitForFunction(
        () =>
          document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.drawer') != null,
        null,
        { timeout: 10000 },
      );
      // Its close button is on the screen, and the page behind it hasn't moved.
      await page
        .locator('.drawer')
        .evaluate((el) =>
          Promise.race([
            Promise.allSettled(el.getAnimations().map((a) => a.finished)),
            new Promise((r) => setTimeout(r, 5000)),
          ]).then(() => {}),
        );
      await page.waitForTimeout(300);
      const at = await page.evaluate(() => ({
        page: Math.round(scrollY),
        close: Math.round(document.querySelector('.drawer .dr-x').getBoundingClientRect().top),
      }));
      if (at.page || at.close < 0)
        throw new Error(`the file is off the screen: ${JSON.stringify(at)}`);
    }
  };
  section('project');
  await step('a question about a project, with no AI, shows where the code says it', async () => {
    await page.evaluate(() => localStorage.removeItem('bento.web.ai'));
    await page.goto(`${base}/try/?repo=me/tiny`);
    await page.locator('.plain-card').waitFor({ timeout: 15000 });
    await page.locator('#atlas-ask').fill('where is add?');
    await page.locator('#atlas-ask').press('Enter');
    const hit = page.locator('.aq-hit').first();
    await hit.waitFor({ timeout: 15000 });
    const said = await hit.textContent();
    if (!/add\.js/.test(said) || !/export const add/.test(said))
      throw new Error(`the wrong place: ${said}`);
    await noSheet();
    if (!(await page.locator('.aq-plain').count())) throw new Error('it doesn’t say no AI read it');
    // one tap says whether it helped: counted as which way, and the buttons are done
    const [rating] = await countedAction('try:ask-up', () => press('.aq-rate .ib >> nth=0'));
    await page.locator('.aq-rate .ib.on').waitFor({ timeout: 5000 });
    if ([...counted, rating.postData()].some((b) => /where is add/.test(b)))
      throw new Error('the question was sent');
  });

  await step(
    'asking about a file, with no AI, searches the code instead of asking for one',
    async () => {
      await countedAction('try:file-1st', openAdd);
      await page.locator('.dr-ask input').waitFor();
      await page.locator('.dr-ask input').fill('what does add do?');
      await page.locator('.dr-ask input').press('Enter');
      await page.locator('.drawer').waitFor({ state: 'detached', timeout: 15000 });
      // (the new turn, answered: not the one before it, still open for a moment)
      await page.waitForFunction(
        () => {
          const turns = document.querySelectorAll('.aq-turn:not(.aq-folded)');
          const last = turns[turns.length - 1];
          return (
            !!last && /what does add do/.test(last.textContent) && !!last.querySelector('.aq-hit')
          );
        },
        null,
        { timeout: 15000 },
      );
      await noSheet();
      const turn = await page.locator('.aq-turn:not(.aq-folded)').last().innerText();
      if (!/what does add do\?/.test(turn) || !/add\.js/.test(turn))
        throw new Error(`it found the wrong place: ${turn.replace(/\s+/g, ' ')}`);
      await press('.aq-dock-h .ib:last-child'); // (the conversation is cleared for the steps after this one)
      await page.locator('.aq-dock').waitFor({ state: 'detached' });
    },
  );

  await step(
    '“Explain it line by line” with no AI pins notes from the code to its lines',
    async () => {
      await page.locator('#atlas-ask').fill('where is add?');
      await page.locator('#atlas-ask').press('Enter');
      await openAdd();
      // The drawer paints before its file arrives. A DOM click on the disabled button is lost.
      const explain = page.getByRole('button', { name: 'Explain it line by line' });
      if (device.hasTouch) await explain.tap();
      else await explain.click();
      await page.locator('.dr-walk').waitFor({ timeout: 15000 });
      await page.locator('.note-pin').first().waitFor({ timeout: 15000 });
      await noSheet();
      const label = await page.locator('.note-pin .note-label').first().textContent();
      if (label !== 'add') throw new Error(`the first note is “${label}”`);
      await press('.note-pin');
      const said = await page.locator('.dr-walk-note').textContent({ timeout: 5000 });
      if (!/a function that takes a and b/.test(said)) throw new Error(`the note says: ${said}`);
      await press('.dr-x');
      await page.locator('.drawer-veil').waitFor({ state: 'detached' });
      await press('.aq-dock-h .ib:last-child');
      return label;
    },
  );

  await step(
    'with no AI, the suggested questions are answered from how the files fit together',
    async () => {
      const chip = (name) =>
        page
          .getByRole('button', { name, exact: false })
          .first()
          .evaluate((el) => el.click());
      const lastTurn = () => page.locator('.aq-turn:not(.aq-folded)').last();
      // where it starts: the file, why, and its line; pressing it opens the code there, lit
      await chip('Where does this app start?');
      await lastTurn().locator('.aq-hit').first().waitFor({ timeout: 15000 });
      const start = await lastTurn().locator('.aq-hit').first().innerText();
      if (
        !/src\/index\.js/.test(start) ||
        !/draws the app on the page/.test(start) ||
        !/line 5/.test(start)
      )
        throw new Error(`where it starts: ${start}`);
      if (!/createRoot/.test(start)) throw new Error('the line isn’t shown');
      await noSheet();
      await lastTurn()
        .locator('.aq-hit')
        .first()
        .evaluate((el) => el.click());
      // (on a phone the drawer opens straight on the code, where the path isn't shown)
      await page
        .locator('.drawer .dr-path', { hasText: 'src/index.js' })
        .waitFor({ state: 'attached', timeout: 15000 });
      await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
      const lit = await page.locator('.drawer .cm-hl-step').innerText();
      if (!/createRoot/.test(lit)) throw new Error(`the lit line is: ${lit}`);
      await press('.dr-x');
      await page.locator('.drawer-veil').waitFor({ state: 'detached' });
      // what to read first: three files, in order, each with why
      await chip('Which file should I read first?');
      await page.waitForFunction(() => document.querySelectorAll('.aq-turn').length >= 2);
      await lastTurn().locator('.aq-hit').first().waitFor({ timeout: 15000 });
      const first = await lastTurn().locator('.aq-hit b').allInnerTexts();
      if (first[0] !== 'src/index.js' || first.length < 2) throw new Error(`read first: ${first}`);
      if ((await lastTurn().locator('.aq-why').count()) !== first.length)
        throw new Error('a file has no reason');
      // who calls on whom: numbered steps, each importing the next
      await chip('How does data flow through it?');
      await page.waitForFunction(() => document.querySelectorAll('.aq-turn').length >= 3);
      await lastTurn().locator('.aq-chain .aq-hit').first().waitFor({ timeout: 15000 });
      const chain = await lastTurn().locator('.aq-chain .aq-hit b').allInnerTexts();
      if (chain.join(' → ') !== 'src/index.js → src/app.js → src/store.js')
        throw new Error(`the chain: ${chain.join(' → ')}`);
      if (!/No AI read it/.test(await lastTurn().innerText()))
        throw new Error('it doesn’t say no AI');
      // a typed question asking the same is answered the same way: never a search for “start”
      await page.locator('#atlas-ask').fill('where is the entry point?');
      await page.locator('#atlas-ask').press('Enter');
      await page.waitForFunction(() => document.querySelectorAll('.aq-turn').length >= 4);
      await lastTurn().locator('.aq-hit').first().waitFor({ timeout: 15000 });
      if (!/src\/index\.js/.test(await lastTurn().locator('.aq-hit').first().innerText()))
        throw new Error('a typed question was searched');
      // counted: which answer, how sure; never the question or the repo
      if (!counted.some((b) => /try:answer-start-(sure|likely|unsure)/.test(b)))
        throw new Error('the start answer wasn’t counted');
      if (!counted.some((b) => /try:answer-flow-/.test(b))) throw new Error('flow wasn’t counted');
      if (counted.some((b) => /Where does|entry point|index\.js|tiny/.test(b)))
        throw new Error('the question or a path was sent');
      await press('.aq-dock-h .ib:last-child');
      return chain.join(' → ');
    },
  );

  await step(
    'a project has its own address: a refresh comes back to it, a copy opens it, and home has none',
    async () => {
      await page.goto(`${base}/try/?repo=me/shop`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      const own = `${base}/try/#repo=me/shop`;
      await page.waitForURL(own, { timeout: 5000 });
      const shared = () => counted.filter((b) => /try:shared/.test(b)).length;
      const before = shared();
      await page.reload();
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      await page.waitForURL(own, { timeout: 5000 });
      if (shared() !== before) throw new Error('a refresh was counted as a shared link');
      await page.goto(`${base}/privacy/`);
      await page.goto(own);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      await page.goBack();
      if (/#repo/.test(page.url()) && !(await page.locator('.plain-card').count()))
        throw new Error('the address names a project that isn’t shown');
    },
  );

  await step(
    'with no AI, a project reads in a few steps: each opens its file at the line, on a map of the walk',
    async () => {
      const phone = /iPhone/.test(label);
      await page.goto(`${base}/try/?repo=me/shop`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      // where it starts is lit on the big picture, and the walk is one press away, on screen without scrolling
      const go = page.locator(phone ? '.ph-five .t5-pre' : '.t5-go');
      await go.waitFor({ timeout: 15000 }).catch(() => {
        throw new Error('no “read it in 4 steps”');
      });
      if (!/read it in 4 steps/.test(await go.innerText())) throw new Error('not 4 steps');
      const box = await go.boundingBox();
      if (!box || box.y + box.height > (page.viewportSize()?.height || 0))
        throw new Error('the button is below the fold');
      if (!phone && !(await page.locator('.fnode.lit .fn-start').count()))
        throw new Error('where it starts isn’t lit');
      // (its package.json says main: a library, and the first suggested question asks the way you use one)
      await page
        .getByRole('button', { name: 'Where do you start using it?' })
        .first()
        .waitFor({ state: 'attached', timeout: 5000 })
        .catch(() => {
          throw new Error('the first question doesn’t fit a library');
        });
      await go.evaluate((el) => el.click());
      const card = page.locator('.drawer .t5-card');
      await card.waitFor({ timeout: 15000 });
      // step 1: its start only hands on (src/index.js), so the walk starts where it hands on to, and says so
      const lit = async (want) => {
        await page
          .locator('.drawer .cm-hl-step', { hasText: want })
          .waitFor({ timeout: 15000 })
          .catch(async () => {
            const seen = await page.locator('.drawer .cm-hl-step').allInnerTexts();
            throw new Error(`the lit line isn’t “${want}”: ${seen.join(' | ') || 'none'}`);
          });
      };
      await lit('export const app');
      if (!/1\/4/.test(await card.innerText())) throw new Error('not on step 1');
      if (!/index\.js, .* hands straight on to this one/.test(await card.innerText()))
        throw new Error('step 1 doesn’t say where it was handed on from');
      if (!/^Next: \S/.test(await page.locator('.t5-next').innerText()))
        throw new Error('Next doesn’t say where it goes');
      const next = async () => {
        if (!phone) return press('.t5-next');
        // a phone: a swipe to the left is the next step
        // (WebKit can't make a Touch: an event that carries where the finger was is what the page reads)
        await page.locator('.drawer .t5-card').evaluate((el) => {
          const touch = (type, x) => {
            const e = new Event(type, { bubbles: true });
            const at = [{ identifier: 1, target: el, clientX: x, clientY: 200 }];
            Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : at });
            Object.defineProperty(e, 'changedTouches', { value: at });
            el.dispatchEvent(e);
          };
          touch('touchstart', 300);
          touch('touchend', 120);
        });
      };
      // step 2: the file the most others lean on, opened at what it defines
      await next();
      await page.locator('.drawer .t5-card', { hasText: '2/4' }).waitFor({ timeout: 10000 });
      await lit('export function priceOf');
      if ((await page.locator('.t5-edge.on').count()) !== 1)
        throw new Error('the path isn’t drawn');
      // closed in the middle: a pill on the map goes back to the step it was left on
      await press('.drawer .dr-x');
      await page.locator('.drawer').waitFor({ state: 'detached', timeout: 10000 });
      await press('.t5-resume-go');
      await page.locator('.drawer .t5-card', { hasText: '2/4' }).waitFor({ timeout: 10000 });
      if (await page.locator('.t5-resume').count()) throw new Error('the pill stayed');
      // back, and on again
      await press('.t5-back');
      await page.locator('.drawer .t5-card', { hasText: '1/4' }).waitFor({ timeout: 10000 });
      for (const [n, want] of [
        [2, 'export function priceOf'],
        [3, 'export function addToCart'],
        [4, 'export const save'],
      ]) {
        await next();
        await page.locator('.drawer .t5-card', { hasText: `${n}/4` }).waitFor({ timeout: 10000 });
        await lit(want);
      }
      // the link to a step shows, ready to copy (no share sheet here, and never the clipboard)
      const shares = await page.evaluate(() => typeof navigator.share === 'function');
      if (!shares) {
        await press('.t5-share');
        const link = await page.locator('.t5-link').inputValue();
        if (!/\/try\/\?repo=me\/shop&step=4$/.test(link)) throw new Error(`the link: ${link}`);
      }
      // Done: the walk's end says so, with today's puzzle and a reminder; Close closes it
      await press('.t5-next');
      const end = page.locator('.drawer .t5-end');
      await end.waitFor({ timeout: 10000 });
      if (!/read the 4 parts/.test(await end.innerText()))
        throw new Error('the end doesn’t say so');
      if (!(await end.locator('a[href="?daily=today"]').count()))
        throw new Error('no way to today’s puzzle');
      if (!(await end.locator('.dy-remind').count())) throw new Error('no reminder');
      await press('.t5-close');
      await page.locator('.drawer').waitFor({ state: 'detached', timeout: 10000 });
      for (const c of [
        'try:tour5-start',
        'try:tour5-step-3',
        'try:tour5-quit-2',
        'try:tour5-resume',
        'try:tour5-done',
      ])
        if (!counted.some((b) => b.includes(c))) throw new Error(`${c} wasn’t counted`);
      if (counted.some((b) => /shop|prices|cart\.js/.test(b))) throw new Error('a name was sent');
      await noSheet();
    },
  );

  await step(
    'a famous project opens with its guide: its picture in words, named steps and its own question',
    async () => {
      const phone = /iPhone/.test(label);
      await page.goto(`${base}/try/?repo=expressjs/express`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      const like = await page.locator(phone ? '.ph-one' : '.over-text h1').innerText();
      if (!/receptionist/.test(like)) throw new Error(`its picture: ${like}`);
      const ask = await page.locator('.project-question h2').innerText();
      if (!/without calling next\(\)/.test(ask)) throw new Error(`its question: ${ask}`);
      const go = page.locator(phone ? '.ph-five .t5-pre' : '.t5-go');
      if (!/read it in 4 steps/.test(await go.innerText())) throw new Error('not 4 steps');
      // its map is the guide's parts, each with a drawing, and none is cut or spills over
      const parts = await page.locator('.gm-card').evaluateAll((els) =>
        els.map((el) => ({
          name: el.querySelector('b')?.textContent,
          drawn: !!el.querySelector('svg path[d]'),
          fits: [...el.querySelectorAll('b, .gm-say')].every(
            (x) => x.scrollWidth <= x.clientWidth + 1,
          ),
        })),
      );
      if (parts.length !== 4 || parts.some((x) => !x.name || !x.drawn || !x.fits))
        throw new Error(`the map: ${JSON.stringify(parts)}`);
      await go.evaluate((el) => el.click());
      const card = page.locator('.drawer .t5-card');
      const lit = (want) =>
        page.locator('.drawer .cm-hl-step', { hasText: want }).waitFor({ timeout: 15000 });
      await card.waitFor({ timeout: 15000 });
      await lit('function createApplication()');
      if (!/Makes your app/.test(await card.innerText())) throw new Error('its step has no name');
      if (!/^Next: Adds a helper/.test(await page.locator('.t5-next').innerText()))
        throw new Error('Next doesn’t name the step');
      await press('.t5-next');
      // (this file is long: its line is far past where the drawer used to stop)
      await lit('app.use = function use');
      await press('.dr-x');
      // a link to a step counts the guide's steps
      await page.goto(`${base}/try/?repo=expressjs/express&step=4`);
      await page.locator('.drawer .t5-card', { hasText: 'What goes back out' }).waitFor({
        timeout: 15000,
      });
      await lit('res.send = function send');
      // the end of the walk leads to its question
      await press('.t5-next');
      await page.locator('.drawer .t5-end').waitFor({ timeout: 10000 });
      await page
        .locator('.t5-end .btn')
        .first()
        .evaluate((el) => el.click());
      await page.locator('.drawer').waitFor({ state: 'detached' });
      await page.waitForFunction(() => {
        const box = document.querySelector('.project-question')?.getBoundingClientRect();
        return box && box.top < innerHeight && box.bottom > 0;
      });
      // a part on the map opens the walk there
      await page
        .locator('.gm-card')
        .nth(2)
        .evaluate((el) => el.click());
      await page.locator('.drawer .t5-card', { hasText: '3/4' }).waitFor({ timeout: 15000 });
      await press('.dr-x');
      // a guide whose places have moved is left out: Bento's own walk instead
      await page.goto(`${base}/try/?repo=pallets/flask`);
      const own = page.locator(phone ? '.ph-five .t5-pre' : '.t5-go');
      await own.waitFor({ timeout: 15000 });
      await own.evaluate((el) => el.click());
      await card.waitFor({ timeout: 15000 });
      if (await page.locator('.t5-title, .guide-map').count())
        throw new Error('a guide that no longer fits');
      await press('.dr-x');
      if (counted.some((b) => /express|flask/.test(b))) throw new Error('a name was sent');
      await page.goto(`${base}/try/?repo=me/tiny`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      await page.waitForLoadState('networkidle');
    },
  );

  await step(
    'a link to a step of the walk, or to a file at a line, opens right there',
    async () => {
      await page.goto(`${base}/try/?repo=me/shop&step=3`);
      await page.locator('.drawer .t5-card', { hasText: '3/4' }).waitFor({ timeout: 15000 });
      await page
        .locator('.drawer .cm-hl-step', { hasText: 'export function addToCart' })
        .waitFor({ timeout: 15000 });
      if (/step=/.test(page.url())) throw new Error('the link stayed in the address');
      await press('.dr-x');
      await page.locator('.drawer').waitFor({ state: 'detached' });
      await page.goto(`${base}/try/?repo=me/shop&file=src/cart.js&line=4`);
      await page
        .locator('.drawer .cm-hl-step', { hasText: 'export function addToCart' })
        .waitFor({ timeout: 15000 });
      if (await page.locator('.drawer .t5-card').count()) throw new Error('a file isn’t a walk');
      // counted that a link brought someone to a step or a file, never which
      for (const c of ['try:arrive-step', 'try:arrive-file'])
        if (!counted.some((b) => b.includes(c))) throw new Error(`${c} wasn’t counted`);
      if (counted.some((b) => /cart\.js|shop|line=/.test(b))) throw new Error('a path was sent');
      await press('.dr-x');
      // (the tiny app is the last one opened again, as the steps after this one expect)
      await page.goto(`${base}/try/?repo=me/tiny`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      await page.waitForLoadState('networkidle');
    },
  );

  await step(
    'coming back days later: your project is on top, saying what changed in it',
    async () => {
      // the projects in this browser were last opened two days ago (written from a plain page of the same site, where
      // the app isn't running to save its own list over it)
      await page.goto(`${base}/robots.txt`);
      await page.evaluate(() => {
        const list = JSON.parse(localStorage.getItem('bento.projects') || '[]');
        const then = Date.now() - 2 * 86400000;
        localStorage.setItem(
          'bento.projects',
          JSON.stringify(list.map((p) => ({ ...p, at: then }))),
        );
        // (and a conversation about each, kept from that visit)
        const said = [{ id: 1, q: 'where is add?', a: 'In src/add.js.', files: [] }];
        localStorage.setItem(
          'bento.atlasThreads',
          JSON.stringify(Object.fromEntries(list.map((p) => [p.key, said]))),
        );
      });
      await page.goto(`${base}/try/`);
      const card = page.locator('.wst-yours .has-news').first();
      await card.waitFor({ timeout: 15000 });
      const said = await card.innerText();
      if (!/2 changes since/.test(said)) throw new Error(`the card says: ${said}`);
      await press('.wst-yours .has-news');
      // where it moved: the boxes of its picture, each with how many files changed; one tap lists just those
      await page.locator('.chg-box').first().waitFor({ timeout: 15000 });
      if (!counted.some((b) => b.includes('try:reopen-day')))
        throw new Error('opening it again on a later day wasn’t counted');
      const strip = await page.locator('.chg').innerText();
      if (!/2 changes since/.test(strip) || !/Add subtract/.test(strip))
        throw new Error(`the strip says: ${strip}`);
      if (await page.locator('.chg-files').count())
        throw new Error('files are listed before a box');
      // (nothing over it: on a phone, the conversation kept from before waits as a pill)
      const onTop = await page
        .locator('.chg-box')
        .first()
        .evaluate((el) => {
          el.scrollIntoView({ block: 'center' });
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        });
      if (!onTop) throw new Error('something covers what changed');
      const all = [];
      let gone = 0;
      let withAdd = -1;
      for (let i = 0; i < (await page.locator('.chg-box').count()); i++) {
        await page
          .locator('.chg-box')
          .nth(i)
          .evaluate((el) => el.click());
        await page.locator('.chg-files button').first().waitFor({ timeout: 15000 });
        const listed = await page.locator('.chg-files button').allInnerTexts();
        if (listed.some((f) => /src\/add\.js/.test(f))) withAdd = i;
        all.push(...listed);
        gone += await page.locator('.chg-files button:disabled').count();
        if (i === 0 && (await page.locator('.chg-files button').count()) >= 4)
          throw new Error('a box lists every change');
      }
      if (all.length !== 4 || !all.some((f) => /src\/add\.js/.test(f)))
        throw new Error(`the boxes list: ${all.join(' | ')}`);
      if (gone !== 1) throw new Error('a file that is gone can still be pressed');
      await page
        .locator('.chg-box')
        .nth(withAdd)
        .evaluate((el) => el.getAttribute('aria-pressed') !== 'true' && el.click());
      await page.locator('.chg-f', { hasText: 'src/add.js' }).evaluate((el) => el.click());
      // (on a phone, a file opened at a line opens on its code: its path is on the other tab)
      await page
        .locator('.drawer .dr-path', { hasText: 'src/add.js' })
        .waitFor({ state: 'attached', timeout: 15000 });
      await press('.dr-x');
      await page.locator('.drawer-veil').waitFor({ state: 'detached' });
      // and the same boxes are lit on the map, each with how many of its files did
      const phone = !!(await page.locator('.fx').count());
      const box = phone ? '.fx-n.chgd' : '.fnode.chgd, .vf-node.chgd';
      await page.locator(box).first().waitFor({ timeout: 15000 });
      const badges = await page.locator('.fn-chg').allInnerTexts();
      const lit = badges.reduce((a, b) => a + Number(b), 0);
      // (the strip's boxes are the same ones, one tap each)
      const chips = await page.locator('.chg-box').count();
      if (!badges.length || lit < 1 || lit > 4 || chips < 2)
        throw new Error(`lit boxes: ${badges.join(',')}; boxes in the strip: ${chips}`);
      // pressing the lit box with the start file lists just its changed files; one opens at its first changed line
      const index = page.locator(box).filter({ has: page.locator('.fn-chg') });
      let opened = false;
      for (let i = 0; i < (await index.count()) && !opened; i++) {
        await index.nth(i).evaluate((el) => el.click());
        const list = phone ? '.psheet .ph-cell:has(.chg-k)' : '.dive-chg .chg-f';
        await page.locator(list).first().waitFor({ timeout: 15000 });
        const files = await page.locator(list).allInnerTexts();
        if (files.length >= 4) throw new Error(`a box lists every change: ${files.join(' | ')}`);
        const one = page.locator(list).filter({ hasText: 'index.js' });
        if (await one.count()) {
          await one.first().evaluate((el) => el.click());
          opened = true;
        } else if (phone) await press('.psheet .ps-x');
        else await index.nth(i).evaluate((el) => el.click());
      }
      if (!opened) throw new Error('no lit box holds the changed start file');
      await page
        .locator('.drawer .cm-hl-step', { hasText: 'add(1, 2)' })
        .waitFor({ timeout: 15000 });
      await press('.dr-x');
      await page.locator('.drawer-veil').waitFor({ state: 'detached' });
      for (const c of ['changes-shown', 'changes-open', 'changes-box', 'changes-file'])
        if (!counted.some((b) => b.includes(`try:${c}`))) throw new Error(`${c} wasn’t counted`);
      // (the map made again: its files listed afresh, waited for so the next step doesn't cut that short)
      const reread = page
        .waitForResponse((r) => /\/git\/trees\//.test(r.url()), { timeout: 15000 })
        .catch(() => null);
      await press('.chg .btn');
      await reread;
      await page.locator('.chg').waitFor({ state: 'detached', timeout: 15000 });
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      // (nothing still downloading when the next step leaves the page: WebKit reports a download cut short as an error)
      await page.waitForLoadState('networkidle');
      return said.replace(/\s+/g, ' ');
    },
  );

  section('eli5');
  // (E5_SHOTS=folder keeps a picture of each state)
  await checkEli5({ page, device, step, base, counted, shots: process.env.E5_SHOTS });

  section('pulls');
  await step('the crash fix on the homepage opens the changed line in one tap', async () => {
    await page.goto(`${base}/`);
    await page.evaluate(() => localStorage.removeItem('bento.web.seen'));
    const before = asked.length;
    const link = page.locator('[data-pull-example]');
    await link.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (device.hasTouch) await link.tap();
    else await link.click();
    await page
      .locator('.pull-row.is-line', { hasText: 'lesson?.tests' })
      .waitFor({ timeout: 15000 });
    if (await page.locator('.guide-card,.atlas').count()) throw new Error('the fix is obscured');
    if (asked.length !== before) throw new Error('the example asked an AI');
    if (!counted.some((b) => b.includes('home-pull'))) throw new Error('example click missing');
    await page.evaluate(() => localStorage.setItem('bento.web.seen', '1'));
    await page.waitForLoadState('networkidle');
  });

  await step(
    'when GitHub limits reads, only the public example has a saved walkthrough',
    async () => {
      const example = `${base}/try/?repo=lhz56/bento/pull/3&from=home`;
      const saved = page.locator('.pull-meta [role=status]', { hasText: 'Saved example' });
      try {
        pullError = 429;
        await page.goto(example);
        await saved.waitFor({ timeout: 10000 });
        await page.locator('.pull-row.is-line', { hasText: 'lesson?.tests' }).waitFor();
        const map = await page.locator('.pull-impact').innerText();
        if (!map.includes('Desk.jsx') || !map.includes('Tests.jsx'))
          throw new Error('missing the files on either side of Stage.jsx');
        await press('.pull-learn-toggle');
        await press('.pull-quiz button:last-child');
        await page.locator('.pull-quiz [role=status]', { hasText: 'right' }).waitFor();
        pullError = 0;
        await press('.pull-refresh');
        await page.locator('.pull-heading h1', { hasText: /^A lesson without tests$/ }).waitFor();
        if (await saved.count()) throw new Error('refresh kept the saved copy');
        pullError = 429;
        await page.goto(`${base}/try/?repo=me/shop/pull/3`);
        await page.locator('.pull-wait [role=alert]', { hasText: 'hourly limit' }).waitFor();
        await page.goto(`${base}/try/?repo=lhz56/bento/pull/4`);
        await page.locator('.pull-wait [role=alert]', { hasText: 'hourly limit' }).waitFor();
        pullError = 404;
        await page.goto(example);
        await page.locator('.pull-wait [role=alert]', { hasText: 'number' }).waitFor();
      } finally {
        pullError = 0;
      }
    },
  );

  await step(
    'a PR link from the homepage opens its own diff, map, tests and lesson without AI',
    async () => {
      await page.goto(`${base}/`);
      await page.evaluate(() => localStorage.removeItem('bento.web.ai'));
      const before = asked.length;
      await page
        .locator('[data-paste] input[name="repo"]')
        .fill('https://github.com/me/shop/pull/17/files#diff-xyz');
      await page.locator('[data-paste]').evaluate((form) => form.requestSubmit());
      await page.locator('.pull-impact small').waitFor({ timeout: 15000 });
      await noSheet();
      const check = async (selector, text) => {
        const value = await page.locator(selector).first().innerText();
        if (!text.test(value))
          throw new Error(`Missing ${text} in ${selector}: ${value.slice(0, 90)}`);
      };
      await check('.pull-heading', /Two dollars per letter/);
      await check('.pull-impact', /cart\.js/);
      await check('.pull-impact', /prices\.test\.js/);
      await check('.pull-row.is-line', /200 \* id/);
      if (await page.locator('.plain-card,.atlas,.guide-card').count())
        throw new Error('opened the project instead of the pull request');
      if (await page.locator('.pull-page').evaluate((e) => e.scrollWidth > e.clientWidth))
        throw new Error('sideways scroll');
      if (/iPhone/.test(label)) {
        const bad = await page
          .locator('.pull-page button')
          .evaluateAll((els) =>
            els
              .filter((e) => e.offsetWidth && (e.offsetWidth < 44 || e.offsetHeight < 44))
              .map((e) => e.className),
          );
        if (bad.length) throw new Error('small buttons ' + bad.join(', '));
      }
      await press('.pull-modes button:nth-child(2)');
      await check('.pull-code', /100 \* id/);
      if (await page.locator('.pull-row.is-add').count())
        throw new Error('new line still in Before');
      await press('.pull-modes button:nth-child(3)');
      await check('.pull-code', /200 \* id/);
      if (await page.locator('.pull-row.is-del').count())
        throw new Error('old line still in After');
      await press('.pull-question');
      await page.locator('.pull-row.is-line:focus').waitFor({ timeout: 4000 });
      await press('.pull-learn-toggle');
      await check('.pull-lesson', /Return values/);
      if (asked.length !== before) throw new Error('opening a PR or reading the note asked an AI');
      await press('.pull-next');
      await check('.pull-question', /Old line 9/);
      await press('.pull-next');
      await check('.pull-filehead', /test\/prices\.test\.js/);
      await press('.pull-next');
      await check('.pull-no-patch', /text diff/);
      await press('.pull-next');
      await check('.pull-end', /last change/);
      await press('.pull-next');
      await check('.pull-filehead', /src\/prices\.js/);
      if (counted.some((b) => /prices\.js|shop\/pull|two dollars|someone|Private wording/i.test(b)))
        throw new Error('the counter saw pull request data');
    },
  );

  await step(
    'PR sharing, links to old revisions, and returning to the correct step after AI sign-in',
    async () => {
      await page.evaluate(() =>
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }),
      );
      await press('.pull-next');
      const openShare = page.locator('.pull-share button').first();
      if (device.hasTouch) await openShare.tap();
      else await openShare.click();
      const link = new URL(await page.locator('.pull-share input').inputValue());
      const copyLink = page.locator('.pull-copy button');
      if (device.hasTouch) await copyLink.tap();
      else await copyLink.click();
      await page.locator('.pull-copy button:text-is("Copied")').waitFor({ timeout: 5000 });
      if ((await page.evaluate(() => window.__copiedByTest)) !== link.href)
        throw new Error('the copy button lost the exact step');
      await page.keyboard.press('Escape');
      if (await page.locator('.pull-copy').count()) throw new Error('share control stayed open');
      if (
        link.searchParams.get('repo') !== 'me/shop/pull/17' ||
        link.searchParams.get('file') !== 'src/old.js' ||
        link.searchParams.get('rev') !== prHead
      )
        throw new Error('share link missing revision or file');
      await page.goto(base + link.pathname + link.search);
      await page.locator('.pull-question', { hasText: 'Old line 9' }).waitFor({ timeout: 10000 });
      // The question renders before the import graph. Let the old revision finish reading before leaving it.
      await page.waitForLoadState('networkidle');
      await page.goto(base + link.pathname + link.search.replace(prHead, 'c'.repeat(40)));
      await page
        .locator('.pull-warning', { hasText: 'latest revision' })
        .waitFor({ timeout: 10000 });
      await press('.pull-learn-toggle');
      await press('.pull-lesson .btn');
      await page
        .locator('.web-sheet .wst-adds', { hasText: 'selected change' })
        .waitFor({ timeout: 5000 });
      const chats = () => asked.filter((x) => x.path === '/api/v1/chat/completions');
      const before = chats().length;
      await page.waitForLoadState('networkidle');
      await press('.wst-opt.main');
      // The very same line is visible behind the sign-in sheet. Only the returned page is connected.
      await page
        .locator('body.web-ai .pull-question', { hasText: 'Old line 9' })
        .waitFor({ timeout: 15000 });
      if (chats().length !== before)
        throw new Error('AI called without asking for the full lesson');
      await press('.pull-learn-toggle');
      await press('.pull-lesson .btn');
      // The back link renders before the network request. Wait for the lesson to answer.
      await page.locator('#content').getByText('It works.').first().waitFor({ timeout: 15000 });
      const prompt = JSON.stringify(chats()[before]?.body);
      if (
        !prompt?.includes('PULL REQUEST LESSON') ||
        !prompt.includes('return 100') ||
        /Private wording|prices\.test/.test(prompt)
      )
        throw new Error('wrong excerpt sent');
      await press('.back-repo');
      await page.locator('.pull-question', { hasText: 'Old line 9' }).waitFor({ timeout: 10000 });
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => localStorage.removeItem('bento.web.ai'));
      await page.goto(`${base}/try/?repo=me/shop/pull/18`);
      await page
        .locator('.pull-wait [role=alert]', { hasText: 'number' })
        .waitFor({ timeout: 10000 });
      if (!(await page.locator('.pull-wait .ght').count()))
        throw new Error('no private access recovery');
      await page.waitForLoadState('networkidle');
      await page.goto(`${base}/try/`);
      await enter('github.com/me/shop/pull/17');
      await page.locator('.pull-heading').waitFor({ timeout: 10000 });
      await page.waitForLoadState('networkidle');
    },
  );

  await step('a private PR can be opened with a token, even on a small screen', async () => {
    const size = page.viewportSize();
    const phone = /iPhone/.test(label);
    const sent = sentToken.length;
    try {
      if (phone) await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(`${base}/try/?from=github#repo=bento-test%2Fshop%2Fpull%2F4`);
      const form = page.locator('.pull-wait .ght');
      await form.locator('input').waitFor({ timeout: 10000 });
      const fits = await form.evaluate((el) => {
        const box = (sel) => el.querySelector(sel).getBoundingClientRect();
        return (
          box('b').bottom <= box('span').top &&
          box('input').right < box('button').left &&
          box('button').bottom <= window.innerHeight
        );
      });
      if (!fits) throw new Error('the sign-in form overlaps or the submit button falls offscreen');
      await form.locator('input').fill(TOKEN);
      if (phone) await form.locator('button').tap();
      else await form.locator('button').click();
      await page.locator('.pull-impact small').waitFor({ timeout: 10000 });
      if (await page.locator('.pull-opening').count())
        throw new Error('a private review automatically previewed a question');
      await press('.pull-learn-toggle');
      await page.locator('.pull-lesson').waitFor({ timeout: 5000 });
      if (
        (await page.locator('.pull-share').count()) ||
        !privateReads.some((url) => url.includes('/git/blobs/'))
      )
        throw new Error(
          'the private change has a share link or did not read an authenticated blob',
        );
      if (sentToken.slice(sent).some((host) => host !== 'api.github.com'))
        throw new Error('token sent outside GitHub');
      await page.waitForLoadState('networkidle');
    } finally {
      await page.evaluate(() => localStorage.removeItem('bento.web.gh'));
      if (phone) await page.setViewportSize(size);
    }
  });

  await step(
    'a pull request name from the extension opens on the first visit and stays out of host requests',
    async () => {
      await page.evaluate(() => localStorage.removeItem('bento.web.seen'));
      const sent = [];
      const track = (r) => {
        if (r.url().startsWith(base)) sent.push(r.url());
      };
      page.on('request', track);
      try {
        await page.goto(`${base}/try/?from=github#repo=me%2Fshop%2Fpull%2F17`);
        await page.locator('.pull-row.is-line').waitFor({ timeout: 10000 });
        if (
          sent.some((url) => decodeURIComponent(url).includes('me/shop')) ||
          new URL(page.url()).hash
        )
          throw new Error('project in a site request or left in the address');
        if (await page.locator('.guide-card,.wst-box').count())
          throw new Error('first visit covers the change');
        await page.waitForLoadState('networkidle');
      } finally {
        page.off('request', track);
        await page.evaluate(() => localStorage.setItem('bento.web.seen', '1'));
      }
      await page.goto(`${base}/try/`);
      const before = asked.length;
      await enter('https://github.com/me/shop/pull/oops');
      await page.locator('#web-pull-help').waitFor({ timeout: 5000 });
      if (asked.length !== before || (await page.locator('.web-sheet').count()))
        throw new Error('bad link went to an AI');
      await page.waitForLoadState('networkidle');
    },
  );

  await step(
    'a 3,000-file PR opens near the end, with a searchable map and numbered jumps',
    async () => {
      const size = page.viewportSize();
      const phone = /iPhone/.test(label);
      try {
        if (phone) await page.setViewportSize({ width: 320, height: 640 });
        const file = 'src/long-folder-name/component-with-a-long-name-2700.js';
        await page.goto(`${base}/try/?repo=me/shop/pull/19&file=${file}&part=1&rev=${prHead}`);
        await page.locator('.pull-filehead', { hasText: file }).waitFor({ timeout: 15000 });
        if (phone) await page.locator('.pull-list-toggle').tap();
        const selected = page.locator('.pull-paths [aria-current]');
        if (!(await selected.innerText()).includes('2700.js')) throw new Error('wrong file in map');
        if ((await page.locator('.pull-paths button').count()) > 100)
          throw new Error('the map rendered too many rows at once');
        const search = page.locator('.pull-tree input');
        await search.fill('2999.js');
        const match = page.locator('.pull-paths button', { hasText: '2999.js' });
        if (phone) await match.tap();
        else await match.click();
        await page.locator('.pull-filehead', { hasText: '2999.js' }).waitFor({ timeout: 5000 });
        // The map moves focus to the change on the next frame. Verify it landed there before
        // typing into a different control, even on a phone that is still scrolling to the diff.
        await page.locator('.pull-detail:focus').waitFor({ timeout: 5000 });
        const seek = page.locator('.pull-seek input');
        await seek.fill('3000');
        await seek.press('Enter');
        await page.locator('.pull-filehead', { hasText: '3000.js' }).waitFor({ timeout: 5000 });
        for (const selector of ['.pull-page', '.pull-pager'])
          if (await page.locator(selector).evaluate((e) => e.scrollWidth > e.clientWidth))
            throw new Error('sideways scroll in ' + selector);
        await press('.pull-next');
        await page.locator('.pull-end').waitFor({ timeout: 5000 });
        await page.waitForLoadState('networkidle');
      } finally {
        if (phone) await page.setViewportSize(size);
      }
    },
  );

  section('follow');
  await step(
    'follow a project, reopen, read a merge and catch a new one without an AI',
    async () => {
      const before = asked.length;
      await page.goto(`${base}/try/?repo=lhz56/bento/pull/3`);
      await page.locator('.pull-row.is-line').waitFor({ timeout: 15000 });
      await press('.pull-actions .follow-project');
      await page.locator('.updates-back').waitFor();
      if (feedReads) throw new Error('fetched the feed inside the PR');
      await page.waitForLoadState('networkidle');
      await page.goto(`${base}/try/`);
      const item = page.locator('.updates-item');
      await item.first().waitFor({ timeout: 15000 });
      const numbers = () =>
        item.evaluateAll((els) => els.map((el) => Number(el.dataset.number)).join());
      if (
        (await numbers()) !== '3,2,1' ||
        (await page.locator('.updates-item.unread').count()) !== 2
      )
        throw new Error('wrong merge order, duplicates or read state');
      if (device.hasTouch) await item.first().tap();
      else await item.first().click();
      await page
        .locator('.pull-row.is-line', { hasText: 'lesson?.tests' })
        .waitFor({ timeout: 10000 });
      await page.goBack();
      await item.first().waitFor({ timeout: 10000 });
      if (feedReads !== 1) throw new Error('Back spent another API request');
      await page.locator('.updates-read').press('Enter');
      await page.locator('.updates-item:focus').waitFor({ timeout: 5000 });
      if (await page.locator('.updates-item.unread').count())
        throw new Error('mark all read failed');
      nextMerge = true;
      await press('.updates-refresh');
      await page.locator('.updates-item.unread[data-number="7"]').waitFor({ timeout: 10000 });
      if ((await page.locator('.updates-item.unread').count()) !== 1)
        throw new Error('old changes returned');
      await press('.updates-bottom button');
      if ((await numbers()) !== '7,3,2,1') throw new Error('show more missed a merge');
      await page.waitForLoadState('networkidle');
      await page.goto(`${base}/try/?repo=lhz56/bento/pull/3`);
      await page.locator('.pull-row.is-line').waitFor({ timeout: 10000 });
      if (feedReads !== 2) throw new Error('a deep link checked other projects');
      await press('.updates-back');
      await page.locator('.updates-item.unread[data-number="7"]').waitFor({ timeout: 10000 });
      if ((await page.locator('.updates-item.unread').count()) !== 1)
        throw new Error('reload lost read state');
      if (asked.length !== before) throw new Error('following or opening a merge asked an AI');
    },
  );

  await step(
    'feed handles private access, filtering, rate limits and removing the last project',
    async () => {
      const size = page.viewportSize();
      const sent = sentToken.length;
      const item = page.locator('.updates-item');
      const add = async (name) => {
        await page.locator('.updates-projects form input').fill(name);
        await page.locator('.updates-projects form').evaluate((el) => el.requestSubmit());
      };
      try {
        if (device.hasTouch) await page.setViewportSize({ width: 320, height: 640 });
        await press('.updates-manage');
        const reads = feedReads;
        for (const bad of ['https://example.com/owner/name', 'LHZ56/Bento#3']) {
          await add(bad);
          await page.locator('.updates-projects [role=alert]').waitFor({ timeout: 5000 });
        }
        if (feedReads !== reads) throw new Error('a bad project triggered a read');
        await add('github.com/bento-test/shop/pull/4');
        await page.locator('.updates-trouble').waitFor({ timeout: 10000 });
        await press('.updates-trouble summary');
        await page.locator('.updates-trouble input').fill(TOKEN);
        await press('.updates-trouble .ght button');
        await page.locator('.updates-item[data-number="4"]').waitFor({ timeout: 10000 });
        if (!privateReads.some((url) => url.includes('pulls?state=closed')))
          throw new Error('no private feed request');
        if (sentToken.slice(sent).some((host) => host !== 'api.github.com'))
          throw new Error('token left GitHub');
        const select = page.locator('.updates-filters select');
        await select.selectOption('bento-test/shop');
        if ((await item.count()) !== 2) throw new Error('project filter is wrong');
        await press('.updates-read');
        await select.selectOption('');
        if ((await page.locator('.updates-item.unread').count()) !== 1)
          throw new Error('mark project read changed another project');
        if (await page.locator('.updates').evaluate((e) => e.scrollWidth > e.clientWidth + 1))
          throw new Error('feed overflows');
        const saved = await page.evaluate(() => localStorage.getItem('bento.following'));
        if (/delivery|lesson without|later fix|github_pat_/i.test(saved))
          throw new Error('private title or token saved');
        if (counted.some((b) => /bento-test|delivery cost|lhz56|later fix|github_pat_/i.test(b)))
          throw new Error('private information in counts');
        feedLimited = true;
        await press('.updates-refresh');
        await page
          .locator('.updates-trouble', { hasText: 'hourly limit' })
          .waitFor({ timeout: 10000 });
        await page.locator('.updates-item[data-number="4"]').waitFor({ timeout: 10000 });
        feedLimited = false;
        const goodReads = privateReads.length;
        await page.locator('.updates-trouble > button', { hasText: 'Try again' }).press('Enter');
        await page.locator('.updates-item[data-number="7"]').waitFor({ timeout: 10000 });
        if (privateReads.length !== goodReads)
          throw new Error('retrying a failed project fetched a successful one again');
        await page.locator('.updates-manage:focus').waitFor({ timeout: 5000 });
        await add('quiet/project');
        await select.selectOption('quiet/project');
        await page
          .locator('.updates-note', { hasText: 'No recent merges' })
          .waitFor({ timeout: 10000 });
        await select.selectOption('');
        // Forgetting a token in a different tab must also remove private titles from this one.
        const otherTab = await context.newPage();
        try {
          await otherTab.goto(`${base}/robots.txt`);
          await otherTab.evaluate(() => localStorage.removeItem('bento.web.gh'));
        } finally {
          await otherTab.close();
        }
        await page.bringToFront();
        await page
          .locator('.updates-trouble', { hasText: 'bento-test/shop' })
          .waitFor({ timeout: 10000 });
        if (await page.locator('.updates-item', { hasText: 'New delivery cost' }).count())
          throw new Error('a private title survived a change of account');
        for (let i = 0; i < 3; i++) await press('.updates-followed button');
        if (
          (await item.count()) ||
          (await page.evaluate(() => !!localStorage.getItem('bento.following')))
        )
          throw new Error('unfollow left a subscription or a private title');
        await page.waitForLoadState('networkidle');
      } finally {
        feedLimited = false;
        await page.evaluate(() => {
          localStorage.removeItem('bento.web.gh');
          localStorage.removeItem('bento.following');
        });
        if (device.hasTouch) await page.setViewportSize(size);
      }
    },
  );

  await step('a project with pull requests turned off never asks for a token', async () => {
    await page.goto(`${base}/try/?updates=1`);
    const input = page.locator('.updates-projects input');
    await input.fill('no/pulls-here');
    await input.press('Enter');
    await page.locator('.updates-projects input:focus').waitFor({ timeout: 5000 });
    await page
      .locator('.updates-note', { hasText: 'Pull requests are turned off' })
      .waitFor({ timeout: 10000 });
    if (await page.locator('.updates-trouble, .updates .ght').count())
      throw new Error('asked for credentials');
    await press('.updates-manage');
    await press('.updates-note button');
    await input.waitFor({ timeout: 5000 });
    await page.locator('.updates-followed button').press('Enter');
    await page.locator('.updates-manage:focus').waitFor({ timeout: 5000 });
    await page.waitForLoadState('networkidle');
  });

  await step(
    'the homepage opens a fresh feed and explains when following lasts only for this tab',
    async () => {
      await page.goto(`${base}/`);
      await page.evaluate(() => localStorage.removeItem('bento.web.seen'));
      const reads = feedReads;
      await press('.updates-link');
      await page.locator('.updates-projects form').waitFor({ timeout: 15000 });
      if (feedReads !== reads || (await page.locator('.guide-card').count()))
        throw new Error('suggested projects were fetched before consent or covered by the tour');
      await page.evaluate(() => {
        const real = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === 'bento.following') throw new DOMException('Full', 'QuotaExceededError');
          return real.call(this, key, value);
        };
      });
      await page
        .locator('.updates-suggestions button[aria-label="Follow lhz56/bento"]')
        .press('Enter');
      await page.locator('.updates-item').first().waitFor({ timeout: 10000 });
      await page.locator('.updates-manage:focus').waitFor({ timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.locator('.updates-manage[aria-expanded="false"]:focus').waitFor({ timeout: 5000 });
      await page
        .locator('.updates-note', { hasText: 'this session only' })
        .waitFor({ timeout: 5000 });
      if (!counted.some((b) => b.includes('try:updates-arrive')))
        throw new Error('feed visit missing');
      if (await page.evaluate(() => !!localStorage.getItem('bento.following')))
        throw new Error('unexpected saved list');
      await page.waitForLoadState('networkidle');
    },
  );

  await step(
    'adding six projects on a slow connection reads each once, two at a time',
    async () => {
      await page.goto(`${base}/try/?updates=1`);
      const form = page.locator('.updates-projects form');
      await form.waitFor({ timeout: 10000 });
      const batch = /^https:\/\/api\.github\.com\/repos\/six\/project\d\/pulls\?/;
      const calls = [];
      let unblock;
      const barrier = new Promise((resolve) => {
        unblock = resolve;
      });
      await context.route(batch, async (route) => {
        calls.push(new URL(route.request().url()).pathname);
        await barrier;
        await route.fulfill(
          json([
            {
              number: 8,
              title: 'A recent change',
              state: 'closed',
              merged_at: new Date().toISOString(),
            },
          ]),
        );
      });
      try {
        const pending = page.waitForRequest(/\/repos\/six\/project2\/pulls\?/, { timeout: 10000 });
        for (let i = 1; i <= 6; i++) {
          await form.locator('input').fill(`six/project${i}`);
          await form.evaluate((el) => el.requestSubmit());
          if (i === 2) await pending;
        }
        await page.locator('.updates-filters select').selectOption('');
        if (calls.length !== 2) throw new Error(`${calls.length} simultaneous requests`);
        unblock();
        await page.locator('.updates-count', { hasText: '6 unread' }).waitFor({ timeout: 10000 });
        if (calls.length !== 6 || new Set(calls).size !== 6)
          throw new Error('an in-flight read restarted');
        const count = await page.locator('.updates-count').innerText();
        if (!count.includes('6 merged in the last 24h')) throw new Error('wrong daily count');
        await page.waitForLoadState('networkidle');
      } finally {
        unblock();
        await context.unroute(batch);
        await page.evaluate(() => localStorage.removeItem('bento.following'));
      }
    },
  );

  section('home');
  await checkHome({ page, browser, device, step, base, counted });
  section('quiz');
  await checkQuizJourney({ page, device, step, root, base, counted, countedAction, asked });
  section('question');
  await checkProjectQuestion({ page, device, step, base, counted, countedAction, asked, basket });
  // (PQ_SHOTS=folder keeps a picture of each state)
  await checkBehaviorQuestion({ page, device, step, base, counted, shots: process.env.PQ_SHOTS });
  await checkSourceInView({ page, device, step, base });
  section('snake');
  // (SQ_SHOTS=folder keeps a picture of each state)
  await checkSnakeChallenge({ page, device, step, base, counted, shots: process.env.SQ_SHOTS });
  await checkLateEditor({ context, device, step, base });
  section('where');
  // (WC_SHOTS=folder keeps a picture of each state)
  await checkWhereToChange({
    page,
    context,
    device,
    step,
    base,
    counted,
    asked,
    shots: process.env.WC_SHOTS,
  });
  section('checkout');
  await checkCheckout({ page, device, step, base, counted, countedAction, asked });

  section('tabs');
  await step('/try opens again', async () => {
    await page.goto(`${base}/try/`);
    await page.locator('.ex-start button').first().waitFor();
  });

  await step('every tab opens without an error', async () => {
    const tabs = ['Explore', 'Practice', 'Path', 'You', 'Learn'];
    for (const tab of tabs) {
      await page
        .getByRole('button', { name: tab, exact: true })
        .first()
        .evaluate((el) => el.click());
      await page.waitForTimeout(400);
    }
    if (errors.length) {
      printTrail('where the page errors came from:');
      throw new Error(errors[0]);
    }
    return tabs.join(' · ');
  });

  await step('a Python lesson runs in the page', async () => {
    await page.evaluate(() =>
      window.__openLesson({
        id: 'web-python',
        q: 'web python',
        mode: 'explain',
        lang: 'python',
        level: 'student',
        status: 'done',
        title: 'Python on the web',
        kicker: '',
        concepts: [],
        story: [{ t: 'p', md: '.' }],
        code: 'print(sum(range(10)) * 1001)',
        file: 'a.py',
        pseudo: [],
        notes: [],
        steps: [],
        chat: [],
        createdAt: Date.now(),
        builtin: true,
      }),
    );
    // the lesson runs itself as soon as Python is ready; its output is 45045
    await page.getByText('45045').first().waitFor({ state: 'attached', timeout: 90000 });
  });

  section('');
  await step('nothing it asked for was missing', async () => {
    const real = missing.filter((p) => !/favicon/.test(p));
    if (real.length) throw new Error(`404: ${[...new Set(real)].join(', ')}`);
  });

  await step('no page errors', async () => {
    if (errors.length) {
      if (!trail.shown) printTrail('where the page errors came from:');
      throw new Error(errors.join(' | '));
    }
  });
  if (process.env.SMOKE_TRAIL) printTrail(`what failed to load (${label}):`);
  await browser.close();
}

server.close();
const passed = only.length
  ? `\nOnly ${only.join(', ')} ran, and passed. All of it: node scripts/smoke-web.mjs`
  : '\nThe site and /try work.';
console.log(failures ? `\n${failures} failed` : passed);
process.exit(failures ? 1 : 0);
