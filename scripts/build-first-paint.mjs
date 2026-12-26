// The first screen of /try on a phone, as plain HTML and the few styles it needs, to put in the page itself: on a slow
// phone it's there seconds before the app is (public/first.js, vite.config.js). Taken from the built web version, in
// hidden Chromium, so it's the same picture. Run it after changing that screen, then build again:
//   npm run build:web && node scripts/build-first-paint.mjs && npm run build:web
// test/eli5.test.mjs fails when its words are out of date.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist-web');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/try\//, '/');
  const file = path.join(dist, p === '/' ? 'index.html' : p);
  if (!file.startsWith(dist) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...phone, reducedMotion: 'reduce' })).newPage();
await page.route(/supabase|googleapis|github/, (r) => r.abort());
await page.goto(`http://127.0.0.1:${/** @type {any} */ (server.address()).port}/try/`);
await page.waitForSelector('.fp .e5-go');
await page.waitForTimeout(1200);
const out = await page.evaluate(() => {
  document.getElementById('first')?.remove();
  const shown = /** @type {Element} */ (document.querySelector('#root .app')).cloneNode(true);
  const box = document.createElement('div');
  box.append(shown);
  // (only what's on the first screen: nothing under it, nothing for screen readers to hear twice)
  box.querySelectorAll('.wst-in > :not(h2):not(form), .sr-only, script').forEach((x) => x.remove());
  const live = [document.documentElement, document.body];
  document
    .querySelectorAll('#root .app, #root .app *')
    .forEach((x) => live.push(/** @type {any} */ (x)));
  const plain = (s) =>
    s.replace(/::?(before|after|placeholder|-webkit-[\w-]+|-moz-[\w-]+|selection|marker)/g, '');
  const used = (rule) =>
    rule.selectorText.split(/,(?![^(]*\))/).filter((s) => {
      if (/:(hover|active|focus)/.test(s)) return false;
      try {
        return live.some((el) => el.matches(plain(s).trim() || '*'));
      } catch {
        return false;
      }
    });
  const walk = (rules) => {
    let css = '';
    for (const r of rules) {
      if (r.type === 1) {
        const s = used(r);
        if (s.length) css += `${s.join(',')}{${r.style.cssText}}`;
      } else if (r.type === 4) {
        const inside = walk(r.cssRules);
        const m = r.media.mediaText;
        if (inside && !/print|hover: hover|min-width: (7[6-9]\d|[89]\d\d|\d{4})/.test(m))
          css += `@media ${m}{${inside}}`;
      } else if (
        r.constructor.name === 'CSSContainerRule' ||
        r.constructor.name === 'CSSSupportsRule'
      ) {
        const inside = walk(r.cssRules);
        if (inside) css += `${r.cssText.slice(0, r.cssText.indexOf('{'))}{${inside}}`;
      }
    }
    return css;
  };
  let css = '';
  for (const sheet of document.styleSheets) css += walk(sheet.cssRules);
  // variables nobody here reads are most of it
  const body = box.innerHTML;
  for (let again = true; again;) {
    again = false;
    css = css.replace(/(--[\w-]+):\s*[^;{}]+;?/g, (all, name) => {
      const uses = css.split(`var(${name}`).length + body.split(`var(${name}`).length - 2;
      if (uses) return all;
      again = true;
      return '';
    });
  }
  return { body, css };
});
await browser.close();
server.close();
const html =
  '<!-- Made by scripts/build-first-paint.mjs. Change the screen, not this. -->\n' +
  `<template id="first-copy"><div id="first"><style>#first{position:fixed;inset:0;z-index:5;overflow:hidden;background:var(--bg)}#first *{animation:none!important;transition:none!important}${out.css}</style>${out.body}</div></template>\n`;
fs.writeFileSync(path.join(root, 'src/web/first-paint.html'), html);
console.log(`✓ the first screen, in the page: ${Math.round(html.length / 1024)} KB`);
