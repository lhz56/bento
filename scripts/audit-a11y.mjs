// Every main screen, in light and dark, checked with axe-core (WCAG AA, contrast included): Home, a local review with
// its follow-ups and example preview, the path, Explore,
// clever ideas, puzzles, the playgrounds, the map, words, a project's Atlas, the Snake question, a PR, a lesson, settings, ⌘K, the model picker,
// and the sidebar closed. It sets up what it needs itself (a pretend AI writes the lesson), so it costs nothing.
//
//   npx vite build && node scripts/audit-a11y.mjs        the app from this folder
//   node scripts/audit-a11y.mjs --packaged               the app electron-builder made
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { fakePrivatePull } from '../test/fixtures/private-pull.mjs';
import { openSignupFolder } from './app-where-to-change.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const packaged = process.argv.includes('--packaged');
function packagedApp() {
  const rel = process.env.BENTO_RELEASE_DIR || path.join(root, 'release');
  const dirs = fs.existsSync(rel) ? fs.readdirSync(rel) : [];
  if (process.platform === 'darwin') {
    const d = dirs.find(
      (x) => x.startsWith('mac') && fs.existsSync(path.join(rel, x, 'Bento.app')),
    );
    return d && path.join(rel, d, 'Bento.app', 'Contents', 'MacOS', 'Bento');
  }
  if (process.platform === 'win32') {
    const d = dirs.find((x) => x.startsWith('win') && x.endsWith('unpacked'));
    return d && path.join(rel, d, 'Bento.exe');
  }
  const d = dirs.find((x) => x.startsWith('linux') && x.endsWith('unpacked'));
  return d && ['bento', 'Bento'].map((n) => path.join(rel, d, n)).find((f) => fs.existsSync(f));
}
const exe = packaged ? packagedApp() : require('electron');
if (!exe || !fs.existsSync(exe)) {
  console.error('✗ can’t find the app');
  process.exit(1);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bento-a11y-'));
fs.writeFileSync(
  path.join(profile, 'bento-store.json'),
  JSON.stringify({
    'bento.settings': { onboarded: true, model: 'claude:sonnet', lang: 'python', level: 'student' },
  }),
);
const env = {
  ...process.env,
  BENTO_HIDDEN: '1',
  BENTO_USERDATA: profile,
  BENTO_FAKE_AI: path.join(root, 'test/fixtures/fake-claude.mjs'),
  BENTO_PRETEND_MISSING: 'codex,antigravity,gemini,copilot,gh',
  BENTO_NO_GH: '1',
  FAKE_AI_THINK_MS: '300',
  FAKE_AI_STEP_MS: '20',
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.BENTO_DEV;
const app = await electron.launch({
  executablePath: exe,
  args: packaged ? [] : [root],
  env,
  timeout: 90000,
});
const p = await app.firstWindow();
await p.waitForSelector('.side', { timeout: 60000 });
// (these checks look at a project's page with everything; smoke-app opens it simply, as it does for anyone new)
await p.evaluate(() => localStorage.setItem('bento.eli5', 'false'));
await app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows()[0].setContentSize(1440, 900),
);
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

// what the screens need: a lesson of your own (written by the pretend AI, which also fills in a little of the map)
await p.click('.cx textarea');
await p.keyboard.type('How does a hash map find things so fast?');
await p.keyboard.press('Enter');
await p.waitForFunction(
  () => /red coat/.test(document.querySelector('.stage-body')?.innerText || ''),
  null,
  { timeout: 60000 },
);

let bad = 0;
const found = {};
// every screen, light and dark, must also load with nothing blocked by the Content-Security-Policy
const csp = [];
p.on('console', (m) => {
  if (/Content-Security-Policy/.test(m.text())) csp.push(m.text().slice(0, 160));
});
const audit = async (name, theme) => {
  await p.waitForTimeout(700);
  if (!(await p.evaluate(() => !!window.axe))) await p.evaluate(AXE + '\n;0');
  const v = await p.evaluate(async () =>
    (
      await window.axe.run(document, {
        resultTypes: ['violations'],
        rules: { 'color-contrast': { enabled: true } },
      })
    ).violations.map((x) => ({
      id: x.id,
      n: x.nodes.length,
      ex: x.nodes.slice(0, 2).map((n) => n.target.join(' ')),
    })),
  );
  if (v.length) bad++;
  for (const x of v) (found[x.id] ||= []).push(`${theme}:${name} → ${x.ex.join(' · ')}`);
  console.log(
    `${`${theme}: ${name}`.padEnd(26)} ${v.length ? v.map((x) => `✗ ${x.id}×${x.n}`).join(', ') : '✓'}`,
  );
};
const nav = async (group, tab) => {
  await p.click(`.side nav button:has-text("${group}")`);
  if (tab) await p.click(`.gtabs button:has-text("${tab}")`);
};
const pass = async (theme) => {
  await nav('Learn');
  await audit('home', theme);
  await p.getByRole('button', { name: 'Connect your coding agent', exact: true }).click();
  await p.waitForSelector('.agent-setup .cmd');
  await audit('connect an agent', theme);
  await p.keyboard.press('Escape');
  await p.waitForSelector('.agent-setup', { state: 'detached' });
  // The offline sample review: its opening, after a prediction, an answer to a
  // follow-up and the example preview.
  await p.getByRole('button', { name: 'Try an example', exact: true }).click();
  await p.waitForSelector('.quick-review .pull-quiz');
  await audit('local review', theme);
  const action = (name) => p.getByRole('button', { name, exact: true }).click();
  await action('Check my prompt');
  await action('Compare');
  // Opening immediately after Compare must keep focus inside the dialog.
  await p.getByRole('button', { name: 'Draft fix prompt', exact: true }).press('Enter');
  await p.waitForSelector('.fix-sheet textarea:focus');
  await audit('fix prompt', theme);
  for (const [key, control] of [
    ['Shift+Tab', '.ib'],
    ['Shift+Tab', '.btn:last-child'],
    ['Tab', '.ib'],
    ['Tab', 'textarea'],
  ]) {
    await p.keyboard.press(key);
    await p.waitForSelector('.fix-sheet ' + control + ':focus', { timeout: 3000 });
  }
  await p.keyboard.press('Escape');
  await p.waitForSelector('.check-next button:focus');
  await p.waitForSelector('.review-need.is-disagree');
  await audit('request comparison', theme);
  await action('Try sample fix');
  await p.waitForSelector('.need-state:has-text("Test now agrees")');
  await audit('rechecked requests', theme);
  await action('Reset sample');
  await p.waitForSelector('.review-need.is-disagree');
  await action('60-second review');
  await p.locator('.quick-review .pull-quiz button:text-is("5")').click();
  await p.waitForSelector('.quick-review .followup-asks');
  await p.getByRole('button', { name: 'What was it before?', exact: true }).click();
  await p.waitForSelector('.followup-answer');
  await audit('review follow-up', theme);
  await p.getByRole('button', { name: 'Share an example', exact: true }).click();
  await p.waitForSelector('.share-sheet iframe');
  await audit('share an example', theme);
  await p.keyboard.press('Escape');
  await p.waitForSelector('.share-sheet', { state: 'detached' });
  await p.getByRole('button', { name: 'Back to previous screen', exact: true }).click();
  await nav('Path');
  await audit('path', theme);
  await nav('Explore', 'Code');
  await p.waitForTimeout(1200);
  await audit('explore', theme);
  await nav('Explore', 'Clever ideas');
  await audit('clever ideas', theme);
  await nav('Practice', 'Puzzles');
  await audit('puzzles', theme);
  await p.click('.pz-chip:has(.pz-name:text-is("Two Sum"))');
  await p.waitForSelector('.pz-card');
  await audit('a puzzle', theme);
  await nav('Practice', 'Playgrounds');
  await p.waitForTimeout(1200);
  await audit('sql', theme);
  await p.click('.shelf:has-text("Terminal & Git")');
  await audit('git', theme);
  await p.click('.shelf:has-text("Design for a billion")');
  await audit('design', theme);
  await nav('You', 'Your map');
  await audit('map', theme);
  await p.locator('.tm-cell').first().click();
  await audit('map, a skill open', theme);
  await p.click('.tm-x');
  await nav('You', 'Your words');
  await audit('words', theme);
  await nav('Explore', 'Code');
  await p.click('.feat-i:has-text("taxonomy")');
  await p.waitForSelector('.ab-nav', { timeout: 30000 });
  await audit('a project (Atlas)', theme);
  // the same project as its ELI5 story: at the start, at a stop, and with a layer out; then back to everything
  await p.click('.e5-mode button:has-text("ELI5")');
  await p.waitForSelector('.e5-go');
  await p.waitForTimeout(1500);
  await audit('ELI5', theme);
  await p.click('.e5-go');
  await p.waitForSelector('.e5-layer.is-lit');
  await audit('ELI5, a stop', theme);
  for (let i = 0; i < 6; i++) await p.click('.e5-next');
  await p.locator('button.e5-name').nth(1).click();
  await p.waitForTimeout(600);
  await audit('ELI5, a layer out', theme);
  await p.click('.e5-mode button:has-text("Full details")');
  await p.waitForSelector('.ab-nav');
  // the built-in Snake map's question: asked, answered, and the made-up order
  await nav('Explore', 'Code');
  await p.click('.feat-i:has-text("multiplayerSnake")');
  await p.waitForSelector('.snake-q .sq-options', { timeout: 30000 });
  await audit('Snake question', theme);
  await p.click('.snake-q .sq-options button:has-text("Draw")');
  await p.waitForSelector('.snake-q[data-phase="done"]');
  await audit('Snake answer', theme);
  await p.click('.snake-q .sq-swap');
  await p.waitForSelector('.snake-q.sq-whatif[data-phase="done"]');
  await audit('Snake what-if', theme);
  // “Where would I change…?” on a folder of your own: a path, then one of its steps
  {
    const dir = await openSignupFolder(app, p);
    await p.click('.wc-head');
    await p.click('.wc-chip:has-text("Create account")');
    await p.waitForSelector('.wc-node');
    await audit('where to change', theme);
    await p.click('.wc-node.wc-r-handler button');
    await p.waitForSelector('.drawer .dr-trace');
    await audit('where to change, a step', theme);
    await p.keyboard.press('Escape');
    const box = p.locator('.wc-ask input');
    await box.fill('the save button');
    await box.press('Enter');
    await p.waitForSelector('.wc-choice');
    await audit('where to change, choices', theme);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (theme === 'light') await app.evaluate(fakePrivatePull);
  await app.evaluate(({ BrowserWindow }) => {
    const url = 'bento://open?u=' + encodeURIComponent('https://github.com/bento-test/shop/pull/4');
    BrowserWindow.getAllWindows()[0].webContents.send('deeplink', url);
  });
  await p.waitForSelector('.pull-impact small', { timeout: 10000 });
  await audit('pull request', theme);
  await p.click('.pull-learn-toggle');
  await p.waitForSelector('.pull-quiz');
  await audit('PR lesson', theme);
  await p.click('.pull-quiz button:text-is("30")');
  await p.click('.after-options button:first-child');
  await p.waitForSelector('.after-input input:focus');
  await audit('PR next steps', theme);
  await p.keyboard.press('Escape');
  await p.click('.pull-actions .follow-project');
  await p.click('.updates-back');
  await p.waitForSelector('.updates-item', { timeout: 10000 });
  await audit('followed changes', theme);
  await p.click('.updates-manage');
  await audit('follow projects', theme);
  await p.click('.updates-followed button');
  await p.click('.side .recent .rl-main:has-text("hash map")');
  await p.waitForSelector('.story-head h1:not(.sr-only)');
  await audit('a lesson', theme);
  await p.keyboard.press(`${MOD}+,`);
  await p.waitForSelector('.settings');
  await audit('settings', theme);
  await p.keyboard.press('Escape');
  await p.keyboard.press(`${MOD}+k`);
  await audit('⌘K', theme);
  await p.keyboard.press('Escape');
  await p.click('.model-pick');
  await audit('model picker', theme);
  await p.keyboard.press('Escape');
  await p.keyboard.press(`${MOD}+\\`);
  await audit('sidebar closed', theme);
  await p.keyboard.press(`${MOD}+\\`);
};
await pass('light');
await p.emulateMedia({ colorScheme: 'dark' });
await p.waitForTimeout(500);
await pass('dark');

await app.close();
fs.rmSync(profile, { recursive: true, force: true });
if (bad) {
  console.log('\nWhat to fix:');
  for (const [id, where] of Object.entries(found))
    console.log(`  ${id}: ${where.slice(0, 4).join(' | ')}`);
}
csp.push(
  ...(await p
    .evaluate(() =>
      performance
        .getEntriesByType('mark')
        .filter((m) => m.name.startsWith('bento:csp'))
        .map((m) => m.name),
    )
    .catch(() => [])),
);
if (csp.length) {
  bad++;
  console.log(
    `✗ blocked by the Content-Security-Policy: ${[...new Set(csp)].slice(0, 4).join(' | ')}`,
  );
} else console.log('✓ nothing on any screen was blocked by the Content-Security-Policy');
console.log(
  bad
    ? `\n${bad} screen${bad > 1 ? 's' : ''} need work.`
    : '\nEvery screen passes, light and dark.',
);
process.exit(bad ? 1 : 0);
