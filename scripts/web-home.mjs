// The homepage's first screen in a real browser: the centered "Take software apart." with the Hacker News and Product
// Hunt badges above it, the box, the three projects (Snake asking its question, readable down to 320 wide), the React
// challenge and PR #3, and the recording, with the GitHub star count in the header read live from GitHub (played
// here: a count, a small one, and GitHub not answering, where the link still says where it goes and never shows a
// made-up number). Then the page without JavaScript, the header's links landing on their sections, and the sizes
// people use, 320 to 1920 wide in light and dark. smoke-web blocks the counter; extra pages here reach nothing
// outside the local server except the GitHub reply they are given.
import assert from 'node:assert/strict';

const STARS = 'https://api.github.com/repos/lhz56/bento';

export async function checkHome({ page, browser, device, step, base }) {
  // pages of their own, so the main page keeps its place; GitHub answers only what `stars` says
  const fresh = async (options = {}, stars) => {
    const ctx = await browser.newContext({ ...device, ...options });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    if (stars !== undefined)
      await ctx.route(STARS, (r) =>
        stars === 'down'
          ? r.abort()
          : r.fulfill({
              status: typeof stars === 'number' ? 200 : stars.status,
              contentType: 'application/json',
              headers: { 'access-control-allow-origin': '*' },
              body: JSON.stringify(typeof stars === 'number' ? { stargazers_count: stars } : {}),
            }),
      );
    return ctx;
  };

  await step(
    'the homepage leads with the centered title, the badges, the box, the block and the examples',
    async () => {
      await page.goto(base + '/');
      const hero = page.locator('main > .hero');
      assert.equal(await page.locator('main > section').first().getAttribute('class'), 'hero');
      assert.equal((await hero.locator('h1').innerText()).trim(), 'Take software apart.');
      const r = await page.evaluate((phone) => {
        const box = (el) => el.getBoundingClientRect();
        const hero = document.querySelector('.hero');
        const h1 = box(hero.querySelector('h1'));
        // (a phone has the block, a laptop the line above the title and the recording: never both)
        const order = [
          '.seen',
          phone ? null : '.eyebrow',
          'h1',
          phone ? '.sub.on-phone' : '.sub.on-wide',
          '[data-paste]',
          phone ? '.toy' : null,
          '.examples',
          '.hero-changes',
          phone ? null : '.hero-win',
          '#downloads',
        ]
          .filter(Boolean)
          .map((s) => box(hero.querySelector(s)).top);
        const hidden = (
          phone ? ['.eyebrow', '.on-wide', '.hero-win', '.made'] : ['.toy', '.on-phone']
        ).filter((s) => box(hero.querySelector(s)).height > 0);
        return {
          align: getComputedStyle(hero).textAlign,
          center: Math.abs(h1.left + h1.width / 2 - innerWidth / 2),
          order,
          hidden,
          asks: hero.querySelector('[data-paste] input').placeholder,
          video: hero.querySelector('.hero-win video')?.getAttribute('src'),
          badges: [...hero.querySelectorAll('.seen a')].map((a) => [a.textContent.trim(), a.href]),
          examples: [...hero.querySelectorAll('.examples a')].map((a) => a.getAttribute('href')),
          changes: [...hero.querySelectorAll('.hero-changes a')].map((a) => a.getAttribute('href')),
        };
      }, !!device.hasTouch);
      assert.deepEqual(r.hidden, [], 'the other screen’s parts show');
      assert.equal(r.video, 'media/x-feed.mp4');
      assert.equal(
        r.asks,
        device.hasTouch ? 'Paste a GitHub link, or play below' : 'GitHub link or owner/name',
      );
      assert.equal(r.align, 'center');
      assert(r.center <= 2, `the title is ${r.center}px off center`);
      assert.deepEqual(
        [...r.order].sort((a, b) => a - b),
        r.order,
        'badges, title, box, block (phone), examples, changes, recording (laptop), downloads, in order',
      );
      assert.deepEqual(r.badges, [
        ['Front page of Hacker News', 'https://news.ycombinator.com/item?id=50796407'],
        ['Featured on Product Hunt', 'https://www.producthunt.com/products/bento-11'],
      ]);
      assert.deepEqual(r.examples, [
        'try/?play=song&from=home',
        'try/?play=map&from=home',
        'try/?repo=HungryTurtleCode/multiplayerSnake&from=home',
      ]);
      assert.deepEqual(r.changes, [
        'try/challenge/react-exit/?from=home',
        'try/?repo=lhz56/bento/pull/3&from=home',
      ]);
      const text = await page.locator('main').innerText();
      assert.doesNotMatch(text, /shipping|\$75|\$80|Wi‑Fi|Coffee at 3|chat-example/i);
      assert.equal(await page.locator('main a[href*="check/"], .cut, .fig, [data-cut]').count(), 0);
      assert.equal(await page.locator('link[href*="home.css"], script[src*="home.js"]').count(), 0);
    },
  );

  // (a phone's: a laptop has the recording there)
  if (device.hasTouch)
    await step(
      'the block comes apart, plays through, breaks and can be mended, right there',
      async () => {
        const ctx = await fresh({ reducedMotion: 'reduce' }, 1234);
        try {
          const p = await ctx.newPage();
          const errors = [];
          p.on('pageerror', (e) => errors.push(e.message));
          await p.goto(base + '/');
          const tap = async (target) => {
            await target.scrollIntoViewIfNeeded();
            if (device.hasTouch) await target.tap();
            else await target.click();
          };
          const act = (name) => p.locator(`[data-act="${name}"]`);
          const says = (text) =>
            p.locator('.toy-body', { hasText: text }).waitFor({ timeout: 5000 });
          const tabs = p.locator('[data-toy-tabs] button');
          assert.equal(await tabs.count(), 3);
          for (let t = 0; t < 3; t++) {
            await tap(tabs.nth(t));
            await p.locator('.toy .e5-block.is-apart').waitFor();
            await tap(act('press'));
            await says('Stop 1 of 4');
            for (let i = 0; i < 4; i++) await tap(act('next'));
            await says('Back with you');
            await p.locator('.toy .e5-you.got').waitFor();
            await tap(act('break'));
            await tap(p.locator('.toy .e5-name').nth(3));
            await says('Without “');
            await tap(act('mend'));
            await says('something’s missing');
            await tap(p.locator('.toy .e5-name').nth(0));
            await says('Try another');
            await tap(p.locator('.toy .e5-name').nth(2));
            await says('You fixed it');
            const cut = await p.evaluate(() => {
              const names = [...document.querySelectorAll('.toy .e5-name span')].map((el) =>
                el.getBoundingClientRect(),
              );
              return {
                off: names.filter((b) => b.right > innerWidth).length,
                touch: names.filter((b, i) => names[i + 1] && b.bottom > names[i + 1].top + 1)
                  .length,
                sideways: document.documentElement.scrollWidth > innerWidth,
              };
            });
            assert.deepEqual(cut, { off: 0, touch: 0, sideways: false });
          }
          assert.match(
            await p.locator('.toy-acts a').getAttribute('href'),
            /^try\/\?play=face&from=home$/,
          );
          await tap(act('yours'));
          assert(
            await p
              .locator('[data-paste] input[name="repo"]')
              .evaluate((el) => el === document.activeElement),
          );
          assert.deepEqual(errors, []);
        } finally {
          await ctx.close();
        }
      },
    );

  await step('the header’s links land on their sections and GitHub is one tap away', async () => {
    await page.goto(base + '/');
    const stars = page.locator('.nav .stars');
    assert.equal(await stars.getAttribute('href'), 'https://github.com/lhz56/bento');
    assert(await stars.isVisible());
    // (smoke-web's GitHub says 3 stars: under ten the link reads Star, never 3)
    await page.waitForFunction(() => document.querySelector('[data-stars]').textContent !== '');
    assert.equal(await stars.innerText(), 'Star');
    if (!device.hasTouch)
      for (const id of ['learn', 'apart', 'more', 'open']) {
        await page.locator(`.links a[href="#${id}"]`).click();
        await page.waitForFunction(
          (id) => Math.abs(document.getElementById(id).getBoundingClientRect().top - 72) < 40,
          id,
        );
      }
  });

  await step(
    'the star count is GitHub’s, and when GitHub doesn’t answer the link says GitHub',
    async () => {
      for (const [stars, shown] of [
        [1234, '1.2k'],
        [87, '87'],
        [{ status: 403 }, 'GitHub'],
        ['down', 'GitHub'],
      ]) {
        const ctx = await fresh({}, stars);
        try {
          const p = await ctx.newPage();
          await p.goto(base + '/');
          await p.waitForFunction(() => document.querySelector('[data-stars]').textContent !== '');
          const r = await p.locator('.nav .stars').evaluate((a) => {
            const s = getComputedStyle(a);
            const b = a.getBoundingClientRect();
            const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            return {
              text: a.textContent.trim(),
              href: a.href,
              name: a.getAttribute('aria-label'),
              size: parseFloat(s.fontSize),
              color: s.color,
              bg: getComputedStyle(document.body).backgroundColor,
              shown: b.width > 0 && b.right <= innerWidth && a.contains(hit),
            };
          });
          const where = `GitHub ${JSON.stringify(stars)}`;
          assert.equal(r.text, shown, where);
          assert.equal(r.href, 'https://github.com/lhz56/bento', where);
          assert.equal(r.name, 'Bento on GitHub', where);
          assert(r.shown, `${where}: the link isn’t on screen to press`);
          assert(r.size >= 13, `${where}: ${r.size}px`);
          const lum = (c) => {
            const [R, G, B] = c
              .match(/\d+(\.\d+)?/g)
              .slice(0, 3)
              .map((v) => {
                const x = v / 255;
                return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
              });
            return 0.2126 * R + 0.7152 * G + 0.0722 * B;
          };
          const [hi, lo] = [lum(r.color), lum(r.bg)].sort((a, b) => b - a);
          assert((hi + 0.05) / (lo + 0.05) >= 4.5, `${where}: ${r.color} on ${r.bg}`);
        } finally {
          await ctx.close();
        }
      }
    },
  );

  await step(
    'without JavaScript the title, the box, the examples and GitHub still work',
    async () => {
      const ctx = await fresh({ javaScriptEnabled: false });
      try {
        const p = await ctx.newPage();
        await p.goto(base + '/');
        assert.equal((await p.locator('.hero h1').innerText()).trim(), 'Take software apart.');
        const form = p.locator('[data-paste]');
        assert.equal(await form.getAttribute('action'), 'try/');
        assert.equal(await form.getAttribute('method'), 'get');
        assert(await form.locator('input[name="repo"]').isVisible());
        assert.equal(await p.locator('.toy').isVisible(), false, 'an empty block');
        // (a phone has the walkthroughs in its block, so only Snake is under the box)
        assert.equal(await p.locator('.hero .examples a:visible').count(), device.hasTouch ? 1 : 3);
        assert.equal(await p.locator('.hero .hero-changes a:visible').count(), 2);
        const stars = p.locator('.nav .stars');
        assert(await stars.isVisible());
        assert.equal(await stars.getAttribute('href'), 'https://github.com/lhz56/bento');
        assert.equal(await p.locator('[data-stars]').textContent(), '', 'no number without GitHub');
        assert.equal(await p.locator('#downloads a[data-dl]').getAttribute('href'), DMG);
      } finally {
        await ctx.close();
      }
    },
  );

  // the sizes people use: each in light and dark (the computer runs the widths, the phone its own size)
  const SIZES = device.hasTouch
    ? [
        [375, 667],
        [390, 844],
        [320, 568],
      ]
    : [
        [1280, 720],
        [1440, 900],
        [1920, 1080],
        [1024, 768],
        [800, 900],
        [600, 900],
      ];
  await step(
    `the first screen fits ${SIZES.map((s) => s.join('×')).join(', ')} in light and dark`,
    async () => {
      for (const scheme of ['light', 'dark']) {
        const ctx = await fresh({ colorScheme: scheme, reducedMotion: 'reduce' }, 1234);
        try {
          const p = await ctx.newPage();
          for (const [width, height] of SIZES) {
            const where = `${width}×${height} ${scheme}`;
            await p.setViewportSize({ width, height });
            await p.goto(base + '/');
            await p.waitForFunction(() => document.querySelector('[data-stars]').textContent);
            const r = await p.evaluate(() => {
              const box = (s) => document.querySelector(s).getBoundingClientRect();
              const out = [...document.querySelectorAll('.nav *, .hero *')]
                .filter((el) => el.offsetWidth)
                .filter((el) => {
                  const b = el.getBoundingClientRect();
                  return b.left < -1 || b.right > innerWidth + 1;
                })
                .map((el) => el.className || el.tagName);
              const wrapped = [...document.querySelectorAll('.nav a, .hero .btn, .seen a')]
                .filter((el) => el.offsetWidth)
                .filter((el) => el.scrollWidth > el.clientWidth + 1).length;
              return {
                sideways: document.documentElement.scrollWidth > innerWidth,
                out,
                wrapped,
                h1: [box('.hero h1').top, box('.hero h1').bottom],
                field: box('[data-paste] input[name="repo"]'),
                stars: box('.nav .stars').width,
                starsText: document.querySelector('[data-stars]').offsetWidth,
                // the Snake example's question: shown whole at every size, in the page's own colour
                snake: (() => {
                  const a = document.querySelector('.examples a[data-snake]');
                  const q = a.querySelector('span');
                  const b = q.getBoundingClientRect();
                  return {
                    text: q.offsetWidth ? q.textContent : '',
                    whole: q.scrollWidth <= q.clientWidth + 1 && a.scrollWidth <= a.clientWidth + 1,
                    inside: b.left >= 0 && b.right <= innerWidth,
                    tall: a.getBoundingClientRect().height,
                    color: getComputedStyle(q).color,
                    bg: getComputedStyle(document.body).backgroundColor,
                  };
                })(),
              };
            });
            assert(!r.sideways, `${where}: the page scrolls sideways`);
            assert.deepEqual(r.out, [], `${where}: outside the window`);
            assert.equal(r.wrapped, 0, `${where}: a label is cut`);
            assert(
              r.h1[0] >= 0 && r.h1[1] <= height,
              `${where}: the title is off the first screen`,
            );
            assert(r.field.bottom <= height, `${where}: the box is below the first screen`);
            assert(r.field.width >= 200, `${where}: the box is ${r.field.width}px wide`);
            assert(r.stars > 0 && r.starsText > 0, `${where}: the star count is hidden`);
            assert.equal(
              r.snake.text,
              'Both players crash. Who wins?',
              `${where}: Snake's question`,
            );
            assert(r.snake.whole && r.snake.inside, `${where}: Snake's question is cut`);
            assert(r.snake.tall >= 40, `${where}: Snake's link is ${r.snake.tall}px tall`);
            await p.locator('.examples a[data-snake]').scrollIntoViewIfNeeded();
            assert(
              await p.locator('.examples a[data-snake] span').evaluate((q) => {
                const b = q.getBoundingClientRect();
                const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
                return !!hit && q.closest('a').contains(hit);
              }),
              `${where}: Snake's question can't be pressed`,
            );
            const lum = (c) => {
              const [R, G, B] = c
                .match(/\d+(\.\d+)?/g)
                .slice(0, 3)
                .map((v) => {
                  const x = v / 255;
                  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
                });
              return 0.2126 * R + 0.7152 * G + 0.0722 * B;
            };
            const [hi, lo] = [lum(r.snake.color), lum(r.snake.bg)].sort((a, b) => b - a);
            assert((hi + 0.05) / (lo + 0.05) >= 7, `${where}: Snake's question contrast`);
          }
        } finally {
          await ctx.close();
        }
      }
    },
  );
}

const DMG = 'https://github.com/lhz56/bento-releases/releases/latest/download/Bento-arm64.dmg';
