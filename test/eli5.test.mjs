// The ELI5 stories (src/atlas/eli5.js): every famous project has one, whole, in words anyone can read; and a project
// nobody wrote about is told from its code, without saying more than Bento knows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { missing, PLAINER, PLAYS, STORIES, storyOf } from '../src/atlas/eli5.js';
import { GUIDES } from '../src/atlas/guides.js';
import { STEP_ICONS } from '../src/atlas/stepIcons.js';
import { TOY_CODE } from '../src/atlas/toyCode.js';
import { fresh, isNew, out, toyAsked, TOYS, toyStory } from '../src/atlas/toys.js';

// words that need a programmer, and code on the page
const JARGON =
  /\b(function call|API|DOM|middleware|render|runtime|compile[rd]?|parser?|syntax|async|callback|instance|module|token|endpoint|JSON|SQL|repo|import|prototype)\b|[(){}<>@_]|\w\.\w/i;
const SAID = new Set(['Next.js', 'Node.js']);
const plain = (where, text, max) => {
  assert.ok(text && text.length <= max, `${where}: ${text?.length} letters, over ${max}: ${text}`);
  const words = [...SAID].reduce((t, w) => t.replaceAll(w, ''), text);
  assert.ok(
    !JARGON.test(words),
    `${where}: a programmer's word: “${text}” (${JARGON.exec(words)?.[0]})`,
  );
  assert.ok(!/—|\s-\s/.test(text), `${where}: a dash: ${text}`);
};
const lower = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
const plays = lower(PLAYS);
for (const [full, g] of Object.entries(GUIDES)) {
  const play = plays[full.toLowerCase()];
  assert.ok(play, `${full} has a guide and no ELI5 story`);
  assert.equal(play[2].length, g.steps.length, `${full}: one “without it” for each step`);
  const guide = g.steps.map(([name, p, , , real], at) => ({
    name,
    p,
    line: 1,
    real,
    card: g.cards[at],
    icon: STEP_ICONS[g.icons.split(' ')[at]],
    at,
  }));
  const story = storyOf({ full, facts: { files: [] }, guide });
  plain(`${full} press`, story.press, 24);
  plain(`${full} end`, story.end, 62);
  for (const x of story.parts) {
    plain(`${full} “${x.name}”`, x.name, 34);
    plain(`${full} “${x.name}” says`, x.say, 76);
    plain(`${full} without “${x.name}”`, x.off, 76);
  }
  assert.equal(new Set(story.parts.map((x) => x.off)).size, story.parts.length, full);
}
for (const full of Object.keys(PLAYS))
  assert.ok(lower(GUIDES)[full.toLowerCase()], `${full}: a story with no guide`);
for (const [full, lines] of Object.entries(PLAINER))
  for (const i of Object.keys(lines)) assert.ok(plays[full][2][i], `${full}: step ${i}`);

// the ready-made projects: every file named is in the project
const featured = JSON.parse(
  fs.readFileSync(new URL('../src/atlas-featured.json', import.meta.url), 'utf8'),
);
for (const { meta, facts } of Object.values(featured)) {
  const story = storyOf({ full: meta.full, facts });
  assert.ok(story && !story.guess, `${meta.full} has a written story`);
  for (const x of story.parts) {
    assert.ok(x.p, `${meta.full}: “${x.name}” names a file that isn’t there`);
    assert.ok(STEP_ICONS[x.icon], `${meta.full}: no drawing called ${x.icon}`);
    plain(`${meta.full} “${x.name}”`, x.say, 76);
    plain(`${meta.full} without “${x.name}”`, x.off, 76);
  }
}
assert.equal(Object.keys(STORIES).length, Object.keys(featured).length);

// anything else: told from its layers, and only the ones it has
const file = (p, layer, more = {}) => ({
  p,
  layer,
  lang: 'JavaScript',
  lines: 80,
  imp: [],
  ...more,
});
const shop = storyOf({
  full: 'me/shop',
  button: 'Buy it',
  facts: {
    kind: 'app',
    files: [file('a.jsx', 'ui'), file('b.js', 'logic'), file('t.js', 'data', { sub: 'tests' })],
  },
});
assert.deepEqual(
  shop.parts.map((x) => x.name),
  ['The shop window', 'The kitchen'],
);
assert.equal(shop.press, 'Press “Buy it”');
assert.ok(shop.guess);
// a library: the walk through it, two steps of a kind told apart
const lib = storyOf({
  full: 'me/click',
  facts: { kind: 'lib', files: [file('a.js', 'logic')] },
  five: [
    { kind: 'door', p: 'a.js', why: 'w' },
    { kind: 'core', p: 'b.js', why: 'w' },
    { kind: 'core', p: 'c.js', why: 'w' },
  ],
});
assert.match(lib.about, /^Click is a toolbox/);
assert.equal(new Set(lib.parts.map((x) => x.name)).size, 3);
// too little to tell: no story, so the page with everything shows
assert.equal(storyOf({ full: 'me/x', facts: { files: [file('a.js', 'logic')] } }), null);
assert.equal(storyOf({ full: 'me/x', facts: null }), null);
// "something's missing": never a layer it still works without, and one you haven't pulled out while there is one
const linux = storyOf({ full: 'HungryTurtleCode/multiplayerSnake', facts: { files: [] } });
for (let turn = 0; turn < 8; turn++) {
  assert.ok(![3].includes(missing(linux, [3], turn)));
  assert.ok(missing(linux, [0, 1, 2, 3], turn) < linux.parts.length);
}
{
  // not the same layer in every walkthrough, or every time you play one
  const first = TOYS.map((x) => missing(toyStory(x, GUIDES, STEP_ICONS), [0]));
  assert.ok(new Set(first.slice(0, 5)).size > 1, `always layer ${first[0] + 1}`);
  const song = toyStory(TOYS[0], GUIDES, STEP_ICONS);
  assert.notEqual(missing(song, [0], 0), missing(song, [0], 1));
}
// each stop of a walkthrough knows where it is in the real code, in the file its guide names
for (const { full } of TOYS) {
  const { sha, steps } = TOY_CODE[full] || {};
  assert.match(sha || '', /^[0-9a-f]{40}$/, `${full}: node scripts/build-toy-code.mjs`);
  assert.deepEqual(
    steps.map(([p]) => p),
    GUIDES[full].steps.map(([, p]) => p),
    `${full}: node scripts/build-toy-code.mjs`,
  );
  for (const [p, from, to] of steps) assert.ok(from > 0 && to >= from && to - from < 16, p);
}
assert.notEqual(
  missing({ parts: [{ off: 'It broke.' }, { off: 'It still works. You lose an example.' }] }, []),
  1,
);
// the first screen a slow phone gets is a copy, in the page itself: its words are still the real ones'
{
  const paint = fs
    .readFileSync(new URL('../src/web/first-paint.html', import.meta.url), 'utf8')
    .replace(/<style>[\s\S]*?<\/style>/, '');
  const [toy] = TOYS;
  const story = toyStory(toy, GUIDES, STEP_ICONS);
  for (const words of [
    toy.head,
    toy.more,
    story.press,
    ...story.parts.map((x) => x.name),
    ...TOYS.slice(0, 5).map((x) => x.tab),
  ])
    assert.ok(
      paint.includes(words),
      `“${words}” isn't in src/web/first-paint.html: node scripts/build-first-paint.mjs`,
    );
}

// a question about one of the walkthroughs opens it; one that only shares its words doesn't
for (const [q, id] of [
  ['How do QR codes work?', 'qr'],
  ['how does shazam work', 'song'],
  ['how does google maps find the fastest route?', 'map'],
  ['how does autocorrect work', 'autocorrect'],
  ['what is facial recognition', 'face'],
  ['how does ai make images', 'drawing'],
  ['what is end-to-end encryption', 'messages'],
  ['how does the twitter algorithm work', 'feed'],
  ['build a QR code generator', null],
  ['how do I add face recognition to my app', null],
  ['what is a hash map', null],
  ['how does javascript map work', null],
  ['shortest path algorithm', null],
  ['what is a signal in react', null],
])
  assert.equal(toyAsked(q)?.id || null, id, q);

// a new one each day, on its day and not before, first among the ones you haven't opened
{
  const on = (d) => new Date(2026, 11, d, 9);
  const dated = TOYS.filter((x) => x.from);
  assert.deepEqual(
    dated.map((x) => x.from),
    ['26', '27', '28', '29', '30'].map((d) => `2026-12-${d}`),
  );
  dated.forEach((x, i) => {
    assert.equal(fresh([], 3, on(26 + i))[0].id, x.id);
    assert.equal(out(on(25 + i)).includes(x), false, `${x.id} is out early`);
    assert.ok(isNew(x, on(26 + i)) && isNew(x, on(28 + i)) && !isNew(x, on(29 + i)));
  });
  assert.deepEqual(
    fresh([], 3, on(25)).map((x) => x.id),
    ['song', 'map', 'face'],
  );
  assert.equal(
    fresh(
      TOYS.map((x) => x.full),
      3,
      on(30),
    ).length,
    3,
  );
  assert.equal(
    TOYS.slice(0, 5).some((x) => x.from),
    false,
    'the first visit’s five are always out',
  );
}

console.log(
  `✓ ${Object.keys(PLAYS).length + Object.keys(STORIES).length} ELI5 stories, whole and in plain words`,
);
