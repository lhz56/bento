// On a fresh public import, answer without AI, inspect the exact code and
// return by keyboard or touch. GitHub and counters are mocked by smoke-web.
import assert from 'node:assert/strict';

export async function checkProjectQuestion({
  page,
  device,
  step,
  base,
  counted,
  countedAction,
  asked,
  basket,
}) {
  const choose = async (el) => (device.hasTouch ? el.tap() : el.press('Enter'));
  const url = base + '/try/?from=home#repo=me%2Fbasket';
  const open = () => page.goto(url);
  const source = page.getByRole('button', { name: 'Open line 2 in src/shipping.js' });
  const close = async () => {
    if (device.hasTouch) await page.locator('.drawer .dr-x').tap();
    else await page.keyboard.press('Escape');
    await page.locator('.drawer').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.matches('.pq-source'));
  };
  await step(
    'a pasted project asks about its own code and opens the answer at the right line',
    async () => {
      await page.evaluate(() => {
        localStorage.removeItem('bento.web.ai');
        localStorage.removeItem('bento.coach.atlas');
      });
      const since = counted.length,
        sent = asked.length;
      await countedAction('try:project-question', open);
      const box = page.locator('.project-question');
      await box.waitFor();
      assert.match(await box.innerText(), /When total is exactly 80/);
      assert.equal(await page.locator('.coach-tip').count(), 0);
      const answer = box.getByRole('button', { name: device.hasTouch ? 'No' : 'Yes', exact: true });
      await countedAction('try:project-answer', () => choose(answer));
      assert.equal(await box.locator('#pq-result strong').innerText(), 'Yes');
      assert.match(await box.locator('#pq-why').innerText(), /includes 80/);
      assert(await page.evaluate(() => document.activeElement.matches('.pq-feedback')));
      const adjust = box.locator('.pq-try');
      await choose(adjust);
      const total = box.getByRole('slider');
      await total.press('ArrowLeft');
      assert.equal(await total.inputValue(), '79');
      assert.match(await box.locator('output').innerText(), /Skips this return/);
      await total.press('ArrowRight');
      assert.match(await box.locator('output').innerText(), /Returns 0/);
      await choose(adjust);
      await countedAction('try:project-source', () => choose(source));
      const mark = page.locator('.drawer .cm-hl-step');
      await mark.waitFor({ timeout: 15000 });
      assert.equal((await mark.innerText()).trim(), 'if (total >= 80) return 0;');
      await close();
      await choose(source);
      await mark.waitFor();
      await close();
      assert.equal(asked.length, sent);
      const log = counted
        .slice(since)
        .filter(Boolean)
        .map((b) => JSON.parse(b));
      assert.deepEqual(
        log
          .map((e) => e.detail)
          .filter((d) => d?.startsWith('try:project-'))
          .sort(),
        ['try:project-answer', 'try:project-question', 'try:project-source'],
      );
      assert.doesNotMatch(
        JSON.stringify(log),
        /shipping|basket|total|\b(?:No|Yes)\b|picked|correct/,
      );
      if (!device.hasTouch) {
        await page.getByRole('button', { name: 'Show map tips' }).click();
        await page.locator('.coach-tip').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.coach-tip').waitFor({ state: 'hidden' });
      }
    },
  );
  await step(
    'a new visit forgets the answer and a changed file never highlights stale evidence',
    async () => {
      const old = basket['src/shipping.js'];
      try {
        // This map is cached. Reopening a file may read newer code.
        basket['src/shipping.js'] = old.replace('>= 80', '>= 90');
        await open();
        const box = page.locator('.project-question');
        await box.waitFor({ timeout: 15000 });
        assert.match(await box.innerText(), /exactly 80/);
        await choose(box.getByRole('button', { name: 'Yes', exact: true }));
        await choose(source);
        await page.locator('.drawer .pq-stale').waitFor();
        await page.locator('.drawer .cm-line', { hasText: '>= 90' }).waitFor();
        assert.equal(await page.locator('.drawer .cm-hl-step').count(), 0);
        await close();
      } finally {
        basket['src/shipping.js'] = old;
      }
    },
  );
  await step('a missing question module leaves the project open', async () => {
    // Keep the saved project, but start a new tab. WebKit can otherwise
    // reuse the module from memory without making a request to intercept.
    const tab = await page.context().newPage();
    const errors = [];
    tab.on('pageerror', (error) => errors.push(error.message));
    try {
      await tab.route('**/projectQuestion-*.js', (route) => route.abort());
      const since = counted.length;
      // The map can paint first. Wait for the import to fail, then let
      // the update handler run before checking that the map is still there.
      await Promise.all([
        tab.waitForEvent('requestfailed', {
          predicate: (req) => /\/projectQuestion-[^/]+\.js$/.test(req.url()),
          timeout: 10000,
        }),
        tab.goto(url),
      ]);
      await tab.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
          ),
      );
      await tab
        .locator(device.hasTouch ? '#sec-how' : '.bigpic')
        .first()
        .waitFor();
      assert.equal(await tab.locator('.project-question').count(), 0);
      assert(!counted.slice(since).some((body) => body.includes('try:project-')));
      assert.equal(await tab.evaluate(() => sessionStorage.getItem('bento.web.reloaded')), null);
      assert.deepEqual(errors, []);
    } finally {
      await tab.close();
    }
  });
}
