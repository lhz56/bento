// Open every shareable review example the way a recipient would: a saved file,
// in Chromium and in WebKit (Safari's engine), offline, light and dark, on a
// computer and a phone, with reduced motion. Each must play with only the
// keyboard, ask the network for nothing and fit the width.
//   node scripts/check-review-examples.mjs
import { chromium, devices, webkit } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const examples = require('../electron/review-examples.cjs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const webkitBuild =
  process.env.WK ||
  ['webkit-2388', 'webkit-2370', 'webkit-2336']
    .map((dir) => path.join(os.homedir(), 'Library/Caches/ms-playwright', dir, 'pw_run.sh'))
    .find((file) => fs.existsSync(file));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bento-examples-'));
let fail = 0;
try {
  for (const id of examples.IDS)
    fs.writeFileSync(path.join(dir, examples.fileName(id)), examples.exampleHtml(id));
  for (const [label, type, device, launch] of [
    ['Chromium', chromium, { viewport: { width: 1024, height: 800 } }, {}],
    [
      'WebKit phone',
      webkit,
      devices['iPhone 15 Pro'],
      webkitBuild ? { executablePath: webkitBuild } : {},
    ],
  ]) {
    const browser = await type.launch(launch);
    for (const colorScheme of ['light', 'dark']) {
      const context = await browser.newContext({ ...device, colorScheme, reducedMotion: 'reduce' });
      const outside = [];
      await context.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith('file:')) return route.continue();
        outside.push(url);
        return route.abort();
      });
      for (const id of examples.IDS) {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
        try {
          await page.goto('file://' + path.join(dir, examples.fileName(id)));
          const right = await page.locator('[data-choices]').getAttribute('data-right');
          const wrong = right === '0' ? '1' : '0';
          // Only the keyboard: focus a wrong answer, then the right one.
          await page.locator(`[data-choice="${wrong}"]`).focus();
          await page.keyboard.press('Enter');
          const hint = await page.locator('[data-result]').innerText();
          if (!/^Not quite\./.test(hint)) throw new Error('no hint after a wrong answer');
          if (await page.locator('[data-play]').isVisible()) throw new Error('played too early');
          await page.locator(`[data-choice="${right}"]`).focus();
          await page.keyboard.press('Enter');
          if (!/^That’s right\./.test(await page.locator('[data-result]').innerText()))
            throw new Error('no explanation after the right answer');
          if (!(await page.locator('[data-play]').isVisible())) throw new Error('no simulation');
          const first = page.locator('[data-play] button, [data-play] input').first();
          await first.focus();
          await page.keyboard.press(
            (await first.evaluate((el) => el.tagName)) === 'INPUT' ? 'ArrowRight' : 'Enter',
          );
          // WCAG AA, contrast included, checked with axe-core in Chromium.
          if (type === chromium) {
            await page.evaluate(AXE + '\n;0');
            const issues = await page.evaluate(async () =>
              (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map(
                (v) => `${v.id}×${v.nodes.length}`,
              ),
            );
            if (issues.length) throw new Error('axe: ' + issues.join(', '));
          }
          const wide = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (wide > 0) throw new Error(`${wide}px wider than the screen`);
          if (errors.length) throw new Error(errors.join('; '));
          console.log(`✓ ${label} · ${colorScheme} · ${id}`);
        } catch (e) {
          fail++;
          console.log(`✗ ${label} · ${colorScheme} · ${id}: ${String(e.message).split('\n')[0]}`);
        }
        await page.close();
      }
      if (outside.length) {
        fail++;
        console.log(`✗ ${label} · ${colorScheme}: asked for ${outside.join(', ')}`);
      }
      await context.close();
    }
    await browser.close();
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
if (fail) {
  console.log(`\n${fail} example ${fail === 1 ? 'check' : 'checks'} failed.`);
  process.exit(1);
}
console.log('\nEvery example plays offline, by keyboard, in both engines.');
