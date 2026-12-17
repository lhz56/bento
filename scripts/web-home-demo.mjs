// The homepage's first screen in a real browser: the cutaway of a chat message and its demo bar (a simulation of
// socketio/chat-example at 07a183a). Send plays the steps in the project's order and settles on one message, Send it
// again on two, Start over goes back, by tap, click and keyboard, with nothing requested or counted. Presses during the
// steps are ignored. Reduced motion skips the steps, the page without JavaScript still moves between the three moments,
// the pinned lines are linked, and only "Open the chat project" is counted as it opens the project in /try. Then the
// sizes people use, 320 to 1920 wide in light and dark: Send fully on the first screen, nothing sideways, nothing on top
// of the headline, text readable, fingers' targets 44px. smoke-web blocks the counter; extra pages here reach nothing
// outside the local server.
import assert from 'node:assert/strict';

const BLOB =
  'https://github.com/socketio/chat-example/blob/07a183a618aea3e1c7f63c8d9bb1fcb78a1e99e8/';

// what the hero shows right now, read the way a person sees it
const read = (page) =>
  page.evaluate(() => {
    const cut = document.querySelector('.cut');
    const seen = (el) => {
      if (!el || !el.getClientRects().length) return false;
      const s = getComputedStyle(el);
      return s.visibility === 'visible' && Number(s.opacity) > 0.5;
    };
    const text = (sel) => {
      const el = [...cut.querySelectorAll(sel)].find(seen);
      return el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
    };
    const tag = (sel) => {
      const el = cut.querySelector(`${sel} .tag`);
      if (!seen(el)) return null;
      return [...el.children]
        .filter((c) => getComputedStyle(c).display !== 'none')
        .map((c) => c.textContent)
        .join('');
    };
    return {
      at: ['cut-1', 'cut-2', 'cut-3'].findIndex((id) => document.getElementById(id).checked) + 1,
      playing: cut.classList.contains('playing'),
      h2: text('.demo h2'),
      code: text('.demo .mini code'),
      href: [...cut.querySelectorAll('.demo .mini a')].find(seen)?.href || '',
      button: text('.demo .go'),
      message: tag('.pa'),
      server: tag('.pb'),
      storage: tag('.pc'),
      sam: [...cut.querySelectorAll('.sam')].filter(seen).map((s) => s.textContent),
      status: cut.querySelector('[data-cut-status]').textContent,
    };
  });
const MOMENTS = {
  1: {
    h2: 'Your Wi‑Fi drops. Does Sam get two texts?',
    button: 'Send',
    message: 'Message',
    server: 'Server',
    storage: 'Storage',
    sam: [],
  },
  2: {
    h2: 'Two attempts. One message.',
    button: 'Send it again',
    code: 'client_offset TEXT UNIQUE',
    href: BLOB + 'index.js#L30',
    message: null,
    server: 'Retry A-0',
    storage: '1 saved',
    sam: ['Coffee at 3?A-0'],
  },
  3: {
    h2: 'Same words. Two messages.',
    button: 'Start over ↺',
    code: 'counter++',
    href: BLOB + 'index.html#L43',
    message: null,
    server: 'Send A-1',
    storage: '2 saved',
    sam: ['Coffee at 3?A-0', 'Coffee at 3?A-1'],
  },
};
const agrees = (seen, n, what) => {
  const want = MOMENTS[n];
  assert.equal(seen.at, n, `${what}: moment`);
  assert.equal(seen.playing, false, `${what}: still playing`);
  for (const key of Object.keys(want)) assert.deepEqual(seen[key], want[key], `${what}: ${key}`);
};
const rest = (page, n) =>
  page.waitForFunction(
    (n) =>
      document.getElementById(`cut-${n}`).checked &&
      !document.querySelector('.cut').classList.contains('playing'),
    n,
    { timeout: 10000 },
  );

export async function checkHomeDemo({ page, browser, device, step, base, counted }) {
  const press = async (locator) => {
    if (device.hasTouch) await locator.tap();
    else await locator.click();
  };
  const go = (n) => page.locator(`.a${n} .go`);
  // (what the hero itself asks for: the recording further down may load as the page scrolls, that's not it)
  const watch = () => {
    const sent = [];
    const listen = (r) => sent.push(r.url());
    page.on('request', listen);
    return () => {
      page.off('request', listen);
      return sent.filter((u) => !u.includes('/media/'));
    };
  };

  await step(
    'the homepage leads with the cutaway, the box and the chat demo, Send in view',
    async () => {
      await page.goto(base + '/');
      assert.match(await page.locator('.cut h1').innerText(), /Take\s+software\s+apart\./);
      const text = await page.locator('main').innerText();
      assert.doesNotMatch(text, /shipping|checkout|\$75|p-limit|Can a failed test pass/i);
      assert.equal(
        await page.locator('main a[href*="check/"], main a[href*="challenge/"]').count(),
        0,
      );
      assert.equal(await page.locator('.cut-at:visible').count(), 0, 'the radios are hidden');
      assert.equal(await page.locator('.cut label.go').count(), 0, 'the labels became buttons');
      agrees(await read(page), 1, 'first look');
      const send = await go(1).boundingBox();
      const view = page.viewportSize();
      assert(send.y >= 0 && send.y + send.height <= view.height, 'Send is on the first screen');
      const img = page.locator('.art img');
      await img.evaluate((i) => i.decode());
      assert(
        await img.evaluate(
          (i) => i.naturalWidth > 0 && /\/media\/cutaway(-1024)?\.webp$/.test(i.currentSrc),
        ),
      );
      assert.match(
        await page.locator('.cut-foot').innerText(),
        /Simulated, nothing is sent\.[\s\S]*Guillermo Rauch, MIT/,
      );
    },
  );

  await step(
    'Send plays the steps in the project’s order and settles on one message, nothing requested or counted',
    async () => {
      const since = counted.length;
      const url = page.url();
      const done = watch();
      // every line the bar shows while it plays, and when Sam got the message
      await page.evaluate(() => {
        const seen = (window.__heroSteps = []);
        const cut = document.querySelector('.cut');
        new MutationObserver(() => {
          const code = cut.querySelector('.trace code')?.textContent;
          const link = cut.querySelector('.trace a')?.getAttribute('href');
          const sam = [...cut.querySelectorAll('.sam.in')].length;
          const server = cut.querySelector('.pb .live')?.textContent;
          const last = seen.at(-1);
          const now = { code, link, sam, server };
          if (code && JSON.stringify(last) !== JSON.stringify(now)) seen.push(now);
        }).observe(cut, { subtree: true, childList: true, characterData: true, attributes: true });
      });
      await press(go(1));
      await page.waitForFunction(() => document.querySelector('.cut.playing'));
      assert.equal(await go(1).getAttribute('aria-disabled'), 'true');
      // a second press while it plays changes nothing
      await go(1).dispatchEvent('click');
      await rest(page, 2);
      const end = await read(page);
      agrees(end, 2, 'after Send');
      assert.match(end.status, /^Two attempts\. One message\. The confirmation got lost/);
      const steps = await page.evaluate(() => window.__heroSteps);
      const lines = [...new Set(steps.map((s) => s.link.replace(/^.*\//, '')))];
      assert.deepEqual(lines, [
        'index.html#L43',
        'index.js#L52',
        'index.js#L61',
        'index.js#L62',
        'index.html#L33',
        'index.js#L54',
      ]);
      assert(
        steps.every((s) => s.link.startsWith(BLOB)),
        'each step links the pinned commit',
      );
      const lost = steps.findIndex((s) => s.server === 'Reply lost');
      const delivered = steps.findIndex((s) => s.sam === 1);
      assert(delivered >= 0 && lost > delivered, 'the confirmation is lost after Sam has it');
      assert(
        steps.some((s, i) => i > lost && s.server === 'Retry A-0'),
        'the retry keeps A-0',
      );
      assert(
        steps.every((s) => s.sam <= 1),
        'Sam never has two',
      );
      assert.deepEqual(done(), []);
      assert.equal(counted.length, since);
      assert.equal(page.url(), url);
    },
  );

  await step(
    'Send it again gets a new ID and a second message, and Start over goes back',
    async () => {
      const since = counted.length;
      const done = watch();
      await press(go(2));
      await page.waitForFunction(() =>
        document.querySelector('.cut .trace code')?.textContent.includes('counter++'),
      );
      await rest(page, 3);
      agrees(await read(page), 3, 'after Send it again');
      await press(go(3));
      await rest(page, 1);
      agrees(await read(page), 1, 'after Start over');
      assert.equal((await read(page)).status, 'Back to the start.');
      assert.deepEqual(done(), []);
      assert.equal(counted.length, since);
    },
  );

  if (!device.hasTouch)
    await step(
      'the keyboard reaches Send and keeps its place through all three moments',
      async () => {
        await page.goto(base + '/');
        await page.locator('.field button').focus();
        await page.keyboard.press('Tab'); // the project link in the demo bar
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Send');
        await page.keyboard.press('Enter');
        await rest(page, 2);
        await page.waitForFunction(() => document.activeElement?.closest('.a2'));
        await page.keyboard.press('Space');
        await rest(page, 3);
        await page.waitForFunction(() => document.activeElement?.closest('.a3'));
        await page.keyboard.press('Enter');
        await rest(page, 1);
        await page.waitForFunction(() => document.activeElement?.closest('.a1'));
        const ring = await page.evaluate(
          () => getComputedStyle(document.activeElement).outlineStyle,
        );
        assert.notEqual(ring, 'none', 'focus is drawn');
      },
    );

  await step('every pinned line opens chat-example at the pinned commit', async () => {
    await page.goto(base + '/');
    const links = await page
      .locator('.cut a[href^="https://github.com/socketio/chat-example"]')
      .evaluateAll((as) => as.map((a) => a.href));
    assert(links.includes(BLOB + 'index.js#L30') && links.includes(BLOB + 'index.html#L43'));
    assert(links.includes(BLOB + 'LICENSE'));
    assert(
      links.every((h) => h.includes('/07a183a618aea3e1c7f63c8d9bb1fcb78a1e99e8')),
      links.join(' '),
    );
  });

  await step(
    'only “Open the chat project” is counted, and it opens chat-example in /try',
    async () => {
      await page.goto(base + '/');
      await press(go(1));
      await rest(page, 2);
      const since = counted.length;
      const open = page.locator('[data-demo-open]');
      await open.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await press(open);
      await page.waitForURL('**/try/?repo=socketio/chat-example&from=home');
      await page.locator('.atlas').waitFor({ timeout: 20000 });
      const events = counted
        .slice(since)
        .filter(Boolean)
        .map((b) => JSON.parse(b).detail)
        .filter((d) => d?.startsWith('home-'));
      assert.deepEqual(events, ['home-demo-open']);
      assert.doesNotMatch(counted.slice(since).join(''), /A-0|A-1|Coffee|Retry|UNIQUE/);
      await page.waitForLoadState('networkidle');
    },
  );

  // the rest in pages of their own, so the main page keeps its place
  const fresh = async (options = {}) => {
    const ctx = await browser.newContext({ ...device, ...options });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    return ctx;
  };
  const hit = (locator) => (device.hasTouch ? locator.tap() : locator.click());

  await step(
    'with reduced motion the moments change at once, with no steps in between',
    async () => {
      const ctx = await fresh({ reducedMotion: 'reduce' });
      try {
        const p = await ctx.newPage();
        await p.goto(base + '/');
        await p.evaluate(() => {
          window.__played = false;
          new MutationObserver(() => {
            if (document.querySelector('.cut.playing')) window.__played = true;
          }).observe(document.querySelector('.cut'), { attributes: true });
        });
        for (const [n, next] of [
          [1, 2],
          [2, 3],
          [3, 1],
        ]) {
          await hit(p.locator(`.a${n} .go`));
          agrees(await read(p), next, `reduced motion, to ${next}`);
        }
        assert.equal(await p.evaluate(() => window.__played), false);
      } finally {
        await ctx.close();
      }
    },
  );

  await step('without JavaScript the three moments and the box still work', async () => {
    const ctx = await fresh({ javaScriptEnabled: false });
    try {
      const p = await ctx.newPage();
      await p.goto(base + '/');
      const at = () =>
        p.evaluate(
          () =>
            ['cut-1', 'cut-2', 'cut-3'].findIndex((i) => document.getElementById(i).checked) + 1,
        );
      const visible = (sel) => p.locator(sel).evaluate((el) => !!el.getClientRects().length);
      assert(await visible('.a1 label.go'));
      for (const [n, next, h2] of [
        [1, 2, 'Two attempts. One message.'],
        [2, 3, 'Same words. Two messages.'],
        [3, 1, 'Your Wi‑Fi drops. Does Sam get two texts?'],
      ]) {
        await hit(p.locator(`.a${n} label.go`));
        assert.equal(await at(), next);
        assert.equal((await p.locator(`.f${next} h2`).innerText()).trim(), h2);
        assert(await visible(`.f${next}`));
      }
      assert(await visible('.sam.s1').then((v) => !v), 'back to no bubbles');
      const form = p.locator('[data-paste]');
      assert.equal(await form.getAttribute('action'), 'try/');
      assert.equal(await form.getAttribute('method'), 'get');
    } finally {
      await ctx.close();
    }
  });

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
        [700, 900],
        [600, 900],
      ];
  await step(
    `the first screen fits ${SIZES.map((s) => s.join('×')).join(', ')} in light and dark`,
    async () => {
      for (const scheme of ['light', 'dark']) {
        const ctx = await fresh({ colorScheme: scheme, reducedMotion: 'reduce' });
        try {
          const p = await ctx.newPage();
          for (const [width, height] of SIZES) {
            await p.setViewportSize({ width, height });
            await p.goto(base + '/');
            for (const n of [1, 2, 3]) {
              const where = `${width}×${height} ${scheme}, moment ${n}`;
              const r = await p.evaluate(() => {
                const box = (s) => document.querySelector(s)?.getBoundingClientRect();
                const go = [...document.querySelectorAll('.cut .go')].find((b) => b.offsetWidth);
                // the words themselves (each line of the headline and the sentence), and the box
                const words = [box('.field')];
                const walk = document.createTreeWalker(
                  document.querySelector('.lede'),
                  NodeFilter.SHOW_TEXT,
                );
                while (walk.nextNode()) {
                  if (!walk.currentNode.textContent.trim()) continue;
                  const range = document.createRange();
                  range.selectNodeContents(walk.currentNode);
                  words.push(...range.getClientRects());
                }
                const overlaps = [...document.querySelectorAll('.cut .tag, .cut .sam')]
                  .filter((t) => t.offsetWidth)
                  .map((t) => t.getBoundingClientRect())
                  .filter((t) =>
                    words.some(
                      (w) =>
                        t.left < w.right &&
                        t.right > w.left &&
                        t.top < w.bottom &&
                        t.bottom > w.top,
                    ),
                  ).length;
                const out = [...document.querySelectorAll('.cut *')]
                  .filter((el) => el.offsetWidth && !el.closest('.fig'))
                  .filter((el) => {
                    const b = el.getBoundingClientRect();
                    return b.left < -1 || b.right > innerWidth + 1;
                  })
                  .map((el) => el.className || el.tagName);
                const tags = [...document.querySelectorAll('.cut .tag, .cut .sam')]
                  .filter((t) => t.offsetWidth)
                  .map((t) => t.getBoundingClientRect())
                  .filter((t) => t.left < 0 || t.right > innerWidth).length;
                const small = [
                  ...document.querySelectorAll('.cut :is(p, h1, h2, a, button, code, span, b)'),
                ]
                  .filter((el) => el.offsetWidth && el.textContent.trim())
                  .map((el) => parseFloat(getComputedStyle(el).fontSize))
                  .filter((s) => s < 8.5).length;
                const wrapped = [
                  ...document.querySelectorAll('.cut .go, .field button, .top nav a'),
                ]
                  .filter((el) => el.offsetWidth)
                  .filter(
                    (el) => el.getClientRects().length > 1 || el.scrollWidth > el.clientWidth + 1,
                  ).length;
                const g = go.getBoundingClientRect();
                return {
                  sideways: document.documentElement.scrollWidth > innerWidth,
                  go: [g.top, g.bottom, g.height],
                  overlaps,
                  out,
                  tags,
                  small,
                  wrapped,
                  fieldButton: box('.field button').height,
                };
              });
              assert(!r.sideways, `${where}: the page scrolls sideways`);
              assert.deepEqual(r.out, [], `${where}: outside the window`);
              assert.equal(r.tags, 0, `${where}: a pin or bubble is cut off`);
              assert.equal(r.overlaps, 0, `${where}: a pin or bubble covers the words`);
              assert.equal(r.small, 0, `${where}: text under 8.5px`);
              assert.equal(r.wrapped, 0, `${where}: a control's label wraps or is cut`);
              assert(r.go[2] >= 44, `${where}: the demo's button is ${r.go[2]}px tall`);
              if (n === 1)
                assert(
                  r.go[0] >= 0 && r.go[1] <= height,
                  `${where}: Send is below the first screen`,
                );
              if (device.hasTouch) assert(r.fieldButton >= 44, `${where}: Explore is too small`);
              if (n < 3) await hit(p.locator(`.a${n} .go`));
            }
          }
        } finally {
          await ctx.close();
        }
      }
    },
  );
}
