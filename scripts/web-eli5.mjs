// ELI5 (src/ui/atlas/eli5), as someone new meets it: a project opens as a block that comes apart, a press is followed
// down through it and back, a layer is pulled out, and one that's missing is found. Run by smoke-web.mjs, whose other
// checks look at the page with everything (it turns ELI5 off for them).
import assert from 'node:assert/strict';

export async function checkEli5({ page, device, step, base, counted, shots }) {
  const touch = !!device.hasTouch;
  const tap = async (target) => {
    const el = typeof target === 'string' ? page.locator(target).first() : target;
    if (touch) await el.tap();
    else await el.click();
  };
  const said = async () => (await page.locator('.e5-body').innerText()).replace(/\s+/g, ' ');
  const says = (want) =>
    page
      .locator('.e5-body', { hasText: want })
      .waitFor({ timeout: 10000 })
      .catch(async () => {
        throw new Error(`it says “${await said()}”, not “${want}”`);
      });
  const sent = (what) => counted.filter((b) => b.includes(`try:${what}"`)).length;
  const snap = async (name) => {
    if (shots)
      await page.screenshot({ path: `${shots}/eli5-${touch ? 'phone' : 'computer'}-${name}.png` });
  };
  // everything to press is on the screen, and no name runs into another or off the side
  const fits = async (where) => {
    const bad = await page.evaluate(() => {
      const out = [];
      const names = [...document.querySelectorAll('.e5-name')].map((el) =>
        el.getBoundingClientRect(),
      );
      names.forEach((r, i) => {
        if (r.right > innerWidth + 1) out.push(`name ${i + 1} runs off the side`);
        const next = names[i + 1];
        const text = (n) =>
          document.querySelectorAll('.e5-name span:last-child')[n].getBoundingClientRect();
        if (next && text(i).bottom > text(i + 1).top + 1)
          out.push(`names ${i + 1} and ${i + 2} touch`);
      });
      for (const el of document.querySelectorAll('.e5-go, .e5-next')) {
        const r = el.getBoundingClientRect();
        if (r.bottom > innerHeight + 1 || r.top < 0)
          out.push(`“${el.innerText}” is off the screen`);
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push('it scrolls sideways');
      return out;
    });
    assert.deepEqual(bad, [], where);
  };
  const real = () =>
    page.evaluate(() => {
      localStorage.setItem('test.eli5', '1');
      localStorage.removeItem('bento.eli5');
    });

  await step(
    'a project nobody wrote a story for opens with everything, ELI5 one press away',
    async () => {
      await page.goto(`${base}/try/`);
      await real();
      await page.goto(`${base}/try/?repo=me/shop`);
      await page.locator('.plain-card').waitFor({ timeout: 20000 });
      assert.equal(await page.locator('.e5').count(), 0);
      await page.locator('.e5-mode').getByRole('button', { name: 'ELI5' }).waitFor();
    },
  );

  await step(
    'a project opens as ELI5: it comes apart, and one press is followed down and back',
    async () => {
      await page.goto(`${base}/try/`);
      await real();
      await page.goto(`${base}/try/?repo=expressjs/express`);
      await page.locator('.e5-go').waitFor({ timeout: 20000 });
      assert.match(await page.locator('.e5-head h1').innerText(), /receptionist/);
      assert.equal(
        await page.locator('.ab-nav, .donut').count(),
        0,
        'the page with everything is under it',
      );
      await page.locator('.e5-block.is-apart').waitFor();
      assert.equal(await page.locator('.e5-name').count(), 4);
      await page.waitForTimeout(1200);
      await fits('at the start');
      await snap('1-open');
      await tap('.e5-go');
      await says('Stop 1 of 4');
      await page.locator('.e5-layer.is-lit').waitFor();
      await fits('at the first stop');
      // what it's called, and its code, are one press away; the story is still there after
      await tap(page.getByRole('button', { name: 'What programmers call it' }));
      await tap(page.getByRole('button', { name: 'See its code' }));
      await page
        .locator('.drawer .cm-hl-step', { hasText: 'function createApplication()' })
        .waitFor({ timeout: 15000 });
      await page
        .locator('.dr-x')
        .first()
        .evaluate((el) => el.click());
      await page.locator('.drawer').waitFor({ state: 'detached' });
      await says('Stop 1 of 4');
      await tap('.e5-next');
      await says('The line of helpers');
      await tap('.e5-back');
      await says('Stop 1 of 4');
      for (let i = 0; i < 4; i++) await tap('.e5-next');
      await says('The page appears in your browser');
      await page.locator('.e5-you.got').waitFor({ timeout: 10000 });
      await snap('2-back');
      assert.equal(sent('eli5-press'), 1);
      assert.equal(sent('eli5-end'), 1);
    },
  );

  await step(
    'a layer pulled out says what stops working, and the missing one can be found',
    async () => {
      await tap('.e5-next');
      await says('Pull out any layer');
      await tap(page.getByRole('button', { name: 'Pull out What goes back out' }));
      await says('no easy way to send it');
      await page.locator('.e5-layer.is-out').waitFor();
      await fits('with a layer out');
      await snap('3-broken');
      await tap(page.getByRole('button', { name: 'Put it back' }));
      await says('Good as new');
      await tap('.e5-next');
      // the one it asks for is one that wasn't pulled out: the wrong answer says what that layer does
      await says('nobody is there when a visitor arrives');
      await tap(page.getByRole('button', { name: 'Put back What came in' }));
      await says('Not “What came in”');
      await snap('4-missing');
      await tap(page.getByRole('button', { name: 'Put back Makes your app' }));
      await says('You fixed it');
      await page.locator('.e5-you.got').waitFor({ timeout: 15000 });
      assert.equal(sent('eli5-done'), 1);
      assert.ok(!counted.some((b) => /express/.test(b)), 'a name was sent');
      await snap('5-done');
    },
  );

  await step(
    'ELI5 or everything: the choice is kept, and links to code go straight to it',
    async () => {
      await tap(page.getByRole('button', { name: 'Full details' }));
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      await page.goto(`${base}/try/?repo=me/shop`);
      await page.locator('.plain-card').waitFor({ timeout: 15000 });
      await tap(page.locator('.e5-mode').getByRole('button', { name: 'ELI5' }));
      await page.locator('.e5-go').waitFor();
      await fits('a project nobody wrote about');
      // (its own walk or its own layers, and it says where that came from)
      assert.match(await page.locator('.e5-guess').innerText(), /No AI/);
      await page.goto(`${base}/try/?repo=me/shop&step=3`);
      await page.locator('.drawer .t5-card', { hasText: '3/4' }).waitFor({ timeout: 15000 });
      await page
        .locator('.dr-x')
        .first()
        .evaluate((el) => el.click());
      // the homepage's Snake question is still what its link opens; Snake itself is a story
      await page.goto(`${base}/try/?repo=HungryTurtleCode/multiplayerSnake&from=home`);
      await page.locator('.snake-q').waitFor({ timeout: 15000 });
      await page.goto(`${base}/try/?repo=HungryTurtleCode/multiplayerSnake`);
      await page.locator('.e5-go', { hasText: 'Press an arrow key' }).waitFor({ timeout: 15000 });
    },
  );

  await step(
    'a first visit starts with one to play with, already there, and the box for your own under it',
    async () => {
      const seen = await page.evaluate(() => {
        const was = localStorage.getItem('bento.web.seen');
        localStorage.removeItem('bento.web.seen');
        localStorage.removeItem('bento.eli5');
        return was;
      });
      const asked = [];
      const note = (r) =>
        /^(api\.github\.com|raw\.|data\.jsdelivr|cdn\.jsdelivr)/.test(new URL(r.url()).hostname) &&
        asked.push(r.url());
      page.on('request', note);
      await page.goto(`${base}/try/`);
      await page
        .locator('#root .fp .e5-go', { hasText: 'Hold up your phone' })
        .waitFor({ timeout: 20000 });
      await page.waitForTimeout(1200);
      await fits('on a first visit');
      await snap('0-first');
      await tap(page.locator('.fp-tabs').getByRole('button', { name: 'Autocorrect' }));
      await page.locator('.e5-go', { hasText: 'Type “speling”' }).waitFor();
      await tap('.e5-go');
      await says('Stop 1 of 4');
      await page.waitForTimeout(400);
      await fits('at its first stop');
      assert.equal(sent('eli5-first-press'), 1);
      assert.deepEqual(asked, [], 'it waited for GitHub');
      page.off('request', note);
      // your own is still one paste away
      await page.locator('.wst-box input').waitFor();
      for (let i = 0; i < 5; i++) await tap('.e5-next');
      await tap(page.locator('button.e5-name').first());
      await tap(page.getByRole('button', { name: 'Let me fix one' }));
      await tap(page.locator('button.e5-name').last());
      await says('You fixed it');
      // one question, asked once; only the word is counted
      await tap(page.locator('.e5-sense').getByRole('button', { name: 'Sort of' }));
      await page.locator('.e5-sense', { hasText: 'Thanks' }).waitFor();
      assert.equal(sent('eli5-sense-some'), 1);
      // the next one starts here too
      await tap(page.locator('.e5-more button', { hasText: 'QR codes' }));
      await page.locator('#root .fp .e5-go', { hasText: 'Make one' }).waitFor();
      // begun is begun: the next visit isn't a first one
      await page.goto(`${base}/try/`);
      await page.locator('.explore').first().waitFor({ timeout: 15000 });
      assert.equal(await page.locator('.fp').count(), 0);
      // three to pick, none of them played yet, and one opens at once, with a way back
      await page
        .getByRole('button', { name: 'Learn', exact: true })
        .first()
        .evaluate((el) => el.click());
      const three = page.locator('.wst-toys button');
      await three.first().waitFor();
      assert.equal(await three.count(), 3);
      assert.doesNotMatch(await page.locator('.wst-toys').innerText(), /Autocorrect|QR codes/);
      // (which three depends on the day: a new one comes out each day for a while)
      const name = await three.first().locator('b').innerText();
      await tap(three.first());
      await page.locator('#root .fp .e5-go').waitFor({ timeout: 3000 });
      await tap('.fp-back');
      assert.equal(await three.count(), 3);
      assert.ok(!(await page.locator('.wst-toys').innerText()).includes(name.split('\n')[0]), name);
      await page.evaluate((was) => was && localStorage.setItem('bento.web.seen', was), seen);
    },
  );

  if (touch)
    await step(
      'the first screen is in the page before the app, and a press on it counts',
      async () => {
        await page.goto(`${base}/try/`);
        await page.evaluate(() => {
          localStorage.removeItem('bento.web.seen');
          localStorage.removeItem('bento.web.played');
          localStorage.removeItem('bento.eli5');
        });
        // the app itself held back, as on a slow connection
        let go = () => {};
        const held = new Promise((r) => (go = () => r(null)));
        await page.route(/\/try\/assets\/index-[^/]*\.js/, async (route) => {
          await held;
          await route.continue();
        });
        const before = sent('eli5-first-press');
        await page.goto(`${base}/try/`, { waitUntil: 'commit' });
        const early = page.locator('#first .e5-go');
        await early.waitFor({ timeout: 10000 });
        assert.match(await early.innerText(), /Hold up your phone/);
        await early.tap();
        go();
        await page.locator('#root .e5-k', { hasText: 'Stop 1 of 4' }).waitFor({ timeout: 20000 });
        await page.locator('#first').waitFor({ state: 'detached' });
        assert.equal(sent('eli5-first-press'), before + 1);
        await page.unroute(/\/try\/assets\/index-[^/]*\.js/);
      },
    );

  await step('the first one plays by itself until it’s touched, and a link opens one', async () => {
    await page.goto(`${base}/try/`);
    await page.evaluate(() => {
      localStorage.removeItem('bento.web.seen');
      localStorage.removeItem('bento.web.played');
      localStorage.removeItem('bento.eli5');
    });
    await page.goto(`${base}/try/`);
    await says('Stop 1 of 4');
    await says('Stop 2 of 4');
    assert.equal(sent('eli5-first-take'), 0);
    await tap(page.getByRole('button', { name: 'Pause' }));
    await page.waitForTimeout(6500);
    await says('Stop 2 of 4');
    assert.equal(sent('eli5-first-take'), 1);
    assert.equal(await page.getByRole('button', { name: 'Pause' }).count(), 0);
    await tap('.e5-next');
    await says('Stop 3 of 4');
    // its real code is a press away, read from the project at one commit
    const real = page.waitForRequest(
      /raw\.githubusercontent\.com\/worldveil\/dejavu\/[0-9a-f]{40}\//,
    );
    await tap(page.getByRole('button', { name: 'What programmers call it' }));
    await real;
    assert.match(
      (await page.locator('.e5-src').getAttribute('href')) || '',
      /^https:\/\/github\.com\/worldveil\/dejavu\/blob\/[0-9a-f]{40}\/.+#L\d+-L\d+$/,
    );
    assert.equal(new URL(page.url()).search, '?play=song');
    // a link to one: there at once, waiting for you, and its address stays until you leave it
    await page.goto(`${base}/try/?play=map`);
    await page
      .locator('#root .fp .e5-go', { hasText: 'Ask for the way home' })
      .waitFor({ timeout: 8000 });
    assert.equal(new URL(page.url()).search, '?play=map');
    await tap(page.locator('.fp-tabs').getByRole('button', { name: 'QR codes' }));
    await page.locator('#root .fp .e5-go', { hasText: 'Make one' }).waitFor();
    assert.equal(new URL(page.url()).search, '?play=qr');
    await tap('.fp-back');
    await page.locator('.wst-toys button').first().waitFor();
    assert.equal(new URL(page.url()).search, '');
  });

  await step('asking about one of them opens it, from Learn or anywhere', async () => {
    await page.goto(`${base}/try/?play=map`);
    await page.locator('#root .fp .e5-go', { hasText: 'Ask for the way home' }).waitFor();
    // (from the walkthrough that's open, straight to another)
    await page.locator('.wst-box input').fill('How do QR codes work?');
    await page.locator('.wst-box').evaluate((form) => form.requestSubmit());
    await page.locator('#root .fp .e5-go', { hasText: 'Make one' }).waitFor({ timeout: 8000 });
    assert.equal(await page.locator('.web-sheet').count(), 0);
    assert.equal(sent('play-asked'), 1);
    await tap('.fp-back');
    await page.locator('.wst-box input').fill('how does autocorrect work');
    await page.locator('.wst-box').evaluate((form) => form.requestSubmit());
    await page
      .locator('#root .fp .e5-go', { hasText: 'Type “speling”' })
      .waitFor({ timeout: 8000 });
  });

  await step('the demo still shows the page it points at', async () => {
    await page.goto(`${base}/try/`);
    await page
      .getByRole('button', { name: 'Learn', exact: true })
      .first()
      .evaluate((el) => el.click());
    await tap('.wst-again');
    await page.locator('.guide-card').waitFor({ timeout: 20000 });
    await page.locator('body.showing .atlas-bar').waitFor({ state: 'attached', timeout: 20000 });
    assert.equal(await page.locator('.e5').count(), 0);
  });

  await step(
    'with reduced motion it’s there at once, and the whole story works by keyboard',
    async () => {
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
      await page.goto(`${base}/try/?repo=expressjs/express`);
      await page.locator('.e5-go').waitFor({ timeout: 20000 });
      await page.locator('.e5-go').focus();
      await page.keyboard.press('Enter');
      await says('Stop 1 of 4');
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
      await says('The page appears in your browser');
      await page.locator('.e5-you.got').waitFor({ timeout: 500 });
      await page.keyboard.press('ArrowLeft');
      await says('Stop 4 of 4');
      await page.emulateMedia({ reducedMotion: null, colorScheme: null });
      await page.evaluate(() => {
        localStorage.removeItem('test.eli5');
        localStorage.setItem('bento.eli5', 'false');
      });
    },
  );
}
