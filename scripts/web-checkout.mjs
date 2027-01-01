// Both paths use actual buttons. smoke-web intercepts analytics and the clipboard.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { returnStateFor } from './web-quiz-journey.mjs';

export async function checkCheckout({ page, device, step, base, counted, countedAction, asked }) {
  const press = async (selector) => {
    const button = page.locator(selector);
    if (device.isMobile) await button.tap();
    else await button.click();
  };
  const visible = async (id) => {
    await page.locator('#' + id + ' h2').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.work section:visible').count(), 1);
    assert.equal(await page.locator('.track [aria-current=step]').count(), 1);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (id !== 'guess')
      assert.equal(await page.evaluate(() => document.activeElement.parentElement.id), id);
  };
  // (the homepage no longer shows this question; links people shared from it still open it)
  await step(
    'an old homepage answer link goes straight to Fix without sending the choice or repeating it on reload',
    async () => {
      const since = counted.length;
      await page.goto(base + '/');
      assert.equal(
        await page.locator('[data-home-fee], [data-checkout], a[href*="check/"]').count(),
        0,
      );
      const fee = device.isMobile ? 0 : 5;
      const [request] = await Promise.all([
        page.waitForRequest((r) => r.isNavigationRequest() && r.url().startsWith(base + '/check/')),
        countedAction('checkout-predict', () => page.goto(`${base}/check/?from=home#fee-${fee}`)),
      ]);
      assert.equal(request.url(), base + '/check/?from=home');
      await visible('fix');
      assert.equal(page.url(), base + '/check/');
      assert.match(
        await page.locator('#feedback').innerText(),
        device.isMobile ? /old price/ : /You got it/,
      );
      assert.equal(await page.locator('#due').innerText(), '$5');
      await page.waitForLoadState('networkidle');
      const events = counted
        .slice(since)
        .filter(Boolean)
        .map((b) => JSON.parse(b));
      assert.deepEqual(
        events
          .map((e) => e.detail)
          .filter((d) => d?.includes('checkout'))
          .sort(),
        ['checkout-home', 'checkout-predict'],
      );
      assert.doesNotMatch(JSON.stringify(events), /fee-|[$][05]/);
      await page.reload();
      await visible('guess');
      assert.equal(await page.locator('#due').innerText(), '?');
    },
  );
  const start = counted.length;
  await step(
    'the checkout opens on its own and reveals the stale expectation after a prediction',
    async () => {
      await page.goto(base + '/check/');
      await visible('guess');
      assert(await page.locator('#proof').isHidden());
      assert.equal(await page.locator('#due').textContent(), '?');
      await press('[data-fee="0"]');
      await visible('fix');
      assert.match(await page.locator('#feedback').textContent(), /old price/);
      assert.equal(await page.locator('#due').textContent(), '$5');
      await press('#proof summary');
      assert.match(await page.locator('#proof').innerText(), /shipping\(75\), 0/);
      await press('#repair');
      await visible('check');
      assert.equal(await page.locator('#proof').getAttribute('open'), null);
      await press('#proof summary');
      assert.equal(await page.locator('#expected').innerText(), '5');
      assert.match(await page.locator('#proof').innerText(), /shipping\(75\), 5/);
    },
  );
  await step(
    'shipping alone leaves the receipt unverified and a different import cannot prove a fix',
    async () => {
      await press('[data-done=yes]');
      await visible('finish');
      assert.match(await page.locator('#outcome').innerText(), /one more request/);
      await press('#detour');
      await visible('legacy');
      await press('#proof summary');
      assert.match(await page.locator('#proof').innerText(), /legacy\.js/);
      await press('#restore');
      await visible('check');
      assert.equal(await page.locator('#source').textContent(), 'shipping');
      await press('#restart');
      await visible('guess');
      assert.equal(await page.locator('#due').textContent(), '?');
      assert(await page.locator('#proof').isHidden());
      if (device.isMobile) await press('[data-fee="5"]');
      else await page.locator('[data-fee="5"]').press('Enter');
      await visible('fix');
      assert.match(await page.locator('#feedback').textContent(), /You got it/);
      await press('#repair');
      await press('[data-done=no]');
      await visible('finish');
      assert.match(await page.locator('#outcome').innerText(), /Exactly/);
      assert.equal(
        await page.locator('#next').getAttribute('href'),
        '/try/challenge/react-exit/?from=checkout',
      );
    },
  );
  await step(
    'share starts fresh, copy has a fallback, and the counter gets steps once without answers',
    async () => {
      await press('#share');
      await page.waitForFunction(() => window.__copiedByTest === 'https://takeitapart.app/check/');
      await page.evaluate(() =>
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }),
      );
      await press('#share');
      await page.locator('#manual input').waitFor({ state: 'visible' });
      assert.equal(
        await page.locator('#manual input').inputValue(),
        'https://takeitapart.app/check/',
      );
      await page.keyboard.press('Escape');
      assert(await page.locator('#manual').isHidden());
      await press('#next');
      await page.waitForURL('**/try/challenge/react-exit/**');
      await page.waitForLoadState('networkidle');
      const metrics = counted
        .slice(start)
        .filter(Boolean)
        .map((b) => JSON.parse(b))
        .filter((e) => e.detail?.includes('checkout') || e.detail === '/check/');
      assert.deepEqual(
        metrics.map((e) => e.detail).sort(),
        [
          '/check/',
          'checkout-predict',
          'checkout-fix',
          'checkout-finish',
          'checkout-legacy',
          'checkout-copy',
          'checkout-next',
        ].sort(),
      );
      for (const e of metrics)
        assert.deepEqual(Object.keys(e).sort(), ['detail', 'dev', 'ev', 'ref']);
    },
  );
  const finish = async () => {
    await press('[data-fee="5"]');
    await press('#repair');
    await press('[data-done=no]');
    await visible('finish');
  };
  const entry = page.locator('#pull-link');
  const submit = '#review-pull button';
  await step(
    'the Mac guide uses public installers or a phone handoff, and invalid links stay on the result',
    async () => {
      await page.goto(base + '/check/');
      await finish();
      if (device.isMobile)
        await page.evaluate(() =>
          Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }),
        );
      await press('#mac summary');
      assert.match(await page.locator('#mac').innerText(), /Open a folder on this Mac/);
      assert.doesNotMatch(await page.locator('#mac').innerText(), /Explain my changes|pilot/i);
      if (device.isMobile) {
        assert.equal(await page.locator('.mac-links a:visible').count(), 0);
        await press('#mac [data-send]');
        await page.waitForFunction(
          () => window.__copiedByTest === 'https://takeitapart.app/#downloads',
        );
      } else {
        assert.deepEqual(
          await page
            .locator('.mac-links a:visible')
            .evaluateAll((links) => links.map((a) => a.href)),
          ['arm64', 'x64'].map(
            (arch) =>
              'https://github.com/lhz56/bento-releases/releases/latest/download/Bento-' +
              arch +
              '.dmg',
          ),
        );
      }
      for (const invalid of [
        'github.com/me/shop',
        'https://example.com/me/shop/pull/3',
        'me/..#10',
        'me/shop/pull/0',
      ]) {
        await entry.fill(invalid);
        assert(await page.locator('#pull-error').isHidden());
        await press(submit);
        assert.equal(page.url(), base + '/check/');
        assert.equal(await entry.getAttribute('aria-invalid'), 'true');
        assert(await page.locator('#pull-link:focus').count());
        assert(await page.locator('#pull-error').isVisible());
      }
      await press('#restart');
      await finish();
      assert.equal(await entry.inputValue(), '');
      assert(await page.locator('#pull-error').isHidden());
      assert.equal(await page.locator('#mac').getAttribute('open'), null);
    },
  );
  const before = asked.length;
  const offset = counted.length;
  await step(
    'a pasted PR opens to a real prediction with a clean URL, no AI and no project in the counters',
    async () => {
      await entry.fill(' https://github.com/me/shop/pull/20/files?private=scrub-me#diff-original ');
      const [request] = await Promise.all([
        page.waitForRequest((r) => r.isNavigationRequest() && r.url().startsWith(base + '/try/')),
        countedAction('try:checkout-first', () =>
          device.isMobile ? press(submit) : entry.press('Enter'),
        ),
      ]);
      assert.equal(request.url(), base + '/try/?from=checkout');
      const question = page.locator('.pull-opening .pull-quiz');
      await question.waitFor({ timeout: 10000 });
      assert.equal(page.url(), base + '/try/');
      assert.match(await question.innerText(), /exactly 75/);
      assert.match(
        await page.locator('.pull-opening .change-snippet').innerText(),
        /shipping\.js · Line 7/,
      );
      assert.match(await page.locator('.pull-position').innerText(), /Change 1 of 2/);
      await press('.pull-opening .pull-quiz button:first-child');
      assert.match(await question.innerText(), /Try again/);
      assert.equal(await page.locator('.pull-opening .quick-trial').count(), 0);
      await press('.pull-opening .pull-quiz button:last-child');
      assert.match(await question.innerText(), /That’s right/);
      const trial = page.locator('.pull-opening .quick-trial');
      assert.equal(await trial.locator('input').inputValue(), '75');
      assert.deepEqual(await trial.locator('output b').allTextContents(), [
        'Returns 0',
        'Returns 5',
      ]);
      await trial.locator('input').press('End');
      assert.deepEqual(await trial.locator('output b').allTextContents(), [
        'Returns 0',
        'Returns 0',
      ]);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(asked.length, before);
    },
  );
  await step(
    'a prediction jumps to its exact line, survives switching versions and respects a refresh',
    async () => {
      const line = page.locator('.pull-row.is-line:focus');
      await press('.prediction-jump');
      await line.waitFor({ timeout: 5000 });
      assert.match(await line.innerText(), /total >= 80/);
      assert.match(await page.locator('.pull-position').innerText(), /Change 2 of 2/);
      await press('.pull-modes button:nth-child(2)');
      assert.match(await page.locator('.pull-code').innerText(), /total >= 70/);
      await press('.prediction-jump');
      await line.waitFor({ timeout: 5000 });
      assert.match(await line.innerText(), /total >= 80/);
      await press('.pull-learn-toggle');
      assert.equal(await page.locator('.pull-quiz').count(), 1);
      await press('.pull-back-prediction');
      await page.locator('.pull-opening .pull-quiz b:focus').waitFor({ timeout: 5000 });
      assert(await page.locator('.pull-opening .is-correct').isVisible());
      await press('.pull-refresh');
      await page.locator('.pull-opening').waitFor({ state: 'detached', timeout: 5000 });
      await page.locator('.pull-row.is-line').waitFor({ timeout: 5000 });
      await page.waitForLoadState('networkidle');
      assert.match(await page.locator('.pull-position').innerText(), /Change 2 of 2/);
      const events = counted
        .slice(offset)
        .filter(Boolean)
        .map((body) => JSON.parse(body).detail);
      for (const name of [
        'checkout-pull',
        'try:checkout-ready',
        'try:checkout-first',
        'try:pull-prediction',
        'try:pull-predicted',
        'try:pull-prediction-source',
      ])
        assert.equal(events.filter((e) => e === name).length, 1, name);
      assert(!events.includes('try:shared'));
      assert.doesNotMatch(
        counted.slice(offset).join(''),
        /scrub-me|diff-original|shop|shipping|pull\/20|exactly 75/,
      );
      assert.equal(asked.length, before);
    },
  );
  await step(
    'a missing PR never earns a successful review or exposes a pasted shorthand',
    async () => {
      const start = counted.length;
      await page.goto(base + '/check/');
      await finish();
      await entry.fill('me/shop#18');
      await press(submit);
      await page
        .locator('.pull-wait [role=alert]', { hasText: 'number' })
        .waitFor({ timeout: 10000 });
      await page.waitForLoadState('networkidle');
      assert.equal(page.url(), base + '/try/');
      assert.doesNotMatch(
        counted.slice(start).join(''),
        /shop|checkout-ready|checkout-first|checkout-another/,
      );
      assert.equal(asked.length, before);
    },
  );
  await step('only another real public PR on a later day counts as a checkout return', async () => {
    const report = returnStateFor(page);
    const { checkout } = await report({ days: 1 });
    assert.match(checkout.first, /^[0-9a-f]{32}$/);
    const start = counted.length;
    await page.goto(base + '/try/?from=home#repo=me%2Fshop%2Fpull%2F20');
    await page.locator('.pull-opening').waitFor({ timeout: 5000 });
    await page.waitForLoadState('networkidle');
    assert.equal((await report()).checkout.first, checkout.first);
    await countedAction('try:checkout-another-1', () =>
      page.goto(base + '/try/?from=home#repo=me%2Fshop%2Fpull%2F17'),
    );
    await page.waitForLoadState('networkidle');
    assert.equal((await report()).checkout, 'done');
    const body = counted.slice(start).join('');
    assert.equal(body.match(/try:checkout-another-1/g)?.length, 1);
    assert.doesNotMatch(body, /checkout-first|checkout-ready|shop|shipping/);
    assert(!body.includes(checkout.first));
    assert.equal(asked.length, before);
  });
  if (!device.isMobile)
    await step(
      'Windows calls to action, FAQ and footer point to the same early installer',
      async () => {
        const windows = await page.context().newPage();
        try {
          await windows.addInitScript(() =>
            Object.defineProperty(navigator, 'userAgent', {
              get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            }),
          );
          await windows.goto(base + '/');
          // (whichever release's installer site/main.js offers)
          const dest = /const WINDOWS_BUILD =\s*'([^']+)'/.exec(
            fs.readFileSync(new URL('../site/main.js', import.meta.url), 'utf8'),
          )[1];
          assert.match(dest, /\/releases\/download\/v[\d.]+\/Bento-[\d.]+-x64\.exe$/);
          assert.equal(await windows.locator('.hero [data-dl]').getAttribute('href'), dest);
          const links = await windows
            .locator('a[href$=".exe"]')
            .evaluateAll((links) => links.map((a) => a.href));
          assert(links.length >= 4 && links.every((h) => h === dest));
          assert.match(
            await windows.locator('.hero .fine:not(.made, .in-browser)').first().textContent(),
            /not signed/,
          );
        } finally {
          await windows.close();
        }
      },
    );
}
