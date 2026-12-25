// Run inside smoke-guards' hidden test app on a disposable Git repo. Only the
// folder dialog is stubbed, and the main process's read of the folder is
// slowed or failed on purpose. Records every animation the review starts, so
// motion is checked as it runs, with normal and reduced motion, in both themes.
// Never touches an AI, the clipboard or a real project.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// (git reads no settings from the computer it runs on; an empty file, since Windows' git can't read \\.\nul)
const EMPTY_GITCONFIG = path.join(os.tmpdir(), 'bento-test-empty.gitconfig');
fs.writeFileSync(EMPTY_GITCONFIG, '');

// Every animate() call and CSS animation the page starts, with what it moves.
function record() {
  const log = (window.motionLog = []);
  const animate = Element.prototype.animate;
  const name = (el) =>
    [el.tagName.toLowerCase(), ...String(el.className?.baseVal ?? el.className ?? '').split(/\s+/)]
      .filter(Boolean)
      .join('.');
  Element.prototype.animate = function (frames, options) {
    log.push({
      kind: 'js',
      el: name(this),
      props: [...new Set(frames.flatMap((f) => Object.keys(f)))].sort(),
      duration: options?.duration,
      delay: options?.delay || 0,
    });
    return animate.call(this, frames, options);
  };
  const css = (e) => log.push({ kind: 'css', el: name(e.target), name: e.animationName });
  // (the sheet's slide is read as it's set off. Its transitionrun event waits for a frame, and on a stalled machine a
  // closing sheet can be gone before one comes)
  let veil = null;
  let was = null;
  const sheet = new MutationObserver(() => {
    const now = document.querySelector('.fix-veil');
    const closing = !!now?.classList.contains('is-closing');
    if (now === veil && closing === was) return;
    veil = now;
    was = closing;
    const slide = now
      ?.querySelector('.fix-sheet')
      .getAnimations()
      .some((a) => a.transitionProperty === 'transform');
    if (slide) log.push({ kind: 'sheet', closing });
  });
  document.addEventListener('animationstart', css, true);
  sheet.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  window.motionStop = () => {
    Element.prototype.animate = animate;
    document.removeEventListener('animationstart', css, true);
    sheet.disconnect();
    delete window.motionLog;
    delete window.motionStop;
  };
}

export async function checkReviewMotion(app, p, tmp) {
  const repo = path.join(tmp, 'motion-shop');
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
  const write = (f, s) => {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), s);
  };
  const fee = (n) =>
    `export function shipping(total) {\n  if (total >= ${n}) return 0;\n  return 5;\n}\n`;
  const testCase = (expected) =>
    write(
      'test/shipping.test.js',
      "import { shipping } from '../src/shipping.js';\nassert.equal(shipping(60), 5);\n" +
        (expected == null ? '' : `assert.equal(shipping(75), ${expected});\n`),
    );
  git('init', '-q', '-b', 'main');
  write('src/shipping.js', fee(70));
  testCase(null);
  git('add', '.');
  git('commit', '-qm', 'Charge below 70');
  write('src/shipping.js', fee(80));
  testCase(0);
  const index = fs.readFileSync(path.join(repo, '.git', 'index'));

  const win = (w, h) =>
    app.evaluate(
      ({ BrowserWindow }, [w, h]) => {
        const b = BrowserWindow.getAllWindows()[0];
        const was = b.getContentSize();
        b.setContentSize(w, h);
        return was;
      },
      [w, h],
    );
  // The real read in the main process, slowed or failed for one check.
  const reads = (mode, ms = 0) =>
    app.evaluate(
      ({ ipcMain }, [mode, ms]) => {
        const map = ipcMain._invokeHandlers;
        globalThis.realChanges ||= map.get('folder:changes');
        const real = globalThis.realChanges;
        map.set(
          'folder:changes',
          mode === 'real'
            ? real
            : async (...args) => {
                await new Promise((r) => setTimeout(r, ms));
                if (mode === 'fail') throw Error('The folder couldn’t be read just now.');
                return real(...args);
              },
        );
      },
      [mode, ms],
    );
  const press = (name) => p.getByRole('button', { name, exact: true }).click({ timeout: 6000 });
  const wait = (s, state = 'visible') => p.locator(s).first().waitFor({ state, timeout: 8000 });
  const settled = () => wait('.review-body[aria-busy]', 'detached');
  const log = () => p.evaluate(() => window.motionLog.splice(0));
  const sheetMoved = (closing) =>
    p.waitForFunction(
      (out) => window.motionLog.some((e) => e.kind === 'sheet' && e.closing === out),
      closing,
      { timeout: 10000 },
    );
  const focused = (s) =>
    p.waitForFunction((s) => document.activeElement?.matches(s), s, { timeout: 6000 });
  const moved = (entries, s) => entries.filter((e) => e.kind === 'js' && e.el.includes(s));
  // Motion only ever touches opacity and transform, briefly.
  const cheap = (entries) => {
    for (const e of entries.filter((e) => e.kind === 'js')) {
      assert.deepEqual(
        e.props.filter((k) => !['opacity', 'transform', 'offset', 'easing'].includes(k)),
        [],
        e.el,
      );
      assert.ok(e.duration <= 240 && e.delay <= 400, e.el + ' runs too long');
    }
  };
  const restore = await win(820, 640);
  await p.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await p.evaluate(record);
  try {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    }, repo);
    await p.click('.side nav button:has-text("Learn")');
    await p.click('.changes-shortcut');
    await wait('.quick-review .pull-quiz');
    await log();

    // A tool switch eases in the new tool, never the rail or the header.
    await press('Check my prompt');
    await focused('#review-request');
    let seen = await log();
    assert.equal(moved(seen, 'prompt-sheet').length, 1);
    assert.equal(moved(seen, 'review-rail').length, 0);
    const prompt = Array.from(
      { length: 12 },
      (_, i) => `Make shipping free on orders of $${80 + i} or more.`,
    ).join('\n');
    await p.fill('#review-request', prompt);
    await press('Compare');
    await wait('.review-need.is-disagree');
    // Opening the draft at once keeps focus in the dialog through the motion.
    await p.getByRole('button', { name: 'Draft fix prompt', exact: true }).press('Enter');
    await focused('.fix-sheet textarea');
    await sheetMoved(false);
    seen = await log();
    cheap(seen);
    const items = moved(seen, 'review-need');
    assert.equal(items.length, 12);
    assert.ok(Math.max(...items.map((e) => e.delay)) <= 300);
    assert.equal(moved(seen, 'review-heading').length, 1);
    assert.equal(await p.locator('[aria-modal="true"]').count(), 1);
    for (const [key, control] of [
      ['Shift+Tab', '.ib'],
      ['Shift+Tab', '.btn:last-child'],
      ['Tab', '.ib'],
      ['Tab', 'textarea'],
    ]) {
      await p.keyboard.press(key);
      await focused('.fix-sheet ' + control);
    }
    // Escape lets go at once: focus returns, the fading sheet is inert, and
    // it never lingers or stacks. (The page looks for itself, on the first frame of the close: asked from here, a slow
    // machine could answer after the fade was over and the sheet gone.)
    await p.evaluate(() => {
      const veil = document.querySelector('.fix-veil');
      window.motionClose = new Promise((resolve) => {
        const watch = new MutationObserver(() => {
          if (!veil.classList.contains('is-closing')) return;
          watch.disconnect();
          requestAnimationFrame(() =>
            resolve([
              document.activeElement?.textContent.trim(),
              veil.isConnected && veil.inert,
              veil.classList.contains('is-closing'),
              document.querySelectorAll('[aria-modal="true"]').length,
            ]),
          );
        });
        watch.observe(veil, { attributes: true, attributeFilter: ['class'] });
        setTimeout(() => resolve('the sheet never started to close'), 8000);
      });
    });
    await p.keyboard.press('Escape');
    assert.deepEqual(await p.evaluate(() => window.motionClose), [
      'Draft fix prompt',
      true,
      true,
      0,
    ]);
    await sheetMoved(true);
    await wait('.fix-veil', 'detached');
    await log();
    // Interrupt both directions mid-transition. Neither reversal may flash a
    // fully open or closed sheet, and a reopened draft is a fresh session.
    const opacity = () =>
      p.evaluate(() => {
        const veil = document.querySelector('.fix-veil');
        return veil ? Number(getComputedStyle(veil).opacity) : 0;
      });
    // Press a key and hold the fade it starts at 40 ms. The page catches it as it begins: a fade lasts 0.14 s, and
    // asked from here a slow machine could look after it was over. `reopen` presses the button again right there,
    // since a closing sheet leaves after 0.24 s even with its fade held.
    const interrupt = async (key, { closing = false, reopen = false } = {}) => {
      await p.evaluate(
        ([closing, reopen]) => {
          window.motionHeld = new Promise((resolve, reject) => {
            const watch = new MutationObserver(() => {
              const veil = document.querySelector('.fix-veil');
              if (!veil || veil.classList.contains('is-closing') !== closing) return;
              const fade = veil.getAnimations().find((a) => a.transitionProperty === 'opacity');
              if (!fade) return;
              watch.disconnect();
              fade.pause();
              fade.currentTime = 40;
              const held = Number(getComputedStyle(veil).opacity);
              if (reopen) document.querySelector('.check-next button[aria-haspopup]').click();
              resolve(held);
            });
            watch.observe(document.body, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['class'],
            });
            setTimeout(() => reject(Error('Expected a sheet fade')), 8000);
          });
          window.motionHeld.catch(() => {});
        },
        [closing, reopen],
      );
      await p.keyboard.press(key);
      return p.evaluate(() => window.motionHeld);
    };
    const opening = await interrupt('Enter');
    await focused('.fix-sheet textarea');
    assert.ok(opening > 0 && opening < 0.8);
    await p.keyboard.press('Escape');
    assert.ok((await opacity()) <= opening + 0.01, 'Escape flashed the full sheet');
    await wait('.fix-veil', 'detached');
    await p.keyboard.press('Enter');
    await focused('.fix-sheet textarea');
    await p.locator('.fix-sheet textarea').fill('Discard this temporary draft.');
    await p
      .locator('.fix-veil')
      .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const closing = await interrupt('Escape', { closing: true, reopen: true });
    assert.ok(closing > 0.2 && closing < 1);
    await focused('.fix-sheet textarea');
    assert.ok((await opacity()) >= closing - 0.01, 'reopening flashed a blank sheet');
    assert.doesNotMatch(await p.locator('.fix-sheet textarea').inputValue(), /temporary draft/);
    await p.keyboard.press('Escape');
    await wait('.fix-veil', 'detached');
    for (let i = 0; i < 6; i++) {
      await p.keyboard.press('Enter');
      await focused('.fix-sheet textarea');
      await p.keyboard.press('Escape');
      assert.ok((await p.locator('.fix-veil').count()) <= 1, 'sheets stacked');
    }
    await focused('.check-next button[aria-haspopup]');
    await wait('.fix-veil', 'detached');
    // Recheck a real folder. The result stays in place, inert, while the
    // folder is read, then the new one replaces it where the reader is.
    testCase(5);
    await reads('slow', 700);
    const page = p.locator('.local-review');
    await page.evaluate((el) => (el.scrollTop = 120));
    const top = await page.evaluate((el) => el.scrollTop);
    assert.ok(top > 0, 'the narrow window should scroll');
    // A cancelled sheet lets the next click through while it fades.
    await press('Draft fix prompt');
    const fading = await p
      .getByRole('button', { name: 'Cancel', exact: true })
      .evaluate(async (el) => {
        el.click();
        await new Promise(requestAnimationFrame);
        return document.querySelectorAll('.fix-veil.is-closing').length;
      });
    assert.equal(fading, 1);
    await press('Recheck edits');
    await focused('.local-review [role="status"].sr-only');
    assert.deepEqual(
      await p.evaluate(() => {
        const body = document.querySelector('.review-body');
        return [
          body?.getAttribute('aria-busy'),
          !!body?.inert,
          document.querySelectorAll('.review-need').length,
          document.querySelectorAll('.pull-wait').length,
          document.querySelector('#refresh-review').disabled,
        ];
      }),
      ['true', true, 12, 0, true],
    );
    await p.waitForTimeout(350);
    const dim = Number(
      await p.locator('.review-body').evaluate((el) => getComputedStyle(el).opacity),
    );
    assert.ok(dim < 1, 'a slow read should look unavailable');
    assert.equal(await page.evaluate((el) => el.scrollTop), top);
    // Nothing inside can be used or focused while it is stale.
    await p.locator('.check-again').click({ force: true });
    assert.notEqual(await p.evaluate(() => document.activeElement?.className), 'minor check-again');
    await settled();
    await focused('.check-summary');
    await wait('.need-state:has-text("Test now agrees")');
    assert.match(
      (await p.locator('.request-case').first().innerText()).replace(/\s+/g, ' '),
      /Test expects 5 = Code suggests 5/,
    );
    seen = await log();
    cheap(seen);
    assert.ok(Math.abs((await page.evaluate((el) => el.scrollTop)) - top) < 3, 'scroll jumped');
    // Only what changed moves. Nothing replays its entrance.
    assert.ok(moved(seen, 'need-state').length >= 1);
    assert.ok(moved(seen, 'case-relation').length >= 1);
    assert.equal(moved(seen, 'request-case').length, 0, 'the comparison disappeared');
    assert.equal(
      moved(seen, 'case-expected').length,
      0,
      'assumed which side of a real test changed',
    );
    for (const s of ['review-heading', 'review-need', 'prompt-sheet', 'review-body'])
      assert.equal(moved(seen, s).length, 0, s + ' replayed');
    // Visiting again later stays still.
    await press('What could break?');
    await press('Check my prompt');
    assert.equal(moved(await log(), 'need-state').length, 0);

    // A reader who navigated elsewhere while Git was working gets to
    // keep that focus. The returned summary mustn't steal it.
    await press('Recheck edits');
    await focused('.local-review [role="status"].sr-only');
    await p.getByRole('button', { name: 'Change folder', exact: true }).focus();
    await settled();
    await focused('.pull-actions button:first-child');

    // A failed read never leaves the old result standing.
    await reads('fail', 300);
    await press('Recheck edits');
    await wait('.local-empty [role=alert]');
    await focused('.local-empty [role=alert]');
    assert.equal(await p.locator('.review-need').count(), 0);
    await reads('real');
    await press('Refresh changes');
    await wait('.review-need');
    await settled();

    // Rapid switching ends on the last choice, with no layers left behind.
    for (let i = 0; i < 3; i++)
      for (const name of ['60-second review', 'What could break?', 'Full walkthrough'])
        await press(name);
    await press('Check my prompt');
    await p.waitForTimeout(450);
    assert.deepEqual(
      await p.evaluate(() => [
        document.querySelectorAll('.prompt-sheet').length,
        document.querySelectorAll('.quick-review, .impact-sheet, .pull-layout').length,
        document.getAnimations().filter((a) => a.id === 'bento-enter' && a.playState === 'running')
          .length,
      ]),
      [1, 0, 0],
    );
    // A source line and back keeps the place.
    await p.locator('.request-case button').first().press('Enter');
    await focused('.pull-row.is-line');
    await press('Back to prompt');
    await focused('.request-case button');

    // The sample: “$0 → $5” swaps in place, never counting between values.
    await p.click('.side nav button:has-text("Learn")');
    // The sample opens from ⌘K once a folder has been reviewed this session.
    await p.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    await wait('.pal input');
    await p.keyboard.type('Try a sample review');
    await p.keyboard.press('Enter');
    await wait('.quick-review .pull-quiz');
    await press('Check my prompt');
    await press('Compare');
    await wait('.review-need.is-disagree');
    await log();
    await page.evaluate((el) => (el.scrollTop = 160));
    await p.getByRole('button', { name: 'Try sample fix', exact: true }).scrollIntoViewIfNeeded();
    const sampleTop = await page.evaluate((el) => el.scrollTop);
    await press('Try sample fix');
    assert.match(
      (await p.locator('.request-case').innerText()).replace(/\s+/g, ' '),
      /Test expects \$5 = Code suggests \$5/,
    );
    seen = await log();
    assert.ok(moved(seen, 'need-state').length === 1);
    assert.equal(moved(seen, 'case-expected').length, 1);
    assert.equal(moved(seen, 'case-relation').length, 1);
    assert.equal(moved(seen, 'request-case').length, 0);
    assert.equal(moved(seen, 'review-need').length, 0);
    assert.ok(
      Math.abs((await page.evaluate((el) => el.scrollTop)) - sampleTop) < 3,
      'scroll jumped',
    );
    await press('Reset sample');
    await wait('.review-need.is-disagree');
    await focused('.check-summary');
    assert.equal(moved(await log(), 'need-state').length, 0);

    // A follow-up and a quiz reply ease in after the click that asked.
    await press('60-second review');
    await p.locator('.quick-review .pull-quiz button:text-is("5")').click();
    await wait('.quick-review .followup-asks');
    await press('What was it before?');
    await wait('.followup-answer');
    seen = await log();
    cheap(seen);
    assert.ok(moved(seen, 'followup-answer').length === 1);
    assert.ok(moved(seen, 'quick-more').length === 1);

    // Reduced motion: the same steps, with nothing animated at all.
    for (const scheme of ['dark', 'light']) {
      await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
      await press('Check my prompt');
      await press('Edit prompt');
      await press('Compare');
      await press('Try sample fix');
      await wait('.need-state:has-text("Test now agrees")');
      await press('Draft fix prompt');
      await focused('.fix-sheet textarea');
      assert.equal(
        await p.locator('.fix-sheet').evaluate((el) => getComputedStyle(el).animationName),
        'none',
      );
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('.fix-veil').count(), 0, 'reduced motion closes at once');
      await focused('.check-next button[aria-haspopup]');
      await press('Reset sample');
      await focused('.check-summary');
      await press('60-second review');
      await press('Full walkthrough');
      await press('Check my prompt');
      assert.deepEqual(await log(), [], scheme + ': reduced motion still animated');
    }
    // Normal motion in dark works the same way.
    await p.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
    await press('Draft fix prompt');
    await focused('.fix-sheet textarea');
    await sheetMoved(false);
    await p.keyboard.press('Escape');
    await focused('.check-next button[aria-haspopup]');
    await sheetMoved(true);
    await wait('.fix-veil', 'detached');
    assert.deepEqual(fs.readFileSync(path.join(repo, '.git', 'index')), index);
  } finally {
    await reads('real').catch(() => {});
    await p.evaluate(() => window.motionStop?.()).catch(() => {});
    await p.emulateMedia({ reducedMotion: null, colorScheme: null });
    await win(...restore);
  }
  await p.click('.side nav button:has-text("Learn")');
}
