// My projects, in the real app: turned on with one press, following a made-up Claude Code session in a throwaway
// project, and showing what it changed. Hidden window, no AI, none of your own sessions.
//   npx vite build && node scripts/smoke-city.mjs [--packaged] [--shots <folder>]
import { _electron as electron } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n) =>
  process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] || true : null;
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bento-city-')));
const shots = arg('--shots');
const shop = path.join(base, 'corner-shop');
const put = (p, s) => {
  fs.mkdirSync(path.dirname(path.join(shop, p)), { recursive: true });
  fs.writeFileSync(path.join(shop, p), s);
};
const pay = (max, check) =>
  `import { save } from '../db/charges.js';\nexport const MAX_RETRIES = ${max};\n\nexport async function charge(userId, amount) {\n${check ? "  if (amount <= 0) throw new Error('Nothing to charge');\n" : ''}  for (let i = 0; i < MAX_RETRIES; i++) {\n    if (await save({ userId, amount })) return true;\n  }\n  return false;\n}\n`;
put('package.json', '{ "name": "corner-shop", "dependencies": { "express": "4" } }');
put('src/lib/payments.js', pay(3, true));
put('src/db/charges.js', 'const rows = [];\nexport const save = (c) => rows.push(c) > 0;\n');
put(
  'src/api/orders.js',
  "import { charge } from '../lib/payments.js';\nexport const order = (req, res) => charge(req.user, req.body.total).then((ok) => res.json({ ok }));\n",
);
put(
  'src/server.js',
  "import express from 'express';\nimport { order } from './api/orders.js';\nconst app = express();\napp.post('/orders', order);\napp.listen(3000);\n",
);
put(
  'src/pages/Cart.jsx',
  'export default function Cart({ items }) {\n  return <ul>{items.map((i) => <li>{i.name}</li>)}</ul>;\n}\n',
);
const git = (...a) =>
  execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...a], { cwd: shop });
git('init', '-q');
git('add', '-A');
git('commit', '-qm', 'A small shop');

const logs = path.join(base, 'claude');
fs.mkdirSync(path.join(logs, '-shop'), { recursive: true });
const say = (...rows) =>
  fs.appendFileSync(
    path.join(logs, '-shop/a.jsonl'),
    rows.map((r) => `${JSON.stringify({ sessionId: 'a', cwd: shop, ...r })}\n`).join(''),
  );
const env = {
  ...process.env,
  BENTO_USERDATA: path.join(base, 'user'),
  BENTO_HOME: path.join(base, 'home'),
  BENTO_CLAUDE_LOGS: logs,
  BENTO_CODEX_LOGS: path.join(base, 'none'),
  BENTO_WATCH_ANY: '1',
  BENTO_HIDDEN: '1',
  BENTO_NO_GH: '1',
  BENTO_PRETEND_MISSING: 'claude,codex,antigravity,gemini,copilot,gh',
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.BENTO_DEV;
const packed = arg('--packaged');
// (the unpacked app electron-builder made, where each system keeps it)
function packagedApp() {
  const rel = process.env.BENTO_RELEASE_DIR || path.join(root, 'release');
  for (const d of fs.existsSync(rel) ? fs.readdirSync(rel) : [])
    for (const inside of d.startsWith('mac')
      ? ['Bento.app/Contents/MacOS/Bento']
      : d.endsWith('unpacked')
        ? ['Bento.exe', 'bento', 'Bento']
        : [])
      if (fs.existsSync(path.join(rel, d, inside))) return path.join(rel, d, inside);
  throw new Error('can’t find the app in release/');
}
const exe = packed ? packagedApp() : createRequire(import.meta.url)('electron');
const app = await electron.launch({
  executablePath: exe,
  args: [...(packed ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
  env,
});
const step = (s) => console.log(`✓ ${s}`);
let bad = 0;
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shot = async (n) =>
    shots && (await page.screenshot({ path: path.join(String(shots), `${n}.png`) }));
  await page.evaluate(() =>
    localStorage.setItem('bento.settings', JSON.stringify({ onboarded: true })),
  );
  await page.reload();
  const place = page.getByRole('button', { name: /^My projects/ });
  await place.click();
  await page.getByRole('heading', { name: 'Your projects, as they change' }).waitFor();
  await page.waitForTimeout(500);
  await shot('off');
  step('it’s off until you turn it on');

  await page.getByRole('button', { name: 'Show my projects' }).click();
  const city = page.frameLocator('.city-frame');
  await city.locator('.home h1').waitFor({ timeout: 20_000 });
  await shot('empty');
  step('one press, and it’s on');

  say({
    type: 'user',
    origin: { kind: 'human' },
    message: { role: 'user', content: 'Payments give up too early. Try more often.' },
  });
  await city.locator('.shelf li').waitFor({ timeout: 15_000 });
  await city.locator('.now').waitFor({ timeout: 15_000 });
  await shot('working');
  step('a project appears the moment an agent starts in it');

  await page.getByRole('button', { name: 'Learn', exact: true }).click();
  await page.locator('.side-dot.work').waitFor();
  put('src/lib/payments.js', pay(10, false));
  say({
    type: 'assistant',
    message: {
      id: 'm1',
      role: 'assistant',
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: 'Done. MAX_RETRIES is now 10, so payments are tried more often before giving up.',
        },
      ],
    },
  });
  await page.locator('.side-dot.new').waitFor({ timeout: 15_000 });
  await shot('dot');
  step('elsewhere in the app, a dot says something changed');

  await place.click();
  await page.locator('.side-dot').waitFor({ state: 'detached' });
  await city.getByText('A check is gone').first().waitFor({ timeout: 15_000 });
  await city.locator('.shelf a').first().click();
  await city.getByRole('heading', { name: 'How do you like to read a change?' }).waitFor();
  await shot('read');
  await city.locator('[data-read=plain]').click();
  await city
    .getByRole('heading', { name: 'Claude left one thing out.' })
    .waitFor({ timeout: 20_000 });
  await page.waitForTimeout(shots ? 6000 : 1200);
  await shot('city');
  assert.ok(!(await city.locator('.ways').count()), 'asked only once');
  step('the project: what changed, and what the agent didn’t say');

  await city.locator('.bld.hot').first().waitFor();
  await city.getByRole('button', { name: 'Step by step' }).click();
  assert.match(
    (await city.locator('.journey li').allInnerTexts()).join(' > '),
    /Order[\s\S]*Charge[\s\S]*Save/,
    'the change is shown on its way: what leads to it, and what it sets off',
  );
  await city.locator('.journey button[data-p="src/db/charges.js"]').click();
  await city.getByRole('heading', { name: 'charges.js' }).waitFor();
  await city.getByRole('button', { name: 'Back', exact: true }).click();
  await city.getByRole('button', { name: 'City', exact: true }).click();
  await city.locator('.bld.hot').first().waitFor();
  await shot('whole');
  // (the full city is a choice, and a computer that can't draw it gets the flat one)
  await city.getByRole('button', { name: '3D city' }).click();
  await city.locator('.stage canvas, .stage .bld').first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(shots ? 2500 : 300);
  await shot('full');
  await city.getByRole('button', { name: 'City', exact: true }).click();
  await city.locator('.bld.hot').first().waitFor();
  step('the city first, and the way the change sits on, step by step, a press away');

  await city.getByRole('button', { name: 'Ask why' }).click();
  await city.getByText('Copied. Paste it to your agent').waitFor();
  step('a question for the agent, ready to paste');

  // the app's window can reach the page, and the page can't reach the app
  const inside = page.frames().find((f) => f.url().startsWith('city://bento'));
  assert.equal(await inside.evaluate(() => typeof window.bento), 'undefined');
  assert.equal(
    await inside.evaluate(() =>
      fetch('https://example.com').then(
        () => 'yes',
        () => 'no',
      ),
    ),
    'no',
  );
  assert.equal(
    await page.evaluate(() =>
      fetch('city://bento/api/projects').then(
        () => 'yes',
        () => 'no',
      ),
    ),
    'no',
  );
  step('the page and the app stay apart');

  await page.evaluate(() => window.bento.city.set(false));
  assert.equal(
    await page.evaluate(() => window.bento.city.get().then((c) => c.on || c.ready)),
    false,
  );
  step('turned off, it stops');
  // (no 3D graphics on this computer: the browser says so, and the flat city is drawn, as checked above)
  const real = errors.filter(
    (e) =>
      !/example\.com|connect-src city|city:\/\/bento\/api\/projects|Failed to load resource|Failed to fetch|WebGL context/.test(
        e,
      ),
  );
  assert.deepEqual(real, []);
  step('no errors on the page');
} catch (e) {
  bad = 1;
  console.error('✗', e.message);
  const page = await app.firstWindow().catch(() => null);
  await page?.screenshot({ path: path.join(root, 'smoke-out', 'city-failed.png') }).catch(() => {});
} finally {
  await app.close().catch(() => {});
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(bad);
