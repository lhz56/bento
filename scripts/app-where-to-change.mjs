// “Where would I change…?” in the Mac app, on a folder of your own: a path to exact lines, a
// line edited on disk after the search (never lit as evidence), a deleted file (said plainly),
// a question from the ask box, and focus back on the step after the code. Then a built-in
// example whose code is still downloading: it waits, and says so if the download fails.
// The folder is a throwaway copy made here; the open-folder dialog and the download are faked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signupFiles } from './web-where-to-change.mjs';

/** A throwaway copy of the sign-up project, opened as your own folder. Returns its path. */
export async function openSignupFolder(app, p) {
  // (on Windows the temp folder is inside AppData, which Bento never opens as a project: there it goes in home)
  const base = process.platform === 'win32' ? os.homedir() : os.tmpdir();
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(base, 'bento-where-')));
  for (const [file, text] of Object.entries(signupFiles())) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
  }, dir);
  await p.click('.side nav button:has-text("Explore")');
  await p.click('.gtabs button:has-text("Code")');
  // (Windows says "PC" where the Mac app says "Mac": src/winwords.js)
  await p.click('button:text-matches("Open a folder on this (Mac|PC)")');
  await p.waitForSelector('.ab-nav', { timeout: 30000 });
  await p.locator('.where-change').waitFor({ timeout: 10000 });
  return dir;
}

export async function checkWhereToChangeApp({ app, p, step }) {
  let dir = '';
  const must = (ok, why) => {
    if (!ok) throw new Error(why);
  };
  const panel = p.locator('.where-change');
  const lit = (want) =>
    p.waitForFunction(
      (text) => document.querySelector('.drawer .cm-hl-step')?.textContent.trim() === text,
      want,
      { timeout: 15000 },
    );
  const find = async (text) => {
    const box = panel.locator('.wc-ask input');
    await box.fill(text);
    await box.press('Enter');
  };
  try {
    await step('your own folder: where to change a button, at its exact lines', async () => {
      dir = await openSignupFolder(app, p);
      await panel.locator('.wc-head').click();
      await panel.locator('.wc-chip', { hasText: 'Create account' }).click();
      await panel.locator('.wc-summary', { hasText: 'Create account' }).waitFor({ timeout: 15000 });
      const titles = await panel.locator('.wc-node .wc-text b').allInnerTexts();
      must(titles.length === 8, titles.join(' | '));
      await panel.locator('.wc-node.wc-r-handler button').click();
      await lit('async function onSubmit(values) {');
      await p.keyboard.press('Escape');
      await p.locator('.drawer').waitFor({ state: 'hidden' });
      await p.waitForFunction(() =>
        document.activeElement?.closest('.wc-node')?.classList.contains('wc-r-handler'),
      );
      return titles[2];
    });

    await step('a line edited after the search is never lit as the answer', async () => {
      const file = path.join(dir, 'src/components/SignupForm.jsx');
      fs.writeFileSync(file, '// a new first line\n' + fs.readFileSync(file, 'utf8'));
      await panel.locator('.wc-node.wc-r-handler button').click();
      await p
        .locator('.drawer .pq-stale', { hasText: 'changed since Bento found them' })
        .waitFor({ timeout: 15000 });
      must(!(await p.locator('.drawer .cm-hl-step').count()), 'a moved line was lit');
      await p.keyboard.press('Escape');
      // searching again finds the line where it is now
      await find('“Create account”');
      await panel.locator('.wc-tile.wc-does', { hasText: 'line 9' }).waitFor({ timeout: 15000 });
      await panel.locator('.wc-node.wc-r-handler button').click();
      await lit('async function onSubmit(values) {');
      must(!(await p.locator('.drawer .pq-stale').count()), 'the new line was called stale');
      await p.keyboard.press('Escape');
    });

    await step(
      'a file deleted from the folder is said plainly, and the rest still shows',
      async () => {
        fs.rmSync(path.join(dir, 'server/users.js'));
        await find('“Create account”');
        await panel
          .locator('.wc-note', { hasText: 'couldn’t be read' })
          .waitFor({ timeout: 15000 });
        const rail = await panel.locator('.wc-rail').innerText();
        must(/onSubmit decides what happens/.test(rail), rail);
        must(!/users\.js/.test(rail), 'a deleted file is still a step');
      },
    );

    await step('a where-to-change question in the ask box never starts a chat', async () => {
      const ask = p.locator('#atlas-ask');
      await ask.fill('Where do I change the Log out button?');
      await ask.press('Enter');
      await panel.locator('.wc-summary', { hasText: 'Log out' }).waitFor({ timeout: 15000 });
      must(!(await p.locator('.aq-dock, .aq-pill').count()), 'a conversation was started');
      const kept = await p.evaluate(() => Object.values(localStorage).join('\n'));
      must(!kept.includes('Log out button'), 'the question was kept');
    });

    await step('a built-in example waits for its code, then says if it can’t come', async () => {
      // the download is held here, then fails: nothing goes to GitHub
      await app.evaluate(({ ipcMain }) => {
        globalThis.__whereGate = new Promise((resolve) => (globalThis.__whereOpen = resolve));
        ipcMain.removeHandler('atlas:fetch');
        ipcMain.handle('atlas:fetch', async () => {
          await globalThis.__whereGate;
          throw new Error('Offline for this check');
        });
      });
      await p.click('.side nav button:has-text("Explore")');
      await p.click('.gtabs button:has-text("Code")');
      await p.click('.feat-i:has-text("multiplayerSnake")');
      await p.waitForSelector('.ab-nav', { timeout: 30000 });
      await panel.locator('.wc-head').click();
      await find('Where do I change the Join Game button?');
      await panel.locator('.wc-note', { hasText: 'Waiting for the code to download' }).waitFor();
      must(!(await panel.locator('.wc-summary').count()), 'an answer before the code');
      await app.evaluate(() => globalThis.__whereOpen());
      await panel
        .locator('.wc-note', { hasText: 'The code couldn’t be downloaded' })
        .waitFor({ timeout: 15000 });
      must(!(await panel.locator('.wc-summary').count()), 'an answer with no code');
      // the Snake question is still there
      must((await p.locator('.snake-q').count()) === 1, 'the Snake question went away');
    });
  } finally {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
}
