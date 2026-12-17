// Run inside the web smoke test's disposable profile, with stub GitHub and intercepted counters.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { changeById, changes } from '../src/atlas/changeChallenges.js';

// Read or age only the return windows. Leave reader caches and the
// rest of this profile alone. Wait for commit before opening another tab.
export const returnStateFor =
  (page) =>
  ({ reset = false, days = 0 } = {}) =>
    page.evaluate(
      ({ reset, days }) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('bento-returns', 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('windows', 'readwrite');
            const store = tx.objectStore('windows');
            const read = store.get('web');
            read.onsuccess = () => {
              if (reset) store.delete('web');
              else if (days) {
                const state = { ...read.result };
                if (Number.isInteger(state.visit)) state.visit -= days;
                for (const key of ['merge', 'checkout']) {
                  const entry = state[key];
                  if (Number.isInteger(entry?.day))
                    state[key] = { ...entry, day: entry.day - days };
                }
                store.put(state, 'web');
              }
            };
            tx.oncomplete = () => resolve(read.result);
            tx.onabort = () => reject(tx.error);
            db.close();
          };
        }),
      { reset, days },
    );

export async function checkQuizJourney({
  page,
  device,
  step,
  root,
  base,
  counted,
  countedAction,
  asked,
}) {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const link = readme.match(/href="(https:\/\/takeitapart\.app\/try\/\?[^"]*challenge=1)"/);
  const challenge = link?.[1].replaceAll('&amp;', '&').replace('https://takeitapart.app', base);
  const example = `${base}/try/?repo=lhz56/bento/pull/3&from=readme`;
  const click = (sel) => {
    const target = page.locator(sel).first();
    return device.hasTouch ? target.tap() : target.click();
  };
  const waitFor = (sel) => page.locator(sel).first().waitFor({ timeout: 12000 });
  const choose = '.crash-choices button';
  const own = '.after-options button:first-child';
  const follow = '.after-options button:last-child';
  const input = page.locator('.after-input input');
  const events = (start) =>
    counted
      .slice(start)
      .filter(Boolean)
      .map((body) => JSON.parse(body).detail);
  const clearSolved = () =>
    page.evaluate(() => {
      for (const key of Object.keys(localStorage))
        if (key === 'bento.changes.solved' || key.startsWith('bento.changes.solved.'))
          localStorage.removeItem(key);
    });
  const returnState = returnStateFor(page);
  const copyChallenge = async () => {
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }),
    );
    await click('.change-share > button');
    await click('.change-share .pull-copy button');
    await waitFor('.change-share .pull-copy button:text-is("Copied")');
    return new URL(await page.evaluate(() => window.__copiedByTest));
  };

  await step(
    'the README challenge opens before the downloads and leads to a real project map',
    async () => {
      assert(
        link && link.index < readme.indexOf('releases/latest/download'),
        'missing challenge above downloads',
      );
      const before = asked.length;
      const start = counted.length;
      await page.evaluate(() => {
        for (const key of ['bento.web.readme', 'bento.web.seen', 'bento.web.ai', 'bento.following'])
          localStorage.removeItem(key);
      });
      await page.goto(challenge);
      await waitFor(choose);
      assert.equal(await page.locator('.guide-card, .after-answer').count(), 0);
      assert.match(await page.locator(choose).last().innerText(), /lesson\.tests\.cases/);
      await click(choose);
      await waitFor('.crash-choices .retry');
      assert.equal(await page.locator('.after-answer').count(), 0);
      await click(choose + ':last-child');
      await waitFor('.crash-fix mark');
      assert.equal(await page.locator('.crash-fix mark').innerText(), '?');
      await click(own);
      await waitFor('.after-input input:focus');
      for (const value of ['https://wrong.example/demo/project', 'github.com/me/tiny/pull/']) {
        await input.fill(value);
        await input.press('Enter');
        await waitFor('.after-answer [role=alert]');
      }
      await input.press('Escape');
      await waitFor(own + ':focus');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.after-answer [role=alert]').count(), 0);
      await input.fill('https://github.com/me/tiny');
      await countedAction('try:readme-own-ok', () => input.press('Enter'));
      await waitFor('.plain-card');
      await page.goBack();
      await waitFor('.crash-choices .solved');
      await countedAction('try:readme-follow', () => click(follow));
      await waitFor('.after-status:not(:empty)');
      await click(follow);
      await waitFor('.updates-item[data-number="3"]:not(.unread)');
      await page.goBack();
      await waitFor('.crash-choices .solved');
      await click('.crash-walk');
      await waitFor('.pull-row.is-line');
      await page.waitForLoadState('networkidle');
      const log = events(start);
      for (const key of [
        'from-readme',
        'readme-start',
        'readme-first',
        'readme-check',
        'readme-hint',
        'readme-solved',
        'readme-own-box',
        'readme-own',
        'readme-own-ok',
        'readme-next',
        'readme-follow',
        'readme-followed',
        'readme-feed',
        'readme-fix',
        'readme-walk',
      ])
        assert.equal(log.filter((v) => v === 'try:' + key).length, 1, key);
      assert(!log.includes('try:shared') && !log.includes('try:readme-return'));
      assert.doesNotMatch(
        counted.slice(start).join(''),
        /lhz56|tiny|wrong\.example|Tests\.jsx|lesson\.tests/i,
      );
      assert.equal(asked.length, before, 'challenge or project sent a question to an AI');
    },
  );

  await step('an ordinary PR offers both next steps only after a correct answer', async () => {
    await page.evaluate(() => {
      localStorage.removeItem('bento.following');
      localStorage.removeItem('bento.web.readme');
    });
    const start = counted.length;
    await page.goto(example);
    await click('.pull-learn-toggle');
    await click('.pull-quiz button:first-child');
    assert.equal(await page.locator('.after-answer').count(), 0);
    await click('.pull-quiz button:last-child');
    await countedAction('try:pull-follow', () => click(follow));
    await waitFor('.pull-actions .follow-project[aria-pressed=true]');
    await click(own);
    await input.fill('LHZ56/bento#3');
    await input.press('Enter');
    await waitFor('.after-answer [role=alert]:has-text("already reading")');
    await input.fill('me/shop#17');
    await input.press('Enter');
    await waitFor('.pull-filehead');
    await page.locator('.pull-id', { hasText: '#17' }).waitFor({ timeout: 10000 });
    await page.waitForLoadState('networkidle');
    const log = events(start);
    for (const key of [
      'from-readme',
      'readme-first',
      'readme-walk',
      'readme-walk-check',
      'readme-walk-solved',
      'readme-followed',
      'readme-follow',
      'readme-own-pr',
      'pull-check',
      'pull-solved',
      'pull-own-pr',
    ])
      assert.equal(log.filter((v) => v === 'try:' + key).length, 1, key);
    for (const key of ['shared', 'readme-start', 'readme-check', 'readme-solved', 'readme-next'])
      assert(!log.includes('try:' + key), key);
  });

  await step('a return counts once on another day and the challenge can be skipped', async () => {
    await page.evaluate(() => {
      localStorage.removeItem('bento.following');
      const mark = JSON.parse(localStorage.getItem('bento.web.readme'));
      localStorage.setItem('bento.web.readme', JSON.stringify({ day: mark.day - 1 }));
    });
    const start = counted.length;
    await countedAction('try:readme-day1', () => page.goto(challenge));
    await click('.crash-walk');
    await waitFor('.pull-row.is-line');
    await page.waitForLoadState('networkidle');
    await page.goto(`${base}/try/?repo=me/shop/pull/17&from=readme&challenge=1`);
    await waitFor('.pull-filehead');
    await page.waitForLoadState('networkidle');
    const log = events(start);
    for (const key of [
      'from-readme',
      'readme-start',
      'readme-return',
      'readme-day1',
      'readme-skip',
      'readme-walk',
      'shared',
    ])
      assert.equal(log.filter((v) => v === 'try:' + key).length, 1, key);
    assert(!log.includes('try:readme-first') && !log.includes('try:readme-check'));
    await page.evaluate(() => localStorage.removeItem('bento.web.readme'));
  });

  await step(
    'an old homepage challenge link has a playable link, a fresh answer and a way back',
    async () => {
      const start = counted.length;
      const before = asked.length;
      await returnState({ reset: true });
      await clearSolved();
      // (the homepage no longer links it; links shared from there still open it)
      await page.goto(base + '/');
      assert.equal(await page.locator('[data-challenge], a[href*="try/challenge/"]').count(), 0);
      await countedAction('try:challenge-home', () =>
        page.goto(base + '/try/challenge/react-exit/?from=home'),
      );
      await waitFor(choose);
      assert.equal(await page.locator('.guide-card, .after-answer').count(), 0);
      assert.equal(new URL(page.url()).searchParams.get('challenge'), 'react-exit');
      await countedAction('try:play-first', () => click(choose));
      await waitFor('.crash-choices .retry');
      await click(choose + ':last-child');
      await waitFor(`.change-progress:has-text("1 of ${changes.length} solved")`);
      const link = await copyChallenge();
      assert.equal(link.href, 'https://takeitapart.app/try/challenge/react-exit/');
      // Simulate a reader who started on the earlier localStorage build.
      const { merge } = await returnState({ reset: true });
      await page.evaluate((first) => {
        localStorage.setItem(
          'bento.web.first-merge',
          JSON.stringify({ ...first, day: first.day - 7 }),
        );
      }, merge);
      await countedAction('try:challenge-arrive', () => page.goto(base + link.pathname));
      await waitFor(choose);
      assert.equal(
        await page.locator('meta[property="og:url"]').getAttribute('content'),
        link.href,
      );
      assert.equal(await page.locator('.crash-choices .solved, .after-answer').count(), 0);
      await click(choose + ':last-child');
      await click('.change-next');
      await page.waitForFunction(() => !location.search.includes('react-exit'));
      await waitFor('.crash-choices button[aria-disabled="false"]');
      assert(!events(start).some((x) => x?.includes('-another-')));
      const next = changeById(new URL(page.url()).searchParams.get('challenge'));
      assert(next);
      await page.waitForFunction((title) => document.title.includes(title), next.title);
      await countedAction('try:play-another-7', () =>
        click(`${choose}:nth-child(${next.correct + 1})`),
      );
      await waitFor(`.change-progress:has-text("2 of ${changes.length} solved")`);
      await page.goBack();
      await waitFor('.crash-choices .solved');
      assert.equal(new URL(page.url()).searchParams.get('challenge'), 'react-exit');
      await page.waitForLoadState('networkidle');
      assert.equal(await page.evaluate(() => localStorage.getItem('bento.web.first-merge')), null);
      const log = events(start);
      for (const action of ['hint', 'copy', 'home', 'arrive', 'next'])
        assert.equal(log.filter((x) => x === 'try:challenge-' + action).length, 1, action);
      assert.equal(log.filter((x) => x === 'try:play-first').length, 1);
      assert.equal(log.filter((x) => x === 'try:play-another-7').length, 1);
      assert.equal(log.filter((x) => x === 'try:challenge-solved').length, 3);
      assert(!log.some((x) => /^try:(readme-|pull-open)/.test(x)));
      assert.doesNotMatch(counted.slice(start).join(''), /react-exit|38279|exitCode/i);
      assert.equal(asked.length, before);
    },
  );

  await step(
    'sharing a question inside a PR checks its revision and counts a later merge once',
    async () => {
      await page.goto(`${base}/try/?repo=lhz56/bento/pull/3`);
      await click('.pull-learn-toggle');
      const link = await copyChallenge();
      assert.equal(link.searchParams.get('quiz'), '1');
      assert.equal(link.searchParams.get('file'), 'src/ui/Stage.jsx');
      assert.equal(link.searchParams.get('rev'), 'b'.repeat(40));
      await returnState({ reset: true });
      await page.evaluate(() => localStorage.removeItem('bento.web.last'));
      const start = counted.length;
      await countedAction('try:play-first', () => page.goto(base + link.pathname + link.search));
      await waitFor('.pull-quiz > b:focus');
      await page.waitForLoadState('networkidle');
      const { merge: saved } = await returnState({ days: 1 });
      assert.match(saved.first, /^[a-f0-9]{32}$/);
      assert.equal(saved.viaQuiz, true);
      link.searchParams.set('rev', 'c'.repeat(40));
      await countedAction('try:visit-next-day', () =>
        page.goto(base + link.pathname + link.search),
      );
      await waitFor('.pull-warning:has-text("latest revision")');
      assert.equal(await page.locator('.pull-quiz').count(), 0);
      await page.waitForLoadState('networkidle');
      assert(!events(start).some((x) => x?.includes('-another-')));
      await countedAction('try:play-another-1', () =>
        page.goto(`${base}/try/?repo=lhz56/bento/pull/7`),
      );
      await waitFor('.pull-ln[aria-label="After line 10000"]');
      const gutters = await page.locator('.pull-ln[aria-label]').evaluateAll((cells) =>
        cells.map((cell) => ({
          value: cell.textContent,
          fits:
            cell.scrollWidth <= cell.clientWidth + 1 &&
            cell.clientHeight <= parseFloat(getComputedStyle(cell).lineHeight) + 1,
          width: cell.clientWidth,
        })),
      );
      assert.deepEqual(
        gutters.map((g) => g.value),
        ['9999', '10000'],
      );
      assert(
        gutters.every((g) => g.fits && g.width === gutters[0].width),
        'wrapped or clipped line numbers',
      );
      await page.goto(`${base}/try/?repo=lhz56/bento/pull/3`);
      await waitFor('.pull-filehead');
      await page.waitForLoadState('networkidle');
      const log = events(start);
      for (const ev of [
        'visit-first',
        'visit-next-day',
        'play-first',
        'play-another-1',
        'challenge-live-arrive',
      ])
        assert.equal(log.filter((x) => x === 'try:' + ev).length, 1, ev);
      assert(!log.includes('try:walk-first'));
      assert.equal((await returnState()).merge, 'done');
      const sent = counted.slice(start).join('');
      assert(!sent.includes(saved.first));
      assert.doesNotMatch(sent, /lhz56|Stage\.jsx|lesson\.tests|b{40}/i);
    },
  );

  await step('two tabs keep both answers and count each start and return only once', async () => {
    await returnState({ reset: true });
    await clearSolved();
    await page.evaluate(() => {
      localStorage.removeItem('bento.web.last');
      localStorage.setItem('bento.changes.solved', JSON.stringify(['bento-tests']));
    });
    const other = await page.context().newPage();
    const start = counted.length;
    const play = async (ids, total) => {
      const tabs = [page, other];
      await Promise.all(tabs.map((tab, i) => tab.goto(`${base}/try/challenge/${ids[i]}/`)));
      await Promise.all(
        tabs.map((tab, i) => tab.locator(choose).nth(changeById(ids[i]).correct).click()),
      );
      await Promise.all(
        tabs.map((tab) =>
          tab
            .locator(`.change-progress:has-text("${total} of ${changes.length} solved")`)
            .waitFor({ timeout: 10000 }),
        ),
      );
      await Promise.all(tabs.map((tab) => tab.waitForLoadState('networkidle')));
    };
    try {
      await play(['react-exit', 'next-default'], 3);
      await returnState({ days: 1 });
      await play(['react-native', 'react-native'], 4);
      const log = events(start);
      for (const ev of ['visit-first', 'visit-next-day', 'play-first', 'play-another-1'])
        assert.equal(log.filter((x) => x === 'try:' + ev).length, 1, ev);
      assert.deepEqual(await returnState(), { merge: 'done' });
    } finally {
      await other.close();
      await page.bringToFront();
    }
  });

  await step(
    'blocked browser storage still allows the quiz and a session-only follow',
    async () => {
      const tab = await page.context().newPage();
      const start = counted.length;
      try {
        await tab.addInitScript(() => {
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('Storage is disabled', 'SecurityError');
            },
          });
        });
        await tab.goto(challenge);
        await tab.locator(choose).last().click({ timeout: 12000 });
        await tab.locator(follow).click({ timeout: 5000 });
        await tab.locator('.after-status', { hasText: 'session only' }).waitFor({ timeout: 5000 });
        assert.equal(await tab.locator('.guide-card').count(), 0);
        await tab.waitForLoadState('networkidle');
        const log = events(start);
        assert(log.includes('try:readme-solved') && log.includes('try:readme-follow'));
        assert(!log.includes('try:readme-first') && !log.includes('try:readme-return'));
      } finally {
        await tab.close();
        await page.bringToFront();
      }
    },
  );
}
