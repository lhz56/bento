// The homepage's block (site/toy.js) is the app's ELI5 (src/ui/atlas/eli5), without React. What the two share is
// copied from the app here, so they can't drift apart: the stories and the shape (site/toy-data.js) and how the block
// looks (site/toy.css, the block's part of eli5.css).
//   node scripts/build-toy.mjs          writes both
//   node scripts/build-toy.mjs --check  fails if either is out of date
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDES } from '../src/atlas/guides.js';
import { STEP_ICONS } from '../src/atlas/stepIcons.js';
import { TOYS, toyStory } from '../src/atlas/toys.js';
import { CX, EDGE, FACE, HH, HW, shape, T, W } from '../src/ui/atlas/eli5/shape.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

const toys = TOYS.slice(0, 3).map((toy) => {
  const story = toyStory(toy, GUIDES, STEP_ICONS);
  return {
    id: toy.id,
    full: toy.full,
    name: toy.name,
    tab: toy.tab,
    icon: STEP_ICONS[toy.icon],
    head: toy.head,
    more: toy.more,
    press: story.press,
    end: story.end,
    parts: story.parts.map(({ name, say, off, icon }) => ({ name, say, off, icon })),
  };
});
const shapes = Object.fromEntries(
  [...new Set(toys.map((t) => t.parts.length))].map((n) => [n, shape(n)]),
);
const data =
  '// Copied from the app by scripts/build-toy.mjs. Change it there.\n' +
  `window.BENTO_TOY = ${JSON.stringify({ W, CX, HW, HH, T, EDGE, FACE, tap: STEP_ICONS.tap, shapes, toys })};\n`;

const css = read('src/styles/app/eli5.css');
const from = css.indexOf('/* the block, as large as');
const to = css.indexOf('/* the words (');
if (from < 0 || to < from) throw new Error('eli5.css no longer marks where the block is');
const look = `/* Copied from src/styles/app/eli5.css by scripts/build-toy.mjs. Change it there. */\n${css.slice(from, to).trim()}\n`;

let stale = 0;
for (const [p, text] of [
  ['site/toy-data.js', data],
  ['site/toy.css', look],
]) {
  if (!process.argv.includes('--check')) fs.writeFileSync(path.join(root, p), text);
  else if (!fs.existsSync(path.join(root, p)) || read(p) !== text) {
    stale++;
    console.log(`✗ ${p} is out of date: node scripts/build-toy.mjs`);
  }
}
if (stale) process.exit(1);
console.log(`✓ the homepage's block: ${toys.length} projects, as the app tells them`);
