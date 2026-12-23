// “Where would I change…?” in the browser: an imported project, its real controls as first
// tries, a path from a button to the server and the database, each step opened at its exact
// lines and back, questions from the ask box, no match, a newer question winning, a built-in
// example that waits for its code, and nothing sent or kept. GitHub and counters are mocked
// by smoke-web; no AI is asked.
import assert from 'node:assert/strict';
import path from 'node:path';

const KEY = 'sk_live_51TESTONLY9a8b7c6d5e4f';
export function signupFiles() {
  return {
    'package.json': '{"name":"signup","dependencies":{"react":"18","express":"4"}}',
    'src/main.jsx':
      "import { createRoot } from 'react-dom/client';\nimport { App } from './App.jsx';\ncreateRoot(document.getElementById('root')).render(<App />);",
    'src/App.jsx': `import { SignupForm } from './components/SignupForm.jsx';
import { Header } from './components/Header.jsx';
import { Profile } from './components/Profile.jsx';
import { Settings } from './components/Settings.jsx';
export function App() {
  return (
    <main>
      <Header />
      <SignupForm />
      <Profile />
      <Settings />
    </main>
  );
}`,
    'src/components/SignupForm.jsx': `import { useForm } from 'react-hook-form';
import { createAccount } from '../api/client.js';

// <button onClick={wipe}>Create account</button> is only a comment
export function SignupForm() {
  const { register, handleSubmit } = useForm();

  async function onSubmit(values) {
    await createAccount(values);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <input {...register('email')} placeholder="you@example.com" />
      <button type="submit">
        Create account
      </button>
    </form>
  );
}`,
    'src/components/Header.jsx': `import { logout } from '../api/client.js';
export function Header() {
  return <header><button onClick={logout}>Log out</button></header>;
}`,
    'src/components/Profile.jsx': `export function Profile() {
  function keepName() {
    localStorage.setItem('name', 'Ada');
  }
  return <button onClick={keepName}>Save</button>;
}`,
    'src/components/Settings.jsx': `import { saveSettings } from '../api/client.js';
export function Settings() {
  return <button onClick={() => saveSettings({ theme: 'dark' })}>Save</button>;
}`,
    'src/api/client.js': `const STRIPE_SECRET_KEY = "${KEY}";

export async function createAccount(user) {
  const res = await fetch('/api/users', { method: 'POST', body: JSON.stringify(user) });
  return res.json();
}

export function logout() {
  localStorage.removeItem('token');
}

export function saveSettings(s) {
  return fetch('/api/settings', { method: 'PUT', body: JSON.stringify(s) });
}

export function upgrade() {
  return fetch('/api/upgrade', { headers: { Authorization: STRIPE_SECRET_KEY } });
}`,
    'server/routes.js': `import express from 'express';
import { addUser } from './users.js';
export const app = express();
app.post('/api/users', addUser);`,
    'server/users.js': `import { db } from './db.js';
export async function addUser(req, res) {
  await db.users.insertOne(req.body);
  res.json({ ok: true });
}`,
    'server/db.js': 'export const db = { users: { insertOne: async () => {} } };',
    'test/signup.test.js': `import { SignupForm } from '../src/components/SignupForm.jsx';
test('Create account', () => render(<button onClick={fake}>Create account</button>));`,
  };
}

export async function checkWhereToChange({
  page,
  context,
  device,
  step,
  base,
  counted,
  asked,
  shots,
}) {
  const touch = device.hasTouch;
  const press = async (el) => (touch ? el.tap() : el.click());
  const panel = page.locator('.where-change');
  // (a picture of the page, and of the whole panel)
  const shot = async (name) => {
    if (!shots) return;
    const file = (kind) => path.join(shots, `${touch ? 'iphone' : 'desktop'}-${name}${kind}.png`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: file('') });
    if (!(await page.locator('.drawer').count()))
      await panel.screenshot({ path: file('-panel') }).catch(() => {});
  };

  // the lit step line, once the file being shown is the one asked for
  const lit = (want) =>
    page.waitForFunction(
      (text) => document.querySelector('.drawer .cm-hl-step')?.textContent.trim() === text,
      want,
      { timeout: 20000 },
    );
  // what the browser keeps for this page, to check a question never lands there
  const kept = () =>
    page.evaluate(() =>
      [location.href, ...Object.values(localStorage), ...Object.values(sessionStorage)].join('\n'),
    );
  const sentBefore = asked.length;
  const countedBefore = counted.length;
  const url = base + '/try/?from=home#repo=me%2Fsignup';

  await step('an imported project offers its own buttons as first tries', async () => {
    await page.goto(url);
    await panel.waitFor({ timeout: 20000 });
    // one quiet row, closed until asked for
    assert.equal(await panel.locator('.wc-body').count(), 0);
    await press(panel.locator('.wc-head'));
    const chips = panel.locator('.wc-try .wc-chip');
    await chips.first().waitFor({ timeout: 15000 });
    const labels = await chips.allInnerTexts();
    assert.ok(labels.includes('Create account'), labels.join(', '));
    // never the fake button in the test file twice, and never a value from the code
    assert.ok(labels.length <= 3);
    if (!touch)
      assert.ok(
        await page.evaluate(() => document.activeElement?.matches('.wc-ask input')),
        'the box has the cursor',
      );
    await shot('open');
    return labels.join(' · ');
  });

  await step(
    'a button leads to its form, handler, request, server route and database',
    async () => {
      await press(panel.locator('.wc-chip', { hasText: 'Create account' }));
      const summary = panel.locator('.wc-summary');
      await summary.waitFor({ timeout: 15000 });
      assert.match(
        await summary.innerText(),
        /From “Create account” to what it changes, in 8 steps/,
      );
      const titles = await panel.locator('.wc-node .wc-text b').allInnerTexts();
      assert.deepEqual(titles, [
        'The “Create account” button is drawn here.',
        'Sending the form runs this.',
        'onSubmit decides what happens.',
        'createAccount does part of the work.',
        'It sends a POST request to /api/users.',
        'This project’s server code for POST /api/users.',
        'addUser does the server’s part.',
        'It adds a record.',
      ]);
      // the address match is drawn as a weaker, dashed link and says so
      const byName = panel.locator('.wc-node.wc-by-name');
      assert.equal(await byName.count(), 1);
      assert.match(await byName.innerText(), /Matched by name/);
      const tiles = await panel.locator('.wc-tile').allInnerTexts();
      assert.match(tiles[0], /Change the words\s+SignupForm\.jsx · line 16/);
      assert.match(tiles[1], /Change what it does\s+SignupForm\.jsx · line 8/);
      assert.match(await panel.locator('.wc-after').innerText(), /Try afterwards/i);
      const text = await panel.innerText();
      assert.doesNotMatch(text, /\b(?:proves?|will break)\b/i);
      assert.ok(!text.includes(KEY));
      // a narrow screen keeps everything inside the panel
      assert.ok(
        await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        'nothing spills sideways',
      );
      await shot('path');
    },
  );

  await step(
    'each step opens at its exact lines, moves on and back, and returns to the path',
    async () => {
      const handler = panel.locator('.wc-node.wc-r-handler button');
      await press(handler);
      const drawer = page.locator('.drawer[data-question]');
      await drawer.waitFor();
      assert.match(
        await drawer.locator('.dr-tour .mini-h').innerText(),
        /where to change · 3 of 8/i,
      );
      assert.equal(
        await drawer.locator('.dr-tour-w').innerText(),
        'onSubmit decides what happens.',
      );
      await lit('async function onSubmit(values) {');
      assert.equal(await drawer.locator('.dr-path').innerText(), 'src/components/SignupForm.jsx');
      // the whole function is marked, start to end
      await page.waitForFunction(
        () => document.querySelectorAll('.drawer .cm-hl-link').length >= 2,
        null,
        { timeout: 10000 },
      );
      await press(drawer.getByRole('button', { name: 'Next step →' }));
      await page.locator('.drawer .dr-path', { hasText: 'src/api/client.js' }).waitFor();
      assert.match(await page.locator('.drawer .dr-tour .mini-h').innerText(), /4 of 8/i);
      await lit('export async function createAccount(user) {');
      // moving between files never flashes a false “changed” warning
      assert.equal(await page.locator('.drawer .pq-stale').count(), 0);
      await press(page.locator('.drawer').getByRole('button', { name: 'Previous step' }));
      await page
        .locator('.drawer .dr-path', { hasText: 'src/components/SignupForm.jsx' })
        .waitFor();
      assert.match(await page.locator('.drawer .dr-tour .mini-h').innerText(), /3 of 8/i);
      await lit('async function onSubmit(values) {');
      await shot('drawer');
      if (touch) await page.locator('.drawer .dr-x').tap();
      else await page.keyboard.press('Escape');
      await page.locator('.drawer').waitFor({ state: 'hidden' });
      if (!touch)
        await page.waitForFunction(
          () => document.activeElement?.closest('.wc-node')?.classList.contains('wc-r-handler'),
          null,
          { timeout: 5000 },
        );
      // the server step opens the server's file
      await press(panel.locator('.wc-node.wc-r-server button').first());
      await page.locator('.drawer .dr-path', { hasText: 'server/routes.js' }).waitFor();
      await lit("app.post('/api/users', addUser);");
      if (touch) await page.locator('.drawer .dr-x').tap();
      else await page.keyboard.press('Escape');
      await page.locator('.drawer').waitFor({ state: 'hidden' });
    },
  );

  await step(
    'a where-to-change question in the ask box opens the path finder, never a chat',
    async () => {
      const input = page.locator('#atlas-ask');
      await input.fill('Where do I change the save button?');
      await input.press('Enter');
      const choices = panel.locator('.wc-choice');
      await choices.first().waitFor({ timeout: 15000 });
      assert.equal(await choices.count(), 2);
      assert.match(await panel.locator('.wc-summary').innerText(), /2 places match “save”/);
      assert.equal(
        await page.locator('.aq-dock, .aq-pill').count(),
        0,
        'no conversation was started',
      );
      await shot('choices');
      await press(choices.filter({ hasText: 'Profile.jsx' }));
      await panel.locator('.wc-node').first().waitFor();
      assert.match(await panel.locator('.wc-rail').innerText(), /saves a value in the browser/);
      await press(panel.locator('.wc-back'));
      await choices.first().waitFor();
      // an ordinary question still goes to Ask
      assert.equal(asked.length, sentBefore, 'no AI was asked');
    },
  );

  await step('no match, and a newer question always wins over one still being read', async () => {
    const box = panel.locator('.wc-ask input');
    await box.fill('the dark mode toggle');
    await box.press('Enter');
    await panel
      .locator('.wc-summary', { hasText: 'Nothing here is labelled “dark mode”' })
      .waitFor();
    assert.ok(await panel.locator('.wc-chip.wc-ask-instead').count());
    await box.fill('the Create account button');
    await box.press('Enter');
    await box.fill('the Log out button');
    await box.press('Enter');
    await panel.locator('.wc-summary', { hasText: 'Log out' }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    assert.match(await panel.locator('.wc-summary').innerText(), /Log out/);
    assert.match(await panel.locator('.wc-rail').innerText(), /clears saved data in the browser/);
  });

  await step(
    'nothing is counted, kept, put in the address or sent, and no secret is shown',
    async () => {
      const text = await kept();
      for (const word of ['save button', 'dark mode', 'Create account', 'Log out', 'onSubmit'])
        assert.ok(!text.includes(word), `“${word}” was kept`);
      const sent = counted.slice(countedBefore).join('\n');
      for (const word of ['save', 'dark', 'Create', 'Log out', 'SignupForm', 'client.js'])
        assert.ok(!sent.includes(word), `“${word}” was counted`);
      assert.equal(asked.length, sentBefore, 'no AI was asked');
      const box = panel.locator('.wc-ask input');
      await box.fill('STRIPE_SECRET_KEY');
      await box.press('Enter');
      await panel.locator('.wc-summary').waitFor();
      await page.waitForTimeout(400);
      // (the file itself, opened in the drawer, is the project's own code, as always)
      assert.ok(!(await panel.innerText()).includes(KEY), 'the key was shown');
    },
  );

  if (!touch)
    await step('at 320px wide the panel fits, in dark mode with reduced motion', async () => {
      const size = page.viewportSize();
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 320, height: 720 });
      try {
        // (the phone's page takes over a moment after the resize, with a panel of its own: typing before that is lost)
        await page.locator('.app.phone .ph-where .where-change').waitFor();
        const head = panel.locator('.wc-head');
        if (!(await panel.locator('.wc-ask input').count())) await head.click();
        const box = panel.locator('.wc-ask input');
        await box.fill('the Create account button');
        await box.press('Enter');
        await panel.locator('.wc-summary', { hasText: 'Create account' }).waitFor();
        await panel.scrollIntoViewIfNeeded();
        const fit = await page.evaluate(() => ({
          page: document.scrollingElement.scrollWidth,
          panel: document.querySelector('.where-change').getBoundingClientRect().right,
          moving: getComputedStyle(document.querySelector('.wc-node')).animationName,
        }));
        assert.ok(fit.page <= 320 + 1, JSON.stringify(fit));
        assert.ok(fit.panel <= 320 + 1, JSON.stringify(fit));
        assert.equal(fit.moving, 'none');
        await shot('phone-width-dark');
      } finally {
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        await page.setViewportSize(size);
      }
    });

  await step(
    'a built-in example: slow code can be stopped, never answers late, then follows Join Game',
    async () => {
      const tab = await context.newPage();
      let release;
      const gate = new Promise((resolve) => (release = resolve));
      // the example's files arrive one by one from GitHub: hold them
      const SNAKE_RAW = /raw\.githubusercontent\.com\/HungryTurtleCode\//;
      const hold = async (route) => {
        await gate;
        await route.fallback();
      };
      await context.route(SNAKE_RAW, hold);
      try {
        await tab.goto(`${base}/try/?repo=HungryTurtleCode/multiplayerSnake&from=home`);
        const where = tab.locator('.where-change');
        await where.waitFor({ timeout: 20000 });
        // the Snake question card is still first, untouched
        assert.equal(await tab.locator('.snake-q').count(), 1);
        await (touch ? where.locator('.wc-head').tap() : where.locator('.wc-head').click());
        const box = where.locator('.wc-ask input');
        await box.fill('Where do I change the Join Game button?');
        await box.press('Enter');
        await where.locator('.wc-note', { hasText: 'Still reading this project’s files' }).waitFor({
          timeout: 10000,
        });
        await (touch
          ? where.getByRole('button', { name: 'Stop' }).tap()
          : where.getByRole('button', { name: 'Stop' }).click());
        release();
        await tab.waitForTimeout(1500);
        assert.equal(
          await where.locator('.wc-summary').count(),
          0,
          'a stopped search answered late',
        );
        assert.equal(await where.locator('.wc-note').count(), 0);
        await box.press('Enter');
        await where.locator('.wc-summary').waitFor({ timeout: 20000 });
        const rail = await where.locator('.wc-rail').innerText();
        assert.match(rail, /joinGame decides what happens/);
        assert.match(rail, /It sends a “joinGame” message/);
        assert.match(rail, /The server listens for “joinGame” here/);
        assert.match(await where.locator('.wc-by-name').innerText(), /Matched by name/i);
      } finally {
        release();
        await context.unroute(SNAKE_RAW, hold);
        await tab.close();
      }
    },
  );
}
