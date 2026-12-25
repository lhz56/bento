// Reopen a real disposable checkout across two desktop launches. The only
// permission comes from an explicit picker in each hidden instance.
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// (git reads no settings from the computer it runs on; an empty file, since Windows' git can't read \\.\nul)
const EMPTY_GITCONFIG = path.join(os.tmpdir(), 'bento-test-empty.gitconfig');
fs.writeFileSync(EMPTY_GITCONFIG, '');
// (on Windows the temp folder is inside AppData, which Bento never opens as a project: test projects go in home)
const TEST_BASE = process.platform === 'win32' ? os.homedir() : os.tmpdir();

const require = createRequire(import.meta.url);
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.realpathSync.native(fs.mkdtempSync(path.join(TEST_BASE, 'bento-return-')));
const profile = path.join(temp, 'user');
const folder = path.join(temp, 'corner-store');
const dir = path.join(profile, 'review-points');
const write = (name, s) => fs.writeFileSync(path.join(folder, name), s);
const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Bento Test', '-c', 'user.email=test@example.invalid', ...args],
    {
      cwd: folder,
      stdio: 'pipe',
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: EMPTY_GITCONFIG,
      },
    },
  );
const commit = () => {
  git('add', '-A');
  git('commit', '-qm', 'Checkout changes');
};
const shipping = (fee) =>
  'export function shipping(total) {\n  if (total >= ' + fee + ') return 0;\n  return 5;\n}\n';
const requests = [];
const errors = [];
const shots = process.env.BENTO_POINT_SHOTS;
const env = {
  ...process.env,
  BENTO_HIDDEN: '1',
  BENTO_DISABLE_UPDATES: '1',
  BENTO_USERDATA: profile,
  BENTO_NO_GH: '1',
  BENTO_PRETEND_MISSING: 'claude,codex,antigravity,gemini,copilot,gh',
};
delete env.BENTO_DEV;
delete env.ELECTRON_RUN_AS_NODE;
async function session(run) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [root],
    env,
    timeout: 90000,
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/^https?:/, (route) => {
      requests.push(new URL(route.request().url()).hostname);
      return route.abort();
    });
    await page.locator('.side').waitFor({ timeout: 60000 });
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
    }, folder);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const show = async (selector) => page.locator(selector).first().waitFor({ state: 'visible' });
    const capture = async (label) => {
      await page.waitForTimeout(340);
      if (shots) await page.screenshot({ path: path.join(shots, label + '.png') });
      assert(
        await page.evaluate(() => {
          const el = document.querySelector('.local-review') || document.documentElement;
          return el.scrollWidth <= el.clientWidth + 1;
        }),
        label + ' overflows',
      );
      if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(axe + '\n;0');
      const problems = await page.evaluate(async () =>
        (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => [
          v.id,
          ...v.nodes.map((n) => n.target.join(' ')),
        ]),
      );
      assert.deepEqual(problems, [], label + ' ' + JSON.stringify(problems));
    };
    const open = async () => {
      await page.locator('.changes-shortcut').click();
      await show('.point-open');
    };
    const refresh = async () => {
      await page.locator('#refresh-review').click();
      await page.locator('#refresh-review:not(:disabled)').waitFor();
      await page.locator('.review-body[aria-busy]').waitFor({ state: 'detached' });
    };
    await run({ page, button, show, capture, open, refresh, app });
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

try {
  fs.mkdirSync(profile);
  fs.mkdirSync(folder);
  fs.writeFileSync(
    path.join(profile, 'bento-store.json'),
    JSON.stringify({ 'bento.eli5': false, 'bento.settings': { onboarded: true } }),
  );
  git('init', '-q', '-b', 'main');
  write('shipping.js', shipping(70));
  write(
    'shipping.test.js',
    "import { shipping } from './shipping.js';\nimport assert from 'node:assert/strict';\nassert.equal(shipping(60), 5);\n",
  );
  commit();
  write('notes.md', 'A private draft that will be committed later.\n');
  write('.env', 'TOKEN=unseen-test-only\n');
  await session(async ({ page, button, show, capture, open }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await assert.rejects(
      page.evaluate(() => window.bento.reviewPoint('unavailable', 'abc', 'save')),
      /didn’t look right/,
    );
    await open();
    await capture('01-first-review');
    await button('Remember for next time').press('Enter');
    await show('.point-sheet');
    await capture('02-save');
    await page.keyboard.press('Escape');
    await show('.point-open:focus');
    assert(!fs.existsSync(dir));
    await button('Remember for next time').click();
    await button('Save review point').click();
    await show('.point-summary');
    await show('.point-open:focus');
    assert.match(await page.locator('.point-summary').innerText(), /No changes in reviewed files/);
    assert.equal(fs.readdirSync(dir).length, 1);
    console.log('✓ Nothing stored on cancel. Save uses an explicit choice and returns focus.');
  });
  const file = path.join(dir, fs.readdirSync(dir)[0]);
  const raw = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(raw, /corner-store|shipping|notes\.md|draft|unseen-test-only|TOKEN/);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(raw), at: yesterday.valueOf() }));
  commit();
  write('shipping.js', shipping(80));
  write(
    'shipping.test.js',
    "import { shipping } from './shipping.js';\nimport assert from 'node:assert/strict';\nassert.equal(shipping(75), 0);\n",
  );
  commit();
  const index = fs.readFileSync(path.join(folder, '.git', 'index'));
  await session(async ({ page, button, show, capture, refresh, app }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await assert.rejects(
      page.evaluate((dir) => window.bento.pickChanges(dir), folder),
      /didn’t look right/,
    );
    await assert.rejects(
      page.evaluate((dir) => window.bento.reviewedAt(dir), folder),
      /didn’t look right/,
    );
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    await show('.pal-in input');
    await page.locator('.pal-in input').fill('Open a folder on this');
    await page.keyboard.press('Enter');
    const resume = button('Explain my changes since yesterday');
    await resume.waitFor({ state: 'visible' });
    assert.equal(
      await page.evaluate((dir) => window.bento.reviewedAt(dir), folder),
      yesterday.valueOf(),
    );
    // A question on the project map now leaves the optional tour to the reader.
    await show('.project-question');
    assert.match(await page.locator('#pq-prompt').innerText(), /total is exactly 80/);
    assert.equal(await page.locator('.coach-tip').count(), 0);
    await page.getByRole('button', { name: 'Show map tips' }).click();
    await show('.coach-tip');
    await page.locator('.coach-tip button:has-text("Skip")').click();
    await page.locator('.coach-tip').waitFor({ state: 'hidden' });
    assert(await resume.locator('.lbl').isVisible());
    assert.match(await resume.innerText(), /Since yesterday/);
    await capture('00-project');
    await resume.click();
    await show('.point-summary');
    await show('.quick-review');
    assert.match(
      await page.locator('.point-summary').innerText(),
      /Since yesterday.*2 files changed/,
    );
    assert.match(await page.locator('.local-tabs [aria-pressed=true]').innerText(), /Since review/);
    assert.doesNotMatch(
      await page.locator('.local-review').innerText(),
      /unseen-test-only|notes\.md|private draft/,
    );
    await capture('03-since');
    assert.match(await page.locator('.point-summary').innerText(), /test may disagree/);
    await button('Inspect test').click();
    await show('.impact-sheet:focus');
    await show('.risk-mismatch');
    await capture('04-risks');
    await button('Check my prompt').click();
    await page
      .locator('.request-form textarea')
      .fill('Make shipping free on orders of $80 or more');
    await button('Compare').click();
    await show('.review-need.is-disagree');
    write(
      'shipping.test.js',
      fs.readFileSync(path.join(folder, 'shipping.test.js'), 'utf8').replace('75), 0', '75), 5'),
    );
    await button('Recheck edits').click();
    await show('.need-state:has-text("Test now agrees")');
    await capture('05-corrected');
    assert.deepEqual(fs.readFileSync(path.join(folder, '.git', 'index')), index);
    console.log(
      '✓ Restart requires approval. Two commits and a local correction compare against the right files.',
    );
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(820, 640));
    await button('60-second review').click();
    await capture('06-compact');
    await button('Review point').click();
    await capture('07-manage');
    await button('Cancel').click();
    await page.locator('.local-tabs button:has-text("All edits")').click();
    await button('Review changes').click();
    await show('.quick-review');
    git('switch', '-qc', 'other');
    await refresh();
    await show('.point-summary');
    assert.match(await page.locator('.point-summary').innerText(), /another branch/);
    assert.equal(await page.locator('.local-tabs button:has-text("Since review")').count(), 0);
    await capture('08-branch');
    git('switch', '-q', 'main');
    await refresh();
    await button('Review point').click();
    await button('Replace point').click();
    await show('.point-open:focus');
    await refresh();
    await show('.point-summary');
    assert.match(await page.locator('.point-summary').innerText(), /No changes in reviewed files/);
    await button('Review point').click();
    await button('Forget point').click();
    await show('.point-open:focus');
    await refresh();
    assert.equal(await page.locator('.point-summary').count(), 0);
    assert.deepEqual(fs.readdirSync(dir), []);
    console.log(
      '✓ Branch switches, replace, forget and keyboard focus hold in a compact dark window.',
    );
    await button('Remember for next time').click();
    await button('Save review point').click();
    await show('.point-open:focus');
    write('shipping.js', shipping(90));
    await refresh();
    await button('Review changes').click();
    await show('.local-tabs [aria-pressed=true]:has-text("Since review")');
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,');
    await show('.settings');
    const forget = button('Forget all points');
    await forget.scrollIntoViewIfNeeded();
    await capture('09-settings');
    // No native dialogs on the test machine. Cancel once before confirming.
    await app.evaluate(({ dialog }) => {
      let cancelled = false;
      dialog.showMessageBox = async (_win, options) => {
        if (
          options.message !== 'Forget all review points on this device?' ||
          options.defaultId !== 1
        )
          throw new Error('Unexpected question');
        const response = cancelled ? 0 : 1;
        cancelled = true;
        return { response, checkboxChecked: false };
      };
    });
    await forget.click();
    await show('.settings button:focus[aria-disabled=false]:has-text("Forget all points")');
    assert.equal(fs.readdirSync(dir).length, 1);
    await forget.click();
    await show('.settings [role=status]:has-text("Review points cleared")');
    await show('.settings button:focus[aria-disabled=true]:has-text("Cleared")');
    await page.keyboard.press('Escape');
    await page.locator('.settings').waitFor({ state: 'detached' });
    await show('.local-tabs [aria-pressed=true]:has-text("All edits")');
    assert.equal(await page.locator('.point-summary').count(), 0);
    assert.deepEqual(fs.readdirSync(dir), []);
    await refresh();
    assert.equal(await page.locator('.point-summary').count(), 0);
    assert.equal(await page.evaluate((dir) => window.bento.reviewedAt(dir), folder), null);
    console.log('✓ Settings asks before clearing and removes the open return comparison.');
  });
  assert.deepEqual(requests, []);
  console.log('✓ Ten accessible screens. No web or AI request, no project or Git index writes.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
