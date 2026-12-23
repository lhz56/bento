// On a fresh public import, answer without AI, inspect the exact code and
// return by keyboard or touch. GitHub and counters are mocked by smoke-web.
import assert from 'node:assert/strict';

// Long enough to wrap at phone widths. A fresh copy lets each browser change
// the threshold without affecting the other one.
const ruleFile = 'src/checkout/standard-shipping-rules-and-minimums.js';
export function basketFiles() {
  return {
    'src/index.js': `import { shipping } from './${ruleFile.slice(4)}';\nshipping(75);`,
    [ruleFile]: 'export function shipping(total) {\n  if (total >= 80) return 0;\n  return 5;\n}',
  };
}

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
  const source = page.getByRole('button', { name: `Open line 2 in ${ruleFile}` });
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
      // (it comes after the picture, and counts once it's on screen: on a phone, after a scroll)
      const box = page.locator('.project-question');
      await countedAction('try:project-question', async () => {
        await open();
        await box.waitFor();
        const picture = page.locator(device.hasTouch ? '#sec-how' : '.bigpic');
        assert(
          (await picture.boundingBox()).y < (await box.boundingBox()).y,
          'the picture comes before the question',
        );
        await box.scrollIntoViewIfNeeded();
      });
      assert.match(await box.innerText(), /When total is exactly 80/);
      assert.equal(await page.locator('.coach-tip').count(), 0);
      const answer = box.getByRole('button', { name: device.hasTouch ? 'No' : 'Yes', exact: true });
      await countedAction('try:project-answer', () => choose(answer));
      assert.equal(await box.locator('#pq-result strong').innerText(), 'Yes');
      assert.match(await box.locator('#pq-why').innerText(), /includes 80/);
      assert(await page.evaluate(() => document.activeElement.matches('.pq-feedback')));
      const icon = box.locator('.pq-file span').first();
      assert(
        await icon.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length === 1;
        }),
        'the code symbol stays on one line beside a long filename',
      );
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
      const path = page.locator('.drawer .dr-path');
      assert.equal(await path.innerText(), ruleFile);
      assert(
        await path.evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1),
        'the original path fits without truncating the filename',
      );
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
      const old = basket[ruleFile];
      try {
        // This map is cached. Reopening a file may read newer code.
        basket[ruleFile] = old.replace('>= 80', '>= 90');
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
        basket[ruleFile] = old;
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

// A project whose main code checks a counter against a limit far below its
// first lines, and whose benchmark (named by a package script) has its own
// tempting check. The question must come from the main code, at its real line.
export function limiterFiles() {
  const helpers = Array.from(
    { length: 80 },
    (_, i) => `export const step${i} = (list) => list.slice(${i});`,
  ).join('\n');
  const queue = [
    "import { step0 } from './steps.js';",
    '',
    helpers,
    '',
    'export function createQueue(limit) {',
    '  let busy = 0;',
    '  const pending = [];',
    '  const pump = () => {',
    '    if (busy < limit && pending.length > 0) {',
    '      busy++;',
    '      pending.shift().begin();',
    '    }',
    '  };',
    '  return { add: (job) => (pending.push(job), pump()), step0 };',
    '}',
  ].join('\n');
  return {
    'package.json': JSON.stringify({
      name: 'limiter',
      main: 'index.js',
      scripts: { bench: 'node bench.js' },
    }),
    'index.js': "export { createQueue } from './src/queue.js';\n",
    'src/queue.js': queue,
    'src/steps.js': 'export const step0 = (x) => x;\n',
    'bench.js':
      "import { createQueue } from './index.js';\nexport function run(rounds) {\n  if (typeof rounds !== 'number') {\n    throw new TypeError('rounds');\n  }\n  return createQueue(rounds);\n}\n",
  };
}

// The same queue with long comments above it, so the cited guard sits deep in a
// file of wrapped lines: the drawer has to measure them before it can find it.
export function wrappedFiles() {
  const files = limiterFiles();
  const notes = Array.from(
    { length: 70 },
    (_, i) =>
      `// step${i}: takes the list it is given and drops its first ${i} items, so a caller that already handled those can carry on with the rest without copying anything, the way the queue below walks its pending jobs one by one.\nexport const step${i} = (list) => list.slice(${i});`,
  ).join('\n');
  return {
    ...files,
    'src/queue.js': files['src/queue.js'].replace(/^(export const step\d+.*\n)+/m, notes + '\n'),
  };
}

// Where the cited lines are once the drawer has stopped moving: inside the
// code's own scroll area, not just somewhere in the page.
async function citedInView(page) {
  return page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    await document.fonts.ready;
    let last = '',
      same = 0;
    // (still for ten frames in a row, or three seconds)
    for (const t0 = performance.now(); same < 10 && performance.now() - t0 < 3000;) {
      await frame();
      const sc = document.querySelector('.drawer .cm-scroller');
      const mark = document.querySelector('.drawer .cm-hl-step');
      const now = `${sc?.scrollTop}/${mark?.getBoundingClientRect().top}`;
      same = now === last ? same + 1 : 0;
      last = now;
    }
    const sc = document.querySelector('.drawer .cm-scroller');
    const box = sc.getBoundingClientRect();
    const bottom = box.top + sc.clientHeight;
    const first = document.querySelector('.drawer .cm-hl-step')?.getBoundingClientRect();
    const end = document.querySelector('.drawer .cm-hl-last')?.getBoundingClientRect();
    return {
      first: !!first && first.top >= box.top - 1 && first.bottom <= bottom + 1,
      whole: !!first && !!end && first.top >= box.top - 1 && end.bottom <= bottom + 1,
      scrolled: sc.scrollTop,
    };
  });
}

export async function checkSourceInView({ page, device, step, base }) {
  const touch = device.hasTouch;
  const choose = async (el) => (touch ? el.tap() : el.press('Enter'));
  const close = async () => {
    if (touch) await page.locator('.drawer .dr-x').tap();
    else await page.keyboard.press('Escape');
    await page.locator('.drawer').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.matches('.pq-source'));
  };
  const files = wrappedFiles();
  const at =
    files['src/queue.js'].split('\n').indexOf('    if (busy < limit && pending.length > 0) {') + 1;
  for (const reducedMotion of ['reduce', 'no-preference'])
    await step(
      `a cited line deep in wrapped code opens in view, again after the second run (${reducedMotion === 'reduce' ? 'reduced motion, dark' : 'motion'})`,
      async () => {
        await page.emulateMedia({
          colorScheme: reducedMotion === 'reduce' ? 'dark' : 'light',
          reducedMotion,
        });
        try {
          await page.goto(base + '/try/?from=home#repo=me%2Fwrapped');
          const box = page.locator('.project-question');
          await box.waitFor({ timeout: 20000 });
          await choose(box.getByRole('button', { name: 'Leaves it waiting', exact: true }));
          const source = page.getByRole('button', { name: `Open line ${at} in src/queue.js` });
          // Straight after the answer.
          await choose(source);
          await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
          const once = await citedInView(page);
          assert(
            once.whole,
            `the whole cited guard is in the code's view: ${JSON.stringify(once)}`,
          );
          assert(once.scrolled > 0);
          await close();
          // Again, after the second run opens and closes.
          const tryIt = box.locator('.pq-try');
          await choose(tryIt);
          await box.locator('.pq-alt').waitFor();
          await choose(tryIt);
          await choose(source);
          await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
          const again = await citedInView(page);
          assert(again.whole, `the guard is in view again: ${JSON.stringify(again)}`);
          await close();
        } finally {
          await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        }
      },
    );
}

export async function checkBehaviorQuestion({ page, device, step, base, counted, shots }) {
  const choose = async (el) => (device.hasTouch ? el.tap() : el.press('Enter'));
  const files = limiterFiles();
  const guard = 'if (busy < limit && pending.length > 0) {';
  const at = files['src/queue.js'].split('\n').indexOf('    ' + guard) + 1;
  const ask =
    'Two jobs are running, the limit is two, and one is waiting. Does this block start the next job?';
  const shot = async (name) => {
    if (!shots) return;
    await page.evaluate(() => document.activeElement?.scrollIntoView?.({ block: 'center' }));
    // Let a panel finish fading in.
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  await step(
    'a queue checked against its limit: predict, see the sample, run it with one value changed, open the line',
    async () => {
      const since = counted.length;
      await page.goto(base + '/try/?from=home#repo=me%2Flimiter');
      const box = page.locator('.project-question');
      await box.waitFor({ timeout: 20000 });
      assert.equal(await box.locator('h2').innerText(), ask);
      assert.match(await box.locator('.pq-file').innerText(), /queue\.js/);
      assert.equal(
        (await box.locator('.pq-sample code').first().innerText()).split('\n')[0],
        guard,
      );
      // The sample shows every input, the waiting job included, and keeps the
      // outcome back until an answer.
      const vis = box.locator('.pq-sample .pq-vis');
      assert.equal(
        await vis.getAttribute('aria-label'),
        'Made-up sample: busy 2, limit 2, pending.length 1. Outcome hidden until you answer.',
      );
      assert.equal(await vis.locator('.pq-slot.on').count(), 2);
      assert.equal(await vis.locator('.pq-job').count(), 1);
      assert.equal(await vis.locator('.pq-job').innerText(), '?');
      assert.match(await vis.locator('.pq-key').innerText(), /pending\.length\s*1/);
      assert.equal(await box.getByText('Made-up sample', { exact: true }).count(), 1);
      assert.doesNotMatch(await box.innerText(), /becomes 2 < 2|goes from 2 to 3|Hide this run/);
      await box.scrollIntoViewIfNeeded();
      await shot(`${device.hasTouch ? 'phone' : 'desk'}-1-question`);
      // A wrong answer on the computer, the right one on the phone.
      const pick = box.getByRole('button', {
        name: device.hasTouch ? 'Leaves it waiting' : 'Starts the next job',
        exact: true,
      });
      await choose(pick);
      assert.equal(await box.locator('#pq-result strong').innerText(), 'Leaves it waiting');
      assert.equal(
        await box.locator('#pq-why').innerText(),
        'busy < limit becomes 2 < 2, which is false, so the block is skipped.',
      );
      assert(await page.evaluate(() => document.activeElement.matches('.pq-feedback')));
      assert.match(await vis.getAttribute('aria-label'), /Outcome: Leaves it waiting\.$/);
      assert.equal(await vis.locator('.pq-job.held').count(), 1);
      // The outcome is said once, not again inside the picture.
      assert.equal(await box.getByText('Leaves it waiting', { exact: true }).count(), 1);
      // The second run is separate from the answer above it, and takes focus.
      await choose(box.getByRole('button', { name: 'Try limit 3' }));
      const tryIt = box.locator('.pq-try');
      assert.equal(await tryIt.getAttribute('aria-expanded'), 'true');
      assert.equal(await tryIt.innerText(), 'Hide this run');
      const alt = box.locator('.pq-alt');
      await alt.waitFor();
      assert(await alt.evaluate((el) => el === document.activeElement));
      assert(
        await alt.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.top >= 0 && r.top < innerHeight - 120;
        }),
        'the second run starts in view',
      );
      assert.equal(await alt.locator('h3').innerText(), 'What if limit is 3?');
      assert.equal(await alt.locator('.pq-alt-out strong').innerText(), 'Starts the next job');
      // What's on screen, less what only a screen reader hears.
      const steps = await alt.locator('.pq-steps li').evaluateAll((items) =>
        items.map((li) => {
          const copy = li.cloneNode(true);
          copy.querySelectorAll('.sr-only').forEach((el) => el.remove());
          return copy.textContent.replace(/\s+/g, ' ').trim();
        }),
      );
      assert.deepEqual(steps, [
        'busy < limit → 2 < 3 is true',
        'pending.length > 0 → 1 > 0 is true',
        'busy++ → busy goes from 2 to 3',
        'pending.shift().begin() → takes the waiting job from pending and calls .begin() on it',
      ]);
      assert.match(
        await alt.locator('.pq-vis').getAttribute('aria-label'),
        /^Made-up sample: busy 2, limit 3, pending\.length 1\. Outcome: Starts the next job\.$/,
      );
      assert.equal(await alt.locator('.pq-slot.new').count(), 1);
      assert.equal(await box.locator('#pq-result strong').innerText(), 'Leaves it waiting');
      await shot(`${device.hasTouch ? 'phone' : 'desk'}-2-compare`);
      await choose(tryIt);
      assert.equal(await box.locator('.pq-alt').count(), 0);
      if (!device.hasTouch) assert(await tryIt.evaluate((el) => el === document.activeElement));
      // The source opens at the guard and marks the whole statement.
      const source = page.getByRole('button', { name: `Open line ${at} in src/queue.js` });
      await choose(source);
      const mark = page.locator('.drawer .cm-hl-step');
      await mark.waitFor({ timeout: 15000 });
      assert.equal((await mark.innerText()).trim(), guard);
      assert.equal(await page.locator('.drawer .cm-hl-link').count(), 4);
      await shot(`${device.hasTouch ? 'phone' : 'desk'}-3-source`);
      if (device.hasTouch) await page.locator('.drawer .dr-x').tap();
      else await page.keyboard.press('Escape');
      await page.locator('.drawer').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement?.matches('.pq-source'));
      // Opening the second run and the line again adds nothing to the counts.
      await choose(tryIt);
      await alt.waitFor();
      await choose(tryIt);
      await choose(source);
      await mark.waitFor({ timeout: 15000 });
      if (device.hasTouch) await page.locator('.drawer .dr-x').tap();
      else await page.keyboard.press('Escape');
      await page.locator('.drawer').waitFor({ state: 'hidden' });
      await page.waitForTimeout(300);
      const log = counted.slice(since).filter(Boolean);
      assert.deepEqual(
        log
          .map((b) => JSON.parse(b).detail)
          .filter((d) => d?.startsWith('try:project-'))
          .sort(),
        ['try:project-answer', 'try:project-question', 'try:project-source'],
      );
      // Only fixed counter names leave the page, never the code, the sample or the answer.
      assert.doesNotMatch(
        JSON.stringify(log),
        /busy|limit|pending|queue|waiting|Starts|begin|jobs?\b/,
      );
    },
  );
  await step('the same question in a private repo is asked but never counted', async () => {
    const since = counted.length;
    await page.goto(base + '/try/?from=home#repo=me%2Fvault');
    const box = page.locator('.project-question');
    await box.waitFor({ timeout: 20000 });
    assert.equal(await box.locator('h2').innerText(), ask);
    await choose(box.getByRole('button', { name: 'Leaves it waiting', exact: true }));
    await choose(box.getByRole('button', { name: 'Try limit 3' }));
    await box.locator('.pq-alt').waitFor();
    await choose(page.getByRole('button', { name: `Open line ${at} in src/queue.js` }));
    await page.locator('.drawer .cm-hl-step').waitFor({ timeout: 15000 });
    if (device.hasTouch) await page.locator('.drawer .dr-x').tap();
    else await page.keyboard.press('Escape');
    await page.locator('.drawer').waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);
    const log = counted.slice(since).filter(Boolean);
    assert(!log.some((b) => b.includes('try:project-')), 'a private project was counted');
    assert.doesNotMatch(JSON.stringify(log), /vault|busy|limit|pending|queue|waiting/);
  });
  if (!shots) return;
  await step('the same question in dark mode with reduced motion (pictures only)', async () => {
    const kind = device.hasTouch ? 'phone' : 'desk';
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      await page.goto(base + '/try/?from=home#repo=me%2Flimiter');
      const box = page.locator('.project-question');
      await box.waitFor({ timeout: 20000 });
      await box.scrollIntoViewIfNeeded();
      await shot(`${kind}-4-dark-question`);
      await choose(box.getByRole('button', { name: 'Leaves it waiting', exact: true }));
      await choose(box.getByRole('button', { name: 'Try limit 3' }));
      await box.locator('.pq-alt').waitFor();
      await shot(`${kind}-5-dark-compare`);
    } finally {
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
    }
  });
}
