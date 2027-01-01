// The built-in Snake map's first question, in the browser: guess, watch the move, swap the checks, open the real
// lines and come back, by keyboard or touch, with and without motion. GitHub and counters are mocked by smoke-web.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PINNED } from '../test/fixtures/snake-pinned.mjs';

const FEATURED = JSON.parse(
  fs.readFileSync(new URL('../src/atlas-featured.json', import.meta.url), 'utf8'),
);
export const SNAKE = 'HungryTurtleCode/multiplayerSnake';

const headOf = (p) => FEATURED[SNAKE].facts.heads.find((h) => h.p === p)?.head ?? '';

/** a server file exactly as it is at the pinned commit: the head the map keeps, then the rest */
export const pinnedText = (p) => `${headOf(p)}\n${PINNED[p].after.join('\n')}`;

/** the project's files as GitHub would send them: the two server files in full, the rest as the map keeps them */
export function snakeFiles() {
  return Object.fromEntries(
    FEATURED[SNAKE].facts.files.map(({ p }) => [p, PINNED[p] ? pinnedText(p) : headOf(p)]),
  );
}

// Which phases the card passed through since the last call, read from its data-phase. The page's own clock times them
// too: from the press that started it (its click, as the browser stamped it) to `done`.
const watchPhases = (page) =>
  page.evaluate(() => {
    window.__sqPhases = [];
    window.__sqPressed = window.__sqDone = null;
    const card = document.querySelector('.snake-q');
    card.addEventListener('click', (e) => (window.__sqPressed = e.timeStamp), {
      capture: true,
      once: true,
    });
    const log = () => {
      window.__sqPhases.push(card.dataset.phase);
      if (card.dataset.phase === 'done') window.__sqDone ??= performance.now();
    };
    window.__sqWatch?.disconnect();
    window.__sqWatch = new MutationObserver(log);
    window.__sqWatch.observe(card, { attributes: true, attributeFilter: ['data-phase'] });
  });
const phases = (page) => page.evaluate(() => window.__sqPhases);
const settled = (page) =>
  page.waitForFunction(() => document.querySelector('.snake-q')?.dataset.phase === 'done');

export async function checkSnakeChallenge({ page, device, step, base, counted, shots }) {
  const touch = device.hasTouch;
  // where the page that the puzzle is first played on started, in what was counted
  let fromLoad = 0;
  const url = `${base}/try/?repo=${SNAKE}&from=home`;
  const card = page.locator('.snake-q');
  const press = async (name) => {
    const el = card.getByRole('button', { name, exact: true });
    if (touch) await el.tap();
    else await el.press('Enter');
  };
  const focused = (selector) =>
    page.waitForFunction((s) => document.activeElement?.matches(s), selector, { timeout: 5000 });
  const result = () => card.locator('#sq-status').textContent();
  const snap = async (name) => {
    if (shots)
      await page.screenshot({ path: `${shots}/${touch ? 'phone' : 'desktop'}-${name}.png` });
  };
  const counts = () =>
    counted
      .filter(Boolean)
      .map((b) => JSON.parse(b))
      // (opening a built-in project counts as a repo, as it always has: only a question's counts matter here)
      .filter((e) => e.ev !== 'repo' && /project-|snake/i.test(`${e.ev} ${e.detail}`));
  // The puzzle's own counts, as their fixed details, since `from`. Each body may hold only the event, one of the four
  // fixed details, where the visit came from and the kind of device: never the guess, the answer, the project,
  // a file or a line.
  const snakeCounts = (from = 0) =>
    counted
      .slice(from)
      .filter(Boolean)
      // (opening a built-in project counts it by name as a repo, as it always has: not the puzzle's)
      .filter((b) => JSON.parse(b).ev !== 'repo' && /snake/i.test(JSON.parse(b).detail || ''))
      .map((b) => {
        const e = JSON.parse(b);
        assert.deepEqual(Object.keys(e).sort(), ['detail', 'dev', 'ev', 'ref'], b);
        assert.equal(e.ev, 'click', b);
        assert.doesNotMatch(
          b,
          /multiplayer|HungryTurtle|game\.js|server\.js|Player|Draw|right|wrong|not quite|\b(59|65|69|71|79)\b/i,
        );
        return e.detail;
      });
  // (a count leaves the page as it happens: give it a moment to be seen)
  const countsSettle = () => page.waitForTimeout(300);
  const closeDrawer = async (back) => {
    if (touch) await page.locator('.drawer .dr-x').tap();
    else await page.keyboard.press('Escape');
    await page.locator('.drawer').waitFor({ state: 'hidden' });
    if (!touch) await focused(back);
  };

  await step(
    'the Snake map opens on its question: two players, one wall, three answers',
    async () => {
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      await page.goto(`${base}/try/`);
      await page.evaluate(() => localStorage.removeItem('bento.coach.atlas'));
      const before = counts().length;
      fromLoad = counted.length;
      await page.goto(url);
      await card.waitFor();
      assert.equal(
        await card.locator('h2').innerText(),
        'Both hit the wall on the same move. Who wins?',
      );
      const answers = card.locator('.sq-options button');
      assert.deepEqual(await answers.allTextContents(), ['1Player 1', '2Player 2', 'Draw']);
      assert.match(await card.locator('.sq-board').getAttribute('aria-label'), /x = 0.*x = −1/);
      // both players are drawn, on their own rows, against the same wall, with their own look
      const rows = await card.locator('.sq-row').evaluateAll((rs) =>
        rs.map((r) => {
          const head = r.querySelector('.sq-head');
          const s = getComputedStyle(head);
          const b = head.getBoundingClientRect();
          return {
            top: b.top,
            left: Math.round(b.left),
            image: s.backgroundImage,
            n: head.textContent,
          };
        }),
      );
      assert.equal(rows.length, 2);
      assert(rows[1].top - rows[0].top >= 20, 'one row each');
      assert.equal(rows[0].left, rows[1].left, 'both heads at the same x');
      assert.notEqual(rows[0].image, rows[1].image, 'Player 2 is striped, not just another colour');
      assert.deepEqual([rows[0].n, rows[1].n], ['1', '2']);
      // the question, the picture and every answer fit on the first screen, above the ask box
      const fit = await page.evaluate(() => {
        const q = document.querySelector('.snake-q');
        const last = [...q.querySelectorAll('.sq-options button')].pop().getBoundingClientRect();
        const ask = document
          .querySelector('.askbar, .ask-bar, #atlas-ask')
          ?.getBoundingClientRect();
        const floor = Math.min(
          innerHeight,
          ask && ask.top > innerHeight / 2 ? ask.top : innerHeight,
        );
        return {
          top: q.getBoundingClientRect().top,
          bottom: last.bottom,
          floor,
          wide:
            q.scrollWidth <= q.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth,
        };
      });
      assert(
        fit.top >= 0 && fit.bottom <= fit.floor,
        `the answers end at ${fit.bottom}, below ${fit.floor}`,
      );
      assert(fit.wide, 'nothing sideways');
      // it's the map's first question: no imported-project question, no map tips over it, and the map follows
      assert.equal(await page.locator('.project-question').count(), 0);
      assert.equal(await page.locator('.coach-tip').count(), 0);
      await page
        .locator(touch ? '#sec-how' : '.bigpic')
        .first()
        .waitFor({ state: 'attached' });
      // only that the card came into view, once: no project question, nothing about the project
      await page.waitForFunction(() => document.querySelector('.snake-q'));
      for (let i = 0; i < 30 && !snakeCounts(fromLoad).length; i++) await page.waitForTimeout(100);
      await countsSettle();
      assert.deepEqual(
        counts()
          .slice(before)
          .map((e) => e.detail),
        ['try:snake-view'],
        'only the view counted for opening it',
      );
      await snap('1-ask');
    },
  );

  await step('a guess plays the move, then the real order: Player 2 wins unchecked', async () => {
    await watchPhases(page);
    await press('Draw');
    if (!touch) await focused('.sq-feedback');
    // both snakes leave the board on the same move
    // (it has begun, or is already past: the move lasts 0.66 s, and a busy runner could look too late and wait forever)
    await page.waitForFunction(() => window.__sqPhases.includes('move'));
    await page.waitForTimeout(700);
    const heads = await card
      .locator('.sq-head')
      .evaluateAll((hs) => hs.map((h) => Math.round(h.getBoundingClientRect().left)));
    const wall = await card.locator('.sq-wall').evaluate((w) => w.getBoundingClientRect().left);
    assert(heads[0] === heads[1] && heads[0] < wall, `both heads past the wall: ${heads}, ${wall}`);
    await snap('2-move');
    await settled(page);
    // What a person waits: press to answer, 1860 ms by design. Timed in the page, because this script's own round trips
    // (the tap, two waits, two measurements) took over a second of the old 3500 ms on a busy runner.
    const took = Math.round(await page.evaluate(() => window.__sqDone - window.__sqPressed));
    assert(took > 0 && took < 2800, `the reveal took ${took} ms`);
    assert.deepEqual(await phases(page), ['start', 'move', 'c0', 'c1', 'c2', 'done']);
    assert.match(
      await result(),
      /^Player 2 wins\. .*checks Player 1 first.*Player 2 is never checked\.$/,
    );
    assert.equal(await card.locator('.sq-guess strong').innerText(), 'Draw');
    assert.match(await card.locator('.sq-guess').innerText(), /Not quite/);
    const order = card.locator('.sq-checks li');
    assert.match(
      await order.nth(0).innerText(),
      /Player 1 off the board\?[\s\S]*Yes · Player 2 wins/,
    );
    assert.match(await order.nth(1).innerText(), /Player 2 off the board\?[\s\S]*Never asked/);
    assert.match(
      await card.locator('.sq-ch-h').innerText(),
      /The server’s order\s*game\.js 65, 69/,
    );
    assert.equal(
      await card.locator('.sq-tag').count(),
      0,
      'the real order is never tagged what-if',
    );
    assert.equal(await card.locator('.sq-row.sq-p1.sq-out').count(), 1);
    assert.equal(await card.locator('.sq-row.sq-p2.sq-unchecked.sq-won').count(), 1);
    await snap('3-reveal');
    return `${took} ms`;
  });

  await step(
    'swapping the checks makes Player 1 win, as a what-if, keeping the guess',
    async () => {
      const swap = card.locator('.sq-swap');
      await swap.scrollIntoViewIfNeeded();
      if (touch) await swap.tap();
      else await swap.press('Enter');
      await settled(page);
      assert.match(
        await result(),
        /^What ifPlayer 1 wins\. Checked first, Player 2 is out.*The real code still checks Player 1 first\.$/,
      );
      assert.equal(await swap.textContent(), '⇅ Back to the real order');
      if (!touch) await focused('.sq-swap');
      assert.match(await card.locator('.sq-ch-h').innerText(), /What if\s*Made-up order/i);
      assert.doesNotMatch(await card.locator('.sq-ch-h').innerText(), /game\.js/);
      assert.match(
        await card.locator('.sq-checks li').first().innerText(),
        /Player 2 off the board/,
      );
      assert.equal(await card.locator('.sq-guess strong').innerText(), 'Draw', 'the guess stays');
      assert.equal(await card.locator('.sq-guess .sq-not, .sq-guess .sq-right').count(), 0);
      const dashed = await card
        .locator('.sq-checks')
        .evaluate((el) => getComputedStyle(el).borderTopStyle);
      assert.equal(dashed, 'dashed');
      await snap('4-whatif');
    },
  );

  await step('the real lines open from the what-if, unchanged, and focus comes back', async () => {
    const source = card.getByRole('button', {
      name: 'See the real code: lines 59–71 in server/game.js',
    });
    await page.waitForFunction(() => !document.querySelector('.sq-source[aria-disabled]'), null, {
      timeout: 15000,
    });
    if (touch) await source.tap();
    else await source.press('Enter');
    const marks = page.locator('.drawer .cm-hl-step, .drawer .cm-hl-link');
    await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
    assert.equal(await page.locator('.drawer .dr-path').innerText(), 'server/game.js');
    const lit = (await marks.allTextContents()).map((l) => l.trimEnd());
    assert.deepEqual(lit, SOURCES_LOOP, 'all of lines 59–71, the real order');
    assert.equal(await page.locator('.drawer .pq-stale').count(), 0);
    // the line past the map's 70-line head is the file's own
    assert(await page.locator('.drawer .cm-line', { hasText: 'return 1;' }).count());
    // where it all fits, all of it is in view; where it doesn't, Player 1's check and its return 2 are
    const seen = await codeInView(page);
    if (!touch) assert.deepEqual(seen.lines, LINES_59_71, JSON.stringify(seen));
    assert(seen.return2, `return 2 is in the code's view: ${JSON.stringify(seen)}`);
    await snap('5-source');
    await closeDrawer('.sq-source');
    assert.match(await result(), /^What ifPlayer 1 wins/, 'still the what-if after the code');
    const winner = card.getByRole('button', {
      name: 'Where the winner is sent: lines 79–86 in server/server.js',
    });
    if (touch) await winner.tap();
    else await winner.press('Enter');
    await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
    assert.equal(await page.locator('.drawer .dr-path').innerText(), 'server/server.js');
    assert.match(
      await page.locator('.drawer .cm-hl-step').innerText(),
      /const winner = gameLoop\(state\[roomName\]\);/,
    );
    await closeDrawer('.sq-more .sq-link');
  });

  await step(
    'back to the real order, and quick presses always settle on the last one',
    async () => {
      const swap = card.locator('.sq-swap');
      if (touch) await swap.tap();
      else await swap.press('Enter');
      await settled(page);
      assert.match(await result(), /^Player 2 wins\./);
      // five swaps and a replay as fast as they come: a what-if, Player 1
      for (let i = 0; i < 5; i++) await swap.dispatchEvent('click');
      await card.locator('.sq-replay').dispatchEvent('click');
      await settled(page);
      assert.match(await result(), /^What ifPlayer 1 wins/);
      // a replay on the what-if moves both players again, then runs the made-up order, keeping the guess,
      // and pressing it again mid-move starts it over cleanly
      await watchPhases(page);
      const replayed = card.getByRole('button', { name: 'Replay the move' });
      if (touch) await replayed.tap();
      else await replayed.press('Enter');
      await page.waitForFunction(() => document.querySelector('.snake-q').dataset.phase === 'move');
      if (touch) await replayed.tap();
      else await replayed.press('Enter');
      await settled(page);
      assert.deepEqual(await phases(page), [
        'start',
        'move',
        'start',
        'move',
        'c0',
        'c1',
        'c2',
        'done',
      ]);
      assert.match(await result(), /^What ifPlayer 1 wins/);
      assert.equal(await card.locator('.sq-guess strong').innerText(), 'Draw', 'the guess stays');
      assert.match(
        await card.locator('.sq-checks li.sq-hit').innerText(),
        /Player 2 off the board/,
      );
      if (!touch) await focused('.sq-replay');
      await page.waitForTimeout(1500);
      assert.equal(
        await card.getAttribute('data-phase'),
        'done',
        'no late step from an earlier run',
      );
      assert.equal(await card.locator('.sq-checks li.sq-hit').count(), 1);
      if (touch) await swap.tap();
      else await swap.press('Enter');
      await settled(page);
      assert.match(await result(), /^Player 2 wins\./);
      // a replay plays the move again
      await watchPhases(page);
      const replay = card.getByRole('button', { name: 'Replay the move' });
      if (touch) await replay.tap();
      else await replay.press('Enter');
      await settled(page);
      assert.deepEqual(await phases(page), ['start', 'move', 'c0', 'c1', 'c2', 'done']);
      if (!touch) await focused('.sq-replay');
    },
  );

  await step('start over asks again', async () => {
    const again = card.getByRole('button', { name: 'Start over' });
    if (touch) await again.tap();
    else await again.press('Enter');
    await card.locator('.sq-options').waitFor();
    if (!touch) await focused('.sq-options button');
    assert.equal(await card.locator('.sq-checks, .sq-feedback').count(), 0);
    assert.equal(await card.locator('.sq-head .sq-mark').count(), 0);
  });

  await step('with reduced motion and dark colours the answer shows at once', async () => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      await watchPhases(page);
      await press('Player 2');
      assert.equal(await card.getAttribute('data-phase'), 'done');
      assert.deepEqual(await phases(page), ['done']);
      assert.match(await card.locator('.sq-guess').innerText(), /Right/);
      assert.match(await result(), /^Player 2 wins\./);
      const moving = await card
        .locator('.sq-snake')
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration);
      assert.equal(moving, '0s');
      if (!touch) await focused('.sq-feedback');
      const swap = card.locator('.sq-swap');
      if (touch) await swap.tap();
      else await swap.press('Enter');
      assert.match(await result(), /^What ifPlayer 1 wins/);
      // a replay shows the answer at once too, still the what-if
      await watchPhases(page);
      const replay = card.getByRole('button', { name: 'Replay the move' });
      if (touch) await replay.tap();
      else await replay.press('Enter');
      assert.equal(await card.getAttribute('data-phase'), 'done');
      assert.deepEqual(await phases(page), []);
      assert.match(await result(), /^What ifPlayer 1 wins/);
      if (!touch) await focused('.sq-replay');
      await snap('6-dark-whatif');
      // all of it on one page load: two guesses, swaps back and forth, replays, a start over and both real-code
      // links, opened and closed more than once, counted each kind once, in the order first done
      await countsSettle();
      assert.deepEqual(snakeCounts(fromLoad), [
        'try:snake-view',
        'try:snake-guess',
        'try:snake-swap',
        'try:snake-source',
      ]);
    } finally {
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    }
  });

  await step(
    'it comes back after a reload, from older saved maps too, and only for the built-in one',
    async () => {
      const stored = (edit) =>
        page.evaluate(
          ([key, edit]) =>
            new Promise((resolve, reject) => {
              const req = indexedDB.open('bento-web', 1);
              req.onerror = () => reject(req.error);
              req.onsuccess = () => {
                const store = req.result
                  .transaction('projects', 'readwrite')
                  .objectStore('projects');
                const get = store.get(key);
                get.onsuccess = () => {
                  const row = get.result;
                  if (!row) return resolve(null);
                  if (edit === 'old') delete row.featured;
                  if (edit === 'fresh') {
                    delete row.featured;
                    row.facts = { ...row.facts, analyzedAt: row.facts.analyzedAt + 1 };
                  }
                  const put = store.put(row, key);
                  put.onsuccess = () => resolve({ featured: row.featured ?? null });
                };
              };
            }),
          [SNAKE, edit],
        );
      const since = counts().length;
      // saved by this version, once its code is in: marked built in
      let saved = null;
      for (let i = 0; i < 50 && !saved?.featured; i++) {
        saved = await stored(null);
        if (!saved?.featured) await page.waitForTimeout(100);
      }
      assert.deepEqual(saved, { featured: true });
      // (a new page each time, so only the saved copy can bring it back; the older save reopens from the list of
      // recent projects on a computer)
      for (const edit of [null, 'old']) {
        await stored(edit);
        // (without the project's own address: that would open it again by itself)
        await page.evaluate(() => history.replaceState(history.state, '', location.pathname));
        await page.reload();
        // (the reload opens /try/ on Explore: its first loads, a shelf's search and Python's worker, finish before
        // this page is left, or WebKit reports them cut short as errors of the page)
        await page.locator('.ex-start button').first().waitFor();
        await page.waitForLoadState('networkidle');
        if (edit === 'old' && !touch)
          await page
            .locator('.side')
            .getByText('multiplayerSnake', { exact: true })
            .first()
            .click();
        else await page.goto(url);
        await card.waitFor({ timeout: 15000 });
        assert.equal(await page.locator('.project-question').count(), 0, `${edit || 'new'} save`);
      }
      // (each load that shows the card counts that it was seen again; no project question is ever counted)
      assert.deepEqual(
        counts()
          .slice(since)
          .filter((e) => /project-/.test(e.detail)),
        [],
        'no imported-project question counted for the built-in map',
      );
      assert(
        counts()
          .slice(since)
          .every((e) => !/snake/.test(e.detail) || e.detail === 'try:snake-view'),
        'reopening it only counts that it was seen',
      );
      // a fresh reading of the same project is an import, not the snapshot
      await stored('fresh');
      await page.goto(url);
      await page
        .locator(touch ? '#sec-how' : '.bigpic')
        .first()
        .waitFor();
      const fresh = counted.length;
      await page.waitForTimeout(500);
      assert.equal(await card.count(), 0, 'not on a fresh reading');
      assert.deepEqual(snakeCounts(fresh), [], 'nothing about Snake counted for a fresh reading');
      // put the snapshot back for whatever runs next
      await forget(page);
    },
  );

  if (touch)
    await step(
      'on small phones the answer, both heads, the guess and the swap fit one screen, and return 2 opens in view',
      async () => {
        const size = page.viewportSize();
        try {
          for (const [width, height] of [
            [320, 568],
            [360, 640],
            [375, 667],
          ]) {
            await page.setViewportSize({ width, height });
            await page.goto(url);
            await card.waitFor({ timeout: 15000 });
            await page.waitForFunction(
              () => !document.querySelector('.sq-source[aria-disabled]'),
              null,
              { timeout: 15000 },
            );
            await card.getByRole('button', { name: 'Draw', exact: true }).tap();
            await settled(page);
            // the question is still the card's name, for a screen reader
            assert.equal(
              await card
                .getAttribute('aria-labelledby')
                .then((id) => page.locator(`#${id}`).textContent()),
              'Both hit the wall on the same move. Who wins?',
            );
            for (const order of ['real', 'what-if']) {
              if (order === 'what-if') {
                await card.locator('.sq-swap').tap();
                await settled(page);
              }
              const at = await onScreen(page);
              const need = ['heads', 'guess', 'text', 'swap', ...(width >= 360 ? ['source'] : [])];
              for (const k of need)
                assert(
                  at[k][0] >= at.ceiling - 1 && at[k][1] <= at.floor + 1,
                  `${width}×${height} ${order}: ${k} at ${at[k]}, the screen is ${at.ceiling}–${at.floor}`,
                );
              for (const [name, h] of at.targets)
                assert(h >= 32, `${width}×${height}: ${name} is ${h}px tall`);
            }
            // the real code, from the what-if: all 13 lines marked, and the decisive return in view
            await card.locator('.sq-source').tap();
            await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
            const seen = await codeInView(page);
            assert.deepEqual(seen.unmarked, [], `${width}×${height}: all of 59–71 marked`);
            assert.equal(await page.locator('.drawer .pq-stale').count(), 0);
            assert(seen.return2, `${width}×${height}: return 2 in view: ${JSON.stringify(seen)}`);
            await page.locator('.drawer .dr-x').tap();
            await page.locator('.drawer').waitFor({ state: 'hidden' });
          }
        } finally {
          await page.setViewportSize(size);
        }
      },
    );

  await step('the other built-in projects never show it', async () => {
    const since = counted.length;
    for (const other of Object.keys(FEATURED).filter((k) => k !== SNAKE)) {
      await page.goto(`${base}/try/?repo=${other}&from=home`);
      await page
        .locator(touch ? '#sec-how' : '.bigpic')
        .first()
        .waitFor();
      assert.equal(await card.count(), 0, other);
    }
    await countsSettle();
    assert.deepEqual(snakeCounts(since), [], 'nothing about Snake counted for them');
  });

  if (!touch)
    await step(
      'switching between the computer and phone layouts counts nothing again',
      async () => {
        const size = page.viewportSize();
        try {
          await page.goto(url);
          await card.waitFor({ timeout: 15000 });
          await press('Player 1');
          await settled(page);
          await card.locator('.sq-swap').press('Enter');
          await settled(page);
          await countsSettle();
          const since = counted.length;
          for (const width of [600, 1400, 390, 1400]) {
            await page.setViewportSize({ width, height: size.height });
            // (the other layout draws the card anew: let it settle, then bring it into view)
            await page.waitForTimeout(400);
            // (really the other layout: the phone's sections, or the computer's big picture)
            await page
              .locator(width < 700 ? '#sec-how' : '.bigpic')
              .first()
              .waitFor({ state: 'attached', timeout: 15000 });
            await card.waitFor({ timeout: 15000 });
            await page.evaluate(() =>
              document.querySelector('.snake-q')?.scrollIntoView({ block: 'center' }),
            );
            await page.waitForTimeout(200);
            await card.locator('.sq-swap').dispatchEvent('click');
            await card.locator('.sq-swap').dispatchEvent('click');
          }
          await countsSettle();
          assert.deepEqual(snakeCounts(since), [], 'no second view, guess or swap');
        } finally {
          await page.setViewportSize(size);
        }
      },
    );

  await step(
    'the homepage’s Snake question opens the puzzle, counted as Snake and as an example',
    async () => {
      for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto(`${base}/`);
        const link = page.locator('.examples a[data-snake]');
        assert.equal(await link.getAttribute('href'), `try/?repo=${SNAKE}&from=home`);
        assert.equal(
          (await link.innerText()).replace(/\s+/g, ' ').trim(),
          'Snake Both players crash. Who wins?',
        );
        assert.equal(await link.getAttribute('aria-label'), 'Snake: Both players crash. Who wins?');
        assert(await link.locator('span').isVisible(), `${scheme}: the question shows`);
        const since = counted.length;
        await link.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        if (touch) await link.tap();
        else {
          await link.focus();
          await page.keyboard.press('Enter');
        }
        await card.waitFor({ timeout: 20000 });
        assert.equal(
          await card.locator('h2').innerText(),
          'Both hit the wall on the same move. Who wins?',
        );
        assert.equal(new URL(page.url()).search, '', 'the address is tidied');
        for (let i = 0; i < 30 && !snakeCounts(since).includes('try:snake-view'); i++)
          await page.waitForTimeout(100);
        await countsSettle();
        const sent = counted
          .slice(since)
          .filter(Boolean)
          .map((b) => JSON.parse(b));
        const home = sent.filter((e) => /^home-/.test(e.detail)).map((e) => e.detail);
        assert.deepEqual(home.sort(), ['home-example', 'home-snake'], `${scheme}: ${home}`);
        assert.deepEqual(
          snakeCounts(since).filter((d) => /^try:/.test(d)),
          ['try:snake-view'],
        );
        assert(
          sent
            .filter((e) => e.ev !== 'repo')
            .every((e) => !/multiplayer|HungryTurtle/i.test(JSON.stringify(e))),
          'the project is never named outside its usual repo count',
        );
        assert(!sent.some((e) => e.detail === 'try:shared'), 'not counted as a shared link');
        await snap(`7-from-home-${scheme}`);
      }
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
      // leave no saved Snake map for whatever runs next, as before these steps
      await page.waitForLoadState('networkidle');
      await forget(page);
    },
  );
}

/** delete the saved Snake map from this browser */
const forget = (page) =>
  page.evaluate(
    (key) =>
      new Promise((resolve) => {
        const req = indexedDB.open('bento-web', 1);
        req.onsuccess = () => {
          const del = req.result
            .transaction('projects', 'readwrite')
            .objectStore('projects')
            .delete(key);
          del.onsuccess = () => resolve(null);
        };
      }),
    SNAKE,
  );

const LINES_59_71 = Array.from({ length: 13 }, (_, i) => 59 + i);

// Where the card's parts are, between the sticky header above and the ask bar below.
const onScreen = (page) =>
  page.evaluate(() => {
    const q = document.querySelector('.snake-q');
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return [Math.round(b.top), Math.round(b.bottom)];
    };
    const pinned = (el) => {
      for (; el && el !== document.body; el = el.parentElement)
        if (/fixed|sticky/.test(getComputedStyle(el).position)) return el;
      return null;
    };
    const top = pinned(document.elementFromPoint(innerWidth / 2, 4));
    const ask = pinned(document.getElementById('atlas-ask'));
    const heads = [...q.querySelectorAll('.sq-head')].map(box);
    return {
      ceiling: top ? Math.round(top.getBoundingClientRect().bottom) : 0,
      floor: ask ? Math.round(ask.getBoundingClientRect().top) : innerHeight,
      heads: [Math.min(...heads.map((h) => h[0])), Math.max(...heads.map((h) => h[1]))],
      guess: box(q.querySelector('.sq-guess')),
      text: box(q.querySelector('#sq-status')),
      swap: box(q.querySelector('.sq-swap')),
      source: box(q.querySelector('.sq-source')),
      targets: [...q.querySelectorAll('.sq-tools button, .sq-source')].map((b) => [
        b.getAttribute('aria-label') || b.textContent,
        Math.round(b.getBoundingClientRect().height),
      ]),
    };
  });

// Which of game.js 59–71 are wholly in the code's view (above the drawer's ask box), once what's painted settles:
// the sheet has stopped moving and the same picture has been painted on several frames in a row. (Two samples a
// moment apart aren't enough: a busy browser can paint nothing in between, before the editor has measured its lines.)
// `return2` is the decisive line as a person sees it: in the code's view, on the screen, and not covered.
async function codeInView(page) {
  const seen = await page.evaluate(async () => {
    const STILL_FRAMES = 4;
    const WAIT_MS = 10000;
    const sample = () => {
      const sc = document.querySelector('.drawer .cm-scroller');
      if (!sc) return { code: false };
      const b = sc.getBoundingClientRect();
      const ask = document.querySelector('.drawer .dr-ask')?.getBoundingClientRect();
      const bottom = Math.min(b.bottom, ask && ask.top > b.top ? ask.top : b.bottom);
      const inView = (r) => r.top >= b.top - 1 && r.bottom <= bottom + 1;
      const lines = [...document.querySelectorAll('.drawer .cm-lineNumbers .cm-gutterElement')]
        .filter((g) => /^\d+$/.test(g.textContent.trim()) && inView(g.getBoundingClientRect()))
        .map((g) => Number(g.textContent.trim()))
        .filter((n) => n >= 59 && n <= 71);
      const ret = [...document.querySelectorAll('.drawer .cm-line')].find(
        (l) => l.textContent.trim() === 'return 2;',
      );
      const r = ret?.getBoundingClientRect();
      // (what a finger or the eye finds at the start of its text is that line, not the sheet's top or ask box)
      const hit =
        r &&
        document
          .elementFromPoint(r.left + Math.min(40, r.width / 2), (r.top + r.bottom) / 2)
          ?.closest('.cm-line') === ret;
      return {
        lines,
        return2: !!r && inView(r) && r.top >= 0 && r.bottom <= innerHeight && hit,
        // (each of 59–71 on screen is marked: the line that starts where its number is)
        unmarked: [...document.querySelectorAll('.drawer .cm-lineNumbers .cm-gutterElement')]
          .filter((g) => +g.textContent >= 59 && +g.textContent <= 71)
          .filter((g) => {
            const t = g.getBoundingClientRect().top;
            const line = [...document.querySelectorAll('.drawer .cm-line')].find(
              (l) => Math.abs(l.getBoundingClientRect().top - t) < 2,
            );
            return !line?.matches('.cm-hl-step, .cm-hl-link');
          })
          .map((g) => +g.textContent),
        view: [Math.round(b.top), Math.round(bottom)],
        at: r ? [Math.round(r.top), Math.round(r.bottom)] : null,
        screen: innerHeight,
      };
    };
    // an animation that moves the code: on the code box or anything around it, still running, and one that ends
    const moving = () => {
      for (let el = document.querySelector('.drawer .cm-scroller'); el; el = el.parentElement)
        if (
          el
            .getAnimations()
            .some(
              (a) => a.playState === 'running' && isFinite(a.effect?.getComputedTiming().endTime),
            )
        )
          return true;
      return false;
    };
    const start = performance.now();
    let last = '';
    let still = 0;
    let now = sample();
    while (performance.now() - start < WAIT_MS) {
      await new Promise(requestAnimationFrame);
      now = sample();
      const same = JSON.stringify(now) === last;
      last = JSON.stringify(now);
      still = same && now.code !== false && !moving() ? still + 1 : 0;
      if (still >= STILL_FRAMES) return { ...now, settled: true };
    }
    return { ...now, settled: false, moving: moving() };
  });
  assert(seen.settled, `the code settles on screen: ${JSON.stringify(seen)}`);
  delete seen.settled;
  return seen;
}

const SOURCES_LOOP = PINNED['server/game.js']
  ? (() => {
      const lines = pinnedText('server/game.js').split('\n').slice(58, 71);
      return lines.map((l) => l.trimEnd());
    })()
  : [];

// The code editor is a script of its own, and on a slow phone it can come seconds after the file's text. Whatever
// order they come in, the cited lines open in view, by keyboard or touch: never at line 1, never moved again by
// an unrelated change, and never scrolled after the drawer, its tab or its file has gone.
export async function checkLateEditor({ context, device, step, base }) {
  const touch = device.hasTouch;
  const EDITOR = /\/try\/assets\/Editor-[^/]*\.js$/;
  const tap = (el) => (touch ? el.tap() : el.press('Enter'));
  // a fresh page on the Snake question, answered, its editor held back until `letGo`
  const answered = async (run) => {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    let held = 0;
    await page.route(EDITOR, async (route) => {
      held++;
      await gate;
      await route.continue();
    });
    const loaded = page.waitForResponse(EDITOR, { timeout: 30000 });
    loaded.catch(() => {});
    try {
      await page.goto(`${base}/try/?repo=${SNAKE}&from=home`);
      const card = page.locator('.snake-q');
      await card.waitFor();
      await tap(card.getByRole('button', { name: 'Draw', exact: true }));
      await page.waitForFunction(
        () => document.querySelector('.snake-q')?.dataset.phase === 'done',
      );
      const source = card.getByRole('button', {
        name: 'See the real code: lines 59–71 in server/game.js',
      });
      await page.waitForFunction(() => !document.querySelector('.sq-source[aria-disabled]'), null, {
        timeout: 15000,
      });
      const pending = async () => {
        await source.scrollIntoViewIfNeeded();
        await tap(source);
        await page.locator('.drawer .ed-wait').waitFor({ timeout: 10000 });
        assert(held >= 1, 'the editor was asked for, and is held back');
        assert.equal(await page.locator('.drawer .cm-editor').count(), 0);
      };
      const letGo = async () => {
        release();
        await loaded;
      };
      const close = async () => {
        if (touch) await page.locator('.drawer .dr-x').tap();
        else await page.keyboard.press('Escape');
        await page.locator('.drawer').waitFor({ state: 'hidden' });
        if (!touch)
          await page.waitForFunction(() => document.activeElement?.matches('.sq-source'), null, {
            timeout: 5000,
          });
      };
      const inView = async () => {
        await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
        const seen = await codeInView(page);
        if (!touch) assert.deepEqual(seen.lines, LINES_59_71, JSON.stringify(seen));
        assert(seen.return2, `return 2 is in the code's view: ${JSON.stringify(seen)}`);
        assert.deepEqual(seen.unmarked, [], JSON.stringify(seen));
        return seen;
      };
      // what's focused and where the page is, to see nothing moves them
      const still = () =>
        page.evaluate(() => {
          window.__lateFocus ??= document.activeElement;
          return {
            focus: document.activeElement === window.__lateFocus,
            y: Math.round(scrollY),
            code: Math.round(document.querySelector('.drawer .cm-scroller')?.scrollTop ?? -1),
          };
        });
      await run({ page, card, source, pending, letGo, close, inView, still });
      assert.deepEqual(errors, []);
    } finally {
      release();
      await page.close();
    }
  };

  await step('the editor late, after the code: the cited lines still open in view', () =>
    answered(async ({ page, pending, letGo, close, inView, still }) => {
      await pending();
      // (longer than any wait for the editor there used to be)
      await page.waitForTimeout(2600);
      await page.evaluate(() => (window.__lateFocus = document.activeElement));
      const before = await still();
      await letGo();
      const seen = await inView();
      const after = await still();
      assert(after.focus, 'focus stays where it was');
      // (behind an open drawer, WebKit on a phone moves the page a little on its own, editor late or not)
      if (!touch) assert.equal(after.y, before.y, 'the page itself never moves');
      // the person scrolls the code away, then types a question: the lines aren't brought back
      await page.waitForTimeout(400);
      await page.evaluate(() => {
        const sc = document.querySelector('.drawer .cm-scroller');
        sc.dispatchEvent(new Event('pointerdown'));
        sc.scrollTop = 0;
      });
      await page.locator('.drawer .dr-ask input').fill('why');
      await page.waitForTimeout(800);
      assert.equal((await still()).code, 0, 'a scroll of the code is left alone');
      await page.locator('.drawer .dr-ask input').fill('');
      await close();
      return `in view at ${seen.view.join('–')}`;
    }),
  );

  await step('closed before the editor came: nothing moves, and it opens in view again', () =>
    answered(async ({ page, source, pending, letGo, close, inView, still }) => {
      await pending();
      await close();
      await page.evaluate(() => (window.__lateFocus = document.activeElement));
      const before = await still();
      await letGo();
      await page.waitForTimeout(1200);
      const after = await still();
      assert.equal(await page.locator('.drawer').count(), 0);
      assert(after.focus, 'focus stays where it went back to');
      assert.equal(after.y, before.y, 'the page itself never moves');
      // reopened, with the editor in by now
      await tap(source);
      await inView();
      await close();
    }),
  );

  await step(
    'the About tab while the editor comes: nothing on it moves, then Code is in view',
    () =>
      answered(async ({ page, pending, letGo, close, inView, still }) => {
        await pending();
        await tap(page.locator('.drawer').getByRole('tab', { name: 'About' }));
        await page.locator('.drawer .dr-rel').waitFor();
        const before = await still();
        await letGo();
        await page.waitForTimeout(800);
        assert.equal(await page.locator('.drawer .cm-editor').count(), 0, 'no code on About');
        assert.equal((await still()).y, before.y, 'the page itself never moves');
        await tap(page.locator('.drawer').getByRole('tab', { name: /^Code/ }));
        await inView();
        await close();
      }),
  );

  await step('another file while the editor comes: it opens at its own top, nothing lit', () =>
    answered(async ({ page, pending, letGo }) => {
      await pending();
      await tap(page.locator('.drawer').getByRole('tab', { name: 'About' }));
      await tap(page.locator('.drawer .dr-rel .rel', { hasText: 'server' }).last());
      await page.locator('.drawer .dr-path', { hasText: 'server/server.js' }).waitFor();
      await letGo();
      // (a phone opens a file that others use on its About tab)
      if (touch) await tap(page.locator('.drawer').getByRole('tab', { name: /^Code/ }));
      await page.locator('.drawer .cm-editor').waitFor({ timeout: 10000 });
      await page.waitForTimeout(800);
      assert.equal(await page.locator('.drawer .cm-hl-step, .drawer .cm-hl-link').count(), 0);
      assert.equal(
        await page.locator('.drawer .cm-scroller').evaluate((sc) => sc.scrollTop),
        0,
        'the other file opens at its top',
      );
    }),
  );
}
