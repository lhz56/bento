// Public challenges share the built app and its CSP. Give each one its own
// title, preview and canonical URL so a pasted link asks the question immediately.
// After editing the questions run "node scripts/build-challenge-links.mjs --cards"
// with Chromium installed. A normal web build only needs the committed PNGs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changes, challengePath, nameOf } from '../src/atlas/changeChallenges.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const images = path.join(root, 'site/media/challenges');
const dist = path.join(root, 'dist-web');
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const origin = 'https://takeitapart.app';
const filename = (item) => item.id + '.png';

if (process.argv.includes('--cards')) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch();
  const logo = fs.readFileSync(path.join(root, 'site/img/logo.svg'), 'utf8');
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  fs.mkdirSync(images, { recursive: true });
  try {
    for (const item of changes) {
      await page.setContent(`<!DOCTYPE html><meta charset="utf-8">
      <style>
        *{box-sizing:border-box}
        body{margin:0;padding:58px 72px 64px;height:630px;display:flex;flex-direction:column;justify-content:space-between;
          background:#fbf8f3;color:#1f1b16;font:600 34px/1.25 system-ui}
        header,header div,footer{display:flex;align-items:center;gap:14px}
        header,footer{justify-content:space-between}
        header svg{height:45px;width:45px}
        header span{font:600 26px ui-monospace,monospace;color:#6445d1;background:#eee8ff;padding:13px 21px;border-radius:15px}
        h1{font:750 86px/1.04 ui-rounded,system-ui;letter-spacing:-3px;text-wrap:balance;margin:0;max-width:1050px}
        footer{color:#63584e;font-size:27px}
        footer b{color:white;background:#23201b;font:650 30px/1.3 ui-rounded,system-ui;padding:19px 30px;border-radius:20px}
      </style>
      <header><div>${logo}Bento</div><span>${nameOf(item)} #${item.number}</span></header>
      <h1>${esc(item.title)}</h1>
      <footer><b>Try the challenge &nbsp; →</b>takeitapart.app</footer>`);
      if (
        await page
          .locator('h1')
          .evaluate((el) => el.offsetHeight > 273 || el.scrollWidth > el.clientWidth)
      )
        throw new Error('Check the preview for ' + item.id);
      await page.screenshot({ path: path.join(images, filename(item)) });
    }
  } finally {
    await browser.close();
  }
} else {
  const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  for (const item of changes) {
    if (!fs.existsSync(path.join(images, filename(item))))
      throw new Error('Render the card for ' + item.id);
    const url = origin + challengePath(item);
    const title = esc(`${nameOf(item)} · ${item.title}`);
    const desc = esc(item.prompt);
    const html = template
      // (that screen is /try's own: a challenge opens on its question)
      .replace(
        /<!-- Made by scripts\/build-first-paint[\s\S]*?<script src="\.\/first\.js"><\/script>/,
        '',
      )
      .replace(/(src|href)="\.\//g, '$1="/try/')
      .replace(/<title>.*?<\/title>/, `<title>${title} · Bento</title>`)
      .replace(/<meta name="description" [^>]*>/, `<meta name="description" content="${desc}" />`)
      .replace(
        /<meta property="og:title" [^>]*>/,
        `<meta property="og:title" content="${title}" />`,
      )
      .replace(
        /<meta property="og:description" [^>]*>/,
        `<meta property="og:description" content="${desc}" />`,
      )
      .replace(
        /<meta property="og:image" [^>]*>/,
        `<meta property="og:image" content="${origin}/media/challenges/${filename(item)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${title}" />`,
      )
      .replaceAll(`"${origin}/try/"`, `"${url}"`);
    if (
      !html.includes(`href="${url}"`) ||
      !html.includes('src="/try/assets/') ||
      !html.includes(`content="${title}"`)
    )
      throw new Error('Missing challenge tags for ' + item.id);
    const dir = path.join(dist, 'challenge', item.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html);
  }
  console.log(`✓ ${changes.length} playable challenge links with previews`);
}
