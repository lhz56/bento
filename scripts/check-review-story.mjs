// Run inside smoke-guards' hidden test app, offline, with a throwaway profile.
// Only the native folder and save dialogs are stubbed. The Git reads, review,
// answers, follow-ups, navigation and the saved example are real. The example
// is then opened like a recipient would, in a hidden window with no network.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
// (git reads no settings from the computer it runs on; an empty file, since Windows' git can't read \\.\nul)
const EMPTY_GITCONFIG = path.join(os.tmpdir(), 'bento-test-empty.gitconfig');
fs.writeFileSync(EMPTY_GITCONFIG, '');

const require = createRequire(import.meta.url);
const examples = require('../electron/review-examples.cjs');
const { PRIVATE_LINE } = await import('../src/atlas/reviewPrivacy.js');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

// WCAG AA with contrast, in light and dark, for the review on screen.
async function accessible(p, label) {
  for (const colorScheme of ['light', 'dark']) {
    await p.emulateMedia({ colorScheme });
    // (colors fade between themes: judge contrast once nothing is still moving)
    await p
      .waitForFunction(
        () => document.getAnimations().every((a) => a.playState !== 'running'),
        null,
        {
          timeout: 5000,
        },
      )
      .catch(() => {});
    await p.waitForTimeout(250);
    if (!(await p.evaluate(() => !!window.axe))) await p.evaluate(AXE + '\n;0');
    const issues = await p.evaluate(async () =>
      (
        await window.axe.run(document.querySelector('.local-review'), {
          resultTypes: ['violations'],
        })
      ).violations.map((v) => `${v.id}: ${v.nodes[0].target.join(' ')}`),
    );
    assert.deepEqual(issues, [], `${label} in ${colorScheme}: ${issues.join('; ')}`);
  }
  await p.emulateMedia({ colorScheme: null });
}

export async function checkReviewStory(app, p, tmp) {
  const marker = 'orchard-ledger-private-4417';
  // A made-up password. It may appear only in the full diff, after a click.
  const secret = 'Juniper-Kettle-5523';
  const repo = path.join(tmp, marker);
  fs.mkdirSync(repo);
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  );
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Bento Test', '-c', 'user.email=test@example.invalid', ...args],
      {
        cwd: repo,
        stdio: 'pipe',
        env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: EMPTY_GITCONFIG },
      },
    );
  const write = (p, s) => {
    fs.mkdirSync(path.dirname(path.join(repo, p)), { recursive: true });
    fs.writeFileSync(path.join(repo, p), s);
  };
  const draft = 'Water the quince beds at dawn';
  write(
    'src/PlotNote.jsx',
    'export function PlotNote({ text }) {\n  return <p className="plot">{text}</p>;\n}\n',
  );
  write(
    'tests/plot-note.spec.js',
    "test('opens', async ({ page }) => {\n  await page.goto('/');\n});\n",
  );
  write(
    'tests/yield.test.js',
    "import { harvest } from '../src/yield.js';\nassert.equal(harvest(4), 8);\n",
  );
  write('src/yield.js', 'export const harvest = (rows) => rows * 2;\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'Plot notes start here');
  write(
    'src/PlotNote.jsx',
    [
      'export function PlotNote({ text, setText }) {',
      '  return <textarea id="plot-note" value={text} onChange={(e) => setText(e.target.value)} />;',
      '}',
      '',
    ].join('\n'),
  );
  write(
    'tests/plot-note.spec.js',
    [
      "test('opens', async ({ page }) => {",
      "  await page.goto('/');",
      "  const note = page.locator('#plot-note');",
      `  await note.fill('${draft}');`,
      "  await note.press('Escape');",
      "  await page.click('#bed-2');",
      '  await showNotes(page);',
      `  assert.equal(await note.inputValue(), '${draft}');`,
      '});',
      '',
    ].join('\n'),
  );
  git('add', '.');
  git('commit', '-qm', `Keep a plot note in ${marker}`);

  // A refresh keeps the last review in place, inert, until the new read lands.
  const wait = async (selector, timeout = 10000) => {
    await p.locator('.review-body[aria-busy]').waitFor({ state: 'detached', timeout });
    await p.locator(selector).first().waitFor({ timeout });
  };
  const button = (name) => p.getByRole('button', { name, exact: true });
  const here = (part) => p.locator('.local-review ' + part);
  const focused = (selector) =>
    p.waitForFunction((s) => document.activeElement?.matches(s), selector, { timeout: 6000 });
  const requests = [];
  const record = (r) => {
    for (const s of [marker, secret])
      if (r.url().includes(s) || r.postData()?.includes(s)) requests.push(r.url());
  };
  p.on('request', record);
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, repo);
  await p.click('.side nav button:has-text("Learn")');
  await p.locator('.changes-shortcut').click({ timeout: 5000 });
  await wait('.local-empty button:has-text("Review last commit")', 30000);
  await button('Review last commit').click();
  await wait('.quick-review .story-frames', 30000);

  // The picture comes first and the last step waits for a prediction. The
  // title asks what the test predicts, in plain words.
  assert.equal(await here('.quick-kind').innerText(), 'Test expectation · Not run');
  assert.equal(
    await here('.quick-head h2').innerText(),
    'What happens to typed text after Escape?',
  );
  assert.equal(await here('.story-frame').count(), 4);
  assert.deepEqual(await here('.story-frame b').allInnerTexts(), [
    'Type',
    'Press',
    'Click',
    'Check',
  ]);
  // The helper Bento can't read stays, as written, in a list that starts closed.
  const fold = here('.story-board .story-asides');
  assert.equal(await fold.getAttribute('open'), null);
  assert.equal(await fold.locator('summary').innerText(), '1 more step, as written in the test');
  assert.match(await here('.story-frame.is-check button').innerText(), /Answer first/);
  assert.doesNotMatch(await here('.story-frame.is-check').innerText(), /quince/);
  assert.equal(await here('.quick-line.is-covered').count(), 1);
  assert.doesNotMatch(await here('.pull-quiz').innerText(), /quince/);
  assert.equal(await here('.quick-more').count(), 0);
  await accessible(p, 'storyboard');

  // A step opens its own line in the full diff, and Back returns to it.
  const typed = here('.story-frame.is-type button');
  const key = await typed.getAttribute('data-point');
  await typed.focus();
  await p.keyboard.press('Enter');
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-row.is-line').innerText(), /note\.fill/);
  assert.match(await here('.pull-filehead').innerText(), /plot-note\.spec\.js/);
  await button('Back to review').click();
  await focused(`[data-point="${key}"]`);
  // So does a line listed as written, by keyboard, from inside the closed list.
  await fold.locator('summary').focus();
  await p.keyboard.press('Enter');
  const aside = fold.locator('button');
  assert.match(await aside.innerText(), /showNotes\(page\)\s*line 7/);
  const asideKey = await aside.getAttribute('data-point');
  await aside.focus();
  await p.keyboard.press('Enter');
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-row.is-line').innerText(), /showNotes\(page\)/);
  await button('Back to review').click();
  await focused(`.story-asides button[data-point="${asideKey}"]`);
  await accessible(p, 'storyboard with its steps as written');

  // A wrong guess gets a hint. The right one reveals the step and the effect.
  await button('No, it’s gone').click();
  await wait('.quick-review .pull-quiz [role=status]:has-text("Try again")');
  assert.equal(await here('.quick-more').count(), 0);
  await button('Yes, it’s still there').click();
  await wait('.quick-review .is-correct');
  assert.match(await here('.quick-effect').innerText(), /typed text to stay after Escape/);
  assert.match(await here('.story-frame.is-check').innerText(), /quince/);
  assert.equal(await here('.quick-line.is-covered').count(), 0);

  // Follow-ups answer from the patch and keep their place across a jump.
  const asks = here('.followup-asks button');
  assert.deepEqual(await asks.allInnerTexts(), [
    'Where does this happen?',
    'What checks it?',
    'What was it before?',
    'How can I try it?',
  ]);
  await asks.first().focus();
  await p.keyboard.press('Enter');
  assert.equal(await asks.first().getAttribute('aria-expanded'), 'true');
  await wait('.followup-answer:has-text("plot-note")');
  await accessible(p, 'answered storyboard and a follow-up');
  const cite = here('.followup-answer .review-cite').first();
  assert.match(await cite.innerText(), /PlotNote\.jsx/);
  const citeKey = await cite.getAttribute('data-point');
  await cite.click();
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-row.is-line').innerText(), /id="plot-note"/);
  await button('Back to review').click();
  await focused(`.review-cite[data-point="${citeKey}"]`);
  await p.keyboard.press('Shift+Tab');
  await button('What was it before?').click();
  await wait('.followup-answer:has-text("no earlier version")');
  await button('How can I try it?').click();
  // Plain steps to take by hand. The helper stays as written, out of the list.
  assert.deepEqual(await here('.followup-steps li').allInnerTexts(), [
    `Type “${draft}” in #plot-note.`,
    'Press Escape.',
    'Click #bed-2.',
    `Check that the field still shows “${draft}”.`,
  ]);
  assert.match(
    await here('.followup-answer .story-asides').innerText(),
    /1 more step, as written in the test/,
  );
  await button('How can I try it?').click();
  assert.equal(await here('.followup-answer').count(), 0);

  // Refresh keeps the answer for the same question and closes the panel.
  await button('Refresh changes').click();
  await wait('.quick-review .is-correct', 30000);
  assert.equal(await here('.followup-answer').count(), 0);

  // The example is fixed content, previewed exactly, saved only where chosen.
  const saved = path.join(tmp, 'shared example.html');
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, saved);
  const share = here('.share-example');
  const originalSize = await p.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  await p.setViewportSize({ width: 1080, height: 680 });
  await share.click();
  await wait('.share-sheet iframe');
  assert.ok(
    await p.locator('.share-sheet iframe').evaluate((frame) => {
      const preview = frame.getBoundingClientRect();
      const box = frame.parentElement.getBoundingClientRect();
      return preview.top >= box.top && preview.bottom <= box.bottom && box.bottom <= innerHeight;
    }),
    'the preview fits its frame at the minimum Mac window size',
  );
  await focused('.share-sheet [data-autofocus]');
  assert.equal(await p.locator('.share-sheet iframe').getAttribute('src'), 'play://example-draft/');
  assert.match(await p.locator('.share-sheet header').innerText(), /Nothing from your project/);
  // Tab must reach the sandboxed example, not just cycle between Close and Save.
  const preview = p.frameLocator('.share-sheet iframe');
  await preview.locator('[data-choice="0"]').waitFor({ timeout: 5000 });
  await p.keyboard.press('Shift+Tab');
  await focused('.share-actions .btn');
  await p.keyboard.press('Tab');
  await focused('.share-sheet [data-autofocus]');
  await p.keyboard.press('Tab');
  await preview.locator('[data-choice="0"]:focus').waitFor({ timeout: 5000 });
  await p.keyboard.press('Enter');
  await preview.locator('[data-play]').waitFor({ timeout: 5000 });
  await p.keyboard.press('Tab');
  await preview.locator('#msg:focus').waitFor({ timeout: 5000 });
  await p.keyboard.press('Tab');
  await preview.locator('[data-act="escape"]:focus').waitFor({ timeout: 5000 });
  await p.keyboard.press('Enter');
  await preview.locator('[data-act="open"]:focus').waitFor({ timeout: 5000 });
  await p.keyboard.press('Enter');
  await preview.locator('#msg:focus').waitFor({ timeout: 5000 });
  assert.equal(await preview.locator('#msg').inputValue(), 'See you at 6');
  // Only this sheet's own frame can request dismissal.
  await p.evaluate(() =>
    window.dispatchEvent(
      new MessageEvent('message', { source: window, data: 'bento:example:escape' }),
    ),
  );
  assert.ok(await p.locator('.share-sheet').isVisible());
  await p.keyboard.press('Escape');
  await focused('.share-example');
  await p.setViewportSize(originalSize);
  await share.click();
  await button('Save as file…').click();
  await wait('.share-actions [role=status]:has-text("Saved")');
  const html = fs.readFileSync(saved, 'utf8');
  assert.equal(html, examples.exampleHtml('draft'));
  for (const secret of [marker, 'quince', 'plot-note', 'PlotNote', 'showNotes', repo])
    assert.ok(!html.includes(secret), secret);
  await button('Close').click();
  const stored = await p.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, history.state, location.href]),
  );
  for (const secret of [marker, 'quince', repo]) assert.ok(!stored.includes(secret), secret);

  // A recipient opens the file with no network. It plays and asks for nothing.
  const [viewer] = await Promise.all([
    app.waitForEvent('window'),
    app.evaluate(({ BrowserWindow }, file) => {
      const w = new BrowserWindow({
        show: false,
        width: 390,
        height: 800,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          partition: 'example-viewer',
        },
      });
      w.loadFile(file);
    }, saved),
  ]);
  const outside = [];
  const errors = [];
  viewer.on('request', (r) => {
    if (!r.url().startsWith('file:')) outside.push(r.url());
  });
  viewer.on('pageerror', (e) => errors.push(String(e)));
  viewer.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await viewer.waitForLoadState('domcontentloaded');
  await viewer.locator('[data-choice="0"]').click();
  await viewer.locator('[data-play]').waitFor({ timeout: 5000 });
  assert.match(await viewer.locator('[data-result]').innerText(), /That’s right/);
  await viewer.locator('[data-act=escape]').click();
  await viewer.locator('[data-act=open]').click();
  assert.match(await viewer.locator('[data-out]').innerText(), /Still “See you at 6”/);
  await viewer.locator('[data-keep]').uncheck();
  await viewer.locator('[data-act=escape]').click();
  await viewer.locator('[data-act=open]').click();
  assert.match(await viewer.locator('[data-out]').innerText(), /empty/);
  assert.ok(await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(outside, []);
  assert.deepEqual(errors, []);
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().startsWith('file:')) w.destroy();
  });
  // A changed expectation shows both real values, the new one after a guess.
  write(
    'tests/yield.test.js',
    "import { harvest } from '../src/yield.js';\nassert.equal(harvest(4), 12);\n",
  );
  write('src/yield.js', 'export const harvest = (rows) => rows * 3;\n');
  git('add', '.');
  git('commit', '-qm', 'Plant three rows per bed');
  // Refresh stays on Last commit and reads the new one.
  await button('Refresh changes').click();
  await wait('.local-commit:has-text("Plant three rows per bed")', 30000);
  await wait('.quick-review .review-compare', 30000);
  assert.equal(await here('.review-compare-subject').innerText(), 'harvest(4)');
  const before = here('.review-compare-cell.is-before');
  assert.match(await before.innerText(), /Before\s*8\s*before line 2/);
  assert.match(await here('.review-compare-cell.is-after').innerText(), /Now\s*\?/);
  await accessible(p, 'before and after');
  const beforeKey = await before.getAttribute('data-point');
  await before.click();
  await wait('.pull-row.is-line:focus');
  assert.match(
    await here('.pull-row.is-line').innerText(),
    /^\s*2\s+-\s+assert\.equal\(harvest\(4\), 8\)/,
  );
  await button('Back to review').click();
  await focused(`[data-point="${beforeKey}"]`);
  await button('12').click();
  await wait('.quick-review .is-correct');
  assert.match(await here('.review-compare-cell.is-after').innerText(), /Now\s*12/);
  await button('What was it before?').click();
  await wait('.followup-answer:has-text("expected 8")');

  // A new part of a screen leads over a test that isn't tied to it. Its words
  // are shown with their lines, and nothing claims what was there before.
  write(
    'src/Harvest.jsx',
    [
      'export function Harvest({ onPick }) {',
      '  return (',
      '    <section>',
      '      <h2>Ready to pick</h2>',
      '      <input placeholder="Bed 3" aria-label="Which bed" />',
      '      <button onClick={() => onPick()}>',
      '        Mark as picked',
      '      </button>',
      '    </section>',
      '  );',
      '}',
      '',
    ].join('\n'),
  );
  write(
    'tests/rows.spec.js',
    [
      "test('rows', async ({ page }) => {",
      "  const rows = page.locator('#row-count');",
      "  await rows.fill('Twelve');",
      "  await rows.press('Tab');",
      "  await expect(rows).toHaveValue('Twelve');",
      '});',
      '',
    ].join('\n'),
  );
  git('add', '.');
  git('commit', '-qm', 'Show which beds are ready to pick');
  await button('Refresh changes').click();
  await wait('.local-commit:has-text("ready to pick")', 30000);
  await wait('.quick-review .screen-sketch', 30000);
  assert.equal(await here('.quick-kind').innerText(), 'Visible text');
  assert.equal(
    await here('.quick-head h2').innerText(),
    'New on screen: “Ready to pick” and the “Mark as picked” button',
  );
  assert.deepEqual(await here('.screen-words').allInnerTexts(), [
    'Ready to pick',
    'Bed 3',
    'Mark as picked',
  ]);
  assert.equal(await here('.story-frames').count(), 0);
  await accessible(p, 'new words on screen');
  const word = here('.screen-sketch li.is-button button');
  const wordKey = await word.getAttribute('data-point');
  await word.click();
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-row.is-line').innerText(), /Mark as picked/);
  await button('Back to review').click();
  await focused(`.screen-sketch [data-point="${wordKey}"]`);
  await button('How can I try it?').click();
  assert.deepEqual(await here('.followup-steps li').allInnerTexts(), [
    'Open the part of the app that shows “Ready to pick”.',
    'Type something in the “Which bed” field.',
    'Press “Mark as picked” and see what happens.',
  ]);
  await button('What was it before?').click();
  await wait('.followup-answer:has-text("Harvest.jsx is new in this change")');

  // A test that hands a password to a check. The opening says what changed,
  // shows where the line is and keeps its text out, in light and in dark.
  // The words on screen are read as rendered, not from the review's data.
  write('tests/vault.test.js', `assert.equal(validatePass('${secret}'), true);\n`);
  git('add', '.');
  git('commit', '-qm', 'Check the vault code');
  await button('Refresh changes').click();
  await wait('.local-commit:has-text("Check the vault code")', 30000);
  await wait('.quick-review .quick-line.is-private', 30000);
  assert.equal(await here('.quick-head h2').innerText(), 'Adds a test in vault.test.js.');
  assert.equal(await here('.quick-line.is-private code').innerText(), PRIVATE_LINE);
  assert.equal(await here('.pull-quiz').count(), 0);
  const unseen = async (label) => {
    for (const colorScheme of ['light', 'dark']) {
      await p.emulateMedia({ colorScheme });
      const text = await p.locator('.local-review').innerText();
      assert.ok(!text.includes(secret), `${label} in ${colorScheme}`);
      const html = await p.locator('.local-review').innerHTML();
      assert.ok(!html.includes(secret), `${label} markup in ${colorScheme}`);
    }
    await p.emulateMedia({ colorScheme: null });
  };
  await unseen('the opening');
  await accessible(p, 'a line kept private');
  for (const name of ['Where does this happen?', 'What checks it?', 'How can I try it?']) {
    await button(name).click();
    await wait('.followup-answer');
    await unseen(name);
  }
  await button('What checks it?').click();
  assert.equal(await here('.followup-answer .review-cite code').innerText(), PRIVATE_LINE);
  await accessible(p, 'a citation kept private');
  // Opening the line is the deliberate step that shows it, in the full diff.
  const covered = here('.quick-line.is-private');
  const coveredKey = await covered.getAttribute('data-point');
  await covered.focus();
  await p.keyboard.press('Enter');
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-row.is-line').innerText(), new RegExp(secret));
  await button('Back to review').click();
  await focused(`.quick-line.is-private[data-point="${coveredKey}"]`);
  await unseen('back in the review');

  // A changed expectation in a skipped test is not a question, and the
  // opening says the test is skipped.
  write('tests/fee.test.js', "test.skip('fee', () => {\n  assert.equal(fee(49), 3);\n});\n");
  git('add', '.');
  git('commit', '-qm', 'Add a fee test for later');
  write('tests/fee.test.js', "test.skip('fee', () => {\n  assert.equal(fee(49), 7);\n});\n");
  git('add', '.');
  git('commit', '-qm', 'Expect a higher fee');
  await button('Refresh changes').click();
  await wait('.local-commit:has-text("Expect a higher fee")', 30000);
  await wait('.quick-review .quick-reflect', 30000);
  assert.equal(await here('.quick-head h2').innerText(), 'Changes a skipped test in fee.test.js.');
  assert.equal(await here('.pull-quiz').count(), 0);
  assert.equal(await here('.review-compare').count(), 0);
  await button('What checks it?').click();
  await wait('.followup-answer:has-text("skipped test in fee.test.js")');

  // An edit to a comment that looks like markup claims nothing about a screen.
  write(
    'src/Lock.jsx',
    'export function Lock() {\n  // <button>Delete</button>\n  return null;\n}\n',
  );
  git('add', '.');
  git('commit', '-qm', 'Add the lock');
  write(
    'src/Lock.jsx',
    'export function Lock() {\n  // <button>Save</button>\n  return null;\n}\n',
  );
  git('add', '.');
  git('commit', '-qm', 'Reword a note');
  await button('Refresh changes').click();
  await wait('.local-commit:has-text("Reword a note")', 30000);
  await wait('.quick-review .quick-reflect', 30000);
  assert.equal(await here('.quick-head h2').innerText(), 'Changes only comments in Lock.jsx.');
  assert.equal(await here('.quick-kind').innerText(), 'Changed line');
  assert.equal(await here('.screen-sketch').count(), 0);
  assert.doesNotMatch(await here('.quick-prompt').innerText(), /interface|on screen/i);

  // Markup returned on one line is new words on screen, like the same markup
  // over several lines.
  write(
    'src/Billing.jsx',
    'export function Billing({ onReview }) {\n  return <section><h1>Review charges</h1><button onClick={onReview}>Review plan</button></section>;\n}\n',
  );
  git('add', '.');
  git('commit', '-qm', 'Show the billing summary');
  await button('Refresh changes').click();
  await wait('.local-commit:has-text("Show the billing summary")', 30000);
  await wait('.quick-review .screen-sketch', 30000);
  assert.deepEqual(await here('.screen-words').allInnerTexts(), ['Review charges', 'Review plan']);
  p.off('request', record);
  assert.deepEqual(requests, []);
  await button('Back to previous screen').click();
  await p.click('.side nav button:has-text("Learn")');
  return 'storyboard, steps as written, follow-ups, refresh, new words on screen, an offline example, a private line, a skipped check, a comment and one-line markup';
}
