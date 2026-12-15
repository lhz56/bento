// Both paths use actual buttons. smoke-web intercepts analytics and the clipboard.
import assert from 'node:assert/strict';

export async function checkCheckout({ page, device, step, base, counted }) {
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
  const start = counted.length;
  await step(
    'the checkout opens from home and reveals the stale expectation after a prediction',
    async () => {
      await page.goto(base + '/');
      await press('[data-checkout]');
      await page.waitForURL(base + '/check/');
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
      const metrics = counted
        .slice(start)
        .filter(Boolean)
        .map((b) => JSON.parse(b))
        .filter((e) => e.detail?.includes('checkout') || e.detail === '/check/');
      assert.deepEqual(
        metrics.map((e) => e.detail).sort(),
        [
          'home-checkout',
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
          const dest =
            'https://github.com/lhz56/bento-releases/releases/download/v0.3.15/Bento-0.3.15-x64.exe';
          assert.equal(await windows.locator('.hero [data-dl]').getAttribute('href'), dest);
          const links = await windows
            .locator('a[href$=".exe"]')
            .evaluateAll((links) => links.map((a) => a.href));
          assert(links.length >= 4 && links.every((h) => h === dest));
          assert.match(await windows.locator('.hero .fine').first().textContent(), /not signed/);
        } finally {
          await windows.close();
        }
      },
    );
}
