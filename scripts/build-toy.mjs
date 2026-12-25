// The homepage's block (site/toy.js) is the app's ELI5 (src/ui/atlas/eli5), without React. What the two share is
// copied from the app here, so they can't drift apart: the stories and the shape (site/toy-data.js) and how the block
// looks (site/toy.css, the block's part of eli5.css).
//   node scripts/build-toy.mjs          writes both
//   node scripts/build-toy.mjs --check  fails if either is out of date
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storyOf } from '../src/atlas/eli5.js';
import { GUIDES } from '../src/atlas/guides.js';
import { STEP_ICONS } from '../src/atlas/stepIcons.js';
import { CX, EDGE, FACE, HH, HW, shape, T, W } from '../src/ui/atlas/eli5/shape.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const featured = Object.values(JSON.parse(read('src/atlas-featured.json')));

// Things people have wondered about, each with its real code behind it.
// [the project, what to call it, its tab, the tab's drawing, the question it answers, a line under it]
const TOYS = [
  [
    'xai-org/x-algorithm',
    'the X feed',
    'Your X feed',
    'chat',
    'Why is that post in your feed?',
    'X published the code that decides. Open your feed and follow it down.',
  ],
  [
    'ggml-org/llama.cpp',
    'an AI chatbot',
    'AI chatbot',
    'spark',
    'How does a chatbot know what to say?',
    'It doesn’t. It guesses the next word, then the next, until it’s done.',
  ],
  [
    'chrislgarry/Apollo-11',
    'Apollo 11',
    'Moon landing',
    'star',
    'What landed on the Moon in 1969?',
    'Two people, one small computer, and this code. Every line is still here.',
  ],
  [
    'id-Software/DOOM',
    'Doom',
    'Doom',
    'play',
    'What happens inside Doom when you take one step?',
    'All of this, 35 times a second.',
  ],
];
const toys = TOYS.map(([full, name, tab, icon, head, more]) => {
  const g = GUIDES[full];
  const ready = featured.find((f) => f.meta.full === full);
  const steps = g?.steps.map((s, at) => ({
    name: s[0],
    card: g.cards[at],
    icon: g.icons.split(' ')[at],
    at,
  }));
  const story = storyOf({ full, facts: ready?.facts || { files: [] }, guide: steps });
  return {
    full,
    name,
    tab,
    icon: STEP_ICONS[icon],
    head,
    more,
    press: story.press,
    end: story.end,
    parts: story.parts.map(({ name, say, off, icon }) => ({
      name,
      say,
      off,
      icon: STEP_ICONS[icon],
    })),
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
