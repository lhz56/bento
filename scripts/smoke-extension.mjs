// Load the unpacked extension in a throwaway, headless Chromium profile. Both GitHub layouts are fixtures.
// The new tabs run the real /try build. No external requests, clipboard access, AI or desktop URL launches.
// npm run smoke:extension (needs npx playwright-core install chromium)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'extension');
const web = path.join(root, 'dist-web');
const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
assert.deepEqual(
  manifest.content_scripts.flatMap((s) => s.matches),
  ['https://github.com/*'],
);
assert.ok(!manifest.permissions && !manifest.host_permissions && !manifest.background);
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  serviceWorkers: 'block',
});
const origin = 'https://github.com';
const project = 'shadcn-ui/taxonomy';
const shop = 'team/shop';
const pr = shop + '/pull/42';
const meta = (name) => `<meta name="octolytics-dimension-repository_nwo" content="${name}">`;
const header = '<ul data-testid="repo-header-actions"><li>Star</li></ul>';
const discussion =
  '<div data-component="PageHeader"><div hidden data-component="PH_Actions"></div><div data-component="PageHeader.Description"><div>Merged</div></div></div>';
const files = '<div class="gh-header-show"><div class="gh-header-actions">Review</div></div>';
const launch = '#bento-github-launch';
const sent = [];
const errors = [];
const head = 'c'.repeat(40);
const json = (data) => ({ json: data, headers: { 'Access-Control-Allow-Origin': '*' } });
try {
  context.setDefaultTimeout(10000);
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {}, readText: async () => '' },
    });
  });
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && request.resourceType() === 'document') {
      const isRepo = url.pathname === '/' + project;
      const isPr = url.pathname.startsWith('/' + pr);
      const name = isRepo ? project : isPr ? shop : '';
      const content = isPr ? (url.pathname.endsWith('/files') ? files : discussion) : header;
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html>${name ? meta(name) : ''}<main id="repo-content-pjax-container">${content}</main>`,
      });
    }
    if (url.origin === 'https://takeitapart.app' && url.pathname.startsWith('/try/')) {
      sent.push(request.url());
      const file = path.resolve(web, url.pathname.slice(5) || 'index.html');
      if (file.startsWith(web + path.sep) && fs.existsSync(file))
        return route.fulfill({ path: file });
    }
    if (url.origin === 'https://api.github.com') {
      const base = '/repos/' + shop + '/pulls/42';
      if (url.pathname === base)
        return route.fulfill(
          json({
            number: 42,
            title: 'New delivery cost',
            changed_files: 1,
            additions: 1,
            deletions: 1,
            base: { repo: { private: true }, sha: 'd'.repeat(40) },
            head: { repo: { private: true }, sha: head },
            merged: true,
          }),
        );
      if (url.pathname === base + '/files')
        return route.fulfill(
          json([
            {
              filename: 'cost.js',
              status: 'modified',
              additions: 1,
              deletions: 1,
              patch: '@@ -1 +1 @@\n-const cost = 20;\n+const cost = 30;',
            },
          ]),
        );
      return route.fulfill(json({ tree: [] }));
    }
    // Block the visit counter and allow the test to check its contents.
    if (url.hostname.endsWith('.supabase.co')) sent.push(request.postData() || '');
    return route.abort();
  });
  const page = context.pages()[0];
  const control = page.locator(launch);
  const webButton = control.locator('a').first();
  async function check(key, label) {
    await control.waitFor();
    assert.equal(await control.count(), 1);
    assert.equal(await webButton.innerText(), label);
    const link = new URL(await webButton.getAttribute('href'));
    assert.equal(link.origin, 'https://takeitapart.app');
    assert.equal(new URLSearchParams(link.hash.slice(1)).get('repo'), key);
    assert.equal(link.search, '?from=github');
    assert.equal(await webButton.getAttribute('rel'), 'noopener noreferrer');
    const deep = new URL(await control.locator('a').last().getAttribute('href'));
    assert.equal(deep.protocol, 'bento:');
    assert.equal(deep.hostname, 'open');
    assert.equal(deep.searchParams.get('u'), origin + '/' + key);
  }
  async function follow(selector) {
    const [tab] = await Promise.all([context.waitForEvent('page'), webButton.click()]);
    await tab.locator(selector).first().waitFor();
    assert.equal(await tab.evaluate(() => !!window.opener), false);
    assert.equal(new URL(tab.url()).hash, '');
    assert.equal(await tab.locator('.guide-card').count(), 0);
    return tab;
  }
  await page.goto(origin + '/' + project);
  await check(project, 'Open in Bento');
  assert.equal(sent.length, 0);
  const atlas = await follow('.atlas');
  await atlas.close();
  console.log('✓ the repository button opens a real Atlas in an independent tab');
  await page.goto(origin + '/' + pr + '?secret=ignored#discussion_r12');
  await check(pr, 'Explain with Bento');
  const walk = await follow('.pull-question');
  assert.match(await walk.locator('.pull-row.is-line').innerText(), /cost = 30/);
  assert.equal(await walk.locator('.pull-share').count(), 0);
  assert.ok(
    sent.every((s) => !/team\/shop|ignored|cost\.js|delivery cost/i.test(decodeURIComponent(s))),
  );
  await walk.close();
  console.log('✓ a PR opens its own change, with no project name in site requests or counters');
  await page.goto(origin + '/' + pr + '/files');
  await check(pr, 'Explain with Bento');
  await page.evaluate((html) => {
    history.pushState({}, '', '/team/shop/pull/43/commits');
    document.querySelector('main').innerHTML = html;
  }, discussion);
  await page.locator(launch + '[data-project="team/shop/pull/43"]').waitFor();
  await check(shop + '/pull/43', 'Explain with Bento');
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++) window.dispatchEvent(new Event('turbo:render'));
    document.querySelector('#bento-github-launch').remove();
  });
  await check(shop + '/pull/43', 'Explain with Bento');
  await page.evaluate(() => {
    history.pushState({}, '', '/team/shop/issues/43');
    window.dispatchEvent(new Event('turbo:load'));
  });
  await control.waitFor({ state: 'detached' });
  for (const other of [
    '/settings/profile',
    '/team/shop/pull/0',
    '/team/shop/issues/42',
    '/team/shop/pull/42oops',
  ]) {
    await page.goto(origin + other);
    assert.equal(await control.count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('✓ both GitHub headers, in-page navigation, removed headers and unrelated pages');
} finally {
  await context.close();
}
