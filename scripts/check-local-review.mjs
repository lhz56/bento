// Run inside smoke-guards' hidden test app. Only the native folder dialog is
// stubbed. The changes, indexes, IPC, worker, navigation and answers are real.
import { checkReviewTools } from './check-review-tools.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function checkLocalReview(app, p, tmp, inspect = async () => {}) {
  const repo = path.join(tmp, 'study-notes-workshop-with-a-long-project-name');
  fs.mkdirSync(repo);
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
  );
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Bento Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'core.autocrlf=false',
        ...args,
      ],
      {
        cwd: repo,
        stdio: 'pipe',
        env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull },
      },
    );
  const write = (p, s) => {
    fs.mkdirSync(path.dirname(path.join(repo, p)), { recursive: true });
    fs.writeFileSync(path.join(repo, p), s);
  };
  const save = 'src/saveAnswer.js';
  const store = (key) =>
    `const PREFIX = 'solved.';\n\nexport function saveAnswer(id) {\n  localStorage.setItem(${key}, '1');\n}\n`;
  const price = (rule) =>
    `export function shipping(total) {\n  if (total ${rule}) return 0;\n  return 5;\n}\n`;
  git('init', '-q', '-b', 'main');
  write(save, store('PREFIX'));
  write('src/shipping.js', price('> 50'));
  write('README.md', '# Study notes\n');
  git('add', '.');
  git('commit', '-qm', 'Starting point');
  write('src/shipping.js', price('>= 50'));
  git('add', 'src/shipping.js');
  write('src/shipping.js', price('>= 60'));
  write(save, store('PREFIX + id'));
  write(
    'src/ui/Links.jsx',
    'export function Results({ callers }) {\n  return callers.length > 0 && <Links items={callers} />;\n}\n',
  );
  write('test/shipping.test.js', 'assert.equal(shipping(60), 0);\n');
  write('README.md', '# Study notes\n\nSave each answer separately.\n');
  write('.env', 'MY_SECRET=PRIVATE_VALUE\n');
  const index = fs.readFileSync(path.join(repo, '.git', 'index'));
  const picker = (dir) =>
    app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({
        canceled: !folder,
        filePaths: folder ? [folder] : [],
      });
    }, dir);
  const button = (name) => p.getByRole('button', { name, exact: true });
  // A refresh keeps the last review in place, inert, until the new read lands.
  const wait = async (selector) => {
    await p.locator('.review-body[aria-busy]').waitFor({ state: 'detached', timeout: 10000 });
    await p.locator(selector).first().waitFor({ timeout: 10000 });
  };
  const here = (part) => p.locator('.local-review ' + part);
  const tap = async (s) => here(s).first().click({ timeout: 5000 });
  const open = () => p.locator('.changes-shortcut').click({ timeout: 5000 });
  await assert.rejects(
    p.evaluate((folder) => window.bento.pickChanges(folder), repo),
    /didn’t look right/,
  );
  await assert.rejects(
    p.evaluate(() => window.bento.localChanges('not-an-id')),
    /no longer available/,
  );
  await assert.rejects(
    p.evaluate(() => window.bento.lastCommit('not-an-id', 'HEAD~2')),
    /didn’t look right/,
  );
  await assert.rejects(
    p.evaluate(() => window.bento.lastCommit('not-an-id')),
    /no longer available/,
  );
  await picker(null);
  await wait('.changes-shortcut');
  await inspect('learn');
  await open();
  await wait('.cx');
  await picker(repo);
  await open();
  await wait('.local-review .pull-quiz');
  assert.match(await here('.pull-quiz > b').innerText(), /two tabs/i);
  assert.match(await here('.quick-source').innerText(), /saveAnswer/);
  assert.equal(await here('.pull-layout').count(), 0);
  // With reduced motion, inherited text must switch along with the paper.
  // A tiny nonzero transition still delays each descendant by one frame.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(
    await here('.pull-id span code').evaluate((el) => getComputedStyle(el).transitionDuration),
    '0s',
  );
  await p.emulateMedia({ reducedMotion: null });
  assert.match(await here('.quick-line.is-add').innerText(), /PREFIX \+ id/);
  assert.doesNotMatch(
    await p.locator('.local-review').innerText(),
    /\.env|PRIVATE_VALUE|GitHub|Connect an AI/,
  );
  assert.equal(await here('.pull-share, .pull-lesson .btn').count(), 0);
  await inspect('quick');
  assert.equal(await here('.change-sim').count(), 0);
  await button('Only the last one').click();
  assert.match(await here('.pull-quiz [role=status]').innerText(), /Try again.*setItem/);
  await button('Both entries').click();
  assert.ok(await button('Only the last one').isDisabled());
  assert.match(await here('.pull-quiz [role=status]').innerText(), /different key/);
  assert.match(await here('.change-sim output').innerText(), /Two saved entries/);
  await tap('.change-sim-options button:last-child');
  assert.match(await here('.change-sim output').innerText(), /second write replaces/);
  await inspect('quick-answered');
  await button('See in context').click();
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-filehead').innerText(), /saveAnswer/);
  assert.match(await here('.local-score').innerText(), /1 of 4 questions/);
  await inspect('review');
  await button('60-second review').click();
  await wait('.quick-review .is-correct');
  await button('Full walkthrough').click();
  await wait('.pull-detail .is-correct');
  await inspect('answered');
  await button('Last commit').click();
  await wait('.local-commit:has-text("Starting point")');
  assert.match(await here('.local-commit').innerText(), /First commit/);
  assert.doesNotMatch(
    await here('.pull-layout').innerText(),
    /PREFIX \+ id|total >=|PRIVATE_VALUE/,
  );
  await tap('.local-tabs button:has-text("All edits")');
  await wait('.pull-quiz:has-text("two tabs") .is-correct');
  await tap('.pull-source');
  await wait('.pull-row.is-line:focus');
  await tap('.pull-next');
  await wait('.pull-filehead:has-text("shipping.js")');
  await tap('.pull-pager button[aria-label="Previous change"]');
  await wait('.pull-quiz .is-correct');
  await tap('.local-tabs button:has-text("Staged")');
  await wait('.pull-quiz:has-text("exactly 50")');
  await tap('.pull-modes button:text-is("Before")');
  assert.match(await here('.pull-code').innerText(), /total > 50/);
  await tap('.pull-modes button:text-is("After")');
  assert.match(await here('.pull-code').innerText(), /total >= 50/);
  await tap('.pull-next');
  await wait('.pull-end');
  await tap('.pull-end button');
  await wait('.pull-quiz');
  await tap('.local-tabs button:has-text("Unstaged")');
  await tap('.pull-paths button:has-text("shipping.js")');
  await wait('.pull-quiz:has-text("exactly 55")');
  await here('.pull-quiz button:text-is("5")').click();
  assert.match(
    await here('.pull-quiz [role=status]').innerText(),
    /55 >= 50 was true.*55 >= 60 is false/,
  );
  assert.match(await here('.pull-code').innerText(), /total >= 50/);
  assert.deepEqual(fs.readFileSync(path.join(repo, '.git', 'index')), index);
  write('src/shipping.js', price('>= 70'));
  await button('Refresh changes').click();
  await wait('.pull-code:has-text("total >= 70")');
  assert.equal(await here('.pull-quiz .is-correct').count(), 0);
  assert.doesNotMatch(await here('.pull-code').innerText(), /total >= 60/);
  const storage = await p.evaluate(() => JSON.stringify([localStorage, history.state]));
  assert.ok(!storage.includes(repo));
  assert.doesNotMatch(storage, /saveAnswer|PRIVATE_VALUE|total >= 70|PREFIX \+ id|study-notes/);
  await inspect('refresh');
  await tap('.local-tabs button:has-text("All edits")');
  await wait('.pull-quiz:has-text("two tabs") .is-correct');
  assert.match(await here('.local-score').innerText(), /1 of 4 questions/);
  git('add', 'src', 'test', 'README.md');
  git('commit', '-qm', 'All done');
  await button('Refresh changes').click();
  await wait('.local-empty:has-text("No edits to review")');
  await inspect('clean');
  const hash = git('rev-parse', 'HEAD').toString().trim().slice(0, 8);
  assert.match(await here('.local-commit').innerText(), new RegExp(hash));
  await button('Review last commit').click();
  await wait('.pull-quiz:has-text("two tabs") .is-correct');
  await inspect('commit');
  assert.match(await here('.local-commit').innerText(), /All done/);
  assert.equal(await here('.local-privacy details').count(), 0);
  await tap('.pull-paths button:has-text("shipping.js")');
  await wait('.pull-code:has-text("total >= 70")');
  write('src/shipping.js', price('>= 80'));
  await button('Refresh changes').click();
  await wait('.pull-code:has-text("total >= 70")');
  assert.doesNotMatch(await here('.pull-code').innerText(), /total >= 80/);
  await button('Current edits').click();
  await wait('.pull-code:has-text("total >= 80")');
  await button('60-second review').click();
  await wait('.quick-review .pull-quiz:has-text("exactly 75")');
  assert.equal(await here('.quick-trial').count(), 0);
  await here('.pull-quiz button:text-is("5")').click();
  await wait('.quick-trial');
  const trial = here('.quick-trial input');
  assert.equal(await trial.inputValue(), '75');
  assert.match(
    await here('.quick-trial output').innerText(),
    /Last commit\s*Returns 0\s*Current edits\s*Returns 5/,
  );
  await inspect('quick-trial');
  await trial.press('End');
  assert.match(
    await here('.quick-trial output').innerText(),
    /Returns 0\s*Current edits\s*Returns 0/,
  );
  await button('Full walkthrough').click();
  await wait('.pull-detail .is-correct');
  await button('Last commit').click();
  await wait('.local-commit:has-text("All done")');
  assert.doesNotMatch(await here('.pull-code').innerText(), /total >= 80/);
  await inspect('commit-and-edits');
  write('src/shipping.js', price('>= 70'));
  await tap('.local-tabs button:has-text("All edits")');
  await button('Refresh changes').click();
  await wait('.local-empty:has-text("No edits to review")');
  git('commit', '--allow-empty', '-qm', 'Empty marker');
  await button('Review last commit').click();
  await wait('.local-empty [role=alert]');
  assert.match(await here('[role=alert]').innerText(), /project changed/);
  await button('Refresh changes').click();
  await wait('.local-empty:has-text("No files to review in this commit")');
  assert.match(await here('.local-commit').innerText(), /Empty marker/);
  await inspect('empty-commit');
  const saved = await p.evaluate(() => JSON.stringify([localStorage, history.state]));
  assert.ok(!saved.includes(repo));
  assert.doesNotMatch(saved, /All done|Empty marker|total >= 80|PRIVATE_VALUE/);
  await picker(path.join(repo, 'src'));
  await button('Change folder').click();
  await wait('.local-empty [role=alert]');
  assert.match(await here('[role=alert]').innerText(), /top folder/);
  await inspect('invalid');
  await picker(repo);
  await button('Choose another folder').click();
  await wait('.local-empty:has-text("No edits to review")');
  await p.evaluate(() => history.back());
  await wait('.local-empty [role=alert]');
  await p.click('.side nav button:has-text("Explore")');
  await wait('.explore .changes-shortcut');
  await inspect('explore');
  await open();
  await wait('.local-empty');
  await button('Back to previous screen').click();
  await wait('.explore .changes-shortcut');
  await p.click('.side nav button:has-text("Learn")');
  await p.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await wait('.pal input');
  await p.locator('.pal input').fill('Explain my changes');
  await wait('.pl-i.on:has-text("Explain my changes")');
  assert.equal(await p.locator('.pl-i:has-text("Explain my changes")').count(), 1);
  await p.keyboard.press('Enter');
  await wait('.local-empty');
  await p.click('.side nav button:has-text("Learn")');
  await p.locator('.cx textarea').fill('Explain my changes');
  await p.keyboard.press('Enter');
  await wait('.local-empty');
  await p.click('.side nav button:has-text("Learn")');
  await p.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await wait('.pal input');
  await p.locator('.pal input').fill('Review last commit');
  await wait('.pl-i.on:has-text("Review last commit")');
  await p.locator('.pal input').fill('Explain my last commit in Bento');
  await wait('.pl-i.on:has-text("Review last commit")');
  assert.doesNotMatch(await p.locator('.pal').innerText(), /new lesson/i);
  await p.keyboard.press('Enter');
  await wait('.local-commit:has-text("Empty marker")');
  await p.click('.side nav button:has-text("Learn")');
  await p.locator('.cx textarea').fill('Review my last commit');
  await p.keyboard.press('Enter');
  await wait('.local-commit:has-text("Empty marker")');
  await p.click('.side nav button:has-text("Learn")');
  await p.locator('.cx textarea').fill('Review my changes in Bento.');
  await p.keyboard.press('Enter');
  await wait('.local-empty:has-text("No edits to review")');
  await button('Review last commit').click();
  await wait('.local-commit:has-text("Empty marker")');
  write('notes.md', '# Ship the new rate on Monday.\n');
  await button('Current edits').click();
  await wait('.quick-reflect');
  assert.equal(await here('.pull-quiz').count(), 0);
  await here('.quick-reflect summary').press('Enter');
  await wait('.quick-reflect details[open] p');
  await inspect('quick-reflect');
  fs.unlinkSync(path.join(repo, 'notes.md'));
  // The two cited page labels can be many lines apart. Both links should
  // work even when the first one is outside the initial window of the diff.
  write(
    'index.html',
    `<html>\n<head>\n<title>City guide · Food &amp; parks</title>\n</head>\n<body>\n${'<hr>\n'.repeat(96)}<h1>City guide</h1>\n</body>\n</html>`,
  );
  await button('Refresh changes').click();
  await wait('.quick-review .pull-quiz:has-text("browser tab")');
  assert.equal(await here('.quick-line').count(), 2);
  await button('City guide · Food & parks').click();
  await wait('.quick-review .is-correct');
  await inspect('quick-title');
  await here('.change-page input').fill('Tea <strong>time</strong>');
  assert.equal(await here('.change-page output b').innerText(), 'Tea <strong>time</strong>');
  assert.equal(await here('.change-page output strong').count(), 0);
  assert.match(await here('.change-page output span').innerText(), /City guide · Food & parks/);
  await button('See in context').click();
  await wait('.pull-row.is-line:focus');
  assert.match(await here('.pull-row.is-line').innerText(), /<h1>City guide/);
  await button('Line 3').click();
  await wait('.pull-row.is-proof:focus');
  assert.match(await here('.pull-row.is-proof').innerText(), /<title>City guide/);
  await button('Line 102').click();
  await wait('.pull-row.is-line:focus');
  await button('60-second review').click();
  await wait('.quick-review .is-correct');
  fs.unlinkSync(path.join(repo, 'index.html'));
  const handlers = [
    'let leaving = false;',
    "addEventListener('pagehide', () => (leaving = true));",
    "addEventListener('pageshow', () => (leaving = false));",
    "addEventListener('vite:preloadError', (e) => {",
    '  if (leaving) return;',
    '  e.preventDefault();',
    '  location.reload();',
    '});',
  ].join('\n');
  write('src/fresh.js', handlers);
  await button('Refresh changes').click();
  await wait('.quick-review .pull-quiz');
  assert.match(await here('.quick-source').innerText(), /pagehide[\s\S]*if \(leaving\)/);
  await button('Full walkthrough').click();
  await wait('.local-cases');
  assert.match(await here('.pull-row.is-proof').innerText(), /pagehide/);
  assert.match(await here('.local-score').innerText(), /0 of 3/);
  await inspect('events');
  await button('Yes').click();
  await wait('.pull-quiz:has-text("Try again")');
  await button('No').click();
  await wait('.pull-quiz:has-text("pagehide") .is-correct');
  await button('Next question').click();
  await wait('.local-cases [aria-pressed=true]:has-text("Staying")');
  assert.equal(await here('.pull-quiz .is-correct').count(), 0);
  await button('Yes').click();
  await button('Back again').click();
  await button('Yes').click();
  await wait('.pull-quiz:has-text("pageshow") .is-correct');
  assert.match(await here('.local-score').innerText(), /3 of 3/);
  await button('Line 3').click();
  await wait('.pull-row.is-proof:focus');
  assert.match(await here('.pull-row.is-proof').innerText(), /pageshow/);
  await button('Line 5').click();
  await wait('.pull-row.is-line:focus');
  await inspect('events-solved');
  write('src/fresh.js', '\n' + handlers);
  await button('Refresh changes').click();
  await wait('.local-proof button:has-text("Line 6")');
  assert.match(await here('.local-score').innerText(), /3 of 3/);
  assert.match(await here('.pull-quiz .is-correct').innerText(), /pageshow/);
  git('add', 'src/fresh.js');
  git('commit', '-qm', 'Track whether the page is leaving');
  await button('Refresh changes').click();
  await wait('.local-empty:has-text("No edits to review")');
  await button('Review last commit').click();
  await wait('.local-score:has-text("3 of 3")');
  await button('Finish').click();
  await wait('.pull-end:has-text("since the last commit")');
  await inspect('commit-finished');
  write('src/fresh.js', handlers.replaceAll('leaving', 'away'));
  await button('Review current edits').click();
  await wait('.pull-row.is-line:has-text("away")');
  assert.match(await here('.local-score').innerText(), /0 of 3/);
  assert.equal(await here('.local-commit').count(), 0);
  write('src/fresh.js', '\n' + handlers);
  await p.click('.side nav button:has-text("Learn")');
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.send('menu', 'openFolder'),
  );
  const shortcut = p.locator('.ab-act button[aria-label="Explain my changes"]');
  await shortcut.waitFor({ state: 'attached', timeout: 10000 });
  const skip = button('Skip');
  if (await skip.isVisible()) await skip.click();
  const input = p.locator('#atlas-ask');
  const focusAsk = () => p.keyboard.press(process.platform === 'darwin' ? 'Meta+l' : 'Control+l');
  await wait('#atlas-ask');
  assert.equal(await input.getAttribute('placeholder'), 'Ask about this project');
  await focusAsk();
  await wait('#atlas-ask:focus');
  assert.equal(await p.locator('.aq-heading b').innerText(), path.basename(repo));
  await p.locator('.aq-starters button').first().click();
  assert.equal(await input.inputValue(), 'What runs first?');
  assert.equal(await p.locator('.aq-dock').count(), 0);
  await input.press('Shift+Enter');
  assert.equal(await input.inputValue(), 'What runs first?\n');
  await input.press('Escape');
  await wait('.aq-shortcut');
  await focusAsk();
  assert.equal(await input.inputValue(), 'What runs first?\n');
  await input.fill('Where is saveAnswer?');
  await p.locator('.aq-send').click();
  await wait('.aq-hit:has-text("saveAnswer.js")');
  await p
    .getByRole('button', { name: /saveAnswer\.js.*line 3.*function saveAnswer/ })
    .waitFor({ timeout: 5000 });
  assert.equal(await p.locator('.ab-act .warnchip, .ab-act .ab-live').count(), 0);
  if (!(await shortcut.isVisible())) await p.locator('.ab-more').click();
  await inspect('atlas');
  await p.locator('.aq-hit:has-text("saveAnswer.js")').first().click();
  await wait('.drawer .dr-x:focus');
  await wait('.drawer .cm-content');
  await wait('.drawer.cited .dr-path button:has-text("Line 3")');
  assert.equal(await p.locator('.drawer .dr-related').count(), 0);
  await p.locator('.drawer .dr-path button').click();
  await button('Explain it line by line').click();
  await wait('.drawer .dr-walk-note:has-text("saveAnswer")');
  await wait('.drawer .dr-actions button:focus');
  await p.keyboard.press('Escape');
  await wait('.aq-hit:focus');
  assert.equal(await p.locator('.drawer').count(), 0);
  // An external edit can remove a cited file between asking and opening it.
  // It should never look as if an error message were source code.
  const contents = fs.readFileSync(path.join(repo, save));
  fs.unlinkSync(path.join(repo, save));
  await p.keyboard.press('Enter');
  await wait('.drawer .dr-read-error [role=alert]');
  assert.equal(await p.locator('.drawer .cm-content').count(), 0);
  write(save, contents);
  await p.locator('.drawer .dr-read-error button').click();
  await wait('.drawer .cm-content');
  await wait('.drawer .dr-x:focus');
  await focusAsk();
  await wait('.drawer .dr-ask input:focus');
  await p.locator('.drawer .dr-ask input').fill('Where is shipping?');
  await p.locator('.drawer .dr-ask .ask-go').click();
  await wait('.aq-turn:last-child .aq-hit:has-text("shipping.js")');
  await wait('#atlas-ask:focus');
  assert.equal(await p.locator('.aq-turn').count(), 2);
  await input.fill('A follow-up in progress');
  await input.press('Escape');
  await wait('.aq-pill:focus');
  await focusAsk();
  await wait('#atlas-ask:focus');
  assert.equal(await input.inputValue(), 'A follow-up in progress');
  await input.fill('');
  await p.locator('.aq-forget').click();
  await wait('.aq-confirm button:focus');
  await p.keyboard.press('Escape');
  await wait('.aq-forget:focus');
  await wait('.aq-hit:has-text("shipping.js")');
  await p.locator('.aq-forget').click();
  await p.locator('.aq-delete').click();
  await wait('.aq-shortcut');
  assert.equal(await p.locator('.aq-turn').count(), 0);
  // The Atlas already owns its folder. This action must never pop a new chooser.
  await picker(null);
  await shortcut.click({ timeout: 5000 });
  await wait('.local-empty:has-text("No edits to review")');
  await button('Back to previous screen').click();
  await shortcut.waitFor({ state: 'attached', timeout: 10000 });
  await p.click('.side nav button:has-text("Learn")');
  await checkReviewTools({ p, repo, write, git, picker, inspect });
}
