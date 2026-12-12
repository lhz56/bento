// Run inside the web smoke test's disposable profile, with stub GitHub and intercepted counters.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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
